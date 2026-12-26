//! The rules of the design's board F on the service functions: a stage that follows readiness, what "Active" holds,
//! the search of archive reasons, and what the activity says.

use std::future::Future;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU32, Ordering};

use kb_board::projects::create_project;
use kb_board::schemas::ProjectCreate;
use kb_db::entities::ticket;
use kb_db::sea_orm::EntityTrait;
use kb_db::{Session, database};
use kb_ideas::idea_promote::{Promote, on_ticket_deleted, promote};
use kb_ideas::idea_space::{
    ListFilter, MoveStage, assign_project, counts, list_ideas, move_stage, record_outcome, undo_last_move,
};
use kb_ideas::idea_tickets::{
    AssumptionChange, NewIdea, TestTicket, add_assumption, create_idea_ticket, delete_assumption, update_assumption,
    update_assumption_status, update_idea_status,
};
use kb_ideas::model::{Idea, idea_readiness};
use serde_json::{Map, Value, json};
use tokio::sync::Mutex;

static RUNTIME: OnceLock<tokio::runtime::Runtime> = OnceLock::new();
static ONE_AT_A_TIME: Mutex<()> = Mutex::const_new(());
static READY: tokio::sync::OnceCell<tempfile::TempDir> = tokio::sync::OnceCell::const_new();
static PROJECTS: AtomicU32 = AtomicU32::new(0);

/// Run a test on the runtime of this process (the database pool lives on it), one test at a time, in a context of
/// its own.
fn run<F: Future<Output = ()>>(test: F) {
    let runtime =
        RUNTIME.get_or_init(|| tokio::runtime::Builder::new_multi_thread().enable_all().build().expect("runtime"));
    runtime.block_on(async {
        let _one = ONE_AT_A_TIME.lock().await;
        READY.get_or_init(prepare).await;
        kb_base::ctx::scope(test).await;
    });
}

#[allow(unsafe_code)]
async fn prepare() -> tempfile::TempDir {
    let dir = tempfile::tempdir().expect("temporary folder");
    // The folders are set once, before anything reads them: every test of this file shares them.
    unsafe {
        std::env::set_var("KANBAN_CONFIG_DIR", dir.path().join("config"));
        std::env::set_var("KANBAN_DB_PATH", dir.path().join("data").join("kanban.db"));
        std::env::set_var("KANBAN_WORKSPACE_ROOT", dir.path().join("workspace"));
        std::env::remove_var("KANBAN_DATABASE_URL");
    }
    database::setup().await.expect("database setup");
    database::init_db().await.expect("schema");
    dir
}

/// The `session` fixture: a project of its own (`p1` of the Python test), and a session.
async fn fixture() -> (Session, String) {
    let n = PROJECTS.fetch_add(1, Ordering::SeqCst);
    let prefix: String =
        ['P', char::from(b'A' + (n / 26 % 26) as u8), char::from(b'A' + (n % 26) as u8)].iter().collect();
    let project = {
        let session = database::session();
        create_project(&session, &ProjectCreate { name: "P".into(), prefix, color: "#000".into() })
            .await
            .expect("project")
    };
    (database::session(), project.id)
}

fn trail(idea: &Idea) -> Vec<Value> {
    serde_json::from_str(&idea.row.activity_trail).expect("trail")
}

/// The labels written since the trail had `from` entries.
fn since(idea: &Idea, from: usize) -> Vec<String> {
    trail(idea)[from..].iter().map(|e| e["label"].as_str().unwrap_or_default().to_string()).collect()
}

async fn moved(session: &Session, id: &str, to: &str, force: bool) -> Idea {
    let args = MoveStage { author: Some("Linh"), force, ..Default::default() };
    move_stage(session, id, to, &args).await.expect("move")
}

async fn exploring(session: &Session, project: &str, title: &str) -> Idea {
    let idea = create_idea_ticket(session, Some(project), NewIdea::new(title)).await.expect("idea");
    moved(session, &idea.id, "exploring", false).await
}

