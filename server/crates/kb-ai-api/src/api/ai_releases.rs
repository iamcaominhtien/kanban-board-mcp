//! The REST API of releases (issue #494): make one, read it, approve, pause, go on, close; add a ticket, join it, move
//! it out. The work is in [`kb_ai_work::releases`].
//!
//! A run may read a release, join a ticket that has all it needs and add a new one; everything else is a person's.

use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use kb_ai_work::releases::{self, Asker, Confirm, Error, Joined, NOT_FOR_A_RUN, Runs};
use kb_base::error::{Body, OptionalBody, Path, Query};
use kb_base::{ApiError, ApiResult, Routes, activity, events, pyjson};
use kb_board::tickets::schemas::{TicketPriority, TicketStatus, TicketType};
use kb_board::tickets::{self, CreatedOnce, NewTicket};
use serde::Deserialize;
use serde_json::{Value, json};

/// The routes of this file.
pub fn routes() -> Routes {
    Routes::new()
        .get("/releases", get_releases)
        .post("/releases", post_release)
        .get("/releases/{key}", get_release)
        .post("/releases/{key}/approve", post_approve)
        .post("/releases/{key}/pause", post_pause)
        .post("/releases/{key}/go-on", post_go_on)
        .post("/releases/{key}/close", post_close)
        .post("/releases/{key}/tickets", post_ticket)
        .post("/releases/{key}/tickets/{ticket_id}/join", post_join)
        .post("/releases/{key}/tickets/{ticket_id}/move-out", post_move_out)
        .get("/tickets/{ticket_id}/release", get_release_of_ticket)
}

fn by() -> String {
    let actor = activity::current_actor();
    if actor.is_empty() { activity::HUMAN_ACTOR.to_string() } else { actor }
}

fn asker() -> Asker {
    if activity::current_ai().as_ref().is_some_and(pyjson::truthy) { Asker::Run } else { Asker::Person }
}

fn only_a_person() -> ApiResult<()> {
    if asker() == Asker::Run { Err(ApiError::forbidden(NOT_FOR_A_RUN)) } else { Ok(()) }
}

fn refused(err: Error) -> ApiError {
    match err {
        Error::NotFound(text) => ApiError::not_found(text),
        Error::Forbidden(text) => ApiError::forbidden(text),
        Error::Refused(text) | Error::Missing { detail: text, .. } => ApiError::conflict(text),
        Error::Db(err) => err.into(),
        Error::Other(text) => ApiError::internal(text),
    }
}

/// A ticket that was not made: what was sent cannot be a release.
fn not_made(err: tickets::Error) -> ApiError {
    match err {
        tickets::Error::Value(text) => ApiError::bad_request(text),
        tickets::Error::Conflict(text) => ApiError::conflict(text),
        tickets::Error::Db(err) => err.into(),
        tickets::Error::NoResult(text) | tickets::Error::Other(text) => ApiError::internal(text),
    }
}

async fn read(key: &str) -> ApiResult<Json<Value>> {
    Ok(Json(releases::view(key).await.map_err(refused)?))
}

/// `?project_id=`
#[derive(Debug, Deserialize)]
struct OfProject {
    project_id: String,
}

/// The open releases of a project with the keys of their tickets.
async fn get_releases(Query(query): Query<OfProject>) -> ApiResult<Json<Value>> {
    Ok(Json(Value::Array(releases::open_ones(&query.project_id).await.map_err(refused)?)))
}

/// A new release: the fields of a new ticket, and its version.
#[derive(Debug, Deserialize)]
struct ReleaseBody {
    project_id: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    version: Option<String>,
    #[serde(default)]
    description: String,
    #[serde(default)]
    priority: Option<TicketPriority>,
    #[serde(default)]
    estimate: Option<f64>,
    #[serde(default)]
    due_date: Option<String>,
    #[serde(default)]
    start_date: Option<String>,
    #[serde(default)]
    tags: Vec<Value>,
    #[serde(default)]
    assignee: Option<String>,
    /// Names this create, as for a ticket.
    #[serde(default)]
    request_key: Option<String>,
}

/// Makes the ticket of a release: 201 with the release, a draft.
async fn post_release(Body(body): Body<ReleaseBody>) -> ApiResult<(StatusCode, Json<Value>)> {
    only_a_person()?;
    let session = kb_db::session();
    releases::may_change(&session, &body.project_id).await.map_err(refused)?;
    if body.title.trim().is_empty() {
        return Err(ApiError::bad_request("Write a title first"));
    }
    if body.request_key.as_ref().is_some_and(|key| key.chars().count() > 128) {
        return Err(ApiError::bad_request("A request key has at most 128 characters"));
    }
    let new = NewTicket {
        r#type: TicketType::Release.as_str(),
        priority: body.priority.unwrap_or(TicketPriority::Medium).as_str(),
        status: TicketStatus::Todo.as_str(),
        description: &body.description,
        estimate: body.estimate,
        due_date: body.due_date.as_deref(),
        start_date: body.start_date.as_deref(),
        tags: Some(&body.tags),
        assignee: body.assignee.as_deref(),
        version: Some(body.version.as_deref().unwrap_or_default()),
        ..NewTicket::new(&body.title)
    };
    let made = tickets::create_ticket_once(&session, &body.project_id, new, body.request_key.as_deref()).await;
    let ticket = match made.map_err(not_made)? {
        CreatedOnce::Made(ticket) | CreatedOnce::Again(ticket) => ticket,
        CreatedOnce::KeyUsed(key) => {
            return Err(ApiError::conflict(format!(
                "{key} was already created with this request key, from other fields."
            )));
        }
    };
    events::publish("invalidate", &[]).await;
    Ok((StatusCode::CREATED, read(&ticket.id).await?))
}

