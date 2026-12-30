//! What could be changed: the changes the rules make from the open findings (comment, priority), and those the AI
//! proposed, each checked by the server. Nothing here writes anything.

use std::collections::{BTreeMap, HashMap, HashSet};

use kb_board::tickets::validate::clean_date;
use kb_db::entities::{ai_insight, ticket};
use serde_json::{Value, json};

use super::board::{self, Board, is_open};
use super::may::{self, Act, Kind, Refused};
use crate::assistant::round::rules::{self, BOARD_AI, Facts, rank};

/// The priorities, the lowest first.
const PRIORITIES: [&str; 4] = ["low", "medium", "high", "critical"];
/// The longest sentence of the AI that is kept, in characters.
const REASON_MAX: usize = 200;
/// The longest comment the AI may suggest, in characters.
const COMMENT_MAX: usize = 1000;
/// The most criteria one suggestion writes.
const CRITERIA_MAX: usize = 10;
/// The longest criterion, in characters.
const CRITERION_MAX: usize = 300;
/// The most tickets a suggestion shows as its evidence.
const EVIDENCE_MAX: usize = 4;
/// The score of what the AI proposed, when nothing says more.
pub const AI_SCORE: f64 = 50.0;
/// The kind of link Board AI makes between two tickets.
pub const RELATION: &str = "relates_to";

/// One change that could be made.
#[derive(Debug, Clone)]
pub struct Candidate {
    /// What kind of change.
    pub kind: Kind,
    /// The ticket it changes.
    pub ticket_id: String,
    /// The change, one shape for each kind.
    pub change: Value,
    /// For a rule the numbers of its sentence, for the AI its words.
    pub reason: Value,
    /// Whether the AI proposed it.
    pub by_ai: bool,
    /// The finding it comes from.
    pub finding_id: Option<String>,
    /// The tickets its reason counts.
    pub evidence: Vec<Value>,
    /// What the server itself looked at.
    pub checked: Vec<&'static str>,
    /// 1 to 100, the higher the more urgent.
    pub score: f64,
}

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value.get(key).and_then(Value::as_str).unwrap_or_default()
}

/// The other ticket a change also writes on.
pub(super) fn other_ticket(kind: Kind, change: &Value) -> Option<&str> {
    match kind {
        Kind::Link => change.get("link").and_then(|l| l.get("ticket_id")).and_then(Value::as_str),
        Kind::Duplicate => change.get("duplicate_of").and_then(Value::as_str),
        _ => None,
    }
}

/// What the change would do, as the rule reads it.
fn act_of<'a>(kind: Kind, change: &'a Value, ticket: &'a ticket::Model) -> Act<'a> {
    match kind {
        Kind::Status => Act::Move { from: &ticket.status, to: text(change, "new") },
        _ => Act::Change(kind),
    }
}

/// [`may::may_act`] for every ticket the change writes on.
///
/// # Errors
///
/// The strictest refusal of them.
pub fn verdict(board: &Board, kind: Kind, ticket_id: &str, change: &Value, by_itself: bool) -> Result<(), Refused> {
    let Some(ticket) = board.ticket(ticket_id) else { return Err(Refused::Never("The ticket is gone.".to_string())) };
    let act = act_of(kind, change, ticket);
    let mut needs_yes = false;
    let ids = std::iter::once(ticket_id).chain(other_ticket(kind, change));
    for id in ids {
        match may::may_act(act, id, board.held(id), by_itself) {
            Ok(()) => {}
            Err(Refused::NeedsYes) => needs_yes = true,
            Err(never) => return Err(never),
        }
    }
    if needs_yes { Err(Refused::NeedsYes) } else { Ok(()) }
}

