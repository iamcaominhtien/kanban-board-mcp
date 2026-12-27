//! `board_commit`: the commits the board made itself on a ticket's branch, so that they do not age a criterion's
//! result. `review_finding`: what a review found on a ticket.

use sea_orm::ConnectionTrait;

use super::ops::Kind::{Bool, S, T};
use super::ops::{self, StepResult};

/// `upgrade()` of revision `b6d8f0a2c4e7`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    ops::create_table_if_missing(
        conn,
        "board_commit",
        &[
            ("id", S, false),
            ("ticket_id", S, false),
            ("sha", S, false),
            ("kind", T, false),
            ("at", T, false),
            ("run_id", S, true),
        ],
        "id",
    )
    .await?;
    ops::create_index_if_missing(conn, "ix_board_commit_ticket_id", "board_commit", &["ticket_id"]).await?;
    ops::create_table_if_missing(
        conn,
        "review_finding",
        &[
            ("id", S, false),
            ("ticket_id", S, false),
            ("text", T, false),
            ("must_fix", Bool, false),
            ("state", T, false),
            ("by_name", T, false),
            ("run_id", S, true),
            ("at", T, false),
        ],
        "id",
    )
    .await?;
    ops::create_index_if_missing(conn, "ix_review_finding_ticket_id", "review_finding", &["ticket_id"]).await?;
    Ok(())
}
