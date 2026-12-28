//! The plan of a release (issue #496) through the routes of `api/ai_releases.rs`: "Plan it", the Ready check by code
//! and by a reader that only reads, the BA's answers, and Approve. The stand-in CLI plays all three runs on the board's
//! real MCP tools.

// Unix only: it starts shell commands (Windows CI only compiles the tests).
#![cfg(unix)]

mod common;

use std::path::{Path, PathBuf};
use std::process::Command;

use common::{Ctl, Fixture, project, repo, runner_in, sign_in, start_ctl, ticket, until};
use serde_json::{Value, json};
use testkit::Resp;

const GOAL: &str = "People keep their filters when they reload.";

/// A description with all seven headings.
fn whole(example: &str) -> String {
    format!(
        "## Why\nIt is lost.\n## In\nThe filter.\n## Not in\nNone\n## Example\n{example}\n## Where\nui/board\n\
         ## Edge cases\nNone\n## Waits for\nNone"
    )
}

/// What the PM writes: `count` tickets in order, the second waiting for the first.
fn tickets(count: usize) -> String {
    let made: Vec<Value> = (1..=count)
        .map(|n| {
            json!({
                "title": format!("Keep filter number {n}"),
                "description": whole("Reload the board and the filter is on."),
                "criteria": [{"text": "It stays", "check": "npx vitest run filters"}],
                "sub_tasks": ["Store it"],
                "waits_for": if n == 2 { vec![0] } else { Vec::new() },
            })
        })
        .collect();
    Value::Array(made).to_string()
}

