//! REST routes for Canvas & Docs comment streams (`/comment-streams/{target_kind}/{target_id}...`).

use std::time::Duration;

use axum::Json;
use axum::extract::{Path, RawQuery};
use kb_base::activity::AGENT_ACTOR;
use kb_base::{ApiError, ApiResult, Routes, events};
use kb_db::entities::{canvas, canvas_comment, canvas_thread, docs_comment, docs_comment_thread, docs_page};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use serde::Deserialize;
use serde_json::{Value, json};

use super::{query_int, query_pairs, query_str};
use crate::comment_streams::{self as svc, DeliveryMode, StreamCommentEvent, SubscriberStatus};

/// Routes for live comment streams on Canvas and Docs.
pub fn routes() -> Routes {
    Routes::new()
        .get("/comment-streams/{target_kind}/{target_id}", get_stream)
        .patch("/comment-streams/{target_kind}/{target_id}", patch_stream)
        .post("/comment-streams/{target_kind}/{target_id}/subscribe", post_subscribe)
        .post("/comment-streams/{target_kind}/{target_id}/flush", post_flush)
        .get("/comment-streams/{target_kind}/{target_id}/listen", get_listen)
        .delete("/comment-streams/{target_kind}/{target_id}/subscribers/{sub_id}", delete_subscriber)
        .patch("/comment-streams/{target_kind}/{target_id}/subscribers/{sub_id}", patch_subscriber)
        .get("/comment-streams/{target_kind}/{target_id}/subscribers/{sub_id}/wait", get_wait)
}

fn valid_kind(raw: &str) -> ApiResult<&'static str> {
    svc::normalize_kind(raw)
        .ok_or_else(|| ApiError::code(422, json!({ "detail": "target_kind must be 'canvas' or 'doc'" })))
}

async fn changed() {
    events::publish("invalidate", &[]).await;
}