/// Whether the change still fits the ticket as it is: the ticket is open, and what it starts from is still there.
pub fn fits(board: &Board, kind: Kind, ticket_id: &str, change: &Value) -> bool {
    let Some(t) = board.ticket(ticket_id).filter(|t| is_open(t)) else { return false };
    let old = change.get("old").unwrap_or(&Value::Null);
    let still = |now: Option<&str>| now.map_or(old.is_null(), |now| old.as_str() == Some(now));
    match kind {
        Kind::Tag => !board::tags_of(t).iter().any(|tag| tag == text(change, "tag")),
        Kind::Link => other_ticket(kind, change).is_some_and(|o| board.ticket(o).is_some() && !board::linked(t, o)),
        Kind::Comment => true,
        Kind::Priority => still(Some(&t.priority)),
        Kind::DueDate => still(t.due_date.as_deref()),
        Kind::Assign => still(t.assignee.as_deref()),
        Kind::Status => still(Some(&t.status)),
        Kind::Start => still(t.assignee.as_deref()) && board::not_started(t) && !board.has_run(ticket_id),
        Kind::Duplicate => {
            let keeps = other_ticket(kind, change).and_then(|o| board.ticket(o));
            // closing a parent clears what its children wait for, which no Undo could write back
            t.status == text(change, "old_status") && keeps.is_some_and(is_open) && !board.has_open_children(&t.id)
        }
        Kind::Criteria => board::not_started(t) && board::list(&t.acceptance_criteria).is_empty(),
        // looked at against the run, by the check-in
        Kind::Answer | Kind::Restart => true,
    }
}

// --------------------------------------------------------------------------- from the rules

/// Whether Board AI commented on the ticket in the last 7 days.
pub fn commented_lately(t: &ticket::Model) -> bool {
    let since = kb_base::time::now() - chrono::Duration::days(7);
    board::list(&t.comments)
        .iter()
        .any(|c| text(c, "author") == BOARD_AI && board::when(Some(text(c, "at"))).is_some_and(|at| at > since))
}

/// The comment that names everything the ticket lacks.
fn asking(missing: &[&str]) -> String {
    match missing {
        ["criteria"] => "This ticket has no criteria. Can you add what must be true when it is done?".to_string(),
        ["person"] => "Nobody has this ticket. Can you say who takes it?".to_string(),
        ["date"] => "This ticket has no date. Can you say when it is due?".to_string(),
        _ => {
            let words: Vec<&str> = missing
                .iter()
                .map(|m| match *m {
                    "person" => "a person",
                    "date" => "a date",
                    other => other,
                })
                .collect();
            let (last, rest) = words.split_last().map_or(("", &[][..]), |(last, rest)| (*last, rest));
            format!("This ticket is missing {} and {last}. Can you add them?", rest.join(", "))
        }
    }
}

fn missing_of(t: &ticket::Model) -> Vec<&'static str> {
    [
        ("criteria", board::list(&t.acceptance_criteria).is_empty()),
        ("person", t.assignee.is_none()),
        ("date", t.due_date.is_none()),
    ]
    .into_iter()
    .filter_map(|(word, lacks)| lacks.then_some(word))
    .collect()
}

/// One finding of the rules, as far as a change can come of it.
#[derive(Debug, Clone, Copy)]
pub struct Found<'a> {
    /// The finding's kind, such as `at_risk`.
    pub kind: &'a str,
    /// The ticket it is about.
    pub ticket_id: Option<&'a str>,
    /// The stored row, when the finding has one.
    pub id: Option<&'a str>,
    /// Its sentence.
    pub detail: &'a str,
    /// 1 to 100, the higher the more urgent.
    pub score: f64,
}

impl<'a> From<&'a ai_insight::Model> for Found<'a> {
    fn from(row: &'a ai_insight::Model) -> Self {
        let ticket_id = row.ticket_id.as_deref();
        Self { kind: &row.kind, ticket_id, id: Some(&row.id), detail: &row.detail, score: f64::from(row.score) }
    }
}

fn comments(board: &Board, rows: &[Found<'_>]) -> Vec<Candidate> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for row in rows.iter().filter(|r| matches!(r.kind, "no_criteria" | "unassigned")) {
        let Some(t) = row.ticket_id.and_then(|id| board.ticket(id)) else { continue };
        let missing = missing_of(t);
        // a date alone is no reason to ask
        let asks = missing.iter().any(|m| *m != "date");
        if !asks || commented_lately(t) || !seen.insert(t.id.clone()) {
            continue;
        }
        out.push(Candidate {
            kind: Kind::Comment,
            ticket_id: t.id.clone(),
            change: json!({ "comment": asking(&missing) }),
            reason: json!({ "t": "text", "text": row.detail }),
            by_ai: false,
            finding_id: row.id.map(str::to_string),
            evidence: vec![json!({"ticket_id": t.id, "title": t.title, "line": row.detail})],
            checked: vec!["criteria"],
            score: row.score,
        });
    }
    out
}

/// What the rules see about the priority of one ticket.
#[derive(Debug, Default)]
struct Raise {
    to: u8,
    due: Option<String>,
    waiting: Vec<String>,
    finding: Option<String>,
    score: f64,
}

