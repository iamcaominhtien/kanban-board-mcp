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

#[tokio::test]
async fn test_a_partial_write_keeps_the_sections_it_leaves_out() {
    if !skip_unless_available("test_a_partial_write_keeps_the_sections_it_leaves_out") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let new_canvas = async |title: &str| {
        let body = json!({"owner_kind": "doc", "owner_id": "page-1", "title": title});
        let made = c.post("/canvases", body).await;
        made.assert_status(201);
        made.json()["id"].as_str().expect("an id").to_string()
    };
    let master = new_canvas("Master").await;
    let path = format!("/canvases/{}/design-system", new_canvas("Flow").await);
    let whole = json!({
        "source_canvas_id": master,
        "tokens": colours("#111111"),
        "shared_css": ".card { color: red }",
        "components": [{"tag": "ui-card", "name": "Card", "html": "<div></div>", "css": ""}],
    });
    c.put(&path, whole).await.assert_status(200);
    let own = async || c.get(&path).await.json()["local"].clone();

    c.put(&path, json!({"tokens": colours("#222222")})).await.assert_status(200);
    let after = own().await;
    assert_eq!(after["tokens"][0]["value"], json!("#222222"));
    assert_eq!(after["shared_css"], json!(".card { color: red }"));
    assert_eq!(after["components"][0]["tag"], json!("ui-card"));
    assert_eq!(c.get(&path).await.json()["source_canvas_id"], json!(master));

    c.put(&path, json!({"shared_css": ".card { color: blue }"})).await.assert_status(200);
    let after = own().await;
    assert_eq!(after["shared_css"], json!(".card { color: blue }"));
    assert_eq!(after["tokens"][0]["value"], json!("#222222"));
    assert_eq!(after["components"][0]["tag"], json!("ui-card"));

    // A section that is named replaces what was there, also when it is named empty
    let cleared = json!({"source_canvas_id": null, "tokens": [], "shared_css": "", "components": []});
    c.put(&path, cleared).await.assert_status(200);
    let now = c.get(&path).await.json();
    assert_eq!((&now["tokens"], &now["components"]), (&json!([]), &json!([])));
    assert_eq!((&now["shared_css"], &now["source_canvas_id"]), (&json!(""), &Value::Null));
}
