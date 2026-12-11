//! ticket.block_done_if_tester_incomplete: optional Done guard requiring every test case to have a passing
//! independent tester run (KBM-40).

use sea_orm::{ConnectionTrait, DbBackend};

use super::ops::{self, StepResult, Types};

/// `upgrade()` of revision `f8a1b2c3d4e5`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    let types = Types::of(conn);
    let default = match conn.get_database_backend() {
        DbBackend::Postgres => "false",
        _ => "0",
    };
    let definition = format!("{} {}", types.b, types.not_null_default(default));
    ops::add_missing_columns(conn, "ticket", &[("block_done_if_tester_incomplete", &definition)]).await?;
    Ok(())
}
