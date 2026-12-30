//! `KANBAN_DATABASE_URL` wins over `KANBAN_DB_PATH`: a clock that a test moves (`KANBAN_TEST_CLOCK`) is refused when the
//! file it names is the database of the person's own board, in any spelling the server takes.

// Debug only: a release build has no test clock.
#![cfg(debug_assertions)]

use kb_base::time;
use kb_db::database;

/// The only test of this process: the variables are set before anything reads them.
#[tokio::test]
#[allow(unsafe_code)] // sets the environment, before any other thread reads it
async fn a_url_to_the_persons_database_refuses_the_moved_clock() {
    let dir = tempfile::tempdir().unwrap();
    let clock = dir.path().join("clock");
    std::fs::write(&clock, "864000").unwrap();
    std::fs::create_dir_all(dir.path().join("home/.kanban-board")).unwrap();
    unsafe {
        std::env::set_var("HOME", dir.path().join("home"));
        std::env::set_var("KANBAN_CONFIG_DIR", dir.path().join("config"));
        std::env::set_var("KANBAN_DB_PATH", dir.path().join("kanban.db"));
        std::env::set_var("KANBAN_WORKSPACE_ROOT", dir.path().join("workspace"));
        std::env::set_var("KANBAN_TEST_CLOCK", &clock);
        std::env::set_var("KANBAN_DATABASE_URL", " SQLITE:///~/.kanban-board/kanban.db");
        std::env::remove_var("KANBAN_IN_RUNNER");
    }
    assert!(time::clock_is_set());
    database::setup().await.unwrap();
    assert!(!time::clock_is_set());
}
