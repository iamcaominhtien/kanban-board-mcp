//! `release_driver`: which server drives the releases now (table).

use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

/// The one row of the lock: whoever holds it drives until it expires, and renews it while it does.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "release_driver")]
pub struct Model {
    /// Always "driver".
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: String,
    /// The server that drives: a random name it gives itself at its start.
    pub owner: String,
    /// From then on another server may take it.
    pub expires_at: String,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}