async fn get_stream(Path((kind, id)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    let kind = valid_kind(&kind)?;
    clear_answered(kind, &id).await;
    let mut state = svc::get_state(kind, &id);
    state.missing = !target_exists(kind, &id).await?;
    Ok(Json(json!(state)))
}

#[derive(Debug, Deserialize)]
struct PatchStreamBody {
    mode: String,
}

async fn patch_stream(
    Path((kind, id)): Path<(String, String)>,
    Json(body): Json<PatchStreamBody>,
) -> ApiResult<Json<Value>> {
    let kind = valid_kind(&kind)?;
    let mode = DeliveryMode::parse(&body.mode)
        .ok_or_else(|| ApiError::code(422, json!({ "detail": "mode must be 'batch' or 'realtime'" })))?;
    let state = svc::set_mode(kind, &id, mode);
    changed().await;
    Ok(Json(json!(state)))
}

#[derive(Debug, Deserialize)]
struct SubscribeBody {
    agent_name: String,
    #[serde(default)]
    session_id: Option<String>,
}

async fn post_subscribe(
    Path((kind, id)): Path<(String, String)>,
    Json(body): Json<SubscribeBody>,
) -> ApiResult<Json<Value>> {
    let kind = valid_kind(&kind)?;
    let (subscriber, _) = svc::subscribe(kind, &id, &body.agent_name, body.session_id);
    if subscriber.is_new {
        queue_missed(kind, &id).await;
    }
    changed().await;
    let state = svc::get_state(kind, &id);
    Ok(Json(json!({ "subscriber": subscriber, "stream": state })))
}

#[derive(Debug, Deserialize, Default)]
struct FlushBody {
    #[serde(default)]
    subscriber_id: Option<String>,
}

async fn post_flush(Path((kind, id)): Path<(String, String)>, body: Option<Json<FlushBody>>) -> ApiResult<Json<Value>> {
    let kind = valid_kind(&kind)?;
    let sub_id = body.and_then(|b| b.0.subscriber_id);
    let res = svc::flush_pending(kind, &id, sub_id.as_deref());
    changed().await;
    Ok(Json(json!(res)))
}

async fn delete_subscriber(Path((kind, id, sub_id)): Path<(String, String, String)>) -> ApiResult<Json<Value>> {
    let kind = valid_kind(&kind)?;
    let removed = svc::disconnect(kind, &id, &sub_id);
    if removed {
        changed().await;
    }
    Ok(Json(json!({ "removed": removed })))
}

#[derive(Debug, Deserialize)]
struct PatchSubscriberBody {
    status: String,
}

async fn patch_subscriber(
    Path((kind, id, sub_id)): Path<(String, String, String)>,
    Json(body): Json<PatchSubscriberBody>,
) -> ApiResult<Json<Value>> {
    let kind = valid_kind(&kind)?;
    let status = SubscriberStatus::parse(&body.status)
        .ok_or_else(|| ApiError::code(422, json!({ "detail": "status must be 'listening' or 'working'" })))?;
    let sub = svc::set_subscriber_status(kind, &id, &sub_id, status)
        .ok_or_else(|| ApiError::code(404, json!({ "detail": "Subscriber not found" })))?;
    changed().await;
    Ok(Json(json!(sub)))
}

async fn get_wait(
    Path((kind, id, sub_id)): Path<(String, String, String)>,
    RawQuery(query): RawQuery,
) -> ApiResult<Json<Value>> {
    let kind = valid_kind(&kind)?;
    let timeout = wait_timeout(&query_pairs(query.as_deref()))?;
    wait_on(kind, id, sub_id, timeout).await
}

/// Subscribe and wait in one call, so an AI listens with one command and runs the same command again after each
/// answer: `session` names the listener across those runs.
async fn get_listen(Path((kind, id)): Path<(String, String)>, RawQuery(query): RawQuery) -> ApiResult<Json<Value>> {
    let kind = valid_kind(&kind)?;
    let pairs = query_pairs(query.as_deref());
    let session = query_str(&pairs, "session", "");
    if session.trim().is_empty() {
        return Err(ApiError::code(422, "session is required: any short id of your own"));
    }
    let timeout = wait_timeout(&pairs)?;
    if let Some(res) = svc::is_disconnected(kind, &id, &session) {
        return Ok(Json(json!(res)));
    }
    if !target_exists(kind, &id).await? {
        return Err(ApiError::code(404, format!("No {kind} with id {id}")));
    }
    let (sub, _) = svc::subscribe(kind, &id, &query_str(&pairs, "agent", ""), Some(session));
    if sub.is_new {
        queue_missed(kind, &id).await;
    }
    changed().await;
    wait_on(kind, id, sub.id, timeout).await
}

fn wait_timeout(pairs: &[(String, String)]) -> ApiResult<Option<Duration>> {
    let raw_secs = query_int(pairs, "timeout")?.unwrap_or(0);
    Ok(if raw_secs <= 0 { None } else { Some(Duration::from_secs(raw_secs.min(3600) as u64)) })
}

async fn wait_on(kind: &'static str, id: String, sub_id: String, timeout: Option<Duration>) -> ApiResult<Json<Value>> {
    let res = svc::wait_events(kind, &id, &sub_id, timeout)
        .await
        .ok_or_else(|| ApiError::code(404, json!({ "detail": "Subscriber not found" })))?;
    Ok(Json(json!(res)))
}

async fn target_exists(kind: &str, id: &str) -> ApiResult<bool> {
    let session = kb_db::session();
    let found = if kind == "canvas" {
        canvas::Entity::find_by_id(id).one(&session).await.map(|row| row.is_some())
    } else {
        docs_page::Entity::find_by_id(id).one(&session).await.map(|row| row.is_some())
    };
    found.map_err(|e| ApiError::internal(e.to_string()))
}

/// Stops showing "waiting for reply" on the threads an AI has since answered. An AI on stdio MCP writes from its own
/// process, so its reply never reaches this process's hub: the database is what both see.
async fn clear_answered(kind: &str, id: &str) {
    let awaiting = svc::awaiting(kind, id);
    if awaiting.is_empty() {
        return;
    }
    let session = kb_db::session();
    for (thread_id, since) in awaiting {
        let marks = if kind == "canvas" {
            canvas_comment::Entity::find()
                .filter(canvas_comment::Column::ThreadId.eq(&thread_id))
                .filter(canvas_comment::Column::CreatedAt.gt(&since))
                .all(&session)
                .await
                .map(|rows| rows.into_iter().filter_map(|r| r.ai).collect::<Vec<_>>())
        } else {
            docs_comment::Entity::find()
                .filter(docs_comment::Column::ThreadId.eq(&thread_id))
                .filter(docs_comment::Column::CreatedAt.gt(&since))
                .all(&session)
                .await
                .map(|rows| rows.into_iter().filter_map(|r| r.ai).collect::<Vec<_>>())
        };
        match marks {
            Ok(marks) if marks.iter().any(|m| by_external_ai(m)) => svc::mark_answered(kind, id, &thread_id, &since),
            Ok(_) => {}
            // the pill stays "working" until the next look
            Err(err) => tracing::warn!("Could not check thread {thread_id} for a reply: {err}"),
        }
    }
}

/// Is a comment's `ai` field the mark of a reply made over MCP? Board notes and the board's own AI have others.
fn by_external_ai(ai: &str) -> bool {
    serde_json::from_str::<Value>(ai).is_ok_and(|v| v.get("source").and_then(Value::as_str) == Some("mcp"))
}

/// Queues the open threads whose last word is a person's: written while no AI was listening (or before a restart),
/// they would otherwise never reach one. In batch mode they still wait for the user to press Send.
async fn queue_missed(kind: &str, id: &str) {
    let session = kb_db::session();
    match missed(&session, kind, id).await {
        Ok(found) => svc::queue_unanswered(kind, id, found),
        Err(err) => tracing::warn!("Could not read the unanswered comments of {kind} {id}: {err}"),
    }
}

async fn missed(session: &kb_db::Session, kind: &str, id: &str) -> Result<Vec<StreamCommentEvent>, DbErr> {
    let mut found = Vec::new();
    let event =
        |thread_id: &str, comment_id: String, author: String, body: String, created_at: String| StreamCommentEvent {
            id: kb_base::time::uuid4_hex(),
            target_kind: kind.to_string(),
            target_id: id.to_string(),
            thread_id: thread_id.to_string(),
            comment_id: Some(comment_id),
            author,
            body,
            board_id: None,
            quote: None,
            is_reply: false,
            anchor: None,
            design_system_rev: None,
            created_at,
        };
    // a comment an AI wrote carries `ai`, or the agent's name when it opened a thread over MCP
    let by_person = |ai: &Option<String>, author: &str| ai.is_none() && author != AGENT_ACTOR;
    if kind == "canvas" {
        let threads = canvas_thread::Entity::find()
            .filter(canvas_thread::Column::CanvasId.eq(id))
            .filter(canvas_thread::Column::Status.eq("open"))
            .all(session)
            .await?;
        for t in threads {
            let last = canvas_comment::Entity::find()
                .filter(canvas_comment::Column::ThreadId.eq(&t.id))
                .order_by_desc(canvas_comment::Column::CreatedAt)
                .one(session)
                .await?;
            if let Some(c) = last.filter(|c| by_person(&c.ai, &c.author)) {
                let mut ev = event(&t.id, c.id, c.author, c.body, c.created_at);
                ev.board_id = t.board_id;
                ev.anchor = t.anchor.and_then(|a| serde_json::from_str(&a).ok());
                found.push(ev);
            }
        }
    } else {
        let threads = docs_comment_thread::Entity::find()
            .filter(docs_comment_thread::Column::PageId.eq(id))
            .filter(docs_comment_thread::Column::Status.eq("open"))
            .all(session)
            .await?;
        for t in threads {
            let last = docs_comment::Entity::find()
                .filter(docs_comment::Column::ThreadId.eq(&t.id))
                .order_by_desc(docs_comment::Column::CreatedAt)
                .one(session)
                .await?;
            if let Some(c) = last.filter(|c| by_person(&c.ai, &c.author)) {
                let mut ev = event(&t.id, c.id, c.author, c.body, c.created_at);
                ev.quote = t.anchor_quote;
                found.push(ev);
            }
        }
    }
    found.sort_by(|a, b| a.created_at.cmp(&b.created_at));
    Ok(found)
}
