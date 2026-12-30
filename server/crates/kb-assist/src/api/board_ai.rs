//! The routes of what Board AI changes and suggests (issue #536): the list, and Yes, No and Undo; and of the
//! check-ins with a team (issue #537): their list, "How it goes" on a ticket and "Ask the team". Only a person who may
//! change the project answers or asks; a run of an AI team never does.

use axum::Json;
use kb_ai::guard;
use kb_base::error::{Body, OptionalBody, Path, Query};
use kb_base::events;
use kb_base::{ApiError, Routes};
use kb_db::Session;
use kb_db::entities::{board_action, board_checkin, project, ticket};
use kb_db::sea_orm::EntityTrait;
use kb_doctext::docs_access;
use serde::Deserialize;
use serde_json::{Value, json};

use super::{Failure, Res, by};
use crate::assistant::checkin::{self, view as checkins};
use crate::assistant::desk;
use crate::assistant::errors::AssistError;
use crate::assistant::round::config;
use crate::assistant::tidy::{self, Failed, view};

/// What somebody who only reads, or an AI, is told.
const READ_ONLY: &str = "You can read this project, not change it. A member who can change it answers here.";
/// What a run of an AI team is told.
const A_PERSON: &str = "Only a person can answer Board AI.";
/// What a run of an AI team is told when it tries to ask a team.
const PERSON_ASKS: &str = "Only a person can ask a team.";

/// The routes of the list and the answers.
pub fn routes() -> Routes {
    Routes::new()
        .get("/projects/{project_id}/board-ai", get_desk)
        .post("/projects/{project_id}/board-ai/visit", post_visit)
        .post("/projects/{project_id}/board-ai/choose", post_choose)
        .get("/projects/{project_id}/board-ai/actions", get_actions)
        .post("/board-ai/actions/{action_id}/yes", post_yes)
        .post("/board-ai/actions/{action_id}/no", post_no)
        .post("/board-ai/actions/{action_id}/undo", post_undo)
        .get("/projects/{project_id}/board-ai/checkins", get_checkins)
        .get("/projects/{project_id}/board-ai/checkins/{checkin_id}", get_checkin)
        .get("/tickets/{ticket_id}/ask-team", get_line)
        .post("/tickets/{ticket_id}/ask-team", post_ask_team)
}

/// Whether the person asking may change what is in the project.
///
/// # Errors
///
/// When the database fails.
pub(crate) async fn may_change(session: &Session, project_id: &str) -> Res<bool> {
    if guard::current().is_some() {
        return Ok(false);
    }
    let actor = by();
    let members = docs_access::members_of(session, project_id).await?;
    let viewer = docs_access::has_access(&members, &actor) && docs_access::role_in(&members, &actor) == "viewer";
    Ok(!viewer)
}

/// 403 unless [`may_change`].
///
/// # Errors
///
/// 403 with the sentence for the person or the AI that asked.
pub(crate) async fn refuse_unless_may_change(session: &Session, project_id: &str) -> Res<()> {
    if may_change(session, project_id).await? {
        return Ok(());
    }
    let why = if guard::current().is_some() { A_PERSON } else { READ_ONLY };
    Err(Failure::Api(ApiError::forbidden(why)))
}

#[derive(Debug, Deserialize)]
struct DeskQuery {
    since: Option<String>,
}

/// Fails with 404 when there is no such project.
async fn project_there(session: &Session, project_id: &str) -> Res<()> {
    if project::Entity::find_by_id(project_id).one(session).await?.is_none() {
        return Err(no_project());
    }
    Ok(())
}

/// All that the desk of Board AI shows, without AI.
async fn get_desk(Path(project_id): Path<String>, Query(query): Query<DeskQuery>) -> Res<Json<Value>> {
    let session = kb_db::session();
    project_there(&session, &project_id).await?;
    let can_change = may_change(&session, &project_id).await?;
    let shown = desk::view(&session, &project_id, &by(), query.since.as_deref(), can_change).await?;
    Ok(Json(shown))
}

