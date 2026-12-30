//! One entry in the log of the AIs for each MCP call that changes, creates or deletes a ticket or a Docs page: who,
//! what kind of change and which fields, never the text itself; of a short field also what it was and what it is now.
//! A call that only reads writes nothing.

use std::collections::BTreeSet;
use std::future::Future;
use std::sync::{Arc, Mutex, PoisonError};

use kb_ai::audit::{self, Entry};
use kb_base::{activity, ctx};
use kb_db::entities::{canvas, diagram, docs_page, idea_ticket, member, sketch, ticket};
use kb_db::sea_orm::{DbErr, EntityTrait};
use serde_json::{Map, Value, json};

use crate::common::{ToolResult, async_session};
use crate::tools::docs::watch::page_of_comment_call;

/// Tables whose writes are a change of a ticket.
const TICKET_TABLES: [&str; 4] = ["ticket", "idea_ticket", "review_finding", "ticket_check"];
/// Tables whose writes are a change of a Docs page (its text, its comments, what is drawn on it).
const PAGE_TABLES: [&str; 15] = [
    "docs_page",
    "docs_version",
    "docs_comment",
    "docs_comment_thread",
    "docs_suggestion",
    "docs_highlight",
    "docs_public_link",
    "canvas",
    "canvas_version",
    "canvas_comment",
    "canvas_thread",
    "canvas_proposal",
    "diagram",
    "diagram_version",
    "sketch",
];
/// The arguments that say which thing or which operation, or how to answer: they are not fields that were written.
const SELECTORS: [&str; 15] = [
    "action",
    "item",
    "ticket_id",
    "page_id",
    "project_id",
    "canvas_id",
    "diagram_id",
    "sketch_id",
    "thread_id",
    "comment_id",
    "owner_kind",
    "owner_id",
    "author",
    "base_version",
    "response",
];
/// The arguments that carry what a drawing or a file holds: one field to a reader.
const CONTENT: [&str; 4] = ["path", "data", "svg_path", "source_path"];
/// The arguments that name the thing a call is about, in the order they are looked at.
const TARGETS: [&str; 5] = ["ticket_id", "canvas_id", "diagram_id", "sketch_id", "page_id"];

#[derive(Default)]
struct Wrote {
    tables: BTreeSet<String>,
    /// The run the writes were made for, as the guard set it at the time.
    ai: Option<Value>,
}

/// What the call being handled has written so far.
#[derive(Clone, Default)]
struct Seen(Arc<Mutex<Wrote>>);

/// Notes the tables of a commit of the call being handled, if one is.
pub(crate) fn note(tables: &BTreeSet<String>) {
    let Some(Seen(wrote)) = ctx::get::<Seen>() else { return };
    let mut wrote = wrote.lock().unwrap_or_else(PoisonError::into_inner);
    wrote.tables.extend(tables.iter().cloned());
    if wrote.ai.is_none() {
        wrote.ai = activity::current_ai();
    }
}

/// The thing a call is about, and the project it belongs to.
struct Found {
    project_id: String,
    target: Option<String>,
}

fn text<'a>(map: &'a Map<String, Value>, name: &str) -> Option<&'a str> {
    map.get(name).and_then(Value::as_str).filter(|v| !v.is_empty())
}

/// Whether the call removes a whole ticket or page: its row may be gone afterwards.
fn deletes(tool: &str, arguments: &Map<String, Value>) -> bool {
    let action = text(arguments, "action").unwrap_or_default();
    tool.starts_with("delete_")
        || (tool == "manage_ticket" && action == "delete")
        || (tool == "docs_write" && matches!(action, "delete" | "diagram_delete" | "canvas_delete"))
}

fn creates(tool: &str, arguments: &Map<String, Value>) -> bool {
    let action = text(arguments, "action").unwrap_or_default();
    tool.starts_with("create_")
        || (tool == "manage_ticket" && action == "create")
        || (tool == "docs_write"
            && matches!(
                action,
                "create" | "duplicate" | "import" | "diagram_create" | "sketch_create" | "canvas_create"
            ))
}

