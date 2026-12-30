//! The routes of the check of the log and of the days its texts are kept (issue #539): who may do what, what is
//! refused, and what a wrong entry shows to a person who cannot open its project.

// Unix only: it starts shell scripts, makes files executable or links them (Windows CI only compiles the tests).
#![cfg(unix)]

mod common;

use std::time::Duration;

use common::{Fixture, exec, project, runner, start};
use serde_json::{Value, json};
use testkit::Client;

/// The view after the check that runs has ended.
async fn checked(c: &Client, url: &str) -> Value {
    for _ in 0..200 {
        let view = c.get(url).await.json();
        if view["state"] != "running" {
            return view;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    panic!("the check did not end");
}

async fn check_now(c: &Client, url: &str) -> Value {
    c.post_empty(url).await.assert_status(202);
    checked(c, url).await
}

#[tokio::test]
async fn only_an_admin_decides_how_long_texts_are_kept() {
    let Some(f) = start("only_an_admin_decides_how_long_texts_are_kept", true, &[]).await else { return };
    let c = &f.c;
    let (pid, _) = project(c).await;
    let check = format!("/projects/{pid}/ai/log/check");
    let retention = format!("/projects/{pid}/ai/log/retention");

    let view = c.get(&check).await;
    view.assert_status(200);
    let view = view.json();
    assert_eq!((view["state"].as_str(), view["can_change"].as_bool()), (Some("never"), Some(true)), "{view}");
    assert_eq!((view["broken"].clone(), view["you"].clone()), (Value::Null, json!("user")));
    assert_eq!(view["keep"]["days"], Value::Null, "nothing is emptied before a yes");
    assert_eq!(view["keep"]["suggested"], json!(90));
    assert_eq!(view["failed_at"], Value::Null);

    let member = c.clone().header("X-Actor", "An Nguyen");
    assert_eq!(member.get(&check).await.json()["can_change"], json!(false), "a member reads");
    let refused = member.post_empty(&check).await;
    refused.assert_status(403);
    assert_eq!(refused.detail(), json!("Only an admin of this project can start a check."));
    let refused = member.patch(&retention, json!({"days": 90, "would_empty": 0})).await;
    refused.assert_status(403);
    assert_eq!(refused.detail(), json!("Only an admin of this project can decide this."));
    assert_eq!(c.get(&check).await.json()["keep"]["days"], Value::Null, "nothing was saved");

    c.patch(&retention, json!({"days": 45, "would_empty": 0})).await.assert_status(422);
    c.get(&format!("{retention}?days=7")).await.assert_status(422);
    c.get("/projects/nope/ai/log/check").await.assert_status(404);

    let preview = c.get(&format!("{retention}?days=30")).await;
    preview.assert_status(200);
    assert_eq!(preview.json()["would_empty"], json!(0));

    // a yes to a number that is not the number: asked again, nothing saved
    let stale = c.patch(&retention, json!({"days": 90, "would_empty": 3})).await;
    stale.assert_status(409);
    let stale = stale.json();
    assert_eq!(stale["detail"], json!("The number of older entries changed. Nothing was saved."));
    assert_eq!(stale["would_empty"], json!(0));
    assert_eq!(c.get(&check).await.json()["keep"]["days"], Value::Null);

    let kept = c.patch(&retention, json!({"days": 90, "would_empty": 0})).await;
    kept.assert_status(200);
    let kept = kept.json();
    assert_eq!((kept["keep"]["days"].clone(), kept["keep"]["confirmed_by"].clone()), (json!(90), json!("user")));
    assert!(kept["keep"]["confirmed_at"].is_string() && kept["keep"]["first_at"].is_string(), "{kept}");

    // the number changed in the general settings asks again
    let settings = format!("/projects/{pid}/ai/settings");
    c.patch(&settings, json!({"audit_retention_days": 30})).await.assert_status(200);
    let view = c.get(&check).await.json();
    assert_eq!((view["keep"]["days"].clone(), view["keep"]["suggested"].clone()), (Value::Null, json!(30)));
}

/// Two teams of a project, so two entries of the log.
async fn two_entries(f: &Fixture, pid: &str) {
    runner(f, pid, "Claude Code · Backend", json!({})).await;
    runner(f, pid, "Claude Code · Docs", json!({})).await;
}

#[tokio::test]
async fn a_wrong_entry_is_named_only_to_who_can_open_its_project() {
    let Some(f) = start("a_wrong_entry_is_named_only_to_who_can_open_its_project", true, &[]).await else { return };
    let c = &f.c;
    let (pid, _) = project(c).await;
    two_entries(&f, &pid).await;
    let check = format!("/projects/{pid}/ai/log/check");

    let view = check_now(c, &check).await;
    assert_eq!(view["state"], json!("ok"), "{view}");
    assert!(view["entries"].as_i64().is_some_and(|n| n >= 2) && view["checked_at"].is_string(), "{view}");

    let other = c.post("/projects", json!({"name": "Other", "prefix": "OTH", "color": "#2E6F40"})).await.json();
    let other = other["id"].as_str().expect("id");
    c.post(&format!("/projects/{other}/members"), json!({"name": "Mia"})).await.assert_status(201);

    exec(&f.server, "UPDATE ai_audit SET result = 'denied' WHERE seq = 1", &[]).await;
    let view = check_now(c, &check).await;
    assert_eq!(view["state"], json!("broken"), "{view}");
    let broken = &view["broken"];
    assert_eq!((broken["seq"].clone(), broken["fault"].clone()), (json!(1), json!("changed")));
    assert_eq!((broken["open"].clone(), broken["project_id"].clone()), (json!(true), json!(pid)));
    let entry = broken["entry_id"].as_str().expect("the entry to show");
    c.get(&format!("/ai/log/{entry}")).await.assert_status(200);

    let mia = c.clone().header("X-Actor", "Mia");
    let there = mia.get(&format!("/projects/{other}/ai/log/check")).await.json();
    let broken = &there["broken"];
    assert_eq!((broken["seq"].clone(), broken["open"].clone()), (json!(1), json!(false)), "{there}");
    assert_eq!((broken["project_id"].clone(), broken["entry_id"].clone()), (Value::Null, Value::Null));
}

#[tokio::test]
async fn a_run_neither_starts_a_check_nor_decides_about_the_texts() {
    let Some(f) = start("a_run_neither_starts_a_check_nor_decides_about_the_texts", true, &[]).await else { return };
    let c = &f.c;
    let (pid, _) = project(c).await;
    let team = runner(&f, &pid, "Claude Code · Backend", json!({})).await;
    let ticket = common::ticket(c, &pid, "T", "todo").await;
    let run_id = common::run(&f.server, &pid, team["id"].as_str().expect("team"), &ticket, "running", None).await;
    // the SHA-256 of `kbr_test`
    let hash = "2f0c3c3e342050e9f0fc789b3d6b3516240304661a2e8c2dcc9e6dc8171818cd";
    exec(&f.server, "UPDATE ai_run SET token_hash = ? WHERE id = ?", &[json!(hash), json!(run_id)]).await;
    let as_run = f.server.client().header("authorization", "Bearer kbr_test");
    let check = format!("/projects/{pid}/ai/log/check");
    let retention = format!("/projects/{pid}/ai/log/retention");

    let refused = as_run.patch(&retention, json!({"days": 30, "would_empty": 0})).await;
    refused.assert_status(403);
    assert_eq!(refused.detail(), json!("Only a person can decide this."));
    let refused = as_run.post_empty(&check).await;
    refused.assert_status(403);
    assert_eq!(refused.detail(), json!("Only a person can start a check."));
    assert_eq!(c.get(&check).await.json()["keep"]["days"], Value::Null, "nothing was saved");
    // nor by way of the project's settings, where another number would drop an admin's yes
    let settings = format!("/projects/{pid}/ai/settings");
    let refused = as_run.patch(&settings, json!({"audit_retention_days": 30})).await;
    refused.assert_status(403);
    assert_eq!(refused.detail(), json!("Only a person can decide this."));
}
