//! `ai_question`: a question an AI (or the board) asks a person, with its options and its answer.

use sea_orm::ConnectionTrait;

use super::ops::Kind::{Bool, S, T};
use super::ops::{self, StepResult};

/// `upgrade()` of revision `e2a4c6f8b0d3`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    ops::create_table_if_missing(
        conn,
        "ai_question",
        &[
            ("id", S, false),
            ("project_id", S, false),
            ("ticket_id", S, true),
            ("run_id", S, true),
            ("asker", T, false),
            ("action", T, true),
            ("level", T, false),
            ("text", T, false),
            ("options", T, false),
            ("reversible", Bool, false),
            ("state", T, false),
            ("answer", T, true),
            ("asked_at", T, false),
            ("default_at", T, true),
            ("remind_at", T, true),
            ("answered_at", T, true),
            ("answered_by", T, true),
            ("delivered_at", T, true),
        ],
        "id",
    )
    .await?;
    ops::create_index_if_missing(conn, "ix_ai_question_project_id", "ai_question", &["project_id"]).await?;
    ops::create_index_if_missing(conn, "ix_ai_question_run_id", "ai_question", &["run_id"]).await?;
    ops::create_index_if_missing(conn, "ix_ai_question_ticket_id", "ai_question", &["ticket_id"]).await?;
    Ok(())
}
