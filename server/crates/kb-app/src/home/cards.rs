//! The board's columns: which tickets show, why each one is there, who works on it, and their order.

use std::collections::HashMap;

use chrono::Duration;
use serde_json::{Value, json};

use kb_base::ApiResult;
use kb_db::Session;
use kb_db::entities::{ai_run_agent, ai_run_step, mcp_client, member, project};
use kb_db::sea_orm::{ColumnTrait, Condition, EntityTrait, QueryFilter, QueryOrder, QuerySelect};

use super::board::{Board, Run, Ticket, hit_the_limit, stamp, stamp_of, time};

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
    run: Option<&'a Run>,
    outside: Option<&'a mcp_client::Model>,
}

impl Work<'_> {
    fn works(&self) -> bool {
        self.run.is_some_and(is_working) || self.outside.is_some()
    }
}

fn is_working(run: &Run) -> bool {
    matches!(run.state.as_str(), "starting" | "running") && !run.paused
}

/// How much a run says about its ticket now: the higher one is the card's.
fn weight(run: &Run) -> u8 {
    match run.state.as_str() {
        "needs_input" => 4,
        "starting" | "running" => 3,
        "queued" => 2,
        _ => 1,
    }
}

fn newer_than(run: &Run, other: &Run) -> bool {
    let at = |run: &Run| time(run.ended_at.as_deref().or(run.started_at.as_deref()).unwrap_or(&run.queued_at));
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
    } else if ticket.status != "done" && work.run.is_some_and(|run| board.has_failed(run)) {
        Why::Failed
    } else if board.review_is_asked(ticket) {
        Why::Review
    } else {
        Why::Changed
    }
}

/// The last thing a run did that a person would call a step.
pub struct Step {
    pub title: String,
    pub at: String,
}

/// How many runs one query asks about: a database takes only so many values and so deep a condition.
const RUNS_ASKED: usize = 200;

/// The newest step of each of these runs, by run. One reading for all of them: a board shows hundreds of cards.
pub async fn newest_steps(session: &Session, runs: &[&str]) -> ApiResult<HashMap<String, Step>> {
    use ai_run_step::Column as C;
    let mut out = HashMap::new();
    for part in runs.chunks(RUNS_ASKED) {
        let last: Vec<(String, i32)> = ai_run_step::Entity::find()
            .select_only()
            .column(C::RunId)
            .column_as(C::Seq.max(), "seq")
            .filter(C::RunId.is_in(part.iter().copied()))
            .filter(C::Kind.is_not_in(["hook", "role", "start", "end"]))
            .group_by(C::RunId)
            .into_tuple()
            .all(session)
            .await?;
        if last.is_empty() {
            continue;
        }
        let those = last.into_iter().fold(Condition::any(), |any, (run, seq)| {
            any.add(Condition::all().add(C::RunId.eq(run)).add(C::Seq.eq(seq)))
        });
        let rows: Vec<(String, String, String)> = ai_run_step::Entity::find()
            .select_only()
            .columns([C::RunId, C::Title, C::At])
            .filter(those)
            .into_tuple()
            .all(session)
            .await?;
        out.extend(rows.into_iter().map(|(run, title, at)| (run, Step { title, at })));
    }
    Ok(out)
}

/// The role that works in each of these runs now: the newest one that has not ended. A run without one is its lead's.
async fn roles(session: &Session, runs: &[&str]) -> ApiResult<HashMap<String, String>> {
    let mut out = HashMap::new();
    for part in runs.chunks(RUNS_ASKED) {
        let rows: Vec<(String, String)> = ai_run_agent::Entity::find()
            .select_only()
            .columns([ai_run_agent::Column::RunId, ai_run_agent::Column::AgentType])
            .filter(ai_run_agent::Column::RunId.is_in(part.iter().copied()))
            .filter(ai_run_agent::Column::EndedAt.is_null())
            .order_by_desc(ai_run_agent::Column::StartedAt)
            .into_tuple()
            .all(session)
            .await?;
        for (run, role) in rows {
            out.entry(run).or_insert(role);
        }
    }
    Ok(out)
}

