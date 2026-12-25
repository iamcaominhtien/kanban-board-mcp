//! `api/idea_space.py`, lines 666-942, the second part: comments, the research log, the activity list and promote (see
//! `idea_space.rs` for the first part and the helpers they share).

use axum::Json;
use axum::http::StatusCode;
use kb_base::error::{Body, Path, Query};
use kb_base::{ApiError, ApiResult, events};
use kb_board::idea_access::{is_ai_actor, is_in_project};
use kb_board::schemas::TicketRead;
use kb_board::workspace::{self, SavedText};
use kb_db::Session;
use kb_db::entities::{idea_comment, idea_log_entry, idea_ticket, ticket};
use kb_db::sea_orm::EntityTrait;
use serde::Deserialize;
use serde_json::{Map, Value, json};

use super::idea_space::{actor, caught, done, fail, need_edit, need_own, read, to_value, uncaught};
use crate::idea_promote::{self, Promote};
use crate::idea_space::{self as space, LogChanges};
use crate::schemas::{
    ActivityFilter, CommentBody, IdeaTicketRead, LogBody, LogEvidenceBody, LogPatch, PromoteBody, WorkspaceSaveBody,
};

// ── comments ───────────────────────────────────────────────────────────────

/// `_comment(c)`.
fn comment(c: &idea_comment::Model) -> Map<String, Value> {
    let mut out = Map::new();
    out.insert("id".into(), json!(c.id));
    out.insert("idea_id".into(), json!(c.idea_id));
    out.insert("author".into(), json!(c.author));
    out.insert("body".into(), json!(c.body));
    out.insert("ai".into(), json!(c.ai));
    out.insert("run_id".into(), json!(c.run_id));
    out.insert("created_at".into(), json!(c.created_at));
    out.insert("edited_at".into(), json!(c.edited_at));
    out
}

/// The idea's comments, oldest first.
pub(super) async fn get_comments(Path(idea_id): Path<String>) -> ApiResult<Json<Vec<Map<String, Value>>>> {
    let session = kb_db::session();
    if idea_ticket::Entity::find_by_id(idea_id.as_str()).one(&session).await?.is_none() {
        return Err(fail(404, "not_found", &format!("Idea ticket '{idea_id}' not found"), &Map::new()));
    }
    let comments = space::list_comments(&session, &idea_id).await.map_err(uncaught)?;
    Ok(Json(comments.iter().map(comment).collect()))
}

/// Comment on an idea. Anyone who can see it may comment.
pub(super) async fn post_comment(
    Path(idea_id): Path<String>,
    Body(body): Body<CommentBody>,
) -> ApiResult<(StatusCode, Json<Map<String, Value>>)> {
    let session = kb_db::session();
    let c = space::add_comment(&session, &idea_id, &body.body, Some(&actor()), body.ai, None).await.map_err(caught)?;
    events::publish("invalidate", &[]).await;
    Ok((StatusCode::CREATED, Json(comment(&c))))
}

/// The 403 for changing or deleting a comment someone else wrote; a missing idea or comment is left to the route.
async fn need_own_comment(session: &Session, idea_id: &str, comment_id: &str) -> ApiResult<()> {
    if let Some(idea) = idea_ticket::Entity::find_by_id(idea_id).one(session).await?
        && let Some(found) = idea_comment::Entity::find_by_id(comment_id).one(session).await?
        && found.idea_id == idea.id
    {
        need_own(session, &idea, found.author.as_deref(), "comment").await?;
    }
    Ok(())
}

/// The idea and the 403 of a change to a log entry: the writer must be able to edit the idea and, to change or delete
/// the entry's words, be its author, the idea's owner or a project owner.
async fn need_own_entry(session: &Session, idea_id: &str, entry_id: &str, words: bool) -> ApiResult<()> {
    let idea = need_edit(session, idea_id).await?;
    if words
        && let Some(found) = idea_log_entry::Entity::find_by_id(entry_id).one(session).await?
        && found.idea_id == idea.id
    {
        need_own(session, &idea, found.author.as_deref(), "log entry").await?;
    }
    Ok(())
}

/// Whether the text holds anything that shows a picture or a player. Its address is not read: Markdown decodes
/// entities and escapes there, so an outside host can be written in many ways.
fn holds_picture(body: &str) -> bool {
    let body = body.to_ascii_lowercase();
    let embeds = ["![", "<img", "<picture", "<source", "<video", "<audio", "<iframe", "<image"];
    embeds.iter().any(|mark| body.contains(mark))
}

