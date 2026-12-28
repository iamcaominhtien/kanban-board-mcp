//! A question as the API shows it, and the list of them: the one that holds up the most open tickets first.

use std::collections::{HashMap, HashSet};

use kb_db::Session;
use kb_db::database;
use kb_db::entities::{ai_question, ai_run, ticket};
use kb_db::sea_orm::{ColumnTrait, Condition, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect};
use serde_json::{Value, json};

use super::{answer_of, choices, iso, object, undo_until, wait_minutes};

/// For each ticket, the open tickets that wait for it.
type Waiting = HashMap<String, Vec<String>>;

async fn waiting_on(session: &Session, project_id: &str) -> Result<(Waiting, HashSet<String>), DbErr> {
    let rows: Vec<(String, String, String)> = ticket::Entity::find()
        .select_only()
        .column(ticket::Column::Id)
        .column(ticket::Column::Status)
        .column(ticket::Column::BlockedBy)
        .filter(ticket::Column::ProjectId.eq(project_id))
        .into_tuple()
        .all(session)
        .await?;
    let mut waiting = Waiting::new();
    let tickets = rows.iter().map(|(id, ..)| id.clone()).collect();
    for (id, status, blocked_by) in rows {
        if matches!(status.as_str(), "done" | "wont_do") {
            continue;
        }
        for blocker in serde_json::from_str::<Vec<Value>>(&blocked_by).unwrap_or_default() {
            if let Some(blocker) = blocker.as_str() {
                waiting.entry(blocker.to_string()).or_default().push(id.clone());
            }
        }
    }
    Ok((waiting, tickets))
}

/// How many open tickets wait, directly or through others, for `ticket_id`.
fn blocks(waiting: &Waiting, ticket_id: &str) -> usize {
    let mut seen: HashSet<&str> = HashSet::from([ticket_id]);
    let mut next = vec![ticket_id];
    while let Some(id) = next.pop() {
        for blocked in waiting.get(id).into_iter().flatten() {
            if seen.insert(blocked) {
                next.push(blocked);
            }
        }
    }
    seen.len() - 1
}

/// What a list reads once per project.
struct Project {
    waiting: Waiting,
    /// The ids of the tickets the project holds.
    tickets: HashSet<String>,
    wait_minutes: i64,
}

async fn project_of(session: &Session, project_id: &str) -> Result<Project, DbErr> {
    let (waiting, tickets) = waiting_on(session, project_id).await?;
    Ok(Project { waiting, tickets, wait_minutes: wait_minutes(session, project_id).await? })
}

/// How much of the ten seconds to take the answer back is left, in milliseconds (`answering` only, never below 0). A
/// window counts from this: its computer's clock may be ahead of the board's or behind it.
fn undo_left_ms(row: &ai_question::Model) -> Option<i64> {
    undo_until(row).map(|until| (until - kb_base::time::now()).num_milliseconds().max(0))
}

fn json_of(row: &ai_question::Model, project: &Project, waits: &Waits) -> Value {
    let ticket_deleted =
        row.state == "withdrawn" && row.ticket_id.as_deref().is_some_and(|t| !project.tickets.contains(t));
    let action = row.action.as_deref().map(|a| Value::Object(object(Some(a))));
    let answer = answer_of(row).filter(|_| row.state != "open");
    let options: Vec<Value> = choices(row)
        .into_iter()
        .map(|c| {
            json!({"key": c.key, "label": c.label, "cost": c.cost, "suggested": c.suggested,
                   "needs_reason": c.needs_reason})
        })
        .collect();
    json!({
        "id": row.id,
        "project_id": row.project_id,
        "ticket_id": row.ticket_id,
        "run_id": row.run_id,
        "asker": Value::Object(object(Some(&row.asker))),
        "action": action,
        "level": row.level,
        "reversible": row.reversible,
        "text": row.text,
        "options": options,
        "blocks": row.ticket_id.as_deref().map_or(0, |t| blocks(&project.waiting, t)),
        "state": row.state,
        "changed": answer.as_ref().is_some_and(|a| a.change),
        "answer": answer,
        "asked_at": row.asked_at,
        "default_at": row.default_at.as_ref().filter(|_| project.wait_minutes > 0),
        "remind_at": row.remind_at,
        "answered_at": row.answered_at,
        "answered_by": row.answered_by.as_deref().map(super::person),
        "undo_until": undo_until(row).map(iso),
        "undo_left_ms": undo_left_ms(row),
        "waits_for_other": waits.other,
        "waits_for_check": waits.check,
        "asker_gone": answer_of(row).is_some_and(|a| a.gone),
        "ticket_deleted": ticket_deleted,
    })
}

