//! `board_checkin`: every time Board AI, or a person, looked at a team that is quiet and asked it, or chose not to
//! (table, issue #537).

use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

/// One check-in with one run.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "board_checkin")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: String,
    pub project_id: String,
    pub run_id: String,
    pub ticket_id: String,
    /// The team's name as it was, so a deleted team keeps it.
    pub team: String,
    /// The member who pressed "Ask the team"; None: Board AI by itself.
    pub asked_by: Option<String>,
    pub asked_at: String,
    /// JSON: what the board knew when it looked.
    pub known: String,
    /// The question; empty when the team wrote its status unasked.
    pub question: String,
    /// The answer, cut after 400 characters.
    pub answer: Option<String>,
    /// Whether the answer says that something stops the team.
    pub blocked: Option<bool>,
    /// Why nobody was asked: command | question | paused | ended | not_live.
    pub reason: Option<String>,
    /// asked | answered | no_answer | not_needed
    pub state: String,
    pub answered_at: Option<String>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}
