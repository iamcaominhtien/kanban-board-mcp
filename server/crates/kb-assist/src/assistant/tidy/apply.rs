//! Making one change, and taking it back. A change goes through the same services as a change by hand, so whatever
//! is refused there is refused here with the same words. Whoever calls has set the actor of the Activity.

use kb_ai_run::runs::{self, RunError};
use kb_base::{ApiError, pyjson};
use kb_board::hooks::{self, NewAssignee};
use kb_board::tickets::{self as svc_tickets, TicketUpdate, comments, criteria, links};
use kb_db::database;
use kb_db::entities::{ai_run, ticket};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter};
use serde_json::{Value, json};

use super::board;
use super::may::Kind;
use crate::assistant::receipt;
use crate::assistant::round::rules::BOARD_AI;

/// Why an Undo is not made.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Kept {
    /// Somebody changed the same field since.
    Changed(Option<String>),
    /// Somebody answered the comment.
    Answered(Option<String>),
    /// It is taken back already.
    Already(Option<String>),
    /// Somebody ticked one of the criteria.
    Ticked(Option<String>),
}

impl Kept {
    /// `{reason, by}` of the 409.
    pub fn body(&self) -> Value {
        let (reason, by) = match self {
            Self::Changed(by) => ("changed", by),
            Self::Answered(by) => ("answered", by),
            Self::Already(by) => ("already", by),
            Self::Ticked(by) => ("ticked", by),
        };
        json!({"reason": reason, "by": by})
    }
}

/// The answer a route gives for a ticket change that was refused, as `PATCH /tickets/{id}` does.
fn refused(err: svc_tickets::Error) -> ApiError {
    use svc_tickets::Error;
    match err {
        Error::Value(message) => ApiError::bad_request(message),
        Error::Conflict(message) => ApiError::conflict(message),
        Error::Forbidden(message) => ApiError::forbidden(message),
        Error::Db(err) => err.into(),
        Error::NoResult(message) | Error::Other(message) => ApiError::internal(message),
    }
}

fn run_refused(err: RunError) -> ApiError {
    match err {
        RunError::Db(err) => err.into(),
        err if err.is_run_error() => ApiError::conflict(err.to_string()),
        err => ApiError::internal(err.to_string()),
    }
}

fn no_ticket() -> ApiError {
    ApiError::not_found("Ticket not found.")
}

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value.get(key).and_then(Value::as_str).unwrap_or_default()
}

fn person() -> String {
    let actor = kb_base::activity::current_actor();
    if actor.is_empty() { "user".to_string() } else { actor }
}

async fn read(ticket_id: &str) -> Result<ticket::Model, ApiError> {
    let session = database::session();
    ticket::Entity::find_by_id(ticket_id).one(&session).await?.ok_or_else(no_ticket)
}

/// Writes one field the way `PATCH /tickets/{id}` does, with what that route tells the AI runs.
async fn write(ticket_id: &str, data: TicketUpdate) -> Result<ticket::Model, ApiError> {
    let by = person();
    let field = |key: &str| data.fields.get(key);
    if let Some(ai_runs) = hooks::ai_runs() {
        let assignee = field("assignee").map_or(NewAssignee::Unset, |a| NewAssignee::To(a.as_str()));
        let status = field("status").and_then(Value::as_str);
        ai_runs.before_ticket_change(ticket_id, status, assignee, false, &by).await?;
    }
    let session = database::session();
    let ticket = svc_tickets::update_ticket(&session, ticket_id, &data).await.map_err(refused)?;
    let ticket = ticket.ok_or_else(no_ticket)?;
    if let Some(ai_runs) = hooks::ai_runs() {
        let told = ["priority", "due_date", "status", "assignee", "tags"];
        let changed: Vec<String> =
            told.iter().filter(|k| data.fields.contains_key(**k)).map(|k| k.replace('_', " ")).collect();
        if !changed.is_empty() {
            let what = format!("the {}", changed.join(" and the "));
            ai_runs.note_person_edit(ticket_id, &by, &what, false).await?;
        }
    }
    Ok(ticket)
}

