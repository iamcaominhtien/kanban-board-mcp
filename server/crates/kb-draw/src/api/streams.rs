//! REST routes for Canvas & Docs comment streams (`/comment-streams/{target_kind}/{target_id}...`).

use std::collections::{HashMap, HashSet};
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
    catch_up(kind, &id).await;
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
    catch_up(kind, &id).await;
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
    catch_up(kind, &id).await;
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
    catch_up(kind, &id).await;
    changed().await;
    wait_on(kind, id, sub.id, timeout).await
}

fn wait_timeout(pairs: &[(String, String)]) -> ApiResult<Option<Duration>> {
    let raw_secs = query_int(pairs, "timeout")?.unwrap_or(0);
    Ok(if raw_secs <= 0 { None } else { Some(Duration::from_secs(raw_secs.min(3600) as u64)) })
}

async fn wait_on(kind: &'static str, id: String, sub_id: String, timeout: Option<Duration>) -> ApiResult<Json<Value>> {
    let waiting = svc::wait_events(kind, &id, &sub_id, timeout);
    tokio::pin!(waiting);
    let mut deleted = false;
    let answer = loop {
        tokio::select! {
            answer = &mut waiting => break answer,
            () = tokio::time::sleep(Duration::from_secs(5)), if !deleted => {
                // a look that fails ends nothing: the next one tries again
                deleted = matches!(target_exists(kind, &id).await, Ok(false));
                if deleted {
                    svc::unsubscribe(kind, &id, &sub_id);
                }
            }
        }
    };
    let mut res = answer.ok_or_else(|| ApiError::code(404, json!({ "detail": "Subscriber not found" })))?;
    if deleted && res.disconnected {
        res.do_not_reconnect = true;
        res.message = Some(format!("This {kind} was deleted. Stop listening."));
    }
    Ok(Json(json!(res)))
}

/// Whether the page or canvas is there: a deleted one has nothing to listen to.
async fn target_exists(kind: &str, id: &str) -> ApiResult<bool> {
    let session = kb_db::session();
    let found = if kind == "canvas" {
        let row = canvas::Entity::find_by_id(id).one(&session).await;
        row.map(|row| row.is_some_and(|c| c.deleted_at.is_none()))
    } else {
        let row = docs_page::Entity::find_by_id(id).one(&session).await;
        row.map(|row| row.is_some_and(|p| p.deleted_at.is_none()))
    };
    found.map_err(|e| ApiError::internal(e.to_string()))
}

/// A comment as the stream needs to know it.
struct Said {
    id: String,
    body: String,
    ai: Option<String>,
    created_at: String,
}

/// A thread that is still there.
struct ThreadNow {
    /// Its comments, oldest first.
    comments: Vec<Said>,
    open: bool,
    /// Resolved, and not by an AI.
    closed_by_person: bool,
}

impl ThreadNow {
    fn new(status: &str, resolved_by: Option<&str>, comments: Vec<Said>) -> Self {
        let open = status == "open";
        Self { comments, open, closed_by_person: !open && resolved_by != Some(AGENT_ACTOR) }
    }
}

/// The thread as the database has it; `None` when it is gone.
async fn thread_now(session: &kb_db::Session, kind: &str, thread_id: &str) -> Result<Option<ThreadNow>, DbErr> {
    if kind == "canvas" {
        let Some(t) = canvas_thread::Entity::find_by_id(thread_id).one(session).await? else {
            return Ok(None);
        };
        let rows = canvas_comment::Entity::find()
            .filter(canvas_comment::Column::ThreadId.eq(thread_id))
            .order_by_asc(canvas_comment::Column::CreatedAt)
            .all(session)
            .await?;
        let said = |c: canvas_comment::Model| Said { id: c.id, body: c.body, ai: c.ai, created_at: c.created_at };
        let comments = rows.into_iter().map(said).collect();
        return Ok(Some(ThreadNow::new(&t.status, t.resolved_by.as_deref(), comments)));
    }
    let Some(t) = docs_comment_thread::Entity::find_by_id(thread_id).one(session).await? else {
        return Ok(None);
    };
    let rows = docs_comment::Entity::find()
        .filter(docs_comment::Column::ThreadId.eq(thread_id))
        .order_by_asc(docs_comment::Column::CreatedAt)
        .all(session)
        .await?;
    let said = |c: docs_comment::Model| Said { id: c.id, body: c.body, ai: c.ai, created_at: c.created_at };
    let comments = rows.into_iter().map(said).collect();
    Ok(Some(ThreadNow::new(&t.status, t.resolved_by.as_deref(), comments)))
}

