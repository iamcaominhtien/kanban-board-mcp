//! What an AI from outside (ticket gh-492) must not reach: a run of the board keeps its own way to ask, and the
//! answer to an outside AI starts nothing on the board.

// Unix only, as the other tests with a team: the fixtures start shell scripts.
#![cfg(unix)]

mod common;

use std::io::Write;
use std::process::{Command, Stdio};

use common::{exec, project, run, scalar, start, team, ticket};
use serde_json::{Value, json};

const TOKEN: &str = "kbr_test_outside_token";

/// SHA-256 in hex, with the system's `sha256sum` (this crate's tests have no hashing crate).
fn hash(token: &str) -> String {
    let mut child = Command::new("sha256sum").stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().expect("sha256sum");
    child.stdin.take().expect("stdin").write_all(token.as_bytes()).expect("write");
    let out = child.wait_with_output().expect("sha256sum ends");
    String::from_utf8_lossy(&out.stdout).chars().take(64).collect()
}

#[tokio::test]
async fn a_run_asks_its_own_way_and_an_outside_answer_starts_nothing() {
    let Some(f) = start("a_run_asks_its_own_way_and_an_outside_answer_starts_nothing", true, &[]).await else {
        return;
    };
    let c = &f.c;
    let (pid, _) = project(c).await;
    let team_id = team(&f.server, &pid, "Claude Code · Backend", json!({})).await;
    let tid = ticket(c, &pid, "Fix add()", "todo").await;
    let run_id = run(&f.server, &pid, &team_id, &tid, "running", None).await;
    exec(&f.server, "UPDATE ai_run SET token_hash = ? WHERE id = ?", &[json!(hash(TOKEN)), json!(run_id)]).await;
    let asked = json!({"question": "Staging?", "ticket_id": tid, "options": [{"key": "yes", "label": "Yes"}]});

    let refused = f.server.mcp().bearer(TOKEN).call_tool("ask_person", asked.clone()).await;
    assert!(refused.is_error && refused.text.contains("ai_run(action='ask')"), "{}", refused.text);
    assert_eq!(scalar(&f.server, "SELECT count(*) FROM ai_question", &[]).await, 0);
    assert_eq!(scalar(&f.server, "SELECT count(*) FROM mcp_client", &[]).await, 0, "a run is not listed");

    let outside = f.server.mcp().header("x-kanban-client", "one");
    let made = outside.call_tool("ask_person", asked).await;
    assert!(!made.is_error, "{}", made.text);
    let id = made.json()["id"].as_str().expect("an id").to_string();
    c.post(&format!("/questions/{id}/answer"), json!({"key": "yes"})).await.assert_status(200);
    // past the ten seconds the board sends answers at its next look
    tokio::time::sleep(std::time::Duration::from_secs(14)).await;
    let checked: Value = outside.call_tool("ask_person", json!({"action": "check", "id": id})).await.json();
    assert_eq!(checked["state"], "answered", "{checked}");
    assert_eq!(scalar(&f.server, "SELECT count(*) FROM ai_run", &[]).await, 1, "no run was started");
}
