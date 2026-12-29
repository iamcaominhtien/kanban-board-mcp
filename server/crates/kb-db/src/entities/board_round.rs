//! `board_round`: every look and full round of Board AI (table, issue #535).

use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

/// One round of one project. The id names the day or the due time, so two servers on one database make it once.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "board_round")]
pub struct Model {
    /// `full-<day>-<project>`, `full-<day>-<project>-<n>` (started by a person) or `look-<due time>-<project>`.
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: String,
    pub project_id: String,
    /// look | full
    pub kind: String,
    pub started_at: String,
    /// None while the round goes on.
    pub ended_at: Option<String>,
    /// Findings the look made.
    pub found: i32,
    /// Findings that were not there before.
    pub new: i32,
    /// Findings that are gone.
    pub resolved: i32,
    /// used | off | nothing_new | not_ready | limit
    pub ai: String,
    /// The AI run of the round, if one was started.
    pub run_id: Option<String>,
    /// Why the round or its AI part failed.
    pub error: Option<String>,
    /// The last sign of life of the process that makes the round; an open round without a fresh one is dead.
    pub beat_at: Option<String>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}
