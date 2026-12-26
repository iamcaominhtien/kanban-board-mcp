//! What the "Shape with AI" panel is told: who would answer, whether it may ask, what a request would read, what a
//! running request has done, and that a "what already exists" item says what kind of thing it is.

// Unix only: it starts shell scripts and links them (Windows CI only compiles the tests).
#![cfg(unix)]

mod common;

use std::time::Duration;

use kb_assist::assistant::ideas;
use kb_db::database;
use kb_db::entities::{ai_project_settings, idea_ticket};
use kb_db::sea_orm::{ActiveModelTrait, EntityTrait, Set};
use serde_json::json;

const BY: &str = "An Nguyen";

/// A project with an AI team working in a folder, one idea and one ticket with the idea's words.
async fn setup() -> (String, String) {
    let (pid, _) = common::project().await;
    common::team_of(&pid, "Claude Code · Backend", json!({})).await;
    let s = database::session();
    let mut row = idea_ticket::new();
    row.id = Set(format!("IDEA-{}", &kb_base::time::uuid4_hex()[..8]));
    row.project_id = Set(Some(pid.clone()));
    row.title = Set("Offline mode for the board".into());
    let id = row.insert(&s).await.expect("idea").id;
    s.commit().await.expect("commit");
    common::ticket(&pid, "Offline mode for the board", "todo").await;
    (pid, id)
}

fn answer(value: serde_json::Value) {
    common::fake(&[("FAKE_CLAUDE_ASSISTANT_JSON", &value.to_string())]);
}

#[tokio::test]
async fn the_status_names_the_team_and_a_pause_makes_it_unavailable() {
    let _guard = common::init().await;
    let (pid, _) = setup().await;
    let s = database::session();
    let st = ideas::status(&s, Some(&pid)).await.expect("status");
    assert_eq!((st["state"].as_str(), st["runner"].as_str()), (Some("on"), Some("Claude Code · Backend")));
    // no project of its own: the ideas are answered by Claude Code itself
    let s = database::session();
    let loose = ideas::status(&s, None).await.expect("status");
    assert!(loose["runner"].is_string());

    // a new team leaves the project's AI settings behind: pause everything there
    let s = database::session();
    let row = ai_project_settings::Entity::find_by_id(pid.as_str()).one(&s).await.expect("settings").expect("row");
    let mut row = kb_db::edit(row);
    row.paused_all = Set(true);
    row.update(&s).await.expect("pause");
    s.commit().await.expect("commit");
    let s = database::session();
    let paused = ideas::status(&s, Some(&pid)).await.expect("status");
    assert_eq!(paused["state"], "unavailable");
    assert!(paused["message"].as_str().expect("message").contains("paused"), "{paused:?}");
}

#[tokio::test]
async fn reading_counts_what_a_request_is_given_and_names_the_folder() {
    let _guard = common::init().await;
    let (_, id) = setup().await;
    let s = database::session();
    let reading = ideas::reading(&s, &id, BY).await.expect("reading");
    assert_eq!(reading["tickets"], 1, "{reading:?}");
    assert_eq!(reading["docs"], 0);
    assert!(reading["repo"].as_str().expect("folder name").starts_with("repo"), "{reading:?}");

    let s = database::session();
    let project = idea_ticket_project(&id).await;
    ideas::update_settings(&s, Some(&project), json!({"read_repo": false, "read_docs": false}).as_object().unwrap())
        .await
        .expect("settings");
    let s = database::session();
    let off = ideas::reading(&s, &id, BY).await.expect("reading");
    assert_eq!((off["tickets"].as_i64(), off["repo"].is_null()), (Some(0), true), "{off:?}");

    let s = database::session();
    assert!(ideas::reading(&s, "IDEA-none", BY).await.is_err());
}

async fn idea_ticket_project(id: &str) -> String {
    let s = database::session();
    let row = idea_ticket::Entity::find_by_id(id).one(&s).await.expect("idea").expect("row");
    row.project_id.expect("project")
}

#[tokio::test]
async fn a_running_request_tells_what_it_has_done_and_nothing_once_it_ends() {
    let _guard = common::init().await;
    let (_, id) = setup().await;
    common::fake(&[("FAKE_CLAUDE_ASSISTANT_WAIT", "30"), ("FAKE_CLAUDE_ASSISTANT_JSON", "{\"problem\":\"p\"}")]);
    let request = "req-panel-progress".to_string();
    let run = {
        let id = id.clone();
        async move {
            let s = database::session();
            ideas::shape(&s, &id, "problem", None, &[], BY).await
        }
    };
    let task = {
        let request = request.clone();
        tokio::spawn(async move { ideas::run_stoppable(Some(&request), run).await })
    };
    // the run is watched as soon as it exists
    let mut seen = false;
    for _ in 0..100 {
        tokio::time::sleep(Duration::from_millis(100)).await;
        let s = database::session();
        let now = ideas::progress(&s, &request, BY).await.expect("progress");
        assert!(now["cost"].is_null(), "no cost before the run reports one: {now:?}");
        if ideas::watching(&request) {
            seen = true;
            break;
        }
    }
    assert!(seen, "the run of the request was never watched");
    // somebody else's request is not theirs to watch
    let s = database::session();
    let other = ideas::progress(&s, &request, "Somebody Else").await.expect("progress");
    assert_eq!(other["steps"], json!([]));
    assert!(ideas::stop_shape(&request));
    let result = task.await.expect("task");
    assert!(result.is_err());
    assert!(!ideas::watching(&request));
    let s = database::session();
    let after = ideas::progress(&s, &request, BY).await.expect("progress");
    assert_eq!(after["steps"], json!([]));
}

