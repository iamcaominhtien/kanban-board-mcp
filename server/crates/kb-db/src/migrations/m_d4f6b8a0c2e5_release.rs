//! release and release_ticket: a ticket that holds others, with one branch that finished tickets join (issue #494).
//! Two new tables; no existing row changes.

use sea_orm::ConnectionTrait;

use super::ops::{self, Kind, StepResult};

/// `upgrade()` of revision `d4f6b8a0c2e5`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    ops::create_table_if_missing(
        conn,
        "release",
        &[
            ("ticket_id", Kind::S, false),
            ("project_id", Kind::S, false),
            ("version", Kind::S, false),
            ("branch", Kind::T, false),
            ("base_branch", Kind::T, false),
            ("state", Kind::S, false),
            ("pause_reason", Kind::T, false),
            ("approved_by", Kind::T, true),
            ("approved_at", Kind::T, true),
            ("pr_number", Kind::Int, true),
            ("pr_url", Kind::T, true),
            ("created_at", Kind::T, false),
        ],
        "ticket_id",
    )
    .await?;
    ops::create_index_if_missing(conn, "ix_release_project_id", "release", &["project_id"]).await?;
    ops::create_table_if_missing(
        conn,
        "release_ticket",
        &[
            ("id", Kind::S, false),
            ("release_id", Kind::S, false),
            ("ticket_id", Kind::S, false),
            ("position", Kind::Int, false),
            ("state", Kind::S, false),
            ("attempts", Kind::Int, false),
            ("reason", Kind::T, false),
            ("joined_commit", Kind::T, true),
            ("joined_at", Kind::T, true),
        ],
        "id",
    )
    .await?;
    ops::create_index_if_missing(conn, "ix_release_ticket_release_id", "release_ticket", &["release_id"]).await?;
    ops::create_index_if_missing(conn, "ix_release_ticket_ticket_id", "release_ticket", &["ticket_id"]).await?;
    Ok(())
}
