//! The REST API of releases (issue #494): make one, read it, approve, pause, go on, close; add a ticket, join it, move
//! it out. The work is in [`kb_ai_work::releases`].
//!
//! A run may read a release, join a ticket that has all it needs and add a new one; everything else is a person's.

use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use kb_ai_run::ready;
use kb_ai_work::releases::go::{self, Went};
use kb_ai_work::releases::last_look::{self, Bugs};
use kb_ai_work::releases::{self, Asker, Confirm, Error, Joined, NOT_FOR_A_RUN, Runs, Word};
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
        .post("/releases/{key}/tickets/{ticket_id}/accept", post_accept)
        .post("/releases/{key}/plan", post_plan)
        .post("/releases/{key}/plan/stop", post_plan_stop)
        .post("/releases/{key}/check", post_check)
        .get("/releases/{key}/before-go", get_before_go)
        .post("/releases/{key}/go", post_go)
        .post("/releases/{key}/go/files-fine", post_files_fine)
        .post("/releases/{key}/not-yet", post_not_yet)
        .post("/releases/{key}/fix", post_fix)
        .post("/releases/{key}/seen", post_seen)
        .post("/releases/{key}/last-pass", post_last_pass)
        .post("/releases/{key}/bugs", post_bugs)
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

pub(super) fn refused(err: Error) -> ApiError {
    match err {
        Error::NotFound(text) => ApiError::not_found(text),
        Error::Forbidden(text) => ApiError::forbidden(text),
        Error::Refused(text) | Error::Missing { detail: text, .. } => ApiError::conflict(text),
        Error::Db(err) => err.into(),
        Error::Other(text) => ApiError::internal(text),
    }
}

async fn read_before_go(key: &str) -> ApiResult<Json<Value>> {
    Ok(Json(last_look::before_go(key).await.map_err(refused)?))
}

/// The six lines before Go, each ticked or with what is missing, and what Go would do.
async fn get_before_go(Path(key): Path<String>) -> ApiResult<Json<Value>> {
    read_before_go(&key).await
}

/// Go: the release goes out by the project's hand-over setting. 409 while a line is open, and with the words of git or
/// gh when they would not. `already` names who pressed it when somebody else just had.
async fn post_go(Path(key): Path<String>) -> ApiResult<Json<Value>> {
    only_a_person()?;
    let went = go::go(&key, &by()).await.map_err(refused)?;
    let mut out = read_before_go(&key).await?;
    if let Went::Already(name) = went {
        out.0["already"] = json!(name);
    }
    Ok(out)
}

/// `{held_mark}`: that of the held files the person saw.
#[derive(Debug, Default, Deserialize)]
struct FineBody {
    held_mark: Option<String>,
}

/// "Accept anyway" on a Go that was held back for its files: a person's word that they are fine.
async fn post_files_fine(
    Path(key): Path<String>,
    OptionalBody(body): OptionalBody<FineBody>,
) -> ApiResult<Json<Value>> {
    only_a_person()?;
    let seen = body.unwrap_or_default().held_mark;
    go::files_fine(&key, &by(), seen.as_deref()).await.map_err(refused)?;
    read_before_go(&key).await
}

/// `{text, request_key}`: what the owner misses.
#[derive(Debug, Default, Deserialize)]
struct NotYetBody {
    #[serde(default)]
    text: String,
    #[serde(default)]
    request_key: String,
}

/// "Not yet": the sentence becomes a ticket of the release. 201 with its key.
async fn post_not_yet(Path(key): Path<String>, Body(body): Body<NotYetBody>) -> ApiResult<(StatusCode, Json<Value>)> {
    only_a_person()?;
    let ticket = last_look::not_yet(&key, &body.text, &body.request_key).await.map_err(refused)?;
    Ok((StatusCode::CREATED, Json(json!({"ticket": ticket}))))
}

/// `{line}`: `checks` or `findings`.
#[derive(Debug, Deserialize)]
struct FixBody {
    line: String,
}

