//! The settings of a project's round (`ai_project_settings.ops`, key `board_ai`), the values they may take and when
//! the next full round is due.

use std::collections::BTreeMap;

use chrono::{DateTime, Datelike, Days, Duration, NaiveDate, NaiveTime, TimeZone};
use kb_ai::store::{change_settings, get_settings, loads};
use kb_base::{ApiError, pyjson};
use kb_db::Session;
use kb_db::entities::ai_project_settings;
use kb_db::sea_orm::DbErr;
use serde::Deserialize;
use serde_json::{Map, Value, json};

use crate::assistant::settings::default_health;
use crate::assistant::tidy::may::{self, Choice, Kind};

/// The key of the round's settings inside `ai_project_settings.ops`.
const KEY: &str = "board_ai";
/// The models a round may use, smallest first.
pub const MODELS: [&str; 3] = ["haiku", "sonnet", "opus"];
/// The efforts a round may use.
pub const EFFORTS: [&str; 3] = ["low", "medium", "high"];

/// The values a round starts with: the board health defaults and what rounds added.
pub fn defaults() -> Map<String, Value> {
    let mut map = default_health();
    map.insert("every_minutes".into(), json!(60));
    map.insert("ai".into(), json!(false));
    map.insert("ask_teams".into(), json!(false));
    map.insert("model".into(), json!("haiku"));
    map.insert("effort".into(), json!("low"));
    map.insert("chosen".into(), Value::Null);
    map.insert("learned".into(), Value::Null);
    map
}

/// What Board AI may do, kind by kind, as it is in force: nothing is "Does it" until the owner chose.
pub fn may_of(map: &Map<String, Value>) -> BTreeMap<Kind, Choice> {
    let chosen = map.get("chosen").is_some_and(pyjson::truthy);
    may::choices(map.get("may"), chosen)
}

/// `health.may` of a change: the kinds it names, each with a choice that kind may have.
fn check_may(value: &Value) -> Result<Value, ApiError> {
    let wrong = || ApiError::unprocessable("health.may must be a choice for each kind it names.");
    let given = value.as_object().ok_or_else(wrong)?;
    for (kind, choice) in given {
        let Some(known) = Kind::of(kind).filter(|known| known.is_setting()) else {
            return Err(ApiError::unprocessable(format!("health.may.{kind:.40} is no kind of change.")));
        };
        let choice = choice.as_str().and_then(Choice::of);
        if choice.is_none() || (choice == Some(Choice::Does) && known.asks_at_most()) {
            let allowed = if known.asks_at_most() { "asks or leaves" } else { "does, asks or leaves" };
            return Err(ApiError::unprocessable(format!("health.may.{kind} must be {allowed}.")));
        }
    }
    Ok(value.clone())
}

/// The settings of one project's round, read from what is stored.
#[derive(Debug, Clone, PartialEq)]
pub struct Config {
    /// Whether the board makes rounds by itself at all.
    pub on: bool,
    /// The local time of the full round.
    pub time: NaiveTime,
    /// The weekdays of the full round, Monday = 0, without the weekend switch.
    pub days: Vec<u32>,
    /// Days without activity after which a ticket in progress is stuck.
    pub stuck_days: i64,
    /// How many tickets one person or team may have in progress.
    pub wip_limit: i64,
    /// How many findings the panel shows.
    pub max_insights: i64,
    /// Whether a dismissed finding comes back when it got worse.
    pub return_if_worse: bool,
    /// Whether Saturday and Sunday have a full round too.
    pub weekend: bool,
    /// Minutes between two looks; 0 is off.
    pub every_minutes: i64,
    /// Whether AI may help with the full round.
    pub ai: bool,
    /// Whether Board AI asks a team that is quiet how it is going.
    pub ask_teams: bool,
    /// The model of the AI part.
    pub model: String,
    /// The effort of the AI part.
    pub effort: String,
    /// When the board first kept rounds for this project (RFC 3339); None: before it made rounds at all.
    pub since: Option<String>,
}

/// `"HH:MM"` as a time of day.
fn clock(text: &str) -> Option<NaiveTime> {
    let (hour, minute) = text.split_once(':')?;
    let digits = |part: &str| part.len() <= 2 && !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit());
    if !digits(hour) || minute.len() != 2 || !digits(minute) {
        return None;
    }
    NaiveTime::from_hms_opt(hour.parse().ok()?, minute.parse().ok()?, 0)
}

