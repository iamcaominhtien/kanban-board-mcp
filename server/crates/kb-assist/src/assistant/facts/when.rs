//! The words of a moment, as every screen of the board writes a time: "14:18" today, "yesterday, 14:18",
//! "24 Dec, 14:18", with the year when it is another one.

use chrono::{DateTime, Datelike, Days, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Utc};
use kb_ai::store::parse_iso;
use kb_base::time;

/// The words of `at` for somebody who reads them at `now`.
pub(super) fn words(at: DateTime<Utc>, now: DateTime<Local>) -> String {
    let at = at.with_timezone(&now.timezone());
    let clock = at.format("%H:%M");
    let (day, today) = (at.date_naive(), now.date_naive());
    if day == today {
        clock.to_string()
    } else if Some(day) == today.pred_opt() {
        format!("yesterday, {clock}")
    } else {
        format!("{}, {clock}", day_words(day, today))
    }
}

/// `24 Dec`, with the year when it is another one.
pub(super) fn day_words(day: NaiveDate, today: NaiveDate) -> String {
    if day.year() == today.year() { day.format("%-d %b").to_string() } else { day.format("%-d %b %Y").to_string() }
}

/// The words of a stored time; the text as it is when it is no time.
pub(super) fn stored(at: &str, now: DateTime<Local>) -> String {
    parse_iso(Some(at)).map_or_else(|| at.to_string(), |parsed| words(parsed.to_utc(), now))
}

/// The moment of a stored time.
pub(super) fn moment(at: &str) -> Option<DateTime<Utc>> {
    parse_iso(Some(at)).map(|parsed| parsed.to_utc())
}

/// The moment the tool was given: a date (its first minute on the person's clock), a date and time of that clock, or a
/// time with its offset. None: it is none of these.
#[must_use]
pub fn given(text: &str) -> Option<DateTime<Utc>> {
    let text = text.trim();
    if let Ok(at) = DateTime::parse_from_rfc3339(text) {
        return Some(at.to_utc());
    }
    let local = ["%Y-%m-%dT%H:%M:%S%.f", "%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M"]
        .iter()
        .find_map(|form| NaiveDateTime::parse_from_str(text, form).ok())
        .or_else(|| NaiveDate::parse_from_str(text, "%Y-%m-%d").ok().map(|day| day.and_time(NaiveTime::default())))?;
    time::local_now().timezone().from_local_datetime(&local).earliest().map(|at| at.to_utc())
}

/// Yesterday at 18:00 of the person's clock: where "since yesterday" starts.
pub(super) fn yesterday_evening(now: DateTime<Local>) -> DateTime<Utc> {
    let yesterday = now.date_naive().checked_sub_days(Days::new(1)).unwrap_or_else(|| now.date_naive());
    let evening = NaiveTime::from_hms_opt(18, 0, 0).unwrap_or_default();
    // a clock change can take an hour away: the earliest reading of 18:00, else a day before now
    now.timezone()
        .from_local_datetime(&yesterday.and_time(evening))
        .earliest()
        .map_or_else(|| now.to_utc() - chrono::Duration::days(1), |at| at.to_utc())
}

#[cfg(test)]
mod tests {
    use chrono::{Local, NaiveDate, TimeZone};

    use super::{given, words, yesterday_evening};

    fn local(y: i32, m: u32, d: u32, h: u32, min: u32) -> chrono::DateTime<Local> {
        let at = NaiveDate::from_ymd_opt(y, m, d).and_then(|day| day.and_hms_opt(h, min, 0));
        Local.from_local_datetime(&at.unwrap_or_default()).earliest().unwrap_or_default()
    }

    #[test]
    fn a_time_is_written_as_on_every_screen() {
        let now = local(2026, 3, 10, 15, 0);
        assert_eq!(words(local(2026, 3, 10, 8, 5).to_utc(), now), "08:05");
        assert_eq!(words(local(2026, 3, 9, 23, 52).to_utc(), now), "yesterday, 23:52");
        assert_eq!(words(local(2026, 3, 2, 14, 18).to_utc(), now), "2 Mar, 14:18");
        assert_eq!(words(local(2025, 12, 24, 14, 18).to_utc(), now), "24 Dec 2025, 14:18");
    }

    #[test]
    fn the_tool_takes_a_day_a_time_of_the_clock_or_one_with_an_offset() {
        assert_eq!(given("2026-03-10"), Some(local(2026, 3, 10, 0, 0).to_utc()));
        assert_eq!(given("2026-03-10T08:05"), Some(local(2026, 3, 10, 8, 5).to_utc()));
        assert_eq!(
            given(" 2026-03-10T08:05:00+07:00 ").map(|at| at.to_rfc3339()).as_deref(),
            Some("2026-03-10T01:05:00+00:00")
        );
        assert_eq!(given("last week"), None);
    }

    #[test]
    fn since_yesterday_starts_at_18_00() {
        let now = local(2026, 3, 10, 7, 0);
        assert_eq!(yesterday_evening(now), local(2026, 3, 9, 18, 0).to_utc());
        assert_eq!(yesterday_evening(local(2026, 3, 1, 23, 0)), local(2026, 2, 28, 18, 0).to_utc());
    }
}
