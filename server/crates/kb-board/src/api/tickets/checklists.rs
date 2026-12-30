//! `api/tickets.py`, lines 677-780: acceptance criteria and sub-tasks (checklist items).

use axum::Json;
use kb_base::error::{Body, Path};
use kb_base::{ApiError, ApiResult, Routes};
use serde::Deserialize;
use serde_json::Value;

use super::{bad_request, changed, uncaught};
use crate::schemas::TicketRead;
use crate::tickets::{
    CheckStatus, DECLINE_REFUSED, FindingChange, FindingState, NewResult, add_acceptance_criterion, add_sub_task,
    clean_commit, delete_acceptance_criterion, delete_sub_task, get_ticket, list_findings, record_criterion_result,
    toggle_acceptance_criterion, toggle_sub_task, update_acceptance_criterion, update_finding,
};

/// The routes of this part.
pub(super) fn routes() -> Routes {
    Routes::new()
        .post("/tickets/{ticket_id}/acceptance-criteria", post_ac)
        .patch("/tickets/{ticket_id}/acceptance-criteria/{criterion_id}/toggle", toggle_ac)
        .patch("/tickets/{ticket_id}/acceptance-criteria/{criterion_id}", patch_ac)
        .delete("/tickets/{ticket_id}/acceptance-criteria/{criterion_id}", del_ac)
        .post("/tickets/{ticket_id}/criteria/{criterion_id}/result", post_result)
        .get("/tickets/{ticket_id}/findings", get_findings)
        .patch("/tickets/{ticket_id}/findings/{finding_id}", patch_finding)
        .post("/tickets/{ticket_id}/sub-tasks", post_sub_task)
        .patch("/tickets/{ticket_id}/sub-tasks/{sub_task_id}/toggle", toggle_sub_task_route)
        .delete("/tickets/{ticket_id}/sub-tasks/{sub_task_id}", del_sub_task)
}

// ---------------------------------------------------------------------------
// Acceptance criteria
// ---------------------------------------------------------------------------

/// Request body to add an acceptance criterion.
#[derive(Debug, Deserialize)]
struct ACBody {
    text: String,
    check: Option<String>,
}

/// Request body to change a criterion: what is left out stays, so a client that sends only `text` and `done` keeps the
/// check and the result.
#[derive(Debug, Deserialize)]
struct ACPatchBody {
    text: Option<String>,
    check: Option<String>,
    done: Option<bool>,
}

/// Request body to record a result.
#[derive(Debug, Deserialize)]
struct ResultBody {
    status: String,
    note: Option<String>,
    commit: Option<String>,
}

/// Request body to change a finding.
#[derive(Debug, Deserialize)]
struct FindingBody {
    state: String,
}

/// Add an acceptance criterion.
async fn post_ac(Path(ticket_id): Path<String>, Body(body): Body<ACBody>) -> ApiResult<Json<TicketRead>> {
    let session = kb_db::session();
    let ticket =
        add_acceptance_criterion(&session, &ticket_id, &body.text, body.check.as_deref()).await.map_err(bad_request)?;
    changed(ticket).await
}

/// Toggle an acceptance criterion.
async fn toggle_ac(Path((ticket_id, criterion_id)): Path<(String, String)>) -> ApiResult<Json<TicketRead>> {
    let session = kb_db::session();
    let ticket = toggle_acceptance_criterion(&session, &ticket_id, &criterion_id).await.map_err(uncaught)?;
    changed(ticket).await
}

/// Change the words or the check of a criterion.
async fn patch_ac(
    Path((ticket_id, criterion_id)): Path<(String, String)>,
    Body(body): Body<ACPatchBody>,
) -> ApiResult<Json<TicketRead>> {
    let session = kb_db::session();
    let ticket = update_acceptance_criterion(
        &session,
        &ticket_id,
        &criterion_id,
        body.text.as_deref(),
        body.check.as_deref(),
        body.done,
    )
    .await
    .map_err(bad_request)?;
    changed(ticket).await
}

