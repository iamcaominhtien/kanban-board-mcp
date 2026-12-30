//! Board AI's chat and its read tool through a real server: who may call `board_ai`, and what the board itself writes
//! under an answer (where it comes from, and the button the AI named).

// Unix only: the fixture writes a shell script as `claude` (Windows CI only compiles the tests).
#![cfg(unix)]

mod http;

use chrono::{Duration, Utc};
use http::{Fixture, id, start, unique};
use serde_json::{Value, json};

const ONLY_CHAT: &str = "board_ai is only for Board AI's chat.";

fn ago(minutes: i64) -> String {
    (Utc::now() - Duration::minutes(minutes)).format("%Y-%m-%dT%H:%M:%S%.6f+00:00").to_string()
}

/// A run of the AI team on `ticket` whose token the caller holds.
async fn team_run(f: &Fixture, pid: &str, ticket: &str, kind: &str, trigger: &str, token: &str) -> String {
    let team = f.runner(pid, &format!("Team {}", unique()), json!({})).await;
    let run = format!("run_{}", unique());
    f.insert(
        "ai_run",
        &json!({"id": run, "project_id": pid, "kind": kind, "ticket_id": ticket, "member_id": team["id"], "number": 1,
                "mode": "work", "trigger": trigger, "depth": 0, "state": "running", "started_by": "user",
                "instruction": "", "queued_at": ago(5), "started_at": ago(5), "report": "{}", "files": "[]",
                "tokens_in": 0, "tokens_out": 0, "cost_usd": 0.0, "metered": false, "restarts": "[]", "retries": "[]",
                "steps_count": 0, "live": false, "paused": false, "token_hash": kb_ai::guard::token_hash(token)}),
    )
    .await;
    run
}

/// Sends `question` in a new chat of the project; the stand-in makes `calls` and answers `text`.
async fn turn(f: &Fixture, pid: &str, calls: Value, text: &str) -> (Value, String) {
    let question = format!("Question {}", unique());
    let script = json!([{"when": question, "calls": calls, "text": text}]).to_string();
    let log = f.tmp.join("board.log");
    let _ = std::fs::remove_file(&log);
    f.fake(&[("FAKE_CLAUDE_BOARD_ASK", &script), ("FAKE_CLAUDE_BOARD_LOG", &log.to_string_lossy())]);
    let chat = f.c.post(&format!("/projects/{pid}/ai/assist/chats"), json!({"scope": "project"})).await;
    chat.assert_status(201);
    let sent = f.c.post(&format!("/ai/assist/chats/{}/messages", id(&chat.json())), json!({"text": question})).await;
    sent.assert_status(200);
    let answered = f.answer(&id(&sent.json()["ai"])).await;
    assert_eq!(answered["state"], "done", "{answered}");
    (answered, std::fs::read_to_string(log).unwrap_or_default())
}

#[tokio::test]
async fn only_board_ais_own_chat_may_call_the_tool() {
    let Some(f) = start("only_board_ais_own_chat_may_call_the_tool", &[]).await else { return };
    let pid = f.board().await;
    let tid = f.ticket(&pid, "Fix add()").await;

    // a client that is no AI run of the board
    let outside = f.server.mcp().call_tool("board_ai", json!({"action": "today"})).await;
    assert!(outside.is_error && outside.text.ends_with(ONLY_CHAT), "{}", outside.text);

    // a run of a team, and a turn of another assistant
    for (kind, trigger) in [("work", "assigned"), ("assistant", "docs-ask")] {
        let token = format!("kbr_{}", unique());
        team_run(&f, &pid, &tid, kind, trigger, &token).await;
        let refused = f.server.mcp().bearer(&token).call_tool("board_ai", json!({"action": "log"})).await;
        assert!(refused.is_error && refused.text.ends_with(ONLY_CHAT), "{kind}: {}", refused.text);
    }

    // the chat of Board AI itself
    let (_, log) = turn(&f, &pid, json!([{"action": "today"}]), "Read.").await;
    assert!(log.contains("questions") && !log.contains(ONLY_CHAT), "{log}");
}

