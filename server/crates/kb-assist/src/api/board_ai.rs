//! The routes of what Board AI changes and suggests (issue #536): the list, and Yes, No and Undo. Only a person who
//! may change the project answers; a run of an AI team never does.

use axum::Json;
use kb_ai::guard;
use kb_base::error::{OptionalBody, Path, Query};
use kb_base::{ApiError, Routes};
use kb_db::Session;
use kb_db::entities::project;
use kb_db::sea_orm::EntityTrait;
use kb_doctext::docs_access;
use serde::Deserialize;
use serde_json::{Value, json};

use super::{Failure, Res, by};
use crate::assistant::errors::AssistError;
use crate::assistant::tidy::{self, Failed, view};

/// What somebody who only reads, or an AI, is told.
const READ_ONLY: &str = "You can read this project, not change it. A member who can change it answers here.";
/// What a run of an AI team is told.
const A_PERSON: &str = "Only a person can answer Board AI.";

/// The routes of the list and the answers.
pub fn routes() -> Routes {
    Routes::new()
        .get("/projects/{project_id}/board-ai/actions", get_actions)
        .post("/board-ai/actions/{action_id}/yes", post_yes)
        .post("/board-ai/actions/{action_id}/no", post_no)
        .post("/board-ai/actions/{action_id}/undo", post_undo)
}

/// Whether the person asking may change what is in the project.
///
/// # Errors
///
/// When the database fails.
pub(crate) async fn may_change(session: &Session, project_id: &str) -> Res<bool> {
    if guard::current().is_some() {
        return Ok(false);
    }
    let actor = by();
    let members = docs_access::members_of(session, project_id).await?;
    let viewer = docs_access::has_access(&members, &actor) && docs_access::role_in(&members, &actor) == "viewer";
    Ok(!viewer)
}

/// 403 unless [`may_change`].
///
/// # Errors
///
/// 403 with the sentence for the person or the AI that asked.
pub(crate) async fn refuse_unless_may_change(session: &Session, project_id: &str) -> Res<()> {
    if may_change(session, project_id).await? {
        return Ok(());
    }
    let why = if guard::current().is_some() { A_PERSON } else { READ_ONLY };
    Err(Failure::Api(ApiError::forbidden(why)))
}

#[derive(Debug, Deserialize)]
struct ListQuery {
    state: Option<String>,
}

/// What Board AI changed and suggests in a project.
async fn get_actions(Path(project_id): Path<String>, Query(query): Query<ListQuery>) -> Res<Json<Value>> {
    let session = kb_db::session();
    if project::Entity::find_by_id(project_id.as_str()).one(&session).await?.is_none() {
        return Err(super::assist_error(&AssistError::new("not_found", "Project not found.")));
    }
    let wanted = query.state.as_deref().filter(|s| !s.is_empty());
    let (total, items) = view::list(&session, &project_id, wanted).await?;
    let can_change = may_change(&session, &project_id).await?;
    Ok(Json(json!({"total": total, "items": items, "can_change": can_change})))
}

fn failed(err: Failed) -> Failure {
    match err {
        Failed::Taken(body) => Failure::Api(ApiError::code(409, body)),
        Failed::Api(err) => Failure::Api(err),
    }
}

/// The row's project, when the one who asks may answer for it.
async fn answering(action_id: &str) -> Res<()> {
    let row = tidy::row(action_id).await?;
    refuse_unless_may_change(&kb_db::session(), &row.project_id).await
}

#[derive(Debug, Default, Deserialize)]
struct YesBody {
    /// "Always do this": then set the kind to "Does it".
    #[serde(default)]
    always: bool,
}

/// Yes: makes the change as the person who clicked.
async fn post_yes(Path(action_id): Path<String>, OptionalBody(body): OptionalBody<YesBody>) -> Res<Json<Value>> {
    answering(&action_id).await?;
    let row = tidy::yes(&action_id, &by(), body.unwrap_or_default().always).await.map_err(failed)?;
    Ok(Json(view::one(&kb_db::session(), &row).await?))
}

/// No: the ticket stays as it is.
async fn post_no(Path(action_id): Path<String>) -> Res<Json<Value>> {
    answering(&action_id).await?;
    let row = tidy::no(&action_id, &by()).await.map_err(failed)?;
    Ok(Json(view::one(&kb_db::session(), &row).await?))
}

/// Undo: takes a change back. `learned` names the kind that went back to "Asks me" by this.
async fn post_undo(Path(action_id): Path<String>) -> Res<Json<Value>> {
    answering(&action_id).await?;
    let (row, learned) = tidy::undo(&action_id, &by()).await.map_err(failed)?;
    let action = view::one(&kb_db::session(), &row).await?;
    Ok(Json(json!({"action": action, "learned": learned.map(|kind| kind.word())})))
}
