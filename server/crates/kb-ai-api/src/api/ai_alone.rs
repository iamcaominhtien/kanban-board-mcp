//! What a team may do while it works alone (issue #497): how much of each Claude account a person keeps, how long the
//! team waits for an answer and how many tickets it works on at a time; and how much of each account is used.
//!
//! The two limits belong to an account, so they count for every project that uses it; the other two are the project's.

use axum::Json;
use kb_ai::store::get_settings;
use kb_ai::{ops, quota};
use kb_ai_work::releases;
use kb_base::error::{Body, Path};
use kb_base::{ApiError, ApiResult, Routes, activity, events, pyjson, time};
use kb_db::entities::project;
use kb_db::sea_orm::EntityTrait;
use kb_db::{Session, save_model};
use serde_json::{Map, Value, json};

/// The routes of this file.
pub fn routes() -> Routes {
    Routes::new()
        .get("/ai/usage", get_usage)
        .get("/projects/{project_id}/ai/alone", get_alone)
        .patch("/projects/{project_id}/ai/alone", patch_alone)
}

/// How much of the windows of each Claude account is used, in whole percent.
async fn get_usage() -> ApiResult<Json<Value>> {
    let session = kb_db::session();
    let now = time::now();
    let mut out = Vec::new();
    for account in quota::known(&session).await? {
        let usage = quota::usage(&quota::state_or_default(&session, &account.key).await?, now);
        out.push(json!({
            "account": account.name,
            "five_hour": usage.five_hour,
            "seven_day": usage.seven_day,
            "read_at": usage.read_at,
        }));
    }
    Ok(Json(Value::Array(out)))
}

async fn known_project(session: &Session, project_id: &str) -> ApiResult<()> {
    match project::Entity::find_by_id(project_id).one(session).await? {
        Some(_) => Ok(()),
        None => Err(ApiError::not_found("Project not found")),
    }
}

/// The four values as they are stored, with what is used of each account now.
async fn alone(session: &Session, project_id: &str) -> ApiResult<Json<Value>> {
    let now = time::now();
    let mut accounts = Vec::new();
    for account in quota::known(session).await? {
        let state = quota::state_or_default(session, &account.key).await?;
        accounts.push(json!({
            "key": account.key,
            "name": account.name,
            "signed_in": account.signed_in,
            "keep_five_hour": state.keep_five_hour,
            "keep_week": state.keep_week,
            "usage": quota::usage(&state, now),
            // an old reading says nothing about now: the team goes on without it
            "fresh": quota::is_fresh(&state, now),
            "rests": quota::rests(&state, now),
        }));
    }
    let settings = get_settings(session, project_id).await?;
    let stored = ops::get(Some(&settings));
    let value = |key: &str| stored.get(key).cloned().unwrap_or(Value::Null);
    let wait = value("question_wait_minutes");
    Ok(Json(json!({
        "may_decide": value("may_decide"),
        "may_decide_defaults": {"decides": ops::DECIDES, "defaults": ops::DEFAULTS_MARKED},
        "morning_note": value("morning_note"),
        // the branch the third list of the rules names: the one a release is joined into
        "base_branch": value("worktrees")["base_branch"].as_str().filter(|b| !b.is_empty()).unwrap_or("main"),
        "accounts": accounts,
        "question_wait_minutes": wait,
        "max_tickets": ops::max_tickets(&settings),
        "can_change": releases::may_change(session, project_id).await.is_ok(),
    })))
}

async fn get_alone(Path(project_id): Path<String>) -> ApiResult<Json<Value>> {
    let session = kb_db::session();
    known_project(&session, &project_id).await?;
    alone(&session, &project_id).await
}

/// A change to what a person keeps of one account; what was not sent stays.
struct Keep {
    key: String,
    five_hour: Option<i32>,
    week: Option<i32>,
}