/// Makes the change and returns it with what Undo needs added (ids of what was written, the run that started).
///
/// # Errors
///
/// What the same change by hand would answer.
pub async fn apply(kind: Kind, ticket_id: &str, change: &Value) -> Result<Value, ApiError> {
    // on the heap: what a change goes through is large, and a worker thread's stack is not
    Box::pin(make(kind, ticket_id, change)).await
}

async fn make(kind: Kind, ticket_id: &str, change: &Value) -> Result<Value, ApiError> {
    let mut done = change.as_object().cloned().unwrap_or_default();
    let new = change.get("new").cloned().unwrap_or(Value::Null);
    match kind {
        Kind::Tag => {
            let mut tags = board::tags_of(&read(ticket_id).await?);
            tags.push(text(change, "tag").to_string());
            write(ticket_id, TicketUpdate::of("tags", json!(tags))).await?;
        }
        Kind::Link => {
            let link = change.get("link").cloned().unwrap_or_default();
            let made = link_new(ticket_id, text(&link, "ticket_id"), text(&link, "type")).await?;
            done.extend(made.map(|id| ("link_id".to_string(), id)));
        }
        Kind::Comment => {
            let id = comment(ticket_id, text(change, "comment")).await?;
            done.insert("comment_id".into(), json!(id));
        }
        Kind::Priority => {
            write(ticket_id, TicketUpdate::of("priority", new)).await?;
        }
        Kind::DueDate => {
            write(ticket_id, TicketUpdate::of("due_date", new)).await?;
        }
        Kind::Status => {
            write(ticket_id, TicketUpdate::of("status", new)).await?;
        }
        Kind::Assign => {
            write(ticket_id, TicketUpdate::of("assignee", new.clone())).await?;
            // given to a team: its lead starts, as after a change by hand
            let run = runs::wake_new_assignee(ticket_id, new.as_str(), Some(&person()), "").await;
            if let Some(run) = run.map_err(run_refused)? {
                done.insert("run_id".into(), json!(run.id));
                done.insert("old_status".into(), json!(read(ticket_id).await?.status));
            }
        }
        Kind::Start => {
            let before = read(ticket_id).await?;
            let session = database::session();
            let run = runs::start_on_ticket(&session, ticket_id, new.as_str(), &person(), "", "work")
                .await
                .map_err(run_refused)?;
            session.commit().await?;
            done.insert("run_id".into(), json!(run.id));
            done.insert("old_status".into(), json!(before.status));
        }
        Kind::Duplicate => {
            let keeps = text(change, "duplicate_of");
            let mut data = TicketUpdate::status("wont_do");
            data.fields.insert("wont_do_reason".into(), json!(duplicate_reason(keeps)));
            write(ticket_id, data).await?;
            let made = link_new(ticket_id, keeps, "duplicates").await?;
            done.extend(made.map(|id| ("link_id".to_string(), id)));
        }
        Kind::Criteria => {
            let lines = change.get("criteria").and_then(Value::as_array).cloned().unwrap_or_default();
            let session = database::session();
            let mut ids = Vec::new();
            for line in lines.iter().filter_map(Value::as_str) {
                let ticket = criteria::add_acceptance_criterion(&session, ticket_id, line, None)
                    .await
                    .map_err(refused)?
                    .ok_or_else(no_ticket)?;
                let added = board::list(&ticket.acceptance_criteria);
                ids.extend(added.last().and_then(|c| c.get("id")).cloned());
            }
            done.insert("criterion_ids".into(), Value::Array(ids));
        }
        Kind::Restart => {
            runs::restart_run(text(change, "run_id"), &person()).await.map_err(run_refused)?;
        }
        Kind::Answer => return Err(ApiError::conflict("The team waits for words: answer it on the ticket.")),
    }
    // how far the Activity of the field had got: Undo keeps what somebody wrote there after this
    if let Some(field) = field_of(kind) {
        let t = read(ticket_id).await?;
        done.insert(SEEN.into(), json!(entries(&t, field).len()));
        if done.contains_key("run_id") {
            done.insert(SEEN_STATUS.into(), json!(entries(&t, "status").len()));
        }
    }
    Ok(Value::Object(done))
}

const SEEN: &str = "seen";
const SEEN_STATUS: &str = "seen_status";

