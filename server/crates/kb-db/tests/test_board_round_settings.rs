//! Migration `b2d4f6a8c1e3`: every project that exists gets the board-wide health settings as its own, and nothing
//! else of its settings changes.

use kb_db::sea_orm::{ConnectionTrait, Statement, TransactionTrait};
use kb_db::{migrations, targets};
use serde_json::{Value, json};

const OLD_HEAD: &str = "a9c1e3f5b7d2";
const NEW_HEAD: &str = "b2d4f6a8c1e3";

#[tokio::test]
async fn an_upgraded_board_starts_with_the_old_health_settings_in_every_project() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("board.db").to_string_lossy().into_owned();
    let conn = targets::make_engine(&targets::Target::sqlite(file), None).await.unwrap();
    let sql = |text: &str| Statement::from_string(conn.get_database_backend(), text);
    let txn = conn.begin().await.unwrap();
    migrations::upgrade_to(&txn, OLD_HEAD).await.unwrap();
    for (id, prefix) in [("p1", "AAA"), ("p2", "BBB"), ("p3", "CCC")] {
        txn.execute_raw(sql(&format!(
            "INSERT INTO project (id, name, prefix, color, ticket_counter) VALUES ('{id}', 'n', '{prefix}', 'c', 0)"
        )))
        .await
        .unwrap();
    }
    txn.execute_raw(sql("DELETE FROM ai_assist_settings")).await.unwrap();
    txn.execute_raw(sql(
        "INSERT INTO ai_assist_settings (id, health) VALUES (1, '{\"time\": \"09:30\", \"on\": false}')",
    ))
    .await
    .unwrap();
    txn.execute_raw(sql("INSERT INTO ai_project_settings (project_id, paused_all, board_max_parallel, board_at_cap, \
         run_memory_limit_mb, permission_mode, deny_list, lessons_mode, lessons_max, ops) \
         VALUES ('p2', 1, 7, 'pause', 4096, 'bypass', '[]', 'auto', 40, '{\"other\": 1}')"))
        .await
        .unwrap();
    migrations::upgrade_to(&txn, NEW_HEAD).await.unwrap();
    txn.commit().await.unwrap();

    let rows = conn
        .query_all_raw(sql("SELECT project_id, paused_all, board_max_parallel, ops FROM ai_project_settings \
                            ORDER BY project_id"))
        .await
        .unwrap();
    let seen: Vec<(String, bool, i64, Value)> = rows
        .iter()
        .map(|r| {
            let ops: String = r.try_get("", "ops").unwrap();
            (
                r.try_get("", "project_id").unwrap(),
                r.try_get("", "paused_all").unwrap(),
                r.try_get::<i32>("", "board_max_parallel").unwrap().into(),
                serde_json::from_str(&ops).unwrap(),
            )
        })
        .collect();
    let old = json!({"time": "09:30", "on": false, "since": ""});
    assert_eq!(
        seen,
        [
            ("p1".to_string(), false, 4, json!({"board_ai": old})),
            ("p2".to_string(), true, 7, json!({"other": 1, "board_ai": old})),
            ("p3".to_string(), false, 4, json!({"board_ai": old})),
        ]
    );
    let rounds = conn.query_all_raw(sql("SELECT id FROM board_round")).await.unwrap();
    assert!(rounds.is_empty());
}
