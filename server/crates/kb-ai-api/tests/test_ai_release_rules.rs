//! What AI may do without a person (issue #498): what a run cannot change once a release was approved, the values a
//! person sets, the morning note and a changed choice, through the routes.

// Unix only: it starts shell commands (Windows CI only compiles the tests).
#![cfg(unix)]

mod common;

use std::time::Duration;

use common::releases::{Board, Said, draft, draft_on, running_by_hand};
use common::{exec, insert, run, scalar, ticket, until};
use serde_json::{Value, json};
use testkit::Server;

/// A client that carries the token of a run on the release's ticket.
async fn as_run(b: &Board) -> testkit::Client {
    let team = b.team["id"].as_str().expect("team");
    let run_id = run(&b.f.server, &b.pid, team, &b.tickets[0], "running", None).await;
    // the SHA-256 of `kbr_test`
    let hash = "2f0c3c3e342050e9f0fc789b3d6b3516240304661a2e8c2dcc9e6dc8171818cd";
    exec(&b.f.server, "UPDATE ai_run SET token_hash = ? WHERE id = ?", &[json!(hash), json!(run_id)]).await;
    b.f.server.client().header("authorization", "Bearer kbr_test")
}

#[tokio::test]
async fn test_after_the_approval_a_run_cannot_change_the_goal_or_the_criteria() {
    let Some(b) = draft("rules_frozen", 2, "true").await else { return };
    let c = &b.f.c;
    let first = b.tickets[0].clone();
    let criteria = format!("/tickets/{first}/acceptance-criteria");
    let made = c.post(&criteria, json!({"text": "It adds"})).await;
    assert!(made.status < 300, "{}", made.text());
    let criterion = c.get(&format!("/tickets/{first}")).await.json()["acceptance_criteria"][0]["id"]
        .as_str()
        .expect("criterion")
        .to_string();
    b.keep_for_me().await;
    b.act("approve", json!({})).await.assert_status(200);

    let run = as_run(&b).await;
    let one = format!("{criteria}/{criterion}");
    let refusals = [
        run.patch(&format!("/tickets/{}", b.key), json!({"description": "Something else"})).await,
        run.post(&criteria, json!({"text": "Another"})).await,
        run.patch(&one, json!({"text": "It subtracts"})).await,
        run.delete(&one).await,
        run.delete(&format!("/tickets/{first}")).await,
    ];
    for r in refusals {
        assert_eq!(r.status, 403, "{}", r.text());
        assert!(r.said().contains("ai_run(action='ask')"), "{}", r.said());
    }
    let alone = format!("/projects/{}/ai/alone", b.pid);
    run.patch(&alone, json!({"morning_note": "09:00"})).await.assert_status(403);
    let change = run.post("/questions/none/change-joined", json!({"key": "a"})).await;
    assert_eq!(change.status, 403, "{}", change.text());

    // ticking is work, and a new ticket with its own criteria is allowed (the board ends a run without a process)
    let run = as_run(&b).await;
    run.patch(&one, json!({"done": true})).await.assert_status(200);
    let new = ticket(&run, &b.pid, "A fix", "todo").await;
    let r = run.post(&format!("/tickets/{new}/acceptance-criteria"), json!({"text": "Fixed"})).await;
    assert!(r.status < 300, "{}", r.text());
    // a person still may
    c.patch(&one, json!({"text": "It adds two numbers"})).await.assert_status(200);
}

#[tokio::test]
async fn test_the_sentences_and_the_time_are_checked_before_they_are_stored() {
    let Some(b) = draft("rules_values", 1, "true").await else { return };
    let c = &b.f.c;
    let url = format!("/projects/{}/ai/alone", b.pid);
    let view = c.get(&url).await.json();
    assert_eq!(view["morning_note"], "08:00");
    assert_eq!(view["may_decide"], view["may_decide_defaults"]);
    for wrong in [
        json!({"morning_note": "25:00"}),
        json!({"morning_note": "8"}),
        json!({"may_decide": {"decides": [], "defaults": ["x"]}}),
        json!({"may_decide": {"decides": ["two\nlines"], "defaults": ["x"]}}),
    ] {
        let r = c.patch(&url, wrong.clone()).await;
        assert_eq!(r.status, 422, "{wrong}: {}", r.text());
    }
    let mine = json!({"may_decide": {"decides": ["Names"], "defaults": ["Marked"]}, "morning_note": ""});
    let r = c.patch(&url, mine.clone()).await;
    r.assert_status(200);
    assert_eq!((&r.json()["may_decide"], &r.json()["morning_note"]), (&mine["may_decide"], &mine["morning_note"]));
}

