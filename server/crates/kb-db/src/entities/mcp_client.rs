//! `mcp_client`: a connection of an AI from outside the board's teams (table).

use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

/// One connection, as the board tells it apart.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "mcp_client")]
pub struct Model {
    /// The random id the client sends; "anonymous" for every client that sends none.
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: String,
    pub client_name: String,
    /// Shown to people: "Claude Code", "Claude Code 2". It never changes once given.
    pub label: String,
    pub first_seen: String,
    /// The last tool call, to the nearest few seconds.
    pub last_seen: String,
    /// The last ticket it wrote to.
    pub ticket_id: Option<String>,
    /// The project of that ticket.
    pub project_id: Option<String>,
    /// What it last did there, as a kind of activity (`comment`, `subtask`, …).
    pub last_action: Option<String>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}
