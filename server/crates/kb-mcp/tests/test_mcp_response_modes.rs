//! KBM-41: what a write tool tells back (`response`: card, id, full) and what `get_ticket` returns (`fields`, no
//! empty keys).

mod common;

use common::{call, call_err};
use serde_json::{Value, json};

/// Calls a write tool with `response="id"`; the answer is a plain text, not JSON.
async fn line(mcp: &testkit::Mcp, tool: &str, arguments: Value) -> String {
    let result = mcp.call_tool(tool, arguments.clone()).await;
    assert!(!result.is_error, "{tool} {arguments}: {}", result.text);
    result.text
}

/// A one-line answer: a text of at most 300 characters.
fn short_line(line: &str) -> &str {
    assert!(line.starts_with("ok "), "{line}");
    assert!(line.chars().count() < 300, "{line}");
    line
}

#[tokio::test]
async fn the_id_answer_is_one_short_line_for_every_write_tool() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_, t) = common::rest_ticket(&c, "t", "RSP", json!({})).await;
    let i = t["id"].as_str().expect("an id");
    let long = "x".repeat(2000);
    let medium = "x".repeat(450);

    let comment = line(
        &mcp,
        "ticket_items",
        json!({"ticket_id": i, "item": "comment", "action": "add", "text": long, "author": "me", "response": "id"}),
    )
    .await;
    assert!(short_line(&comment).contains("comment add"), "{comment}");
    for (item, args) in [
        ("work_log", json!({"author": "me", "role": "Developer", "note": long})),
        ("criterion", json!({"text": medium})),
        ("sub_task", json!({"text": medium})),
        ("test_case", json!({"title": "case", "description": long, "expected_result": "ok"})),
    ] {
        let mut body = json!({"ticket_id": i, "item": item, "action": "add", "response": "id"});
        for (k, v) in args.as_object().expect("an object") {
            body[k] = v.clone();
        }
        let answer = line(&mcp, "ticket_items", body).await;
        assert!(short_line(&answer).contains(&format!("{item} add")), "{item}: {answer}");
    }
    let updated =
        line(&mcp, "manage_ticket", json!({"action": "update", "ticket_id": i, "status": "todo", "response": "id"}))
            .await;
    assert!(short_line(&updated).contains(&format!("ok {i} update status=todo")), "{updated}");
    let branch =
        line(&mcp, "ticket_branches", json!({"ticket_id": i, "action": "add", "name": "feat/x", "response": "id"}))
            .await;
    assert!(short_line(&branch).contains("branch add"), "{branch}");
    let made = line(
        &mcp,
        "manage_ticket",
        json!({"action": "create", "project_id": t["project_id"], "title": "n", "acceptance_criteria": ["a"], "response": "id"}),
    )
    .await;
    assert!(short_line(&made).contains("criteria="), "{made}");
}

#[tokio::test]
async fn full_is_the_whole_ticket_and_the_default_is_the_card() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_, t) = common::rest_ticket(&c, "t", "RSF", json!({})).await;
    let i = t["id"].as_str().expect("an id");
    let args = |response: Option<&str>| {
        let mut body = json!({"ticket_id": i, "item": "comment", "action": "add", "text": "hi", "author": "me"});
        if let Some(response) = response {
            body["response"] = json!(response);
        }
        body
    };
    let card = call(&mcp, "ticket_items", args(None)).await;
    assert_eq!(card["ticket"]["id"], json!(i));
    assert!(card["ticket"].get("description").is_none() && card["comment"]["text"] == "hi", "{card}");
    assert_eq!(call(&mcp, "ticket_items", args(Some("card"))).await["ticket"]["id"], json!(i));
    let full = call(&mcp, "ticket_items", args(Some("full"))).await;
    assert_eq!(full["id"], json!(i));
    for key in ["comments", "acceptance_criteria", "work_log", "description"] {
        assert!(full.get(key).is_some(), "full has {key}");
    }
    assert_eq!(full["comments"].as_array().map(Vec::len), Some(3));
}

#[tokio::test]
async fn an_unknown_response_is_refused_with_the_valid_ones() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_, t) = common::rest_ticket(&c, "t", "RSE", json!({})).await;
    let i = t["id"].as_str().expect("an id");
    for (tool, body) in [
        ("manage_ticket", json!({"action": "update", "ticket_id": i, "status": "todo"})),
        ("ticket_items", json!({"ticket_id": i, "item": "comment", "text": "x", "author": "me"})),
        ("ticket_branches", json!({"ticket_id": i, "action": "add", "name": "b"})),
    ] {
        let mut body = body;
        body["response"] = json!("brief");
        let text = call_err(&mcp, tool, body).await;
        assert!(text.contains("'card', 'id' or 'full'"), "{tool}: {text}");
    }
}

