//! `board_seen`: when each member last looked at the desk of Board AI (issue #540), so that "Done for you" starts there.
//! A table of its own: `ops` is written as a whole, and a visit must never undo a setting saved in the same moment.

use sea_orm::ConnectionTrait;

use super::ops::Kind::S;
use super::ops::{self, StepResult};

/// `upgrade()` of revision `e8b0c2d4f6a9`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    let columns = [("project_id", S, false), ("member_id", S, false), ("seen_at", S, false)];
    ops::create_table_if_missing(conn, "board_seen", &columns, "project_id, member_id").await?;
    Ok(())
}
