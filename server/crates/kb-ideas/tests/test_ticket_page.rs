//! What the page of a promoted ticket is told about its idea (`GET /api/idea-tickets/by-ticket/{id}`), and the text
//! Promote writes into that ticket.

mod common;

use common::{API, assumption, create_idea, create_project, id, stage};
use serde_json::{Value, json};
use testkit::{Server, skip_unless_available};

macro_rules! guard {
    ($name:literal) => {
        if !skip_unless_available($name) {
            return;
        }
    };
}

fn list(value: &Value) -> &Vec<Value> {
    value.as_array().unwrap_or_else(|| panic!("not a list: {value}"))
}

/// The `(kind, title, ref)` of each attachment.
fn attached(context: &Value) -> Vec<(String, String, String)> {
    let text = |a: &Value, key: &str| a[key].as_str().unwrap_or_default().to_string();
    list(&context["from_idea"]["attachments"])
        .iter()
        .map(|a| (text(a, "kind"), text(a, "title"), text(a, "ref")))
        .collect()
}

#[tokio::test]
async fn the_ticket_page_is_told_what_to_check_and_what_the_idea_holds() {
    guard!("the_ticket_page_is_told_what_to_check_and_what_the_idea_holds");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let other = create_project(&c).await;
    let idea = create_idea(&c, &id(&p), json!({"title": "Cost badge"})).await;
    let i = id(&idea);
    let fits = assumption(&c, &i, "Fits on the card", "low").await;
    let price = assumption(&c, &i, "People choose by price", "high").await;
    let table = assumption(&c, &i, "The table stays current", "high").await;
    c.patch(&format!("{API}/{i}/assumption-records/{}", id(&fits)), json!({"status": "validated"})).await;
    // the test of the second one lives in another project
    let elsewhere =
        c.post(&format!("/projects/{}/tickets", id(&other)), json!({"title": "Ask 3", "status": "in-progress"})).await;
    let elsewhere = elsewhere.json();
    let linked = c
        .patch(&format!("{API}/{i}/assumption-records/{}", id(&price)), json!({"test_ticket_id": id(&elsewhere)}))
        .await;
    assert_eq!(linked.status, 200, "{}", linked.text());
    let body = "How it looks:\n\n![Run card|320](sketch:sk_0a1b2c3d)\n\n[Flow](diagram:dg_0a1b2c3d)\n\n\
                ![sheet](/uploads/sheet.png)\n\n[a link](https://example.com/x.png)\n\n```\n![no](sketch:sk_ffffffff)\n```";
    let saved = c.patch(&format!("{API}/{i}/page"), json!({"body": body})).await;
    assert_eq!(saved.status, 200, "{}", saved.text());
    for evidence in [
        // already on the page: listed once
        json!({"kind": "sketch", "ref": "![Run card](sketch:sk_0a1b2c3d)", "title": "Run card"}),
        json!({"kind": "file", "ref": "/uploads/abc.png", "title": "mock.png"}),
        json!({"kind": "file", "ref": "/uploads/notes.pdf", "title": "notes.pdf"}),
    ] {
        let mut payload = evidence.clone();
        payload["assumption_ids"] = json!([id(&price)]);
        let added = c.post(&format!("{API}/{i}/evidence"), payload).await;
        assert!(added.status < 300, "{}", added.text());
    }
    c.post(&format!("{API}/{i}/vote"), json!({"voter": "Lan"})).await;
    stage(&c, &i, "exploring", json!({})).await;
    let made = c
        .post(&format!("{API}/{i}/promote"), json!({"acknowledge_not_ready": true, "sub_tickets": ["One part"]}))
        .await;
    assert_eq!(made.status, 201, "{}", made.text());
    let ticket = made.json()["ticket"].clone();
    let child = made.json()["sub_tickets"][0].clone();

    let before = c.get(&format!("{API}/by-ticket/{}", id(&ticket))).await.json();
    // answered after the ticket was made: it stays on the list, and was not "checked first"
    c.patch(&format!("{API}/{i}/assumption-records/{}", id(&table)), json!({"status": "validated"})).await;
    let after = c.get(&format!("{API}/by-ticket/{}", id(&ticket))).await.json();
    let split = c.get(&format!("{API}/by-ticket/{}", id(&child))).await.json();
    // the words change on the idea, and a late assumption is validated: the box stays linked, the count stays
    c.patch(&format!("{API}/{i}/assumption-records/{}", id(&price)), json!({"text": "People pick by price"})).await;
    let late = assumption(&c, &i, "Added later", "low").await;
    c.patch(&format!("{API}/{i}/assumption-records/{}", id(&late)), json!({"status": "validated"})).await;
    let reworded = c.get(&format!("{API}/by-ticket/{}", id(&ticket))).await.json();

    let from = &before["from_idea"];
    assert_eq!(
        (from["votes"].clone(), from["checked_first"].clone(), from["can_edit"].clone()),
        (json!(1), json!(1), json!(true))
    );
    let to_check = list(&from["to_check"]);
    assert_eq!(to_check.len(), 2);
    assert_eq!(to_check[0]["assumption_id"], price["id"]);
    assert_eq!(to_check[0]["checklist_item_id"], ticket["sub_tasks"][0]["id"]);
    assert_eq!(to_check[0]["test"], json!({"id": elsewhere["id"], "status": "in-progress", "project_id": other["id"]}));
    assert_eq!(to_check[1]["assumption_id"], table["id"]);
    assert_eq!(to_check[1]["test"], Value::Null);
    let own = |kind: &str, title: &str, address: &str| (kind.to_string(), title.to_string(), address.to_string());
    assert_eq!(
        attached(&before),
        vec![
            own("sketch", "Run card", "sketch:sk_0a1b2c3d"),
            own("diagram", "Flow", "diagram:dg_0a1b2c3d"),
            own("picture", "sheet", "/uploads/sheet.png"),
            own("picture", "mock.png", "/uploads/abc.png"),
        ]
    );
    assert_eq!(after["from_idea"]["to_check"][1]["status"], "validated");
    assert_eq!(after["from_idea"]["checked_first"], 1);
    let row = &reworded["from_idea"]["to_check"][0];
    assert_eq!(row["text"], "People pick by price");
    assert_eq!(row["checklist_item_id"], ticket["sub_tasks"][0]["id"]);
    assert_eq!(reworded["from_idea"]["checked_first"], 1);
    assert_eq!(split["from_idea"]["id"], i.as_str());
    assert_eq!(split["from_idea"]["to_check"], json!([]));
    assert_eq!(split["from_idea"]["attachments"], json!([]));
}

#[tokio::test]
async fn the_ticket_text_has_one_tick_per_line_and_no_repeated_title() {
    guard!("the_ticket_text_has_one_tick_per_line_and_no_repeated_title");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = create_idea(&c, &id(&p), json!({"title": "Only a title"})).await;
    let i = id(&idea);
    for text in ["It fits", "It is wanted"] {
        let a = assumption(&c, &i, text, "low").await;
        c.patch(&format!("{API}/{i}/assumption-records/{}", id(&a)), json!({"status": "validated"})).await;
    }

    let made = c.post(&format!("{API}/{i}/promote"), json!({"acknowledge_not_ready": true})).await;
    assert_eq!(made.status, 201, "{}", made.text());
    let text = made.json()["ticket"]["description"].as_str().expect("text").to_string();

    assert!(text.starts_with("### Already confirmed\n\n✓ It fits\n\n✓ It is wanted\n\n_From idea `"), "{text}");
}