/// The names of what was written: the arguments given, without the ones that only say which thing.
fn fields(arguments: &Map<String, Value>) -> Vec<String> {
    let mut names = BTreeSet::new();
    for (name, value) in arguments {
        match value {
            Value::Null => {}
            Value::Array(items) if name == "items" => {
                let inner = items.iter().filter_map(Value::as_object).flat_map(Map::keys);
                names.extend(inner.filter(|k| !SELECTORS.contains(&k.as_str())).cloned());
            }
            Value::Object(inner) if name == "fields" => names.extend(inner.keys().cloned()),
            _ if SELECTORS.contains(&name.as_str()) => {}
            _ if CONTENT.contains(&name.as_str()) => {
                names.insert("content".to_string());
            }
            _ => {
                names.insert(name.clone());
            }
        }
    }
    names.into_iter().collect()
}

/// The project of the thing with this id, whichever kind it is.
async fn project_of(id: &str) -> Result<Option<String>, DbErr> {
    let session = async_session();
    if let Some(row) = ticket::Entity::find_by_id(id).one(&session).await? {
        return Ok(Some(row.project_id));
    }
    if let Some(row) = docs_page::Entity::find_by_id(id).one(&session).await? {
        return Ok(Some(row.project_id));
    }
    if let Some(row) = idea_ticket::Entity::find_by_id(id).one(&session).await? {
        return Ok(row.project_id);
    }
    if let Some(row) = diagram::Entity::find_by_id(id).one(&session).await? {
        return Ok(Some(row.project_id));
    }
    if let Some(row) = sketch::Entity::find_by_id(id).one(&session).await? {
        return Ok(row.project_id);
    }
    let Some(row) = canvas::Entity::find_by_id(id).one(&session).await? else { return Ok(None) };
    match (row.project_id, row.page_id) {
        (Some(project), _) => Ok(Some(project)),
        (None, Some(page)) => Ok(docs_page::Entity::find_by_id(page).one(&session).await?.map(|p| p.project_id)),
        (None, None) => Ok(None),
    }
}

async fn looked_up(id: &str) -> Option<String> {
    project_of(id).await.unwrap_or_else(|err| {
        tracing::warn!("The project of {id} could not be read for the log: {err}");
        None
    })
}

/// The thing the arguments, else the result, name. `page` is the one of the comment the call is about.
async fn find(arguments: &Map<String, Value>, page: Option<&str>, result: Option<&Value>) -> Option<Found> {
    let result = result.and_then(Value::as_object);
    let imported = || result?.get("created")?.get(0)?.get("page_id")?.as_str();
    let target = TARGETS
        .iter()
        .find_map(|name| text(arguments, name))
        .or(page)
        .or_else(|| result.and_then(|r| text(r, "id").or_else(|| text(r, "page_id"))))
        .or_else(imported)
        .map(str::to_string);
    let mut project_id = match &target {
        Some(id) => looked_up(id).await,
        None => None,
    };
    // a drawing of a ticket or a page may not say its project itself
    if project_id.is_none()
        && let Some(owner) = text(arguments, "owner_id")
    {
        project_id = looked_up(owner).await;
    }
    let project_id = project_id.or_else(|| {
        text(arguments, "project_id").or_else(|| result.and_then(|r| text(r, "project_id"))).map(str::to_string)
    })?;
    Some(Found { project_id, target })
}

fn action_of(tool: &str, arguments: &Map<String, Value>, tables: &BTreeSet<String>) -> Option<&'static str> {
    let written = |of: &[&str]| of.iter().any(|t| tables.contains(*t));
    let (ticket, page) = (written(&TICKET_TABLES), written(&PAGE_TABLES));
    if !ticket && !page {
        return None;
    }
    let about_page = page && (tool == "docs_write" || !ticket);
    let kind = if creates(tool, arguments) {
        0
    } else if deletes(tool, arguments) {
        2
    } else {
        1
    };
    let names = if about_page {
        [audit::PAGE_CREATED, audit::PAGE_CHANGED, audit::PAGE_DELETED]
    } else {
        [audit::TICKET_CREATED, audit::TICKET_CHANGED, audit::TICKET_DELETED]
    };
    Some(names[kind])
}

/// The ticket a call is about to change, as it is now. Nothing for a call that creates or deletes one.
async fn as_it_is(tool: &str, arguments: &Map<String, Value>) -> Option<ticket::Model> {
    let id = text(arguments, "ticket_id").filter(|_| !creates(tool, arguments) && !deletes(tool, arguments))?;
    ticket::Entity::find_by_id(id).one(&async_session()).await.unwrap_or_else(|err| {
        tracing::warn!("Ticket {id} could not be read for the log: {err}");
        None
    })
}