/// The field of the ticket a change of this kind writes, for the kinds that write one.
fn field_of(kind: Kind) -> Option<&'static str> {
    match kind {
        Kind::Tag => Some("tags"),
        Kind::Priority => Some("priority"),
        Kind::DueDate => Some("due_date"),
        Kind::Status | Kind::Duplicate => Some("status"),
        Kind::Assign | Kind::Start => Some("assignee"),
        Kind::Link | Kind::Comment | Kind::Criteria | Kind::Answer | Kind::Restart => None,
    }
}

/// The Activity entries of one field, the oldest first.
fn entries(t: &ticket::Model, field: &str) -> Vec<Value> {
    board::list(&t.activity_log).into_iter().filter(|e| text(e, "field") == field).collect()
}

/// The entries of `field` written after the change was made. A change that kept no mark has none.
fn later(t: &ticket::Model, field: &str, change: &Value, mark: &str) -> Vec<Value> {
    let Some(seen) = change.get(mark).and_then(Value::as_u64) else { return Vec::new() };
    entries(t, field).into_iter().skip(usize::try_from(seen).unwrap_or(usize::MAX)).collect()
}

/// Links the two tickets and returns the id of the link this call made; `None` when they had it already, so that
/// Undo leaves a link somebody made.
async fn link_new(ticket_id: &str, target: &str, relation: &str) -> Result<Option<Value>, ApiError> {
    let had = board::list(&read(ticket_id).await?.links)
        .iter()
        .any(|l| text(l, "target_id") == target && text(l, "relation_type") == relation);
    let session = database::session();
    let made = links::link_tickets(&session, ticket_id, target, relation).await.map_err(refused)?;
    session.commit().await?;
    Ok(made.get("id").filter(|_| !had).cloned())
}

fn duplicate_reason(keeps: &str) -> String {
    format!("Duplicate of {keeps}")
}

/// Writes a comment as the current actor and returns its id.
async fn comment(ticket_id: &str, words: &str) -> Result<String, ApiError> {
    let session = database::session();
    let ticket = comments::add_comment(&session, ticket_id, words, &person(), None)
        .await
        .map_err(refused)?
        .ok_or_else(no_ticket)?;
    let written = board::list(&ticket.comments);
    let id = written.last().map(|c| text(c, "id").to_string()).unwrap_or_default();
    session.commit().await?;
    Ok(id)
}

/// Who changed `field` of the ticket last, as its Activity says.
fn last_by(t: &ticket::Model, field: &str) -> Option<String> {
    let log = board::list(&t.activity_log);
    let entry = log.iter().rev().find(|e| text(e, "field") == field)?;
    Some(text(entry, "actor").to_string()).filter(|a| !a.is_empty())
}

/// The value of the field as the change keeps it.
fn now_of(t: &ticket::Model, field: &str) -> Value {
    match field {
        "priority" => json!(t.priority),
        "due_date" => json!(t.due_date),
        "status" => json!(t.status),
        "assignee" => json!(t.assignee),
        _ => Value::Null,
    }
}

/// Puts one field back, unless it is not what the change left there.
async fn put_back(ticket_id: &str, field: &str, change: &Value) -> Result<Option<Kept>, ApiError> {
    let t = read(ticket_id).await?;
    let now = now_of(&t, field);
    let (old, new) = (change.get("old").unwrap_or(&Value::Null), change.get("new").unwrap_or(&Value::Null));
    if receipt::same(&now, old) {
        return Ok(Some(Kept::Already(last_by(&t, field))));
    }
    // the value may be there again after somebody changed it and changed it back
    if !receipt::same(&now, new) || !later(&t, field, change, SEEN).is_empty() {
        return Ok(Some(Kept::Changed(last_by(&t, field))));
    }
    write(ticket_id, TicketUpdate::of(field, old.clone())).await?;
    Ok(None)
}

/// The runs that go on for the ticket, the assistants apart.
async fn active_runs(ticket_id: &str) -> Result<Vec<String>, ApiError> {
    let session = database::session();
    let active = ai_run::Entity::find()
        .filter(ai_run::Column::TicketId.eq(ticket_id))
        .filter(ai_run::Column::Kind.ne("assistant"))
        .filter(ai_run::Column::State.is_in(["queued", "starting", "running", "needs_input"]))
        .all(&session)
        .await?;
    Ok(active.into_iter().map(|run| run.id).collect())
}

