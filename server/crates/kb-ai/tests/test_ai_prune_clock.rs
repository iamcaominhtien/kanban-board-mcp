//! Pruning transcripts while a test's clock is set (`KANBAN_TEST_CLOCK`): a file outside this process's own transcript
//! folder stays, as a copied database names the files of the board it came from.

// Debug only: a release build has no test clock.
#![cfg(debug_assertions)]

mod common;

use kb_ai::transcripts;
use kb_db::database;
use kb_db::entities::ai_run_transcript;
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ActiveModelTrait, EntityTrait};

/// The only test of this process: the clock is set before anything reads the time.
#[tokio::test]
#[allow(unsafe_code)] // sets the environment, before any other thread reads it
async fn a_moved_clock_prunes_only_the_transcripts_of_its_own_folder() {
    let sandbox = tempfile::tempdir().expect("temporary folder");
    let clock = sandbox.path().join("clock");
    std::fs::write(&clock, (31 * 86_400).to_string()).expect("clock file");
    unsafe {
        std::env::set_var("KANBAN_TEST_CLOCK", &clock);
        std::env::set_var("KANBAN_WORKSPACE_ROOT", sandbox.path().join("workspace"));
    }
    let _guard = common::init().await;
    assert!(kb_base::time::clock_is_set(), "the sandbox of `common::init` is a board of its own");

    let own = common::folder().join("ai-runs");
    std::fs::create_dir_all(&own).expect("own folder");
    let files = [("own", own.join("own.jsonl")), ("theirs", sandbox.path().join("theirs.jsonl"))];
    let ended = kb_base::time::iso(&chrono::Utc::now());
    let (project_id, _an) = common::project().await;
    let session = database::session();
    for (run, file) in &files {
        std::fs::write(file, "{}\n").expect("transcript");
        let mut row = ai_run_transcript::new();
        row.run_id = Set((*run).to_string());
        row.project_id = Set(project_id.clone());
        row.path = Set(file.to_string_lossy().into_owned());
        row.ended_at = Set(Some(ended.clone()));
        row.insert(&session).await.expect("row");
    }
    session.commit().await.expect("commit");

    assert_eq!(transcripts::prune(30, None).await.expect("prune"), 1);
    assert!(!files[0].1.exists(), "31 days old by the moved clock, in the own folder");
    assert!(files[1].1.exists(), "outside the own folder");
    let kept = ai_run_transcript::Entity::find_by_id("theirs").one(&database::session()).await.expect("read");
    assert_eq!(kept.expect("row").deleted_at, None);
}
