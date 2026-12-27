//! Times as the Python server wrote them: `datetime.now(timezone.utc).isoformat()`.
//!
//! Every time column is such a string, and rows are ordered and compared as text, so the format must not drift:
//! `2026-11-11T14:30:43.123456+00:00`, and no fraction at all when the microseconds are zero.

use chrono::{
    DateTime, Datelike, Duration, FixedOffset, Local, NaiveDate, NaiveDateTime, SecondsFormat, TimeZone, Timelike, Utc,
};

use crate::isoformat;

/// The time now. The one place of the server that reads the computer's clock for what a person or a timer sees.
///
/// In a debug build, when `KANBAN_TEST_CLOCK` names a file and the process has a board of its own (`KANBAN_CONFIG_DIR`,
/// `KANBAN_DB_PATH` and `KANBAN_WORKSPACE_ROOT` name its folders), the whole seconds in that file are added, so a test
/// lets a night pass in a second. The file is read at every call: the server and the runner process read the same one
/// and agree. A file that is missing or holds no number adds nothing (one line in the log); while it is empty, as a
/// shell leaves it for a moment (`echo 60 > clock`), the last number stays. A release build only reads the computer's
/// clock. What measures how long something took asks the computer itself ([`real_epoch`], `Instant`).
pub fn now() -> DateTime<Utc> {
    let real = Utc::now(); // real time: the clock every other time of the server is made from
    #[cfg(debug_assertions)]
    let real = test_clock::shift(real);
    real
}

/// [`now`] in the time zone of this computer.
pub fn local_now() -> DateTime<Local> {
    now().with_timezone(&Local)
}

/// How long a loop that waits for a time may sleep: `pause`, and at most a second while the test clock is set, so the
/// loop notices soon that the clock moved.
pub fn nap(pause: std::time::Duration) -> std::time::Duration {
    if clock_is_set() { pause.min(std::time::Duration::from_secs(1)) } else { pause }
}

/// Whether a test can move [`now`]: a debug build, with `KANBAN_TEST_CLOCK` on a board of its own.
pub fn clock_is_set() -> bool {
    #[cfg(debug_assertions)]
    return test_clock::file().is_some();
    #[cfg(not(debug_assertions))]
    false
}

/// Back to the computer's clock for every process of the board until its server starts again, with `why` in the log.
///
/// The caller found that a moved clock would reach what belongs to a person (a clean-up that goes by age deletes real
/// folders). Debug builds only, as the clock itself; nothing happens when no clock is set.
#[cfg(debug_assertions)]
pub fn refuse_clock(why: &str) {
    test_clock::refuse(why);
}

/// Called by the server once it has its port: ends what [`refuse_clock`] told the board's processes last time. When
/// they could not be told, the clock is refused from the start.
#[cfg(debug_assertions)]
pub fn start_clock() {
    test_clock::start();
}

/// [`refuse_clock`] when `file`, the SQLite database in use, is in a folder of the person's own board. Debug builds only.
#[cfg(debug_assertions)]
pub fn keep_clock_off_own_database(file: &std::path::Path) {
    if clock_is_set() && test_clock::is_persons(file, &crate::config::home_dir()) {
        test_clock::refuse(&format!(
            "the database in use is one of your own board (KANBAN_DATABASE_URL: {})",
            file.display()
        ));
    }
}

/// The clock a test can move (debug builds only).
#[cfg(debug_assertions)]
mod test_clock {
    use std::ffi::OsString;
    use std::path::{Component, Path, PathBuf};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{LazyLock, Mutex};
    use std::time::Duration;

    use chrono::{DateTime, TimeDelta, Utc};
    use serde_json::Value;

    use crate::config;

