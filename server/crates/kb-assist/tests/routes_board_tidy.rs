//! The routes of what Board AI changes and suggests (gh-536), through HTTP: the list, Yes, No and Undo, the settings,
//! and who may not answer.

// Unix only: it starts shell scripts, makes files executable or links them (Windows CI only compiles the tests).
#![cfg(unix)]

mod http;

use http::{Fixture, start};
use kb_db::entities::ai_run;
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::TryIntoModel;
use serde_json::{Value, json};

/// A project with AI on for the round, two tickets and one full round: the AI proposes a priority for the first.
async fn suggested(f: &Fixture) -> (String, String, String) {
    let pid = f.board().await;
    let c = &f.c;
    let patched = c.patch(&format!("/projects/{pid}/ai/assist"), json!({"health": {"ai": true}})).await;
    patched.assert_status(200);
    let one = f.ticket(&pid, "Import data").await;
    c.patch(&format!("/tickets/{one}"), json!({"priority": "critical"})).await.assert_status(200);
    let answer = json!({
        "order": [], "insights": [], "summary": "One ticket waits.",
        "actions": [{"kind": "priority", "ticket_id": one, "new": "low", "reason": "Nobody waits for it."}],
    });
    f.answer_json(&answer);
    c.post(&format!("/projects/{pid}/ai/assist/health/run"), json!({})).await.assert_status(200);
    let listed = c.get(&format!("/projects/{pid}/board-ai/actions?state=suggested")).await;
    listed.assert_status(200);
    let listed = listed.json();
    let priority = listed["items"].as_array().expect("items").iter().find(|i| i["kind"] == "priority").cloned();
    let id = priority.unwrap_or_else(|| panic!("no suggestion: {listed}"))["id"].as_str().expect("id").to_string();
    (pid, one, id)
}

/// The log's entry of the priority Board AI changed, as `client` reads it.
async fn logged_entry(client: &testkit::Client, pid: &str) -> Value {
    let page = client.get(&format!("/projects/{pid}/ai/log?member=board-ai&action=board_ai_priority")).await;
    page.assert_status(200);
    let entries = page.json()["entries"].clone();
    let first = entries.as_array().expect("entries").iter().rfind(|e| e["result"] != "undone");
    let id = first.and_then(|e| e["id"].as_str()).unwrap_or_else(|| panic!("no entry: {entries}")).to_string();
    client.get(&format!("/ai/log/{id}")).await.json()["entry"].clone()
}

#[tokio::test]
async fn a_suggestion_is_listed_answered_once_and_undone() {
    let Some(f) = start("a_suggestion_is_listed_answered_once_and_undone", &[]).await else { return };
    let c = &f.c;
    let (pid, ticket, id) = suggested(&f).await;
    let listed = c.get(&format!("/projects/{pid}/board-ai/actions")).await.json();
    assert_eq!(listed["can_change"], true);
    assert!(listed["total"].as_u64().is_some_and(|n| n >= 1), "{listed}");
    let item = listed["items"].as_array().expect("items").iter().find(|i| i["id"] == id.as_str()).expect("the row");
    assert_eq!(item["ticket_title"], "Import data");
    assert_eq!(item["reason"], "Nobody waits for it.");
    assert_eq!(item["change"], json!({"field": "priority", "old": "critical", "new": "low"}));
    assert_eq!(
        (item["state"].as_str(), item["by"].as_str(), item["recent"].as_bool()),
        (Some("suggested"), Some("ai"), Some(true))
    );

    let done = c.post(&format!("/board-ai/actions/{id}/yes"), json!({})).await;
    done.assert_status(200);
    assert_eq!((done.json()["state"].clone(), done.json()["decided_by"].clone()), (json!("done"), json!("user")));
    assert_eq!(c.get(&format!("/tickets/{ticket}")).await.json()["priority"], "low");
    let logged = logged_entry(c, &pid).await;
    assert_eq!((logged["ending"].as_str(), logged["can_undo"].as_bool()), (Some("done"), Some(true)), "{logged}");
    assert_eq!(logged["action_id"], id.as_str());
    assert_eq!(logged["detail"]["reason"], "Nobody waits for it.");
    for answer in ["yes", "no"] {
        let again = c.post(&format!("/board-ai/actions/{id}/{answer}"), json!({})).await;
        again.assert_status(409);
        assert_eq!(again.detail()["state"], "done", "{answer}");
        assert_eq!(again.detail()["decided_by"], "user", "{answer}");
    }
    let undone = c.post_empty(&format!("/board-ai/actions/{id}/undo")).await;
    undone.assert_status(200);
    assert_eq!(undone.json()["action"]["state"], "undone");
    assert_eq!(undone.json()["learned"], Value::Null);
    assert_eq!(c.get(&format!("/tickets/{ticket}")).await.json()["priority"], "critical");
    let logged = logged_entry(c, &pid).await;
    assert_eq!((logged["ending"].as_str(), logged["can_undo"].as_bool()), (Some("undone"), Some(false)), "{logged}");
    assert_eq!(logged["undo_why"], "already_undone");
    let twice = c.post_empty(&format!("/board-ai/actions/{id}/undo")).await;
    twice.assert_status(409);
    assert_eq!(twice.detail()["reason"], "already");
    c.post("/board-ai/actions/nothing/yes", json!({})).await.assert_status(404);
    c.get("/projects/nothing/board-ai/actions").await.assert_status(404);
}