#[tokio::test]
async fn test_the_lead_of_a_release_is_told_the_rules_and_keeps_thirty_lessons() {
    let Some(b) = draft("rules_lead", 1, "true").await else { return };
    let args = b.repo.with_file_name("args.log");
    b.ctl.set(&[("FAKE_CLAUDE_RECORD", &args.to_string_lossy())]);
    let ai = "SELECT name FROM member WHERE project_id = ? AND kind = 'ai' LIMIT 1";
    let ai = scalar(&b.f.server, ai, &[json!(b.pid)]).await;
    // the last two are a person's: one made from a touch of a run, one of the AI's that a person kept
    for n in 0..30 {
        let at = "2026-01-01T00:00:00.000000+00:00";
        let (by, keeper) = match n {
            28 => (json!("Owner"), json!("Owner")),
            29 => (ai.clone(), json!("Owner")),
            _ => (ai.clone(), ai.clone()),
        };
        let row = json!({
            "id": format!("lesson-{n}"), "project_id": b.pid, "text": format!("Old lesson {n}"), "state": "kept",
            "source_run_id": "old", "proposed_by": by, "kept_by": keeper,
            "uses": if n >= 28 { 0 } else { i64::from(n != 7) }, "created_at": at, "updated_at": at,
        });
        insert(&b.f.server, "ai_lesson", &row).await;
    }
    b.work(&b.key, "finished").await;
    let started = std::fs::read_to_string(&args).expect("the record");
    let started: Vec<String> = serde_json::from_str(started.lines().next().expect("a line")).expect("JSON");
    let at = started.iter().position(|a| a == "--append-system-prompt-file").expect("a system prompt");
    let told = std::fs::read_to_string(&started[at + 1]).expect("the system prompt");
    assert!(told.contains("At the end of this release keep at most 3 lessons."), "{told}");
    assert!(told.contains("Every ticket built on it carries the mark"), "{told}");
    // Go is how the release is joined: a question about that, written in a report, reaches nobody
    assert!(told.contains("the person presses Go"), "{told}");
    assert!(told.contains("status question"), "{told}");
    let kept = "SELECT COUNT(*) FROM ai_lesson WHERE state = ?";
    until(30, async || scalar(&b.f.server, kept, &[json!("dropped")]).await == 1).await;
    assert_eq!(scalar(&b.f.server, kept, &[json!("kept")]).await, 30);
    let gone = scalar(&b.f.server, "SELECT id FROM ai_lesson WHERE state = 'dropped'", &[]).await;
    assert_eq!(gone, "lesson-7", "the least used leaves");
}

async fn question(server: &Server, id: &str, pid: &str, ticket_id: &str, state: &str, answer: Option<Value>) {
    let now = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Micros, false);
    let options = json!([{"key": "a", "label": "SQLite", "cost": "", "suggested": true, "needs_reason": false},
        {"key": "b", "label": "PostgreSQL", "cost": "", "suggested": false, "needs_reason": false}]);
    let row = json!({
        "id": id, "project_id": pid, "ticket_id": ticket_id, "asker": json!({"kind": "team", "name": "Dev"}).to_string(),
        "level": if state == "open" { "stops" } else { "can_wait" }, "text": "Which database?", "options": options.to_string(), "reversible": true,
        "state": state, "answer": answer.map(|a| a.to_string()), "asked_at": now,
        "answered_at": (state != "open").then(|| now.clone()), "delivered_at": (state != "open").then(|| now.clone()),
    });
    insert(server, "ai_question", &row).await;
}