    /// Names the file that holds the seconds to add.
    const VARIABLE: &str = "KANBAN_TEST_CLOCK";
    /// The folders a board of its own must name: what goes by age is deleted in them and nowhere else.
    const REQUIRED: [&str; 3] = ["KANBAN_CONFIG_DIR", "KANBAN_DB_PATH", "KANBAN_WORKSPACE_ROOT"];
    /// More folders a process may name.
    const OPTIONAL: [&str; 2] = ["KANBAN_UPLOADS_DIR", "KANBAN_AI_RUNS_DIR"];
    /// A hundred years: more is taken for a mistake, as a time past the year 9999 cannot be stored.
    const MOST_S: i64 = 100 * 366 * 86_400;

    /// The clock file, or why this process does not use it; `None` when the variable is not set.
    static CLOCK: LazyLock<Option<Result<PathBuf, String>>> = LazyLock::new(|| {
        let set = |name: &str| std::env::var_os(name).filter(|v| !v.is_empty());
        let path = PathBuf::from(set(VARIABLE)?);
        // the server decided for its runner, and starts it without the variable when it refused
        if set("KANBAN_IN_RUNNER").is_some() {
            return Some(Ok(path));
        }
        let saved = Saved { data_folder: config::get_data_folder(), database: config::get_section("database") };
        Some(own_board(set, &config::home_dir(), &saved).map(|()| path))
    });
    /// Whether the log says which clock this process uses.
    static SAID: AtomicBool = AtomicBool::new(false);
    /// Whether [`refuse`] was called.
    static REFUSED: AtomicBool = AtomicBool::new(false);
    static READING: Mutex<Reading> = Mutex::new(Reading { last: None, said: false });

    /// What `config.json` says of where the board's data is.
    pub(super) struct Saved {
        pub(super) data_folder: Option<PathBuf>,
        pub(super) database: serde_json::Map<String, Value>,
    }

    /// Whether the process has a board of its own, or why not: a moved clock deletes what is past its keeping time
    /// and dates new rows in the future, and setting it back undoes neither.
    pub(super) fn own_board(set: impl Fn(&str) -> Option<OsString>, home: &Path, saved: &Saved) -> Result<(), String> {
        let missing: Vec<&str> = REQUIRED.into_iter().filter(|name| set(name).is_none()).collect();
        if !missing.is_empty() {
            return Err(format!("set {} too, to folders of a board of its own", missing.join(" and ")));
        }
        let persons = persons_folders(home);
        for name in REQUIRED.into_iter().chain(OPTIONAL) {
            let Some(value) = set(name) else { continue };
            let path = real(&config::expanduser(&value.to_string_lossy()));
            // the sweep deletes folders right in the workspace folder, so that one may not hold a person's either
            let holds = |folder: &PathBuf| name == "KANBAN_WORKSPACE_ROOT" && folder.starts_with(&path);
            if persons.iter().any(|folder| path.starts_with(folder) || holds(folder)) {
                return Err(format!("{name} is in the folders of your own board or holds them ({})", path.display()));
            }
        }
        if let Some(folder) = &saved.data_folder {
            return Err(format!("config.json in KANBAN_CONFIG_DIR names a data folder ({})", folder.display()));
        }
        let engine = saved.database.get("engine").and_then(Value::as_str).unwrap_or("sqlite");
        // `keep_clock_off_own_database` looks at the file a KANBAN_DATABASE_URL names, once it is read
        if engine != "sqlite" && set("KANBAN_DATABASE_URL").is_none() {
            return Err(format!("config.json in KANBAN_CONFIG_DIR names a {engine} database"));
        }
        Ok(())
    }

    /// Where a person's own board keeps its data and its ticket folders.
    fn persons_folders(home: &Path) -> [PathBuf; 2] {
        [home.join(".kanban-board"), home.join("kanban-workspace")].map(|folder| real(&folder))
    }

    /// Whether `path` is in a folder of the person's own board.
    pub(super) fn is_persons(path: &Path, home: &Path) -> bool {
        let path = real(path);
        persons_folders(home).iter().any(|folder| path.starts_with(folder))
    }

