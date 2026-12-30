//! The desk of Board AI (gh-540) through HTTP: the page's one answer, the visit, the three choices and the morning
//! note's block.

// Unix only: it starts shell scripts, makes files executable or links them (Windows CI only compiles the tests).
#![cfg(unix)]

mod http;

use std::time::Duration;

use http::{Fixture, poll, start, start_clocked};
use serde_json::{Value, json};

async fn desk(f: &Fixture, pid: &str) -> Value {
    let r = f.c.get(&format!("/projects/{pid}/board-ai")).await;
    r.assert_status(200);
    r.json()
}

async fn choose(f: &Fixture, pid: &str, mode: &str, first: bool) -> testkit::Resp {
    f.c.post(&format!("/projects/{pid}/board-ai/choose"), json!({"mode": mode, "first": first})).await
}

/// A critical ticket and a full round in which the AI proposes a lower priority; returns the ticket and the suggestion.
async fn suggestion(f: &Fixture, pid: &str) -> (String, String) {
    let one = f.ticket(pid, "Import data").await;
    f.c.patch(&format!("/tickets/{one}"), json!({"priority": "critical"})).await.assert_status(200);
    f.answer_json(&json!({
        "order": [], "insights": [], "summary": "One ticket waits.",
        "actions": [{"kind": "priority", "ticket_id": one, "new": "low", "reason": "Nobody waits for it."}],
    }));
    f.c.post(&format!("/projects/{pid}/ai/assist/health/run"), json!({})).await.assert_status(200);
    let listed = desk(f, pid).await;
    let items = listed["needs_yes"]["items"].as_array().expect("items").clone();
    let id = items.iter().find(|i| i["kind"] == "priority").and_then(|i| i["id"].as_str().map(str::to_string));
    (one, id.unwrap_or_else(|| panic!("no suggestion: {listed}")))
}

#[tokio::test]
async fn a_board_nobody_chose_for_is_quiet_and_says_so() {
    let Some(f) = start("a_board_nobody_chose_for_is_quiet_and_says_so", &[]).await else { return };
    let pid = f.board().await;
    let shown = desk(&f, &pid).await;
    assert_eq!((shown["chosen"].clone(), shown["mode"].clone()), (Value::Null, Value::Null), "{shown}");
    let lines = shown["day"]["text"].as_array().expect("lines");
    assert!(lines.len() == 1 && lines[0].as_str().is_some_and(|l| l.starts_with("All quiet.")), "{shown}");
    assert_eq!((shown["needs_yes"]["total"].clone(), shown["done"]["total"].clone()), (json!(0), json!(0)));
    assert_eq!((shown["can_change"].clone(), shown["no_team"].clone()), (json!(true), json!(false)));
    f.c.get("/projects/nothing/board-ai").await.assert_status(404);
}

#[tokio::test]
async fn the_first_choice_stands_and_a_reader_chooses_nothing() {
    let Some(f) = start("the_first_choice_stands_and_a_reader_chooses_nothing", &[]).await else { return };
    let pid = f.board().await;
    f.c.post(&format!("/projects/{pid}/members"), json!({"name": "Vera", "role": "viewer"})).await.assert_status(201);
    let vera = f.server.client().header("X-Actor", "Vera");
    let path = format!("/projects/{pid}/board-ai/choose");
    vera.post(&path, json!({"mode": "help", "first": true})).await.assert_status(403);
    assert_eq!(desk(&f, &pid).await["chosen"], Value::Null);

    choose(&f, &pid, "tell", true).await.assert_status(200);
    let shown = desk(&f, &pid).await;
    assert_eq!((shown["mode"].clone(), shown["ai_on"].clone()), (json!("tell"), json!(false)), "{shown}");
    assert!(shown["chosen"].is_string() && shown["chosen_by"] == "user", "{shown}");
    let taken = choose(&f, &pid, "help", true).await;
    taken.assert_status(409);
    assert_eq!(taken.detail()["mode"], "tell");
    assert_eq!(shown["day"]["text"][0], "Board AI looks after this board now.", "{shown}");
    // from Settings the choice is changed
    choose(&f, &pid, "help", false).await.assert_status(200);
    let shown = desk(&f, &pid).await;
    assert_eq!((shown["mode"].clone(), shown["ai_on"].clone()), (json!("help"), json!(true)), "{shown}");
    choose(&f, &pid, "off", false).await.assert_status(200);
    assert_eq!(desk(&f, &pid).await["day"]["text"], json!(["Board AI is off on this board."]));
}

#[tokio::test]
async fn done_for_you_starts_at_the_visit_before_and_the_number_drops_with_a_yes() {
    let name = "done_for_you_starts_at_the_visit_before_and_the_number_drops_with_a_yes";
    let Some(f) = start(name, &[]).await else { return };
    let pid = f.board().await;
    choose(&f, &pid, "help", true).await.assert_status(200);
    let visit = format!("/projects/{pid}/board-ai/visit");
    let first = f.c.post_empty(&visit).await;
    first.assert_status(200);
    assert_eq!(first.json()["since"], Value::Null);
    let (_, id) = suggestion(&f, &pid).await;
    let waiting = desk(&f, &pid).await["needs_yes"]["total"].as_u64().expect("total");
    f.c.post(&format!("/board-ai/actions/{id}/yes"), json!({})).await.assert_status(200);

    let shown = desk(&f, &pid).await;
    // the rules' comment asked because nobody had a critical ticket: the Yes lowered it, so that one goes with it
    assert_eq!((waiting, shown["needs_yes"]["total"].as_u64()), (2, Some(0)), "{shown}");
    let done = |shown: &Value| shown["done"]["items"].as_array().expect("done").iter().any(|i| i["id"] == id.as_str());
    assert!(done(&shown), "{shown}");

    let second = f.c.post_empty(&visit).await.json();
    assert!(second["since"].is_string(), "{second}");
    // the next visit starts after what was done, so it is not listed again
    let third = f.c.post_empty(&visit).await.json()["since"].as_str().expect("since").to_string();
    let after = f.c.get_query(&format!("/projects/{pid}/board-ai"), &[("since", &third)]).await.json();
    assert!(!done(&after), "{after}");
}

