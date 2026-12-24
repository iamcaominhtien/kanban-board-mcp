//! idea_advice.facts: what a piece of triage advice rests on (its reasons, how many ideas were read and which Docs),
//! as JSON. Advice written before has none.

use sea_orm::ConnectionTrait;

use super::ops::{self, StepResult, Types};

/// `upgrade()` of revision `d4a6c8e0b2f4`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    let types = Types::of(conn);
    ops::add_missing_columns(conn, "idea_advice", &[("facts", types.t)]).await?;
    Ok(())
}