    /// `path` without links and `..`, also when a part of it does not exist yet.
    fn real(path: &Path) -> PathBuf {
        let absolute = std::path::absolute(path).unwrap_or_else(|_| path.to_path_buf());
        for known in absolute.ancestors() {
            let (Ok(mut found), Ok(rest)) = (known.canonicalize(), absolute.strip_prefix(known)) else { continue };
            let mut back = false;
            for part in rest.components() {
                if part == Component::ParentDir {
                    found.pop();
                    back = true;
                } else {
                    found.push(part);
                }
            }
            // after a `..` the path may be one that exists, behind a link
            return if back { real(&found) } else { found };
        }
        absolute
    }

    /// The clock file this process uses.
    pub(super) fn file() -> Option<&'static Path> {
        let clock = CLOCK.as_ref()?;
        if REFUSED.load(Ordering::Relaxed) {
            return None;
        }
        if !SAID.swap(true, Ordering::Relaxed) {
            match clock {
                Ok(path) => {
                    tracing::warn!("{VARIABLE}: the server's time is moved by the seconds in {}", path.display());
                }
                Err(why) => tracing::error!("{VARIABLE} is ignored: {why}"),
            }
        }
        let path = clock.as_deref().ok()?;
        if let Ok(why) = std::fs::read_to_string(refusal(path)) {
            stop(&format!("another process of the board refused it: {why}"));
            return None;
        }
        Some(path)
    }

    /// The file beside the clock file that tells the other processes of the board (the AI runner, the stdio MCP server)
    /// that one refused the clock: they cannot see an import or a change of folder by themselves.
    fn refusal(path: &Path) -> PathBuf {
        let mut name = path.as_os_str().to_owned();
        name.push(".refused");
        name.into()
    }

    pub(super) fn start() {
        if let Some(Ok(path)) = CLOCK.as_ref()
            && let Err(err) = try_telling(path)
        {
            stop(&format!("a refusal could not be told to the other processes, beside {}: {err}", path.display()));
        }
    }

    /// Writes the file of a refusal and removes it, also one of the last start.
    pub(super) fn try_telling(path: &Path) -> std::io::Result<()> {
        std::fs::write(refusal(path), "")?;
        std::fs::remove_file(refusal(path))
    }

    pub(super) fn refuse(why: &str) {
        let Some(path) = file() else { return };
        stop(why);
        if let Err(err) = std::fs::write(refusal(path), why) {
            tracing::error!("{VARIABLE}: the other processes of the board could not be told: {err}");
        }
    }

    fn stop(why: &str) {
        if !REFUSED.swap(true, Ordering::Relaxed) {
            tracing::error!("{VARIABLE} is ignored until the board is started again: {why}");
        }
    }

    pub(super) fn shift(real: DateTime<Utc>) -> DateTime<Utc> {
        let Some(path) = file() else { return real };
        real + READING.lock().unwrap_or_else(|e| e.into_inner()).added(path)
    }

    /// What the process knows of its clock file from one reading to the next.
    #[derive(Default)]
    pub(super) struct Reading {
        /// The last number read, until the file is found missing or without one.
        last: Option<TimeDelta>,
        /// Whether the log says what is wrong with the file, so that it does so once and not at every call.
        said: bool,
    }

    impl Reading {
        /// The time the file adds now.
        pub(super) fn added(&mut self, path: &Path) -> TimeDelta {
            let mut read = seconds_in(path);
            // the first reading of all may meet the moment between emptying and writing
            for _ in 0..3 {
                if !matches!(read, Ok(None)) || self.last.is_some() || self.said {
                    break;
                }
                std::thread::sleep(Duration::from_millis(2));
                read = seconds_in(path);
            }
            match (read, self.last) {
                (Ok(Some(added)), _) => {
                    *self = Reading { last: Some(added), said: false };
                    added
                }
                (Ok(None), Some(last)) => last,
                (Ok(None), None) => {
                    self.say(path, "is empty; adding nothing");
                    TimeDelta::zero()
                }
                (Err(why), _) => {
                    self.last = None;
                    self.say(path, &format!("{why}; adding nothing"));
                    TimeDelta::zero()
                }
            }
        }

        fn say(&mut self, path: &Path, what: &str) {
            if !std::mem::replace(&mut self.said, true) {
                tracing::warn!("{VARIABLE}: {} {what}", path.display());
            }
        }
    }

    /// The whole seconds the file holds, `None` when it is empty, or why it gives none: it cannot be read, holds no
    /// whole number, or one past `MOST_S`.
    pub(super) fn seconds_in(path: &Path) -> Result<Option<TimeDelta>, &'static str> {
        let text = std::fs::read_to_string(path).map_err(|_| "cannot be read")?;
        if text.is_empty() {
            return Ok(None);
        }
        let seconds: i64 = text.trim().parse().map_err(|_| "holds no whole number of seconds")?;
        if seconds.unsigned_abs() > MOST_S.unsigned_abs() {
            return Err("holds more than a hundred years of seconds");
        }
        Ok(Some(TimeDelta::seconds(seconds)))
    }
}

