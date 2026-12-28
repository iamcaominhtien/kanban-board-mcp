//! `release_ticket`: the tickets of a release and how far each one is in it (issue #494).

use sea_orm::ActiveValue::{NotSet, Set};
use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

/// One ticket of one release (table). The row stays when the ticket is deleted: the list shows its key then.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "release_ticket")]
pub struct Model {
    /// `<release>:<ticket>`, so a ticket is in one release once
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: String,
    /// the key of the release ticket
    pub release_id: String,
    pub ticket_id: String,
    /// the order of the list, from 0
    pub position: i32,
    /// waiting | at_work | checking | in | set_aside | moved_out
    pub state: String,
    /// automatic work attempts so far
    pub attempts: i32,
    /// JSON: why it was sent back, set aside or accepted; empty when there is nothing to say
    pub reason: String,
    /// the commit of the release branch that brought it in
    pub joined_commit: Option<String>,
    pub joined_at: Option<String>,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}

/// The key of the row of `ticket_id` in `release_id`.
pub fn row_id(release_id: &str, ticket_id: &str) -> String {
    format!("{release_id}:{ticket_id}")
}

/// A new row, waiting, with no attempt made yet.
/// Set before saving: `id` (`row_id`), `release_id`, `ticket_id`, `position`.
pub fn new() -> ActiveModel {
    ActiveModel {
        id: NotSet,
        release_id: NotSet,
        ticket_id: NotSet,
        position: NotSet,
        state: Set("waiting".to_string()),
        attempts: Set(0),
        reason: Set(String::new()),
        joined_commit: Set(None),
        joined_at: Set(None),
    }
}
