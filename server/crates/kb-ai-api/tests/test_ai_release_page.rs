//! What the release page needs from the server (issue #500): what is at work, the pictures and when the owner opened
//! them, the note that the first part is ready, and the list of a closed release, through the routes.

// Unix only: it starts shell commands (Windows CI only compiles the tests).
#![cfg(unix)]

mod common;

use common::releases::{draft, running_by_hand};
use common::{exec, scalar, until};
use serde_json::{Value, json};

const PICTURE: &str = "/uploads/first-part.png";

async fn notes(c: &testkit::Client) -> Vec<Value> {
    let panel = c.get("/notifications?view=panel&tab=all").await.json();
    panel["items"].as_array().expect("items").iter().filter(|item| item["kind"] == "first_part").cloned().collect()
}

#[tokio::test]
async fn test_the_first_joined_part_is_told_once_and_a_look_before_the_last_pass_is_kept() {
    let Some(b) = draft("page_first", 2, "true").await else { return };
    let c = &b.f.c;
    // set while it is a draft: a change of the goal of a running release pauses it
    let goal = json!({"field": "goal", "value": "Filters stay.", "was": ""});
    c.put(&format!("/releases/{}/goal", b.key), goal).await.assert_status(200);
    b.keep_for_me().await;
    b.act("approve", json!({})).await.assert_status(200);
    let first = b.tickets[0].clone();
    let view = b.view().await;
    let ticket = &view["tickets"][0];
    assert_eq!((&ticket["picture"], &ticket["shown_at"]), (&Value::Null, &Value::Null), "{view}");
    assert_eq!(
        ticket["work"],
        json!({"role": null, "glyph": null, "review_round": 0, "subtasks_done": 0, "subtasks": 0})
    );
    assert_eq!((&view["asked"], &view["chose"]), (&json!([]), &json!([])));

    let case = json!([{"id": "c1", "code": "TC-1", "title": "Last look", "status": "pass",
        "proof": format!("![it works]({PICTURE})"), "updated_at": "2026-01-01T00:00:00.000000+00:00"}]);
    exec(&b.f.server, "UPDATE ticket SET test_cases = ? WHERE id = ?", &[json!(case.to_string()), json!(first)]).await;
    exec(&b.f.server, "UPDATE release_ticket SET state = 'in' WHERE ticket_id = ?", &[json!(first)]).await;
    until(30, async || !notes(c).await.is_empty()).await;
    let note = notes(c).await.remove(0);
    assert_eq!(note["title"], "First part is ready to look at", "{note}");
    assert_eq!(note["body"], "Filters that stay: Ticket 0", "{note}");
    assert_eq!(note["data"]["picture"], json!(first), "{note}");
    assert_eq!(b.view().await["tickets"][0]["picture"], PICTURE);

    b.act("seen", json!({"pictures": [PICTURE]})).await.assert_status(200);
    let shown = b.view().await["tickets"][0]["shown_at"].clone();
    assert!(shown.as_str().is_some_and(|at| !at.is_empty()), "{shown}");
    // a second look keeps the first time, and no second note comes
    b.act("seen", json!({"pictures": [PICTURE]})).await.assert_status(200);
    assert_eq!(b.view().await["tickets"][0]["shown_at"], shown);
    tokio::time::sleep(std::time::Duration::from_secs(3)).await;
    assert_eq!(notes(c).await.len(), 1);
    let sql = "SELECT last_look FROM release WHERE ticket_id = ?";
    let look = scalar(&b.f.server, sql, &[json!(b.key)]).await;
    let look: Value = serde_json::from_str(look.as_str().expect("JSON")).expect("JSON");
    assert_eq!(look["opened"], json!([]), "the line of the list counts after the pass: {look}");
}

#[tokio::test]
async fn test_a_release_without_a_goal_gets_no_note_as_it_opens_as_the_plain_list() {
    let Some(b) = running_by_hand("page_no_goal", 2, "true").await else { return };
    let case = json!([{"id": "c1", "code": "TC-1", "title": "Last look", "status": "pass",
        "proof": format!("![it works]({PICTURE})"), "updated_at": "2026-01-01T00:00:00.000000+00:00"}]);
    let first = b.tickets[0].clone();
    exec(&b.f.server, "UPDATE ticket SET test_cases = ? WHERE id = ?", &[json!(case.to_string()), json!(first)]).await;
    exec(&b.f.server, "UPDATE release_ticket SET state = 'in' WHERE ticket_id = ?", &[json!(first)]).await;
    // longer than one round of the driver
    tokio::time::sleep(std::time::Duration::from_secs(13)).await;
    assert_eq!(notes(&b.f.c).await, Vec::<Value>::new());
}

#[tokio::test]
async fn test_the_list_of_a_closed_release_offers_nothing_to_press() {
    let Some(b) = running_by_hand("page_closed", 2, "true").await else { return };
    b.act("close", json!({})).await.assert_status(200);
    let list = b.f.c.get(&format!("/releases/{}/before-go", b.key)).await.json();
    let line = |key: &str| {
        let lines = list["lines"].as_array().expect("lines");
        lines.iter().find(|line| line["key"] == key).cloned().expect("the line")
    };
    assert_eq!(line("tickets")["text"], "2 not in it", "{list}");
    for key in ["last_pass", "pictures"] {
        let line = line(key);
        assert_eq!((&line["state"], &line["text"]), (&json!("open"), &json!("The release is closed")), "{list}");
        assert_eq!((&line["fix"], &line["retry"]), (&Value::Null, &Value::Null), "{list}");
    }
}

#[tokio::test]
async fn test_a_question_of_the_last_pass_waits_for_the_person_and_is_not_ready_to_go() {
    let Some(b) = draft("page_asks", 1, "true").await else { return };
    // the run says it has a question and writes it as words only
    b.ctl.set(&[("FAKE_CLAUDE_RELEASE_LAST", r#"{"asks": []}"#)]);
    // the release's own driver gives the ticket out, then starts the last pass
    b.act("approve", json!({})).await.assert_status(200);
    let list = async || b.f.c.get(&format!("/releases/{}/before-go", b.key)).await.json();
    let last_pass = async || {
        let list = list().await;
        let line = list["lines"].as_array().expect("lines").iter().find(|line| line["key"] == "last_pass");
        line.expect("the last pass")["text"].as_str().unwrap_or_default().to_string()
    };
    until(40, async || last_pass().await == "The last pass waits for your answer.").await;
    assert_eq!(list().await["ok"], false);
    let view = b.view().await;
    assert_eq!((&view["state"], &view["questions"]), (&json!("ready"), &json!(1)), "{view}");
}