/// "Make a ticket for it" under an open line. 201 with its key.
async fn post_fix(Path(key): Path<String>, Body(body): Body<FixBody>) -> ApiResult<(StatusCode, Json<Value>)> {
    only_a_person()?;
    let ticket = last_look::fix(&key, &body.line).await.map_err(refused)?;
    Ok((StatusCode::CREATED, Json(json!({"ticket": ticket}))))
}

/// `{pictures}`: the ones the owner has opened; without it, "Seen" for every picture.
#[derive(Debug, Default, Deserialize)]
struct SeenBody {
    #[serde(default)]
    pictures: Option<Vec<String>>,
}

async fn post_seen(Path(key): Path<String>, body: OptionalBody<SeenBody>) -> ApiResult<Json<Value>> {
    only_a_person()?;
    let body = body.0.unwrap_or_default();
    last_look::seen(&key, body.pictures).await.map_err(refused)?;
    read_before_go(&key).await
}

/// "Try again" after a last pass that did not finish.
async fn post_last_pass(Path(key): Path<String>) -> ApiResult<Json<Value>> {
    only_a_person()?;
    last_look::try_again(&key).await.map_err(refused)?;
    read_before_go(&key).await
}

/// `{choice}`: `build` or `leave`.
#[derive(Debug, Deserialize)]
struct BugsBody {
    choice: Bugs,
}

/// The owner's answer to the bugs of two last passes.
async fn post_bugs(Path(key): Path<String>, Body(body): Body<BugsBody>) -> ApiResult<Json<Value>> {
    only_a_person()?;
    last_look::decide_bugs(&key, body.choice).await.map_err(refused)?;
    read_before_go(&key).await
}

/// A ticket that was not made: what was sent cannot be a release.
fn not_made(err: tickets::Error) -> ApiError {
    match err {
        tickets::Error::Value(text) => ApiError::bad_request(text),
        tickets::Error::Conflict(text) => ApiError::conflict(text),
        tickets::Error::Forbidden(text) => ApiError::forbidden(text),
        tickets::Error::Db(err) => err.into(),
        tickets::Error::NoResult(text) | tickets::Error::Other(text) => ApiError::internal(text),
    }
}

async fn read(key: &str) -> ApiResult<Json<Value>> {
    Ok(Json(ready::view(key).await.map_err(refused)?))
}

/// `?project_id=`
#[derive(Debug, Deserialize)]
struct OfProject {
    project_id: String,
}