/// Whether the run the change started still goes on, so that an Undo has a team to stop.
pub(super) async fn stops_a_run(ticket_id: &str, change: &Value) -> Result<bool, ApiError> {
    let ours = text(change, "run_id");
    Ok(!ours.is_empty() && active_runs(ticket_id).await?.iter().any(|run| run == ours))
}

/// Cancels a run, keeping its work.
async fn stop_run(run_id: &str) -> Result<(), ApiError> {
    match runs::cancel(run_id, &person(), Some("Taken back from Board AI"), None, false).await {
        Ok(_) => Ok(()),
        // it ended meanwhile
        Err(err) if err.is_run_error() => Ok(()),
        Err(err) => Err(run_refused(err)),
    }
}

/// Takes back an assignment that started no run. A new assignee stops the runs of others, and one that goes on now was
/// started since: it is theirs, so nothing changes.
async fn take_back_assignment(ticket_id: &str, change: &Value) -> Result<Option<Kept>, ApiError> {
    if !active_runs(ticket_id).await?.is_empty() {
        let t = read(ticket_id).await?;
        return Ok(Some(Kept::Changed(last_by(&t, "assignee"))));
    }
    put_back(ticket_id, "assignee", change).await
}

/// Whether a person set the status after the change: an entry that neither a run nor Board AI wrote.
fn moved_by_hand(t: &ticket::Model, change: &Value) -> bool {
    let by_person = |e: &Value| !e.get("ai").is_some_and(pyjson::truthy) && text(e, "actor") != BOARD_AI;
    later(t, "status", change, SEEN_STATUS).iter().any(by_person)
}

/// Takes back a start, or an assignment that started a team: its run stops, the ticket has whom it had.
async fn give_back(ticket_id: &str, change: &Value) -> Result<Option<Kept>, ApiError> {
    let t = read(ticket_id).await?;
    let (old, new) = (change.get("old").unwrap_or(&Value::Null), change.get("new").unwrap_or(&Value::Null));
    let now = json!(t.assignee);
    if !receipt::same(&now, new) {
        let kept = if receipt::same(&now, old) { Kept::Already } else { Kept::Changed };
        return Ok(Some(kept(last_by(&t, "assignee"))));
    }
    let ours = text(change, "run_id");
    let active = active_runs(ticket_id).await?;
    // somebody gave it away and back, or started another run: that is theirs
    if !later(&t, "assignee", change, SEEN).is_empty() || active.iter().any(|run| run != ours) {
        return Ok(Some(Kept::Changed(last_by(&t, "assignee"))));
    }
    // the team moved it on to the people: that is not taken back
    if matches!(t.status.as_str(), "review" | "testing" | "done" | "wont_do") {
        return Ok(Some(Kept::Changed(last_by(&t, "status"))));
    }
    if !active.is_empty() {
        stop_run(ours).await?;
    }
    let t = read(ticket_id).await?;
    let mut data = TicketUpdate::of("assignee", old.clone());
    let was = text(change, "old_status");
    if !was.is_empty() && t.status != was && !moved_by_hand(&t, change) {
        data.fields.insert("status".into(), json!(was));
    }
    write(ticket_id, data).await?;
    Ok(None)
}

async fn undo_comment(ticket_id: &str, change: &Value) -> Result<Option<Kept>, ApiError> {
    let t = read(ticket_id).await?;
    let written = board::list(&t.comments);
    let id = text(change, "comment_id");
    let Some(at) = written.iter().position(|c| text(c, "id") == id) else { return Ok(Some(Kept::Already(None))) };
    let live = |c: &Value| !c.get("deleted_at").is_some_and(pyjson::truthy);
    if !live(&written[at]) {
        return Ok(Some(Kept::Already(None)));
    }
    // whoever wrote under it, Board AI's own next comment too: taking it away would leave that hanging
    let answer = written[at + 1..].iter().find(|c| live(c));
    if let Some(answer) = answer {
        return Ok(Some(Kept::Answered(Some(text(answer, "author").to_string()))));
    }
    let session = database::session();
    comments::delete_comment(&session, ticket_id, id).await.map_err(refused)?;
    session.commit().await?;
    Ok(None)
}

