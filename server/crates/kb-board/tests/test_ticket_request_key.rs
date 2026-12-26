//! A ticket create named with a `request_key`: sent twice it makes one ticket (the answer to the first call was lost,
//! or slow), and a call without a key behaves as before.

mod common;

use common::{id, new_ticket, project};
use serde_json::{Value, json};
use testkit::{Client, Server, skip_unless_available};

async fn titles(c: &Client, pid: &str) -> Vec<String> {
    let list = c.get(&format!("/projects/{pid}/tickets")).await.json();
    list.as_array().expect("list").iter().map(|t| t["title"].as_str().unwrap_or("").to_string()).collect()
}

fn body(title: &str, key: &str) -> Value {
    json!({"title": title, "type": "bug", "tags": ["a"], "request_key": key})
}

#[tokio::test]
async fn the_same_create_sent_twice_makes_one_ticket() {
    if !skip_unless_available("the_same_create_sent_twice_makes_one_ticket") {
        return;
    }
    let s = Server::start().await;
    let c = s.client();
    let pid = id(&project(&c, "Keys", "KEY").await);
    let first = new_ticket(&c, &pid, body("Once", "k1")).await;
    let again = new_ticket(&c, &pid, body("Once", "k1")).await;
    assert_eq!(first, again);
    assert_eq!(titles(&c, &pid).await, ["Once"]);
    // the number a second ticket would have taken is still free
    assert_eq!(new_ticket(&c, &pid, json!({"title": "Next"})).await["id"], "KEY-2");
}

#[tokio::test]
async fn two_creates_at_the_same_moment_make_one_ticket() {
    if !skip_unless_available("two_creates_at_the_same_moment_make_one_ticket") {
        return;
    }
    let s = Server::start().await;
    let c = s.client();
    let pid = id(&project(&c, "Keys", "KEY").await);
    let path = format!("/projects/{pid}/tickets");
    for round in 0..5 {
        let sent = body(&format!("Round {round}"), &format!("k{round}"));
        let (a, b) = tokio::join!(c.post(&path, sent.clone()), c.post(&path, sent.clone()));
        assert_eq!((a.status, b.status), (201, 201), "{} {}", a.text(), b.text());
        assert_eq!(a.json()["id"], b.json()["id"]);
    }
    assert_eq!(titles(&c, &pid).await.len(), 5);
}

#[tokio::test]
async fn a_key_used_for_other_fields_is_refused_and_makes_nothing() {
    if !skip_unless_available("a_key_used_for_other_fields_is_refused_and_makes_nothing") {
        return;
    }
    let s = Server::start().await;
    let c = s.client();
    let pid = id(&project(&c, "Keys", "KEY").await);
    let first = new_ticket(&c, &pid, body("As typed", "k1")).await;
    let r = c.post(&format!("/projects/{pid}/tickets"), body("Typed more", "k1")).await;
    assert_eq!(r.status, 409, "{}", r.text());
    assert_eq!(r.detail()["code"], "request_key_used");
    assert_eq!(r.detail()["ticket_id"], first["id"]);
    assert_eq!(titles(&c, &pid).await, ["As typed"]);
}

#[tokio::test]
async fn a_key_is_per_project_and_forgets_a_deleted_ticket_and_is_optional() {
    if !skip_unless_available("a_key_is_per_project_and_forgets_a_deleted_ticket_and_is_optional") {
        return;
    }
    let s = Server::start().await;
    let c = s.client();
    let pid = id(&project(&c, "Keys", "KEY").await);
    let other = id(&project(&c, "Other", "OTH").await);
    let first = new_ticket(&c, &pid, body("T", "k1")).await;
    assert_eq!(new_ticket(&c, &other, body("T", "k1")).await["id"], "OTH-1");
    assert_eq!(c.delete(&format!("/tickets/{}", id(&first))).await.status, 204);
    assert_eq!(new_ticket(&c, &pid, body("T", "k1")).await["id"], "KEY-2");
    // no key: every call makes a ticket, as before
    new_ticket(&c, &pid, json!({"title": "T"})).await;
    new_ticket(&c, &pid, json!({"title": "T"})).await;
    assert_eq!(titles(&c, &pid).await.len(), 3);
    let long = c.post(&format!("/projects/{pid}/tickets"), body("T", &"k".repeat(129))).await;
    assert_eq!(long.status, 422, "{}", long.text());
}

#[tokio::test]
async fn a_create_that_failed_leaves_its_key_free() {
    if !skip_unless_available("a_create_that_failed_leaves_its_key_free") {
        return;
    }
    let s = Server::start().await;
    let c = s.client();
    let pid = id(&project(&c, "Keys", "KEY").await);
    let r = c.post(&format!("/projects/{pid}/tickets"), body(" ", "k1")).await;
    assert_eq!(r.status, 400, "{}", r.text());
    assert_eq!(new_ticket(&c, &pid, body("Now with a title", "k1")).await["id"], "KEY-1");
}
