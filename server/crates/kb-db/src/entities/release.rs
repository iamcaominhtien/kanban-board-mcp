//! `release`: what a ticket of type `release` holds beyond a ticket: its version, its branch and how far it is
//! (issue #494).

use sea_orm::ActiveValue::{NotSet, Set};
use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

/// One release (table). It is open until `state` is `released` or `closed`.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "release")]
pub struct Model {
    /// the ticket of type `release` this row belongs to
    #[sea_orm(primary_key, auto_increment = false)]
    pub ticket_id: String,
    pub project_id: String,
    pub version: String,
    /// `release/<version>`; made at the first Approve
    pub branch: String,
    /// the branch it started from; empty before the first Approve
    pub base_branch: String,
    /// draft | running | paused | ready | handed_over | released | closed
    pub state: String,
    /// JSON: why it is paused or closed (`code`, `by`, `text`); empty when there is nothing to say
    pub pause_reason: String,
    pub approved_by: Option<String>,
    pub approved_at: Option<String>,
    pub pr_number: Option<i32>,
    pub pr_url: Option<String>,
    pub created_at: String,
    /// JSON: the goal page (`kb_board::tickets::goal`); `None` while nobody wrote a part of it
    pub goal: Option<String>,
    /// JSON: what the PM said and the points it cannot decide
    pub points: Option<String>,
    /// JSON: the last pass over the whole app, the pictures seen and what became of Go; `None` before the first pass
    pub last_look: Option<String>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}

/// A new release: a draft, with no branch made yet.
/// Set before saving: `ticket_id`, `project_id`, `version`, `branch`.
pub fn new() -> ActiveModel {
    ActiveModel {
        ticket_id: NotSet,
        project_id: NotSet,
        version: NotSet,
        branch: NotSet,
        base_branch: Set(String::new()),
        state: Set("draft".to_string()),
        pause_reason: Set(String::new()),
        approved_by: Set(None),
        approved_at: Set(None),
        pr_number: Set(None),
        pr_url: Set(None),
        created_at: Set(kb_base::time::now_iso()),
        goal: Set(None),
        points: Set(None),
        last_look: Set(None),
    }
}