/// The open releases of a project with the keys of their tickets, and for a draft whether it has a plan to show.
async fn get_releases(Query(query): Query<OfProject>) -> ApiResult<Json<Value>> {
    let mut open = releases::open_ones(&query.project_id).await.map_err(refused)?;
    for one in &mut open {
        let planned = match one["key"].as_str().filter(|_| one["state"] == "draft") {
            // one release that cannot be told (deleted meanwhile) must not take the whole list with it
            Some(key) => ready::has_plan(key).await.unwrap_or_else(|err| {
                tracing::warn!(target: "kanban.ai.releases", "Whether {key} has a plan could not be told: {err}");
                false
            }),
            None => false,
        };
        one["planned"] = json!(planned);
    }
    Ok(Json(Value::Array(open)))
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

/// `{confirm, anyway}`: approve although the board has nothing to check with; approve although a ticket is not ready or
/// was not read.
#[derive(Debug, Default, Deserialize)]
struct ApproveBody {
    #[serde(default)]
    confirm: bool,
    #[serde(default)]
    anyway: bool,
}

/// Approves the release: its branch and its folder are made.
async fn post_approve(
    Path(key): Path<String>,
    OptionalBody(body): OptionalBody<ApproveBody>,
) -> ApiResult<Json<Value>> {
    only_a_person()?;
    let body = body.unwrap_or_default();
    let confirm = if body.confirm { Confirm::WithoutChecks } else { Confirm::NotAsked };
    if !body.anyway {
        releases::may_change_release(&key).await.map_err(refused)?;
        if let Some(why) = ready::blocking(&key).await.map_err(refused)? {
            return Err(ApiError::conflict(why));
        }
    }
    releases::approve(&key, &by(), confirm).await.map_err(refused)?;
    stop_the_question(&key, "The release was approved").await;
    ready::left(&key, &by(), "The release was approved").await;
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
    ready::left(&key, &by(), "The release was closed").await;
    read(&key).await
}

/// `{key}` of a ticket, or `{title}` of one that the board makes first.
#[derive(Debug, Deserialize)]
struct TicketBody {
    #[serde(default)]
    key: Option<String>,
    #[serde(default)]
    title: Option<String>,
}

/// Adds a ticket; one that is set aside or was moved out is tried once more. With `title`, a person writes a new one.
async fn post_ticket(Path(key): Path<String>, Body(body): Body<TicketBody>) -> ApiResult<Json<Value>> {
    let who = asker();
    match (body.key, body.title) {
        (Some(ticket), None) => releases::add(&key, ticket.trim(), who).await.map_err(refused)?,
        (None, Some(title)) => {
            only_a_person()?;
            ready::add_by_title(&key, &title, &by()).await.map_err(refused)?;
        }
        _ => return Err(ApiError::bad_request("Give key or title, one of them.")),
    }
    if who == Asker::Person {
        ready::changed(&key, &by());
    }
    read(&key).await
}

/// "Plan it" and "Plan it again".
async fn post_plan(Path(key): Path<String>) -> ApiResult<Json<Value>> {
    only_a_person()?;
    ready::plan(&key, &by()).await.map_err(refused)?;
    read(&key).await
}

/// "Stop": the runs of the plan end; what they wrote stays.
async fn post_plan_stop(Path(key): Path<String>) -> ApiResult<Json<Value>> {
    only_a_person()?;
    ready::stop(&key, &by()).await.map_err(refused)?;
    read(&key).await
}

/// "Read again": the reader reads the tickets it has not read.
async fn post_check(Path(key): Path<String>) -> ApiResult<Json<Value>> {
    only_a_person()?;
    ready::read_again(&key, &by()).await.map_err(refused)?;
    read(&key).await
}

/// "Accept anyway".
async fn post_accept(Path((key, ticket_id)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    only_a_person()?;
    ready::accept(&key, &ticket_id, &by()).await.map_err(refused)?;
    ready::changed(&key, &by());
    read(&key).await
}

/// `{accept, reason, held_mark}`: take the ticket as it is; `held_mark` is that of the held files the person saw.
#[derive(Debug, Default, Deserialize)]
struct JoinBody {
    #[serde(default)]
    accept: bool,
    #[serde(default)]
    reason: String,
    held_mark: Option<String>,
}

/// Joins a ticket to the release: 200 when it is in, 202 when it is still on its way, 409 with `missing` when it
/// cannot yet.
async fn post_join(
    Path((key, ticket_id)): Path<(String, String)>,
    OptionalBody(body): OptionalBody<JoinBody>,
) -> ApiResult<Response> {
    let body = body.unwrap_or_default();
    let accept = body.accept.then_some(Word { reason: &body.reason, seen: body.held_mark.as_deref() });
    let status = match releases::join(&key, &ticket_id, &by(), asker(), accept).await {
        Ok(Joined::In) => StatusCode::OK,
        Ok(Joined::Going) => StatusCode::ACCEPTED,
        Err(Error::Missing { detail, missing }) => {
            let said = Json(json!({"detail": detail, "missing": missing}));
            return Ok((StatusCode::CONFLICT, said).into_response());
        }
        Err(err) => return Err(refused(err)),
    };
    if accept.is_some() && asker() == Asker::Person {
        ready::changed(&key, &by());
    }
    Ok((status, read(&key).await?).into_response())
}

async fn post_move_out(Path((key, ticket_id)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    only_a_person()?;
    releases::move_out(&key, &ticket_id).await.map_err(refused)?;
    ready::changed(&key, &by());
    read(&key).await
}

/// The open release the ticket is in, `null` when it is in none.
async fn get_release_of_ticket(Path(ticket_id): Path<String>) -> ApiResult<Json<Value>> {
    Ok(Json(releases::of_ticket(&ticket_id).await.map_err(refused)?))
}