/// What the runs of the shown cards are doing.
struct Playing {
    steps: HashMap<String, Step>,
    roles: HashMap<String, String>,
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
    // a ticket that is done has nothing left to see to
    let open = ticket.status != "done";
    if open && (board.set_aside.contains(&ticket.id) || work.run.is_some_and(|run| board.has_failed(run))) {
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
fn who(playing: &Playing, board: &Board, ticket: &Ticket, work: Work<'_>, why: &mut Why) -> Who {
    let step = work.run.and_then(|run| playing.steps.get(&run.id));
    if *why == Why::Running && work.run.is_some_and(is_working) && work.outside.is_none() {
        let last = step.map(|s| s.at.as_str()).or(work.run.and_then(|r| r.started_at.as_deref()));
        let silent = Duration::minutes(QUIET_AFTER_MINUTES);
        if last.and_then(time).is_some_and(|at| board.now - at >= silent) {
            *why = Why::Quiet;
        }
    }
    let state = state(board, ticket, work);
    // a session from outside speaks for the card unless a run of a team is at it
    if let Some(client) = work.outside.filter(|_| work.run.is_none_or(|run| weight(run) <= 2)) {
        let note = match state {
            State::Ask => Some("Waits for your answer".to_string()),
            _ => outside_words(client.last_action.as_deref()).map(str::to_string),
        };
        let worker = json!({"kind": "outside", "name": client.label, "color": null, "role": "guest",
                            "state": state.name()});
        return Who {
            worker,
            person: Value::Null,
            note,
            run_id: Value::Null,
            started_at: stamp_of(Some(&client.first_seen)),
            last_step_at: stamp_of(Some(&client.last_seen)),
        };
    }
    let assignee = board.member(ticket.assignee.as_deref());
    let team = assignee.filter(|m| m.kind == "ai");
    // a run that is over stays on the card until a person takes the ticket, unless it left something to see to
    let taken = assignee.is_some_and(|m| m.kind == "human");
    let speaks = work.run.is_some_and(|run| !taken || weight(run) > 1 || board.has_failed(run))
        || board.set_aside.contains(&ticket.id);
    let name = match work.run.filter(|_| speaks) {
        Some(run) => {
            // a removed team stays only with what it left: work that is done, or something to see to
            let left = |m: &&member::Model| m.kind != "ai_removed" || ticket.status == "done" || board.has_failed(run);
            board.member(Some(&run.member_id)).filter(left).or(team)
        }
        None => team,
    };
    let note = match state {
        State::Ask => Some("Waits for your answer".to_string()),
        _ if *why == Why::Quiet => Some("No step for 25 min".to_string()),
        State::Stuck => {
            let reason = work.run.filter(|_| name.is_some()).and_then(|r| r.ended_reason.as_deref());
            let aside = || board.set_aside.contains(&ticket.id).then(|| "Set aside by its release".to_string());
            reason.and_then(first_line).or_else(aside)
        }
        _ if name.is_none() => None,
        State::Work => step.map(|s| s.title.clone()),
        State::Rest => work.run.and_then(|run| {
            let limit = || hit_the_limit(run).then(|| "Stopped at the usage limit".to_string());
            run.waiting_reason.clone().or_else(limit)
        }),
        State::Done => None,
    };
    let Some(member) = name else {
        let person = assignee.map(|m| json!({"name": m.name, "initials": initials(&m.name)}));
        return Who {
            worker: Value::Null,
            person: person.unwrap_or(Value::Null),
            note,
            run_id: Value::Null,
            started_at: Value::Null,
            last_step_at: Value::Null,
        };
    };
    let role = work.run.and_then(|run| playing.roles.get(&run.id)).map(String::as_str);
    let role = role.filter(|role| !role.is_empty()).unwrap_or("lead");
    Who {
        worker: json!({"kind": "team", "name": member.name, "color": member.color, "role": role,
                       "state": state.name()}),
        person: Value::Null,
        note,
        run_id: work.run.map_or(Value::Null, |r| json!(r.id)),
        started_at: stamp_of(work.run.and_then(|r| r.started_at.as_deref())),
        last_step_at: stamp_of(step.map(|s| s.at.as_str())),
    }
}

fn card(playing: &Playing, board: &Board, ticket: &Ticket, work: Work<'_>, mut why: Why) -> Value {
    let who = who(playing, board, ticket, work, &mut why);
    let (done, total) = ticks(&ticket.sub_tasks);
    json!({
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
    })
}

/// The six columns of `chosen`, none on a board without a project.
pub async fn columns(session: &Session, board: &Board, chosen: Option<&project::Model>) -> ApiResult<Vec<Value>> {
    let Some(chosen) = chosen else { return Ok(Vec::new()) };
    let work = work_by_ticket(board);
    let mut columns = Vec::new();
    for (status, name) in COLUMNS {
        let mut shown: Vec<(Why, &Ticket, Work<'_>)> = board
            .tickets
            .iter()
            .filter(|t| t.project_id == chosen.id && t.status == status)
            .map(|t| {
                let mut work = work.get(t.id.as_str()).copied().unwrap_or_default();
                // the session that finished a ticket is not still at it
                work.outside = work.outside.filter(|_| t.is_open());
                (t, work)
            })
            .filter(|(t, work)| belongs(board, t, *work))
            .map(|(t, work)| (why(board, t, work), t, work))
            .collect();
        shown.sort_by_cached_key(|(why, t, _)| (why.rank(), std::cmp::Reverse(t.changed), t.id.clone()));
        let total = shown.len();
        shown.truncate(MOST_CARDS);
        columns.push((status, name, total, shown));
    }
    let runs: Vec<&str> = columns
        .iter()
        .flat_map(|(.., shown)| shown.iter().filter_map(|(_, _, work)| work.run.map(|run| run.id.as_str())))
        .collect();
    let playing = Playing { steps: newest_steps(session, &runs).await?, roles: roles(session, &runs).await? };
    let out = columns.into_iter().map(|(status, name, total, shown)| {
        let cards: Vec<Value> =
            shown.into_iter().map(|(why, ticket, work)| card(&playing, board, ticket, work, why)).collect();
        json!({"status": status, "name": name, "total": total, "tickets": cards})
    });
    Ok(out.collect())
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
