//! The first part of the Ready check (issue #496): what the board itself can tell about a ticket, without an AI.
//!
//! Every sentence here is one a person reads on the plan page (`design/detail/plan.html`, state
//! `plan.ticket.reasons`).

use std::collections::{BTreeMap, BTreeSet};

use kb_skills::shared_skills::TICKET_FORM;
use serde_json::Value;

/// The title of a ticket has at least this many characters.
const TITLE_MIN: usize = 5;
/// The title of a ticket has at most this many characters.
const TITLE_MAX: usize = 70;
/// A ticket has at most this many criteria: more means two tickets.
const MAX_CRITERIA: usize = 8;

/// What the check looks at in one ticket.
#[derive(Debug, Clone, Default)]
pub struct Facts<'a> {
    /// The title.
    pub title: &'a str,
    /// The description, in Markdown.
    pub description: &'a str,
    /// The acceptance criteria as stored (`{text, check, …}`).
    pub criteria: &'a [Value],
    /// The keys of the tickets it waits for that are neither in the same release nor Done.
    pub waits_outside: &'a [String],
}

/// What is missing in the ticket of release `version`, one sentence each, in the order a person reads them. The circles
/// between tickets are [`circles`].
pub fn missing(ticket: &Facts<'_>, version: &str) -> Vec<String> {
    let mut out = title_faults(ticket.title);
    out.extend(criteria_count_fault(ticket.criteria.len()));
    out.extend(heading_faults(ticket.description));
    out.extend(
        ticket
            .criteria
            .iter()
            .enumerate()
            .filter(|(_, c)| !has_check(c))
            .map(|(at, _)| format!("Criterion {} has no check", at + 1)),
    );
    out.extend(
        ticket.waits_outside.iter().map(|key| format!("It waits for {key}, which is not in {version} and not Done.")),
    );
    out
}

fn title_faults(title: &str) -> Vec<String> {
    let title = title.trim();
    let count = title.chars().count();
    let mut out = Vec::new();
    if !(TITLE_MIN..=TITLE_MAX).contains(&count) {
        let characters = if count == 1 { "character" } else { "characters" };
        out.push(format!("The title has {count} {characters}. It needs {TITLE_MIN} to {TITLE_MAX}."));
    }
    let bare = title.trim_end_matches(|c: char| c.is_ascii_punctuation() || c == '…').trim().to_lowercase();
    match bare.as_str() {
        "fix" => out.push("The title is only “Fix”. Say what is fixed.".to_string()),
        "update" => out.push("The title is only “Update”. Say what is updated.".to_string()),
        _ => {}
    }
    out
}

fn criteria_count_fault(count: usize) -> Option<String> {
    match count {
        0 => Some("There is no criterion.".to_string()),
        n if n > MAX_CRITERIA => Some(format!("There are {n} criteria. More than {MAX_CRITERIA} means two tickets.")),
        _ => None,
    }
}

fn has_check(criterion: &Value) -> bool {
    criterion.get("check").and_then(Value::as_str).is_some_and(|check| !check.trim().is_empty())
}

/// A heading of the ticket form that a line of the description begins: which one, in which language, and what stands
/// after it on the same line.
fn heading_of(line: &str) -> Option<(usize, bool, &str)> {
    let mut rest = line.trim_start();
    if let Some(item) = ["- ", "* ", "+ "].iter().find_map(|mark| rest.strip_prefix(mark)) {
        rest = item.trim_start();
    }
    let hashed = rest.starts_with('#');
    rest = rest.trim_start_matches('#').trim_start();
    let (label, after) = if let Some(bold) = rest.strip_prefix("**") {
        let (label, after) = bold.split_once("**")?;
        (label.trim_end().trim_end_matches(':'), after.trim_start().trim_start_matches(':'))
    } else if let Some((label, after)) = rest.split_once([':', '：']) {
        (label, after)
    } else if hashed {
        (rest, "")
    } else {
        return None;
    };
    // a label typed with separate accents reads as the one that has them built in
    let label = label.trim().to_lowercase();
    TICKET_FORM.iter().enumerate().find_map(|(at, (english, vietnamese))| {
        if label == english.to_lowercase() {
            Some((at, false, after))
        } else if label == vietnamese.to_lowercase() {
            Some((at, true, after))
        } else {
            None
        }
    })
}

/// Whether text says something: not only spaces and the marks of an empty list item or of bold.
fn says_something(text: &str) -> bool {
    text.chars().any(|c| !c.is_whitespace() && !matches!(c, '-' | '*' | '+' | '_'))
}

/// How deep a heading line is (`##` is 2); a label that is not a `#` heading is deeper than any of them.
fn level_of(line: &str) -> usize {
    let rest = line.trim_start().trim_start_matches(['-', '*', '+', ' ']);
    match rest.len() - rest.trim_start_matches('#').len() {
        0 => usize::MAX,
        hashes => hashes,
    }
}

