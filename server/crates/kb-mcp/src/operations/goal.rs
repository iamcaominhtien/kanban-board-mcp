//! The goal page of a release, for an AI (issue #495): the team's PM reads the owner's words and writes the page and
//! the points it cannot decide.

use kb_board::tickets::goal::{self as svc, Draft, GoalError};
use serde_json::{Map, Value, json};

use crate::common::{ToolError, ToolResult};

impl From<GoalError> for ToolError {
    fn from(err: GoalError) -> Self {
        match err {
            GoalError::Db(err) => err.into(),
            GoalError::NotFound(text)
            | GoalError::Forbidden(text)
            | GoalError::Refused(text)
            | GoalError::Invalid(text) => ToolError::Value(text),
        }
    }
}

/// The page of the draft release `ticket_id` as it is kept: `{goal, done_when_by_owner, done_when_removed, said, points}`.
async fn page(ticket_id: &str) -> Result<Value, ToolError> {
    let session = kb_db::session();
    let row = kb_board::tickets::releases::release_of(&session, ticket_id).await?;
    let Some(row) = row else {
        return Err(ToolError::Value(format!("{ticket_id} is not a release, and only a release has a goal page.")));
    };
    if row.state != "draft" {
        return Err(ToolError::Value(svc::NOT_FOR_AI.to_string()));
    }
    Ok(json_of(&row))
}

fn json_of(row: &kb_db::entities::release::Model) -> Value {
    let (goal, points) = svc::page_of(row);
    json!({
        "goal": goal.fields(),
        "done_when_by_owner": goal.owners_lines(),
        "done_when_removed": goal.removed_lines(),
        "said": points.said,
        "points": points.points,
    })
}

async fn kept_page(ticket_id: &str) -> Result<Value, ToolError> {
    let session = kb_db::session();
    let row = kb_board::tickets::releases::release_of(&session, ticket_id).await?;
    row.map(|row| json_of(&row)).ok_or_else(|| ToolError::Value(format!("Release {ticket_id} not found")))
}

/// Read the goal page of a release that is still a draft.
pub async fn read_goal(ticket_id: &str) -> ToolResult {
    page(ticket_id).await
}

/// Write the goal page of a release that is still a draft. Fields and lines a person wrote are
/// kept, and the fields are named in `kept_as_written`; answered points stay.
pub async fn write_goal(
    ticket_id: &str,
    fields: Option<Map<String, Value>>,
    said: Option<String>,
    points: Option<Vec<Value>>,
) -> ToolResult {
    if fields.is_none() && said.is_none() && points.is_none() {
        return Err(ToolError::Value("Give goal, said or points: there is nothing to write.".to_string()));
    }
    // a ticket that is no release, or one that is approved, is refused before anything is looked at
    page(ticket_id).await?;
    let ai = kb_base::activity::current_ai();
    let text = |name: &str| ai.as_ref().and_then(|ai| ai.get(name)).and_then(Value::as_str).map(str::to_string);
    let by = text("member_name").unwrap_or_else(kb_base::activity::current_actor);
    let draft = Draft { fields: fields.unwrap_or_default(), said, points };
    let kept = svc::write_by_ai(ticket_id, draft, &by, text("run_id").as_deref()).await?;
    // read back without the draft check: an approval in between does not undo what was written
    let mut out = kept_page(ticket_id).await?;
    out["kept_as_written"] = json!(kept);
    Ok(out)
}
