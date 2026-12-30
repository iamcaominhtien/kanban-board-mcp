//! The routes of the log of what every AI did: a page of entries, one entry with what was around it, and the list
//! of actions that may be written. Read only; the same people may read them as the project's other AI pages.

use axum::Json;
use kb_ai::audit::{self, Filters};
use kb_ai::audit_log::{self, Ending};
use kb_base::error::{Path, Query};
use kb_base::{ApiError, ApiResult, Routes, time};
use kb_db::Session;
use kb_db::entities::{ai_audit, board_action, member, project, ticket};
use kb_db::sea_orm::EntityTrait;
use kb_doctext::docs_access;
use serde::Deserialize;
use serde_json::{Map, Value, json};

/// Entries of a page when the caller does not say.
const PAGE: u64 = 50;
/// The most a caller can ask for.
const PAGE_MAX: u64 = 200;
/// The value of `member` that means Board AI, which is not a member of the project.
const BOARD_AI: &str = "board-ai";

/// The routes of the log.
pub fn routes() -> Routes {
    Routes::new()
        .get("/projects/{project_id}/ai/log", get_log)
        .get("/ai/log/{entry_id}", get_entry)
        .get("/ai/log-actions", get_actions)
}

#[derive(Debug, Default, Deserialize)]
struct LogQuery {
    member: Option<String>,
    action: Option<String>,
    result: Option<String>,
    ticket: Option<String>,
    since: Option<String>,
    until: Option<String>,
    before: Option<i64>,
    limit: Option<u64>,
}

fn given(value: Option<&String>) -> Option<&str> {
    value.map(|v| v.trim()).filter(|v| !v.is_empty())
}

/// An instant of the query as the entries store it, so that the two compare as text.
fn instant(name: &str, value: Option<&String>) -> ApiResult<Option<String>> {
    let Some(value) = given(value) else { return Ok(None) };
    let parsed = time::parse_query_datetime(value)
        .ok_or_else(|| ApiError::unprocessable(format!("'{name}' is not a date and time.")))?;
    Ok(Some(time::iso(&parsed.utc())))
}

fn filters(query: &LogQuery) -> ApiResult<(Filters, Option<Ending>)> {
    let member = given(query.member.as_ref());
    let ending = given(query.result.as_ref())
        .map(|word| {
            Ending::of_word(word)
                .ok_or_else(|| ApiError::unprocessable("'result' is done, refused, failed, undone or at_work."))
        })
        .transpose()?;
    let filters = Filters {
        member_id: member.filter(|m| *m != BOARD_AI).map(str::to_string),
        board_ai: member == Some(BOARD_AI),
        actions: given(query.action.as_ref()).map(audit::actions_of).unwrap_or_default(),
        target: given(query.ticket.as_ref()).map(str::to_uppercase),
        since: instant("since", query.since.as_ref())?,
        until: instant("until", query.until.as_ref())?,
        ..Filters::default()
    };
    Ok((filters, ending))
}

async fn project_exists(session: &Session, project_id: &str) -> ApiResult<()> {
    match project::Entity::find_by_id(project_id).one(session).await? {
        Some(_) => Ok(()),
        None => Err(ApiError::not_found("Project not found.")),
    }
}

/// A page of the log, newest first, with the counts of everything the filters keep.
async fn get_log(Path(project_id): Path<String>, Query(query): Query<LogQuery>) -> ApiResult<Json<Value>> {
    let session = kb_db::session();
    project_exists(&session, &project_id).await?;
    let (filters, ending) = filters(&query)?;
    let limit = query.limit.unwrap_or(PAGE).clamp(1, PAGE_MAX);
    let before = query.before.filter(|b| *b > 0);
    let ((rows, more), counts) = tokio::try_join!(
        audit_log::page(&session, &project_id, &filters, ending, before, limit),
        audit_log::counts(&project_id, &filters, ending),
    )?;
    let next = if more { rows.last().map(|r| r.seq) } else { None };
    let entries = audit_log::describe(&session, &rows).await?;
    Ok(Json(json!({"entries": entries, "counts": counts, "next_before": next, "you": by()})))
}

/// The person asking, as their yes is stored.
fn by() -> String {
    let actor = kb_base::activity::current_actor();
    if actor.is_empty() { "user".to_string() } else { actor }
}

/// Whether the person asking may change what is in the project.
async fn may_change(session: &Session, project_id: &str) -> ApiResult<bool> {
    if kb_ai::guard::current().is_some() {
        return Ok(false);
    }
    let actor = by();
    let members = docs_access::members_of(session, project_id).await?;
    let viewer = docs_access::has_access(&members, &actor) && docs_access::role_in(&members, &actor) == "viewer";
    Ok(!viewer)
}