fn git(folder: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .args(["-c", "user.email=t@t", "-c", "user.name=T"])
        .args(args)
        .current_dir(folder)
        .output()
        .expect("git runs");
    assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

/// A project with a team on the stand-in CLI and the draft of release 5.12 with its goal.
struct Board {
    f: Fixture,
    ctl: Ctl,
    runs: tempfile::TempDir,
    pid: String,
    repo: PathBuf,
    key: String,
}

async fn board(name: &str) -> Option<Board> {
    let runs = tempfile::tempdir().expect("temporary folder");
    let runs_dir = runs.path().join("ai-runs").to_string_lossy().into_owned();
    let env = [("FAKE_CLAUDE_MODE", "v2"), ("KANBAN_AI_RUNS_DIR", runs_dir.as_str())];
    let (f, ctl) = start_ctl(name, &env).await?;
    sign_in(&f);
    let repo = repo(&f);
    git(&repo, &["init", "-q", "-b", "main"]);
    git(&repo, &["add", "-A"]);
    git(&repo, &["commit", "-q", "-m", "first"]);
    let (pid, _) = project(&f.c).await;
    let ops =
        json!({"worktrees": {"on": true, "handover": "pr"}, "commands": {"test": "true", "lint": "", "build": ""}});
    f.c.patch(&format!("/projects/{pid}/ai/settings"), json!({"ops": ops})).await.assert_status(200);
    runner_in(&f, &pid, &repo, "Backend team", json!({"pack_key": "feature_ui"})).await;
    let release = json!({"project_id": pid, "title": "Filters that stay", "version": "5.12"});
    let made = f.c.post("/releases", release).await;
    made.assert_status(201);
    let key = made.json()["key"].as_str().expect("key").to_string();
    let goal = json!({"field": "goal", "value": GOAL, "was": ""});
    f.c.put(&format!("/releases/{key}/goal"), goal).await.assert_status(200);
    Some(Board { f, ctl, runs, pid, repo, key })
}

fn said(r: &Resp) -> (u16, String) {
    (r.status, r.detail().as_str().unwrap_or_default().to_string())
}

impl Board {
    async fn act(&self, what: &str, body: Value) -> Resp {
        self.f.c.post(&format!("/releases/{}/{what}", self.key), body).await
    }

    async fn view(&self) -> Value {
        self.f.c.get(&format!("/releases/{}", self.key)).await.json()
    }

    /// Waits until no run of the plan goes on and the page says `wanted`.
    async fn settled(&self, wanted: &str) -> Value {
        let mut seen = Value::Null;
        until(60, async || {
            seen = self.view().await;
            let active = self.f.c.get(&format!("/tickets/{}/ai/runs", self.key)).await.json();
            let over = active.as_array().is_some_and(|runs| {
                runs.iter()
                    .all(|run| ["finished", "failed", "cancelled"].contains(&run["state"].as_str().unwrap_or("")))
            });
            over && seen["planning"]["state"] == wanted
        })
        .await;
        seen
    }

    /// Plans with these tickets and this reader, and waits for the end.
    async fn planned(&self, plan: &str, read: &str) -> Value {
        self.ctl.set(&[("FAKE_CLAUDE_RELEASE_PLAN", plan), ("FAKE_CLAUDE_RELEASE_READ", read)]);
        self.act("plan", json!({})).await.assert_status(200);
        self.settled("idle").await
    }

    async fn runs(&self) -> Vec<Value> {
        self.f.c.get(&format!("/tickets/{}/ai/runs", self.key)).await.json().as_array().cloned().unwrap_or_default()
    }

    async fn ticket(&self, key: &str) -> Value {
        self.f.c.get(&format!("/tickets/{key}")).await.json()
    }
}

fn keys(view: &Value) -> Vec<String> {
    view["tickets"].as_array().into_iter().flatten().filter_map(|t| t["key"].as_str()).map(str::to_string).collect()
}

fn ready(view: &Value) -> Vec<bool> {
    view["tickets"].as_array().into_iter().flatten().map(|t| t["ready"]["ready"] == true).collect()
}

#[tokio::test]
async fn a_goal_ends_as_an_approved_release_of_three_tickets() {
    let Some(b) = board("plan_journey").await else { return };
    let record = b.runs.path().join("args.jsonl");
    b.ctl.set(&[("FAKE_CLAUDE_RECORD", &record.to_string_lossy())]);
    let view = b.planned(&tickets(3), "{}").await;
    assert_eq!(keys(&view).len(), 3, "{view}");
    assert_eq!(ready(&view), [true, true, true], "{view}");
    assert_eq!(view["planning"]["planned"], true);
    let second = &view["tickets"][1];
    assert_eq!((&second["title"], &second["state"]), (&json!("Keep filter number 2"), &json!("waiting")));
    let made = b.ticket(&keys(&view)[1]).await;
    assert_eq!(made["blocked_by"], json!([keys(&view)[0]]));

    // the reader is a run of mode ask that has no tool to write or run anything; the planner has none to write files
    let lines = std::fs::read_to_string(&record).expect("record");
    let started: Vec<Vec<String>> = lines.lines().filter_map(|line| serde_json::from_str(line).ok()).collect();
    let disallowed = |args: &[String]| {
        let at = args.iter().position(|a| a == "--disallowedTools").expect("--disallowedTools");
        args[at + 1..].iter().take_while(|a| !a.starts_with("--")).cloned().collect::<Vec<_>>().join(",")
    };
    assert_eq!(started.len(), 2, "one planning run and one reader");
    for tool in ["Edit", "Write", "NotebookEdit"] {
        assert!(disallowed(&started[0]).contains(tool), "planner: {}", disallowed(&started[0]));
    }
    for tool in ["Edit", "Write", "NotebookEdit", "Bash"] {
        assert!(disallowed(&started[1]).split(',').any(|t| t == tool), "reader: {}", disallowed(&started[1]));
    }

    b.act("approve", json!({})).await.assert_status(200);
    assert_eq!(b.view().await["state"], "running");
    assert!(git(&b.repo, &["branch", "--list", "release/5.12"]).contains("release/5.12"));
}

#[tokio::test]
async fn the_reader_cannot_change_anything() {
    let Some(b) = board("plan_reads_only").await else { return };
    let log = b.runs.path().join("answers.jsonl");
    b.planned(&tickets(1), "{}").await;
    let first = keys(&b.view().await)[0].clone();
    let before = b.ticket(&first).await;
    // add a ticket, so that the reader has something to read, and let it try to write
    let calls = json!([
        {"name": "manage_ticket", "arguments": {"action": "update", "ticket_id": first, "title": "Changed by the reader"}},
        {"name": "ticket_items", "arguments": {"item": "comment", "action": "add", "ticket_id": first, "text": "hi"}},
        {"name": "manage_ticket", "arguments": {"action": "create", "project_id": b.pid, "title": "Made by the reader"}},
        {"name": "get_ticket", "arguments": {"ticket_id": first}},
    ]);
    b.ctl.set(&[
        ("FAKE_CLAUDE_RELEASE_LOG", &log.to_string_lossy()),
        ("FAKE_CLAUDE_RELEASE_READ", &json!({"calls": calls}).to_string()),
    ]);
    b.act("tickets", json!({"title": "Say when a filter is old"})).await.assert_status(200);
    b.settled("idle").await;
    let answers = std::fs::read_to_string(&log).expect("log");
    let refused = answers.lines().filter(|line| line.contains("This run only reads")).count();
    assert_eq!(refused, 3, "{answers}");
    let after = b.ticket(&first).await;
    assert_eq!((&after["title"], &after["comments"]), (&before["title"], &before["comments"]));
    let all = b.f.c.get(&format!("/projects/{}/tickets", b.pid)).await.json();
    assert_eq!(all.as_array().map(Vec::len), Some(3), "the release, the planned one and the added one");
}

#[tokio::test]
async fn the_ba_answers_the_readers_questions_once() {
    let Some(b) = board("plan_ba_answers").await else { return };
    let read = json!({"questions": {"number 2": ["What should a deleted tag show?"]}}).to_string();
    let view = b.planned(&tickets(2), &read).await;
    let asked = &view["tickets"][1]["ready"];
    assert_eq!((&asked["ready"], &asked["answered"]), (&json!(true), &json!(true)), "{view}");
    assert_eq!(asked["reader"], json!(["What should a deleted tag show?"]));
    let text = b.ticket(&keys(&view)[1]).await;
    assert!(text["description"].as_str().unwrap_or_default().contains("Answered by the BA"), "{text}");
    let modes: Vec<String> = b.runs().await.iter().map(|r| r["mode"].as_str().unwrap_or("").to_string()).collect();
    assert_eq!(modes.iter().filter(|m| *m == "ask").count(), 1, "one reader: {modes:?}");
    assert_eq!(modes.len(), 3, "planner, reader, BA: {modes:?}");
}

#[tokio::test]
async fn what_the_ba_cannot_know_is_asked_of_the_owner() {
    let Some(b) = board("plan_ba_asks").await else { return };
    b.ctl.set(&[("FAKE_CLAUDE_RELEASE_ANSWER", "ask")]);
    let read = json!({"questions": {"*": ["What should a deleted tag show?"]}}).to_string();
    b.ctl.set(&[("FAKE_CLAUDE_RELEASE_PLAN", &tickets(1)), ("FAKE_CLAUDE_RELEASE_READ", &read)]);
    b.act("plan", json!({})).await.assert_status(200);
    let mut view = Value::Null;
    until(60, async || {
        view = b.view().await;
        view["tickets"][0]["ready"]["asks"] == true
    })
    .await;
    assert_eq!(view["planning"]["state"], "answering");
    let run = view["tickets"][0]["ready"]["answer_run_id"].as_str().expect("run").to_string();
    b.f.c.post(&format!("/ai/runs/{run}/answer"), json!({"text": "An empty list"})).await.assert_status(200);
    let view = b.settled("idle").await;
    let now = &view["tickets"][0]["ready"];
    assert_eq!((&now["ready"], &now["answered"]), (&json!(true), &json!(true)), "{view}");
}

#[tokio::test]
async fn a_reader_that_fails_leaves_tickets_unread_and_approve_asks() {
    let Some(b) = board("plan_reader_fails").await else { return };
    b.ctl.set(&[("FAKE_CLAUDE_RELEASE_PLAN", &tickets(2)), ("FAKE_CLAUDE_RELEASE_READ", "fail")]);
    b.act("plan", json!({})).await.assert_status(200);
    let view = b.settled("idle").await;
    let first = &view["tickets"][0]["ready"];
    assert_eq!((&first["read"], &first["ready"], &first["missing"]), (&json!(false), &json!(false), &json!([])));
    for body in [json!({}), json!({"confirm": true})] {
        let (status, why) = said(&b.act("approve", body).await);
        assert_eq!(status, 409);
        assert!(why.contains(&keys(&view)[0]) && why.contains("approve anyway"), "{why}");
    }
    assert_eq!(git(&b.repo, &["branch", "--list", "release/5.12"]), "");

    // "Accept anyway" takes one ticket; "Read again" reads them
    assert_eq!(view["changed"], Value::Null, "the team's runs are not a person's change");
    let accept = format!("tickets/{}/accept", keys(&view)[0]);
    let view = b.act(&accept, json!({})).await.json();
    assert!(view["changed"]["by"].as_str().is_some_and(|by| !by.is_empty()), "{view}");
    assert!(view["changed"]["at"].as_str().is_some_and(|at| at.ends_with("+00:00")), "{view}");
    assert_eq!(view["tickets"][0]["ready"]["accepted"], true);
    assert_eq!(view["tickets"][1]["ready"]["accepted"], false);
    b.ctl.set(&[("FAKE_CLAUDE_RELEASE_READ", "{}")]);
    b.act("check", json!({})).await.assert_status(200);
    let view = b.settled("idle").await;
    assert_eq!(ready(&view), [true, true], "{view}");
}

#[tokio::test]
async fn approve_anyway_starts_a_release_with_a_ticket_that_is_not_ready() {
    let Some(b) = board("plan_anyway").await else { return };
    let view = b.planned(&tickets(1), "{}").await;
    let first = keys(&view)[0].clone();
    let spoiled = json!({"description": whole("")});
    b.f.c.patch(&format!("/tickets/{first}"), spoiled).await.assert_status(200);
    let view = b.view().await;
    let now = &view["tickets"][0]["ready"];
    // redone at once, with no run: the reader had no question, so its answer stands
    assert_eq!((&now["read"], &now["missing"]), (&json!(true), &json!(["“Example” is empty"])), "{view}");
    assert_eq!(view["planning"]["state"], "idle");
    assert_eq!(b.runs().await.len(), 2);
    assert_eq!(b.act("approve", json!({})).await.status, 409);
    b.act("approve", json!({"anyway": true})).await.assert_status(200);
    assert_eq!(b.view().await["state"], "running");
}

#[tokio::test]
async fn plan_it_again_keeps_the_tickets_and_makes_none_twice() {
    let Some(b) = board("plan_again").await else { return };
    let view = b.planned(&tickets(2), "{}").await;
    let first_keys = keys(&view);
    let by_hand = ticket(&b.f.c, &b.pid, "Written by hand", "todo").await;
    b.act("tickets", json!({"key": by_hand})).await.assert_status(200);
    // by key, no reader run starts
    assert_eq!(b.runs().await.len(), 2);
    assert_eq!(b.view().await["tickets"][2]["ready"]["read"], false);

    let log = b.runs.path().join("answers.jsonl");
    b.ctl.set(&[("FAKE_CLAUDE_RELEASE_LOG", &log.to_string_lossy())]);
    let view = b.planned(&tickets(3), "{}").await;
    assert_eq!(view["planning"]["again"], true);
    assert_eq!(keys(&view)[..3], [first_keys[0].clone(), first_keys[1].clone(), by_hand]);
    assert_eq!(keys(&view).len(), 4, "{view}");
    let answers = std::fs::read_to_string(&log).expect("log");
    assert!(answers.contains("has this title already"), "{answers}");
    let asked: Vec<String> =
        b.runs().await.iter().filter_map(|r| r["instruction"].as_str()).map(str::to_string).collect();
    let again = asked.iter().filter(|text| text.starts_with("Plan release")).any(|text| text.contains(&first_keys[0]));
    assert!(again, "the PM is told the tickets that are there: {asked:?}");
}

#[tokio::test]
async fn one_plan_at_a_time_and_stop_keeps_what_is_written() {
    let Some(b) = board("plan_stop").await else { return };
    b.ctl.set(&[("FAKE_CLAUDE_RELEASE_PLAN", "hang")]);
    b.act("plan", json!({})).await.assert_status(200);
    assert_eq!(b.view().await["planning"]["state"], "planning");
    assert_eq!(said(&b.act("plan", json!({})).await), (409, "The team is planning already.".to_string()));
    assert_eq!(said(&b.act("check", json!({})).await), (409, "The team is planning already.".to_string()));
    let view = b.act("plan/stop", json!({})).await.json();
    assert_eq!(view["planning"]["state"], "idle", "{view}");
    let states: Vec<Value> = b.runs().await.iter().map(|r| r["state"].clone()).collect();
    assert_eq!(states, [json!("cancelled")]);

    b.ctl.set(&[("FAKE_CLAUDE_RELEASE_PLAN", "fail")]);
    b.act("plan", json!({})).await.assert_status(200);
    b.settled("failed").await;
}

#[tokio::test]
async fn a_changed_goal_leaves_only_waiting_tickets_to_read_again() {
    let Some(b) = board("plan_goal_changed").await else { return };
    // the first one has no criterion, so that it joins by itself once a team has worked on it
    let mut made: Value = serde_json::from_str(&tickets(3)).expect("tickets");
    made[0]["criteria"] = json!([]);
    let view = b.planned(&made.to_string(), "{}").await;
    b.act("approve", json!({"anyway": true})).await.assert_status(200);
    let first = keys(&view)[0].clone();
    // a team works on the first one: its branch joins by itself
    b.ctl.set(&[("FAKE_CLAUDE_COMMIT", "def add(a, b):\n    return a + b\n")]);
    let team = b.f.c.get(&format!("/releases/{}", b.key)).await.json()["pm_teams"].clone();
    assert_eq!(team, json!([]), "only a draft lists the teams");
    let teams = b.f.c.get(&format!("/projects/{}/ai/teams", b.pid)).await.json();
    let to = json!({"assignee": teams[0]["id"], "status": "todo"});
    b.f.c.patch(&format!("/tickets/{first}"), to).await.assert_status(200);
    until(30, async || b.view().await["tickets"][0]["state"] == "in").await;
    let goal = json!({"field": "goal", "value": "Another goal.", "was": GOAL});
    b.f.c.put(&format!("/releases/{}/goal", b.key), goal).await.assert_status(200);
    let view = b.view().await;
    assert_eq!(view["state"], "paused");
    assert_eq!(view["tickets"][0].get("ready"), None, "a joined ticket is not checked");
    assert_eq!(view["tickets"][1]["ready"]["read"], false);
    assert_eq!(b.runs().await.len(), 2, "no run starts by itself");

    let read = json!({"questions": {"number 2": ["Why?"]}}).to_string();
    b.ctl.set(&[("FAKE_CLAUDE_RELEASE_READ", &read)]);
    b.act("check", json!({})).await.assert_status(200);
    let view = b.settled("idle").await;
    assert_eq!(view["tickets"][1]["ready"]["reader"], json!(["Why?"]), "{view}");
    // after the release was approved once, no BA writes a ticket
    assert_eq!(b.runs().await.len(), 3, "planner, reader, reader");
    let asked = b.runs().await;
    let last = asked.iter().max_by_key(|r| r["number"].as_i64()).and_then(|r| r["instruction"].as_str());
    assert!(!last.unwrap_or_default().contains(&first), "{last:?}");
}

#[tokio::test]
async fn only_a_person_plans_and_a_release_that_was_never_read_is_approved_as_before() {
    let Some(b) = board("plan_person").await else { return };
    let by_hand = ticket(&b.f.c, &b.pid, "Written by hand", "todo").await;
    b.act("tickets", json!({"key": by_hand})).await.assert_status(200);
    let (status, why) = said(&b.act("tickets", json!({})).await);
    assert_eq!((status, why.as_str()), (400, "Give key or title, one of them."));
    b.f.c.post("/releases/NO-1/plan", json!({})).await.assert_status(404);
    let accept = b.act("tickets/NO-9/accept", json!({})).await;
    assert_eq!(accept.status, 404);
    // no plan and no reader ever: nothing to ask about
    b.act("approve", json!({})).await.assert_status(200);
    let (status, why) = said(&b.act("plan", json!({})).await);
    assert_eq!((status, why.as_str()), (409, "A release is planned before it is approved."));
}