/// Edit a comment.
pub(super) async fn patch_comment(
    Path((idea_id, comment_id)): Path<(String, String)>,
    Body(body): Body<CommentBody>,
) -> ApiResult<Json<Map<String, Value>>> {
    let session = kb_db::session();
    need_own_comment(&session, &idea_id, &comment_id).await?;
    // an AI member rewriting its comment says no flag: who it is does
    let idea = idea_ticket::Entity::find_by_id(idea_id.as_str()).one(&session).await?;
    let projects: Vec<&str> = idea.as_ref().and_then(|idea| idea.project_id.as_deref()).into_iter().collect();
    let name = actor();
    // a person's edit takes the AI mark off, but not while the text still holds a picture from outside: without the
    // mark it would load unasked, and it may be the AI's
    let found = idea_comment::Entity::find_by_id(comment_id.as_str()).one(&session).await?;
    let ai = body.ai
        || BUILT_IN_AI.contains(&name.as_str())
        || is_ai_actor(&session, &projects, &name).await?
        || (found.is_some_and(|found| found.ai) && holds_picture(&body.body));
    let c = space::edit_comment(&session, &idea_id, &comment_id, &body.body, ai).await.map_err(caught)?;
    events::publish("invalidate", &[]).await;
    Ok(Json(comment(&c)))
}

/// Delete a comment.
pub(super) async fn del_comment(Path((idea_id, comment_id)): Path<(String, String)>) -> ApiResult<StatusCode> {
    let session = kb_db::session();
    need_own_comment(&session, &idea_id, &comment_id).await?;
    space::delete_comment(&session, &idea_id, &comment_id).await.map_err(caught)?;
    events::publish("invalidate", &[]).await;
    Ok(StatusCode::NO_CONTENT)
}

// ── research log ───────────────────────────────────────────────────────────

/// `_entry(e)`.
fn entry(e: &idea_log_entry::Model) -> Map<String, Value> {
    let attachments = if e.attachments.is_empty() {
        json!([])
    } else {
        serde_json::from_str::<Value>(&e.attachments).unwrap_or_else(|_| json!([]))
    };
    let mut out = Map::new();
    out.insert("id".into(), json!(e.id));
    out.insert("idea_id".into(), json!(e.idea_id));
    out.insert("kind".into(), json!(e.kind));
    out.insert("body".into(), json!(e.body));
    out.insert("author".into(), json!(e.author));
    out.insert("ai".into(), json!(e.ai));
    out.insert("pinned".into(), json!(e.pinned));
    out.insert("assumption_id".into(), json!(e.assumption_id));
    out.insert("attachments".into(), attachments);
    out.insert("ticket_id".into(), json!(e.ticket_id));
    out.insert("created_at".into(), json!(e.created_at));
    out
}

/// The research log: pinned first, then newest first.
pub(super) async fn get_log(Path(idea_id): Path<String>) -> ApiResult<Json<Vec<Map<String, Value>>>> {
    let session = kb_db::session();
    if idea_ticket::Entity::find_by_id(idea_id.as_str()).one(&session).await?.is_none() {
        return Err(fail(404, "not_found", &format!("Idea ticket '{idea_id}' not found"), &Map::new()));
    }
    let entries = space::list_log(&session, &idea_id).await.map_err(uncaught)?;
    Ok(Json(entries.iter().map(entry).collect()))
}

/// Add to the research log (members only).
pub(super) async fn post_log(
    Path(idea_id): Path<String>,
    Body(body): Body<LogBody>,
) -> ApiResult<(StatusCode, Json<Map<String, Value>>)> {
    let session = kb_db::session();
    let idea = need_edit(&session, &idea_id).await?;
    let author = credited(&session, &idea, body.ai.then_some(body.ai_member.as_deref()).flatten()).await?;
    let e = space::add_log_entry(
        &session,
        &idea_id,
        body.kind.as_str(),
        &body.body,
        Some(&author),
        body.ai,
        body.assumption_id.as_deref(),
        &body.attachments,
        body.ticket_id.as_deref(),
    )
    .await
    .map_err(caught)?;
    events::publish("invalidate", &[]).await;
    Ok((StatusCode::CREATED, Json(entry(&e))))
}

/// The names the built-in assistants answer under; no member carries them.
const BUILT_IN_AI: [&str; 2] = ["Board AI", "Idea AI"];