fn priorities(board: &Board, facts: &Facts, rows: &[Found<'_>]) -> Vec<Candidate> {
    let by_id: HashMap<&str, &ticket::Model> = facts.tickets.iter().map(|t| (t.id.as_str(), t)).collect();
    let waits = rules::waits(facts, &by_id);
    let mut raises: BTreeMap<String, Raise> = BTreeMap::new();
    let mut note = |id: &str, to: u8, row: &Found<'_>| {
        let raise = raises.entry(id.to_string()).or_default();
        raise.to = raise.to.max(to);
        if row.score >= raise.score {
            raise.score = row.score;
            raise.finding = row.id.map(str::to_string);
        }
    };
    for row in rows {
        let Some(t) = row.ticket_id.and_then(|id| board.ticket(id)) else { continue };
        match row.kind {
            "at_risk" => note(&t.id, (rank(&t.priority) + 1).min(3), row),
            // the ticket that waits is higher than what it waits for: that one is raised
            "priority" => {
                for first in waits.blockers.get(&t.id).into_iter().flatten() {
                    let highest = waits.behind.get(first).into_iter().flatten();
                    let highest = highest.filter_map(|id| board.ticket(id)).map(|w| rank(&w.priority)).max();
                    if let Some(highest) = highest {
                        note(first, highest, row);
                    }
                }
            }
            _ => {}
        }
    }
    let mut out = Vec::new();
    for (id, mut raise) in raises {
        let Some(t) = board.ticket(&id) else { continue };
        if raise.to <= rank(&t.priority) {
            continue;
        }
        raise.due = t.due_date.as_deref().and_then(|d| d.get(..10)).map(str::to_string);
        raise.waiting = waits.behind.get(&id).cloned().unwrap_or_default();
        let top = raise
            .waiting
            .iter()
            .filter_map(|w| board.ticket(w))
            .filter(|w| rank(&w.priority) > rank(&t.priority))
            .max_by_key(|w| rank(&w.priority))
            .map(|w| json!({"id": w.id, "priority": w.priority}));
        let new = PRIORITIES[usize::from(raise.to)];
        let mut checked = Vec::new();
        let mut evidence = Vec::new();
        if let Some(due) = &raise.due {
            checked.push("date");
            let day = due.parse::<chrono::NaiveDate>().map(|d| d.format("%A %-d %b").to_string());
            let started = if board::not_started(t) { "not started" } else { "not done" };
            let line = format!("Due {}, {started}", day.unwrap_or_else(|_| due.clone()));
            evidence.push(json!({"ticket_id": t.id, "title": t.title, "line": line}));
        }
        if !raise.waiting.is_empty() {
            checked.push("links");
            let waiting = raise.waiting.iter().filter_map(|w| board.ticket(w));
            evidence.extend(
                waiting.map(|w| json!({"ticket_id": w.id, "title": w.title, "line": format!("Waits for {}", t.id)})),
            );
        }
        evidence.truncate(EVIDENCE_MAX);
        out.push(Candidate {
            kind: Kind::Priority,
            ticket_id: id,
            change: json!({"field": "priority", "old": t.priority, "new": new}),
            reason: json!({"t": "priority", "due": raise.due, "waits": raise.waiting, "top": top}),
            by_ai: false,
            finding_id: raise.finding,
            evidence,
            checked,
            score: raise.score,
        });
    }
    out
}

/// The changes the rules make from the findings `rows` that the rules found.
pub fn from_rules(board: &Board, facts: &Facts, rows: &[Found<'_>]) -> Vec<Candidate> {
    let mut out = comments(board, rows);
    out.extend(priorities(board, facts, rows));
    out
}

// --------------------------------------------------------------------------- from the AI

/// The member named by `new`: an id of this project.
fn member_of<'a>(board: &'a Board, new: &str) -> Option<&'a kb_db::entities::member::Model> {
    board.members.get(new)
}

/// The words of the AI without control characters; line breaks stay.
fn printable(words: &str) -> String {
    words.chars().filter(|c| *c == '\n' || !c.is_control()).collect()
}

fn moved(field: &str, old: Value, new: &str) -> Value {
    json!({"field": field, "old": old, "new": new})
}

