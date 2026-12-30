//! The twenty questions of `board_ask_cases.json` on one seeded board. With the stand-in AI each question is a chat
//! turn that calls `board_ai` over the board's real MCP address, and every fact must be in the tool's answer. With a
//! real account (`KANBAN_ASK_REAL=1`, the owner's own run) the AI answers, and the test counts how many of its answers
//! name every fact.

// Unix only: the fixture writes a shell script as `claude` (Windows CI only compiles the tests).
#![cfg(unix)]

mod http;

use chrono::{Duration, Utc};
use http::{Fixture, id, start, unique};
use serde_json::{Value, json};

/// How many of the twenty answers of a real, small model must name all their facts.
const REAL_WANTED: usize = 17;

fn cases() -> Vec<Value> {
    let file: Value = serde_json::from_str(include_str!("board_ask_cases.json")).expect("the cases are JSON");
    file["cases"].as_array().expect("cases").clone()
}

fn ago(hours: i64) -> String {
    (Utc::now() - Duration::hours(hours)).format("%Y-%m-%dT%H:%M:%S%.6f+00:00").to_string()
}

async fn ticket(f: &Fixture, pid: &str, body: Value) -> String {
    let r = f.c.post(&format!("/projects/{pid}/tickets"), body).await;
    r.assert_status(201);
    id(&r.json())
}

async fn patch(f: &Fixture, ticket: &str, body: Value) {
    f.c.patch(&format!("/tickets/{ticket}"), body).await.assert_status(200);
}

