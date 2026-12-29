//! Board AI makes its round by itself (issue #535): `board_round`, one row for every look and full round, and the
//! settings of the round per project, in `ai_project_settings.ops` under `board_ai`.
//!
//! Up to here the board health settings were one row for the whole board (`ai_assist_settings.health`). Every project
//! that exists starts with those values.

use sea_orm::ConnectionTrait;
use serde_json::{Map, Value, json};

use super::ops::Kind::{Int, S, T};
use super::ops::{self, StepResult};

/// `upgrade()` of revision `b2d4f6a8c1e3`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    ops::create_table_if_missing(
        conn,
        "board_round",
        &[
            ("id", S, false),
            ("project_id", S, false),
            ("kind", S, false),
            ("started_at", S, false),
            ("ended_at", S, true),
            ("found", Int, false),
            ("new", Int, false),
            ("resolved", Int, false),
            ("ai", S, false),
            ("run_id", S, true),
            ("error", T, true),
            ("beat_at", S, true),
        ],
        "id",
    )
    .await?;
    let columns = ["project_id", "kind", "started_at"];
    ops::create_index_if_missing(conn, "ix_board_round_project_id", "board_round", &columns).await?;
    copy_settings(conn).await?;
    Ok(())
}

/// The JSON object a stored text holds; anything else counts as empty.
fn object(text: &str) -> Map<String, Value> {
    match serde_json::from_str(text) {
        Ok(Value::Object(map)) => map,
        _ => Map::new(),
    }
}

/// Gives every project that exists the board-wide health settings as its own, with `since` empty: it was there
/// before the board made rounds by itself, so a round missed on the day of the upgrade is still caught up.
async fn copy_settings<C: ConnectionTrait>(conn: &C) -> StepResult {
    let stored = ops::rows(conn, "SELECT health FROM ai_assist_settings WHERE id = 1", Vec::new()).await?;
    let mut health = match stored.first() {
        Some(row) => object(&row.try_get::<String>("", "health")?),
        None => Map::new(),
    };
    health.insert("since".to_string(), json!(""));
    for row in ops::rows(conn, "SELECT id FROM project", Vec::new()).await? {
        let id: String = row.try_get("", "id")?;
        let query = "SELECT ops FROM ai_project_settings WHERE project_id = ?";
        match ops::rows(conn, query, vec![id.as_str().into()]).await?.first() {
            Some(settings) => {
                let mut all = object(&settings.try_get::<String>("", "ops")?);
                all.entry("board_ai").or_insert_with(|| Value::Object(health.clone()));
                let statement = "UPDATE ai_project_settings SET ops = ? WHERE project_id = ?";
                let values = vec![Value::Object(all).to_string().into(), id.into()];
                ops::exec_with(conn, statement, values).await?;
            }
            None => {
                let statement = "INSERT INTO ai_project_settings (project_id, paused_all, board_max_parallel, \
                                 board_at_cap, run_memory_limit_mb, audit_retention_days, permission_mode, deny_list, \
                                 lessons_mode, lessons_max, ops) VALUES (?, ?, 4, 'pause', 4096, 90, 'bypass', '[]', \
                                 'auto', 40, ?)";
                let ops_json = json!({ "board_ai": health }).to_string();
                ops::exec_with(conn, statement, vec![id.into(), false.into(), ops_json.into()]).await?;
            }
        }
    }
    Ok(())
}
