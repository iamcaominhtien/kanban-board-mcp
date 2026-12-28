//! `review_finding`: something a review found on a ticket (table).

use sea_orm::ActiveValue::{NotSet, Set};
use sea_orm::entity::prelude::*;
use serde::{Deserialize, Serialize};

/// A finding of a review.
#[derive(Clone, Debug, PartialEq, DeriveEntityModel, Serialize, Deserialize)]
#[sea_orm(table_name = "review_finding")]
pub struct Model {
    #[sea_orm(primary_key, auto_increment = false)]
    pub id: String,
    pub ticket_id: String,
    pub text: String,
    pub must_fix: bool,
    /// open | fixed | declined
    pub state: String,
    /// who last changed it (`by` is a reserved word of SQL)
    pub by_name: String,
    /// the run that last changed it, when one did
    pub run_id: Option<String>,
    pub at: String,
}

#[derive(Copy, Clone, Debug, EnumIter, DeriveRelation)]
pub enum Relation {}

impl ActiveModelBehavior for ActiveModel {}

/// A new open row. Set before saving: `ticket_id`, `text`, `must_fix`, `by_name`.
pub fn new() -> ActiveModel {
    ActiveModel {
        id: Set(kb_base::time::uuid4()),
        ticket_id: NotSet,
        text: NotSet,
        must_fix: NotSet,
        state: Set("open".to_string()),
        by_name: NotSet,
        run_id: Set(None),
        at: Set(kb_base::time::now_iso()),
    }
}
