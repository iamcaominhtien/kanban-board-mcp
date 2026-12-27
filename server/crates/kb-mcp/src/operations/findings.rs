//! The findings of a review on a ticket.

use kb_board::tickets as svc;
use serde_json::json;

use crate::common::{ToolError, ToolResult, async_session, missing_ticket, notify_on_success};

/// Record something a review found. Returns `{finding}`.
pub async fn add_finding(ticket_id: &str, text: &str, must_fix: bool) -> ToolResult {
    notify_on_success(async move {
        let session = async_session();
        let finding = svc::add_finding(&session, ticket_id, text, must_fix).await.map_err(ToolError::from)?;
        finding.map(|finding| json!({"finding": finding})).ok_or_else(|| missing_ticket(ticket_id))
    })
    .await
}

/// The findings of a ticket, open ones first. Returns `{findings}`.
pub async fn list_findings(ticket_id: &str) -> ToolResult {
    let session = async_session();
    let findings = svc::list_findings(&session, ticket_id).await.map_err(ToolError::from)?;
    findings.map(|findings| json!({"findings": findings})).ok_or_else(|| missing_ticket(ticket_id))
}

/// Change where a finding stands. Returns `{finding}`.
pub async fn update_finding(ticket_id: &str, finding_id: &str, state: &str) -> ToolResult {
    let state = svc::FindingState::parse(state).map_err(ToolError::Value)?;
    notify_on_success(async move {
        let session = async_session();
        match svc::update_finding(&session, ticket_id, finding_id, state).await.map_err(ToolError::from)? {
            svc::FindingChange::Done(finding) => Ok(json!({"finding": finding})),
            svc::FindingChange::Missing => {
                Err(ToolError::Value(format!("Finding '{finding_id}' not found on {ticket_id}; see action 'list'.")))
            }
            svc::FindingChange::Forbidden => Err(ToolError::Value(svc::DECLINE_REFUSED.to_string())),
        }
    })
    .await
}
