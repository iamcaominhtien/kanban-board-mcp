//! REST routes for Canvas & Docs comment streams (`/comment-streams/{target_kind}/{target_id}...`).

use std::time::Duration;

use axum::Json;
use axum::extract::{Path, RawQuery};
use kb_base::{ApiError, ApiResult, Routes, events};
use serde::Deserialize;
use serde_json::{Value, json};

use super::{query_int, query_pairs};
use crate::comment_streams::{self as svc, DeliveryMode, SubscriberStatus};

/// Routes for live comment streams on Canvas and Docs.
pub fn routes() -> Routes {
    Routes::new()
        .get("/comment-streams/{target_kind}/{target_id}", get_stream)
        .patch("/comment-streams/{target_kind}/{target_id}", patch_stream)
        .post("/comment-streams/{target_kind}/{target_id}/subscribe", post_subscribe)
        .post("/comment-streams/{target_kind}/{target_id}/flush", post_flush)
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
    Ok(Json(json!(svc::get_state(kind, &id))))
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
    let (subscriber, state) = svc::subscribe(kind, &id, &body.agent_name, body.session_id);
    changed().await;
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
    let removed = svc::unsubscribe(kind, &id, &sub_id);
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

struct CancelUnsubGuard {
    kind: &'static str,
    id: String,
    sub_id: String,
    active: bool,
}

impl Drop for CancelUnsubGuard {
    fn drop(&mut self) {
        if self.active && svc::unsubscribe(self.kind, &self.id, &self.sub_id) {
            tokio::spawn(async {
                events::publish("invalidate", &[]).await;
            });
        }
    }
}

async fn get_wait(
    Path((kind, id, sub_id)): Path<(String, String, String)>,
    RawQuery(query): RawQuery,
) -> ApiResult<Json<Value>> {
    let kind = valid_kind(&kind)?;
    let pairs = query_pairs(query.as_deref());
    let raw_secs = query_int(&pairs, "timeout")?.unwrap_or(0);
    let timeout = if raw_secs <= 0 { None } else { Some(Duration::from_secs(raw_secs.min(3600) as u64)) };
    // If the client drops the HTTP connection while waiting, immediately remove the subscriber so the UI
    // never shows a stale green "Listening" pill.
    let mut guard = CancelUnsubGuard { kind, id: id.clone(), sub_id: sub_id.clone(), active: true };
    let res = svc::wait_events(kind, &id, &sub_id, timeout)
        .await
        .ok_or_else(|| ApiError::code(404, json!({ "detail": "Subscriber not found" })))?;
    guard.active = false;
    Ok(Json(json!(res)))
}