#[tokio::test]
async fn test_a_choice_made_for_a_person_is_shown_and_changed_with_a_new_ticket() {
    let Some(b) = running_by_hand("rules_chosen", 2, "true").await else { return };
    let c = &b.f.c;
    let (first, second) = (b.tickets[0].clone(), b.tickets[1].clone());
    c.post_empty(&format!("/tickets/{first}/blocks/{second}")).await.assert_status(200);
    let answer = json!({"key": "a", "label": "SQLite", "text": null, "change": false});
    question(&b.f.server, "q1", &b.pid, &first, "defaulted", Some(answer)).await;

    let seen = c.get(&format!("/tickets/{second}/chosen")).await.json();
    let choice = &seen["choices"][0];
    assert_eq!(
        (&choice["choice"], &choice["builders"], &choice["can_change"]),
        (&json!("SQLite"), &json!([second]), &json!(true))
    );
    // the release lists what its tickets have, and says how many were chosen and how many asked
    let all = c.get(&format!("/tickets/{}/chosen", b.key)).await.json();
    assert_eq!(all["choices"][0]["choice"], "SQLite", "{all}");
    let answered = json!({"key": "b", "label": "PostgreSQL", "text": null, "change": false});
    question(&b.f.server, "q0", &b.pid, &b.key, "answered", Some(answered)).await;
    let view = b.view().await;
    let one = |id: &str, ticket: &str, answer: &str| json!({"id": id, "question": "Which database?", "answer": answer, "ticket": ticket});
    assert_eq!(view["chose"], json!([one("q1", &first, "SQLite")]), "{view}");
    assert_eq!(view["asked"], json!([one("q0", &b.key, "PostgreSQL")]), "{view}");

    // approved again, as after a changed goal: what was asked before is still counted
    let later = "UPDATE release SET approved_at = ? WHERE ticket_id = ?";
    exec(&b.f.server, later, &[json!("2999-01-01T00:00:00.000000+00:00"), json!(b.key)]).await;
    let view = b.view().await;
    assert_eq!(view["asked"], json!([one("q0", &b.key, "PostgreSQL")]), "{view}");

    // nothing of it is in the release yet, so the answer changes; once it is in, a new ticket does
    exec(&b.f.server, "UPDATE release_ticket SET state = 'in' WHERE ticket_id = ?", &[json!(first)]).await;
    // answering again would leave the joined work as it is
    let plain = c.post("/questions/q1/answer", json!({"key": "b"})).await;
    plain.assert_status(409);
    assert!(plain.text().contains("Chosen for you"), "{}", plain.text());
    let r = c.post("/questions/q1/change-joined", json!({"key": "b"})).await;
    r.assert_status(200);
    let made = r.json()["change_ticket"].as_str().expect("a ticket").to_string();
    let new = c.get(&format!("/tickets/{made}")).await.json();
    assert_eq!(new["title"], "Change: Which database? → PostgreSQL");
    let view = b.view().await;
    assert_eq!(view["tickets"].as_array().map(Vec::len), Some(3), "{view}");
    // the same question again: the same ticket
    let again = c.post("/questions/q1/change-joined", json!({"key": "a"})).await;
    let rewritten = c.get(&format!("/tickets/{}", again.json()["change_ticket"].as_str().expect("a key"))).await.json();
    assert!(rewritten["description"].as_str().is_some_and(|d| d.ends_with("SQLite")), "{rewritten}");
    let checked = rewritten["acceptance_criteria"][0]["text"].as_str().expect("a criterion");
    assert!(checked.contains("SQLite"), "{checked}");
    assert_eq!(again.json()["change_ticket"], made, "{}", again.text());
    // moved out of the release: the next change puts the same ticket back
    let gone = format!("UPDATE release_ticket SET state = 'moved_out' WHERE ticket_id = '{made}'");
    exec(&b.f.server, &gone, &[]).await;
    // its own window says so, and offers to try it once more
    let of = c.get(&format!("/tickets/{made}/release")).await.json();
    assert_eq!((&of["key"], &of["ticket_state"]), (&json!(b.key), &json!("moved_out")), "{of}");
    c.post("/questions/q1/change-joined", json!({"key": "b"})).await.assert_status(200);
    let state = "SELECT state FROM release_ticket WHERE ticket_id = ?";
    assert_eq!(scalar(&b.f.server, state, &[json!(made)]).await, "waiting");
    // being worked on: a new ticket that waits for it
    exec(&b.f.server, &format!("UPDATE release_ticket SET state = 'at_work' WHERE ticket_id = '{made}'"), &[]).await;
    let next = c.post("/questions/q1/change-joined", json!({"key": "a"})).await;
    let next = next.json()["change_ticket"].as_str().expect("a key").to_string();
    assert_ne!(next, made);
    let waits = c.get(&format!("/tickets/{next}")).await.json()["blocked_by"].clone();
    assert_eq!(waits, json!([made]));
}

#[tokio::test]
async fn test_the_morning_note_is_written_once_a_day_and_only_when_something_changed() {
    let Some(b) = draft_on("rules_morning", 1, "true", &[], true).await else { return };
    let c = &b.f.c;
    let url = format!("/projects/{}/ai/alone", b.pid);
    c.patch(&url, json!({"morning_note": ""})).await.assert_status(200);
    b.keep_for_me().await;
    b.act("approve", json!({})).await.assert_status(200);
    // paused, so that a day that passes starts no run
    b.act("pause", json!({})).await.assert_status(200);
    question(&b.f.server, "q1", &b.pid, &b.tickets[0], "open", None).await;
    let notes = "SELECT COUNT(*) FROM notification WHERE kind = 'morning_note'";
    let release = format!("/tickets/{}", b.key);
    let comments = async || {
        let view = c.get(&release).await.json();
        view["comments"].as_array().map_or(0, |all| all.iter().filter(|c| c["author"] == "The board").count())
    };
    // a time that has passed today
    c.patch(&url, json!({"morning_note": "00:00"})).await.assert_status(200);
    until(30, async || scalar(&b.f.server, notes, &[]).await == 1).await;
    until(30, async || comments().await == 1).await;
    let body = scalar(&b.f.server, "SELECT body FROM notification WHERE kind = 'morning_note'", &[]).await;
    let body = body.as_str().expect("body");
    assert!(body.contains(&format!("Needs you: 1 question on {}.", b.tickets[0])), "{body}");

    // the next day with nothing new: no note
    b.f.server.clock().set_seconds(86_400);
    tokio::time::sleep(Duration::from_secs(2)).await;
    assert_eq!(scalar(&b.f.server, notes, &[]).await, 1);
    // and the day after, with a second question: one more
    question(&b.f.server, "q2", &b.pid, &b.tickets[0], "open", None).await;
    b.f.server.clock().set_seconds(2 * 86_400);
    until(30, async || scalar(&b.f.server, notes, &[]).await == 2).await;
}

