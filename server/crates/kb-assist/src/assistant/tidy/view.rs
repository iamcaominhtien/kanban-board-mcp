//! A change as the API shows it, and the sentence of a rule's reason, filled when it is read so that "due on Friday"
//! is still true a day later.

use std::collections::HashMap;

use chrono::NaiveDate;
use kb_ai::store::loads;
use kb_base::time;
use kb_db::Session;
use kb_db::entities::{ai_insight, board_action, ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use serde_json::{Value, json};

use super::board::{self, Board, is_open, when};
use super::may::Kind;
use super::{holds, plan, state};
use crate::assistant::round::{self, rules};

/// The most rows one list gives.
const LIST_MAX: usize = 200;

fn counted(n: usize) -> String {
    let words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
    words.get(n).map_or_else(|| n.to_string(), |word| (*word).to_string())
}

/// The sentence of a reason: the words of the AI, or the numbers of a rule filled in.
pub fn sentence(reason: &Value, board: &Board) -> String {
    if let Some(words) = reason.as_str() {
        return words.to_string();
    }
    if let Some(words) = reason.get("text").and_then(Value::as_str) {
        return words.to_string();
    }
    let mut parts = Vec::new();
    let due = reason.get("due").and_then(Value::as_str).and_then(|d| d.parse::<NaiveDate>().ok());
    if let Some(due) = due {
        let today = time::local_now().date_naive();
        let verb = if due < today { "was" } else { "is" };
        parts.push(format!("it {verb} due {}", rules::day_name(due, today)));
    }
    let waiting: Vec<&str> = reason
        .get("waits")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .filter(|id| board.ticket(id).is_some_and(is_open))
        .collect();
    let top = reason.get("top").filter(|top| !top.is_null());
    match waiting.as_slice() {
        [] => {}
        [one] => {
            let higher = top
                .filter(|top| top.get("id").and_then(Value::as_str) == Some(*one))
                .and_then(|top| top.get("priority").and_then(Value::as_str))
                .map(|priority| format!(" and is {}", rules::title_case(priority)));
            parts.push(format!("{one} waits for it{}", higher.unwrap_or_default()));
        }
        many => parts.push(format!("{} tickets wait for it", counted(many.len()))),
    }
    if parts.is_empty() {
        return "The board counted that it should come first.".to_string();
    }
    let joined = parts.join(" and ");
    // a ticket's key keeps its letters as they are
    let words = if joined.starts_with("it ") || due.is_none() && waiting.len() > 1 {
        rules::title_case(&joined)
    } else {
        joined
    };
    format!("{words}.")
}

fn name_of(board: &Board, id: Option<&Value>) -> Value {
    let member = id.and_then(Value::as_str).and_then(|id| board.members.get(id));
    member.map_or(Value::Null, |m| json!({"id": m.id, "name": m.name, "kind": m.kind}))
}

/// What the ticket has now of what a tag or a link adds to: its tags, or the tickets it is linked to.
fn had(kind: Option<Kind>, board: &Board, ticket_id: &str) -> Vec<String> {
    let Some(ticket) = board.ticket(ticket_id) else { return Vec::new() };
    match kind {
        Some(Kind::Tag) => board::tags_of(ticket),
        Some(Kind::Link) => board::list(&ticket.links)
            .iter()
            .filter_map(|l| l.get("target_id").and_then(Value::as_str).map(str::to_string))
            .collect(),
        _ => Vec::new(),
    }
}

/// The value the ticket has now in the one field the kind changes; `None` for a kind without such a field.
fn now_of(kind: Option<Kind>, ticket: &ticket::Model) -> Option<&str> {
    match kind? {
        Kind::Priority => Some(ticket.priority.as_str()),
        Kind::DueDate => ticket.due_date.as_deref(),
        Kind::Status => Some(ticket.status.as_str()),
        _ => None,
    }
}

/// One row as the page reads it. `recent`: the last full round made it, or it was answered since.
pub fn item(row: &board_action::Model, board: &Board, recent: bool) -> Value {
    let change = loads(Some(&row.change), json!({}));
    let kind = Kind::of(&row.kind);
    let member = matches!(kind, Some(Kind::Assign | Kind::Start));
    let to = if member { name_of(board, change.get("new")) } else { Value::Null };
    let from = if member { name_of(board, change.get("old")) } else { Value::Null };
    // a change that started a team speaks of that run only; any other row, of whatever works on the ticket
    let started = change.get("run_id").and_then(Value::as_str);
    let run_active = started.map_or_else(|| board.has_run(&row.ticket_id), |run| board.goes_on(run));
    let ticket = board.ticket(&row.ticket_id);
    let holder =
        ticket.and_then(|t| t.assignee.as_deref()).and_then(|id| board.members.get(id)).map(|m| m.name.as_str());
    json!({
        "id": row.id,
        "project_id": row.project_id,
        "round_id": row.round_id,
        "finding_id": row.finding_id,
        "kind": row.kind,
        "ticket_id": row.ticket_id,
        "ticket_title": board.ticket(&row.ticket_id).map(|t| t.title.as_str()),
        "change": change,
        "reason": sentence(&loads(Some(&row.reason), Value::Null), board),
        "by": row.by,
        "evidence": loads(Some(&row.evidence), json!([])),
        "checked": loads(Some(&row.checked), json!([])),
        "state": row.state,
        "decided_by": row.decided_by,
        "created_at": row.created_at,
        "decided_at": row.decided_at,
        "undone_at": row.undone_at,
        "recent": recent,
        "to_member": to,
        "from_member": from,
        "run_active": run_active,
        "run_since": board.run_since(&row.ticket_id),
        "had": had(kind, board, &row.ticket_id),
        // what the ticket is now: why a suggestion no longer fits, and what stands where an Undo was not made
        "ticket_status": ticket.map(|t| t.status.as_str()),
        "now": ticket.and_then(|t| now_of(kind, t)),
        "holder": holder,
    })
}

/// Whether the last full round made the row, or somebody answered or undid it since that round began.
async fn since_last_round(session: &Session, project_id: &str) -> Result<impl Fn(&board_action::Model) -> bool, DbErr> {
    let last = round::last_full(session, project_id).await?;
    let started = last.as_ref().and_then(|r| when(Some(&r.started_at)));
    let id = last.map(|r| r.id);
    Ok(move |row: &board_action::Model| {
        let after =
            |at: &Option<String>| started.is_some_and(|started| when(at.as_deref()).is_some_and(|at| at >= started));
        (id.is_some() && row.round_id == id) || after(&row.decided_at) || after(&row.undone_at)
    })
}

/// The changes of a project, the oldest first; `wanted`: only those in this state. A suggestion that no longer fits its
/// ticket is marked `gone` on the way.
///
/// # Errors
///
/// When the database fails.
pub async fn list(session: &Session, project_id: &str, wanted: Option<&str>) -> Result<(usize, Vec<Value>), DbErr> {
    let board = Board::load(session, project_id).await?;
    let waiting = board_action::Entity::find()
        .filter(board_action::Column::ProjectId.eq(project_id))
        .filter(board_action::Column::State.eq(state::SUGGESTED))
        .filter(board_action::Column::DecidedAt.is_null())
        .all(session)
        .await?;
    let mut today = HashMap::new();
    for (row, read) in holds::judge(session, &board, project_id, waiting).await? {
        match read {
            Some(read) => {
                today.insert(read.id.clone(), read);
            }
            None => super::set_state(&row, state::GONE, None).await?,
        }
    }
    let mut query = board_action::Entity::find().filter(board_action::Column::ProjectId.eq(project_id));
    if let Some(wanted) = wanted {
        query = query.filter(board_action::Column::State.eq(wanted));
    }
    let rows =
        query.order_by_asc(board_action::Column::CreatedAt).order_by_asc(board_action::Column::Id).all(session).await?;
    let recent = since_last_round(session, project_id).await?;
    let total = rows.len();
    let rows = urgent_first(session, rows.into_iter().skip(total.saturating_sub(LIST_MAX)).collect()).await?;
    let read = |row: &board_action::Model| item(today.get(&row.id).unwrap_or(row), &board, recent(row));
    Ok((total, rows.iter().map(read).collect()))
}

/// The same rows, with what waits for an answer in the order of how much it counts: the score of its finding, or
/// what an AI's proposal counts. The other rows keep their places.
async fn urgent_first(session: &Session, rows: Vec<board_action::Model>) -> Result<Vec<board_action::Model>, DbErr> {
    let findings: Vec<&str> = rows.iter().filter_map(|row| row.finding_id.as_deref()).collect();
    let scores: HashMap<String, f64> = ai_insight::Entity::find()
        .filter(ai_insight::Column::Id.is_in(findings))
        .all(session)
        .await?
        .into_iter()
        .map(|finding| (finding.id, f64::from(finding.score)))
        .collect();
    let score = |row: &board_action::Model| {
        row.finding_id.as_ref().and_then(|id| scores.get(id)).copied().unwrap_or(plan::AI_SCORE)
    };
    let waits = |row: &&board_action::Model| row.state == state::SUGGESTED;
    let mut waiting: Vec<board_action::Model> = rows.iter().filter(waits).cloned().collect();
    // a stable sort: among equals the oldest stays first
    waiting.sort_by(|a, b| score(b).total_cmp(&score(a)));
    let mut waiting = waiting.into_iter();
    Ok(rows.into_iter().filter_map(|row| if waits(&&row) { waiting.next() } else { Some(row) }).collect())
}

/// One row as [`list`] gives it.
///
/// # Errors
///
/// When the database fails.
pub async fn one(session: &Session, row: &board_action::Model) -> Result<Value, DbErr> {
    let board = Board::load(session, &row.project_id).await?;
    let recent = since_last_round(session, &row.project_id).await?;
    let waits = row.state == state::SUGGESTED && row.decided_at.is_none();
    let today = if waits { holds::judge(session, &board, &row.project_id, vec![row.clone()]).await? } else { vec![] };
    let today = today.into_iter().find_map(|(_, read)| read);
    Ok(item(today.as_ref().unwrap_or(row), &board, recent(row)))
}
