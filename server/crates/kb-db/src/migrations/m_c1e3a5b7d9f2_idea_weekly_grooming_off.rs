//! idea_ai_settings: weekly grooming goes off everywhere, and weekly_grooming_at says since when it is on.
//!
//! Until now nothing wrote the weekly digest, and a settings row was made with grooming on the first time a project's
//! Idea Space was read, so a stored "on" does not show that a person chose it. From here on the Monday run is real and
//! may spend money: a person turns it on.

use sea_orm::ConnectionTrait;

use super::ops::{self, StepResult, Types};

/// `upgrade()` of revision `c1e3a5b7d9f2`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    let types = Types::of(conn);
    ops::add_missing_columns(conn, "idea_ai_settings", &[("weekly_grooming_at", types.t)]).await?;
    ops::exec(conn, "UPDATE idea_ai_settings SET weekly_grooming = false").await?;
    Ok(())
}
