//! The board's columns: which tickets show, why each one is there, who works on it, and their order.

use std::collections::HashMap;

use chrono::Duration;
use serde_json::{Value, json};

use kb_base::ApiResult;
use kb_db::Session;
use kb_db::entities::{ai_run, ai_run_agent, ai_run_step, mcp_client, project};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter, QueryOrder, QuerySelect};

use super::board::{Board, Ticket, stamp, stamp_of, time};

/// The columns of a board, in order, with the names people read.
pub const COLUMNS: [(&str, &str); 6] = [
    ("backlog", "Backlog"),
    ("todo", "To do"),
    ("in-progress", "In progress"),
    ("review", "Review"),
    ("testing", "Testing"),
    ("done", "Done"),
];
/// How many cards a column shows.
const MOST_CARDS: usize = 60;
/// A run that has taken no step for this long is quiet.
const QUIET_AFTER_MINUTES: i64 = 25;

/// Why a card is on Home. The order is the order of the cards in a column.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Why {
    Waits,
    Running,
    Quiet,
    Failed,
    Review,
    Changed,
}

impl Why {
    fn name(self) -> &'static str {
        match self {
            Why::Waits => "waits",
            Why::Running => "running",
            Why::Quiet => "quiet",
            Why::Failed => "failed",
            Why::Review => "review",
            Why::Changed => "changed",
        }
    }

    /// A quiet run sorts among the running ones.
    fn rank(self) -> Why {
        if self == Why::Quiet { Why::Running } else { self }
    }
}

/// What the runs and the sessions from outside say about one ticket.
#[derive(Default, Clone, Copy)]
struct Work<'a> {
    /// The run the card speaks of: the one that asks, works or waits its turn, else the last one that ended.
    run: Option<&'a ai_run::Model>,
    outside: Option<&'a mcp_client::Model>,
}

impl Work<'_> {
    fn works(&self) -> bool {
        self.run.is_some_and(is_working) || self.outside.is_some()
    }
}

fn is_working(run: &ai_run::Model) -> bool {
    matches!(run.state.as_str(), "starting" | "running") && !run.paused
}

/// Whether the run ended because the usage limit was reached: it goes on later, so nothing failed.
fn hit_the_limit(run: &ai_run::Model) -> bool {
    run.stop_code.as_deref() == Some("rate_limited")
}

fn has_failed(run: &ai_run::Model) -> bool {
    run.state == "failed" && !hit_the_limit(run)
}

/// How much a run says about its ticket now: the higher one is the card's.
fn weight(run: &ai_run::Model) -> u8 {
    match run.state.as_str() {
        "needs_input" => 4,
        "starting" | "running" => 3,
        "queued" => 2,
        _ => 1,
    }
}

fn newer_than(run: &ai_run::Model, other: &ai_run::Model) -> bool {
    let at =
        |run: &ai_run::Model| time(run.ended_at.as_deref().or(run.started_at.as_deref()).unwrap_or(&run.queued_at));
    (weight(run), at(run)) >= (weight(other), at(other))
}

fn work_by_ticket(board: &Board) -> HashMap<&str, Work<'_>> {
    let mut out: HashMap<&str, Work<'_>> = HashMap::new();
    for run in &board.runs {
        let Some(key) = run.ticket_id.as_deref() else { continue };
        let work = out.entry(key).or_default();
        if work.run.is_none_or(|kept| newer_than(run, kept)) {
            work.run = Some(run);
        }
    }
    for row in &board.outside {
        if let Some(key) = row.ticket_id.as_deref() {
            out.entry(key).or_default().outside = Some(row);
        }
    }
    out
}

/// Whether the ticket belongs on its column in this period, before the column is cut.
fn belongs(board: &Board, ticket: &Ticket, work: Work<'_>) -> bool {
    let live = work.works() || board.waits.contains(&ticket.id);
    if ticket.parent_id.is_some() {
        return live;
    }
    live || ticket.status == "in-progress"
        || board.review_is_asked(ticket)
        || ticket.changed.is_some_and(|at| at >= board.from)
}

/// Why the ticket is shown, as far as it can be said without the run's steps (a running one may still be quiet).
fn why(board: &Board, ticket: &Ticket, work: Work<'_>) -> Why {
    if board.waits.contains(&ticket.id) {
        Why::Waits
    } else if work.works() {
        Why::Running
    } else if ticket.status != "done" && work.run.is_some_and(has_failed) {
        Why::Failed
    } else if board.review_is_asked(ticket) {
        Why::Review
    } else {
        Why::Changed
    }
}

struct Step {
    title: String,
    at: String,
}

