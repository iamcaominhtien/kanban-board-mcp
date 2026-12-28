//! A clock that a test moves (`KANBAN_TEST_CLOCK`) is for the data it was started on: rows are deleted by their age, so
//! opening the database again (an import, another data folder or database) takes the process back to the real time.

// Debug only: a release build has no test clock.
#![cfg(debug_assertions)]

use kb_base::time;
use kb_db::database;

/// The only test of this process: the variables are set before anything reads them.
#[tokio::test]
#[allow(unsafe_code)] // sets the environment, before any other thread reads it
async fn a_database_opened_again_ends_the_moved_clock() {
    let dir = tempfile::tempdir().unwrap();
    let clock = dir.path().join("clock");
    std::fs::write(&clock, "864000").unwrap();
    unsafe {
        std::env::set_var("HOME", dir.path().join("home"));
        std::env::set_var("KANBAN_CONFIG_DIR", dir.path().join("config"));
        std::env::set_var("KANBAN_DB_PATH", dir.path().join("kanban.db"));
        std::env::set_var("KANBAN_WORKSPACE_ROOT", dir.path().join("workspace"));
        std::env::set_var("KANBAN_TEST_CLOCK", &clock);
        std::env::remove_var("KANBAN_DATABASE_URL");
        std::env::remove_var("KANBAN_IN_RUNNER");
    }
    let ahead = || time::epoch() - time::real_epoch();
    database::setup().await.unwrap();
    database::init_db().await.unwrap();
    assert!(ahead() > 863_000.0);
    // the same file, as after an import
    database::reinit_db(None).await.unwrap();
    assert!(!time::clock_is_set() && ahead().abs() < 5.0);
    // for the other processes of the board, until its server starts again
    let told = dir.path().join("clock.refused");
    assert!(std::fs::read_to_string(&told).unwrap().contains("opened its database again"));
    time::start_clock();
    assert!(!told.exists());
}
