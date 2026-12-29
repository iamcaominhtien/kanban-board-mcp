//! `ai_question`: a question an AI (or the board) asks a person (table).

use sea_orm::ActiveValue::{NotSet, Set};
use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

/// One question and, once given, its answer.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "ai_question")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: String,
    pub project_id: String,
    pub ticket_id: Option<String>,
    /// null for a question of an AI from outside
    pub run_id: Option<String>,
    /// JSON: `kind` (team | outside | board) and who it is
    pub asker: String,
    /// JSON, only for `kind` board: what the answer makes the board do
    pub action: Option<String>,
    /// stops | can_wait
    pub level: String,
    pub text: String,
    /// JSON array of `{key, label, cost, suggested, needs_reason}`
    pub options: String,
    pub reversible: bool,
    /// open | answering | answered | defaulted | withdrawn
    pub state: String,
    /// JSON `{key, label, text, change}`
    pub answer: Option<String>,
    pub asked_at: String,
    /// when the board takes the suggestion, unless the person answers first
    pub default_at: Option<String>,
    /// when the person asked to be told again
    pub remind_at: Option<String>,
    pub answered_at: Option<String>,
    pub answered_by: Option<String>,
    /// when the answer reached whoever asked; null while it is still to be sent
    pub delivered_at: Option<String>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}

/// A new open row. Set before saving: `project_id`, `asker`, `level`, `text`.
pub fn new() -> ActiveModel {
    ActiveModel {
        id: Set(kb_base::time::uuid4()),
        project_id: NotSet,
        ticket_id: Set(None),
        run_id: Set(None),
        asker: NotSet,
        action: Set(None),
        level: NotSet,
        text: NotSet,
        options: Set("[]".to_string()),
        reversible: Set(false),
        state: Set("open".to_string()),
        answer: Set(None),
        asked_at: Set(kb_base::time::now_iso()),
        default_at: Set(None),
        remind_at: Set(None),
        answered_at: Set(None),
        answered_by: Set(None),
        delivered_at: Set(None),
    }
}
