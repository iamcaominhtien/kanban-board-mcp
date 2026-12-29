//! A program that starts while another one writes (the stdio MCP server beside a board) waits for the write to end.

use std::time::Duration;

use kb_db::database;
use kb_db::sea_orm::{ConnectionTrait, TransactionTrait};

#[tokio::test]
#[allow(unsafe_code)]
async fn a_start_while_the_board_writes_waits_instead_of_failing() {
    let dir = tempfile::tempdir().unwrap();
    // This test is the only one in its process; the folders are set before anything reads them.
    unsafe {
        std::env::set_var("KANBAN_CONFIG_DIR", dir.path().join("config"));
        std::env::set_var("KANBAN_DB_PATH", dir.path().join("kanban.db"));
        std::env::remove_var("KANBAN_DATABASE_URL");
    }
    database::setup().await.unwrap();
    database::init_db().await.unwrap();

    let writer = database::conn().begin().await.unwrap();
    writer.execute_unprepared("UPDATE idea_counter SET counter = counter + 1").await.unwrap();
    let start = tokio::spawn(database::init_db());
    // long enough for the start to reach the lock; a start that is later than this passes without having waited
    tokio::time::sleep(Duration::from_millis(500)).await;
    writer.commit().await.unwrap();

    start.await.unwrap().expect("the start waits for the writer");
}
