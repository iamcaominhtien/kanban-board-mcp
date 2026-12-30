//! `mcp_client`: a connection of an AI from outside the board's teams, with its label and its last ticket.

use sea_orm::ConnectionTrait;

use super::ops::Kind::{S, T};
use super::ops::{self, StepResult};

/// `upgrade()` of revision `b7d9f1a3c5e8`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    ops::create_table_if_missing(
        conn,
        "mcp_client",
        &[
            ("id", S, false),
            ("client_name", T, false),
            ("label", T, false),
            ("first_seen", T, false),
            ("last_seen", T, false),
            ("ticket_id", T, true),
            ("project_id", T, true),
            ("last_action", T, true),
        ],
        "id",
    )
    .await?;
    Ok(())
}