async fn get_release(Path(key): Path<String>) -> ApiResult<Json<Value>> {
    read(&key).await
}

/// The PM has nothing to say about a release that left the draft. A run that cannot be stopped is logged: what the
/// person did is done.
async fn stop_the_question(key: &str, reason: &str) {
    if let Err(err) = super::ai_goal::stop_asked(key, reason).await {
        tracing::warn!(target: "kanban.ai.releases", "The question about the goal of {key} was not stopped: {err:?}");
    }
}

/// `{confirm}`: approve although the board has nothing to check with.
#[derive(Debug, Default, Deserialize)]
struct ApproveBody {
    #[serde(default)]
    confirm: bool,
}

/// Approves the release: its branch and its folder are made.
async fn post_approve(
    Path(key): Path<String>,
    OptionalBody(body): OptionalBody<ApproveBody>,
) -> ApiResult<Json<Value>> {
    only_a_person()?;
    let confirm = if body.unwrap_or_default().confirm { Confirm::WithoutChecks } else { Confirm::NotAsked };
    releases::approve(&key, &by(), confirm).await.map_err(refused)?;
    stop_the_question(&key, "The release was approved").await;
    read(&key).await
}

/// `{stop}`: the runs of its tickets are cancelled too.
#[derive(Debug, Default, Deserialize)]
struct PauseBody {
    #[serde(default)]
    stop: bool,
}

async fn post_pause(Path(key): Path<String>, OptionalBody(body): OptionalBody<PauseBody>) -> ApiResult<Json<Value>> {
    only_a_person()?;
    let runs = if body.unwrap_or_default().stop { Runs::Stop } else { Runs::GoOn };
    releases::pause(&key, &by(), runs).await.map_err(refused)?;
    read(&key).await
}

async fn post_go_on(Path(key): Path<String>) -> ApiResult<Json<Value>> {
    only_a_person()?;
    releases::go_on(&key).await.map_err(refused)?;
    read(&key).await
}

async fn post_close(Path(key): Path<String>) -> ApiResult<Json<Value>> {
    only_a_person()?;
    releases::close(&key, &by()).await.map_err(refused)?;
    stop_the_question(&key, "The release was closed").await;
    read(&key).await
}

/// `{key}` of a ticket.
#[derive(Debug, Deserialize)]
struct TicketBody {
    key: String,
}

/// Adds a ticket; one that is set aside or was moved out is tried once more.
async fn post_ticket(Path(key): Path<String>, Body(body): Body<TicketBody>) -> ApiResult<Json<Value>> {
    releases::add(&key, body.key.trim(), asker()).await.map_err(refused)?;
    read(&key).await
}

/// `{accept, reason}`: take the ticket as it is.
#[derive(Debug, Default, Deserialize)]
struct JoinBody {
    #[serde(default)]
    accept: bool,
    #[serde(default)]
    reason: String,
}

/// Joins a ticket to the release: 200 when it is in, 202 when it is still on its way, 409 with `missing` when it
/// cannot yet.
async fn post_join(
    Path((key, ticket_id)): Path<(String, String)>,
    OptionalBody(body): OptionalBody<JoinBody>,
) -> ApiResult<Response> {
    let body = body.unwrap_or_default();
    let accept = body.accept.then_some(body.reason.as_str());
    let status = match releases::join(&key, &ticket_id, &by(), asker(), accept).await {
        Ok(Joined::In) => StatusCode::OK,
        Ok(Joined::Going) => StatusCode::ACCEPTED,
        Err(Error::Missing { detail, missing }) => {
            let said = Json(json!({"detail": detail, "missing": missing}));
            return Ok((StatusCode::CONFLICT, said).into_response());
        }
        Err(err) => return Err(refused(err)),
    };
    Ok((status, read(&key).await?).into_response())
}

async fn post_move_out(Path((key, ticket_id)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    only_a_person()?;
    releases::move_out(&key, &ticket_id).await.map_err(refused)?;
    read(&key).await
}

/// The open release the ticket is in, `null` when it is in none.
async fn get_release_of_ticket(Path(ticket_id): Path<String>) -> ApiResult<Json<Value>> {
    Ok(Json(releases::of_ticket(&ticket_id).await.map_err(refused)?))
}