/// The board the questions are about: eleven tickets and what the board wrote about them since yesterday. Returns the
/// project.
async fn seed(f: &Fixture, model: &str) -> String {
    let (pid, _) = f.project().await;
    let team = f.runner(&pid, "Claude Code · Backend", json!({"model": model})).await;
    let team = team["id"].as_str().expect("team").to_string();
    let day = |days: i64| (Utc::now() + Duration::days(days)).format("%Y-%m-%d").to_string();
    for body in [
        json!({"title": "Export to PDF", "status": "in-progress", "priority": "high", "assignee": team}),
        json!({"title": "Filters are kept after a reload", "status": "todo"}),
        json!({"title": "Payment webhook retries", "status": "todo", "priority": "critical", "due_date": day(1)}),
        json!({"title": "Choose the database", "status": "todo"}),
        json!({"title": "Dark mode", "status": "todo", "due_date": day(-2)}),
        json!({"title": "Import from Trello", "status": "todo"}),
        json!({"title": "Read the Trello file", "status": "todo"}),
        json!({"title": "Old login page", "status": "done"}),
        json!({"title": "Bulk assign", "status": "todo", "priority": "medium"}),
        json!({"title": "Rate limit the API", "status": "todo"}),
        json!({"title": "Announce the new reports", "status": "todo"}),
    ] {
        ticket(f, &pid, body).await;
    }
    patch(f, "KAN-2", json!({"status": "review"})).await;
    patch(f, "KAN-9", json!({"priority": "high"})).await;
    for (waits, first) in [("KAN-6", "KAN-7"), ("KAN-7", "KAN-4"), ("KAN-11", "KAN-9")] {
        f.c.post(&format!("/tickets/{first}/blocks/{waits}"), json!({})).await.assert_status(200);
    }

    let row = |prefix: &str| format!("{prefix}_{}", unique());
    let run = |run_id: &str, ticket: &str, number: i64, state: &str, at: i64, summary: Value| {
        json!({
            "id": run_id, "project_id": pid, "kind": "work", "ticket_id": ticket, "member_id": team,
            "number": number, "mode": "work", "trigger": "assigned", "depth": 0, "state": state, "started_by": "user",
            "instruction": "", "queued_at": ago(at), "started_at": ago(at), "summary": summary, "report": "{}",
            "files": "[]", "tokens_in": 0, "tokens_out": 0, "cost_usd": 0.0, "metered": false, "restarts": "[]",
            "retries": "[]", "steps_count": 0, "live": false, "paused": false,
        })
    };
    let (failed, finished, going) = (row("run"), row("run"), row("run"));
    f.insert("ai_run", &run(&failed, "KAN-1", 1, "failed", 12, json!("The tests did not pass"))).await;
    f.insert("ai_run", &run(&finished, "KAN-10", 1, "finished", 10, json!("The limit is 60 calls a minute"))).await;
    f.insert("ai_run", &run(&going, "KAN-1", 2, "running", 5, Value::Null)).await;
    f.insert(
        "ai_run_step",
        &json!({"run_id": going, "seq": 1, "at": ago(1), "kind": "text", "title": "Writing the PDF pages",
                "detail": ""}),
    )
    .await;
    f.insert(
        "board_checkin",
        &json!({"id": row("chk"), "project_id": pid, "run_id": going, "ticket_id": "KAN-1",
                "team": "Claude Code · Backend", "asked_by": "user", "asked_at": ago(4), "known": "{}",
                "question": "How does it go?", "answer": "Half of the pages export; fonts are next.",
                "blocked": false, "state": "answered", "answered_at": ago(4)}),
    )
    .await;

    let action = row("act");
    let reason = json!({"t": "priority", "due": day(1), "waits": ["KAN-11"], "top": null});
    let made = |id: &str, kind: &str, ticket: &str, change: Value, reason: &Value, state: &str| {
        json!({
            "id": id, "project_id": pid, "kind": kind, "ticket_id": ticket, "change": change.to_string(),
            "reason": reason.to_string(), "by": "rules", "evidence": "{}", "checked": "{}", "state": state,
            "decided_by": (state == "done").then_some("user"), "created_at": ago(3),
            "decided_at": (state == "done").then(|| ago(2)),
        })
    };
    let change = json!({"from": "medium", "to": "high"});
    f.insert("board_action", &made(&action, "priority", "KAN-9", change, &reason, "done")).await;
    let suggested = json!({"from": day(-2), "to": day(5)});
    let why = json!({"t": "text", "text": "It is two days late."});
    f.insert("board_action", &made(&row("act"), "due_date", "KAN-5", suggested, &why, "suggested")).await;

    let audit = |seq: i64, action: &str, target: &str, hours: i64, run: Value, detail: Value| {
        json!({
            "id": row("log"), "seq": seq, "project_id": pid, "member_id": team,
            "member_name": "Claude Code · Backend", "on_behalf_of": "user", "run_id": run, "action": action,
            "target": target, "result": "ok", "detail": detail.to_string(), "created_at": ago(hours),
            "prev_hash": "", "hash": "",
        })
    };
    f.insert("ai_audit", &audit(9001, "run_finished", "KAN-8", 40, Value::Null, json!({}))).await;
    f.insert("ai_audit", &audit(9002, "run_failed", "KAN-1", 12, json!(failed), json!({}))).await;
    f.insert("ai_audit", &audit(9003, "run_finished", "KAN-10", 10, json!(finished), json!({}))).await;
    let detail = json!({"action_id": action});
    f.insert("ai_audit", &audit(9004, "board_ai_priority", "KAN-9", 2, Value::Null, detail)).await;

    f.insert(
        "ai_question",
        &json!({"id": row("q"), "project_id": pid, "ticket_id": "KAN-4",
                "asker": json!({"name": "Claude Code · Backend"}).to_string(), "level": "stops",
                "text": "SQLite or Postgres?", "options": "[]", "reversible": false, "state": "open",
                "asked_at": ago(3)}),
    )
    .await;
    f.insert(
        "ai_insight",
        &json!({"id": row("ins"), "project_id": pid, "kind": "at_risk", "key": "at_risk:KAN-3", "ticket_id": "KAN-3",
                "title": "At risk", "detail": "Due tomorrow and nobody has started it.", "data": "{}", "score": 9.0,
                "state": "open", "seen": false, "created_at": ago(1), "updated_at": ago(1)}),
    )
    .await;
    f.insert(
        "board_round",
        &json!({"id": row("rnd"), "project_id": pid, "kind": "quick", "started_at": ago(1), "ended_at": ago(1),
                "found": 2, "new": 1, "resolved": 0, "ai": "off"}),
    )
    .await;
    pid
}

/// One question in a new chat; the answer once it is written.
async fn ask(f: &Fixture, pid: &str, question: &str) -> Value {
    let chat = f.c.post(&format!("/projects/{pid}/ai/assist/chats"), json!({"scope": "project"})).await;
    chat.assert_status(201);
    let sent = f.c.post(&format!("/ai/assist/chats/{}/messages", id(&chat.json())), json!({"text": question})).await;
    sent.assert_status(200);
    f.answer(&id(&sent.json()["ai"])).await
}