impl Config {
    /// The settings of `map`; a value that cannot be used counts as its default.
    pub fn from_map(map: &Map<String, Value>) -> Self {
        let number = |key: &str, fallback: i64| map.get(key).and_then(Value::as_i64).unwrap_or(fallback);
        let flag = |key: &str, fallback: bool| map.get(key).map_or(fallback, pyjson::truthy);
        let one_of = |key: &str, allowed: &[&str]| {
            let stored = map.get(key).and_then(Value::as_str);
            stored.filter(|v| allowed.contains(v)).unwrap_or(allowed[0]).to_string()
        };
        let days = map.get("days").and_then(Value::as_array).map_or_else(
            || vec![0, 1, 2, 3, 4],
            |list| list.iter().filter_map(Value::as_u64).filter(|d| *d < 7).map(|d| d as u32).collect(),
        );
        let time = map.get("time").and_then(Value::as_str).and_then(clock);
        Self {
            on: flag("on", true),
            time: time.or_else(|| clock("08:00")).unwrap_or_default(),
            days,
            stuck_days: number("stuck_days", 3).max(1),
            wip_limit: number("wip_limit", 3).max(1),
            max_insights: number("max_insights", 8).max(0),
            return_if_worse: flag("return_if_worse", true),
            weekend: flag("weekend", false),
            every_minutes: number("every_minutes", 60).max(0),
            ai: flag("ai", false),
            ask_teams: flag("ask_teams", false),
            model: one_of("model", &MODELS),
            effort: one_of("effort", &EFFORTS),
            since: map.get("since").and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string),
        }
    }

    /// Whether a full round is made on the weekday of `date`.
    pub fn works_on(&self, date: NaiveDate) -> bool {
        let day = date.weekday().num_days_from_monday();
        self.days.contains(&day) || (self.weekend && day >= 5)
    }

    /// The moment of the full round on `date` in the zone of `now`; an hour later when the clocks skip over it, the
    /// first of the two when they pass it twice.
    pub fn due_on<Tz: TimeZone>(&self, now: &DateTime<Tz>, date: NaiveDate) -> Option<DateTime<Tz>> {
        let wanted = date.and_time(self.time);
        let zone = now.timezone();
        zone.from_local_datetime(&wanted)
            .earliest()
            .or_else(|| zone.from_local_datetime(&(wanted + Duration::hours(1))).earliest())
    }

    /// Whether today's full round counts for this project: its time has not passed before rounds were kept here.
    fn counts<Tz: TimeZone>(&self, due: &DateTime<Tz>) -> bool {
        let since = self.since.as_deref().and_then(|s| DateTime::parse_from_rfc3339(s).ok());
        since.is_none_or(|since| since.timestamp() <= due.timestamp())
    }

    /// Today's full round, when its time has come and it still has to be made (the caller knows whether it was).
    pub fn due_now<Tz: TimeZone>(&self, now: &DateTime<Tz>) -> bool {
        let today = now.date_naive();
        self.works_on(today) && self.due_on(now, today).is_some_and(|due| due <= *now && self.counts(&due))
    }

    /// When the next full round by the clock comes; `done_today`: today's was already made.
    pub fn next_full<Tz: TimeZone>(&self, now: &DateTime<Tz>, done_today: bool) -> Option<DateTime<Tz>> {
        let today = now.date_naive();
        (0..=14).filter_map(|ahead| today.checked_add_days(Days::new(ahead))).find_map(|date| {
            if !self.works_on(date) {
                return None;
            }
            let due = self.due_on(now, date)?;
            let wanted = date != today || (!done_today && (due > *now || self.counts(&due)));
            wanted.then_some(due)
        })
    }
}

/// Turns what an older build or another caller stored into values the panel can show and change: a weekend day in
/// `days` is the weekend switch, and a count outside its range is the nearest one inside.
fn normalise(map: &mut Map<String, Value>) {
    if let Some(Value::Array(days)) = map.get_mut("days") {
        let before = days.len();
        days.retain(|day| day.as_u64().is_none_or(|d| d < 5));
        if days.len() != before {
            map.insert("weekend".into(), json!(true));
        }
    }
    for (key, high) in [("stuck_days", 60), ("wip_limit", 20), ("max_insights", 20)] {
        if let Some(n) = map.get(key).and_then(Value::as_i64) {
            map.insert(key.into(), json!(n.clamp(1, high)));
        }
    }
}

