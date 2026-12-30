//! The questions the AI (and the board) asks a person: the lists, an answer with ten seconds to take it back, and
//! "later". The rules are in `kb_ai_run::questions`. Also the list of the AIs from outside that may ask.

use axum::Json;
use kb_ai_run::driver;
use kb_ai_run::questions::{self, Error};
use kb_ai_run::schedules::role_of;
use kb_base::error::{Body, Path, Query};
use kb_base::{ApiError, ApiResult, Routes, activity, pyjson};
use kb_db::entities::{ai_question, project};
use kb_db::sea_orm::EntityTrait;
use serde::Deserialize;
use serde_json::{Value, json};

/// The routes of this file.
pub fn routes() -> Routes {
    Routes::new()
        .get("/projects/{project_id}/questions", get_project_questions)
        .get("/questions", get_questions)
        .get("/projects/{project_id}/outside-ais", get_outside_ais)
        .post("/questions/{question_id}/answer", post_answer)
        .post("/questions/{question_id}/undo", post_undo)
        .post("/questions/{question_id}/later", post_later)
        .post("/questions/{question_id}/change-joined", post_change_joined)
        .get("/tickets/{ticket_id}/chosen", get_chosen)
}

/// `state` is one state (default: the open ones); `ticket` narrows to one ticket, then in every state unless `state`
/// is given.
#[derive(Debug, Deserialize)]
struct ListQuery {
    state: Option<String>,
    ticket: Option<String>,
}

/// An option's `key`, own words as `text`, or both when the option needs a reason.
#[derive(Debug, Deserialize)]
struct AnswerBody {
    key: Option<String>,
    text: Option<String>,
    /// for "Accept anyway" on a ticket that holds files: the mark of the list the person saw
    held_mark: Option<String>,
}

fn by() -> String {
    let actor = activity::current_actor();
    if actor.is_empty() { "user".to_string() } else { actor }
}

fn failure(err: Error) -> ApiError {
    match err {
        Error::NotFound => ApiError::not_found("Question not found"),
        Error::Conflict(detail) => ApiError::conflict(detail),
        Error::Invalid(detail) => ApiError::unprocessable(detail),
        Error::Db(err) => err.into(),
    }
}

async fn view(row: ai_question::Model) -> ApiResult<Json<Value>> {
    Ok(Json(questions::view_of(&row).await?))
}

async fn listed(project: Option<&str>, query: ListQuery) -> ApiResult<Json<Value>> {
    let list = questions::list(project, query.state.as_deref(), query.ticket.as_deref()).await?;
    Ok(Json(json!(list)))
}

async fn get_project_questions(
    Path(project_id): Path<String>,
    Query(query): Query<ListQuery>,
) -> ApiResult<Json<Value>> {
    known_project(&project_id).await?;
    listed(Some(&project_id), query).await
}

async fn known_project(project_id: &str) -> Result<(), ApiError> {
    let session = kb_db::session();
    match project::Entity::find_by_id(project_id).one(&session).await? {
        Some(_) => Ok(()),
        None => Err(ApiError::not_found("Project not found")),
    }
}

/// The AIs from outside the board's teams that have called it, newest call first. The page shows those of the
/// last 24 hours.
async fn get_outside_ais(Path(project_id): Path<String>) -> ApiResult<Json<Value>> {
    known_project(&project_id).await?;
    Ok(Json(json!(kb_ai_run::outside::list(&project_id).await?)))
}

/// The questions of every project.
async fn get_questions(Query(query): Query<ListQuery>) -> ApiResult<Json<Value>> {
    listed(None, query).await
}

/// Refuses a person who may only read the question's project (`403`).
async fn may_answer(question_id: &str) -> Result<(), ApiError> {
    if activity::current_ai().as_ref().is_some_and(pyjson::truthy) {
        return Err(ApiError::forbidden("Only a person can answer a question."));
    }
    let session = kb_db::session();
    let Some(row) = ai_question::Entity::find_by_id(question_id).one(&session).await? else {
        return Err(ApiError::not_found("Question not found"));
    };
    may_answer_in(&session, &row.project_id).await
}

/// 403 for a viewer of the project: they read it, they do not answer for it.
pub(super) async fn may_answer_in(session: &kb_db::Session, project_id: &str) -> Result<(), ApiError> {
    if role_of(session, project_id, &by()).await? == "viewer" {
        return Err(ApiError::forbidden("You can read this project, not answer for it."));
    }
    Ok(())
}

async fn post_answer(Path(question_id): Path<String>, Body(body): Body<AnswerBody>) -> ApiResult<Json<Value>> {
    may_answer(&question_id).await?;
    driver::seen_at_click(&question_id, body.key.as_deref(), body.held_mark.as_deref())
        .await
        .map_err(super::ai_releases::refused)?;
    let (key, text, seen) = (body.key.as_deref(), body.text.as_deref(), body.held_mark.as_deref());
    let row = questions::answer_seeing(&question_id, &by(), key, text, seen).await;
    view(row.map_err(failure)?).await
}

/// The choices a ticket is built on that the board took by default.
async fn get_chosen(Path(ticket_id): Path<String>) -> ApiResult<Json<Value>> {
    let list = questions::chosen::of_ticket(&ticket_id).await.map_err(|err| match err {
        Error::NotFound => ApiError::not_found("Ticket not found"),
        other => failure(other),
    })?;
    Ok(Json(json!({"choices": list})))
}

#[derive(Debug, Deserialize)]
struct ChangeBody {
    key: String,
}

/// Changes a choice whose ticket has joined: a new ticket joins the release.
async fn post_change_joined(Path(question_id): Path<String>, Body(body): Body<ChangeBody>) -> ApiResult<Json<Value>> {
    may_answer(&question_id).await?;
    let made = questions::chosen::change_joined(&question_id, &by(), &body.key).await;
    Ok(Json(made.map_err(failure)?))
}

async fn post_undo(Path(question_id): Path<String>) -> ApiResult<Json<Value>> {
    may_answer(&question_id).await?;
    view(questions::undo(&question_id, &by()).await.map_err(failure)?).await
}

async fn post_later(Path(question_id): Path<String>) -> ApiResult<Json<Value>> {
    may_answer(&question_id).await?;
    view(questions::later(&question_id).await.map_err(failure)?).await
}
