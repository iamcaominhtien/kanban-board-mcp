//! One entry in the log of the AIs for each MCP call that changes, creates or deletes a ticket or a Docs page
//! (issue #539): which fields, never the text; a call that only reads, or that fails, writes nothing.

mod common;

use common::{call, call_err};
use serde_json::{Value, json};

/// The entries of the log as `(action, target, detail)`, oldest first.
async fn log(server: &testkit::Server) -> Vec<(String, String, Value)> {
    let dump = server.dump_db().await;
    let mut rows = dump["ai_audit"].as_array().expect("ai_audit").clone();
    rows.sort_by_key(|r| r["seq"].as_i64());
    rows.iter()
        .map(|r| {
            let text = |name: &str| r[name].as_str().unwrap_or_default().to_string();
            (text("action"), text("target"), serde_json::from_str(&text("detail")).expect("detail"))
        })
        .collect()
}

/// The entries written since `seen`, which moves on to the end of the log.
async fn since(server: &testkit::Server, seen: &mut usize) -> Vec<(String, String, Value)> {
    let all = log(server).await;
    let new = all[*seen..].to_vec();
    *seen = all.len();
    new
}

fn one(new: &[(String, String, Value)], action: &str, target: &Value, fields: &[&str]) {
    assert_eq!(new.len(), 1, "{new:?}");
    let (got_action, got_target, detail) = &new[0];
    assert_eq!((got_action.as_str(), got_target.as_str()), (action, target.as_str().expect("an id")), "{detail}");
    assert_eq!(detail["fields"], json!(fields), "{detail}");
}

#[tokio::test]
async fn each_writing_call_on_a_ticket_adds_one_entry_and_a_read_adds_none() {
    let s = common::start().await;
    let mcp = s.mcp();
    let mut seen = 0;
    let project = call(&mcp, "manage_project", json!({"action": "create", "name": "Log", "prefix": "LOG"})).await;
    assert_eq!(since(&s, &mut seen).await, [], "a project is neither a ticket nor a page");

    let create = json!({"action": "create", "project_id": project["id"], "title": "SECRET-TITLE", "priority": "high"});
    let ticket = call(&mcp, "manage_ticket", create).await;
    let id = ticket["id"].clone();
    let new = since(&s, &mut seen).await;
    one(&new, "ticket_created", &id, &["priority", "title"]);
    assert_eq!(new[0].2["tool"], json!("manage_ticket"));

    let update = json!({"action": "update", "ticket_id": id, "description": "LONGTEXT-MARKER", "priority": "low"});
    call(&mcp, "manage_ticket", update).await;
    let new = since(&s, &mut seen).await;
    one(&new, "ticket_changed", &id, &["description", "priority"]);
    // a short field with what it was and what it is, a text only by its name
    assert_eq!(new[0].2["changes"], json!([{"field": "priority", "old": "high", "new": "low"}]));
    assert!(!new[0].2.to_string().contains("LONGTEXT-MARKER"));

    // a field that is emptied is named like any other, with what it was
    call(&mcp, "manage_ticket", json!({"action": "update", "ticket_id": id, "due_date": "2027-01-05"})).await;
    since(&s, &mut seen).await;
    call(&mcp, "manage_ticket", json!({"action": "update", "ticket_id": id, "clear_fields": ["due_date"]})).await;
    let new = since(&s, &mut seen).await;
    one(&new, "ticket_changed", &id, &["due_date"]);
    assert_eq!(new[0].2["changes"][0]["new"], Value::Null);
    assert!(new[0].2["changes"][0]["old"].as_str().is_some_and(|was| was.starts_with("2027-01-05")));

    let comment =
        json!({"ticket_id": id, "item": "comment", "action": "add", "text": "LONGTEXT-MARKER", "author": "a"});
    call(&mcp, "ticket_items", comment).await;
    one(&since(&s, &mut seen).await, "ticket_changed", &id, &["text"]);

    let two = json!({"ticket_id": id, "item": "criterion", "action": "add",
        "items": [{"text": "one"}, {"text": "two"}]});
    call(&mcp, "ticket_items", two).await;
    one(&since(&s, &mut seen).await, "ticket_changed", &id, &["text"]);

    call(&mcp, "get_ticket", json!({"ticket_id": id})).await;
    call(&mcp, "list_tickets", json!({"project_id": project["id"]})).await;
    call(&mcp, "get_projects", json!({})).await;
    assert_eq!(since(&s, &mut seen).await, [], "reading writes nothing");

    call_err(&mcp, "manage_ticket", json!({"action": "update", "ticket_id": "LOG-404", "title": "x"})).await;
    assert_eq!(since(&s, &mut seen).await, [], "a call that fails adds none");

    call(&mcp, "manage_ticket", json!({"action": "delete", "ticket_id": id})).await;
    one(&since(&s, &mut seen).await, "ticket_deleted", &id, &[]);
}

