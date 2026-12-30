//! The routes of the check of the log and of how long its texts are kept. Every member of the project reads them;
//! an admin of it starts a check and chooses the days.

use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use kb_ai::audit_care::{self, CHECK_HOUR, Choice, DAYS, Preview};
use kb_ai::store;
use kb_ai_run::log_care;
use kb_base::error::{Body, Path, Query};
use kb_base::{ApiError, ApiResult, Routes, activity, time};
use kb_db::Session;
use kb_db::entities::{ai_audit_state, project};
use kb_db::sea_orm::EntityTrait;
use kb_doctext::docs_access;
use serde::Deserialize;
use serde_json::{Value, json};

/// The routes of the check and of the days.
pub fn routes() -> Routes {
    Routes::new()
        .get("/projects/{project_id}/ai/log/check", get_check)
        .post("/projects/{project_id}/ai/log/check", post_check)
        .get("/projects/{project_id}/ai/log/retention", get_retention)
        .patch("/projects/{project_id}/ai/log/retention", patch_retention)
}

/// Whether the person asking can open the project, and whether as its admin.
struct Reader {
    open: bool,
    admin: bool,
}

async fn reader_of(session: &Session, project_id: &str) -> ApiResult<Option<Reader>> {
    let Some(project) = project::Entity::find_by_id(project_id).one(session).await? else { return Ok(None) };
    let info = docs_access::access_of(session, &project).await?;
    let open = info.get("access").is_some_and(kb_base::pyjson::truthy);
    let admin = open && info.get("role").and_then(Value::as_str) == Some("admin");
    Ok(Some(Reader { open, admin }))
}

async fn reader(session: &Session, project_id: &str) -> ApiResult<Reader> {
    reader_of(session, project_id).await?.ok_or_else(|| ApiError::not_found("Project not found."))
}

/// A person who is an admin of the project; a run is refused whatever its token says about who it acts for.
async fn require_admin(session: &Session, project_id: &str, what: &str) -> ApiResult<()> {
    if activity::current_ai().as_ref().is_some_and(kb_base::pyjson::truthy) {
        return Err(ApiError::forbidden(format!("Only a person can {what}.")));
    }
    if reader(session, project_id).await?.admin {
        return Ok(());
    }
    Err(ApiError::forbidden(format!("Only an admin of this project can {what}.")))
}

/// The first wrong place, with what the reader may see of it: an entry of a project they cannot open is named by its
/// number and time alone.
async fn broken_view(session: &Session, state: &ai_audit_state::Model) -> ApiResult<Value> {
    let stored = state.broken.as_deref().and_then(|text| serde_json::from_str::<Value>(text).ok());
    let Some(Value::Object(mut broken)) = stored else { return Ok(Value::Null) };
    let project_id = broken.get("project_id").and_then(Value::as_str).unwrap_or_default().to_string();
    let open = reader_of(session, &project_id).await?.is_none_or(|r| r.open);
    let mut entry_id = None;
    if let Some(seq) = broken.get("seq").and_then(Value::as_i64).filter(|_| open) {
        entry_id = audit_care::id_at(session, i32::try_from(seq).unwrap_or(i32::MAX)).await?;
    }
    broken.insert("open".into(), json!(open));
    broken.insert("entry_id".into(), json!(entry_id));
    if !open {
        broken.insert("project_id".into(), Value::Null);
    }
    Ok(Value::Object(broken))
}

/// How long the project keeps its texts, and who said so.
async fn keep_view(session: &Session, project_id: &str) -> ApiResult<Value> {
    let settings = store::get_settings(session, project_id).await?;
    let confirmed = audit_care::confirmed_days(&settings);
    let by = audit_care::confirmed_by(&settings);
    let asked = settings.audit_retention_days.filter(|d| DAYS.contains(d)).unwrap_or(90);
    let preview = audit_care::preview(session, project_id, confirmed.unwrap_or(asked)).await?;
    Ok(json!({
        "days": confirmed,
        "suggested": asked,
        "confirmed_by": by.as_ref().and_then(|b| b.get("by")),
        "confirmed_at": by.as_ref().and_then(|b| b.get("at")),
        "would_empty": preview.would_empty,
        "first_at": preview.first_at,
    }))
}

/// The name a yes of the person asking is kept under.
fn actor() -> String {
    let name = activity::current_actor();
    if name.is_empty() { activity::HUMAN_ACTOR.to_string() } else { name }
}

async fn view(session: &Session, project_id: &str) -> ApiResult<Value> {
    let admin = reader(session, project_id).await?.admin;
    let state = audit_care::state(session).await?;
    let running = audit_care::is_running(&state, time::now());
    Ok(json!({
        "state": if running { "running" } else { state.state.as_str() },
        "checked_at": state.checked_at,
        "entries": state.checked_entries,
        "unchecked": audit_care::before_baseline(session, &state).await?,
        "failed_at": state.failed_at,
        "next_at": audit_care::next_at(time::local_now(), CHECK_HOUR),
        "broken": broken_view(session, &state).await?,
        "keep": keep_view(session, project_id).await?,
        "can_change": admin,
        "you": actor(),
    }))
}

async fn get_check(Path(project_id): Path<String>) -> ApiResult<Json<Value>> {
    let session = kb_db::session();
    Ok(Json(view(&session, &project_id).await?))
}

async fn post_check(Path(project_id): Path<String>) -> ApiResult<(StatusCode, Json<Value>)> {
    let session = kb_db::session();
    require_admin(&session, &project_id, "start a check").await?;
    log_care::start_check().await?;
    Ok((StatusCode::ACCEPTED, Json(view(&session, &project_id).await?)))
}

/// 0 is "keep everything".
fn chosen(days: i64) -> ApiResult<i32> {
    i32::try_from(days)
        .ok()
        .filter(|d| *d == 0 || DAYS.contains(d))
        .ok_or_else(|| ApiError::unprocessable("Keep the texts for 30, 90, 180 or 365 days, or keep everything (0)."))
}

#[derive(Debug, Deserialize)]
struct RetentionQuery {
    days: i64,
}

async fn get_retention(
    Path(project_id): Path<String>,
    Query(query): Query<RetentionQuery>,
) -> ApiResult<Json<Preview>> {
    let session = kb_db::session();
    reader(&session, &project_id).await?;
    Ok(Json(audit_care::preview(&session, &project_id, chosen(query.days)?).await?))
}

#[derive(Debug, Deserialize)]
struct RetentionBody {
    days: i64,
    would_empty: u64,
}

async fn patch_retention(Path(project_id): Path<String>, Body(body): Body<RetentionBody>) -> ApiResult<Response> {
    let session = kb_db::session();
    require_admin(&session, &project_id, "decide this").await?;
    let by = actor();
    match audit_care::choose(&session, &project_id, chosen(body.days)?, body.would_empty, &by).await? {
        Choice::Kept => {
            log_care::announce().await;
            Ok(Json(view(&session, &project_id).await?).into_response())
        }
        Choice::Changed(now) => {
            let said = json!({
                "detail": "The number of older entries changed. Nothing was saved.",
                "would_empty": now.would_empty,
                "first_at": now.first_at,
            });
            Ok((StatusCode::CONFLICT, Json(said)).into_response())
        }
    }
}