/// Brings the unread comments and the "waiting for reply" threads up to date with the database: a comment that was
/// edited, deleted, resolved or answered since, and a thread that was answered or closed. An AI on stdio MCP writes
/// from its own process, so its reply never reaches this process's hub: the database is what both see.
async fn catch_up(kind: &str, id: &str) {
    // a page that is not there (another database, or deleted) says nothing about what waits for it
    if !matches!(target_exists(kind, id).await, Ok(true)) {
        return;
    }
    let unread = svc::unread(kind, id);
    let awaiting = svc::awaiting(kind, id);
    let threads: HashSet<&str> =
        unread.iter().map(|u| u.event.thread_id.as_str()).chain(awaiting.iter().map(|(t, _)| t.as_str())).collect();
    let session = kb_db::session();
    let mut now = HashMap::new();
    for thread_id in threads {
        let thread = match thread_now(&session, kind, thread_id).await {
            Ok(thread) => thread,
            // shown as it was until the next look
            Err(err) => {
                tracing::warn!("Could not check thread {thread_id} of a comment stream: {err}");
                continue;
            }
        };
        let answered_after = |since: &str| {
            thread
                .iter()
                .flat_map(|t| &t.comments)
                .any(|c| c.created_at.as_str() > since && c.ai.as_deref().is_some_and(by_external_ai))
        };
        for waiting in unread.iter().filter(|u| u.event.thread_id == thread_id) {
            let Some(comment_id) = &waiting.event.comment_id else {
                continue;
            };
            let body = thread.as_ref().filter(|t| !t.closed_by_person).and_then(|t| {
                let said = t.comments.iter().find(|c| &c.id == comment_id)?;
                // an AI that resolves a thread has not seen what was added while it worked
                let since = waiting.since.as_deref().unwrap_or(&said.created_at);
                let answered = waiting.reply_answers && (!t.open || answered_after(since));
                (!answered).then(|| said.body.clone())
            });
            now.insert(comment_id.clone(), body);
        }
        for (_, since) in awaiting.iter().filter(|(t, _)| t == thread_id) {
            if thread.as_ref().is_none_or(|t| !t.open) || answered_after(since) {
                svc::mark_answered(kind, id, thread_id, since);
            }
        }
    }
    svc::revise_unread(kind, id, &now);
}

/// Is a comment's `ai` field the mark of a reply made over MCP? Board notes and the board's own AI have others.
fn by_external_ai(ai: &str) -> bool {
    serde_json::from_str::<Value>(ai).is_ok_and(|v| v.get("source").and_then(Value::as_str) == Some("mcp"))
}

/// A thread that was resolved and is open again: what waits for an answer in it goes back to the queue, which let it
/// go when it was closed. Does nothing for a target no AI has listened to.
pub async fn thread_reopened(kind: &str, id: &str, thread_id: &str) {
    let session = kb_db::session();
    // with what was written while an AI worked on the thread and no AI has been handed: it stands before that AI's
    // reply, where "after the last reply" does not find it
    match missed(&session, kind, id, &svc::not_handed_over(kind, id)).await {
        Ok(found) => svc::queue_unanswered(kind, id, found.into_iter().filter(|e| e.thread_id == thread_id).collect()),
        Err(err) => tracing::warn!("Could not read the reopened thread {thread_id} of {kind} {id}: {err}"),
    }
}

/// Queues what people wrote last in each open thread: written while no AI was listening (or before a restart),
/// they would otherwise never reach one. In batch mode they still wait for the user to press Send.
async fn queue_missed(kind: &str, id: &str) {
    let session = kb_db::session();
    match missed(&session, kind, id, &HashSet::new()).await {
        Ok(found) => svc::queue_unanswered(kind, id, found),
        Err(err) => tracing::warn!("Could not read the unanswered comments of {kind} {id}: {err}"),
    }
}

/// What people wrote in the open threads of a target since the last reply of an AI, and the comments of `also`.
async fn missed(
    session: &kb_db::Session,
    kind: &str,
    id: &str,
    also: &HashSet<String>,
) -> Result<Vec<StreamCommentEvent>, DbErr> {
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
            let all = canvas_comment::Entity::find()
                .filter(canvas_comment::Column::ThreadId.eq(&t.id))
                .order_by_asc(canvas_comment::Column::CreatedAt)
                .all(session)
                .await?;
            let since = all.iter().rposition(|c| !by_person(&c.ai, &c.author)).map_or(0, |i| i + 1);
            let wanted = |(i, c): &(usize, canvas_comment::Model)| {
                by_person(&c.ai, &c.author) && (*i >= since || also.contains(&c.id))
            };
            for (i, c) in all.into_iter().enumerate().filter(wanted) {
                let mut ev = event(&t.id, c.id, c.author, c.body, c.created_at);
                ev.is_reply = i > 0;
                ev.board_id.clone_from(&t.board_id);
                ev.anchor = t.anchor.as_deref().and_then(|a| serde_json::from_str(a).ok());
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
            let all = docs_comment::Entity::find()
                .filter(docs_comment::Column::ThreadId.eq(&t.id))
                .order_by_asc(docs_comment::Column::CreatedAt)
                .all(session)
                .await?;
            let since = all.iter().rposition(|c| !by_person(&c.ai, &c.author)).map_or(0, |i| i + 1);
            let wanted = |(i, c): &(usize, docs_comment::Model)| {
                by_person(&c.ai, &c.author) && (*i >= since || also.contains(&c.id))
            };
            for (i, c) in all.into_iter().enumerate().filter(wanted) {
                let mut ev = event(&t.id, c.id, c.author, c.body, c.created_at);
                ev.is_reply = i > 0;
                ev.quote.clone_from(&t.anchor_quote);
                found.push(ev);
            }
        }
    }
    found.sort_by(|a, b| a.created_at.cmp(&b.created_at));
    Ok(found)
}