#[tokio::test]
async fn get_ticket_fields_returns_only_what_is_asked_and_the_default_leaves_out_empty_keys() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_, t) = common::rest_ticket(&c, "t", "RSG", json!({})).await;
    let i = t["id"].as_str().expect("an id");
    call(&mcp, "ticket_items", json!({"ticket_id": i, "item": "criterion", "action": "add", "text": "works"})).await;

    let some = call(&mcp, "get_ticket", json!({"ticket_id": i, "fields": ["acceptance_criteria"]})).await;
    let mut keys: Vec<&str> = some.as_object().expect("an object").keys().map(String::as_str).collect();
    keys.sort_unstable();
    assert_eq!(keys, ["acceptance_criteria", "id", "status", "title"]);
    let with_log =
        call(&mcp, "get_ticket", json!({"ticket_id": i, "fields": ["test_cases"], "activity_limit": 3})).await;
    assert!(with_log.get("activity_log").is_some() && with_log.get("test_cases").is_some(), "{with_log}");
    let named = call(&mcp, "get_ticket", json!({"ticket_id": i, "fields": ["activity_log"]})).await;
    assert!(named["activity_log"].is_array());

    // keys that only exist when they have something to show are not mistakes
    let sometimes = call(&mcp, "get_ticket", json!({"ticket_id": i, "fields": ["docs", "files", "worktree"]})).await;
    assert_eq!(sometimes["id"], json!(i));
    let text = call_err(&mcp, "get_ticket", json!({"ticket_id": i, "fields": ["nope"]})).await;
    assert!(text.contains("nope") && text.contains("Valid:"), "{text}");
    let text = call_err(&mcp, "get_ticket", json!({"ticket_id": i, "view": "comments", "fields": ["id"]})).await;
    assert!(text.contains("fields"), "{text}");

    let whole = call(&mcp, "get_ticket", json!({"ticket_id": i})).await;
    for (key, value) in whole.as_object().expect("an object") {
        let empty = value.is_null() || value == "" || value == &json!([]) || value == &json!({});
        assert!(!empty || key == "activity_log", "{key} is empty");
    }
    assert_eq!(whole["acceptance_criteria"][0]["text"], "works");
}

#[tokio::test]
async fn the_id_answer_is_a_line_for_every_manage_ticket_action_and_a_batch_row_may_ask_for_it() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_, t) = common::rest_ticket(&c, "t", "RSB", json!({})).await;
    let i = t["id"].as_str().expect("an id");
    let other = common::rest_ticket_in(&c, &t["project_id"], "u", json!({})).await;
    let j = other["id"].as_str().expect("an id");
    for body in [
        json!({"action": "workspace", "ticket_id": i}),
        json!({"action": "link", "ticket_id": i, "target_id": j, "relation_type": "relates_to"}),
        json!({"action": "delete", "ticket_id": j}),
    ] {
        let mut body = body;
        body["response"] = json!("id");
        let answer = line(&mcp, "manage_ticket", body.clone()).await;
        assert!(short_line(&answer).starts_with("ok "), "{body}: {answer}");
    }
    let rows = call(
        &mcp,
        "ticket_items",
        json!({"ticket_id": i, "item": "comment", "action": "add", "author": "me",
               "items": [{"text": "a", "response": "id"}, {"text": "b"}]}),
    )
    .await;
    assert_eq!(rows["done"], 2, "{rows}");
    assert!(rows["results"][0]["result"].is_string(), "{rows}");
    assert!(rows["results"][1]["result"].is_object(), "{rows}");
}

#[tokio::test]
async fn a_null_response_is_the_default_card() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_, t) = common::rest_ticket(&c, "t", "RSN", json!({})).await;
    let i = t["id"].as_str().expect("an id");
    let answer = call(
        &mcp,
        "ticket_items",
        json!({"ticket_id": i, "item": "comment", "action": "add", "text": "x", "author": "me", "response": null}),
    )
    .await;
    assert_eq!(answer["ticket"]["id"], json!(i), "{answer}");
}