/// `datetime.now(timezone.utc).isoformat()`.
pub fn now_iso() -> String {
    iso(&now())
}

/// `dt.isoformat()` for an aware datetime: microseconds only when they are not zero, offset as `+HH:MM`.
pub fn iso<Tz: TimeZone>(dt: &DateTime<Tz>) -> String
where
    Tz::Offset: std::fmt::Display,
{
    let micros = dt.nanosecond() / 1_000;
    let base = dt.format("%Y-%m-%dT%H:%M:%S");
    let offset = dt.format("%:z");
    if micros == 0 { format!("{base}{offset}") } else { format!("{base}.{micros:06}{offset}") }
}

/// `dt.isoformat()` for a naive datetime (no offset).
pub fn iso_naive(dt: &NaiveDateTime) -> String {
    let micros = dt.nanosecond() / 1_000;
    let base = dt.format("%Y-%m-%dT%H:%M:%S");
    if micros == 0 { format!("{base}") } else { format!("{base}.{micros:06}") }
}

/// `dt.isoformat(timespec="milliseconds")` for an aware datetime.
pub fn iso_millis<Tz: TimeZone>(dt: &DateTime<Tz>) -> String
where
    Tz::Offset: std::fmt::Display,
{
    dt.to_rfc3339_opts(SecondsFormat::Millis, false)
}

/// What `datetime.fromisoformat` gave: a time with its offset, or one without (`Naive`), or a bare date.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Parsed {
    Aware(DateTime<FixedOffset>),
    Naive(NaiveDateTime),
}

impl Parsed {
    /// The instant, reading a naive value as UTC (what the server does with `replace(tzinfo=UTC)`).
    pub fn utc(&self) -> DateTime<Utc> {
        match self {
            Parsed::Aware(dt) => dt.with_timezone(&Utc),
            Parsed::Naive(dt) => Utc.from_utc_datetime(dt),
        }
    }
}

/// `datetime.fromisoformat(text)` of Python 3.12, exactly (`isoformat`): `None` where Python raises `ValueError`.
/// The text is taken as it is: white space around it is refused, as Python refuses it, so a caller strips where the
/// Python code strips.
///
/// An offset with a fraction of a second (`+05:30:15.5`, which Python accepts) keeps its whole seconds as the
/// offset of the value; the instant is exact.
pub fn parse_iso(text: &str) -> Option<Parsed> {
    let (wall, offset) = isoformat::parts(text)?;
    let Some((seconds, micros)) = offset else { return Some(Parsed::Naive(wall)) };
    let tz = FixedOffset::east_opt(seconds)?;
    let utc = wall
        .checked_sub_signed(Duration::seconds(i64::from(seconds)))?
        .checked_sub_signed(Duration::microseconds(i64::from(micros)))?;
    Some(Parsed::Aware(DateTime::from_naive_utc_and_offset(utc, tz)))
}