/// What is stored under `board_ai` for the project, over the defaults.
fn merged(row: &ai_project_settings::Model) -> Map<String, Value> {
    let mut map = defaults();
    if let Some(Value::Object(stored)) = loads(Some(&row.ops), json!({})).get(KEY) {
        map.extend(stored.clone());
    }
    normalise(&mut map);
    map
}

/// Changes `board_ai` of the project as it is stored at this moment, and commits; the rest of `ops` stays. `edit` gets
/// what is stored under `board_ai` (no defaults).
async fn change(
    session: &Session,
    project_id: &str,
    edit: impl FnOnce(&mut Map<String, Value>) + Send,
) -> Result<ai_project_settings::Model, DbErr> {
    change_settings(session, project_id, |row| {
        let mut all = match loads(Some(&row.ops), json!({})) {
            Value::Object(all) => all,
            _ => Map::new(),
        };
        let mut own = match all.get(KEY) {
            Some(Value::Object(own)) => own.clone(),
            _ => Map::new(),
        };
        edit(&mut own);
        all.insert(KEY.into(), Value::Object(own));
        row.ops = pyjson::dumps(&Value::Object(all));
        Ok(())
    })
    .await
}

/// `board_ai` as `edit` makes it from the stored values over the defaults; all of it is stored then.
fn over_defaults(own: &mut Map<String, Value>, edit: impl FnOnce(&mut Map<String, Value>)) {
    let mut map = defaults();
    map.extend(std::mem::take(own));
    normalise(&mut map);
    edit(&mut map);
    normalise(&mut map);
    *own = map;
}

/// The project's stored settings over the defaults. The first read of a project notes when it was (`since`), so a
/// project made after today's round time waits for the next one.
pub async fn stored(session: &Session, project_id: &str) -> Result<Map<String, Value>, DbErr> {
    let mut row = get_settings(session, project_id).await?;
    if !merged(&row).contains_key("since") {
        // only `since`: the note must not write anything a person or another round may be saving
        row = change(session, project_id, |own| {
            own.entry("since").or_insert_with(|| json!(kb_base::time::now_iso()));
        })
        .await?;
    }
    Ok(merged(&row))
}

/// The project's settings.
pub async fn load(session: &Session, project_id: &str) -> Result<Config, DbErr> {
    Ok(Config::from_map(&stored(session, project_id).await?))
}

/// The settings as the API shows them: the known keys only, and `may` as it is in force.
pub fn shown(map: &Map<String, Value>) -> Map<String, Value> {
    let mut out: Map<String, Value> = defaults()
        .into_iter()
        .map(|(key, fallback)| (key.clone(), map.get(&key).cloned().unwrap_or(fallback)))
        .collect();
    out.insert("may".into(), may::choices_value(&may_of(map)));
    out
}

/// The values of `given` that can be saved; keys that are no setting of a round are dropped.
///
/// # Errors
/// 422 that names the field of the first value that is out of range.
pub fn check(given: &Map<String, Value>) -> Result<Map<String, Value>, ApiError> {
    let whole = |value: &Value, low: i64, high: i64| value.as_i64().is_some_and(|n| (low..=high).contains(&n));
    let mut out = Map::new();
    for (key, value) in given {
        if key == "may" {
            out.insert(key.clone(), check_may(value)?);
            continue;
        }
        // the page has shown what Board AI took back by itself
        if key == "learned" && value.is_null() {
            out.insert(key.clone(), Value::Null);
            continue;
        }
        let (ok, expected) = match key.as_str() {
            "on" | "return_if_worse" | "weekend" | "badge_toast" | "ai" | "ask_teams" => {
                (value.is_boolean(), "true or false")
            }
            "time" => (value.as_str().and_then(clock).is_some(), "a time like 08:00"),
            "days" => (
                value.as_array().is_some_and(|days| days.iter().all(|d| whole(d, 0, 6))),
                "a list of days from 0 (Monday) to 6",
            ),
            "stuck_days" => (whole(value, 1, 60), "a whole number from 1 to 60"),
            "wip_limit" | "max_insights" => (whole(value, 1, 20), "a whole number from 1 to 20"),
            "every_minutes" => {
                (value.as_i64() == Some(0) || whole(value, 15, 240), "0 (off) or a whole number from 15 to 240")
            }
            "model" => (value.as_str().is_some_and(|v| MODELS.contains(&v)), "haiku, sonnet or opus"),
            "effort" => (value.as_str().is_some_and(|v| EFFORTS.contains(&v)), "low, medium or high"),
            _ => continue,
        };
        if !ok {
            return Err(ApiError::unprocessable(format!("health.{key} must be {expected}.")));
        }
        out.insert(key.clone(), value.clone());
    }
    Ok(out)
}

