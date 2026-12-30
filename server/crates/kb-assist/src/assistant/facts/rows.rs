//! The rounds, the changes and the check-ins of a project, as the tool gives them.

use std::collections::HashMap;

use chrono::{DateTime, Local, Utc};
use kb_ai::store::loads;
use kb_ai_run::health::ENDED;
use kb_db::Session;
use kb_db::entities::{board_action, ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect};
use serde_json::{Map, Value, json};

use super::{LIMIT_MAX, when};
use crate::assistant::checkin::view as checkins;
use crate::assistant::round;
use crate::assistant::tidy::board::Board;
use crate::assistant::tidy::{holds, state, view};

/// The most characters of one text of a ticket or a run that the tool gives.
const TEXT_MAX: usize = 300;

/// `text`, cut to what one answer can use.
pub(super) fn cut(text: &str) -> String {
    let mut out: String = text.chars().take(TEXT_MAX).collect();
    if out.len() < text.len() {
        out.push('…');
    }
    out
}

/// Every text in `value`, cut.
pub(super) fn cut_texts(value: Value) -> Value {
    match value {
        Value::String(text) => Value::String(cut(&text)),
        Value::Array(items) => Value::Array(items.into_iter().map(cut_texts).collect()),
        Value::Object(map) => Value::Object(map.into_iter().map(|(k, v)| (k, cut_texts(v))).collect()),
        other => other,
    }
}

/// Whether `at` lies in the range; a time that cannot be read lies in no range.
pub(super) fn within(at: &str, since: Option<DateTime<Utc>>, until: Option<DateTime<Utc>>) -> bool {
    if since.is_none() && until.is_none() {
        return true;
    }
    when::moment(at).is_some_and(|at| since.is_none_or(|s| at >= s) && until.is_none_or(|u| at < u))
}

/// The id of the newest ticket of these projects.
pub(super) async fn newest_ticket(session: &Session, projects: &[&str]) -> Result<Option<String>, DbErr> {
    ticket::Entity::find()
        .select_only()
        .column(ticket::Column::Id)
        .filter(ticket::Column::ProjectId.is_in(projects.iter().copied()))
        .order_by_desc(ticket::Column::CreatedAt)
        .order_by_desc(ticket::Column::Id)
        .limit(1)
        .into_tuple()
        .one(session)
        .await
}

/// The newest rounds of Board AI, newest first.
pub(super) async fn rounds(
    session: &Session,
    project_id: &str,
    since: Option<DateTime<Utc>>,
    until: Option<DateTime<Utc>>,
    limit: Option<usize>,
    now: DateTime<Local>,
) -> Result<Value, DbErr> {
    let rows = round::list(session, project_id, LIMIT_MAX as u64).await?;
    let fitting: Vec<_> = rows.iter().filter(|r| within(&r.started_at, since, until)).collect();
    let items: Vec<Value> = fitting
        .iter()
        .take(limit.unwrap_or(LIMIT_MAX))
        .map(|r| {
            json!({
                "at": when::stored(&r.started_at, now),
                "kind": r.kind,
                "found": r.found,
                "new": r.new,
                "resolved": r.resolved,
                "ai": r.ai,
                "error": r.error,
            })
        })
        .collect();
    Ok(json!({"total": fitting.len(), "rounds": items}))
}

/// The moment a change moved last: undone, decided or made.
fn moved_at(row: &board_action::Model) -> &str {
    row.undone_at.as_deref().or(row.decided_at.as_deref()).unwrap_or(&row.created_at)
}

/// One change of Board AI: what, why, when and who decided. Read only: unlike the list of the page, a suggestion that
/// no longer fits is not marked here.
pub(super) fn change(row: &board_action::Model, board: &Board, now: DateTime<Local>) -> Value {
    let at = |text: &Option<String>| text.as_deref().map(|at| when::stored(at, now));
    let mut out = Map::new();
    out.insert("action_id".into(), json!(row.id));
    out.insert("ticket".into(), json!(row.ticket_id));
    out.insert("title".into(), json!(board.ticket(&row.ticket_id).map(|t| t.title.as_str())));
    out.insert("kind".into(), json!(row.kind));
    out.insert("change".into(), cut_texts(loads(Some(&row.change), json!({}))));
    out.insert("why".into(), json!(cut(&view::sentence(&loads(Some(&row.reason), Value::Null), board))));
    out.insert("state".into(), json!(row.state));
    out.insert("suggested_at".into(), json!(when::stored(&row.created_at, now)));
    out.insert("decided_by".into(), json!(row.decided_by));
    out.insert("decided_at".into(), json!(at(&row.decided_at)));
    out.insert("undone_at".into(), json!(at(&row.undone_at)));
    Value::Object(out)
}