#[tokio::test]
async fn a_no_leaves_the_ticket_as_it_is() {
    let Some(f) = start("a_no_leaves_the_ticket_as_it_is", &[]).await else { return };
    let (_pid, ticket, id) = suggested(&f).await;
    let refused = f.c.post_empty(&format!("/board-ai/actions/{id}/no")).await;
    refused.assert_status(200);
    assert_eq!(refused.json()["state"], "refused");
    assert_eq!(f.c.get(&format!("/tickets/{ticket}")).await.json()["priority"], "critical");
}

#[tokio::test]
async fn somebody_who_only_reads_answers_nothing_and_changes_no_setting() {
    let name = "somebody_who_only_reads_answers_nothing_and_changes_no_setting";
    let Some(f) = start(name, &[]).await else { return };
    let (pid, ticket, id) = suggested(&f).await;
    let added = f.c.post(&format!("/projects/{pid}/members"), json!({"name": "Vera", "role": "viewer"})).await;
    added.assert_status(201);
    let vera = f.server.client().header("X-Actor", "Vera");
    let listed = vera.get(&format!("/projects/{pid}/board-ai/actions")).await.json();
    assert_eq!(listed["can_change"], false);
    let words = "You can read this project, not change it. A member who can change it answers here.";
    for answer in ["yes", "no", "undo"] {
        let refused = vera.post(&format!("/board-ai/actions/{id}/{answer}"), json!({})).await;
        refused.assert_status(403);
        assert_eq!(refused.detail(), words, "{answer}");
    }
    let patch = json!({"health": {"may": {"tag": "does"}}});
    vera.patch(&format!("/projects/{pid}/ai/assist"), patch.clone()).await.assert_status(403);
    // nor the other choices of Board health, which decide what is spent and when
    for health in [json!({"ai": false}), json!({"model": "opus"}), json!({"every_minutes": 15})] {
        let refused = vera.patch(&format!("/projects/{pid}/ai/assist"), json!({"health": health})).await;
        refused.assert_status(403);
    }
    let kept = f.c.get(&format!("/projects/{pid}/ai/assist")).await.json();
    assert_eq!(kept["health"]["may"]["tag"], "asks", "{kept}");
    assert_eq!(f.c.get(&format!("/tickets/{ticket}")).await.json()["priority"], "critical");
    let saved = f.c.patch(&format!("/projects/{pid}/ai/assist"), patch).await;
    saved.assert_status(200);
    assert_eq!(saved.json()["health"]["may"]["tag"], "does", "{}", saved.json());
    assert!(saved.json()["health"]["chosen"].is_string());
    let wrong = json!({"health": {"may": {"status": "does"}}});
    f.c.patch(&format!("/projects/{pid}/ai/assist"), wrong).await.assert_status(422);
    // and in the log they see why there is no Undo
    f.c.post(&format!("/board-ai/actions/{id}/yes"), json!({})).await.assert_status(200);
    let logged = logged_entry(&vera, &pid).await;
    assert_eq!((logged["can_undo"].as_bool(), logged["undo_why"].as_str()), (Some(false), Some("no_right")));
}

/// A Yes that starts a team, and an Undo that stops one, say that the person was asked once more.
#[tokio::test]
async fn a_team_is_started_and_stopped_only_with_confirmed() {
    let name = "a_team_is_started_and_stopped_only_with_confirmed";
    let Some(f) = start(name, &[("FAKE_CLAUDE_MODE", "silent")]).await else { return };
    let c = &f.c;
    let pid = f.board().await;
    let team = f.runner(&pid, "A second team", json!({})).await;
    let ticket = f.ticket(&pid, "Import data").await;
    let id = "planted-start";
    let change = json!({"field": "assignee", "old": null, "new": team["id"]});
    let row = json!({
        "id": id, "project_id": pid, "kind": "start", "ticket_id": ticket, "change": change.to_string(),
        "reason": "\"Planted.\"", "by": "ai", "evidence": "[]", "checked": "[]", "state": "suggested",
        "created_at": kb_base::time::now_iso(),
    });
    f.insert("board_action", &row).await;
    // after "Not here" no team starts, asked once more or not
    let choose = format!("/projects/{pid}/board-ai/choose");
    c.post(&choose, json!({"mode": "off"})).await.assert_status(200);
    let off = c.post(&format!("/board-ai/actions/{id}/yes"), json!({"confirmed": true})).await;
    off.assert_status(409);
    assert_eq!(off.detail(), "Board AI is off on this board. Turn it on again before a team starts.");
    c.post(&choose, json!({"mode": "help"})).await.assert_status(200);
    let refused = c.post(&format!("/board-ai/actions/{id}/yes"), json!({})).await;
    refused.assert_status(409);
    assert_eq!(refused.detail(), "A team starts only after you were asked once more. Send \"confirmed\".");
    assert_eq!(c.get(&format!("/tickets/{ticket}")).await.json()["assignee"], Value::Null);
    let done = c.post(&format!("/board-ai/actions/{id}/yes"), json!({"confirmed": true})).await;
    done.assert_status(200);
    assert_eq!(done.json()["state"], "done");
    // a Yes that takes the ticket from the team at work stops it, so it is asked once more too
    let taken = json!({"field": "assignee", "old": team["id"], "new": null});
    let mut second = row.clone();
    second["id"] = json!("planted-assign");
    second["kind"] = json!("assign");
    second["change"] = json!(taken.to_string());
    f.insert("board_action", &second).await;
    let refused = c.post("/board-ai/actions/planted-assign/yes", json!({})).await;
    refused.assert_status(409);
    assert_eq!(
        refused.detail(),
        "A team is at work. It stops only after you were asked once more. Send \"confirmed\"."
    );
    let refused = c.post_empty(&format!("/board-ai/actions/{id}/undo")).await;
    refused.assert_status(409);
    assert_eq!(
        refused.detail(),
        "A team is at work. It stops only after you were asked once more. Send \"confirmed\"."
    );
    let undone = c.post(&format!("/board-ai/actions/{id}/undo"), json!({"confirmed": true})).await;
    undone.assert_status(200);
    assert_eq!(undone.json()["action"]["state"], "undone");
}

