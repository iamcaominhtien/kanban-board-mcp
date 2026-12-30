//! Migration `f0a2c4e6b8d1`: the log of an app that two processes wrote into gets one number per entry, the check
//! starts after what is there, and no text is emptied without a yes.

use kb_db::sea_orm::{ConnectionTrait, DatabaseBackend, Statement, TransactionTrait};
use kb_db::{migrations, targets};

fn sql(text: &str) -> Statement {
    Statement::from_string(DatabaseBackend::Sqlite, text)
}

#[tokio::test]
async fn the_log_of_an_older_app_gets_one_number_each_and_waits_for_a_yes() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("board.db").to_string_lossy().into_owned();
    let conn = targets::make_engine(&targets::Target::sqlite(file), None).await.unwrap();
    let txn = conn.begin().await.unwrap();
    migrations::upgrade_to(&txn, "e8b0c2d4f6a9").await.unwrap();
    // two processes that each took 2 as the next number
    for (id, seq, at) in [("a", 1, "01"), ("b", 2, "02"), ("c", 2, "03"), ("d", 3, "04"), ("e", 7, "05")] {
        txn.execute_raw(sql(&format!(
            "INSERT INTO ai_audit (id, seq, project_id, member_name, action, result, detail, created_at, prev_hash, \
             hash) VALUES ('{id}', {seq}, 'p', 'Dev team', 'run_queued', 'info', '{{}}', \
             '2026-05-{at}T08:00:00.000000+00:00', '', 'hash-{id}')"
        )))
        .await
        .unwrap();
    }
    txn.execute_raw(sql("INSERT INTO ai_project_settings (project_id, paused_all, board_max_parallel, board_at_cap, \
         run_memory_limit_mb, permission_mode, deny_list, lessons_mode, lessons_max, ops, audit_retention_days) \
         VALUES ('p', 0, 2, 'queue', 4096, 'ask', '[]', 'ask', 30, '{}', 90)"))
        .await
        .unwrap();
    migrations::upgrade_to(&txn, "f0a2c4e6b8d1").await.unwrap();
    txn.commit().await.unwrap();

    let rows = conn.query_all_raw(sql("SELECT id, seq, hash, content_hash, emptied_at FROM ai_audit ORDER BY seq"));
    let rows = rows.await.unwrap();
    let numbered: Vec<(String, i32, String)> = rows
        .iter()
        .map(|r| (r.try_get("", "id").unwrap(), r.try_get("", "seq").unwrap(), r.try_get("", "hash").unwrap()))
        .collect();
    let expected = [("a", 1), ("b", 2), ("c", 3), ("d", 4), ("e", 7)];
    let expected: Vec<(String, i32, String)> =
        expected.iter().map(|(id, seq)| ((*id).to_string(), *seq, format!("hash-{id}"))).collect();
    assert_eq!(numbered, expected, "the order stays and no hash is touched");
    for row in &rows {
        assert_eq!(row.try_get::<Option<String>>("", "content_hash").unwrap(), None);
        assert_eq!(row.try_get::<Option<String>>("", "emptied_at").unwrap(), None);
    }

    let state = "SELECT baseline_seq, last_seq, last_hash, state, removed FROM ai_audit_state";
    let state = conn.query_one_raw(sql(state)).await.unwrap().expect("the one row");
    let ends: (i32, i32, String) = (
        state.try_get("", "baseline_seq").unwrap(),
        state.try_get("", "last_seq").unwrap(),
        state.try_get("", "last_hash").unwrap(),
    );
    assert_eq!(ends, (7, 7, "hash-e".to_string()));
    assert_eq!(state.try_get::<String>("", "state").unwrap(), "never");
    assert_eq!(state.try_get::<String>("", "removed").unwrap(), "[]");

    let settings = "SELECT audit_retention_days, audit_retention_confirmed FROM ai_project_settings";
    let settings = conn.query_one_raw(sql(settings)).await.unwrap().unwrap();
    assert_eq!(settings.try_get::<i32>("", "audit_retention_days").unwrap(), 90);
    assert_eq!(settings.try_get::<Option<String>>("", "audit_retention_confirmed").unwrap(), None, "no yes yet");

    let twice = "INSERT INTO ai_audit (id, seq, project_id, member_name, action, result, detail, created_at, \
                 prev_hash, hash) VALUES ('f', 7, 'p', 'Dev team', 'run_queued', 'info', '{}', \
                 '2026-05-06', '', '')";
    assert!(conn.execute_raw(sql(twice)).await.is_err(), "a number is given once");
}