async fn add(session: &Session, id: &str, text: &str, impact: &str) -> (Idea, String) {
    let idea = add_assumption(session, id, text, impact, Some("Linh"), false).await.expect("assumption");
    let added = idea.assumption_records.last().expect("added").row.id.clone();
    (idea, added)
}

async fn mark(session: &Session, id: &str, assumption: &str, status: &str) -> Idea {
    update_assumption_status(session, id, assumption, status, Some("Tuan")).await.expect("status")
}

#[test]
fn the_stage_follows_readiness_between_exploring_and_ready_and_says_so() {
    run(async {
        let (session, p1) = fixture().await;
        let idea = exploring(&session, &p1, "Cost").await;
        let (idea, high) = add(&session, &idea.id, "People pay", "high").await;
        assert_eq!(idea.stage, "exploring");
        let before = trail(&idea).len();
        let idea = mark(&session, &idea.id, &high, "validated").await;
        assert_eq!((idea.stage.as_str(), idea.idea_status.as_str()), ("ready", "approved"));
        assert_eq!(
            since(&idea, before),
            ["Assumption marked as validated", "Readiness: Growing → Ready", "Stage: exploring → ready (by readiness)"]
        );
        let entries = trail(&idea);
        assert_eq!(entries[before + 2]["author"], "Tuan");
        assert_eq!(entries[before + 2]["meta"], json!({"from": "exploring", "to": "ready", "via": "readiness"}));
        // the move was not a person's, so there is nothing for Z to take back
        assert!(undo_last_move(&session, &idea.id, None, Some("Linh")).await.is_err());

        let (idea, second) = add(&session, &idea.id, "It is fast", "high").await;
        assert_eq!(idea.stage, "exploring");
        assert_eq!(mark(&session, &idea.id, &second, "validated").await.stage, "ready");
        assert_eq!(mark(&session, &idea.id, &second, "disproved").await.stage, "exploring");
        let idea = delete_assumption(&session, &idea.id, &second, Some("Linh")).await.expect("deleted");
        assert_eq!(idea.stage, "ready");
        let idea = delete_assumption(&session, &idea.id, &high, Some("Linh")).await.expect("deleted");
        assert_eq!(idea.stage, "exploring", "an idea with no assumption is never ready");
    });
}

#[test]
fn a_change_that_changes_nothing_records_nothing_and_an_edit_moves_nothing() {
    run(async {
        let (session, p1) = fixture().await;
        let idea = exploring(&session, &p1, "Quiet").await;
        let (idea, high) = add(&session, &idea.id, "People pay", "high").await;
        let idea = mark(&session, &idea.id, &high, "testing").await;
        let written = trail(&idea).len();
        let idea = mark(&session, &idea.id, &high, "testing").await;
        let idea = update_assumption(
            &session,
            &idea.id,
            &high,
            AssumptionChange {
                text: Some(" People pay "),
                impact: Some("high"),
                test_ticket_id: TestTicket::Set(None),
                status: None,
            },
            Some("Tuan"),
        )
        .await
        .expect("same values");
        let idea = assign_project(&session, &idea.id, Some(&p1), Some("Linh")).await.expect("same project");
        assert_eq!(trail(&idea).len(), written);
        let idea = record_outcome(&session, &idea.id, "worked", None, Some("Linh")).await.expect("outcome");
        let written = trail(&idea).len();
        let idea = record_outcome(&session, &idea.id, "worked", None, Some("Linh")).await.expect("outcome");
        assert_eq!(trail(&idea).len(), written);

        // made ready, moved back by hand: an edit of the words leaves it where the person put it
        mark(&session, &idea.id, &high, "validated").await;
        moved(&session, &idea.id, "exploring", false).await;
        let idea = update_assumption(
            &session,
            &idea.id,
            &high,
            AssumptionChange {
                text: Some("People pay monthly"),
                impact: None,
                test_ticket_id: TestTicket::Skip,
                status: None,
            },
            Some("Tuan"),
        )
        .await
        .expect("edited");
        assert_eq!(idea.stage, "exploring");
        assert_eq!(trail(&idea).last().expect("entry")["label"], "Assumption edited");
    });
}

