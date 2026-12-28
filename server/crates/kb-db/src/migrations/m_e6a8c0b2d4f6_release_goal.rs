//! release.goal and release.points: the goal of a release and what its PM asks (issue #495). Both are JSON and empty
//! (NULL) for a release nobody wrote a goal for, so no existing row changes.

use sea_orm::ConnectionTrait;

use super::ops::{self, StepResult, Types};

/// `upgrade()` of revision `e6a8c0b2d4f6`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    let types = Types::of(conn);
    let have = ops::columns(conn, "release").await?;
    for name in ["goal", "points"] {
        if !have.iter().any(|column| column == name) {
            let table = types.spell("release");
            ops::exec(conn, &format!("ALTER TABLE {table} ADD COLUMN {name} {}", types.t)).await?;
        }
    }
    Ok(())
}