/// What the tool answered to each call of the turn, as the text the AI reads.
fn tool_answers(log: &std::path::Path) -> Vec<String> {
    std::fs::read_to_string(log)
        .unwrap_or_default()
        .lines()
        .map(|line| {
            let answer: Value = serde_json::from_str(line).unwrap_or_else(|_| panic!("not a JSON answer: {line}"));
            let text = answer["result"]["content"][0]["text"].as_str();
            text.unwrap_or_else(|| panic!("no text in {line}")).to_string()
        })
        .collect()
}

#[tokio::test]
async fn every_fact_of_the_twenty_questions_is_in_the_answer_of_the_tool() {
    let Some(f) = start("every_fact_of_the_twenty_questions", &[]).await else { return };
    let pid = seed(&f, "stand-in").await;
    let cases = cases();
    assert_eq!(cases.len(), 20);
    let script: Vec<Value> =
        cases.iter().map(|c| json!({"when": c["question"], "calls": c["calls"], "text": "Read."})).collect();
    let script_file = f.tmp.join("board_ask.json");
    std::fs::write(&script_file, Value::Array(script).to_string()).expect("write the script");
    let log = f.tmp.join("board.log");
    f.fake(&[
        ("FAKE_CLAUDE_BOARD_ASK", &format!("@{}", script_file.display())),
        ("FAKE_CLAUDE_BOARD_LOG", &log.to_string_lossy()),
    ]);
    let mut missing = Vec::new();
    for case in &cases {
        let question = case["question"].as_str().expect("question");
        let _ = std::fs::remove_file(&log);
        let answered = ask(&f, &pid, question).await;
        assert_eq!(answered["state"], "done", "{question}: {answered}");
        let read = tool_answers(&log).join("\n");
        for fact in case["facts"].as_array().expect("facts").iter().filter_map(Value::as_str) {
            // a fact with quotes is a piece of the JSON as it stands, any other one a piece of a text in it
            if !read.contains(fact) {
                missing.push(format!("{question}: {fact}\n    {read}"));
            }
        }
    }
    assert!(missing.is_empty(), "facts the tool did not give:\n{}", missing.join("\n"));
}

/// The owner's run with a real account: `KANBAN_ASK_REAL=1 cargo test -p kb-assist --test test_board_ask_cases --
/// --ignored --nocapture`. `KANBAN_ASK_MODEL` names another model than the small one.
#[tokio::test]
#[ignore = "asks a real AI with the account of this computer: it spends the owner's plan"]
async fn a_small_model_names_the_facts() {
    assert_eq!(std::env::var("KANBAN_ASK_REAL").as_deref(), Ok("1"), "set KANBAN_ASK_REAL=1 to ask a real AI");
    let home = std::env::var("HOME").expect("HOME");
    let path = std::env::var("PATH").expect("PATH");
    let real = std::env::split_paths(&path).map(|dir| dir.join("claude")).find(|cli| cli.is_file());
    let real = real.expect("`claude` is not on PATH");
    let f = start("a_small_model_names_the_facts", &[]).await.expect("build the server first");
    // the server's `claude` stays in the test's folders; this script hands the turn to the owner's own login
    let config = match std::env::var("CLAUDE_CONFIG_DIR") {
        Ok(dir) => format!("export CLAUDE_CONFIG_DIR='{dir}'"),
        Err(_) => "unset CLAUDE_CONFIG_DIR".to_string(),
    };
    let script = format!("#!/bin/sh\nexport HOME='{home}' PATH='{path}'\n{config}\nexec '{}' \"$@\"\n", real.display());
    std::fs::write(f.tmp.join("bin").join("claude"), script).expect("claude script");
    let model = std::env::var("KANBAN_ASK_MODEL").unwrap_or_else(|_| "haiku".to_string());
    let pid = seed(&f, &model).await;
    let cases = cases();
    let mut right = 0;
    for (number, case) in cases.iter().enumerate() {
        let question = case["question"].as_str().expect("question");
        let answered = ask(&f, &pid, question).await;
        let text = answered["text"].as_str().unwrap_or_default();
        // the facts written as JSON are for the tool; an answer names the keys, names and words
        let missing: Vec<&str> = case["facts"]
            .as_array()
            .expect("facts")
            .iter()
            .filter_map(Value::as_str)
            .filter(|fact| !fact.contains('"') && !fact.contains('_') && !text.contains(*fact))
            .collect();
        right += usize::from(missing.is_empty());
        println!("\n{}. {question}\n{text}\nnot named: {missing:?}", number + 1);
    }
    println!("\n{right} of {} answers name every fact (model: {model})", cases.len());
    assert!(right >= REAL_WANTED, "{right} of {}, {REAL_WANTED} are wanted", cases.len());
}