/// `datetime.fromisoformat(text)` as its parts: the wall time as written, and the offset in whole seconds when the
/// text has one.
pub fn isoformat_parts(text: &str) -> Option<(NaiveDateTime, Option<i32>)> {
    let (wall, offset) = isoformat::parts(text)?;
    Some((wall, offset.map(|(seconds, _)| seconds)))
}

/// Above this a number is milliseconds since the epoch, not seconds (Pydantic's watershed).
const MS_WATERSHED: i64 = 20_000_000_000;

/// What Pydantic reads for an `Optional[datetime]` that arrives as text (a query string): not `fromisoformat`, but
/// its own reader. A date and a time (`T`, `t`, a space or `_` between them; `HH:MM` with optional seconds and a
/// fraction after `.` or `,`; `Z`, `z` or `±HH:MM` / `±HHMM`), a date alone (midnight), or a number: seconds since
/// the epoch, milliseconds when it is larger than 2e10, read as UTC. `None` where Pydantic answers 422.
pub fn parse_query_datetime(text: &str) -> Option<Parsed> {
    let parsed = match rfc3339(text.as_bytes()) {
        Some(parsed) => parsed,
        None => Parsed::Aware(unix_time(text)?.fixed_offset()),
    };
    // a Python datetime is in the years 1 to 9999
    let wall = match &parsed {
        Parsed::Aware(at) => at.naive_local(),
        Parsed::Naive(at) => *at,
    };
    (1..=9999).contains(&wall.year()).then_some(parsed)
}

/// Two ASCII digits at `at`.
fn two_digits(s: &[u8], at: usize) -> Option<u32> {
    match (s.get(at)?, s.get(at + 1)?) {
        (a @ b'0'..=b'9', b @ b'0'..=b'9') => Some(u32::from(a - b'0') * 10 + u32::from(b - b'0')),
        _ => None,
    }
}

/// `YYYY-MM-DD`, then nothing or a separator and a time with an optional zone.
fn rfc3339(s: &[u8]) -> Option<Parsed> {
    if s.len() < 10 || s[4] != b'-' || s[7] != b'-' {
        return None;
    }
    let year = two_digits(s, 0)? * 100 + two_digits(s, 2)?;
    let date = NaiveDate::from_ymd_opt(i32::try_from(year).ok()?, two_digits(s, 5)?, two_digits(s, 8)?)?;
    if s.len() == 10 {
        return Some(Parsed::Naive(date.and_hms_opt(0, 0, 0)?));
    }
    if !matches!(s[10], b'T' | b't' | b' ' | b'_') {
        return None;
    }
    let (hour, minute) = (two_digits(s, 11)?, two_digits(s, 14)?);
    if s.get(13) != Some(&b':') {
        return None;
    }
    let mut at = 16;
    let (mut second, mut micros) = (0, 0);
    if s.get(at) == Some(&b':') {
        second = two_digits(s, at + 1)?;
        at += 3;
        if matches!(s.get(at), Some(b'.' | b',')) {
            at += 1;
            let start = at;
            while s.get(at).is_some_and(u8::is_ascii_digit) {
                // the digits after the sixth are dropped
                if at - start < 6 {
                    micros = micros * 10 + u32::from(s[at] - b'0');
                }
                at += 1;
            }
            if at == start {
                return None;
            }
            micros *= 10u32.pow(6 - (at - start).min(6) as u32);
        }
    }
    let wall = date.and_hms_micro_opt(hour, minute, second, micros).filter(|_| second < 60)?;
    let rest = &s[at..];
    let (sign, zone) = match rest {
        [] => return Some(Parsed::Naive(wall)),
        [b'Z' | b'z'] => (1, None),
        [b'+', zone @ ..] => (1, Some(zone)),
        [b'-', zone @ ..] => (-1, Some(zone)),
        // U+2212, the minus sign
        [0xe2, 0x88, 0x92, zone @ ..] => (-1, Some(zone)),
        _ => return None,
    };
    let seconds = match zone {
        None => 0,
        Some(zone) => {
            let minutes = match zone.len() {
                4 => two_digits(zone, 2)?,
                5 if zone[2] == b':' => two_digits(zone, 3)?,
                _ => return None,
            };
            let hours = two_digits(zone, 0)?;
            if minutes > 59 || hours > 23 {
                return None;
            }
            sign * i32::try_from(hours * 3600 + minutes * 60).ok()?
        }
    };
    let tz = FixedOffset::east_opt(seconds)?;
    let utc = wall.checked_sub_signed(Duration::seconds(i64::from(seconds)))?;
    Some(Parsed::Aware(DateTime::from_naive_utc_and_offset(utc, tz)))
}