/// The last thing a run did that a person would call a step.
async fn newest_step(session: &Session, run_id: &str) -> ApiResult<Option<Step>> {
    let row: Option<(String, String)> = ai_run_step::Entity::find()
        .select_only()
        .columns([ai_run_step::Column::Title, ai_run_step::Column::At])
        .filter(ai_run_step::Column::RunId.eq(run_id))
        .filter(ai_run_step::Column::Kind.is_not_in(["hook", "role", "start", "end"]))
        .order_by_desc(ai_run_step::Column::Seq)
        .limit(1)
        .into_tuple()
        .one(session)
        .await?;
    Ok(row.map(|(title, at)| Step { title, at }))
}

/// The role that works in a run now: the newest one that has not ended, else the lead.
async fn role(session: &Session, run_id: &str) -> ApiResult<String> {
    let row = ai_run_agent::Entity::find()
        .filter(ai_run_agent::Column::RunId.eq(run_id))
        .filter(ai_run_agent::Column::EndedAt.is_null())
        .order_by_desc(ai_run_agent::Column::StartedAt)
        .one(session)
        .await?;
    Ok(row.map(|agent| agent.agent_type).filter(|role| !role.is_empty()).unwrap_or_else(|| "lead".to_string()))
}

/// The title of the newest step of a run, for the list of what happened.
pub async fn step_of(session: &Session, run_id: &str) -> ApiResult<Option<(String, String)>> {
    Ok(newest_step(session, run_id).await?.map(|step| (step.title, step.at)))
}

/// What a team on a card is doing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum State {
    Ask,
    Work,
    Stuck,
    Done,
    Rest,
}

impl State {
    fn name(self) -> &'static str {
        match self {
            State::Ask => "ask",
            State::Work => "work",
            State::Stuck => "stuck",
            State::Done => "done",
            State::Rest => "rest",
        }
    }
}

fn state(board: &Board, ticket: &Ticket, work: Work<'_>) -> State {
    if board.waits.contains(&ticket.id) {
        return State::Ask;
    }
    if work.works() {
        return State::Work;
    }
    let queued = work.run.is_some_and(|run| matches!(run.state.as_str(), "queued" | "starting" | "running"));
    if queued {
        return State::Rest;
    }
    if board.set_aside.contains(&ticket.id) || work.run.is_some_and(has_failed) {
        return State::Stuck;
    }
    match work.run {
        Some(run) if run.state == "finished" => State::Done,
        _ => State::Rest,
    }
}

/// What the last write of a session from outside was, in the words of the board's own list of them.
fn outside_words(action: Option<&str>) -> Option<&'static str> {
    Some(match action? {
        "comment" => "Wrote a comment",
        "work_log" => "Wrote in the work log",
        "picture" => "Added a picture",
        "file" => "Added a file",
        "subtask" => "Added a sub-task",
        "subtask_done" => "Ticked a sub-task",
        "criterion" => "Added a criterion",
        "criterion_done" => "Checked a criterion",
        "test_case" => "Wrote a test case",
        "finding" => "Wrote a finding",
        "created" => "Made the ticket",
        "deleted" => "Deleted the ticket",
        "status" => "Moved the ticket",
        "updated" => "Changed the ticket",
        "branch" => "Worked on a branch",
        "question" => "Asked a question",
        _ => return None,
    })
}

/// A person's initials, as the board's avatars write them.
pub fn initials(name: &str) -> String {
    name.split_whitespace().filter_map(|word| word.chars().next()).take(2).flat_map(char::to_uppercase).collect()
}

/// `(done, total)` of a JSON checklist of `{done}`.
pub fn ticks(list: &str) -> (usize, usize) {
    let items: Vec<Value> = serde_json::from_str(list).unwrap_or_default();
    (items.iter().filter(|item| item["done"] == true).count(), items.len())
}

/// The fields of a card that come from who works on it.
struct Who {
    worker: Value,
    person: Value,
    note: Option<String>,
    run_id: Value,
    started_at: Value,
    last_step_at: Value,
}

fn first_line(text: &str) -> Option<String> {
    text.lines().map(str::trim).find(|line| !line.is_empty()).map(str::to_string)
}