#[test]
fn a_ready_that_a_person_or_a_deleted_ticket_decided_stays() {
    run(async {
        let (session, p1) = fixture().await;
        // without the checks
        let idea = exploring(&session, &p1, "Forced").await;
        let (_, high) = add(&session, &idea.id, "People pay", "high").await;
        moved(&session, &idea.id, "ready", true).await;
        assert_eq!(mark(&session, &idea.id, &high, "validated").await.stage, "ready");
        assert_eq!(mark(&session, &idea.id, &high, "disproved").await.stage, "ready");
        // parked and brought back by undo, it is still the forced Ready
        let args = MoveStage { author: Some("Linh"), park_until: Some("2999-01-01"), ..Default::default() };
        move_stage(&session, &idea.id, "parked", &args).await.expect("parked");
        undo_last_move(&session, &idea.id, None, Some("Linh")).await.expect("undone");
        mark(&session, &idea.id, &high, "validated").await;
        assert_eq!(mark(&session, &idea.id, &high, "untested").await.stage, "ready");

        // forced although the checks pass is not forced
        let idea = exploring(&session, &p1, "Passing").await;
        let (_, high) = add(&session, &idea.id, "People pay", "high").await;
        mark(&session, &idea.id, &high, "validated").await;
        moved(&session, &idea.id, "exploring", false).await;
        moved(&session, &idea.id, "ready", true).await;
        assert_eq!(mark(&session, &idea.id, &high, "disproved").await.stage, "exploring");

        // back in Ready because its ticket was deleted
        let idea = exploring(&session, &p1, "Deleted ticket").await;
        let (_, high) = add(&session, &idea.id, "People pay", "high").await;
        mark(&session, &idea.id, &high, "validated").await;
        let (idea, made, _) = promote(&session, &idea.id, &Promote { author: Some("Linh"), ..Default::default() })
            .await
            .expect("promote");
        let row = ticket::Entity::find_by_id(made.id.as_str()).one(&session).await.expect("read").expect("ticket");
        on_ticket_deleted(&session, &row).await.expect("deleted");
        session.commit().await.expect("commit");
        assert_eq!(mark(&session, &idea.id, &high, "disproved").await.stage, "ready");
    });
}

#[test]
fn no_other_stage_is_moved_by_assumptions() {
    run(async {
        let (session, p1) = fixture().await;
        let idea = create_idea_ticket(&session, Some(&p1), NewIdea::new("Inbox")).await.expect("idea");
        let (_, high) = add(&session, &idea.id, "People pay", "high").await;
        assert_eq!(mark(&session, &idea.id, &high, "validated").await.stage, "inbox");
        let idea = exploring(&session, &p1, "Parked").await;
        let args = MoveStage { author: Some("Linh"), park_until: Some("2999-01-01"), ..Default::default() };
        move_stage(&session, &idea.id, "parked", &args).await.expect("parked");
        let (_, high) = add(&session, &idea.id, "People pay", "high").await;
        let idea = mark(&session, &idea.id, &high, "validated").await;
        assert_eq!(idea.stage, "parked");
        assert_eq!(trail(&idea).last().expect("entry")["label"], "Readiness: Growing → Ready");
    });
}

#[test]
fn active_holds_parked_ideas_and_a_search_finds_what_was_archived_and_why() {
    run(async {
        let (session, p1) = fixture().await;
        let live = exploring(&session, &p1, "Emoji picker teams").await;
        let parked = exploring(&session, &p1, "Parked one").await;
        let args = MoveStage { author: Some("Linh"), park_until: Some("2999-01-01"), ..Default::default() };
        move_stage(&session, &parked.id, "parked", &args).await.expect("parked");
        let gone = exploring(&session, &p1, "Gantt view").await;
        let args = MoveStage {
            author: Some("Linh"),
            archive_reason: Some("too_big"),
            archive_note: Some("Wait until teams ask"),
            ..Default::default()
        };
        move_stage(&session, &gone.id, "archived", &args).await.expect("archived");

        let listed = async |q: Option<&str>| {
            let filter = ListFilter { project_id: Some(&p1), active: true, q, sort: "title", ..Default::default() };
            let ideas = list_ideas(&session, &filter).await.expect("list");
            ideas.iter().map(|i| i.row.title.clone()).collect::<Vec<_>>()
        };
        assert_eq!(listed(None).await, ["Emoji picker teams", "Parked one"]);
        assert_eq!(listed(Some("teams")).await, ["Emoji picker teams", "Gantt view"]);
        assert_eq!(listed(Some("too big")).await, ["Gantt view"]);
        let _ = live;

        let all = counts(&session).await.expect("counts");
        let mine = all["projects"].as_array().expect("projects").iter().find(|p| p["project_id"] == p1.as_str());
        assert_eq!(mine.expect("project")["active"], 2);
    });
}

