//! MCP integration tests for KBM-40: `ticket_items(item='test_case', action='record_run')`,
//! `get_ticket` side-by-side results, `ticket_card` summary counts, and `block_done_if_tester_incomplete`.

mod common;

use common::{call, call_err, rest_ticket};
use serde_json::json;

#[tokio::test]
async fn mcp_record_run_side_by_side_disagreement_and_tester_guard() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_p, t) = rest_ticket(&c, "Dual role MCP", "DRM", json!({})).await;
    let tid = t["id"].as_str().unwrap().to_string();

    // Turn on the tester Done guard via manage_ticket.
    let updated = call(
        &mcp,
        "manage_ticket",
        json!({"action": "update", "ticket_id": tid, "block_done_if_tester_incomplete": true}),
    )
    .await;
    assert_eq!(updated["block_done_if_tester_incomplete"], true);

    // Add a test case via ticket_items.
    let added = call(
        &mcp,
        "ticket_items",
        json!({"ticket_id": tid, "item": "test_case", "action": "add", "title": "API returns 200"}),
    )
    .await;
    assert_eq!(added["test_case"]["code"], "TC-1");

    // Executor records pass via ticket_items(action="record_run").
    let exec_res = call(
        &mcp,
        "ticket_items",
        json!({
            "ticket_id": tid,
            "item": "test_case",
            "action": "record_run",
            "item_id": "TC-1",
            "role": "executor",
            "status": "pass",
            "author": "Builder Agent",
            "proof": "curl 200 OK"
        }),
    )
    .await;
    assert_eq!(exec_res["test_case"]["executor_result"]["status"], "pass");
    assert_eq!(exec_res["test_case"]["executor_result"]["by"], "Builder Agent");
    assert_eq!(exec_res["test_case"]["disagreement"], false);
    assert_eq!(exec_res["ticket"]["test_cases"]["passed"], 1);
    assert!(exec_res["ticket"]["test_cases"].get("tester_passed").is_none());

    // Moving to Done is blocked without a tester pass.
    let err = call_err(&mcp, "manage_ticket", json!({"action": "update", "ticket_id": tid, "status": "done"})).await;
    assert!(err.contains("passed by a tester"), "{err}");

    // Tester records fail -> disagreement visible on ticket_items answer and get_ticket.
    let fail_res = call(
        &mcp,
        "ticket_items",
        json!({
            "ticket_id": tid,
            "item": "test_case",
            "action": "record_run",
            "item_id": "TC-1",
            "role": "tester",
            "status": "fail",
            "author": "QA Agent",
            "proof": "returns 500 on empty header"
        }),
    )
    .await;
    assert_eq!(fail_res["test_case"]["disagreement"], true);
    assert_eq!(fail_res["ticket"]["test_cases"]["failed"], 1);
    assert_eq!(fail_res["ticket"]["test_cases"]["disagreements"], 1);

    // get_ticket shows both results side by side.
    let full = call(&mcp, "get_ticket", json!({"ticket_id": tid})).await;
    let tc = &full["test_cases"][0];
    assert_eq!(tc["executor_result"]["status"], "pass");
    assert_eq!(tc["tester_result"]["status"], "fail");
    assert_eq!(tc["disagreement"], true);
    assert_eq!(tc["runs"].as_array().unwrap().len(), 2);

    // Invalid role is rejected by schema validation.
    call_err(
        &mcp,
        "ticket_items",
        json!({
            "ticket_id": tid,
            "item": "test_case",
            "action": "record_run",
            "item_id": "TC-1",
            "role": "pm",
            "status": "pass"
        }),
    )
    .await;

    // Tester records pass -> disagreement clears, ticket_card reports tester_passed=1, Done succeeds.
    let pass_res = call(
        &mcp,
        "ticket_items",
        json!({
            "ticket_id": tid,
            "item": "test_case",
            "action": "record_run",
            "item_id": "TC-1",
            "role": "tester",
            "status": "pass",
            "author": "QA Agent",
            "proof": "200 OK confirmed"
        }),
    )
    .await;
    assert_eq!(pass_res["test_case"]["disagreement"], false);
    assert_eq!(pass_res["ticket"]["test_cases"]["tester_passed"], 1);
    assert!(pass_res["ticket"]["test_cases"].get("disagreements").is_none());

    let done = call(&mcp, "manage_ticket", json!({"action": "update", "ticket_id": tid, "status": "done"})).await;
    assert_eq!(done["status"], "done");
}