/// A person looks at the desk: where "Done for you" starts for them. A run of a team is no visit.
async fn post_visit(Path(project_id): Path<String>) -> Res<Json<Value>> {
    let session = kb_db::session();
    project_there(&session, &project_id).await?;
    if guard::current().is_some() {
        return Ok(Json(json!({"since": null})));
    }
    let since = desk::visit(&session, &project_id, &by()).await?;
    Ok(Json(json!({"since": since})))
}

#[derive(Debug, Deserialize)]
struct ChooseBody {
    mode: config::Mode,
    /// The first look: a choice somebody else made meanwhile stands.
    #[serde(default)]
    first: bool,
}

/// One of the three choices: what Board AI does in this project.
async fn post_choose(Path(project_id): Path<String>, Body(body): Body<ChooseBody>) -> Res<Json<Value>> {
    let session = kb_db::session();
    project_there(&session, &project_id).await?;
    refuse_unless_may_change(&session, &project_id).await?;
    if !config::choose(&session, &project_id, body.mode, body.first, &by()).await? {
        let stored = config::stored(&session, &project_id).await?;
        let taken = json!({
            "mode": stored.get("mode"), "chosen": stored.get("chosen"), "chosen_by": stored.get("chosen_by"),
        });
        return Err(Failure::Api(ApiError::code(409, taken)));
    }
    desk::note::skip_today(&project_id).await?;
    events::publish(events::INVALIDATE, &[]).await;
    Ok(Json(json!({"ok": true})))
}

#[derive(Debug, Deserialize)]
struct ListQuery {
    state: Option<String>,
}

/// What Board AI changed and suggests in a project.
async fn get_actions(Path(project_id): Path<String>, Query(query): Query<ListQuery>) -> Res<Json<Value>> {
    let session = kb_db::session();
    if project::Entity::find_by_id(project_id.as_str()).one(&session).await?.is_none() {
        return Err(super::assist_error(&AssistError::new("not_found", "Project not found.")));
    }
    let wanted = query.state.as_deref().filter(|s| !s.is_empty());
    let (total, items) = view::list(&session, &project_id, wanted).await?;
    let can_change = may_change(&session, &project_id).await?;
    Ok(Json(json!({"total": total, "items": items, "can_change": can_change})))
}

fn failed(err: Failed) -> Failure {
    match err {
        Failed::Taken(body) => Failure::Api(ApiError::code(409, body)),
        Failed::Api(err) => Failure::Api(err),
    }
}

/// The row, when the one who asks may answer for its project.
async fn answering(action_id: &str) -> Res<board_action::Model> {
    let row = tidy::row(action_id).await?;
    refuse_unless_may_change(&kb_db::session(), &row.project_id).await?;
    Ok(row)
}

/// What a Yes that would start a team answers after "Not here".
const OFF_NO_TEAM: &str = "Board AI is off on this board. Turn it on again before a team starts.";
/// What a Yes that starts a team answers when the person was not asked once more.
const CONFIRM_START: &str = "A team starts only after you were asked once more. Send \"confirmed\".";
/// What an Undo that stops a team at work answers when the person was not asked once more.
const CONFIRM_STOP: &str = "A team is at work. It stops only after you were asked once more. Send \"confirmed\".";

#[derive(Debug, Default, Deserialize)]
struct YesBody {
    /// "Always do this": then set the kind to "Does it".
    #[serde(default)]
    always: bool,
    /// The person was asked once more: a team may start.
    #[serde(default)]
    confirmed: bool,
}

#[derive(Debug, Default, Deserialize)]
struct UndoBody {
    /// The person was asked once more: a team at work may be stopped.
    #[serde(default)]
    confirmed: bool,
}

/// Yes: makes the change as the person who clicked.
async fn post_yes(Path(action_id): Path<String>, OptionalBody(body): OptionalBody<YesBody>) -> Res<Json<Value>> {
    let row = answering(&action_id).await?;
    let body = body.unwrap_or_default();
    let starts = tidy::would_start_a_team(&row).await?;
    if starts && !config::load(&kb_db::session(), &row.project_id).await?.on {
        return Err(Failure::Api(ApiError::conflict(OFF_NO_TEAM)));
    }
    if !body.confirmed && starts {
        return Err(Failure::Api(ApiError::conflict(CONFIRM_START)));
    }
    if !body.confirmed && tidy::would_stop_a_team(&row).await? {
        return Err(Failure::Api(ApiError::conflict(CONFIRM_STOP)));
    }
    let row = tidy::yes(&action_id, &by(), body.always).await.map_err(failed)?;
    Ok(Json(view::one(&kb_db::session(), &row).await?))
}