/// A run of an AI team that names its token answers no suggestion and does not say what Board AI may do.
#[tokio::test]
async fn a_run_of_a_team_answers_nothing() {
    let Some(f) = start("a_run_of_a_team_answers_nothing", &[]).await else { return };
    let (pid, ticket, id) = suggested(&f).await;
    let team = f.runner(&pid, "A second team", json!({})).await;
    let token = "kbr_a_run_of_this_test";
    let mut run = ai_run::new();
    run.project_id = Set(pid.clone());
    run.member_id = Set(team["id"].as_str().expect("id").to_string());
    run.ticket_id = Set(Some(ticket.clone()));
    run.state = Set("running".to_string());
    run.token_hash = Set(Some(kb_ai::guard::token_hash(token)));
    let run = run.try_into_model().expect("a run");
    let mut columns = serde_json::to_value(&run).expect("columns");
    if let Some(map) = columns.as_object_mut() {
        if let Some(kind) = map.remove("r#type") {
            map.insert("type".into(), kind);
        }
    }
    f.insert("ai_run", &columns).await;
    let as_run = f.server.client().header("Authorization", &format!("Bearer {token}"));
    for answer in ["yes", "no", "undo"] {
        let refused = as_run.post(&format!("/board-ai/actions/{id}/{answer}"), json!({})).await;
        refused.assert_status(403);
        assert_eq!(refused.detail(), "Only a person can answer Board AI.", "{answer}");
    }
    let patch = json!({"health": {"may": {"tag": "does"}}});
    as_run.patch(&format!("/projects/{pid}/ai/assist"), patch).await.assert_status(403);
    assert_eq!(f.c.get(&format!("/tickets/{ticket}")).await.json()["priority"], "critical");
}

#[tokio::test]
async fn the_log_names_the_person_who_undid_and_not_the_one_who_said_yes() {
    let Some(f) = start("the_log_names_the_person_who_undid_and_not_the_one_who_said_yes", &[]).await else { return };
    let (pid, _ticket, id) = suggested(&f).await;
    f.c.post(&format!("/projects/{pid}/members"), json!({"name": "Lan"})).await.assert_status(201);
    let lan = f.server.client().header("X-Actor", "Lan");
    f.c.post(&format!("/board-ai/actions/{id}/yes"), json!({})).await.assert_status(200);
    lan.post_empty(&format!("/board-ai/actions/{id}/undo")).await.assert_status(200);
    let page = f.c.get(&format!("/projects/{pid}/ai/log?member=board-ai&action=board_ai_priority")).await.json();
    let entries = page["entries"].as_array().expect("entries");
    let by = |result: &str| entries.iter().find(|e| e["result"] == result).expect("entry")["on_behalf_of"].clone();
    assert_eq!((by("undone"), by("approved")), (json!("Lan"), json!("user")));
}

#[tokio::test]
async fn the_log_offers_no_undo_on_a_ticket_that_is_gone() {
    let Some(f) = start("the_log_offers_no_undo_on_a_ticket_that_is_gone", &[]).await else { return };
    let (pid, ticket, id) = suggested(&f).await;
    f.c.post(&format!("/board-ai/actions/{id}/yes"), json!({})).await.assert_status(200);
    assert_eq!(logged_entry(&f.c, &pid).await["can_undo"], json!(true));
    f.c.delete(&format!("/tickets/{ticket}")).await.assert_status(204);
    let logged = logged_entry(&f.c, &pid).await;
    assert_eq!((logged["ticket_gone"].as_bool(), logged["can_undo"].as_bool()), (Some(true), Some(false)), "{logged}");
}
