//! The routes of the log of what every AI did: the page with its filters and counts, one entry, and the list of
//! actions, each of which the Log tab has a sentence for.

// Unix only: it starts shell scripts, makes files executable or links them (Windows CI only compiles the tests).
#![cfg(unix)]

mod common;

use common::{Fixture, NOW, insert, project, runner, start};
use serde_json::{Value, json};

/// A row of the log as an older board or a run wrote it.
async fn row(f: &Fixture, pid: &str, seq: i64, action: &str, result: &str, target: &str, created_at: &str) {
    let detail = if seq == 2 { json!({"reason": "Nobody waits for it."}).to_string() } else { "{}".to_string() };
    insert(
        &f.server,
        "ai_audit",
        &json!({"id": format!("aud_{seq}"), "seq": seq, "project_id": pid, "member_name": "Dev team",
                "action": action, "result": result, "target": target, "detail": detail, "created_at": created_at,
                "prev_hash": "", "hash": ""}),
    )
    .await;
}

fn seqs(page: &Value) -> Vec<i64> {
    page["entries"].as_array().expect("entries").iter().filter_map(|e| e["seq"].as_i64()).collect()
}

#[tokio::test]
async fn the_log_is_paged_filtered_and_counted() {
    let Some(f) = start("the_log_is_paged_filtered_and_counted", true, &[]).await else { return };
    let c = &f.c;
    let (pid, _) = project(c).await;
    let url = format!("/projects/{pid}/ai/log");
    let empty = c.get(&url).await;
    empty.assert_status(200);
    let empty = empty.json();
    assert_eq!((seqs(&empty), empty["counts"]["total"].clone()), (vec![], json!(0)));
    assert_eq!(empty["next_before"], Value::Null);

    row(&f, &pid, 1, "run_queued", "info", "KAN-1", "2026-11-10T08:00:00.000000+00:00").await;
    row(&f, &pid, 2, "ask_person", "denied", "KAN-2", "2026-11-11T08:00:00.000000+00:00").await;
    row(&f, &pid, 3, "run_failed", "error", "KAN-1", NOW).await;

    let first = c.get(&format!("{url}?limit=2")).await.json();
    assert_eq!((seqs(&first), first["next_before"].clone()), (vec![3, 2], json!(2)));
    assert_eq!(first["counts"], json!({"total": 3, "done": 1, "refused": 1, "failed": 1, "undone": 0, "at_work": 0}));
    assert_eq!(seqs(&c.get(&format!("{url}?limit=2&before=2")).await.json()), [1]);
    for (query, expected) in [
        ("ticket=kan-1", vec![3, 1]),
        ("result=refused", vec![2]),
        ("action=run_failed", vec![3]),
        ("action=runs", vec![3, 2, 1]),
        ("since=2026-11-11T00:00:00Z", vec![3, 2]),
        ("until=2026-11-11T00:00:00Z", vec![1]),
        ("member=board-ai", vec![]),
        ("member=nobody", vec![]),
    ] {
        assert_eq!(seqs(&c.get(&format!("{url}?{query}")).await.json()), expected, "{query}");
    }
    c.get(&format!("{url}?result=maybe")).await.assert_status(422);
    c.get(&format!("{url}?since=yesterday")).await.assert_status(422);
    c.get("/projects/nope/ai/log").await.assert_status(404);

    let one = c.get("/ai/log/aud_3").await;
    one.assert_status(200);
    let one = one.json();
    assert_eq!(one["entry"]["ending"], "failed");
    assert_eq!(seqs(&json!({"entries": one["around"]})), [1], "what shares its ticket");
    assert!(one["entry"].get("can_undo").is_none_or(Value::is_null));
    // the rows name a ticket nobody made: the page says it is gone, and offers no link to it
    assert_eq!(one["entry"]["ticket_gone"], json!(true));
    c.get("/ai/log/nope").await.assert_status(404);
}

#[tokio::test]
async fn what_a_team_does_is_in_the_log_under_its_name() {
    let Some(f) = start("what_a_team_does_is_in_the_log_under_its_name", true, &[]).await else { return };
    let c = &f.c;
    let (pid, _) = project(c).await;
    let team = runner(&f, &pid, "Claude Code · Backend", json!({})).await;
    let member = team["id"].as_str().expect("id");
    let page = c.get(&format!("/projects/{pid}/ai/log?member={member}")).await.json();
    assert_eq!(page["entries"][0]["action"], "team_created", "{page}");
    assert_eq!(page["entries"][0]["member_name"], team["name"]);
    assert_eq!(page["entries"][0]["ending"], "done");
    let id = page["entries"][0]["id"].as_str().expect("id");
    assert_eq!(c.get(&format!("/ai/log/{id}")).await.json()["entry"]["member_gone"], json!(false));
}

#[tokio::test]
async fn the_log_tab_has_a_sentence_for_every_action() {
    let Some(f) = start("the_log_tab_has_a_sentence_for_every_action", true, &[]).await else { return };
    let listed = f.c.get("/ai/log-actions").await;
    listed.assert_status(200);
    let listed = listed.json();
    let actions = listed["actions"].as_array().expect("actions");
    assert!(!actions.is_empty());
    let words = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/src/components/aiteam/logWords.ts");
    let words = tokio::fs::read_to_string(words).await.expect("the words of the Log tab");
    let missing: Vec<&str> = actions
        .iter()
        .filter_map(|a| a["name"].as_str())
        .filter(|name| !words.contains(&format!("\n  {name}: ")))
        .collect();
    assert!(missing.is_empty(), "no sentence in logWords.ts for {missing:?}");
}