fn heading_faults(description: &str) -> Vec<String> {
    let mut filled = [false; TICKET_FORM.len()];
    let mut vietnamese = false;
    // the section that is open: which one, and how deep its heading is
    let mut open: Option<(usize, usize)> = None;
    let mut fenced = false;
    for line in description.lines() {
        let fence = line.trim_start().starts_with("```") || line.trim_start().starts_with("~~~");
        // a line of code is never a heading
        let found = heading_of(line).filter(|_| !fenced);
        let text = match found {
            Some((at, in_vietnamese, after)) => {
                vietnamese |= in_vietnamese;
                open = Some((at, level_of(line)));
                after
            }
            // another heading of the same depth, or one above it, ends the section; a deeper one is part of it
            None if !fenced && line.trim_start().starts_with('#') => {
                open = open.filter(|(_, depth)| level_of(line) > *depth);
                line.trim_start().trim_start_matches('#')
            }
            None if fence => "",
            None => line,
        };
        fenced ^= fence;
        if let Some((at, _)) = open {
            filled[at] |= says_something(text);
        }
    }
    TICKET_FORM
        .iter()
        .zip(filled)
        .filter(|(_, filled)| !filled)
        .map(|((english, local), _)| format!("“{}” is empty", if vietnamese { local } else { english }))
        .collect()
}

/// The tickets that wait for each other: for each ticket of such a circle, the sentence that names the whole circle.
/// `waits` maps a ticket of the release to the tickets of the release it waits for.
pub fn circles(waits: &BTreeMap<String, Vec<String>>) -> BTreeMap<String, String> {
    let reach: BTreeMap<&String, BTreeSet<&String>> = waits.keys().map(|key| (key, reachable(waits, key))).collect();
    let mut out = BTreeMap::new();
    for (key, seen) in &reach {
        if !seen.contains(key) {
            continue;
        }
        // those it reaches that reach it back
        let circle: Vec<&str> = seen
            .iter()
            .filter(|other| reach.get(*other).is_some_and(|back| back.contains(key)))
            .map(|other| other.as_str())
            .collect();
        out.insert((*key).clone(), circle_sentence(&circle));
    }
    out
}

fn reachable<'a>(waits: &'a BTreeMap<String, Vec<String>>, from: &str) -> BTreeSet<&'a String> {
    let mut seen = BTreeSet::new();
    let mut todo: Vec<&String> = waits.get(from).into_iter().flatten().collect();
    while let Some(next) = todo.pop() {
        if waits.contains_key(next) && seen.insert(next) {
            todo.extend(waits.get(next).into_iter().flatten());
        }
    }
    seen
}