/// What one item of the AI comes to: the change and what was looked at, or why the server leaves it out.
type Read = Result<(Value, Vec<&'static str>), &'static str>;

/// A tag the project already uses, for a ticket without it.
fn read_tag(board: &Board, t: &ticket::Model, word: &str) -> Read {
    if !board.tags().contains(word) {
        return Err("unknown tag");
    }
    if board::tags_of(t).iter().any(|tag| tag == word) {
        return Err("the value it already has");
    }
    Ok((json!({ "tag": word }), vec![]))
}

/// A link between two tickets of which one names the other.
fn read_link(t: &ticket::Model, other: &ticket::Model) -> Read {
    if board::linked(t, &other.id) {
        return Err("the value it already has");
    }
    if !board::names_key(t, &other.id) && !board::names_key(other, &t.id) {
        return Err("neither ticket names the other");
    }
    Ok((json!({"link": {"ticket_id": other.id, "type": RELATION}}), vec!["named"]))
}

/// Another due date, not before the start of the ticket.
fn read_due_date(t: &ticket::Model, word: &str) -> Read {
    let date = clean_date(Some(word), "Due date").ok().flatten().ok_or("not a date")?;
    if t.due_date.as_deref() == Some(date.as_str()) {
        return Err("the value it already has");
    }
    let start = t.start_date.as_deref().and_then(|s| s.get(..10));
    if start.is_some_and(|start| date.get(..10).is_some_and(|due| due < start)) {
        return Err("a date before the start");
    }
    Ok((moved("due_date", json!(t.due_date), &date), vec!["date"]))
}

/// Closing `t` as a duplicate of `keeps`, where an Undo could take all of it back.
fn read_duplicate(board: &Board, t: &ticket::Model, keeps: &ticket::Model) -> Read {
    let parent = t.parent_id.as_deref().and_then(|p| board.ticket(p));
    if !is_open(keeps) {
        return Err("the ticket that would go on is closed");
    }
    // closing takes a pending mark and a child ticket cannot be dropped: neither could be taken back
    let child = parent.is_some_and(|p| p.r#type != "story");
    if t.pending || child || t.r#type == "release" || board.has_open_children(&t.id) {
        return Err("this ticket cannot be closed by Board AI");
    }
    if !matches!(t.status.as_str(), "backlog" | "todo" | "in-progress") {
        return Err("this ticket cannot be closed by Board AI");
    }
    Ok((json!({"duplicate_of": keeps.id, "old_status": t.status}), vec!["open_both"]))
}

/// Criteria for a ticket that has none and was not started.
fn read_criteria(t: &ticket::Model, new: &Value) -> Read {
    if !board::list(&t.acceptance_criteria).is_empty() || !board::not_started(t) {
        return Err("the ticket has criteria, or it was started");
    }
    let lines = new.as_array().map(Vec::as_slice).unwrap_or_default();
    let criteria: Vec<String> = lines
        .iter()
        .filter_map(Value::as_str)
        .map(|line| printable(line).trim().chars().take(CRITERION_MAX).collect::<String>())
        .filter(|line| !line.is_empty())
        .take(CRITERIA_MAX)
        .collect();
    if criteria.is_empty() {
        return Err("no criteria to write");
    }
    Ok((json!({ "criteria": criteria }), vec!["criteria"]))
}

/// The change and what was looked at, or why the server leaves the item out.
fn read(board: &Board, kind: Kind, t: &ticket::Model, new: &Value) -> Read {
    let word = new.as_str().map(str::trim).unwrap_or_default();
    let other = || board.ticket(word).filter(|o| o.id != t.id).ok_or("unknown ticket");
    let same = |now: Option<&str>| if now == Some(word) { Err("the value it already has") } else { Ok(()) };
    let got = match kind {
        Kind::Tag => read_tag(board, t, word)?,
        Kind::Link => read_link(t, other()?)?,
        Kind::Comment => {
            if word.is_empty() || word.chars().count() > COMMENT_MAX {
                return Err("no comment to write");
            }
            if commented_lately(t) {
                return Err("a comment was written in the last 7 days");
            }
            // the words of the AI mention nobody
            (json!({"comment": printable(word).replace("](member:", "] (member:")}), vec![])
        }
        Kind::Priority => {
            if !PRIORITIES.contains(&word) {
                return Err("unknown priority");
            }
            same(Some(&t.priority))?;
            (moved("priority", json!(t.priority), word), vec![])
        }
        Kind::DueDate => read_due_date(t, word)?,
        Kind::Assign => {
            let member = member_of(board, word).ok_or("unknown member")?;
            same(t.assignee.as_deref())?;
            let mut checked = vec!["member"];
            if member.kind == "ai" && board.team_free(&member.id) {
                checked.push("team_free");
            }
            (moved("assignee", json!(t.assignee), &member.id), checked)
        }
        Kind::Status => {
            if !["backlog", "todo", "in-progress", "review", "testing", "done", "wont_do"].contains(&word) {
                return Err("unknown status");
            }
            same(Some(&t.status))?;
            (moved("status", json!(t.status), word), vec![])
        }
        Kind::Duplicate => read_duplicate(board, t, other()?)?,
        Kind::Criteria => read_criteria(t, new)?,
        Kind::Start => {
            let team = member_of(board, word).filter(|m| m.kind == "ai").ok_or("unknown team")?;
            let theirs = t.assignee.as_deref().is_none_or(|a| a == team.id);
            if !theirs || !board::not_started(t) || board.has_run(&t.id) || !board.team_free(&team.id) {
                return Err("the team cannot start this ticket");
            }
            (moved("assignee", json!(t.assignee), &team.id), vec!["member", "team_free"])
        }
        Kind::Answer | Kind::Restart => return Err("not a change of a ticket"),
    };
    Ok(got)
}

fn left_out(item: &Value, why: &str) {
    let (kind, ticket) = (text(item, "kind"), text(item, "ticket_id"));
    tracing::info!(target: "kanban.ai.tidy", "Left out what the AI proposed ({kind:.40} on {ticket:.40}): {why}");
}

/// Where a ticket stands, as a card of the evidence says it.
fn stands(status: &str) -> &'static str {
    match status {
        "backlog" => "Backlog",
        "todo" => "To do",
        "in-progress" => "In progress",
        "review" => "In review",
        "testing" => "Testing",
        "done" => "Done",
        _ => "Closed",
    }
}

