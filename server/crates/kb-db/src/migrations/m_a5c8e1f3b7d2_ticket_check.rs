//! ticket_check: the results of the checks the board runs on a ticket's commit (issue #493). A new table; no
//! existing row changes.

use sea_orm::ConnectionTrait;

use super::ops::{self, Kind, StepResult};

/// `upgrade()` of revision `a5c8e1f3b7d2`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    // `commit` is a word of SQL, so it is quoted for the engine
    let commit = ops::Types::of(conn).q("commit");
    ops::create_table_if_missing(
        conn,
        "ticket_check",
        &[
            ("id", Kind::S, false),
            ("ticket_id", Kind::S, false),
            ("batch", Kind::S, false),
            (&commit, Kind::T, true),
            ("kind", Kind::S, false),
            ("command", Kind::T, false),
            ("state", Kind::S, false),
            ("exit_code", Kind::Int, true),
            ("tail", Kind::T, false),
            ("pid", Kind::Int, true),
            ("pid_started_at", Kind::BigInt, true),
            ("started_at", Kind::T, true),
            ("ended_at", Kind::T, true),
            ("asked_by", Kind::T, false),
            ("reason", Kind::T, false),
            ("created_at", Kind::T, false),
        ],
        "id",
    )
    .await?;
    ops::create_index_if_missing(conn, "ix_ticket_check_ticket_id", "ticket_check", &["ticket_id"]).await?;
    ops::create_index_if_missing(conn, "ix_ticket_check_state", "ticket_check", &["state"]).await?;
    Ok(())
}
