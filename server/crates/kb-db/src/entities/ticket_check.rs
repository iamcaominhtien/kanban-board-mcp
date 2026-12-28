//! `ticket_check`: what the board saw when it ran a project's test, lint and build commands on a ticket's commit
//! (issue #493).

use sea_orm::ActiveValue::{NotSet, Set};
use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

/// One command of one check of a ticket (table). The three rows of a check share `batch`.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "ticket_check")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: String,
    pub ticket_id: String,
    /// the check this row is part of
    pub batch: String,
    /// the full id of the commit the commands run on; `None` while the check waits for a run of the team
    pub commit: Option<String>,
    /// test | lint | build
    pub kind: String,
    pub command: String,
    /// queued | running | passed | failed | could_not_run | skipped | cancelled
    pub state: String,
    pub exit_code: Option<i32>,
    /// the end of the output: at most 200 lines and 64 KB
    pub tail: String,
    /// the process of the command, to stop it after the board was closed
    pub pid: Option<i32>,
    /// when that process started (seconds since 1970): a process id is used again, so both are compared
    pub pid_started_at: Option<i64>,
    pub started_at: Option<String>,
    pub ended_at: Option<String>,
    /// the name of the person who pressed the button
    pub asked_by: String,
    /// JSON: why the row is skipped, cancelled or failed beyond its exit code; empty when there is nothing to add
    pub reason: String,
    pub created_at: String,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}

/// A new row, queued, with nothing run yet.
/// Set before saving: `id`, `ticket_id`, `batch`, `kind`, `command`, `asked_by`.
pub fn new() -> ActiveModel {
    ActiveModel {
        id: NotSet,
        ticket_id: NotSet,
        batch: NotSet,
        commit: Set(None),
        kind: NotSet,
        command: NotSet,
        state: Set("queued".to_string()),
        exit_code: Set(None),
        tail: Set(String::new()),
        pid: Set(None),
        pid_started_at: Set(None),
        started_at: Set(None),
        ended_at: Set(None),
        asked_by: NotSet,
        reason: Set(String::new()),
        created_at: Set(kb_base::time::now_iso()),
    }
}