/// Who is on the card: the team or the session from outside when an AI has to do with it, else the assignee.
async fn who(session: &Session, board: &Board, ticket: &Ticket, work: Work<'_>, why: &mut Why) -> ApiResult<Who> {
    let step = match work.run {
        Some(run) => newest_step(session, &run.id).await?,
        None => None,
    };
    if *why == Why::Running && work.run.is_some_and(is_working) && work.outside.is_none() {
        let last = step.as_ref().map(|s| s.at.as_str()).or(work.run.and_then(|r| r.started_at.as_deref()));
        let silent = Duration::minutes(QUIET_AFTER_MINUTES);
        if last.and_then(time).is_some_and(|at| board.now - at >= silent) {
            *why = Why::Quiet;
        }
    }
    let state = state(board, ticket, work);
    // a session from outside speaks for the card unless a run of a team is at it
    if let Some(client) = work.outside.filter(|_| !work.run.is_some_and(|run| weight(run) > 2)) {
        let note = match state {
            State::Ask => Some("Waits for your answer".to_string()),
            _ => outside_words(client.last_action.as_deref()).map(str::to_string),
        };
        let worker = json!({"kind": "outside", "name": client.label, "color": null, "role": "guest",
                            "state": state.name()});
        return Ok(Who {
            worker,
            person: Value::Null,
            note,
            run_id: Value::Null,
            started_at: stamp_of(Some(&client.first_seen)),
            last_step_at: stamp_of(Some(&client.last_seen)),
        });
    }
    let assignee = board.member(ticket.assignee.as_deref());
    let team = assignee.filter(|m| m.kind == "ai");
    // a run that is over stays on the card until a person takes the ticket, unless it left something to see to
    let taken = assignee.is_some_and(|m| m.kind == "human");
    let speaks = work.run.is_some_and(|run| !taken || weight(run) > 1 || has_failed(run))
        || board.set_aside.contains(&ticket.id);
    let name = match work.run.filter(|_| speaks) {
        Some(run) => board.member(Some(&run.member_id)).or(team),
        None => team,
    };
    let note = match state {
        State::Ask => Some("Waits for your answer".to_string()),
        _ if *why == Why::Quiet => Some("No step for 25 min".to_string()),
        _ if name.is_none() => None,
        State::Work => step.as_ref().map(|s| s.title.clone()),
        State::Rest => work.run.and_then(|r| r.waiting_reason.clone()),
        State::Stuck => work.run.and_then(|r| r.ended_reason.as_deref()).and_then(first_line),
        State::Done => None,
    };
    let Some(member) = name else {
        let person = assignee.map(|m| json!({"name": m.name, "initials": initials(&m.name)}));
        return Ok(Who {
            worker: Value::Null,
            person: person.unwrap_or(Value::Null),
            note,
            run_id: Value::Null,
            started_at: Value::Null,
            last_step_at: Value::Null,
        });
    };
    let playing = match work.run {
        Some(run) => role(session, &run.id).await?,
        None => "lead".to_string(),
    };
    Ok(Who {
        worker: json!({"kind": "team", "name": member.name, "color": member.color, "role": playing,
                       "state": state.name()}),
        person: Value::Null,
        note,
        run_id: work.run.map_or(Value::Null, |r| json!(r.id)),
        started_at: stamp_of(work.run.and_then(|r| r.started_at.as_deref())),
        last_step_at: stamp_of(step.as_ref().map(|s| s.at.as_str())),
    })
}

async fn card(session: &Session, board: &Board, ticket: &Ticket, work: Work<'_>, mut why: Why) -> ApiResult<Value> {
    let who = who(session, board, ticket, work, &mut why).await?;
    let (done, total) = ticks(&ticket.sub_tasks);
    Ok(json!({
        "key": ticket.id,
        "title": ticket.title,
        "status": ticket.status,
        "priority": ticket.priority,
        "parent": ticket.parent_id,
        "why": why.name(),
        "updated_at": ticket.changed.map(stamp),
        "tasks_done": done,
        "tasks_total": total,
        "person": who.person,
        "worker": who.worker,
        "note": who.note,
        "run_id": who.run_id,
        "started_at": who.started_at,
        "last_step_at": who.last_step_at,
    }))
}

/// The six columns of `chosen`, none on a board without a project.
pub async fn columns(session: &Session, board: &Board, chosen: Option<&project::Model>) -> ApiResult<Vec<Value>> {
    let Some(chosen) = chosen else { return Ok(Vec::new()) };
    let work = work_by_ticket(board);
    let mut out = Vec::new();
    for (status, name) in COLUMNS {
        let mut shown: Vec<(Why, &Ticket, Work<'_>)> = board
            .tickets
            .iter()
            .filter(|t| t.project_id == chosen.id && t.status == status)
            .map(|t| (t, work.get(t.id.as_str()).copied().unwrap_or_default()))
            .filter(|(t, work)| belongs(board, t, *work))
            .map(|(t, work)| (why(board, t, work), t, work))
            .collect();
        shown.sort_by_cached_key(|(why, t, _)| (why.rank(), std::cmp::Reverse(t.changed), t.id.clone()));
        let total = shown.len();
        let mut cards = Vec::new();
        for (why, ticket, work) in shown.into_iter().take(MOST_CARDS) {
            cards.push(card(session, board, ticket, work, why).await?);
        }
        out.push(json!({"status": status, "name": name, "total": total, "tickets": cards}));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn initials_are_the_first_letters_of_two_words() {
        assert_eq!(initials("An Nguyen"), "AN");
        assert_eq!(initials("đỗ  ánh ba"), "ĐÁ");
        assert_eq!(initials("Cher"), "C");
        assert_eq!(initials("  "), "");
    }

    #[test]
    fn a_checklist_counts_what_is_ticked() {
        assert_eq!(ticks(r#"[{"done": true}, {"done": false}, {}]"#), (1, 3));
        assert_eq!(ticks("not json"), (0, 0));
    }
}