fn circle_sentence(keys: &[&str]) -> String {
    let mut keys = keys.to_vec();
    // KAN-9 before KAN-10
    keys.sort_by_key(|key| (key.len(), *key));
    match keys.as_slice() {
        [one] => format!("{one} waits for itself."),
        [first @ .., last] => format!("{} and {last} wait for each other.", first.join(", ")),
        [] => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    const ENGLISH: &str = "## Why\nIt is lost.\n## In\nThe filter.\n## Not in\nNone\n## Example\nReload: it is on.\n\
                           ## Where\nui/board\n## Edge cases\nNone\n## Waits for\nNone";

    const VIETNAMESE: &str = "## Vì sao\nBộ lọc bị mất.\n## Có\nBộ lọc.\n## Không có\nKhông\n## Ví dụ\nTải lại vẫn còn.\n\
                              ## Ở đâu\nui/board\n## Trường hợp biên\nKhông\n## Chờ\nKhông";

    fn found(title: &str, description: &str, criteria: &Value, waits: &[&str]) -> Vec<String> {
        let waits: Vec<String> = waits.iter().map(|key| (*key).to_string()).collect();
        let criteria = criteria.as_array().expect("a list");
        missing(&Facts { title, description, criteria, waits_outside: &waits }, "5.12")
    }

    fn checked(count: usize) -> Value {
        Value::Array((0..count).map(|_| json!({"text": "It stays", "check": "npx vitest run"})).collect())
    }

    /// Each ticket breaks one rule, and the check names exactly that one.
    #[test]
    fn a_ticket_that_breaks_one_rule_is_told_exactly_that() {
        let good = checked(1);
        let long = "a".repeat(71);
        let without = |heading: &str, under: &str| ENGLISH.replace(&format!("## {heading}\n{under}"), "");
        let empty = |under: &str| ENGLISH.replace(under, "");
        let cases: [(&str, String, Value, &[&str], &str); 15] = [
            ("Keep", ENGLISH.into(), good.clone(), &[], "The title has 4 characters. It needs 5 to 70."),
            (&long, ENGLISH.into(), good.clone(), &[], "The title has 71 characters. It needs 5 to 70."),
            ("Update", ENGLISH.into(), good.clone(), &[], "The title is only “Update”. Say what is updated."),
            ("Fix...", ENGLISH.into(), good.clone(), &[], "The title is only “Fix”. Say what is fixed."),
            ("Keep it", without("Why", "It is lost."), good.clone(), &[], "“Why” is empty"),
            ("Keep it", without("In", "The filter."), good.clone(), &[], "“In” is empty"),
            ("Keep it", ENGLISH.replace("## Not in\nNone", "## Not in\n-"), good.clone(), &[], "“Not in” is empty"),
            ("Keep it", empty("Reload: it is on."), good.clone(), &[], "“Example” is empty"),
            ("Keep it", empty("ui/board"), good.clone(), &[], "“Where” is empty"),
            ("Keep it", without("Edge cases", "None"), good.clone(), &[], "“Edge cases” is empty"),
            ("Keep it", without("Waits for", "None"), good.clone(), &[], "“Waits for” is empty"),
            ("Keep it", ENGLISH.into(), json!([]), &[], "There is no criterion."),
            ("Keep it", ENGLISH.into(), checked(9), &[], "There are 9 criteria. More than 8 means two tickets."),
            (
                "Keep it",
                ENGLISH.into(),
                json!([{"text": "a", "check": "x"}, {"text": "b", "check": " "}]),
                &[],
                "Criterion 2 has no check",
            ),
            (
                "Keep it",
                ENGLISH.into(),
                good.clone(),
                &["KAN-7"],
                "It waits for KAN-7, which is not in 5.12 and not Done.",
            ),
        ];
        for (title, description, criteria, waits, sentence) in cases {
            assert_eq!(found(title, &description, &criteria, waits), [sentence], "{title}: {description}");
        }
    }

    #[test]
    fn a_whole_ticket_passes_in_either_language_and_however_the_headings_are_written() {
        assert!(found("Keep it", ENGLISH, &checked(1), &[]).is_empty());
        assert!(found("Keep it", ENGLISH, &checked(8), &[]).is_empty());
        assert!(
            found("Giữ bộ lọc khi tải lại trang của bảng công việc cho mọi người dùng!", VIETNAMESE, &checked(1), &[])
                .is_empty()
        );
        let inline = "**Why:** lost\n- **In**: the filter\nNot in: none\n**Example:**\n- reload\nWhere: ui\n\
                      Edge cases: none\nWaits for: none";
        assert_eq!(found("Keep it", inline, &checked(1), &[]), Vec::<String>::new());
        let empty_vietnamese = VIETNAMESE.replace("Tải lại vẫn còn.", "");
        assert_eq!(found("Giữ bộ lọc", &empty_vietnamese, &checked(1), &[]), ["“Ví dụ” is empty"]);
    }

    #[test]
    fn a_sub_heading_or_a_line_of_code_does_not_empty_a_section() {
        let deeper = ENGLISH.replace("## Edge cases\nNone", "## Edge cases\n### Offline\nKeep the last list");
        assert_eq!(found("Keep it", &deeper, &checked(1), &[]), Vec::<String>::new());
        let code = ENGLISH.replace("Reload: it is on.", "```sh\n# reload, then look\n```");
        assert_eq!(found("Keep it", &code, &checked(1), &[]), Vec::<String>::new());
        let other = ENGLISH.replace("## Where\nui/board", "## Where\n## Notes\nui/board");
        assert_eq!(found("Keep it", &other, &checked(1), &[]), ["“Where” is empty"]);
    }

    #[test]
    fn tickets_that_wait_for_each_other_are_named_together() {
        let waits = |pairs: &[(&str, &[&str])]| {
            pairs
                .iter()
                .map(|(key, on)| ((*key).to_string(), on.iter().map(|k| (*k).to_string()).collect()))
                .collect::<BTreeMap<String, Vec<String>>>()
        };
        let two = circles(&waits(&[("A-10", &["A-9"]), ("A-9", &["A-10"]), ("A-11", &["A-9"])]));
        assert_eq!(two.len(), 2, "one that only waits for the circle is not in it: {two:?}");
        assert_eq!(two["A-9"], "A-9 and A-10 wait for each other.");
        let three = circles(&waits(&[("A-1", &["A-2"]), ("A-2", &["A-3"]), ("A-3", &["A-1"])]));
        assert_eq!(three["A-2"], "A-1, A-2 and A-3 wait for each other.");
        assert_eq!(circles(&waits(&[("A-1", &["A-1"])]))["A-1"], "A-1 waits for itself.");
        assert!(circles(&waits(&[("A-1", &["A-2", "B-1"]), ("A-2", &[])])).is_empty());
    }
}
