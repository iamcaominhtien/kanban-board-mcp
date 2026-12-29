//! Migration `f3b5d7a9c1e6`: what a person keeps of an account gets its defaults, and a release that runs is paused, so
//! that a board that was brought up to date starts no work by itself.

use kb_db::sea_orm::{ConnectionTrait, Statement, TransactionTrait};
use kb_db::{migrations, targets};

#[tokio::test]
async fn a_board_that_is_brought_up_to_date_starts_nothing_by_itself() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("board.db").to_string_lossy().into_owned();
    let conn = targets::make_engine(&targets::Target::sqlite(file), None).await.unwrap();
    let sql = |text: &str| Statement::from_string(conn.get_database_backend(), text);
    let txn = conn.begin().await.unwrap();
    migrations::upgrade_to(&txn, "e6a8c0b2d4f6").await.unwrap();
    txn.execute_raw(sql("INSERT INTO ai_account_state (key, five_hour_used) VALUES ('local', 0.62)")).await.unwrap();
    for (key, state, why) in [("K-1", "running", ""), ("K-2", "paused", "mine"), ("K-3", "draft", "")] {
        txn.execute_raw(sql(&format!(
            "INSERT INTO release (ticket_id, project_id, version, branch, base_branch, state, pause_reason, created_at) \
             VALUES ('{key}', 'p', '1', 'release/1', 'main', '{state}', '{why}', '2026-12-01')"
        )))
        .await
        .unwrap();
    }
    migrations::upgrade_to(&txn, "f3b5d7a9c1e6").await.unwrap();
    txn.commit().await.unwrap();

    let account = "SELECT five_hour_used, keep_five_hour, keep_week FROM ai_account_state";
    let row = conn.query_one_raw(sql(account)).await.unwrap().unwrap();
    let kept: (i32, i32) = (row.try_get("", "keep_five_hour").unwrap(), row.try_get("", "keep_week").unwrap());
    assert_eq!((row.try_get::<f64>("", "five_hour_used").unwrap(), kept), (0.62, (25, 10)));

    let rows = conn.query_all_raw(sql("SELECT state, pause_reason FROM release ORDER BY ticket_id")).await.unwrap();
    let seen: Vec<(String, String)> =
        rows.iter().map(|r| (r.try_get("", "state").unwrap(), r.try_get("", "pause_reason").unwrap())).collect();
    let why: serde_json::Value = serde_json::from_str(&seen[0].1).unwrap();
    assert_eq!((seen[0].0.as_str(), why["code"].as_str()), ("paused", Some("updated")));
    assert_eq!(seen[1..], [("paused".into(), "mine".into()), ("draft".into(), String::new())]);
    let locks = conn.query_all_raw(sql("SELECT id, owner, expires_at FROM release_driver")).await.unwrap();
    assert!(locks.is_empty());
}