/// Whether another question of the same run still stops it.
async fn waits_for_other(session: &Session, row: &ai_question::Model) -> Result<bool, DbErr> {
    let Some(run_id) = row.run_id.as_deref() else { return Ok(false) };
    Ok(ai_question::Entity::find()
        .filter(ai_question::Column::RunId.eq(run_id))
        .filter(ai_question::Column::Level.eq("stops"))
        .filter(ai_question::Column::State.is_in(["open", "answering"]))
        .filter(ai_question::Column::Id.ne(row.id.as_str()))
        .one(session)
        .await?
        .is_some())
}

/// Whether the answer is given and waits only for a check that works in the ticket's folder: the run does not start
/// again before it has ended.
async fn waits_for_check(session: &Session, row: &ai_question::Model) -> Result<bool, DbErr> {
    let given = matches!(row.state.as_str(), "answered" | "defaulted") && row.delivered_at.is_none();
    let (Some(run_id), Some(ticket_id)) = (row.run_id.as_deref(), row.ticket_id.as_deref()) else { return Ok(false) };
    if !given || row.level != "stops" {
        return Ok(false);
    }
    let run = ai_run::Entity::find_by_id(run_id).one(session).await?;
    Ok(run.is_some_and(|run| run.state == "needs_input")
        && kb_ai_work::checks::holds_folder(session, ticket_id).await?)
}

/// What an answer that was given still waits for.
struct Waits {
    other: bool,
    check: bool,
}

async fn waits_of(session: &Session, row: &ai_question::Model) -> Result<Waits, DbErr> {
    Ok(Waits { other: waits_for_other(session, row).await?, check: waits_for_check(session, row).await? })
}

/// One question as the API shows it.
pub async fn view_of(row: &ai_question::Model) -> Result<Value, DbErr> {
    let session = database::session();
    let project = project_of(&session, &row.project_id).await?;
    let waits = waits_of(&session, row).await?;
    Ok(json_of(row, &project, &waits))
}

/// The questions of a project (none: of every project), most blocking first, then oldest.
///
/// `state` is one state, or `None` for the open ones; with a `ticket` and no state, every state.
pub async fn list(project: Option<&str>, state: Option<&str>, ticket: Option<&str>) -> Result<Vec<Value>, DbErr> {
    let session = database::session();
    let mut query = ai_question::Entity::find().order_by_asc(ai_question::Column::AskedAt);
    if let Some(project) = project {
        query = query.filter(ai_question::Column::ProjectId.eq(project));
    }
    if let Some(ticket) = ticket {
        query = query.filter(ai_question::Column::TicketId.eq(ticket));
    }
    match state {
        Some(state) => query = query.filter(ai_question::Column::State.eq(state)),
        // one with no ticket can be read from nowhere else: it stays listed while it can still be taken back
        None if ticket.is_none() => {
            let taking_back = Condition::all()
                .add(ai_question::Column::State.eq("answering"))
                .add(ai_question::Column::TicketId.is_null())
                .add(ai_question::Column::RunId.is_null());
            query = query.filter(Condition::any().add(ai_question::Column::State.eq("open")).add(taking_back));
        }
        None => {}
    }
    let rows = query.all(&session).await?;
    let mut projects: HashMap<String, Project> = HashMap::new();
    let mut out: Vec<(u64, Value)> = Vec::new();
    for row in rows {
        if !projects.contains_key(&row.project_id) {
            let read = project_of(&session, &row.project_id).await?;
            projects.insert(row.project_id.clone(), read);
        }
        let waits = waits_of(&session, &row).await?;
        let view = json_of(&row, &projects[&row.project_id], &waits);
        out.push((view["blocks"].as_u64().unwrap_or(0), view));
    }
    // stable: equal ones stay oldest first
    out.sort_by_key(|(blocks, _)| std::cmp::Reverse(*blocks));
    Ok(out.into_iter().map(|(_, view)| view).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocked_tickets_are_counted_once_through_chains_and_circles() {
        let waiting: Waiting = [("A", vec!["B", "C"]), ("B", vec!["C", "D"]), ("D", vec!["A"])]
            .into_iter()
            .map(|(k, v)| (k.to_string(), v.into_iter().map(str::to_string).collect()))
            .collect();
        assert_eq!(blocks(&waiting, "A"), 3);
        assert_eq!(blocks(&waiting, "C"), 0);
    }
}
