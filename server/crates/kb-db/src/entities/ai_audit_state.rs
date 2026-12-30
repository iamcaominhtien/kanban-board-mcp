//! `ai_audit_state`: the one row about the chain of the log and its check (table, issue #539).

use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

/// The id of the only row.
pub const ROW_ID: &str = "1";

/// Where the chain ends, where its check starts and what the last check found.
///
/// Every writer of the log locks this row before it reads the last entry, so two processes never take one number.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "ai_audit_state")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: String,
    /// The check starts after this `seq`; older entries may be broken by the fault of two writers.
    pub baseline_seq: i32,
    /// The `seq` and the hash of the last entry written, so that a deleted last entry is seen.
    pub last_seq: i32,
    pub last_hash: String,
    /// The `seq` and the hash of the last entry the check found right: the daily check goes on from here.
    pub good_seq: i32,
    pub good_hash: String,
    /// never | running | ok | broken | failed
    pub state: String,
    pub checked_at: Option<String>,
    pub checked_entries: Option<i32>,
    /// JSON: the first wrong place (`seq`, `at`, `project_id`, `fault`).
    pub broken: Option<String>,
    /// The wrong place the admins were told of, so that it is told once.
    pub notified: Option<String>,
    /// When the check that runs now started.
    pub running_at: Option<String>,
    /// The day of the server's clock whose daily check, and whose nightly emptying, a process has taken.
    pub check_day: Option<String>,
    pub empty_day: Option<String>,
    /// JSON: `[first, last, hash of the last]` for each run of entries that went with a deleted project.
    pub removed: String,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}

/// The row of a log that was never checked and whose check starts at its first entry.
pub fn new() -> ActiveModel {
    use sea_orm::ActiveValue::Set;

    ActiveModel {
        id: Set(ROW_ID.to_string()),
        baseline_seq: Set(0),
        last_seq: Set(0),
        last_hash: Set(String::new()),
        good_seq: Set(0),
        good_hash: Set(String::new()),
        state: Set("never".to_string()),
        checked_at: Set(None),
        checked_entries: Set(None),
        broken: Set(None),
        notified: Set(None),
        running_at: Set(None),
        check_day: Set(None),
        empty_day: Set(None),
        removed: Set("[]".to_string()),
    }
}
