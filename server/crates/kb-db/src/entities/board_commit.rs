//! `board_commit`: one commit the board made itself on a ticket's branch (table).

use sea_orm::ActiveValue::{NotSet, Set};
use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

/// A commit of the board's own.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "board_commit")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: String,
    pub ticket_id: String,
    pub sha: String,
    /// leftovers | release_merge
    pub kind: String,
    pub at: String,
    /// the run that ended with this commit, when one did
    pub run_id: Option<String>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}

/// A new row. Set before saving: `ticket_id`, `sha`, `kind`.
pub fn new() -> ActiveModel {
    ActiveModel {
        id: Set(kb_base::time::uuid4()),
        ticket_id: NotSet,
        sha: NotSet,
        kind: NotSet,
        at: Set(kb_base::time::now_iso()),
        run_id: Set(None),
    }
}
