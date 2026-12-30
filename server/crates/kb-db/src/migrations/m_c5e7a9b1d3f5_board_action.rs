//! Board AI tidies tickets (issue #536): `board_action`, one row for every change Board AI made or suggested.

use sea_orm::ConnectionTrait;

use super::ops::Kind::{S, T};
use super::ops::{self, StepResult};

/// `upgrade()` of revision `c5e7a9b1d3f5`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    ops::create_table_if_missing(
        conn,
        "board_action",
        &[
            ("id", S, false),
            ("project_id", S, false),
            ("round_id", S, true),
            ("finding_id", S, true),
            ("kind", S, false),
            ("ticket_id", S, false),
            ("change", T, false),
            ("reason", T, false),
            ("by", S, false),
            ("evidence", T, false),
            ("checked", T, false),
            ("state", S, false),
            ("decided_by", S, true),
            ("created_at", S, false),
            ("decided_at", S, true),
            ("undone_at", S, true),
        ],
        "id",
    )
    .await?;
    let columns = ["project_id", "state", "created_at"];
    ops::create_index_if_missing(conn, "ix_board_action_project_id", "board_action", &columns).await?;
    let columns = ["ticket_id", "kind"];
    ops::create_index_if_missing(conn, "ix_board_action_ticket_id", "board_action", &columns).await?;
    Ok(())
}