#[tokio::test]
async fn each_writing_call_on_a_docs_page_adds_one_entry() {
    let s = common::start().await;
    let mcp = s.mcp();
    let mut seen = 0;
    let project = call(&mcp, "manage_project", json!({"action": "create", "name": "Log", "prefix": "LOG"})).await;
    let create = json!({"action": "create", "project_id": project["id"], "title": "Page",
        "markdown": "LONGTEXT-MARKER"});
    let page = call(&mcp, "docs_write", create).await;
    let id = page["id"].clone();
    let new = since(&s, &mut seen).await;
    one(&new, "page_created", &id, &["markdown", "title"]);
    assert!(!new[0].2.to_string().contains("LONGTEXT-MARKER"));

    let comment = json!({"action": "comment", "page_id": id, "body": "LONGTEXT-MARKER"});
    call(&mcp, "docs_write", comment).await;
    let new = since(&s, &mut seen).await;
    one(&new, "page_changed", &id, &["body"]);
    assert!(!new[0].2.to_string().contains("LONGTEXT-MARKER"));

    call(&mcp, "docs_read", json!({"action": "get", "page_id": id})).await;
    call(&mcp, "docs_read", json!({"action": "list", "project_id": project["id"]})).await;
    call(&mcp, "docs_read", json!({"action": "search", "project_id": project["id"], "query": "Renamed"})).await;
    assert_eq!(since(&s, &mut seen).await, [], "reading writes nothing");

    call(&mcp, "docs_write", json!({"action": "delete", "page_id": id})).await;
    one(&since(&s, &mut seen).await, "page_deleted", &id, &[]);
}

/// Every call that changes a comment names only the comment or its thread: its page is looked up.
#[tokio::test]
async fn a_change_of_a_docs_comment_is_logged_on_its_page() {
    let s = common::start().await;
    let mcp = s.mcp();
    let mut seen = 0;
    let project = call(&mcp, "manage_project", json!({"action": "create", "name": "Log", "prefix": "LOG"})).await;
    let create = json!({"action": "create", "project_id": project["id"], "title": "Page", "markdown": "text"});
    let id = call(&mcp, "docs_write", create).await["id"].clone();
    let comment = json!({"action": "comment", "page_id": id, "body": "first", "quote": "text"});
    let thread = call(&mcp, "docs_write", comment).await;
    let thread_id = thread["id"].clone();
    since(&s, &mut seen).await;

    let reply = json!({"action": "reply", "thread_id": thread_id, "body": "second"});
    call(&mcp, "docs_write", reply).await;
    one(&since(&s, &mut seen).await, "page_changed", &id, &["body"]);
    let comments = s.dump_db().await;
    let comment_id = comments["docs_comment"]
        .as_array()
        .expect("comments")
        .iter()
        .find(|c| c["body"] == "second")
        .expect("it")["id"]
        .clone();
    since(&s, &mut seen).await;

    for (arguments, fields) in [
        (json!({"action": "edit_comment", "comment_id": comment_id, "body": "third"}), vec!["body"]),
        (json!({"action": "resolve", "thread_id": thread_id}), vec![]),
        (json!({"action": "reopen", "thread_id": thread_id}), vec![]),
        (json!({"action": "reply", "items": [{"thread_id": thread_id, "body": "fourth"}]}), vec!["body"]),
        (json!({"action": "delete_comment", "comment_id": comment_id}), vec![]),
    ] {
        call(&mcp, "docs_write", arguments.clone()).await;
        let new = since(&s, &mut seen).await;
        assert_eq!(new.len(), 1, "{arguments}: {new:?}");
        one(&new, "page_changed", &id, &fields);
    }
}