/// A person or a team as a reader knows them; the id where it has no name any more.
async fn name_of(id: Option<&String>) -> Value {
    let Some(id) = id else { return Value::Null };
    let row = member::Entity::find_by_id(id).one(&async_session()).await.ok().flatten();
    Value::from(row.map_or_else(|| id.clone(), |m| m.name))
}

fn tag_words(stored: &str) -> Value {
    let tags: Vec<String> = serde_json::from_str(stored).unwrap_or_default();
    if tags.is_empty() { Value::Null } else { Value::from(tags.join(", ")) }
}

/// What the short fields the call wrote were before it and are now, for those that did change.
async fn changes(arguments: &Map<String, Value>, was: &ticket::Model) -> Vec<Value> {
    let Ok(Some(is)) = ticket::Entity::find_by_id(&was.id).one(&async_session()).await else { return Vec::new() };
    let written = fields(arguments);
    let mut out = Vec::new();
    for name in ["status", "priority", "start_date", "due_date", "assignee", "tags"] {
        if !written.iter().any(|f| f == name) {
            continue;
        }
        let (old, new) = match name {
            "status" => (Value::from(was.status.clone()), Value::from(is.status.clone())),
            "priority" => (Value::from(was.priority.clone()), Value::from(is.priority.clone())),
            "start_date" => (Value::from(was.start_date.clone()), Value::from(is.start_date.clone())),
            "due_date" => (Value::from(was.due_date.clone()), Value::from(is.due_date.clone())),
            "assignee" => (name_of(was.assignee.as_ref()).await, name_of(is.assignee.as_ref()).await),
            _ => (tag_words(&was.tags), tag_words(&is.tags)),
        };
        if old != new {
            out.push(json!({"field": name, "old": old, "new": new}));
        }
    }
    out
}

fn entry(tool: &str, arguments: &Map<String, Value>, ai: Option<Value>, target: Option<String>) -> Entry {
    let ai = ai.as_ref().and_then(Value::as_object);
    let of_run = |name: &str| ai.and_then(|a| text(a, name)).map(str::to_string);
    let mut detail = Map::new();
    detail.insert("tool".into(), Value::from(tool));
    for selector in ["action", "item"] {
        if let Some(value) = text(arguments, selector) {
            detail.insert(selector.into(), Value::from(value));
        }
    }
    detail.insert("fields".into(), Value::from(fields(arguments)));
    Entry {
        member_id: of_run("member_id"),
        member_name: of_run("member_name")
            .or_else(activity::current_client)
            .unwrap_or_else(|| activity::AGENT_ACTOR.to_string()),
        on_behalf_of: of_run("on_behalf_of"),
        run_id: of_run("run_id"),
        target,
        detail,
    }
}

/// Runs a tool call and, when it wrote a ticket or a Docs page, adds its one entry to the log.
///
/// The entry is written after the call's own commits, and a log that cannot be written never fails the call.
pub(crate) async fn logged<F>(tool: &str, arguments: &Map<String, Value>, run: F) -> ToolResult
where
    F: Future<Output = ToolResult>,
{
    let page = if tool == "docs_write" { page_of_comment_call(arguments).await } else { None };
    let before = if deletes(tool, arguments) { find(arguments, page.as_deref(), None).await } else { None };
    let was = as_it_is(tool, arguments).await;
    let seen = Seen::default();
    let token = ctx::set(seen.clone());
    let result = run.await;
    ctx::reset(token);
    let Wrote { tables, ai } = std::mem::take(&mut *seen.0.lock().unwrap_or_else(PoisonError::into_inner));
    let Some(action) = action_of(tool, arguments, &tables) else { return result };
    let found = match before {
        Some(found) => Some(found),
        None => find(arguments, page.as_deref(), result.as_ref().ok()).await,
    };
    match found {
        Some(found) => {
            let mut entry = entry(tool, arguments, ai, found.target);
            if let Some(was) = was.filter(|_| action == audit::TICKET_CHANGED) {
                let changes = changes(arguments, &was).await;
                if !changes.is_empty() {
                    entry.detail.insert("changes".into(), Value::Array(changes));
                }
            }
            audit::record(&found.project_id, action, "done", entry).await;
        }
        None => tracing::warn!("The log entry '{action}' of {tool} was not written: its project is not known"),
    }
    result
}