/// The tickets the open suggestion shows for one of the AI's: the ticket with why criteria can be written at all, or
/// both tickets of a duplicate or a link, each with where it stands. No card for any other kind.
pub(super) fn ai_evidence(board: &Board, kind: Kind, t: &ticket::Model, change: &Value) -> Vec<Value> {
    let card = |t: &ticket::Model, line: &str| json!({"ticket_id": t.id, "title": t.title, "line": line});
    if kind == Kind::Criteria {
        return vec![card(t, &format!("{}, no criteria", stands(&t.status)))];
    }
    let other = other_ticket(kind, change).and_then(|id| board.ticket(id));
    other.map(|o| vec![card(t, stands(&t.status)), card(o, stands(&o.status))]).unwrap_or_default()
}

/// What the AI proposed (`actions` of its answer), as far as the server can use it. Everything else is left out, with
/// a line in the log.
pub fn from_ai(board: &Board, actions: &[Value]) -> Vec<Candidate> {
    let mut out = Vec::new();
    for item in actions {
        // what a check-in suggests is no proposal the AI of a round may make
        let Some(kind) = Kind::of(text(item, "kind")).filter(|kind| !kind.of_a_check_in()) else {
            left_out(item, "unknown kind");
            continue;
        };
        let Some(t) = board.ticket(text(item, "ticket_id")).filter(|t| is_open(t)) else {
            left_out(item, "unknown or closed ticket");
            continue;
        };
        let (change, checked) = match read(board, kind, t, item.get("new").unwrap_or(&Value::Null)) {
            Ok(got) => got,
            Err(why) => {
                left_out(item, why);
                continue;
            }
        };
        if let Err(Refused::Never(why)) = verdict(board, kind, &t.id, &change, false) {
            left_out(item, &why);
            continue;
        }
        let said: String = text(item, "reason").trim().chars().take(REASON_MAX).collect();
        let reason = if said.is_empty() { "The AI suggests it.".to_string() } else { said };
        let evidence = ai_evidence(board, kind, t, &change);
        out.push(Candidate {
            kind,
            ticket_id: t.id.clone(),
            change,
            reason: Value::String(reason),
            by_ai: true,
            finding_id: None,
            evidence,
            checked,
            score: AI_SCORE,
        });
    }
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn an_open_status_is_never_shown_as_closed() {
        for status in ["backlog", "todo", "in-progress", "review", "testing"] {
            assert_ne!(super::stands(status), "Closed", "{status}");
        }
    }
}