/// No: the ticket stays as it is.
async fn post_no(Path(action_id): Path<String>) -> Res<Json<Value>> {
    answering(&action_id).await?;
    let row = tidy::no(&action_id, &by()).await.map_err(failed)?;
    Ok(Json(view::one(&kb_db::session(), &row).await?))
}

/// Undo: takes a change back. `learned` names the kind that went back to "Asks me" by this.
async fn post_undo(Path(action_id): Path<String>, OptionalBody(body): OptionalBody<UndoBody>) -> Res<Json<Value>> {
    let row = answering(&action_id).await?;
    if !body.unwrap_or_default().confirmed && tidy::would_stop_a_team(&row).await? {
        return Err(Failure::Api(ApiError::conflict(CONFIRM_STOP)));
    }
    let (row, learned) = tidy::undo(&action_id, &by()).await.map_err(failed)?;
    let action = view::one(&kb_db::session(), &row).await?;
    Ok(Json(json!({"action": action, "learned": learned.map(|kind| kind.word())})))
}

fn no_project() -> Failure {
    super::assist_error(&AssistError::new("not_found", "Project not found."))
}

#[derive(Debug, Deserialize)]
struct CheckinQuery {
    ticket: Option<String>,
    since: Option<String>,
}

/// The check-ins of a project, the oldest first.
async fn get_checkins(Path(project_id): Path<String>, Query(query): Query<CheckinQuery>) -> Res<Json<Value>> {
    let session = kb_db::session();
    if project::Entity::find_by_id(project_id.as_str()).one(&session).await?.is_none() {
        return Err(no_project());
    }
    let ticket = query.ticket.as_deref().filter(|t| !t.is_empty());
    let since = query.since.as_deref().filter(|s| !s.is_empty());
    Ok(Json(Value::Array(checkins::list(&session, &project_id, ticket, since).await?)))
}

/// One check-in of a project.
async fn get_checkin(Path((project_id, checkin_id)): Path<(String, String)>) -> Res<Json<Value>> {
    let session = kb_db::session();
    let found = board_checkin::Entity::find_by_id(checkin_id).one(&session).await?;
    let Some(found) = found.filter(|row| row.project_id == project_id) else {
        return Err(Failure::Api(ApiError::not_found("Board AI has no such check-in.")));
    };
    Ok(Json(checkins::row(&found)))
}

/// "How it goes" on a ticket, with whether the person may press "Ask the team".
async fn get_line(Path(ticket_id): Path<String>) -> Res<Json<Value>> {
    let session = kb_db::session();
    let Some(mut line) = checkins::line(&session, &ticket_id).await? else {
        return Err(Failure::Api(ApiError::not_found("Ticket not found.")));
    };
    let project_id = line.get("project_id").and_then(Value::as_str).unwrap_or_default().to_string();
    if !may_change(&session, &project_id).await? {
        line["off"] = json!("no_right");
    }
    Ok(Json(line))
}

/// "Ask the team": looks and asks at once; the check-in, also when nobody had to be asked.
async fn post_ask_team(Path(ticket_id): Path<String>) -> Res<Json<Value>> {
    if guard::current().is_some() {
        return Err(Failure::Api(ApiError::forbidden(PERSON_ASKS)));
    }
    let session = kb_db::session();
    let Some(ticket) = ticket::Entity::find_by_id(ticket_id.as_str()).one(&session).await? else {
        return Err(Failure::Api(ApiError::not_found("Ticket not found.")));
    };
    refuse_unless_may_change(&session, &ticket.project_id).await?;
    drop(session);
    match checkin::ask_team(&ticket_id, &by()).await {
        Ok(found) => Ok(Json(checkins::row(&found))),
        Err(checkin::Error::Refused(why)) => Err(Failure::Api(ApiError::conflict(why))),
        Err(checkin::Error::Db(err)) => Err(Failure::Api(err.into())),
    }
}
