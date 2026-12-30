//! `board_seen`: the last visit of a member to the desk of Board AI (table, issue #540).

use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

/// When one member last looked at the desk of one project.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "board_seen")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub project_id: String,
    #[sea_orm(primary_key, auto_increment = false)]
    pub member_id: String,
    pub seen_at: String,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}