/// Who saved text is credited to: the AI member who wrote it, when one is named, else the person asking. Only an AI can
/// be named, so nothing is ever written as another person.
async fn credited(session: &Session, idea: &idea_ticket::Model, ai_member: Option<&str>) -> ApiResult<String> {
    let Some(name) = ai_member.filter(|name| !name.is_empty()) else {
        return Ok(actor());
    };
    let projects: Vec<&str> = idea.project_id.as_deref().into_iter().collect();
    if BUILT_IN_AI.contains(&name) || is_ai_actor(session, &projects, name).await? {
        return Ok(name.to_string());
    }
    Err(fail(400, "not_an_ai_member", &format!("'{name}' is not an AI member"), &Map::new()))
}

/// A system error without its "(os error 13)", which says nothing to a reader.
fn without_code(error: &str) -> String {
    error.split(" (os error").next().unwrap_or(error).to_string()
}

/// Save text the AI wrote as a file in the idea's workspace folder. A file that is there is replaced only when the
/// request says so (409 `file_exists` otherwise), and nothing is ever written outside the folder.
pub(super) async fn post_workspace_save(
    Path(idea_id): Path<String>,
    Body(body): Body<WorkspaceSaveBody>,
) -> ApiResult<(StatusCode, Json<Value>)> {
    let session = kb_db::session();
    let idea = need_edit(&session, &idea_id).await?;
    if workspace::IDEA_CLOSED_STAGES.contains(&idea.stage.as_str()) {
        let message = "The idea is closed: reopen it to change its files";
        return Err(fail(409, "idea_closed", message, &Map::new()));
    }
    let author = credited(&session, &idea, body.ai_member.as_deref()).await?;
    let saved =
        workspace::save_text(&session, &idea_id, &body.path, body.content, body.overwrite).await.map_err(|error| {
            match error {
                workspace::Error::Workspace(message) => fail(400, "bad_path", &message, &Map::new()),
                workspace::Error::Lookup(message) => fail(404, "not_found", &message, &Map::new()),
                workspace::Error::Db(error) => error.into(),
                workspace::Error::Io(error) => {
                    let why = match error.kind() {
                        std::io::ErrorKind::InvalidFilename => "the name is too long".to_string(),
                        _ => without_code(&error.to_string()),
                    };
                    fail(400, "not_saved", &format!("The file could not be written: {why}"), &Map::new())
                }
                workspace::Error::Other(message) => ApiError::internal(message),
            }
        })?;
    let (path, size) = match saved {
        SavedText::Written { path, size } => (path, size),
        SavedText::Exists { path } => {
            let mut extra = Map::new();
            extra.insert("path".into(), json!(path));
            return Err(fail(409, "file_exists", &format!("{path} already exists"), &extra));
        }
    };
    space::record_saved_file(&session, &idea_id, &path, &author, body.ai_member.is_some()).await.map_err(caught)?;
    events::publish("invalidate", &[]).await;
    Ok((StatusCode::CREATED, Json(json!({"path": path, "size": size}))))
}

/// Edit, re-kind or pin a log entry.
pub(super) async fn patch_log(
    Path((idea_id, entry_id)): Path<(String, String)>,
    Body(body): Body<LogPatch>,
) -> ApiResult<Json<Map<String, Value>>> {
    let session = kb_db::session();
    // pinning is open to anyone who may edit the idea
    let rewrites = body.body.is_some() || body.kind.is_some() || body.attachments.is_some();
    need_own_entry(&session, &idea_id, &entry_id, rewrites).await?;
    let changes = LogChanges {
        body: body.body.as_deref(),
        pinned: body.pinned,
        kind: body.kind.map(|k| k.as_str()),
        attachments: body.attachments.as_deref(),
    };
    let e = space::update_log_entry(&session, &idea_id, &entry_id, &changes).await.map_err(caught)?;
    events::publish("invalidate", &[]).await;
    Ok(Json(entry(&e)))
}

/// Delete a log entry.
pub(super) async fn del_log(Path((idea_id, entry_id)): Path<(String, String)>) -> ApiResult<StatusCode> {
    let session = kb_db::session();
    need_own_entry(&session, &idea_id, &entry_id, true).await?;
    space::delete_log_entry(&session, &idea_id, &entry_id, Some(&actor())).await.map_err(caught)?;
    events::publish("invalidate", &[]).await;
    Ok(StatusCode::NO_CONTENT)
}

