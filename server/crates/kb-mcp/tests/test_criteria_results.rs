//! A criterion keeps its check and its result: the routes, the tool's actions and the findings of a review.

use std::time::Duration;

use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection};
use testkit::{Mcp, Server, skip_unless_available};

const NOW: &str = "2026-11-11T08:00:00.000000+00:00";

async fn exec(server: &Server, sql: &str) {
    let mut c = SqliteConnectOptions::new()
        .filename(server.db_path())
        .busy_timeout(Duration::from_secs(10))
        .foreign_keys(false)
        .disable_statement_logging()
        .connect()
        .await
        .expect("open the database");
    sqlx::query(sqlx::AssertSqlSafe(sql.to_string())).execute(&mut c).await.unwrap_or_else(|e| panic!("{sql}: {e}"));
    let _ = c.close().await;
}

/// A ticket with one criterion that has a check; returns (project id, ticket id, criterion id).
async fn ticket(server: &Server) -> (String, String, String) {
    let c = server.client();
    let project = c.post("/projects", json!({"name": "Proof", "prefix": "PRF", "color": "#2E6F40"})).await.json();
    let pid = project["id"].as_str().expect("project").to_string();
    let made = c.post(&format!("/projects/{pid}/tickets"), json!({"title": "Old links"})).await.json();
    let tid = made["id"].as_str().expect("ticket").to_string();
    let added = c
        .post(
            &format!("/tickets/{tid}/acceptance-criteria"),
            json!({"text": "An old link shows the same tickets", "check": "Open /b/7?tag=ui, 9 tickets show"}),
        )
        .await;
    added.assert_status(200);
    let cid = added.json()["acceptance_criteria"][0]["id"].as_str().expect("criterion").to_string();
    (pid, tid, cid)
}

async fn criterion(server: &Server, tid: &str) -> Value {
    server.client().get(&format!("/tickets/{tid}")).await.json()["acceptance_criteria"][0].clone()
}

async fn call(mcp: &Mcp, arguments: Value) -> Value {
    let result = mcp.call_tool("ticket_items", arguments).await;
    assert!(!result.is_error, "{}", result.text);
    result.json()
}

#[tokio::test]
async fn a_result_is_recorded_kept_and_taken_away_when_the_words_change() {
    if !skip_unless_available("criteria_results_rest") {
        return;
    }
    let s = Server::start().await;
    let c = s.client();
    let (_pid, tid, cid) = ticket(&s).await;
    let url = format!("/tickets/{tid}/criteria/{cid}/result");

    let answer = c.post(&url, json!({"status": "pass", "note": "9 tickets shown", "commit": "1a2b3c4"})).await;
    answer.assert_status(200);
    let got = answer.json();
    assert_eq!(got["id"], cid.as_str());
    assert_eq!(got["done"], true);
    assert_eq!(got["check"], "Open /b/7?tag=ui, 9 tickets show");
    let result = &got["result"];
    assert_eq!(
        (&result["status"], &result["note"], &result["commit"]),
        (&json!("pass"), &json!("9 tickets shown"), &json!("1a2b3c4"))
    );
    assert_eq!((&result["by"], &result["run_id"]), (&json!("user"), &Value::Null));
    assert!(result["at"].as_str().is_some_and(|at| at.starts_with("20")), "{result}");

    // an older client sends only the words and the tick: the check and the result stay
    let patch = format!("/tickets/{tid}/acceptance-criteria/{cid}");
    c.patch(&patch, json!({"text": "An old link shows the same tickets", "done": true})).await.assert_status(200);
    let kept = criterion(&s, &tid).await;
    assert_eq!(
        (&kept["result"]["status"], &kept["check"]),
        (&json!("pass"), &json!("Open /b/7?tag=ui, 9 tickets show"))
    );

    // ticking keeps the result, fail unticks
    c.patch(&format!("{patch}/toggle"), json!({})).await.assert_status(200);
    let unticked = criterion(&s, &tid).await;
    assert_eq!((&unticked["done"], &unticked["result"]["status"]), (&json!(false), &json!("pass")));
    c.post(&url, json!({"status": "pass"})).await.assert_status(200);
    c.post(&url, json!({"status": "fail"})).await.assert_status(200);
    assert_eq!(criterion(&s, &tid).await["done"], false);

    // the check or the words change: no result, no tick
    for body in [json!({"check": "Another way"}), json!({"text": "Other words"})] {
        c.post(&url, json!({"status": "pass"})).await.assert_status(200);
        c.patch(&patch, body).await.assert_status(200);
        let changed = criterion(&s, &tid).await;
        assert_eq!((&changed["done"], &changed["result"]), (&json!(false), &Value::Null));
    }
    c.patch(&patch, json!({"check": ""})).await.assert_status(200);
    assert_eq!(criterion(&s, &tid).await["check"], Value::Null);
}