/// A number as a time: `[+-]digits[.digits]` (one of the two groups of digits may be empty), nothing else.
fn unix_time(text: &str) -> Option<DateTime<Utc>> {
    let body = text.strip_prefix(['+', '-']).unwrap_or(text);
    let (whole, fraction) = body.split_once('.').map_or((body, None), |(w, f)| (w, Some(f)));
    let digits = |part: &str| part.bytes().all(|b| b.is_ascii_digit());
    if !digits(whole) || !fraction.is_none_or(digits) || (whole.is_empty() && fraction.is_none_or(str::is_empty)) {
        return None;
    }
    let (seconds, micros) = match fraction {
        None => (text.parse::<i64>().ok()?, 0),
        Some(_) => {
            let mut value = text.parse::<f64>().ok().filter(|v| v.is_finite())?;
            if value.abs() > MS_WATERSHED as f64 {
                value /= 1000.0;
            }
            let floor = value.floor();
            if floor.abs() > 9.0e18 {
                return None;
            }
            (floor as i64, ((value - floor) * 1_000_000.0).round() as i64)
        }
    };
    // a number this large is in milliseconds
    let (seconds, micros) = if seconds.unsigned_abs() > MS_WATERSHED.unsigned_abs() {
        (seconds.div_euclid(1000), micros + seconds.rem_euclid(1000) * 1000)
    } else {
        (seconds, micros)
    };
    let seconds = seconds.checked_add(micros.div_euclid(1_000_000))?;
    DateTime::<Utc>::from_timestamp(seconds, u32::try_from(micros.rem_euclid(1_000_000)).ok()? * 1000)
}

/// `time.time()`: seconds since the epoch as a float, on the clock of [`now`].
pub fn epoch() -> f64 {
    seconds_since_epoch(now())
}

/// [`epoch`] on the computer's own clock, which a test cannot move: for measuring how long something took.
pub fn real_epoch() -> f64 {
    seconds_since_epoch(Utc::now()) // real time: measures how long something took
}

fn seconds_since_epoch(at: DateTime<Utc>) -> f64 {
    at.timestamp() as f64 + f64::from(at.timestamp_subsec_micros()) / 1e6
}

/// `str(uuid.uuid4())`.
pub fn uuid4() -> String {
    uuid::Uuid::new_v4().to_string()
}

/// `uuid.uuid4().hex`.
pub fn uuid4_hex() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

