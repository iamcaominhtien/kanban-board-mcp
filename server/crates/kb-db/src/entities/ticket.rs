//! `ticket` (Python model `Ticket`). Generated from the Python model by `contract/gen_entities.py` (removed in 5.0.0, with the Python server); now edited by hand.

use sea_orm::ActiveValue::{NotSet, Set};
use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

use crate::float::Float;

/// Ticket with its checklists, comments, activity and relations stored as JSON (table).
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "ticket")]
pub struct Model {
    /// e.g. "IAM-1"
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: String,
    pub project_id: String,
    pub title: String,
    pub description: String,
    /// bug|feature|task|chore|story
    #[sea_orm(column_name = "type")]
    #[serde(rename = "type")]
    pub r#type: String,
    /// backlog|todo|in-progress|done
    pub status: String,
    /// low|medium|high|critical
    pub priority: String,
    #[sea_orm(column_type = "Double")]
    pub estimate: Option<Float>,
    /// ISO date string
    pub due_date: Option<String>,
    /// JSON array
    pub tags: String,
    pub parent_id: Option<String>,
    /// JSON array
    pub comments: String,
    /// JSON array
    pub acceptance_criteria: String,
    /// JSON: checklist of {id, text, done}
    pub sub_tasks: String,
    /// JSON array
    pub activity_log: String,
    /// JSON array
    pub work_log: String,
    /// JSON array
    pub test_cases: String,
    /// ISO date string
    pub start_date: Option<String>,
    pub wont_do_reason: Option<String>,
    pub created_by: Option<String>,
    pub assignee: Option<String>,
    /// JSON array of ticket IDs this ticket blocks
    pub blocks: String,
    pub blocked_by: String,
    pub block_done_if_acs_incomplete: bool,
    pub block_done_if_tcs_incomplete: bool,
    pub block_done_if_tester_incomplete: bool,
    /// JSON: list of {id, target_id, relation_type}
    pub links: String,
    pub branches: String,
    pub workspace_retention_days: Option<i32>,
    pub repo_path: Option<String>,
    /// Reopen fields
    pub reopen_count: i32,
    pub last_reopened_at: Option<String>,
    pub last_reopened_by: Option<String>,
    pub last_reopen_reason: Option<String>,
    pub reopen_history: String,
    /// Pending fields
    pub pending: bool,
    /// ticket | person | party
    pub pending_reason_type: Option<String>,
    pub pending_ticket_id: Option<String>,
    pub pending_member_id: Option<String>,
    pub pending_party: Option<String>,
    pub pending_note: Option<String>,
    pub pending_since: Option<String>,
    pub pending_by: Option<String>,
    /// Idea Space links: the idea this ticket was promoted from, and the assumption it tests.
    pub from_idea_id: Option<String>,
    pub tests_assumption_id: Option<String>,
    /// A sub-ticket's execution wave pinned by hand (TDP-1); None: computed from Blocked by (services/ticket_waves.py)
    pub wave_pin: Option<i32>,
    /// The member (a person or an AI) whose review the ticket waits for in Review: the card shows "Review requested —
    /// Name" (MainBoard, Review column; issue #269). Set by hand, or by the board from the workflow's reviewer
    pub review_requested_from: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}

/// A new row with the defaults of the Python model `Ticket`.
/// Set before saving: `id`, `project_id`, `title`.
pub fn new() -> ActiveModel {
    ActiveModel {
        id: NotSet,
        project_id: NotSet,
        title: NotSet,
        description: Set("".to_string()),
        r#type: Set("task".to_string()),
        status: Set("backlog".to_string()),
        priority: Set("medium".to_string()),
        estimate: Set(None),
        due_date: Set(None),
        tags: Set("[]".to_string()),
        parent_id: Set(None),
        comments: Set("[]".to_string()),
        acceptance_criteria: Set("[]".to_string()),
        sub_tasks: Set("[]".to_string()),
        activity_log: Set("[]".to_string()),
        work_log: Set("[]".to_string()),
        test_cases: Set("[]".to_string()),
        start_date: Set(None),
        wont_do_reason: Set(None),
        created_by: Set(None),
        assignee: Set(None),
        blocks: Set("[]".to_string()),
        blocked_by: Set("[]".to_string()),
        block_done_if_acs_incomplete: Set(false),
        block_done_if_tcs_incomplete: Set(false),
        block_done_if_tester_incomplete: Set(false),
        links: Set("[]".to_string()),
        branches: Set("[]".to_string()),
        workspace_retention_days: Set(None),
        repo_path: Set(None),
        reopen_count: Set(0),
        last_reopened_at: Set(None),
        last_reopened_by: Set(None),
        last_reopen_reason: Set(None),
        reopen_history: Set("[]".to_string()),
        pending: Set(false),
        pending_reason_type: Set(None),
        pending_ticket_id: Set(None),
        pending_member_id: Set(None),
        pending_party: Set(None),
        pending_note: Set(None),
        pending_since: Set(None),
        pending_by: Set(None),
        from_idea_id: Set(None),
        tests_assumption_id: Set(None),
        wave_pin: Set(None),
        review_requested_from: Set(None),
        created_at: Set(kb_base::time::now_iso()),
        updated_at: Set(kb_base::time::now_iso()),
    }
}