/// What Board AI changed and suggests, the newest first.
pub(super) async fn actions(
    session: &Session,
    project_id: &str,
    ticket: Option<&ticket::Model>,
    since: Option<DateTime<Utc>>,
    until: Option<DateTime<Utc>>,
    limit: Option<usize>,
    now: DateTime<Local>,
) -> Result<Value, DbErr> {
    let board = Board::load(session, project_id).await?;
    let mut query = board_action::Entity::find().filter(board_action::Column::ProjectId.eq(project_id));
    if let Some(ticket) = ticket {
        query = query.filter(board_action::Column::TicketId.eq(ticket.id.as_str()));
    }
    let mut rows = query.order_by_desc(board_action::Column::CreatedAt).all(session).await?;
    rows.retain(|row| within(moved_at(row), since, until));
    let total = rows.len();
    rows.truncate(limit.unwrap_or(LIMIT_MAX));
    // one that still waits reads as it does on the page; only reading it marks nothing
    let waits = |row: &&board_action::Model| row.state == state::SUGGESTED && row.decided_at.is_none();
    let waiting = rows.iter().filter(waits).cloned().collect();
    let judged = holds::judge(session, &board, project_id, waiting).await?;
    let mut today: HashMap<String, Option<board_action::Model>> =
        judged.into_iter().map(|(row, read)| (row.id, read)).collect();
    let read = |mut row: board_action::Model| match today.remove(&row.id) {
        Some(Some(read)) => read,
        Some(None) => {
            row.state = state::GONE.to_string();
            row
        }
        None => row,
    };
    let items: Vec<Value> = rows.into_iter().map(read).map(|row| change(&row, &board, now)).collect();
    Ok(json!({"total": total, "actions": items}))
}

/// What the teams said when they were asked how it goes, the newest first; with a ticket, also how it goes there now.
pub(super) async fn checkins(
    session: &Session,
    project_id: &str,
    ticket: Option<&ticket::Model>,
    since: Option<DateTime<Utc>>,
    until: Option<DateTime<Utc>>,
    limit: Option<usize>,
    now: DateTime<Local>,
) -> Result<Value, DbErr> {
    let id = ticket.map(|t| t.id.as_str());
    let since = since.map(|since| since.to_rfc3339());
    let mut rows = checkins::list(session, project_id, id, since.as_deref()).await?;
    rows.retain(|row| row.get("asked_at").and_then(Value::as_str).is_some_and(|at| within(at, None, until)));
    rows.reverse();
    let total = rows.len();
    let items: Vec<Value> = rows
        .into_iter()
        .take(limit.unwrap_or(LIMIT_MAX))
        .map(|row| {
            let text = |key: &str| row.get(key).and_then(Value::as_str);
            json!({
                "ticket": text("ticket_id"),
                "team": text("team"),
                "asked_by": text("asked_by"),
                "asked_at": text("asked_at").map(|at| when::stored(at, now)),
                "answered_at": text("answered_at").map(|at| when::stored(at, now)),
                "answer": text("answer").map(cut),
                "blocked": row.get("blocked"),
                "state": text("state"),
            })
        })
        .collect();
    let mut out = json!({"total": total, "checkins": items});
    if let Some(ticket) = ticket {
        out["now_on_ticket"] = how_it_goes(session, ticket, now).await?;
    }
    Ok(out)
}

/// How a ticket goes, from what the board knows without asking: its state, the team's run, its last step, the ticked
/// sub-tasks, its last change, and whether the person could ask the team.
async fn how_it_goes(session: &Session, ticket: &ticket::Model, now: DateTime<Local>) -> Result<Value, DbErr> {
    let line = checkins::line(session, &ticket.id).await?.unwrap_or_else(|| json!({}));
    let last_change = loads(Some(&ticket.activity_log), json!([]));
    let last_change = last_change.as_array().and_then(|entries| entries.last()).cloned();
    let step = line.get("last_step").filter(|step| !step.is_null());
    let step = step.map(|step| {
        let at = step.get("at").and_then(Value::as_str).map(|at| when::stored(at, now));
        json!({"text": step.get("text").and_then(Value::as_str).map(cut), "at": at})
    });
    let run = line.get("run").filter(|run| !run.is_null());
    let going =
        run.and_then(|run| run.get("state")).and_then(Value::as_str).is_some_and(|state| !ENDED.contains(&state));
    let last_change = last_change.map(|mut change| {
        if let Some(at) = change.get("at").and_then(Value::as_str) {
            change["at"] = json!(when::stored(at, now));
        }
        cut_texts(change)
    });
    Ok(json!({
        "ticket": ticket.id,
        "title": ticket.title,
        "status": ticket.status,
        "priority": ticket.priority,
        "team": line.get("team"),
        "a_team_works_on_it": going,
        "last_step": step,
        "sub_tasks_ticked": line.get("tasks"),
        "can_ask_team": line.get("off").is_none_or(Value::is_null),
        "cannot_ask_because": line.get("off"),
        // a command that runs, an open question or a pause: asking would ask nobody
        "board_already_knows": line.get("explains"),
        "last_change": last_change,
        "updated_at": when::stored(&ticket.updated_at, now),
    }))
}