/// A whole percent from 0 to [`quota::MOST_KEPT`] under `field`, `None` when it was not sent.
fn percent(sent: &Map<String, Value>, field: &str, name: &str) -> ApiResult<Option<i32>> {
    let Some(value) = sent.get(field) else { return Ok(None) };
    let fits = value.as_i64().filter(|n| (0..=quota::MOST_KEPT).contains(n)).and_then(|n| i32::try_from(n).ok());
    match fits {
        Some(n) => Ok(Some(n)),
        None => {
            Err(ApiError::unprocessable(format!("{field} of {name}: type a number from 0 to {}.", quota::MOST_KEPT)))
        }
    }
}

fn keeps(sent: &Value, known: &[quota::Known]) -> ApiResult<Vec<Keep>> {
    let wrong = || ApiError::unprocessable("accounts: a list of {key, keep_five_hour, keep_week}.");
    let mut out = Vec::new();
    for one in sent.as_array().ok_or_else(wrong)? {
        let one = one.as_object().ok_or_else(wrong)?;
        let key = one.get("key").and_then(Value::as_str).ok_or_else(wrong)?;
        let Some(account) = known.iter().find(|account| account.key == key) else {
            return Err(ApiError::unprocessable(format!("accounts: there is no Claude account {key}.")));
        };
        out.push(Keep {
            key: key.to_string(),
            five_hour: percent(one, "keep_five_hour", &account.name)?,
            week: percent(one, "keep_week", &account.name)?,
        });
    }
    Ok(out)
}

/// The two values that belong to the project; they are kept with its other settings (`ops`).
pub(super) const PROJECT_VALUES: [&str; 4] = ["question_wait_minutes", "max_tickets", "may_decide", "morning_note"];

/// 403 for a run, which may not give itself more, and for a person who only reads the project.
pub(super) async fn may_change(session: &Session, project_id: &str) -> ApiResult<()> {
    if activity::current_ai().as_ref().is_some_and(pyjson::truthy) {
        return Err(ApiError::forbidden("Only a person can change this."));
    }
    if releases::may_change(session, project_id).await.is_err() {
        return Err(ApiError::forbidden("You can read this project, not change it."));
    }
    Ok(())
}

/// Stores the values that were sent, all of them or none: one that cannot be is a 422.
async fn patch_alone(Path(project_id): Path<String>, Body(body): Body<Map<String, Value>>) -> ApiResult<Json<Value>> {
    let session = kb_db::session();
    known_project(&session, &project_id).await?;
    may_change(&session, &project_id).await?;
    let known = quota::known(&session).await?;
    let keeps = body.get("accounts").map(|sent| keeps(sent, &known)).transpose()?.unwrap_or_default();
    let patch: Map<String, Value> = PROJECT_VALUES
        .iter()
        .filter_map(|key| body.get(*key).map(|value| ((*key).to_string(), value.clone())))
        .collect();
    if let Some(why) = ops::refused(&patch) {
        return Err(ApiError::unprocessable(why));
    }
    for keep in keeps {
        let now = quota::state_or_default(&session, &keep.key).await?;
        let five_hour = keep.five_hour.unwrap_or(now.keep_five_hour);
        quota::set_keep(&session, &keep.key, five_hour, keep.week.unwrap_or(now.keep_week)).await?;
    }
    if !patch.is_empty() {
        let read = get_settings(&session, &project_id).await?;
        let mut settings = read.clone();
        ops::update(&mut settings, &patch);
        save_model(&session, &read, settings).await?;
    }
    session.commit().await?;
    // a team that rested may go on now
    releases::driving::look();
    let by = activity::current_actor();
    let by = if by.is_empty() { activity::HUMAN_ACTOR.to_string() } else { by };
    let told = json!({"project_id": project_id, "by": by});
    events::publish_typed("ai.alone", told.as_object().unwrap_or(&Map::new())).await;
    events::invalidate().await;
    alone(&session, &project_id).await
}
