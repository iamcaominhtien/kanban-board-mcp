//! The run's step writer: what the lead says while a batch is being written is written too.

// Unix only, as the other tests of runs (the shared helpers start shell scripts).
#![cfg(unix)]

mod common;

use std::time::Duration;

use common::runs_env::steps_of;
use kb_ai_run::runs::StepWriter;
use kb_db::database;
use kb_db::sea_orm::{ConnectionTrait, TransactionTrait};
use serde_json::{Map, json};

fn step(title: &str) -> Vec<serde_json::Value> {
    vec![json!({"kind": "text", "title": title})]
}

#[tokio::test]
async fn steps_added_while_a_batch_is_being_written_are_written_without_more_output() {
    let _guard = common::init().await;
    let (pid, _) = common::project().await;
    let team = common::team_of(&pid, "Claude Code · Backend", json!({})).await;
    let tid = common::ticket(&pid, "Fix add()", "todo").await.id;
    let run = common::run(&pid, team["id"].as_str().expect("id"), Some(&tid), "running", |_| {}).await;

    // another writer holds the database, so the first batch is taken and its write waits
    let busy = database::conn().begin().await.expect("begin");
    busy.execute_unprepared("UPDATE idea_counter SET counter = counter").await.expect("write lock");
    let writer = StepWriter::new(&run.id);
    writer.add(step("first"), Vec::new(), Vec::new(), Map::new());
    // well past the writer's pause between two batches
    tokio::time::sleep(Duration::from_millis(800)).await;
    writer.add(step("second"), Vec::new(), Vec::new(), Map::new());
    busy.commit().await.expect("commit");

    // nothing more is added, as when the lead waits for a message
    let mut titles = Vec::new();
    for _ in 0..100 {
        titles = steps_of(&run.id).await.iter().map(|s| s["title"].as_str().unwrap_or("").to_string()).collect();
        if titles.len() == 2 {
            break;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    assert_eq!(titles, ["first", "second"]);
}

#[tokio::test]
async fn a_result_that_arrives_while_its_step_is_being_written_is_kept() {
    let _guard = common::init().await;
    let (pid, _) = common::project().await;
    let team = common::team_of(&pid, "Claude Code · Backend", json!({})).await;
    let tid = common::ticket(&pid, "Fix add()", "todo").await.id;
    let run = common::run(&pid, team["id"].as_str().expect("id"), Some(&tid), "running", |_| {}).await;

    let busy = database::conn().begin().await.expect("begin");
    busy.execute_unprepared("UPDATE idea_counter SET counter = counter").await.expect("write lock");
    let writer = StepWriter::new(&run.id);
    let command = vec![json!({"kind": "command", "title": "Ran pytest -q", "tool_id": "t1"})];
    writer.add(command, Vec::new(), Vec::new(), Map::new());
    tokio::time::sleep(Duration::from_millis(800)).await;
    let result = tokio::spawn({
        let writer = writer.clone();
        async move { writer.attach(&json!("t1"), &json!("4 passed"), &Map::new()).await }
    });
    tokio::time::sleep(Duration::from_millis(200)).await;
    busy.commit().await.expect("commit");

    result.await.expect("the task").expect("attached");
    writer.close().await;
    assert_eq!(steps_of(&run.id).await[0]["has_output"], true);
}
