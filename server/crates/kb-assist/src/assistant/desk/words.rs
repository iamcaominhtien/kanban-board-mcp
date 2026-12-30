//! The sentences of the day and of the morning note, written from the numbers.

use chrono::{DateTime, Local, NaiveDate, Timelike};
use kb_ai::store::parse_iso;
use kb_base::time;
use serde_json::{Value, json};

use super::Counts;

/// `n thing` or `n things`.
fn counted(n: usize, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

/// "2 tickets are stuck, 1 is late.": a part at none is left out.
fn head_line(c: Counts) -> String {
    let stuck = counted(c.stuck, "ticket is stuck", "tickets are stuck");
    let late = counted(c.late, "ticket is late", "tickets are late");
    match (c.stuck, c.late) {
        (0, 0) => "Nothing is stuck or late.".to_string(),
        (_, 0) => format!("{stuck}."),
        (0, _) => format!("{late}."),
        _ => format!("{stuck}, {} {} late.", c.late, if c.late == 1 { "is" } else { "are" }),
    }
}

/// Which morning the last full round was: "this morning", "yesterday" or "on Friday".
fn when_tidied(at: Option<NaiveDate>, today: NaiveDate) -> String {
    match at {
        Some(at) if today.pred_opt() == Some(at) => "yesterday".to_string(),
        Some(at) if at != today => format!("on {}", at.format("%A")),
        _ => "this morning".to_string(),
    }
}

fn tidied_line(n: usize, when: &str) -> String {
    match n {
        0 => format!("I tidied nothing {when}."),
        n => format!("I tidied {} {when}.", counted(n, "thing", "things")),
    }
}

fn yes_line(n: usize) -> String {
    match n {
        0 => "Nothing needs your yes.".to_string(),
        n => format!("{} your yes.", counted(n, "thing needs", "things need")),
    }
}

/// The local day of a stored moment.
fn day_of(at: &str) -> Option<NaiveDate> {
    parse_iso(Some(at)).map(|at| at.with_timezone(&Local).date_naive())
}

/// The three lines of the day, or the one that says all is quiet. `last_full`: when the last full round started,
/// `next_look`: when the next look comes.
pub fn day_lines(c: Counts, last_full: Option<&str>, next_look: Option<&str>) -> Vec<String> {
    if c == Counts::default() {
        let next = next_look.and_then(|at| parse_iso(Some(at))).map(|at| at.with_timezone(&Local));
        let when =
            next.map_or_else(String::new, |at: DateTime<Local>| format!(" Next look at {}.", at.format("%H:%M")));
        return vec![format!("All quiet.{when}")];
    }
    let today = time::local_now().date_naive();
    let when = when_tidied(last_full.and_then(day_of), today);
    vec![head_line(c), tidied_line(c.tidied, &when), yes_line(c.yes)]
}

/// The line of a board where somebody chose "Not here".
pub fn off_lines() -> Vec<String> {
    vec!["Board AI is off on this board.".to_string()]
}

/// The two lines between the choice and the first full round, which comes at `next_full`.
pub fn first_lines(next_full: Option<&str>) -> Vec<String> {
    let mut lines = vec!["Board AI looks after this board now.".to_string()];
    if let Some(at) = next_full.and_then(|at| parse_iso(Some(at))).map(|at| at.with_timezone(&Local)) {
        let today = time::local_now().date_naive();
        let day = match at.date_naive() {
            day if day == today => "today".to_string(),
            day if today.succ_opt() == Some(day) => "tomorrow".to_string(),
            day => format!("on {}", day.format("%A")),
        };
        lines.push(format!("The first full round is {day} at {}.", at.format("%H:%M")));
    }
    lines
}

/// The one line of the morning note and of the toast: "2 stuck, 1 late. I tidied 4 things. 3 need your yes."; a part
/// at none is left out, and `None` when there is nothing to say.
pub fn note_line(c: Counts) -> Option<String> {
    let mut parts = Vec::new();
    let found: Vec<String> = [(c.stuck, "stuck"), (c.late, "late")]
        .into_iter()
        .filter(|(n, _)| *n > 0)
        .map(|(n, word)| format!("{n} {word}"))
        .collect();
    if !found.is_empty() {
        parts.push(format!("{}.", found.join(", ")));
    }
    if c.tidied > 0 {
        parts.push(format!("I tidied {}.", counted(c.tidied, "thing", "things")));
    }
    if c.yes > 0 {
        parts.push(format!("{} your yes.", counted(c.yes, "needs", "need")));
    }
    (!parts.is_empty()).then(|| parts.join(" "))
}

/// The four numbers of the daily digest, or null before the first full round.
pub fn numbers(digest: &Value) -> Value {
    if digest.is_null() {
        return Value::Null;
    }
    let count = |key: &str| digest.get(key).and_then(Value::as_array).map_or(0, Vec::len);
    json!({
        "done": count("done"),
        "in_progress": count("in_progress"),
        "blocked": count("blocked"),
        "stale_pages": digest.get("stale_pages").and_then(Value::as_i64).unwrap_or(0),
    })
}

/// The weekday and time of a moment as the head of a note says it: "Monday, 8:00".
pub fn head_of(at: &DateTime<chrono::FixedOffset>) -> String {
    format!("{}, {}:{:02}", at.format("%A"), at.hour(), at.minute())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn counts(stuck: usize, late: usize, tidied: usize, yes: usize) -> Counts {
        Counts { stuck, late, tidied, yes }
    }

    #[test]
    fn the_lines_say_none_one_and_more() {
        assert_eq!(head_line(counts(0, 0, 0, 0)), "Nothing is stuck or late.");
        assert_eq!(head_line(counts(1, 1, 0, 0)), "1 ticket is stuck, 1 is late.");
        assert_eq!(head_line(counts(2, 3, 0, 0)), "2 tickets are stuck, 3 are late.");
        assert_eq!(head_line(counts(2, 0, 0, 0)), "2 tickets are stuck.");
        assert_eq!(head_line(counts(0, 1, 0, 0)), "1 ticket is late.");
        assert_eq!(tidied_line(0, "this morning"), "I tidied nothing this morning.");
        assert_eq!(tidied_line(1, "yesterday"), "I tidied 1 thing yesterday.");
        assert_eq!(yes_line(0), "Nothing needs your yes.");
        assert_eq!(yes_line(1), "1 thing needs your yes.");
        assert_eq!(yes_line(3), "3 things need your yes.");
    }

    #[test]
    fn an_off_board_and_one_before_its_first_round_say_so() {
        assert_eq!(off_lines(), vec!["Board AI is off on this board.".to_string()]);
        let next = time::iso(&(time::now() + chrono::Duration::days(3)));
        let lines = first_lines(Some(&next));
        assert_eq!(lines[0], "Board AI looks after this board now.");
        assert!(lines[1].starts_with("The first full round is on "), "{lines:?}");
    }

    #[test]
    fn a_quiet_board_says_so_and_the_note_leaves_out_what_is_at_none() {
        assert_eq!(day_lines(counts(0, 0, 0, 0), None, None), vec!["All quiet.".to_string()]);
        assert_eq!(note_line(counts(0, 0, 0, 0)), None);
        assert_eq!(
            note_line(counts(2, 1, 4, 3)).as_deref(),
            Some("2 stuck, 1 late. I tidied 4 things. 3 need your yes.")
        );
        assert_eq!(note_line(counts(0, 1, 0, 1)).as_deref(), Some("1 late. 1 needs your yes."));
    }
}