async fn undo_criteria(ticket_id: &str, change: &Value) -> Result<Option<Kept>, ApiError> {
    let t = read(ticket_id).await?;
    let now = board::list(&t.acceptance_criteria);
    let ids: Vec<&str> =
        change.get("criterion_ids").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str).collect();
    let lines: Vec<&str> =
        change.get("criteria").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str).collect();
    let mut there = Vec::new();
    for (id, line) in ids.iter().zip(&lines) {
        let Some(found) = now.iter().find(|c| text(c, "id") == *id) else { continue };
        if found.get("done").is_some_and(pyjson::truthy) {
            return Ok(Some(Kept::Ticked(last_by(&t, "acceptance_criterion"))));
        }
        if text(found, "text") != line.trim() {
            return Ok(Some(Kept::Changed(last_by(&t, "acceptance_criterion"))));
        }
        there.push(*id);
    }
    if there.is_empty() {
        return Ok(Some(Kept::Already(last_by(&t, "acceptance_criterion"))));
    }
    let session = database::session();
    for id in there {
        criteria::delete_acceptance_criterion(&session, ticket_id, id).await.map_err(refused)?;
    }
    Ok(None)
}

async fn remove_link(ticket_id: &str, change: &Value) -> Result<bool, ApiError> {
    let session = database::session();
    let removed = links::remove_ticket_link(&session, ticket_id, text(change, "link_id")).await.map_err(refused)?;
    session.commit().await?;
    Ok(removed)
}

/// Takes back a change [`apply`] made. `Ok(Some)` says why nothing was changed.
///
/// # Errors
///
/// What the same change by hand would answer.
pub async fn undo(kind: Kind, ticket_id: &str, change: &Value) -> Result<Option<Kept>, ApiError> {
    Box::pin(take_back(kind, ticket_id, change)).await
}

async fn take_back(kind: Kind, ticket_id: &str, change: &Value) -> Result<Option<Kept>, ApiError> {
    match kind {
        Kind::Tag => {
            let t = read(ticket_id).await?;
            let mut tags = board::tags_of(&t);
            let tag = text(change, "tag");
            if !tags.iter().any(|have| have == tag) {
                return Ok(Some(Kept::Already(last_by(&t, "tags"))));
            }
            // taken off and put back since: it is the person's tag now
            let has = |v: Option<&Value>| v.and_then(Value::as_array).is_some_and(|l| l.contains(&json!(tag)));
            if later(&t, "tags", change, SEEN).iter().any(|e| has(e.get("from")) != has(e.get("to"))) {
                return Ok(Some(Kept::Changed(last_by(&t, "tags"))));
            }
            tags.retain(|have| have != tag);
            write(ticket_id, TicketUpdate::of("tags", json!(tags))).await?;
            Ok(None)
        }
        Kind::Link => {
            let removed = remove_link(ticket_id, change).await?;
            Ok((!removed).then_some(Kept::Already(None)))
        }
        Kind::Comment => undo_comment(ticket_id, change).await,
        Kind::Priority => put_back(ticket_id, "priority", change).await,
        Kind::DueDate => put_back(ticket_id, "due_date", change).await,
        Kind::Status => put_back(ticket_id, "status", change).await,
        Kind::Assign if change.get("run_id").is_some() => give_back(ticket_id, change).await,
        Kind::Assign => take_back_assignment(ticket_id, change).await,
        Kind::Start => give_back(ticket_id, change).await,
        Kind::Duplicate => {
            let t = read(ticket_id).await?;
            let ours = duplicate_reason(text(change, "duplicate_of"));
            let theirs = !later(&t, "status", change, SEEN).is_empty();
            if t.status != "wont_do" || t.wont_do_reason.as_deref() != Some(ours.as_str()) || theirs {
                let kept = if t.status == text(change, "old_status") { Kept::Already } else { Kept::Changed };
                return Ok(Some(kept(last_by(&t, "status"))));
            }
            write(ticket_id, TicketUpdate::status(text(change, "old_status"))).await?;
            if change.get("link_id").is_some() {
                remove_link(ticket_id, change).await?;
            }
            Ok(None)
        }
        Kind::Criteria => undo_criteria(ticket_id, change).await,
        Kind::Answer | Kind::Restart => Err(ApiError::conflict("There is nothing to take back.")),
    }
}