/// "Use as evidence": a log entry becomes evidence for an assumption.
pub(super) async fn post_log_as_evidence(
    Path((idea_id, entry_id)): Path<(String, String)>,
    Body(body): Body<LogEvidenceBody>,
) -> ApiResult<Json<IdeaTicketRead>> {
    let session = kb_db::session();
    need_edit(&session, &idea_id).await?;
    let idea = space::log_entry_as_evidence(&session, &idea_id, &entry_id, &body.assumption_id, Some(&actor()))
        .await
        .map_err(caught)?;
    done(&session, &idea).await
}

// ── activity ───────────────────────────────────────────────────────────────

/// The query of `GET /{idea_id}/activity`.
#[derive(Debug, Deserialize)]
pub(super) struct ActivityQuery {
    #[serde(default)]
    filter: Option<ActivityFilter>,
}

/// Who changed what and when, newest first, with the counts the filters show.
pub(super) async fn get_activity(
    Path(idea_id): Path<String>,
    Query(query): Query<ActivityQuery>,
) -> ApiResult<Json<Map<String, Value>>> {
    let session = kb_db::session();
    let idea = space::get_or_raise(&session, &idea_id).await.map_err(caught)?;
    let items = space::activity(&idea, query.filter.map(|f| f.as_str())).map_err(caught)?;
    let mut counts = Map::new();
    for name in space::ACTIVITY_FILTERS {
        counts.insert(name.to_string(), json!(space::activity(&idea, Some(name)).map_err(caught)?.len()));
    }
    counts.insert("all".into(), json!(space::activity(&idea, None).map_err(caught)?.len()));
    let mut out = Map::new();
    out.insert("items".into(), Value::Array(items));
    out.insert("counts".into(), Value::Object(counts));
    Ok(Json(out))
}

// ── promote ────────────────────────────────────────────────────────────────

/// The query of `GET /{idea_id}/promote/preview`.
#[derive(Debug, Deserialize)]
pub(super) struct PreviewQuery {
    #[serde(default)]
    project_id: Option<String>,
}

/// What Promote would create. Nothing is written.
pub(super) async fn get_promote_preview(
    Path(idea_id): Path<String>,
    Query(query): Query<PreviewQuery>,
) -> ApiResult<Json<Map<String, Value>>> {
    let session = kb_db::session();
    let mut preview = idea_promote::preview(&session, &idea_id, query.project_id.as_deref()).await.map_err(caught)?;
    // the earlier ticket's status is not for people outside its project: they get its key only
    if let Some(Value::Object(existing)) = preview.get_mut("already_promoted_ticket")
        && let Some(id) = existing.get("id").and_then(Value::as_str)
        && let Some(found) = ticket::Entity::find_by_id(id).one(&session).await?
        && !is_in_project(&session, &found.project_id, &actor()).await?
    {
        existing.remove("status");
    }
    Ok(Json(preview))
}

/// Promote an idea: create the ticket (and sub-tickets) and make the idea Building. A person must press Create: an AI
/// member cannot promote.
pub(super) async fn post_promote(
    Path(idea_id): Path<String>,
    Body(body): Body<PromoteBody>,
) -> ApiResult<(StatusCode, Json<Map<String, Value>>)> {
    let session = kb_db::session();
    let idea = need_edit(&session, &idea_id).await?;
    let author = actor();
    let projects: Vec<&str> = [idea.project_id.as_deref(), body.project_id.as_deref()].into_iter().flatten().collect();
    if is_ai_actor(&session, &projects, &author).await? {
        let message = "Promote from an AI member is not allowed; a person must press Create.";
        return Err(fail(403, "ai_cannot_promote", message, &Map::new()));
    }
    let args = Promote {
        project_id: body.project_id.as_deref(),
        title: body.title.as_deref(),
        r#type: body.r#type.as_str(),
        priority: body.priority.as_str(),
        status: body.status.as_str(),
        description: body.description.as_deref(),
        sub_tickets: &body.sub_tickets,
        acknowledge_not_ready: body.acknowledge_not_ready,
        workspace: body.workspace.as_str(),
        second_ticket: body.second_ticket,
        author: Some(&author),
    };
    let (idea, ticket, children) = idea_promote::promote(&session, &idea_id, &args).await.map_err(caught)?;
    events::publish("invalidate", &[]).await;
    let mut out = Map::new();
    out.insert("idea".into(), to_value(&read(&session, &idea).await?)?);
    out.insert("ticket".into(), to_value(&TicketRead::from_ticket(ticket)?)?);
    let mut subs = Vec::new();
    for child in children {
        subs.push(to_value(&TicketRead::from_ticket(child)?)?);
    }
    out.insert("sub_tickets".into(), Value::Array(subs));
    Ok((StatusCode::CREATED, Json(out)))
}