/// `f"{prefix}{uuid.uuid4().hex[:n]}"`: the short ids of rows such as `run_1a2b3c4d5e6f`.
pub fn prefixed_id(prefix: &str, n: usize) -> String {
    let hex = uuid4_hex();
    format!("{prefix}{}", &hex[..n.min(hex.len())])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(debug_assertions)]
    #[test]
    fn the_test_clock_file_holds_whole_seconds_or_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("clock");
        let read = || test_clock::seconds_in(&file).map(|found| found.map(|d| d.num_seconds()));
        assert!(read().is_err(), "a missing file");
        for (text, seconds) in [("28800\n", Some(28_800)), (" -60 ", Some(-60)), ("0", Some(0)), ("", None)] {
            std::fs::write(&file, text).unwrap();
            assert_eq!(read(), Ok(seconds), "{text:?}");
        }
        for text in ["   ", "soon", "1.5", "8h", "99999999999999999999", "9999999999999"] {
            std::fs::write(&file, text).unwrap();
            assert!(read().is_err(), "{text:?}");
        }
    }

    /// `echo 60 > clock` empties the file before it writes: a time read in between is not the real one.
    #[cfg(debug_assertions)]
    #[test]
    fn while_the_clock_file_is_empty_the_last_number_stays() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("clock");
        let mut reading = test_clock::Reading::default();
        let mut added = |text: &str| {
            std::fs::write(&file, text).unwrap();
            reading.added(&file).num_seconds()
        };
        assert_eq!(added(""), 0, "empty from the start");
        assert_eq!(added("28800"), 28_800);
        assert_eq!(added(""), 28_800);
        assert_eq!(added("60"), 60);
        assert_eq!(added(""), 60);
        assert_eq!(added("soon"), 0);
        assert_eq!(added(""), 0, "no number since the bad one");
    }

    #[cfg(debug_assertions)]
    #[test]
    fn the_test_clock_needs_a_board_of_its_own() {
        use std::collections::HashMap;
        use std::ffi::OsString;

        let home = tempfile::tempdir().unwrap();
        let sandbox = tempfile::tempdir().unwrap();
        let own = |name: &str| sandbox.path().join(name).into_os_string();
        let good: HashMap<&str, OsString> = HashMap::from([
            ("KANBAN_CONFIG_DIR", own("config")),
            ("KANBAN_DB_PATH", own("data/kanban.db")),
            ("KANBAN_WORKSPACE_ROOT", own("workspace")),
        ]);
        let saved = |data: Option<&str>, engine: Option<&str>| test_clock::Saved {
            data_folder: data.map(Into::into),
            database: engine.map(|e| ("engine".to_string(), e.into())).into_iter().collect(),
        };
        let check = |env: &HashMap<&str, OsString>, config: &test_clock::Saved| {
            test_clock::own_board(|name| env.get(name).cloned(), home.path(), config)
        };
        let with = |name: &'static str, value: OsString| {
            let mut env = good.clone();
            env.insert(name, value);
            env
        };
        let nothing = saved(None, None);
        assert_eq!(check(&good, &nothing), Ok(()));
        assert_eq!(check(&good, &saved(None, Some("sqlite"))), Ok(()));

        for name in ["KANBAN_CONFIG_DIR", "KANBAN_DB_PATH", "KANBAN_WORKSPACE_ROOT"] {
            let mut env = good.clone();
            env.remove(name);
            assert!(check(&env, &nothing).unwrap_err().contains(name), "without {name}");
        }
        let persons = |rest: &str| home.path().join(rest).into_os_string();
        for (name, value) in [
            ("KANBAN_CONFIG_DIR", persons(".kanban-board")),
            ("KANBAN_DB_PATH", persons(".kanban-board/kanban.db")),
            ("KANBAN_DB_PATH", persons("x/../.kanban-board/kanban.db")),
            ("KANBAN_DB_PATH", persons("missing/../.kanban-board/kanban.db")),
            ("KANBAN_WORKSPACE_ROOT", persons("kanban-workspace")),
            ("KANBAN_WORKSPACE_ROOT", persons("")),
            ("KANBAN_UPLOADS_DIR", persons(".kanban-board/uploads")),
        ] {
            // `..` leaves a folder that is there
            std::fs::create_dir_all(home.path().join("x")).unwrap();
            let why = check(&with(name, value.clone()), &nothing).unwrap_err();
            assert!(why.contains(name), "{value:?}: {why}");
        }
        #[cfg(unix)]
        {
            std::fs::create_dir_all(home.path().join("kanban-workspace")).unwrap();
            std::os::unix::fs::symlink(home.path().join("kanban-workspace"), sandbox.path().join("link")).unwrap();
            assert!(check(&with("KANBAN_WORKSPACE_ROOT", own("link")), &nothing).is_err(), "a link to the real one");
        }

        assert!(check(&good, &saved(Some("/data"), None)).is_err(), "a data folder wins over KANBAN_DB_PATH");
        let server = saved(None, Some("postgresql"));
        assert!(check(&good, &server).is_err(), "a server database wins over KANBAN_DB_PATH");
        assert_eq!(check(&with("KANBAN_DATABASE_URL", "sqlite:///x.db".into()), &server), Ok(()));
        assert!(test_clock::is_persons(&home.path().join("x/../.kanban-board/kanban.db"), home.path()));
        assert!(!test_clock::is_persons(&sandbox.path().join("kanban.db"), home.path()));
    }

    #[test]
    fn a_refusal_needs_a_folder_it_can_be_written_in() {
        let dir = tempfile::tempdir().unwrap();
        let clock = dir.path().join("clock");
        std::fs::write(dir.path().join("clock.refused"), "the last start").unwrap();
        test_clock::try_telling(&clock).unwrap();
        assert!(!dir.path().join("clock.refused").exists());
        assert!(test_clock::try_telling(&dir.path().join("missing/clock")).is_err());
    }

    /// Without the variable (no test of this process sets it) the clock is the computer's and a loop sleeps its pause.
    #[test]
    fn without_the_variable_the_clock_is_the_computers() {
        let before = Utc::now(); // real time: compared with the clock under test
        let at = now();
        assert!(before <= at && at <= Utc::now()); // real time: compared with the clock under test
        assert_eq!(nap(std::time::Duration::from_secs(3600)).as_secs(), 3600);
    }

    #[test]
    fn iso_matches_python() {
        let dt = Utc.with_ymd_and_hms(2026, 11, 11, 14, 30, 43).unwrap();
        assert_eq!(iso(&dt), "2026-11-11T14:30:43+00:00");
        let dt = dt + chrono::Duration::microseconds(123_456);
        assert_eq!(iso(&dt), "2026-11-11T14:30:43.123456+00:00");
        let dt = dt.with_timezone(&FixedOffset::east_opt(7 * 3600).unwrap());
        assert_eq!(iso(&dt), "2026-11-11T21:30:43.123456+07:00");
        assert_eq!(iso_millis(&dt), "2026-11-11T21:30:43.123+07:00");
    }

    #[test]
    fn parses_what_python_parses() {
        let p = parse_iso("2026-11-11T14:30:43.123456+00:00").unwrap();
        assert_eq!(iso(&p.utc()), "2026-11-11T14:30:43.123456+00:00");
        assert!(matches!(parse_iso("2026-11-11 14:30"), Some(Parsed::Naive(_))));
        assert!(matches!(parse_iso("2026-11-11"), Some(Parsed::Naive(_))));
        assert_eq!(iso(&parse_iso("2026-11-11T14:30:43Z").unwrap().utc()), "2026-11-11T14:30:43+00:00");
        assert_eq!(iso(&parse_iso("2026-11-11T21:30:43.5+07:00").unwrap().utc()), "2026-11-11T14:30:43.500000+00:00");
        assert!(parse_iso("yesterday").is_none());
        assert!(parse_iso("2026-13-01").is_none());
        // what a lenient reader takes and Python refuses (the whole list is in `tests/parse_iso.rs`)
        assert!(parse_iso(" 2026-11-11T14:30:43+00:00 ").is_none());
        assert!(parse_iso("2026-11-11T14:30:43z").is_none());
        assert!(parse_iso("2026-11-11T1:2:3").is_none());
        // and what Python takes that a lenient reader did not
        assert_eq!(parse_iso("20261111T143043Z").map(|p| iso(&p.utc())).as_deref(), Some("2026-11-11T14:30:43+00:00"));
        assert_eq!(
            isoformat_parts("2026-W46-3").map(|(wall, _)| iso_naive(&wall)).as_deref(),
            Some("2026-11-11T00:00:00")
        );
    }
}
