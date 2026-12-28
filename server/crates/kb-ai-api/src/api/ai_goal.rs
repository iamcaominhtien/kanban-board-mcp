//! The goal page of a release (issue #495): write a field, answer the points, and ask the PM of a team. The rules are
//! in [`kb_board::tickets::goal`]; every answer is the release as `GET /api/releases/{key}` gives it.
//!
//! A run may write a field of a draft, under the rules of an AI's write; everything else is a person's.

use axum::Json;
use kb_ai_run::launch::GOAL_ASK_LEAD;
use kb_ai_run::runs::{self as svc_runs, RunError};
use kb_ai_work::releases::{self, NOT_FOR_A_RUN};
use kb_base::error::{Body, Path};
use kb_base::{ApiError, ApiResult, Routes, activity, events, pyjson};
use kb_board::tickets::goal::{self, Draft, Field, GoalError, Pick};
use serde::Deserialize;
use serde_json::{Map, Value};

/// The routes of this file.
pub fn routes() -> Routes {
    Routes::new()
        .put("/releases/{key}/goal", put_goal)
        .post("/releases/{key}/points/take-suggestions", post_take_suggestions)
        .post("/releases/{key}/points/{point_id}/answer", post_answer)
        .post("/releases/{key}/points/{point_id}/reopen", post_reopen)
        .post("/releases/{key}/ask", post_ask)
        .post("/releases/{key}/ask/stop", post_stop)
}

fn by() -> String {
    let actor = activity::current_actor();
    if actor.is_empty() { activity::HUMAN_ACTOR.to_string() } else { actor }
}

fn is_run() -> bool {
    activity::current_ai().as_ref().is_some_and(pyjson::truthy)
}

fn refused(err: GoalError) -> ApiError {
    match err {
        GoalError::NotFound(text) => ApiError::not_found(text),
        GoalError::Forbidden(text) => ApiError::forbidden(text),
        GoalError::Refused(text) => ApiError::conflict(text),
        GoalError::Invalid(text) => ApiError::bad_request(text),
        GoalError::Db(err) => err.into(),
    }
}

fn release_refused(err: releases::Error) -> ApiError {
    match err {
        releases::Error::NotFound(text) => ApiError::not_found(text),
        releases::Error::Forbidden(text) => ApiError::forbidden(text),
        releases::Error::Db(err) => err.into(),
        other => ApiError::internal(other.to_string()),
    }
}

/// The release, after a look whether the person may change it.
async fn for_change(key: &str) -> ApiResult<kb_db::entities::release::Model> {
    let session = kb_db::session();
    let release = kb_board::tickets::releases::release_of(&session, key).await?;
    let release = release.ok_or_else(|| ApiError::not_found(format!("Release {key} not found")))?;
    releases::may_change(&session, &release.project_id).await.map_err(release_refused)?;
    Ok(release)
}

async fn person(key: &str) -> ApiResult<kb_db::entities::release::Model> {
    if is_run() {
        return Err(ApiError::forbidden(NOT_FOR_A_RUN));
    }
    for_change(key).await
}

async fn read(key: &str) -> ApiResult<Json<Value>> {
    Ok(Json(releases::view(key).await.map_err(release_refused)?))
}

/// One field of the goal page: the new value, and what it held when the writer started.
#[derive(Debug, Deserialize)]
struct FieldBody {
    field: String,
    #[serde(default)]
    value: Value,
    #[serde(default)]
    was: Value,
}

async fn put_goal(Path(key): Path<String>, Body(body): Body<FieldBody>) -> ApiResult<Json<Value>> {
    for_change(&key).await?;
    let field = Field::parse(&body.field)
        .ok_or_else(|| ApiError::bad_request(format!("A goal has no field {}.", body.field)))?;
    if is_run() {
        let ai = activity::current_ai();
        let text = |name: &str| ai.as_ref().and_then(|ai| ai.get(name)).and_then(Value::as_str).map(str::to_string);
        let mut fields = Map::new();
        fields.insert(field.name().into(), body.value);
        let draft = Draft { fields, ..Draft::default() };
        goal::write_by_ai(&key, draft, &by(), text("run_id").as_deref()).await.map_err(refused)?;
    } else {
        goal::write_field(&key, field, &body.value, &body.was, &by()).await.map_err(refused)?;
    }
    read(&key).await
}

/// The key of an answer the point offers, or words of one's own.
#[derive(Debug, Deserialize)]
struct AnswerBody {
    #[serde(default)]
    option: Option<String>,
    #[serde(default)]
    text: Option<String>,
}

async fn post_answer(
    Path((key, point_id)): Path<(String, String)>,
    Body(body): Body<AnswerBody>,
) -> ApiResult<Json<Value>> {
    person(&key).await?;
    let pick = match (body.option, body.text) {
        (Some(option), None) => Pick::Option(option),
        (None, Some(text)) => Pick::Words(text),
        _ => return Err(ApiError::bad_request("Give option or text, one of them.")),
    };
    goal::answer(&key, &point_id, pick, &by()).await.map_err(refused)?;
    read(&key).await
}