#[tokio::test]
async fn only_tell_me_changes_nothing_by_itself_and_asks_no_ai_for_a_day() {
    let Some(f) = start_clocked("only_tell_me_changes_nothing_by_itself_and_asks_no_ai_for_a_day").await else {
        return;
    };
    let pid = f.board().await;
    choose(&f, &pid, "tell", true).await.assert_status(200);
    let ticket = f.ticket(&pid, "Import data").await;
    f.c.patch(&format!("/tickets/{ticket}"), json!({"priority": "critical"})).await.assert_status(200);
    f.record();
    f.server.clock().forward(26);
    tokio::time::sleep(Duration::from_secs(4)).await;
    let shown = desk(&f, &pid).await;
    assert_eq!(shown["done"]["total"], 0, "{shown}");
    let done = f.c.get_query(&format!("/projects/{pid}/board-ai/actions"), &[("state", "done")]).await.json();
    assert_eq!(done["items"], json!([]), "{done}");
    assert!(f.prompts().is_empty(), "AI was asked: {:?}", f.prompts());
    assert_eq!(f.c.get(&format!("/tickets/{ticket}")).await.json()["priority"], "critical");
}

#[tokio::test]
async fn fifty_visits_and_fifty_saves_at_once_lose_nothing() {
    let Some(f) = start("fifty_visits_and_fifty_saves_at_once_lose_nothing", &[]).await else { return };
    let pid = f.board().await;
    choose(&f, &pid, "help", true).await.assert_status(200);
    let (visit, assist) = (format!("/projects/{pid}/board-ai/visit"), format!("/projects/{pid}/ai/assist"));
    let visits = (0..50).map(|_| f.c.post_empty(&visit));
    // fifty saves of five settings, each always to the same value: a save that was lost shows
    let settings = [
        json!({"stuck_days": 4}),
        json!({"wip_limit": 5}),
        json!({"return_if_worse": false}),
        json!({"badge_toast": false}),
        json!({"max_insights": 7}),
    ];
    let saves = (0..50).map(|n| f.c.patch(&assist, json!({"health": settings[n % settings.len()]})));
    let (seen, saved) = tokio::join!(futures::future::join_all(visits), futures::future::join_all(saves));
    for r in seen.iter().chain(&saved) {
        r.assert_status(200);
    }
    let shown = desk(&f, &pid).await;
    assert_eq!((shown["mode"].clone(), shown["chosen_by"].clone()), (json!("help"), json!("user")), "{shown}");
    let kept = f.c.get(&assist).await.json()["health"].clone();
    for (key, value) in settings.iter().flat_map(|s| s.as_object().expect("a setting")) {
        assert_eq!(&kept[key], value, "{key}: {kept}");
    }
}

/// The morning notes of the person, newest first.
async fn notes(f: &Fixture) -> Vec<Value> {
    let listed = f.c.get("/notifications").await.json();
    let rows = listed["items"].as_array().cloned().unwrap_or_default();
    rows.into_iter().filter(|r| r["kind"] == "morning_note").collect()
}

#[tokio::test]
async fn one_morning_note_says_what_needs_a_yes_and_leads_to_the_desk() {
    let Some(f) = start_clocked("one_morning_note_says_what_needs_a_yes_and_leads_to_the_desk").await else { return };
    let pid = f.board().await;
    // the note is always due: a choice made now takes today's, so tomorrow's is the first
    f.c.patch(&format!("/projects/{pid}/ai/settings"), json!({"morning_note": "00:00"})).await.assert_status(200);
    let ai = json!({"health": {"ai": true}});
    f.c.patch(&format!("/projects/{pid}/ai/assist"), ai).await.assert_status(200);
    suggestion(&f, &pid).await;
    // nothing before somebody chose
    tokio::time::sleep(Duration::from_secs(3)).await;
    assert!(notes(&f).await.is_empty());
    choose(&f, &pid, "help", true).await.assert_status(200);
    tokio::time::sleep(Duration::from_secs(3)).await;
    assert!(notes(&f).await.is_empty(), "no morning note seconds after the choice");
    f.server.clock().forward(24);
    let found = poll(|| async { Some(notes(&f).await).filter(|n| !n.is_empty()).map(Value::Array) }).await;
    let note = &found.as_array().expect("notes")[0];
    assert_eq!(note["data"]["board"], true, "{note}");
    assert!(note["body"].as_str().is_some_and(|b| b.contains("your yes.")), "{note}");
    tokio::time::sleep(Duration::from_secs(3)).await;
    assert_eq!(notes(&f).await.len(), 1);
}
