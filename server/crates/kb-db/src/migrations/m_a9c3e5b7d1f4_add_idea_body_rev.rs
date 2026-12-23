//! idea_ticket.body_rev and body_by: the version of the idea page and who wrote it, so that a save made on an old
//! version is refused instead of replacing what somebody else wrote.

use sea_orm::ConnectionTrait;

use super::ops::{self, StepResult, Types};

/// `upgrade()` of revision `a9c3e5b7d1f4`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    let types = Types::of(conn);
    let counter = format!("INTEGER {}", types.not_null_default("0"));
    ops::add_missing_columns(conn, "idea_ticket", &[("body_rev", &counter), ("body_by", types.t)]).await?;
    Ok(())
}