#[tokio::test]
async fn what_already_exists_says_what_each_item_is() {
    let _guard = common::init().await;
    let (pid, id) = setup().await;
    // one ticket and one other idea with the same words: both are given to the AI as related work
    let ticket = common::ticket(&pid, "Offline mode for the board", "todo").await;
    let s = database::session();
    let mut other = idea_ticket::new();
    other.id = Set(format!("IDEA-{}", &kb_base::time::uuid4_hex()[..8]));
    other.project_id = Set(Some(pid.clone()));
    other.title = Set("Offline mode for the board".into());
    let other = other.insert(&s).await.expect("idea").id;
    s.commit().await.expect("commit");
    answer(json!({"summary": "s", "found": [
        {"id": ticket.id, "title": "a title the AI made up", "why": "same", "score": 0.9},
        {"id": other, "title": "x", "why": "same"},
        {"id": id, "title": "itself", "why": "x"},
        {"id": "KAN-999999", "title": "not on the board", "why": "made up"},
        {"id": "src/sync.ts", "title": "src/sync.ts", "why": "names it", "kind": "ticket"},
    ]}));
    let s = database::session();
    let out = ideas::shape(&s, &id, "exists", None, &[], BY).await.expect("exists");
    let items = out["items"].as_array().expect("items");
    let kinds: Vec<(&str, &str)> =
        items.iter().map(|i| (i["kind"].as_str().unwrap_or(""), i["id"].as_str().unwrap_or(""))).collect();
    assert_eq!(
        kinds,
        vec![
            ("ticket", ticket.id.as_str()),
            ("idea", other.as_str()),
            ("other", "KAN-999999"),
            ("repo", "src/sync.ts")
        ]
    );
    assert_eq!(items[0]["title"], "Offline mode for the board");
    assert!(items.iter().all(|i| i.get("score").is_none()), "{items:?}");
}

#[test]
fn the_progress_lists_the_search_and_the_answer_the_runner_writes() {
    let mut parser = kb_ai_run::stream::Parser::new("/repo", None);
    let line = json!({"type": "assistant", "message": {"content": [
        {"type": "tool_use", "id": "t1", "name": "Glob", "input": {"pattern": "**/*.ts"}},
        {"type": "tool_use", "id": "t2", "name": "StructuredOutput", "input": {"answer": "a"}},
    ]}});
    let rows = parser.parse(&line.to_string()).expect("line").rows;
    let phrases: Vec<String> = rows.iter().filter_map(ideas::step_phrase).collect();
    assert_eq!(phrases, vec!["Searched **/*.ts", "Writing the answer"]);
}

#[tokio::test]
async fn an_answer_with_values_of_the_wrong_type_is_cleaned_or_refused() {
    let _guard = common::init().await;
    let (_, id) = setup().await;
    answer(json!({"assumptions": [
        {"impact": "high"},
        {"text": 5},
        "a bare string",
        {"text": "People work offline", "impact": {"level": 1}, "cheapest_test": ["ask"]},
    ]}));
    let s = database::session();
    let out = ideas::shape(&s, &id, "assumptions", None, &[], BY).await.expect("assumptions");
    assert_eq!(out["assumptions"], json!([{"text": "People work offline", "impact": "medium"}]));

    for (kind, value) in [
        ("assumptions", json!({"assumptions": [{"impact": "high"}]})),
        ("assumptions", json!({"assumptions": "many"})),
        ("problem", json!({"problem": {"who": "us"}})),
        ("tests", json!({"tests": [{"assumption_id": "a"}]})),
        ("effort", json!({"effort": 3, "why": "w"})),
        ("ask", json!({"answer": ["x"]})),
        // the wrong keys for what was asked: no empty card either
        ("problem", json!({"answer": "x"})),
        ("effort", json!({"answer": "x"})),
        ("ask", json!({"why": "x"})),
        ("tests", json!({"answer": "x"})),
        ("exists", json!({"answer": "x"})),
    ] {
        answer(value.clone());
        let s = database::session();
        let question = (kind == "ask").then_some("why?");
        let got = ideas::shape(&s, &id, kind, question, &[], BY).await;
        assert!(got.is_err(), "{kind} {value}: {got:?}");
    }
}
