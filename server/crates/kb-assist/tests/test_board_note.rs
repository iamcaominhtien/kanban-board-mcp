//! Board AI's block of the morning note (gh-540): one note a day, together with the release's, and only for what is new.

mod common;

use kb_assist::assistant::desk::note;
use kb_assist::assistant::round::config::{self, Mode};
use kb_db::database;
use kb_db::entities::{ai_insight, ai_project_settings, notification, release};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ActiveModelTrait, ColumnTrait, EntityTrait, IntoActiveModel, QueryFilter};
use serde_json::{Value, json};
use tokio::sync::MutexGuard;

const PERSON: &str = "An Nguyen";

fn clock_file() -> std::path::PathBuf {
    std::env::temp_dir().join(format!("kb-note-clock-{}", std::process::id()))
}

/// Moves the board's clock `hours` ahead of the computer's.
fn ahead(hours: i64) {
    std::fs::write(clock_file(), (hours * 3600 + 1).to_string()).expect("the clock file");
}

async fn init() -> MutexGuard<'static, ()> {
    let file = clock_file().to_string_lossy().into_owned();
    let guard = common::init_with(&[("KANBAN_TEST_CLOCK", file.as_str()), ("TZ", "UTC")]).await;
    ahead(0);
    guard
}

/// A project whose note is always due, with a choice already made and no full round to wait for.
async fn project() -> String {
    let (pid, _) = common::project().await;
    common::set_ops(&pid, json!({"morning_note": "00:00"})).await;
    let session = database::session();
    config::choose(&session, &pid, Mode::Tell, true, PERSON).await.expect("chosen");
    let late = json!({"time": "23:59"});
    let late = config::check(late.as_object().expect("an object")).expect("settings that hold");
    config::save(&session, &pid, late).await.expect("save");
    pid
}

async fn stuck(pid: &str, title: &str) {
    let ticket = common::ticket(pid, title, "in-progress").await;
    let session = database::session();
    let mut row = ai_insight::new();
    row.project_id = Set(pid.to_string());
    row.kind = Set("stuck".into());
    row.key = Set(format!("stuck:{}", ticket.id));
    row.title = Set(format!("{title} is stuck"));
    row.ticket_id = Set(Some(ticket.id));
    row.insert(&session).await.expect("finding");
    session.commit().await.expect("commit");
}

async fn notes(pid: &str) -> Vec<notification::Model> {
    notification::Entity::find()
        .filter(notification::Column::ProjectId.eq(pid))
        .filter(notification::Column::Kind.eq("morning_note"))
        .all(&database::session())
        .await
        .expect("notes")
}

fn blocks(row: &notification::Model) -> usize {
    let data: Value = serde_json::from_str(&row.data).expect("data");
    data["blocks"].as_array().map_or(0, Vec::len)
}

async fn released(pid: &str) {
    let ticket = common::ticket(pid, "Version 1", "todo").await;
    let session = database::session();
    let row = release::ActiveModel {
        ticket_id: Set(ticket.id),
        project_id: Set(pid.to_string()),
        version: Set("1.0".into()),
        branch: Set("release/1.0".into()),
        base_branch: Set("main".into()),
        state: Set("running".into()),
        pause_reason: Set(String::new()),
        created_at: Set(kb_base::time::now_iso()),
        ..Default::default()
    };
    row.insert(&session).await.expect("release");
    session.commit().await.expect("commit");
}

/// What the release loop does when its note is due: the day is marked, then the note is told.
async fn release_tells(pid: &str) {
    let session = database::session();
    let today = kb_notify::local(&kb_base::time::now()).date_naive().to_string();
    let key = format!("morning_note:{pid}");
    kb_notify::set_global(&session, &[(key.as_str(), json!({"day": today}))]).await.expect("mark");
    session.commit().await.expect("commit");
    let data = json!({"head": "Friday", "blocks": [{"release": "r", "team": "Team", "lines": ["One done."]}]});
    let fields = kb_notify::EmitFields {
        project_id: Some(pid.to_string()),
        recipients: kb_notify::people(&session).await.expect("people"),
        title: "Friday".into(),
        body: Some("One done.".into()),
        data: data.as_object().cloned(),
        ..Default::default()
    };
    kb_notify::emit("morning_note", Some(&session), fields).await.expect("emit");
    session.commit().await.expect("commit");
}

#[tokio::test]
async fn a_release_and_board_ai_make_one_note_also_after_a_late_start() {
    let _guard = init().await;
    let pid = project().await;
    stuck(&pid, "Import data").await;
    released(&pid).await;
    // the note's time passed long ago and the release has not looked yet: Board AI waits for it
    note::sweep().await.expect("sweep");
    assert!(notes(&pid).await.is_empty());
    release_tells(&pid).await;
    let mut read = notes(&pid).await.remove(0).into_active_model();
    read.read_at = Set(Some(kb_base::time::now_iso()));
    let session = database::session();
    read.update(&session).await.expect("read");
    session.commit().await.expect("commit");
    // the mark comes a moment before the note, so one sweep more goes by
    note::sweep().await.expect("sweep");
    note::sweep().await.expect("sweep");
    note::sweep().await.expect("sweep");
    let found = notes(&pid).await;
    assert_eq!(found.len(), 1, "{found:?}");
    assert_eq!((blocks(&found[0]), found[0].read_at.clone()), (2, None), "{found:?}");
    assert!(found[0].body.ends_with("1 stuck."), "{}", found[0].body);
}

#[tokio::test]
async fn the_next_day_tells_only_what_is_new_and_a_paused_project_nothing() {
    let _guard = init().await;
    let pid = project().await;
    stuck(&pid, "Import data").await;
    note::sweep().await.expect("sweep");
    assert_eq!(notes(&pid).await.len(), 1);
    note::sweep().await.expect("sweep");
    ahead(24);
    note::sweep().await.expect("sweep");
    assert_eq!(notes(&pid).await.len(), 1, "the same finding is not told again");
    stuck(&pid, "Export data").await;
    ahead(48);
    note::sweep().await.expect("sweep");
    assert_eq!(notes(&pid).await.len(), 2, "another finding is new");

    stuck(&pid, "Print data").await;
    let session = database::session();
    let mut row = ai_project_settings::Entity::find_by_id(&pid)
        .one(&session)
        .await
        .expect("read")
        .expect("settings")
        .into_active_model();
    row.paused_all = Set(true);
    row.update(&session).await.expect("paused");
    session.commit().await.expect("commit");
    ahead(72);
    note::sweep().await.expect("sweep");
    assert_eq!(notes(&pid).await.len(), 2, "a paused project gets no note");
}

#[tokio::test]
async fn a_choice_after_the_time_of_the_note_brings_none_that_day() {
    let _guard = init().await;
    let pid = project().await;
    stuck(&pid, "Import data").await;
    note::skip_today(&pid).await.expect("claimed");
    note::sweep().await.expect("sweep");
    assert!(notes(&pid).await.is_empty());
    ahead(24);
    note::sweep().await.expect("sweep");
    assert_eq!(notes(&pid).await.len(), 1);
}