/// Record how the check of a criterion ended; answers with the criterion.
async fn post_result(
    Path((ticket_id, criterion_id)): Path<(String, String)>,
    Body(body): Body<ResultBody>,
) -> ApiResult<Json<Value>> {
    let status = CheckStatus::parse(&body.status).map_err(ApiError::unprocessable)?;
    clean_commit(body.commit.as_deref()).map_err(ApiError::unprocessable)?;
    let session = kb_db::session();
    let new = NewResult { status, note: body.note.as_deref(), commit: body.commit.as_deref() };
    let recorded = record_criterion_result(&session, &ticket_id, &criterion_id, new).await.map_err(uncaught)?;
    let Some(recorded) = recorded else {
        return Err(ApiError::not_found("Ticket or acceptance criterion not found"));
    };
    let _ = changed(Some(recorded.ticket)).await?;
    Ok(Json(recorded.criterion))
}

/// The findings of a ticket.
async fn get_findings(Path(ticket_id): Path<String>) -> ApiResult<Json<Vec<Value>>> {
    let session = kb_db::session();
    let findings = list_findings(&session, &ticket_id).await.map_err(uncaught)?;
    findings.map(Json).ok_or_else(|| ApiError::not_found("Ticket not found"))
}

/// A person (never a run that declines a must-fix one) changes a finding.
async fn patch_finding(
    Path((ticket_id, finding_id)): Path<(String, String)>,
    Body(body): Body<FindingBody>,
) -> ApiResult<Json<Value>> {
    let state = FindingState::parse(&body.state).map_err(ApiError::unprocessable)?;
    let session = kb_db::session();
    match update_finding(&session, &ticket_id, &finding_id, state).await.map_err(uncaught)? {
        FindingChange::Done(finding) => {
            let ticket = get_ticket(&session, &ticket_id).await?;
            let _ = changed(ticket).await?;
            Ok(Json(finding))
        }
        FindingChange::Missing => Err(ApiError::not_found("Ticket or finding not found")),
        FindingChange::Forbidden => Err(ApiError::forbidden(DECLINE_REFUSED)),
    }
}

/// Delete an acceptance criterion.
async fn del_ac(Path((ticket_id, criterion_id)): Path<(String, String)>) -> ApiResult<Json<TicketRead>> {
    let session = kb_db::session();
    let ticket = delete_acceptance_criterion(&session, &ticket_id, &criterion_id).await.map_err(uncaught)?;
    changed(ticket).await
}

// ---------------------------------------------------------------------------
// Sub-tasks (checklist items)
// ---------------------------------------------------------------------------

/// Request body to add a sub-task.
#[derive(Debug, Deserialize)]
struct SubTaskBody {
    text: String,
}

/// Add a sub-task.
async fn post_sub_task(Path(ticket_id): Path<String>, Body(body): Body<SubTaskBody>) -> ApiResult<Json<TicketRead>> {
    let session = kb_db::session();
    let ticket = add_sub_task(&session, &ticket_id, &body.text).await.map_err(bad_request)?;
    changed(ticket).await
}

/// Toggle a sub-task.
async fn toggle_sub_task_route(Path((ticket_id, sub_task_id)): Path<(String, String)>) -> ApiResult<Json<TicketRead>> {
    let session = kb_db::session();
    let ticket = toggle_sub_task(&session, &ticket_id, &sub_task_id).await.map_err(uncaught)?;
    changed(ticket).await
}

/// Delete a sub-task.
async fn del_sub_task(Path((ticket_id, sub_task_id)): Path<(String, String)>) -> ApiResult<Json<TicketRead>> {
    let session = kb_db::session();
    let ticket = delete_sub_task(&session, &ticket_id, &sub_task_id).await.map_err(uncaught)?;
    changed(ticket).await
}