#[tokio::test]
async fn what_is_refused_and_what_is_cut() {
    if !skip_unless_available("criteria_results_refused") {
        return;
    }
    let s = Server::start().await;
    let c = s.client();
    let (_pid, tid, cid) = ticket(&s).await;
    let url = format!("/tickets/{tid}/criteria/{cid}/result");

    let status = c.post(&url, json!({"status": "maybe"})).await;
    status.assert_status(422);
    assert_eq!(status.json()["detail"], "status must be 'pass' or 'fail', not 'maybe'.");
    for commit in ["abc", "1a2b3cz", &"a".repeat(41)] {
        c.post(&url, json!({"status": "pass", "commit": commit})).await.assert_status(422);
    }
    assert_eq!(criterion(&s, &tid).await["result"], Value::Null);
    c.post(&format!("/tickets/{tid}/criteria/nope/result"), json!({"status": "pass"})).await.assert_status(404);

    c.post(&url, json!({"status": "pass", "note": "ạ".repeat(2001)})).await.assert_status(200);
    let note = criterion(&s, &tid).await["result"]["note"].as_str().expect("note").to_string();
    assert_eq!(note.chars().count(), 2000);
    assert!(note.ends_with('…'));

    let long =
        c.post(&format!("/tickets/{tid}/acceptance-criteria"), json!({"text": "x", "check": "y".repeat(501)})).await;
    long.assert_status(400);

    // a criterion written before 5.13 reads with both fields empty
    exec(&s, &format!(r#"UPDATE ticket SET acceptance_criteria = '[{{"id": "old", "text": "t", "done": true}}]' WHERE id = '{tid}'"#))
        .await;
    assert_eq!(
        criterion(&s, &tid).await,
        json!({"id": "old", "text": "t", "done": true, "check": null, "result": null})
    );
    // a cut never leaves a letter without its marks
    let decomposed = "e\u{323}\u{302}".repeat(900);
    let url = format!("/tickets/{tid}/criteria/{cid}/result");
    let got = s.client().post(&url, json!({"status": "pass", "note": decomposed})).await.json();
    let note = got["result"]["note"].as_str().expect("note");
    assert!(note.ends_with("e\u{323}\u{302}…"), "{:?}", note.chars().rev().take(5).collect::<Vec<_>>());
}

#[tokio::test]
async fn the_tool_records_results_and_findings_and_a_run_cannot_decline_a_must_fix_one() {
    if !skip_unless_available("criteria_results_mcp") {
        return;
    }
    let s = Server::start().await;
    let c = s.client();
    let (pid, tid, cid) = ticket(&s).await;
    let token = "kbr_test_reviewer";
    let hash: String = Sha256::digest(token.as_bytes()).iter().map(|b| format!("{b:02x}")).collect();
    exec(&s, &format!("INSERT INTO member (id, project_id, name, color, created_at, role, kind) VALUES ('m1', '{pid}', 'Frontend team', '#8B5CF6', '{NOW}', 'member', 'ai')")).await;
    exec(&s, &format!("INSERT INTO ai_team (id, project_id, provider, connection, description, persona, config, permission_mode, max_parallel, scope, paused, health, created_at, updated_at) VALUES ('m1', '{pid}', 'claude-code', 'local', '', '', '{{}}', 'bypass', 2, 'assigned', 0, 'unknown', '{NOW}', '{NOW}')")).await;
    exec(&s, &format!(r#"INSERT INTO ai_run (id, project_id, ticket_id, member_id, kind, number, mode, "trigger", state, started_by, instruction, queued_at, report, files, tokens_in, tokens_out, cost_usd, metered, paused, restarts, retries, steps_count, live, depth, token_hash) VALUES ('r41', '{pid}', '{tid}', 'm1', 'team', 1, 'work', 'assign', 'running', 'An', '', '{NOW}', '{{}}', '[]', 0, 0, 0.0, 0, 0, '[]', '[]', 0, 0, 0, '{hash}')"#)).await;
    let (person, run) = (s.mcp(), s.mcp().bearer(token));

    let added = call(
        &person,
        json!({"ticket_id": tid, "item": "criterion", "action": "add", "text": "Fast", "check": "time it"}),
    )
    .await;
    let second = added["criterion"]["id"].as_str().expect("id").to_string();
    let updated = call(
        &person,
        json!({"ticket_id": tid, "item": "criterion", "action": "update", "item_id": second, "check": "time it twice"}),
    )
    .await;
    assert_eq!(updated["criterion"]["check"], "time it twice");

    let recorded = call(&run, json!({"ticket_id": tid, "item": "criterion", "action": "record_result", "item_id": cid, "status": "pass", "note": "9 tickets shown", "commit": "1a2b3c4"})).await;
    assert_eq!(recorded["criterion"]["result"]["by"], "Frontend team");
    assert_eq!(recorded["criterion"]["result"]["run_id"], "r41");
    assert_eq!(recorded["criterion"]["done"], true);

    let must = call(
        &run,
        json!({"ticket_id": tid, "item": "finding", "action": "add", "text": "A skipped filter is not named"}),
    )
    .await;
    let other = call(
        &run,
        json!({"ticket_id": tid, "item": "finding", "action": "add", "text": "Two names", "must_fix": false}),
    )
    .await;
    let (must, other) = (must["finding"]["id"].as_str().expect("id"), other["finding"]["id"].as_str().expect("id"));

    let refused = run
        .call_tool(
            "ticket_items",
            json!({"ticket_id": tid, "item": "finding", "action": "update", "item_id": must, "state": "declined"}),
        )
        .await;
    assert!(refused.is_error && refused.text.contains("403"), "{}", refused.text);
    let fixed = call(
        &run,
        json!({"ticket_id": tid, "item": "finding", "action": "update", "item_id": other, "state": "declined"}),
    )
    .await;
    assert_eq!(fixed["finding"]["state"], "declined");

    let declined = c.patch(&format!("/tickets/{tid}/findings/{must}"), json!({"state": "declined"})).await;
    declined.assert_status(200);
    assert_eq!(declined.json()["by"], "user");
    // and a run cannot take the person's decline back
    let reopen = run
        .call_tool(
            "ticket_items",
            json!({"ticket_id": tid, "item": "finding", "action": "update", "item_id": must, "state": "fixed"}),
        )
        .await;
    assert!(reopen.is_error, "{}", reopen.text);

    c.patch(&format!("/tickets/{tid}/findings/{must}"), json!({"state": "open"})).await.assert_status(200);
    c.patch(&format!("/tickets/{tid}/findings/{must}"), json!({"state": "gone"})).await.assert_status(422);
    c.patch(&format!("/tickets/{tid}/findings/none"), json!({"state": "open"})).await.assert_status(404);
    let listed = call(&person, json!({"ticket_id": tid, "item": "finding", "action": "list"})).await;
    let states: Vec<&str> =
        listed["findings"].as_array().expect("list").iter().filter_map(|f| f["state"].as_str()).collect();
    assert_eq!(states, ["open", "declined"]);
    assert_eq!(c.get(&format!("/tickets/{tid}/findings")).await.json(), listed["findings"]);

    // the run's token says who it is on the REST routes as well
    let as_run = s.client().header("authorization", &format!("Bearer {token}"));
    let url = format!("/tickets/{tid}/findings/{must}");
    as_run.patch(&url, json!({"state": "declined"})).await.assert_status(403);
    let recorded = as_run.post(&format!("/tickets/{tid}/criteria/{cid}/result"), json!({"status": "fail"})).await;
    recorded.assert_status(200);
    let result = &recorded.json()["result"];
    assert_eq!((&result["by"], &result["run_id"]), (&json!("Frontend team"), &json!("r41")));
    let dead = s.client().header("authorization", "Bearer kbr_gone");
    dead.patch(&url, json!({"state": "fixed"})).await.assert_status(403);

    // deleting the ticket takes its findings with it
    c.delete(&format!("/tickets/{tid}")).await.assert_status(204);
    c.get(&format!("/tickets/{tid}/findings")).await.assert_status(404);
}