#[tokio::test]
async fn test_a_ticket_left_out_before_the_first_note_is_named_in_it() {
    let Some(b) = draft_on("rules_left_out", 2, "true", &[], true).await else { return };
    let c = &b.f.c;
    let url = format!("/projects/{}/ai/alone", b.pid);
    c.patch(&url, json!({"morning_note": ""})).await.assert_status(200);
    b.keep_for_me().await;
    b.act("approve", json!({})).await.assert_status(200);
    b.act("pause", json!({})).await.assert_status(200);
    let notes = "SELECT COUNT(*) FROM notification WHERE kind = 'morning_note'";
    // the first look of the day has nothing to tell
    c.patch(&url, json!({"morning_note": "00:00"})).await.assert_status(200);
    tokio::time::sleep(Duration::from_secs(2)).await;
    assert_eq!(scalar(&b.f.server, notes, &[]).await, 0);

    // one that was in the release at that look, and one added and left out since
    let late = ticket(c, &b.pid, "Added since", "todo").await;
    c.post(&format!("/releases/{}/tickets", b.key), json!({"key": late})).await.assert_status(200);
    let out = &b.tickets[1];
    for gone in [out, &late] {
        c.post(&format!("/releases/{}/tickets/{gone}/move-out", b.key), json!({})).await.assert_status(200);
    }
    b.f.server.clock().set_seconds(86_400);
    until(30, async || scalar(&b.f.server, notes, &[]).await == 1).await;
    let body = scalar(&b.f.server, "SELECT body FROM notification WHERE kind = 'morning_note'", &[]).await;
    let body = body.as_str().expect("body");
    for gone in [out, &late] {
        assert!(body.contains(&format!("{gone} was taken out of the release.")), "{body}");
    }
}

#[tokio::test]
async fn test_a_ticket_given_up_on_is_named_when_the_project_had_a_release_before() {
    let Some(b) = draft_on("rules_left_later", 2, "true", &[], true).await else { return };
    let c = &b.f.c;
    let url = format!("/projects/{}/ai/alone", b.pid);
    c.patch(&url, json!({"morning_note": ""})).await.assert_status(200);
    // an older release: the day's look is claimed while this one is still a draft, so no note has seen it
    let old = c.post("/releases", json!({"project_id": b.pid, "title": "Before", "version": "0.9"})).await;
    old.assert_status(201);
    let old = old.json()["key"].as_str().expect("key").to_string();
    exec(&b.f.server, "UPDATE \"release\" SET state = 'released' WHERE ticket_id = ?", &[json!(old)]).await;
    c.patch(&url, json!({"morning_note": "00:00"})).await.assert_status(200);
    tokio::time::sleep(Duration::from_secs(2)).await;

    b.keep_for_me().await;
    b.act("approve", json!({})).await.assert_status(200);
    b.act("pause", json!({})).await.assert_status(200);
    // overnight the board tries a ticket three times and then leaves it for later
    let out = &b.tickets[1];
    let sql = "UPDATE release_ticket SET attempts = 3 WHERE ticket_id = ?";
    exec(&b.f.server, sql, &[json!(out)]).await;
    c.post(&format!("/releases/{}/tickets/{out}/move-out", b.key), json!({})).await.assert_status(200);
    b.f.server.clock().set_seconds(86_400);
    let notes = "SELECT COUNT(*) FROM notification WHERE kind = 'morning_note'";
    until(30, async || scalar(&b.f.server, notes, &[]).await == 1).await;
    let body = scalar(&b.f.server, "SELECT body FROM notification WHERE kind = 'morning_note'", &[]).await;
    let body = body.as_str().expect("body");
    assert!(body.contains(&format!("{out} was taken out of the release.")), "{body}");
}