/// Saves checked values over the project's settings and commits.
pub async fn save(session: &Session, project_id: &str, mut values: Map<String, Value>) -> Result<(), DbErr> {
    stored(session, project_id).await?;
    change(session, project_id, |own| {
        over_defaults(own, |map| {
            if let Some(Value::Object(named)) = values.remove("may") {
                // the first choice writes every kind as it is shown, so nothing else changes by it
                let mut all = may::choices_value(&may_of(map)).as_object().cloned().unwrap_or_default();
                all.extend(named);
                map.insert("may".into(), Value::Object(all));
                map.insert("chosen".into(), json!(kb_base::time::now_iso()));
            }
            map.extend(values);
        });
    })
    .await?;
    Ok(())
}

/// One of the three choices of the first look and of the settings (issue #540).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    /// "Only tell me": looks and rounds, and nothing is changed or asked of AI.
    Tell,
    /// "Help me": the kinds as they are meant, AI help once a day and teams are asked.
    Help,
    /// "Not here": no looks, no rounds, no note.
    Off,
}

/// What a choice writes over the settings. "Not here" keeps the kinds as they are, for the day it is turned on again.
fn write_mode(map: &mut Map<String, Value>, mode: Mode) {
    map.insert("on".into(), json!(mode != Mode::Off));
    if mode == Mode::Off {
        return;
    }
    let helps = mode == Mode::Help;
    let kinds = may::choices(None, true);
    let all: Map<String, Value> = kinds
        .into_iter()
        .map(|(kind, choice)| {
            let choice = match mode {
                Mode::Tell if kind == Kind::Comment => Choice::Leaves,
                Mode::Tell => Choice::Asks,
                _ => choice,
            };
            (kind.word().to_string(), json!(choice.word()))
        })
        .collect();
    map.insert("may".into(), Value::Object(all));
    map.insert("ai".into(), json!(helps));
    map.insert("ask_teams".into(), json!(helps));
}

/// Takes `mode` as the project's choice and commits. `first`: it is the first look, which gives way to a choice that
/// is already there. Returns `false`, and changes nothing, in that case.
///
/// # Errors
/// When the database fails.
pub async fn choose(session: &Session, project_id: &str, mode: Mode, first: bool, by: &str) -> Result<bool, DbErr> {
    stored(session, project_id).await?;
    let mut taken = false;
    change(session, project_id, |own| {
        taken = first && own.get("chosen").is_some_and(pyjson::truthy);
        if taken {
            return;
        }
        over_defaults(own, |map| {
            write_mode(map, mode);
            let word = match mode {
                Mode::Tell => "tell",
                Mode::Help => "help",
                Mode::Off => "off",
            };
            map.insert("mode".into(), json!(word));
            map.insert("chosen".into(), json!(kb_base::time::now_iso()));
            map.insert("chosen_by".into(), json!(by));
        });
    })
    .await?;
    Ok(!taken)
}

/// Takes `kind` back to "Asks me" after it was undone too often, and keeps what to tell the owner once. `false`, and
/// nothing changes, when it is no longer on "Does it": a person may have chosen since the undos were counted.
pub async fn learned(session: &Session, project_id: &str, kind: Kind) -> Result<bool, DbErr> {
    let mut taken = false;
    change(session, project_id, |own| {
        let mut shown = own.clone();
        over_defaults(&mut shown, |_| {});
        taken = may_of(&shown).get(&kind) == Some(&Choice::Does);
        if !taken {
            return;
        }
        over_defaults(own, |map| {
            let mut all = may::choices_value(&may_of(map)).as_object().cloned().unwrap_or_default();
            all.insert(kind.word().into(), json!(Choice::Asks.word()));
            map.insert("may".into(), Value::Object(all));
            map.insert("learned".into(), json!({"kind": kind.word(), "at": kb_base::time::now_iso()}));
        });
    })
    .await?;
    Ok(taken)
}

