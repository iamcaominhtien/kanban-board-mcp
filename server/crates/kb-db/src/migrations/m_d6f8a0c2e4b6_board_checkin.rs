//! Board AI asks a team how it is going (issue #537): `board_checkin`, one row for every look that asked or chose
//! not to, and the two columns that let a runner command answer (`ai_run_command.result`) and be dropped when it is
//! taken too late (`expires_at`).

use sea_orm::ConnectionTrait;

use super::ops::Kind::{Bool, S, T};
use super::ops::{self, StepResult, Types};

/// `upgrade()` of revision `d6f8a0c2e4b6`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    ops::create_table_if_missing(
        conn,
        "board_checkin",
        &[
            ("id", S, false),
            ("project_id", S, false),
            ("run_id", S, false),
            ("ticket_id", S, false),
            ("team", S, false),
            ("asked_by", S, true),
            ("asked_at", S, false),
            ("known", T, false),
            ("question", T, false),
            ("answer", T, true),
            ("blocked", Bool, true),
            ("reason", S, true),
            ("state", S, false),
            ("answered_at", S, true),
        ],
        "id",
    )
    .await?;
    let columns = ["project_id", "asked_at"];
    ops::create_index_if_missing(conn, "ix_board_checkin_project_id", "board_checkin", &columns).await?;
    let columns = ["ticket_id", "asked_at"];
    ops::create_index_if_missing(conn, "ix_board_checkin_ticket_id", "board_checkin", &columns).await?;
    let types = Types::of(conn);
    ops::add_missing_columns(conn, "ai_run_command", &[("result", types.t), ("expires_at", types.t)]).await?;
    Ok(())
}
