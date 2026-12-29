//! The REST API of the checks the board runs itself (issue #493): start a check of a ticket's folder, read it, stop
//! it. The work is in [`kb_ai_work::checks`].

use axum::Json;
use axum::http::StatusCode;
use kb_ai_work::checks::{self, Error};
use kb_base::error::Path;
use kb_base::{ApiError, ApiResult, Routes, activity};
use kb_db::entities::ticket;
use kb_db::sea_orm::EntityTrait;
use serde_json::{Value, json};

/// The routes of this file.
pub fn routes() -> Routes {
    Routes::new()
        .get("/tickets/{ticket_id}/checks", get_checks)
        .post("/tickets/{ticket_id}/checks", post_checks)
        .get("/tickets/{ticket_id}/checks/folder", get_folder)
        .post("/checks/{check_id}/cancel", post_cancel)
}

fn by() -> String {
    let actor = activity::current_actor();
    if actor.is_empty() { "user".to_string() } else { actor }
}

fn refused(err: Error) -> ApiError {
    match err {
        Error::NotFound(text) => ApiError::not_found(text),
        Error::Forbidden(text) => ApiError::new(StatusCode::FORBIDDEN, text),
        Error::Refused(text) => ApiError::conflict(text),
        Error::Db(err) => err.into(),
        Error::Other(text) => ApiError::internal(Error::Other(text)),
    }
}

/// The ticket's newest check: a row for test, lint and build, or nothing before the first one.
async fn get_checks(Path(ticket_id): Path<String>) -> ApiResult<Json<Value>> {
    let session = kb_db::session();
    if ticket::Entity::find_by_id(ticket_id.as_str()).one(&session).await?.is_none() {
        return Err(ApiError::not_found("Ticket not found"));
    }
    let rows = checks::latest(&session, &ticket_id).await?;
    Ok(Json(rows.iter().map(checks::to_dict).collect()))
}

/// Starts a check: 202 with the commit it runs on and its rows.
async fn post_checks(Path(ticket_id): Path<String>) -> ApiResult<(StatusCode, Json<Value>)> {
    let (commit, rows) = checks::start(&ticket_id, &by()).await.map_err(refused)?;
    let rows: Vec<Value> = rows.iter().map(checks::to_dict).collect();
    Ok((StatusCode::ACCEPTED, Json(json!({"commit": commit.as_deref().map(checks::short), "checks": rows}))))
}

/// Where the ticket's folder is, what stops a check and what a check would run.
async fn get_folder(Path(ticket_id): Path<String>) -> ApiResult<Json<Value>> {
    Ok(Json(checks::folder_info(&ticket_id).await.map_err(refused)?))
}

/// Stops one row of a check and returns it.
async fn post_cancel(Path(check_id): Path<String>) -> ApiResult<Json<Value>> {
    let row = checks::cancel(&check_id, &by()).await.map_err(refused)?;
    Ok(Json(checks::to_dict(&row)))
}