#[cfg(test)]
mod tests {
    use chrono_tz_like::Paris;

    use super::*;

    /// Europe/Paris around the two changes of 2027, without a time zone database.
    mod chrono_tz_like {
        use chrono::{Duration, FixedOffset, LocalResult, NaiveDate, NaiveDateTime, TimeZone};

        #[derive(Clone, Copy, Debug)]
        pub struct Paris;

        fn offset(hours: i32) -> FixedOffset {
            FixedOffset::east_opt(hours * 3600).expect("offset")
        }

        fn at(month: u32, day: u32, hour: u32) -> NaiveDateTime {
            NaiveDate::from_ymd_opt(2027, month, day).and_then(|d| d.and_hms_opt(hour, 0, 0)).expect("time")
        }

        impl TimeZone for Paris {
            type Offset = FixedOffset;
            fn from_offset(_: &FixedOffset) -> Self {
                Paris
            }
            fn offset_from_local_date(&self, date: &NaiveDate) -> LocalResult<FixedOffset> {
                self.offset_from_local_datetime(&date.and_hms_opt(12, 0, 0).expect("noon"))
            }
            fn offset_from_local_datetime(&self, local: &NaiveDateTime) -> LocalResult<FixedOffset> {
                if (at(3, 28, 2)..at(3, 28, 3)).contains(local) {
                    LocalResult::None
                } else if (at(10, 31, 2)..at(10, 31, 3)).contains(local) {
                    LocalResult::Ambiguous(offset(2), offset(1))
                } else if (at(3, 28, 3)..at(10, 31, 2)).contains(local) {
                    LocalResult::Single(offset(2))
                } else {
                    LocalResult::Single(offset(1))
                }
            }
            fn offset_from_utc_date(&self, date: &NaiveDate) -> FixedOffset {
                self.offset_from_utc_datetime(&date.and_hms_opt(12, 0, 0).expect("noon"))
            }
            fn offset_from_utc_datetime(&self, utc: &NaiveDateTime) -> FixedOffset {
                let summer = *utc >= at(3, 28, 2) - Duration::hours(1) && *utc < at(10, 31, 3) - Duration::hours(2);
                offset(if summer { 2 } else { 1 })
            }
        }
    }

    fn config(extra: Value) -> Config {
        let mut map = defaults();
        map.extend(extra.as_object().cloned().unwrap_or_default());
        Config::from_map(&map)
    }

    fn at(text: &str) -> DateTime<chrono::FixedOffset> {
        DateTime::parse_from_rfc3339(text).expect("a time")
    }

    #[test]
    fn a_value_out_of_range_is_refused_with_its_field() {
        for (key, fine, wrong) in [
            (
                "every_minutes",
                vec![json!(0), json!(15), json!(240)],
                vec![json!(14), json!(241), json!(-1), json!(37.5)],
            ),
            ("time", vec![json!("08:00"), json!("8:05")], vec![json!("8"), json!("24:00"), json!("08:60")]),
            ("days", vec![json!([]), json!([0, 6])], vec![json!([7]), json!("Mon")]),
            ("ai", vec![json!(true), json!(false)], vec![json!("yes")]),
            ("model", vec![json!("haiku"), json!("opus")], vec![json!("gpt")]),
            ("effort", vec![json!("low"), json!("high")], vec![json!("max")]),
            ("stuck_days", vec![json!(1), json!(60)], vec![json!(0), json!(61)]),
            ("wip_limit", vec![json!(1), json!(20)], vec![json!(0), json!(21), json!(-1)]),
            ("max_insights", vec![json!(1), json!(20)], vec![json!(0), json!(21)]),
        ] {
            let one = |value: &Value| Map::from_iter([(key.to_string(), value.clone())]);
            for value in fine {
                assert_eq!(check(&one(&value)).map_err(|e| e.to_string()), Ok(one(&value)), "{key}={value}");
            }
            for value in wrong {
                let refused = check(&one(&value)).expect_err("out of range");
                assert_eq!(refused.status.as_u16(), 422, "{key}={value}");
                assert!(refused.to_string().contains(&format!("health.{key} must be")), "{key}={value}: {refused}");
            }
        }
    }

