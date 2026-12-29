//! `board_action`: every change Board AI made or suggested (table, issue #536).

use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

/// One change of one ticket that Board AI made by itself or asks for.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "board_action")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: String,
    pub project_id: String,
    /// The full round that made it.
    pub round_id: Option<String>,
    /// The finding it comes from, for one a rule made.
    pub finding_id: Option<String>,
    /// tag | link | comment | priority | due_date | assign | status | duplicate | criteria | start
    pub kind: String,
    pub ticket_id: String,
    /// JSON, one shape for each kind.
    pub change: String,
    /// The sentence of the AI, or for a rule the JSON of the numbers its sentence is filled with when read.
    pub reason: String,
    /// rule | ai
    pub by: String,
    /// JSON list of `{ticket_id, title, line}`.
    pub evidence: String,
    /// JSON list of what the server itself looked at.
    pub checked: String,
    /// suggested | done | undone | refused | gone
    pub state: String,
    /// The person who said Yes or No; None for what Board AI did by itself.
    pub decided_by: Option<String>,
    pub created_at: String,
    pub decided_at: Option<String>,
    pub undone_at: Option<String>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}
