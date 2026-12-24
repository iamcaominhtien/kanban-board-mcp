//! Migration `c1e3a5b7d9f2`: weekly grooming goes off in every stored settings row, and nothing else changes.

use kb_db::sea_orm::{ConnectionTrait, Statement, TransactionTrait};
use kb_db::{migrations, targets};

const OLD_HEAD: &str = "a9c3e5b7d1f4";
const NEW_HEAD: &str = "c1e3a5b7d9f2";

#[tokio::test]
async fn weekly_grooming_goes_off_and_the_other_switches_stay() {
    let folder = tempfile::tempdir().unwrap();
    let file = folder.path().join("board.db").to_string_lossy().into_owned();
    let conn = targets::make_engine(&targets::Target::sqlite(file), None).await.unwrap();
    let sql = |text: &str| Statement::from_string(conn.get_database_backend(), text);
    let txn = conn.begin().await.unwrap();
    migrations::upgrade_to(&txn, OLD_HEAD).await.unwrap();
    for (id, enabled, ask, cap) in [("p1", 1, 0, 2.5), ("p2", 0, 1, 1.0), ("", 1, 1, 1.0)] {
        txn.execute_raw(sql(&format!(
            "INSERT INTO idea_ai_settings (project_id, enabled, weekly_grooming, ask, daily_cap, updated_at) \
             VALUES ('{id}', {enabled}, 1, {ask}, {cap}, '2026-12-01')"
        )))
        .await
        .unwrap();
    }
    migrations::upgrade_to(&txn, NEW_HEAD).await.unwrap();
    txn.commit().await.unwrap();
    let rows = conn
        .query_all_raw(sql("SELECT project_id, enabled, weekly_grooming, ask, daily_cap, updated_at, \
             weekly_grooming_at FROM idea_ai_settings ORDER BY project_id"))
        .await
        .unwrap();
    let seen: Vec<(String, bool, bool, bool, f64, String, Option<String>)> = rows
        .iter()
        .map(|r| {
            let get = |c: &str| r.try_get::<bool>("", c).unwrap();
            (
                r.try_get("", "project_id").unwrap(),
                get("enabled"),
                get("weekly_grooming"),
                get("ask"),
                r.try_get("", "daily_cap").unwrap(),
                r.try_get("", "updated_at").unwrap(),
                r.try_get("", "weekly_grooming_at").unwrap(),
            )
        })
        .collect();
    let at = || "2026-12-01".to_string();
    assert_eq!(
        seen,
        [
            (String::new(), true, false, true, 1.0, at(), None),
            ("p1".to_string(), true, false, false, 2.5, at(), None),
            ("p2".to_string(), false, false, true, 1.0, at(), None),
        ]
    );
}
