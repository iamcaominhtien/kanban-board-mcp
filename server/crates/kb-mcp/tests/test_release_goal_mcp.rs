//! `ticket_items(item='goal')` (issue #495): an AI reads the goal page of a release and writes it, only while the
//! release is a draft, and never over what a person wrote.

use serde_json::{Value, json};
use testkit::{Mcp, Server, skip_unless_available};

async fn call(mcp: &Mcp, arguments: Value) -> Value {
    let result = mcp.call_tool("ticket_items", arguments).await;
    assert!(!result.is_error, "{}", result.text);
    result.json()
}

async fn refused(mcp: &Mcp, arguments: Value) -> String {
    let result = mcp.call_tool("ticket_items", arguments).await;
    assert!(result.is_error, "{}", result.text);
    result.text
}

#[tokio::test]
async fn an_ai_writes_the_goal_of_a_draft_and_keeps_the_owners_words() {
    if !skip_unless_available("release_goal_mcp") {
        return;
    }
    let s = Server::start().await;
    let c = s.client();
    let project = c.post("/projects", json!({"name": "Proof", "prefix": "PRF", "color": "#2E6F40"})).await.json();
    let pid = project["id"].as_str().expect("project").to_string();
    let release = json!({"project_id": pid, "title": "Filters that stay", "version": "5.12"});
    let made = c.post("/releases", release).await;
    made.assert_status(201);
    let key = made.json()["key"].as_str().expect("key").to_string();
    let typed = json!({"field": "goal", "value": "Filters stay", "was": ""});
    c.put(&format!("/releases/{key}/goal"), typed).await.assert_status(200);
    let mcp = s.mcp();

    let page = json!({"item": "goal", "action": "write", "ticket_id": key,
        "goal": {"goal": "Another goal", "done_when": ["A filter survives a reload"]},
        "said": "Filters stay.",
        "points": [{"text": "Per person?", "options": [
            {"label": "Yes", "suggested": true, "line": "Per person"}, {"label": "No"}]}]});
    let written = call(&mcp, page.clone()).await;
    assert_eq!(written["kept_as_written"], json!(["goal"]));
    assert_eq!(written["goal"]["goal"], "Filters stay");
    assert_eq!(written["goal"]["done_when"], json!(["A filter survives a reload"]));

    let read = call(&mcp, json!({"item": "goal", "action": "read", "ticket_id": key})).await;
    assert_eq!(read["said"], "Filters stay.");
    assert_eq!(read["points"][0]["text"], "Per person?");

    // one answer only is no point, and nothing of such a write is kept
    let mut one = page.clone();
    one["said"] = json!("Changed");
    one["points"] = json!([{"text": "Why?", "options": [{"label": "Because"}]}]);
    refused(&mcp, one).await;
    assert_eq!(call(&mcp, json!({"item": "goal", "action": "read", "ticket_id": key})).await["said"], "Filters stay.");

    let task = c.post(&format!("/projects/{pid}/tickets"), json!({"title": "A task"})).await.json();
    let task = task["id"].as_str().expect("ticket").to_string();
    refused(&mcp, json!({"item": "goal", "action": "read", "ticket_id": task})).await;

    let url = format!("/releases/{key}/approve");
    let approved = c.post(&url, json!({})).await;
    // without a repository a release cannot be approved: the state is set where the check does not look
    if approved.status != 200 {
        let mut db = sqlx::sqlite::SqliteConnectOptions::new().filename(s.db_path());
        db = db.foreign_keys(false);
        let mut connection = sqlx::ConnectOptions::connect(&db).await.expect("open the database");
        sqlx::query("UPDATE release SET state = 'running'").execute(&mut connection).await.expect("approved");
    }
    let why = refused(&mcp, page).await;
    assert!(why.contains("Only the goal of a release that is not approved yet can be written by AI."), "{why}");
}