#[test]
fn with_no_high_impact_assumption_the_open_one_of_the_highest_impact_is_next() {
    run(async {
        let (session, p1) = fixture().await;
        let idea = exploring(&session, &p1, "Low stakes").await;
        add(&session, &idea.id, "small", "low").await;
        let (idea, medium) = add(&session, &idea.id, "bigger", "medium").await;
        let readiness = idea_readiness(idea.assumptions());
        assert_eq!((readiness["high_open"].clone(), readiness["next_id"].clone()), (json!(0), json!(medium)));
    });
}

#[test]
fn the_activity_names_projects_sources_and_ai_text() {
    run(async {
        let (session, p1) = fixture().await;
        let mut source_ref = Map::new();
        source_ref.insert("label".into(), json!("AI limits"));
        let new = NewIdea { source: "doc", source_ref: Some(&source_ref), quick: true, ..NewIdea::new("T") };
        let idea = create_idea_ticket(&session, None, new).await.expect("idea");
        assert_eq!(since(&idea, 0), ["Created: From Doc “AI limits”, as a quick idea"]);
        let plain = create_idea_ticket(&session, None, NewIdea::new("T")).await.expect("idea");
        assert_eq!(since(&plain, 0), ["Idea created"]);

        let idea = assign_project(&session, &idea.id, Some(&p1), Some("Linh")).await.expect("assigned");
        let entry = trail(&idea).pop().expect("entry");
        assert_eq!(entry["label"], "Project: No project → P");
        assert_eq!(entry["meta"], json!({"from": "No project", "to": "P", "from_id": null, "to_id": p1}));

        let idea = add_assumption(&session, &idea.id, "Drafted", "low", Some("Linh"), true).await.expect("added");
        let entry = trail(&idea).into_iter().find(|e| e["label"] == "Assumption added from the AI chat");
        assert_eq!(entry.expect("entry")["ai"], true);
    });
}

#[test]
fn the_old_status_route_holds_a_ready_it_forced_and_drops_an_old_archive_note() {
    run(async {
        let (session, p1) = fixture().await;
        let idea = create_idea_ticket(&session, Some(&p1), NewIdea::new("Old board")).await.expect("idea");
        let (_, high) = add(&session, &idea.id, "People pay", "high").await;
        update_idea_status(&session, &idea.id, "in_review", None, Some("Linh")).await.expect("review");
        let idea = update_idea_status(&session, &idea.id, "approved", None, Some("Linh")).await.expect("approved");
        assert_eq!(
            trail(&idea).last().expect("entry")["label"],
            "Status changed: in_review → approved without the checks"
        );
        mark(&session, &idea.id, &high, "validated").await;
        assert_eq!(mark(&session, &idea.id, &high, "untested").await.stage, "ready");

        let gone = exploring(&session, &p1, "Archived once").await;
        let args = MoveStage {
            author: Some("Linh"),
            archive_reason: Some("too_big"),
            archive_note: Some("old words"),
            ..Default::default()
        };
        move_stage(&session, &gone.id, "archived", &args).await.expect("archived");
        let back = update_idea_status(&session, &gone.id, "draft", None, Some("Linh")).await.expect("restored");
        assert_eq!((back.stage.as_str(), back.row.archive_note.as_deref()), ("exploring", None));
    });
}
