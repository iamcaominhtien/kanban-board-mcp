//! `ai_run(action='status', ...)`: how a run says where its own ticket stands, and what the board refuses.

// Unix only: it starts shell scripts, makes files executable or links them (Windows CI only compiles the tests).
// Debug only: a release build has no test clock.
#![cfg(all(unix, debug_assertions))]

mod common;

use common::{Fixture, id, insert, project, runner, sign_in, start_with_clock, ticket};
use serde_json::{Value, json};

const TOKEN: &str = "kbr_status_test";

/// A working run on a ticket of its own, spoken for by the test through its token.
struct Run {
    f: Fixture,
    pid: String,
    ticket: String,
}

async fn working(name: &str) -> Option<Run> {
    let f = start_with_clock(name, &[]).await?;
    sign_in(&f);
    let (pid, _) = project(&f.c).await;
    let team = id(&runner(&f, &pid, "Frontend team", json!({})).await);
    let ticket = ticket(&f.c, &pid, "Login fails", "in-progress").await;
    let row = json!({
        "id": "run_status", "project_id": pid, "ticket_id": ticket, "member_id": team, "kind": "team",
        "number": 1, "mode": "work", "trigger": "assign", "state": "running", "started_by": "An Nguyen",
        "instruction": "", "queued_at": common::NOW, "report": "{}", "files": "[]", "tokens_in": 0,
        "tokens_out": 0, "cost_usd": 0.0, "metered": false, "paused": false, "restarts": "[]", "retries": "[]",
        "steps_count": 0, "live": false, "depth": 0, "token_hash": kb_ai::guard::token_hash(TOKEN),
    });
    insert(&f.server, "ai_run", &row).await;
    Some(Run { f, pid, ticket })
}

impl Run {
    /// `Ok` what the call answered, `Err` the tool's error text.
    async fn status(&self, args: Value) -> Result<Value, String> {
        let mut args = args;
        args["action"] = json!("status");
        let out = self.f.server.mcp().bearer(TOKEN).call_tool("ai_run", args).await;
        if out.is_error { Err(out.text) } else { Ok(out.json()) }
    }

    /// The "How it goes" line of the ticket.
    async fn line(&self) -> Value {
        let r = self.f.c.get(&format!("/tickets/{}/ask-team", self.ticket)).await;
        r.assert_status(200);
        r.json()
    }

    async fn suggestions(&self) -> usize {
        let r = self.f.c.get(&format!("/projects/{}/board-ai/actions", self.pid)).await;
        r.assert_status(200);
        r.json()["needs_you"].as_array().map_or(0, Vec::len)
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn a_run_writes_how_its_ticket_goes_and_nothing_else_changes() {
    let Some(run) = working("status_written").await else { return };
    let said = run.status(json!({"text": "  Waiting for the test data.  ", "blocked": true})).await.expect("taken");
    assert_eq!(said, json!({"state": "answered"}));
    let line = run.line().await;
    assert_eq!(line["checkin"]["answer"], "Waiting for the test data.");
    assert_eq!(line["checkin"]["blocked"], true);
    // nobody asked, so nothing waits for a person's answer
    assert_eq!(run.suggestions().await, 0);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_status_without_text_about_another_ticket_or_too_soon_is_refused() {
    let Some(run) = working("status_refused").await else { return };
    let why = run.status(json!({"text": "   "})).await.expect_err("no text");
    assert!(why.contains("needs `text`"), "{why}");
    let why = run.status(json!({"text": "Fine", "to": "KAN-999"})).await.expect_err("not its ticket");
    assert!(why.contains(&format!("your own ticket ({})", run.ticket)), "{why}");
    assert_eq!(run.line().await["checkin"], Value::Null);
    let why = run.status(json!({"text": "Stuck", "blocked": "perhaps"})).await.expect_err("not a yes or no");
    assert!(why.contains("blocked"), "{why}");
    assert_eq!(run.line().await["checkin"], Value::Null, "nothing was written as if it were not blocked");

    run.status(json!({"text": "Half done", "to": run.ticket})).await.expect("its own ticket may be named");
    let why = run.status(json!({"text": "Still half done"})).await.expect_err("a moment later");
    assert!(why.contains("Write it again in 10 minutes"), "{why}");
    assert_eq!(run.line().await["checkin"]["answer"], "Half done");
}