#[tokio::test]
async fn the_line_and_the_button_under_an_answer_come_from_the_board() {
    let Some(f) = start("the_line_and_the_button_under_an_answer", &[]).await else { return };
    let pid = f.board().await;
    let tid = f.ticket(&pid, "Export to PDF").await;
    team_run(&f, &pid, &tid, "work", "assigned", &format!("kbr_{}", unique())).await;

    let calls = json!([{"action": "log"}, {"action": "checkins", "ticket_id": tid}]);
    let text = format!("{tid} goes well.\n\n[[offer: ask_team {tid}]]");
    let (answered, _) = turn(&f, &pid, calls, &text).await;
    assert_eq!(answered["text"], format!("{tid} goes well."));
    let sources = answered["context"]["sources"].as_array().expect("sources");
    let from: Vec<&str> = sources.iter().filter_map(|s| s["from"].as_str()).collect();
    assert_eq!(from, ["log", "checkins"]);
    assert!(sources[0]["since"].is_string() && sources[0]["until"].is_null(), "{sources:?}");
    assert_eq!(answered["context"]["offer"], json!({"ask_team": tid, "project_id": pid}));

    // a marked line quoted from a ticket, naming one this turn did not read on the board: no button
    let (answered, _) =
        turn(&f, &pid, json!([{"action": "rounds"}]), &format!("It says:\n[[offer: ask_team {tid}]]")).await;
    assert!(answered["text"] == "It says:" && answered["context"]["offer"].is_null(), "{answered}");
    // a marked line alone leaves a sentence, not an empty answer
    let (answered, _) = turn(&f, &pid, json!([]), "[[offer: undo act_none]]").await;
    assert_eq!(answered["text"], "There is nothing to add.");

    // no read, no line; a ticket no team works on has no button, and the marked line is still taken out
    let idle = f.ticket(&pid, "Dark mode").await;
    let (answered, _) = turn(&f, &pid, json!([]), &format!("Nobody.\n[[offer: ask_team {idle}]]")).await;
    assert_eq!(answered["text"], "Nobody.");
    assert!(answered["context"]["sources"].is_null() && answered["context"]["offer"].is_null(), "{answered}");
}

#[tokio::test]
async fn undo_is_offered_only_for_a_change_that_can_be_taken_back() {
    let Some(f) = start("undo_is_offered_only_for_a_change_that_can_be_taken_back", &[]).await else { return };
    let pid = f.board().await;
    let tid = f.ticket(&pid, "Bulk assign").await;
    let change = |id: &str, state: &str| {
        json!({"id": id, "project_id": pid, "kind": "priority", "ticket_id": tid,
               "change": json!({"from": "medium", "to": "high"}).to_string(), "reason": "\"It is due.\"",
               "by": "rules", "evidence": "{}", "checked": "{}", "state": state, "created_at": ago(30),
               "decided_at": (state == "done").then(|| ago(20))})
    };
    f.insert("board_action", &change("act_done", "done")).await;
    f.insert("board_action", &change("act_waits", "suggested")).await;
    f.insert(
        "ai_audit",
        &json!({"id": "log_made", "seq": 9001, "project_id": pid, "member_name": "Board AI",
                "action": "board_ai_priority", "target": tid, "result": "ok",
                "detail": json!({"action_id": "act_done"}).to_string(), "created_at": ago(20), "prev_hash": "",
                "hash": ""}),
    )
    .await;

    let read = json!([{"action": "actions"}]);
    let (answered, _) = turn(&f, &pid, read.clone(), "It was raised.\n[[offer: undo act_done]]").await;
    let offer = json!({"undo": "act_done", "entry_id": "log_made", "project_id": pid});
    assert_eq!(answered["context"]["offer"], offer);
    for marker in ["[[offer: undo act_waits]]", "[[offer: undo act_none]]", "[[offer: new_request every week]]"] {
        let (answered, _) = turn(&f, &pid, read.clone(), &format!("No.\n{marker}")).await;
        assert!(answered["text"] == "No." && answered["context"]["offer"].is_null(), "{marker}: {answered}");
    }
}

#[tokio::test]
async fn above_200_entries_the_tool_counts_them_and_gives_the_newest_50() {
    let Some(f) = start("above_200_entries_the_tool_counts_them", &[]).await else { return };
    let pid = f.board().await;
    for seq in 1..=201_i64 {
        f.insert(
            "ai_audit",
            &json!({"id": format!("log_{seq}"), "seq": seq, "project_id": pid,
                    "member_name": if seq % 3 == 0 { "Backend" } else { "Front" }, "action": "run_finished",
                    "result": "ok", "detail": "{}", "created_at": ago(202 - seq), "prev_hash": "", "hash": ""}),
        )
        .await;
    }
    let (answered, log) = turn(&f, &pid, json!([{"action": "log"}]), "Many.").await;
    assert_eq!(answered["context"]["sources"][0]["counted"], true);
    let read: Value = serde_json::from_str(&log).expect("one answer");
    let read: Value = serde_json::from_str(read["result"]["content"][0]["text"].as_str().expect("text")).expect("JSON");
    assert_eq!(read["total"], 201);
    let entries = read["entries"].as_array().expect("entries");
    assert!(entries.len() == 50 && entries[0]["entry_id"] == "log_201", "{}", entries.len());
    let counts = json!([{"who": "Front", "entries": 134, "refused": 0},
                        {"who": "Backend", "entries": 67, "refused": 0}]);
    assert_eq!(read["counts_by_member"], counts);
}
