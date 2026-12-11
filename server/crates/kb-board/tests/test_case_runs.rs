//! Integration tests for KBM-40: separate executor and tester runs on test cases,
//! disagreement detection, optional `block_done_if_tester_incomplete` Done guard,
//! reopen reset behavior, and backward compatibility.

use serde_json::json;
use testkit::Server;

#[tokio::test]
async fn executor_and_tester_runs_disagreement_guard_and_reopen() {
    let s = Server::start().await;
    let c = s.client();

    let proj = c.post("/projects", json!({"name": "QA Project", "prefix": "QAP", "color": "#2E6F40"})).await;
    proj.assert_status(201);
    let pid = proj.json()["id"].as_str().unwrap().to_string();

    let created = c.post(&format!("/projects/{pid}/tickets"), json!({"title": "Dual-role testing"})).await;
    created.assert_status(201);
    let tid = created.json()["id"].as_str().unwrap().to_string();
    assert_eq!(created.json()["block_done_if_tester_incomplete"], false);

    // Enable the tester Done guard before any test case exists -> Done is blocked.
    let guarded = c.patch(&format!("/tickets/{tid}"), json!({"block_done_if_tester_incomplete": true})).await;
    guarded.assert_status(200);
    assert_eq!(guarded.json()["block_done_if_tester_incomplete"], true);

    let blocked_empty = c.patch(&format!("/tickets/{tid}"), json!({"status": "done"})).await;
    blocked_empty.assert_status(400);
    assert!(
        blocked_empty.json()["detail"].as_str().unwrap().contains("passed by a tester"),
        "{}",
        blocked_empty.json()
    );

    // Add TC-1 and try a legacy role-less update to "pass" -> does NOT satisfy tester guard.
    let added = c.post(&format!("/tickets/{tid}/test-cases"), json!({"title": "Login works"})).await;
    added.assert_status(200);
    let tc_id = added.json()["test_cases"][0]["id"].as_str().unwrap().to_string();
    assert!(added.json()["test_cases"][0].get("runs").is_none());

    let legacy_pass = c.patch(&format!("/tickets/{tid}/test-cases/{tc_id}"), json!({"status": "pass"})).await;
    legacy_pass.assert_status(200);
    assert_eq!(legacy_pass.json()["test_cases"][0]["status"], "pass");
    assert!(legacy_pass.json()["test_cases"][0].get("tester_result").is_none());

    let blocked_legacy = c.patch(&format!("/tickets/{tid}"), json!({"status": "done"})).await;
    blocked_legacy.assert_status(400);

    // Record executor pass -> executor_result set, tester_result still absent, Done still blocked.
    let exec_pass = c
        .post(
            &format!("/tickets/{tid}/test-cases/{tc_id}/runs"),
            json!({"role": "executor", "status": "pass", "by": "Dev A", "proof": "cargo test ok"}),
        )
        .await;
    exec_pass.assert_status(200);
    let tc = &exec_pass.json()["test_cases"][0];
    assert_eq!(tc["status"], "pass");
    assert_eq!(tc["executor_result"]["status"], "pass");
    assert_eq!(tc["executor_result"]["by"], "Dev A");
    assert_eq!(tc["executor_result"]["proof"], "cargo test ok");
    assert!(tc.get("tester_result").is_none() || tc["tester_result"].is_null());
    assert_eq!(tc["disagreement"], false);
    assert_eq!(tc["runs"].as_array().unwrap().len(), 1);

    let blocked_exec_only = c.patch(&format!("/tickets/{tid}"), json!({"status": "done"})).await;
    blocked_exec_only.assert_status(400);

    // Record tester fail -> disagreement = true, top-level status = fail, Done still blocked.
    let tester_fail = c
        .post(
            &format!("/tickets/{tid}/test-cases/{tc_id}/runs"),
            json!({"role": "tester", "status": "fail", "by": "QA B", "proof": "fails on whitespace"}),
        )
        .await;
    tester_fail.assert_status(200);
    let tc = &tester_fail.json()["test_cases"][0];
    assert_eq!(tc["status"], "fail");
    assert_eq!(tc["executor_result"]["status"], "pass");
    assert_eq!(tc["tester_result"]["status"], "fail");
    assert_eq!(tc["tester_result"]["by"], "QA B");
    assert_eq!(tc["disagreement"], true);
    assert_eq!(tc["runs"].as_array().unwrap().len(), 2);

    let blocked_tester_fail = c.patch(&format!("/tickets/{tid}"), json!({"status": "done"})).await;
    blocked_tester_fail.assert_status(400);

    // Record tester pass (using TC-1 code) -> disagreement clears, status = pass, Done succeeds!
    let tester_pass = c
        .post(
            &format!("/tickets/{tid}/test-cases/TC-1/runs"),
            json!({"role": "tester", "status": "pass", "by": "QA B", "proof": "fixed and verified"}),
        )
        .await;
    tester_pass.assert_status(200);
    let tc = &tester_pass.json()["test_cases"][0];
    assert_eq!(tc["status"], "pass");
    assert_eq!(tc["tester_result"]["status"], "pass");
    assert_eq!(tc["disagreement"], false);
    assert_eq!(tc["runs"].as_array().unwrap().len(), 3);

    let done = c.patch(&format!("/tickets/{tid}"), json!({"status": "done"})).await;
    done.assert_status(200);
    assert_eq!(done.json()["status"], "done");

    // Reopen with reset_tests=true -> clears active executor/tester results, preserves runs history, Done blocked again.
    let reopened =
        c.post(&format!("/tickets/{tid}/reopen"), json!({"reason": "regression", "reset_tests": true})).await;
    reopened.assert_status(200);
    let tc = &reopened.json()["test_cases"][0];
    assert_eq!(tc["status"], "pending");
    assert!(tc["executor_result"].is_null());
    assert!(tc["tester_result"].is_null());
    assert_eq!(tc["disagreement"], false);
    assert!(tc["runs_reset_at"].is_string());
    assert_eq!(tc["runs"].as_array().unwrap().len(), 3);

    let blocked_after_reopen = c.patch(&format!("/tickets/{tid}"), json!({"status": "done"})).await;
    blocked_after_reopen.assert_status(400);
}