    #[test]
    fn what_an_older_build_stored_is_read_as_the_panel_can_show_it() {
        let mut map = defaults();
        let stored = json!({"days": [0, 5, 6], "stuck_days": 0, "wip_limit": 90, "max_insights": 0});
        map.extend(stored.as_object().cloned().expect("object"));
        normalise(&mut map);
        let cfg = Config::from_map(&map);
        assert_eq!((cfg.days, cfg.weekend), (vec![0], true));
        assert_eq!((cfg.stuck_days, cfg.wip_limit, cfg.max_insights), (1, 20, 1));
    }

    #[test]
    fn a_full_round_comes_on_working_days_at_its_time() {
        let cfg = config(json!({}));
        // 2027-01-03 is a Sunday, 2027-01-04 a Monday
        assert!(!cfg.due_now(&at("2027-01-03T08:05:00+01:00")));
        assert!(cfg.due_now(&at("2027-01-04T08:00:00+01:00")));
        assert!(!cfg.due_now(&at("2027-01-04T07:59:00+01:00")));
        assert!(config(json!({"weekend": true})).due_now(&at("2027-01-03T08:05:00+01:00")));
        let friday_afternoon = at("2027-01-08T15:00:00+01:00");
        assert_eq!(cfg.next_full(&friday_afternoon, true), Some(at("2027-01-11T08:00:00+01:00")));
    }

    #[test]
    fn a_project_made_after_the_round_time_waits_for_the_next_day() {
        let cfg = config(json!({"since": "2027-01-04T14:00:00+01:00"}));
        let now = at("2027-01-04T14:00:30+01:00");
        assert!(!cfg.due_now(&now));
        assert_eq!(cfg.next_full(&now, false), Some(at("2027-01-05T08:00:00+01:00")));
        // a later time set today still runs today
        let later = config(json!({"since": "2027-01-04T14:00:00+01:00", "time": "14:01"}));
        assert!(later.due_now(&at("2027-01-04T14:01:00+01:00")));
        // made before the time: the round missed while the board was off is made up
        let before = config(json!({"since": "2027-01-04T07:00:00+01:00"}));
        assert!(before.due_now(&at("2027-01-04T11:00:00+01:00")));
    }

    #[test]
    fn the_days_the_clocks_change_have_one_round_each() {
        let cfg = config(json!({"time": "02:30", "weekend": true}));
        let now = Paris.from_utc_datetime(&at("2027-03-28T12:00:00+00:00").naive_utc());
        let spring = cfg.due_on(&now, now.date_naive()).expect("spring");
        assert_eq!(spring.to_rfc3339(), "2027-03-28T03:30:00+02:00");
        let now = Paris.from_utc_datetime(&at("2027-10-31T12:00:00+00:00").naive_utc());
        let autumn = cfg.due_on(&now, now.date_naive()).expect("autumn");
        assert_eq!(autumn.to_rfc3339(), "2027-10-31T02:30:00+02:00");
    }

    #[test]
    fn a_wrong_value_is_refused_and_named() {
        let given = |value: Value| value.as_object().cloned().expect("object");
        for good in [
            json!({"every_minutes": 0}),
            json!({"every_minutes": 15}),
            json!({"every_minutes": 240}),
            json!({"stuck_days": 60}),
            json!({"wip_limit": 20}),
            json!({"time": "8:00"}),
            json!({"model": "opus", "effort": "high", "days": [0, 6]}),
        ] {
            assert!(check(&given(good.clone())).is_ok(), "{good}");
        }
        for bad in [
            json!({"every_minutes": 14}),
            json!({"every_minutes": 241}),
            json!({"every_minutes": -1}),
            json!({"every_minutes": 37.5}),
            json!({"every_minutes": "60"}),
            json!({"time": "8"}),
            json!({"time": "24:00"}),
            json!({"time": "08:60"}),
            json!({"ai": "yes"}),
            json!({"model": "gpt"}),
            json!({"effort": "max"}),
            json!({"stuck_days": 0}),
            json!({"stuck_days": 61}),
            json!({"wip_limit": 0}),
            json!({"wip_limit": 21}),
            json!({"max_insights": 0}),
        ] {
            let field = bad.as_object().and_then(|o| o.keys().next()).cloned().unwrap_or_default();
            let err = check(&given(bad.clone())).expect_err("refused");
            assert!(err.detail.to_string().contains(&field), "{bad}");
        }
        assert!(check(&given(json!({"chosen": "now", "other": 1}))).expect("dropped").is_empty());
    }
}