async fn post_reopen(Path((key, point_id)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    person(&key).await?;
    goal::reopen(&key, &point_id, &by()).await.map_err(refused)?;
    read(&key).await
}

async fn post_take_suggestions(Path(key): Path<String>) -> ApiResult<Json<Value>> {
    person(&key).await?;
    goal::take_suggestions(&key, &by()).await.map_err(refused)?;
    read(&key).await
}

/// What the PM is told when it is asked about the goal of release `version` on the ticket `key`.
fn ask_instruction(key: &str, version: &str) -> String {
    format!(
        "{GOAL_ASK_LEAD} {version} clear. You are its PM; do not plan or create any ticket and change no file.\n\
         1. Read the owner's words: ticket_items(item='goal', action='read', ticket_id=\"{key}\").\n\
         2. Read what you need of the code and the tickets.\n\
         3. Write the page with ticket_items(item='goal', action='write', ticket_id=\"{key}\", goal={{...}}, \
         said=\"...\", points=[...]). goal has goal, for_whom, example, done_when, not_this_time, reject_if and \
         must_not_break (the last four are lists of lines); what the owner wrote is kept. said: the goal in your own \
         words, two sentences. points: only what you cannot decide yourself, each {{text, options: [{{label, cost, \
         suggested, line}}]}} with two options and one suggested; line is the sentence that goes into done_when when \
         the owner picks it. Never ask again what is answered. Every question for \
         the owner is a point: never stop to ask one. Write in the language of the owner's words. No point \
         open is a good answer."
    )
}

/// The team that is asked.
#[derive(Debug, Deserialize)]
struct AskBody {
    team_id: String,
}

async fn post_ask(Path(key): Path<String>, Body(body): Body<AskBody>) -> ApiResult<Json<Value>> {
    let release = person(&key).await?;
    if release.state != "draft" {
        return Err(ApiError::conflict("The PM is asked before the release is approved."));
    }
    if goal::page_of(&release).0.goal.is_empty() {
        return Err(ApiError::bad_request("Write the goal first"));
    }
    let session = kb_db::session();
    let teams = releases::pm_teams(&session, &release.project_id).await?;
    if !teams.iter().any(|team| team.id == body.team_id) {
        return Err(ApiError::bad_request("That is no team of this project with a PM."));
    }
    let current = releases::view(&key).await.map_err(release_refused)?;
    if ["asking", "waiting"].iter().any(|busy| current["asking"] == *busy) {
        return Err(ApiError::conflict("The PM is reading your goal already."));
    }
    let instruction = ask_instruction(&key, &release.version);
    let actor = by();
    let new = svc_runs::NewRun {
        ticket_id: Some(&key),
        member_id: &body.team_id,
        trigger: "goal",
        started_by: &actor,
        instruction: &instruction,
        ..svc_runs::NewRun::default()
    };
    let run = svc_runs::create_run(&session, new).await.map_err(run_refused)?;
    if let Err(err) = goal::asked(&key, &run.id).await {
        // a run the page does not know of would be paid for and never shown
        svc_runs::cancel(&run.id, &actor, Some("The question could not be written down"), None, false)
            .await
            .map_err(run_refused)?;
        return Err(refused(err));
    }
    events::publish("invalidate", &[]).await;
    read(&key).await
}

fn run_refused(err: RunError) -> ApiError {
    match err {
        RunError::Db(err) => err.into(),
        RunError::Conflict(message) => ApiError::conflict(message),
        err if err.is_value_error() => ApiError::bad_request(err.to_string()),
        other => ApiError::internal(other),
    }
}

/// Stops the run that answers "Ask the PM" about the release `key`, if it has not ended. Other runs go on.
///
/// # Errors
/// A database error, or a run that cannot be stopped.
pub(crate) async fn stop_asked(key: &str, reason: &str) -> ApiResult<()> {
    let run = {
        let session = kb_db::session();
        let release = kb_board::tickets::releases::release_of(&session, key).await?;
        let Some(release) = release else { return Ok(()) };
        releases::asked_run(&session, &goal::page_of(&release).1).await?
    };
    let Some(run) = run.filter(|run| !svc_runs::ENDED.contains(&run.state.as_str())) else { return Ok(()) };
    svc_runs::cancel(&run.id, &by(), Some(reason), None, false).await.map_err(run_refused)?;
    Ok(())
}

async fn post_stop(Path(key): Path<String>) -> ApiResult<Json<Value>> {
    person(&key).await?;
    stop_asked(&key, "The owner stopped the question about the goal").await?;
    read(&key).await
}
