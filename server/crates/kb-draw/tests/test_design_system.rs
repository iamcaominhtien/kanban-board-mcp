//! Saving a canvas's Design System with a base revision: a stale one is refused and changes nothing.

use serde_json::{Value, json};
use testkit::{Server, skip_unless_available};

fn colours(value: &str) -> Value {
    json!([{"name": "--color-primary", "value": value, "group": "color"}])
}

#[tokio::test]
async fn test_a_save_from_an_old_revision_is_refused_and_changes_nothing() {
    if !skip_unless_available("test_a_save_from_an_old_revision_is_refused_and_changes_nothing") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let body = json!({"owner_kind": "doc", "owner_id": "page-1", "title": "Flow"});
    let made = c.post("/canvases", body).await;
    made.assert_status(201);
    let cid = made.json()["id"].as_str().expect("an id").to_string();
    let path = format!("/canvases/{cid}/design-system");

    let first = c.put(&path, json!({"tokens": colours("#111111"), "base_rev": 0})).await;
    first.assert_status(200);
    assert_eq!(first.json()["rev"], json!(1));

    let stale = c.put(&path, json!({"tokens": colours("#222222"), "base_rev": 0})).await;
    stale.assert_status(409);
    let detail = &stale.json()["detail"];
    assert_eq!(detail["code"], json!("design_system_changed"), "{}", stale.text());
    assert_eq!((&detail["rev"], &detail["by_ai"]), (&json!(1), &json!(false)));
    let now = c.get(&path).await.json();
    assert_eq!((&now["rev"], &now["tokens"][0]["value"]), (&json!(1), &json!("#111111")));

    // Without a base revision the last write wins, as before
    let blind = c.put(&path, json!({"tokens": colours("#333333")})).await;
    blind.assert_status(200);
    assert_eq!(blind.json()["rev"], json!(2));
    assert!(blind.json().get("base_rev").is_none());

    let kept = c.put(&path, json!({"tokens": colours("#444444"), "base_rev": 2})).await;
    kept.assert_status(200);
    assert_eq!(kept.json()["rev"], json!(3));

    c.put(&path, json!({"base_rev": "3"})).await.assert_status(422);
}
