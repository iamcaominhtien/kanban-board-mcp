//! The last look at a release and its Go (issue #499): `release.last_look`, JSON with the last pass over the whole app,
//! the pictures the owner has seen and what became of Go. A release from before has none.

use sea_orm::ConnectionTrait;

use super::ops::{self, StepResult, Types};

/// `upgrade()` of revision `a9c1e3f5b7d2`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    let types = Types::of(conn);
    let have = ops::columns(conn, "release").await?;
    if !have.iter().any(|column| column == "last_look") {
        let table = types.spell("release");
        ops::exec(conn, &format!("ALTER TABLE {table} ADD COLUMN last_look {}", types.t)).await?;
    }
    Ok(())
}