/// Two writers at the same moment: an entry says what its own call changed, not what the ticket held around it.
#[tokio::test]
async fn what_somebody_else_writes_at_the_same_moment_is_not_told_as_this_calls_change() {
    let s = common::start().await;
    let (mcp, person) = (s.mcp(), s.client());
    let project = call(&mcp, "manage_project", json!({"action": "create", "name": "Log", "prefix": "LOG"})).await;
    let create = json!({"action": "create", "project_id": project["id"], "title": "Two at once"});
    let ticket = call(&mcp, "manage_ticket", create).await;
    let id = ticket["id"].as_str().expect("an id");
    let path = format!("/tickets/{id}");
    for _ in 0..20 {
        let update = json!({"action": "update", "ticket_id": id, "priority": "low"});
        let theirs = person.patch(&path, json!({"priority": "critical"}));
        let (_, patched) = tokio::join!(call(&mcp, "manage_ticket", update), theirs);
        patched.assert_status(200);
    }
    // exactly what this AI's own writes are on the ticket's activity: its old values too, and none left out
    let dump = s.dump_db().await;
    let activity = dump["ticket"][0]["activity_log"].as_str().expect("an activity log");
    let activity: Vec<Value> = serde_json::from_str(activity).expect("activity");
    let own: Vec<Value> = activity
        .iter()
        .filter(|e| e["field"] == json!("priority") && e["to"] == json!("low"))
        .map(|e| json!({"field": "priority", "old": e["from"], "new": "low"}))
        .collect();
    assert!(!own.is_empty());
    assert_eq!(changes_told(&s).await, own);
}

/// Every change of a short field that the log tells, oldest first.
async fn changes_told(server: &testkit::Server) -> Vec<Value> {
    log(server).await.iter().filter_map(|(_, _, d)| d["changes"].as_array().cloned()).flatten().collect()
}

#[tokio::test]
async fn a_reopen_and_a_list_sent_as_text_tell_what_they_changed() {
    let s = common::start().await;
    let mcp = s.mcp();
    let project = call(&mcp, "manage_project", json!({"action": "create", "name": "Log", "prefix": "LOG"})).await;
    let create = json!({"action": "create", "project_id": project["id"], "title": "Again", "status": "done",
        "due_date": "2027-01-05"});
    let ticket = call(&mcp, "manage_ticket", create).await;
    let id = ticket["id"].clone();
    let mut seen = 0;
    since(&s, &mut seen).await;

    call(&mcp, "manage_ticket", json!({"action": "reopen", "ticket_id": id, "reason": "not done"})).await;
    let new = since(&s, &mut seen).await;
    assert_eq!(new[0].2["changes"], json!([{"field": "status", "old": "done", "new": "todo"}]), "{new:?}");

    // the status it has already is no change, and a list sent as JSON text is read as the tool reads it
    let update = json!({"action": "update", "ticket_id": id, "status": "todo", "clear_fields": "[\"due_date\"]"});
    call(&mcp, "manage_ticket", update).await;
    let new = since(&s, &mut seen).await;
    one(&new, "ticket_changed", &id, &["due_date", "status"]);
    let told = new[0].2["changes"].as_array().expect("changes");
    assert_eq!(told.len(), 1, "{told:?}");
    assert_eq!((&told[0]["field"], &told[0]["new"]), (&json!("due_date"), &Value::Null));
}