/// Whether an entry is a change of Board AI that was made and has an Undo. What a check-in did (an answer to a team,
/// a restart) cannot be taken back.
fn may_be_put_back(action: &str, result: &str) -> bool {
    action.starts_with("board_ai_")
        && !matches!(action, "board_ai_answer" | "board_ai_restart")
        && matches!(result, "done" | "approved")
}

/// Whether a change of Board AI can be taken back from its entry, and why not.
async fn undo_of(session: &Session, row: &ai_audit::Model) -> ApiResult<Map<String, Value>> {
    let mut out = Map::new();
    let detail = audit::loads_json(Some(&row.detail), None);
    let id = detail.get("action_id").and_then(Value::as_str).filter(|_| may_be_put_back(&row.action, &row.result));
    let Some(id) = id else { return Ok(out) };
    let Some(action) = board_action::Entity::find_by_id(id).one(session).await? else { return Ok(out) };
    let why = match action.state.as_str() {
        "done" if may_change(session, &row.project_id).await? => None,
        "done" => Some("no_right"),
        _ => Some("already_undone"),
    };
    out.insert("action_id".into(), json!(id));
    out.insert("can_undo".into(), json!(why.is_none()));
    out.insert("undo_why".into(), json!(why));
    Ok(out)
}

/// What the entry names that is not there any more: `member_gone` (a team that was removed) and `ticket_gone`.
async fn gone(session: &Session, row: &ai_audit::Model) -> ApiResult<Map<String, Value>> {
    let mut out = Map::new();
    if let Some(id) = row.member_id.as_deref().filter(|id| !id.is_empty()) {
        let found = member::Entity::find_by_id(id).one(session).await?;
        out.insert("member_gone".into(), json!(found.is_none_or(|m| m.kind == "ai_removed")));
    }
    if let Some(key) = row.target.as_deref().filter(|t| is_ticket_key(t)) {
        let found = ticket::Entity::find_by_id(key).one(session).await?;
        out.insert("ticket_gone".into(), json!(found.is_none()));
    }
    Ok(out)
}

/// `KAN-12`, not the id of a page or a team.
fn is_ticket_key(target: &str) -> bool {
    target.split_once('-').is_some_and(|(prefix, number)| {
        !prefix.is_empty()
            && prefix.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit())
            && !number.is_empty()
            && number.chars().all(|c| c.is_ascii_digit())
    })
}

/// One entry with why it happened and what was around it.
async fn get_entry(Path(entry_id): Path<String>) -> ApiResult<Json<Value>> {
    let session = kb_db::session();
    let row = ai_audit::Entity::find_by_id(entry_id.as_str())
        .one(&session)
        .await?
        .ok_or_else(|| ApiError::not_found("Entry not found."))?;
    project_exists(&session, &row.project_id).await?;
    let mut entry = audit_log::describe(&session, std::slice::from_ref(&row)).await?.pop().unwrap_or_default();
    entry.append(&mut undo_of(&session, &row).await?);
    entry.append(&mut gone(&session, &row).await?);
    // nothing can be put back on a ticket that is not there
    if entry.get("ticket_gone") == Some(&json!(true)) && entry.contains_key("can_undo") {
        entry.insert("can_undo".into(), json!(false));
    }
    let around = audit_log::around(&session, &row).await?;
    let around = audit_log::describe(&session, &around).await?;
    let trace = audit::trace(&session, &row).await?;
    Ok(Json(json!({"entry": entry, "around": around, "trace": trace, "you": by()})))
}

/// Every action that may be written, with its groups of the "What" filter.
async fn get_actions() -> Json<Value> {
    let actions: Vec<Value> =
        audit::ACTIONS.iter().map(|(name, groups)| json!({"name": name, "groups": groups})).collect();
    Json(json!({"actions": actions}))
}

#[cfg(test)]
mod tests {
    use super::may_be_put_back;

    #[test]
    fn only_a_made_change_that_can_be_taken_back_has_an_undo() {
        assert!(may_be_put_back("board_ai_tag", "approved"));
        assert!(!may_be_put_back("board_ai_tag", "refused"));
        assert!(!may_be_put_back("board_ai_answer", "approved"));
        assert!(!may_be_put_back("board_ai_restart", "done"));
        assert!(!may_be_put_back("run_finished", "done"));
    }
}
