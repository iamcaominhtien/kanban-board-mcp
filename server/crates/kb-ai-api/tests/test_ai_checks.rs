//! The checks the board runs itself (issue #493), through the routes of `api/ai_checks.rs` over a real git repository
//! and a worktree the test makes with `git`: one test for each step and edge case of the ticket.

// Unix only: it starts shell commands and kills processes (Windows CI only compiles the tests).
#![cfg(unix)]

mod common;

use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use common::{Fixture, exec, insert, project, run, scalar, start_without_file_manager, team, ticket, tmp, until};
use serde_json::{Value, json};
use testkit::{Client, Options, Server};

/// `git` in a folder, which must succeed; its output.
fn git(folder: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .args(["-c", "user.email=t@t", "-c", "user.name=T"])
        .args(args)
        .current_dir(folder)
        .output()
        .expect("git runs");
    assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8_lossy(&out.stdout).into_owned()
}

/// A project with a folder per ticket, and one ticket whose folder is there with one commit.
struct Board {
    f: Fixture,
    pid: String,
    ticket: String,
    folder: PathBuf,
}

/// A repository with one commit, a worktree of it for a new ticket, and the project's commands set to `ops`.
async fn board(name: &str, ops: Value) -> Option<Board> {
    let f = start_without_file_manager(name).await?;
    let (pid, _) = project(&f.c).await;
    let repo = tmp(&f).join("repo");
    std::fs::create_dir_all(&repo).expect("repo folder");
    git(&repo, &["init", "-q", "-b", "main"]);
    std::fs::write(repo.join("calc.py"), "def add(a, b):\n    return a - b\n").expect("calc.py");
    std::fs::write(repo.join(".gitignore"), "cache/\n").expect(".gitignore");
    git(&repo, &["add", "."]);
    git(&repo, &["commit", "-q", "-m", "first"]);
    let tid = ticket(&f.c, &pid, "Fix add()", "todo").await;
    let folder = add_worktree(&f, &repo, &pid, &tid).await;
    set_ops(&f.c, &pid, ops).await;
    Some(Board { f, pid, ticket: tid, folder })
}

/// A worktree of the repository for a ticket, and its row (state `active`).
async fn add_worktree(f: &Fixture, repo: &Path, pid: &str, tid: &str) -> PathBuf {
    let path = tmp(f).join("repo.worktrees").join(tid);
    let branch = format!("ai/{tid}-work");
    git(repo, &["worktree", "add", "-q", "-b", &branch, &path.to_string_lossy(), "main"]);
    insert(
        &f.server,
        "ai_worktree",
        &json!({"ticket_id": tid, "project_id": pid, "repo": repo.to_string_lossy(), "path": path.to_string_lossy(),
                "branch": branch, "base": "main", "port": 3101, "state": "active", "conflict_files": "[]",
                "created_at": common::NOW}),
    )
    .await;
    path
}

/// `ops` of the project: a folder per ticket on, and whatever `extra` holds.
async fn set_ops(c: &Client, pid: &str, extra: Value) {
    let mut ops = json!({"worktrees": {"on": true, "handover": "local"}});
    for (key, value) in extra.as_object().expect("ops") {
        ops[key] = value.clone();
    }
    c.patch(&format!("/projects/{pid}/ai/settings"), json!({"ops": ops})).await.assert_status(200);
}

fn commands(test: &str, lint: &str, build: &str) -> Value {
    json!({"commands": {"test": test, "lint": lint, "build": build}})
}

fn url(ticket: &str) -> String {
    format!("/tickets/{ticket}/checks")
}

/// The ticket's rows once none of them is queued or running.
async fn ended(c: &Client, ticket: &str) -> Vec<Value> {
    let mut rows = Vec::new();
    until(30, async || {
        rows = c.get(&url(ticket)).await.json().as_array().cloned().unwrap_or_default();
        !rows.is_empty() && rows.iter().all(|row| row["state"] != "queued" && row["state"] != "running")
    })
    .await;
    rows
}

/// Starts a check, which must be accepted, and returns its rows once it is over.
async fn checked(b: &Board) -> Vec<Value> {
    b.f.c.post_empty(&url(&b.ticket)).await.assert_status(202);
    ended(&b.f.c, &b.ticket).await
}

/// What the ticket says about its folder and what waits for it.
async fn folder_of(b: &Board) -> Value {
    b.f.c.get(&format!("/tickets/{}/checks/folder", b.ticket)).await.json()
}

/// A question of the ticket as the API shows it.
async fn question_of(b: &Board, id: &str) -> Value {
    let all = b.f.c.get(&format!("/questions?ticket={}", b.ticket)).await.json();
    all.as_array().expect("list").iter().find(|q| q["id"] == id).cloned().expect("the question")
}

async fn row_state(c: &Client, ticket: &str, index: usize) -> String {
    c.get(&url(ticket)).await.json()[index]["state"].as_str().unwrap_or("").to_string()
}

fn alive(pid: &str) -> bool {
    Path::new(&format!("/proc/{pid}/status")).exists()
        && !std::fs::read_to_string(format!("/proc/{pid}/status")).unwrap_or_default().contains("State:\tZ")
}

/// A command that starts a child which outlives it unless the whole group is stopped, and notes the child's id.
fn sleeper(pid_file: &Path) -> String {
    format!("sleep 600 & echo $! > '{}'; wait", pid_file.display())
}

async fn noted_pid(pid_file: &Path) -> String {
    until(20, async || std::fs::read_to_string(pid_file).is_ok_and(|text| text.ends_with('\n'))).await;
    std::fs::read_to_string(pid_file).expect("the child's id").trim().to_string()
}

#[tokio::test]
async fn test_the_commands_run_on_the_folders_commit_and_say_what_came_out() {
    let ops = commands("echo '214 passed'", "echo '1 failed, 213 passed'; false", "");
    let Some(b) = board("checks_example", ops).await else { return };
    let head = git(&b.folder, &["rev-parse", "--short=7", "HEAD"]).trim().to_string();

    let r = b.f.c.post_empty(&url(&b.ticket)).await;
    r.assert_status(202);
    let body = r.json();
    assert_eq!(body["commit"], head);
    let started: Vec<(&str, &str)> = body["checks"]
        .as_array()
        .expect("rows")
        .iter()
        .map(|row| (row["kind"].as_str().expect("kind"), row["state"].as_str().expect("state")))
        .collect();
    assert_eq!(started, [("test", "queued"), ("lint", "queued"), ("build", "skipped")]);

    let rows = ended(&b.f.c, &b.ticket).await;
    let test = &rows[0];
    assert_eq!((test["state"].as_str(), test["exit_code"].as_i64()), (Some("passed"), Some(0)), "{test}");
    assert_eq!(test["commit"], head);
    assert_eq!(test["command"], "echo '214 passed'");
    assert_eq!(test["tail"], "214 passed");
    assert!(test["started_at"].is_string() && test["ended_at"].is_string(), "{test}");
    assert_eq!(test["asked_by"], "user");
    let lint = &rows[1];
    assert_eq!((lint["state"].as_str(), lint["exit_code"].as_i64()), (Some("failed"), Some(1)), "{lint}");
    assert_eq!(lint["tail"], "1 failed, 213 passed");
}

#[tokio::test]
async fn test_a_command_that_is_not_set_or_is_switched_off_is_skipped_never_passed() {
    let mut ops = commands("", "exit 9", "true");
    ops["checks_off"] = json!(["lint"]);
    let Some(b) = board("checks_skipped", ops).await else { return };
    let rows = checked(&b).await;
    assert_eq!(rows[0]["state"], "skipped");
    assert_eq!(rows[0]["tail"], "No command set");
    assert_eq!(rows[0]["reason"]["code"], "no_command");
    assert_eq!(rows[1]["state"], "skipped");
    assert_eq!(rows[1]["reason"]["code"], "switched_off");
    assert_eq!(rows[2]["state"], "passed");

    // nothing at all to run is still an answer, three times skipped
    set_ops(&b.f.c, &b.pid, commands("", "", "")).await;
    let r = b.f.c.post_empty(&url(&b.ticket)).await;
    r.assert_status(202);
    assert!(r.json()["checks"].as_array().expect("rows").iter().all(|row| row["state"] == "skipped"));
}

#[tokio::test]
async fn test_a_command_that_does_not_exist_could_not_run_with_the_systems_words() {
    let Some(b) = board("checks_missing", commands("no-such-tool-493 --all", "", "")).await else { return };
    let rows = checked(&b).await;
    assert_eq!(rows[0]["state"], "could_not_run", "{}", rows[0]);
    assert_eq!(rows[0]["exit_code"], 127);
    assert!(rows[0]["tail"].as_str().expect("tail").contains("no-such-tool-493"), "{}", rows[0]);
}

#[tokio::test]
async fn test_without_a_folder_with_a_commit_there_is_nothing_to_check() {
    let Some(b) = board("checks_refused", commands("true", "", "")).await else { return };
    let c = &b.f.c;
    let refused = async |ticket: &str| {
        let r = c.post_empty(&url(ticket)).await;
        r.assert_status(409);
        r.detail().as_str().expect("detail").to_string()
    };
    c.get("/tickets/nope/checks").await.assert_status(404);
    c.post_empty("/tickets/nope/checks").await.assert_status(404);
    c.post_empty("/checks/nope/cancel").await.assert_status(404);

    let other = ticket(c, &b.pid, "No work yet", "todo").await;
    // no AI team yet: the ticket shows no checks
    let available = format!("/tickets/{other}/checks/folder");
    assert_eq!(c.get(&available).await.json()["available"], false);
    team(&b.f.server, &b.pid, "Claude Code · Backend", json!({"working_dir": b.folder.to_string_lossy()})).await;
    assert_eq!(c.get(&available).await.json()["available"], true);
    assert_eq!(c.get(&url(&other)).await.json(), json!([]));
    assert_eq!(refused(&other).await, "There is no work on this ticket yet. Its folder comes with the first run.");

    std::fs::write(b.folder.join("calc.py"), "changed\n").expect("edit");
    std::fs::write(b.folder.join("new.txt"), "new\n").expect("new file");
    assert_eq!(
        refused(&b.ticket).await,
        "The folder has changes that are not in a commit: 2 files. Commit them first."
    );
    let info = c.get(&format!("/tickets/{}/checks/folder", b.ticket)).await.json();
    assert_eq!((info["folder"].as_str(), info["uncommitted"].as_i64()), (Some("ready"), Some(2)), "{info}");
    assert_eq!(info["commands"]["test"], "true");
    assert_eq!(c.get(&url(&b.ticket)).await.json(), json!([]), "a refused check leaves no rows");

    exec(&b.f.server, "UPDATE ai_worktree SET state = 'removed' WHERE ticket_id = ?", &[json!(b.ticket)]).await;
    assert_eq!(refused(&b.ticket).await, "The folder of this ticket is gone, so nothing can be checked again.");

    c.patch(&format!("/projects/{}/ai/settings", b.pid), json!({"ops": {"worktrees": {"on": false}}}))
        .await
        .assert_status(200);
    assert_eq!(refused(&b.ticket).await, "Turn on a folder per ticket first");
}

#[tokio::test]
async fn test_one_check_at_a_time_and_a_cancel_stops_the_command_and_its_children() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let pid_file = dir.path().join("child.pid");
    let Some(b) = board("checks_cancel", commands(&sleeper(&pid_file), "true", "")).await else { return };
    let c = &b.f.c;
    c.post_empty(&url(&b.ticket)).await.assert_status(202);
    let child = noted_pid(&pid_file).await;

    let again = c.post_empty(&url(&b.ticket)).await;
    again.assert_status(409);
    assert_eq!(again.detail(), "Checks are already running for this ticket.");

    let rows = c.get(&url(&b.ticket)).await.json();
    assert_eq!(rows[0]["state"], "running", "{rows}");
    for row in [&rows[1], &rows[0]] {
        c.post_empty(&format!("/checks/{}/cancel", row["id"].as_str().expect("id"))).await.assert_status(200);
    }
    let rows = ended(c, &b.ticket).await;
    for row in &rows[..2] {
        assert_eq!(row["state"], "cancelled", "{row}");
        assert_eq!(row["reason"], json!({"code": "stopped", "by": "user"}), "{row}");
    }
    until(10, async || !alive(&child)).await;
    let late = c.post_empty(&format!("/checks/{}/cancel", rows[0]["id"].as_str().expect("id"))).await;
    late.assert_status(409);
}

#[tokio::test]
async fn test_the_time_limit_stops_the_whole_process_group() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let pid_file = dir.path().join("child.pid");
    let mut ops = commands(&sleeper(&pid_file), "true", "");
    ops["check_minutes"] = json!(0.02);
    let Some(b) = board("checks_limit", ops).await else { return };
    let rows = checked(&b).await;
    assert_eq!(rows[0]["state"], "failed", "{}", rows[0]);
    assert_eq!(rows[0]["exit_code"], Value::Null);
    assert_eq!(rows[0]["reason"]["code"], "timeout");
    assert_eq!(rows[0]["tail"], "Stopped after 0.02 minutes.");
    assert_eq!(rows[1]["state"], "passed", "the next command still runs");
    let child = noted_pid(&pid_file).await;
    until(10, async || !alive(&child)).await;
}

#[tokio::test]
async fn test_two_checks_run_at_once_on_this_computer_and_the_third_waits_its_turn() {
    let Some(b) = board("checks_two_places", commands("sleep 600", "", "")).await else { return };
    let c = &b.f.c;
    let repo = tmp(&b.f).join("repo");
    let second = ticket(c, &b.pid, "Second", "todo").await;
    let third = ticket(c, &b.pid, "Third", "todo").await;
    add_worktree(&b.f, &repo, &b.pid, &second).await;
    add_worktree(&b.f, &repo, &b.pid, &third).await;
    for tid in [&b.ticket, &second] {
        c.post_empty(&url(tid)).await.assert_status(202);
        until(20, async || row_state(c, tid, 0).await == "running").await;
    }
    c.post_empty(&url(&third)).await.assert_status(202);
    let info = format!("/tickets/{third}/checks/folder");
    until(20, async || c.get(&info).await.json()["waits"] == "computer").await;
    assert_eq!(row_state(c, &third, 0).await, "queued");

    // a place comes free: the third one starts
    let first = c.get(&url(&b.ticket)).await.json()[0]["id"].as_str().expect("id").to_string();
    c.post_empty(&format!("/checks/{first}/cancel")).await.assert_status(200);
    until(20, async || row_state(c, &third, 0).await == "running").await;
}

#[tokio::test]
async fn test_a_command_that_changes_files_fails_and_exactly_those_files_are_put_back() {
    // it changes a file, makes one and writes into a folder git ignores
    let change = "echo x >> calc.py; echo snap > snapshot.txt; mkdir -p cache; echo c > cache/c; true";
    let Some(b) = board("checks_changes", commands(change, "true", "")).await else { return };
    let rows = checked(&b).await;
    assert_eq!(rows[0]["state"], "failed", "{}", rows[0]);
    assert_eq!(rows[0]["exit_code"], 0);
    assert_eq!(rows[0]["reason"]["code"], "changed_files");
    assert_eq!(rows[0]["reason"]["files"], json!(["calc.py", "snapshot.txt"]));
    let tail = rows[0]["tail"].as_str().expect("tail");
    let copy = format!("refs/kanban/checks/{}", rows[0]["id"].as_str().expect("id"));
    assert_eq!(
        tail,
        format!(
            "The board kept a copy of the changed files: git show {copy}\n\
             The command changed files: calc.py, snapshot.txt\nThey were put back."
        )
    );
    assert_eq!((rows[0]["reason"]["count"].as_i64(), rows[0]["reason"]["restored"].as_bool()), (Some(2), Some(true)));
    // what was taken out of the folder is not lost: it is in the copy
    assert_eq!(git(&b.folder, &["show", &format!("{copy}:snapshot.txt")]), "snap\n");
    assert_eq!(rows[1]["state"], "passed");
    assert_eq!(git(&b.folder, &["status", "--porcelain"]), "");
    assert!(!b.folder.join("snapshot.txt").exists());
    assert!(b.folder.join("cache/c").exists(), "what git ignores is left alone");
}

#[tokio::test]
async fn test_the_output_is_cleaned_and_secrets_are_not_kept() {
    let print = "printf '\\033[31mred\\033[0m \\377\\n'; echo key ghp_abcdefghijklmnop0123";
    let Some(b) = board("checks_output", commands(print, "seq 1 1000", "")).await else { return };
    let rows = checked(&b).await;
    assert_eq!(rows[0]["state"], "passed", "{}", rows[0]);
    assert_eq!(rows[0]["tail"], "red \u{fffd}\nkey gh_••••");
    let long = rows[1]["tail"].as_str().expect("tail");
    assert_eq!(long.lines().count(), 200);
    assert!(long.starts_with("801\n") && long.ends_with("\n1000"), "{long}");
    assert_eq!(rows[1]["cut"], true);
    assert_eq!(rows[1]["reason"], Value::Null);
}

/// Sends the board a signal with `kill`, which must succeed.
async fn signal(server: &Server, name: &str) {
    let pid = server.pid().to_string();
    let status = tokio::process::Command::new("kill").args([name, &pid]).status().await.expect("kill runs");
    assert!(status.success());
}

/// Kills the board with `kill -9` and starts another one on the same database.
async fn restarted(b: &Board) -> Server {
    signal(&b.f.server, "-9").await;
    let env = [
        ("KANBAN_DB_PATH", b.f.server.db_path()),
        ("KANBAN_CONFIG_DIR", b.f.server.config_dir()),
        ("KANBAN_WORKSPACE_ROOT", b.f.server.workspace_root()),
        ("HOME", tmp(&b.f)),
    ];
    let env = env.into_iter().map(|(k, v)| (k.to_string(), v.to_string_lossy().into_owned())).collect();
    Server::start_with(Options { env, ..Options::default() }).await
}

#[tokio::test]
async fn test_a_check_left_by_a_killed_board_is_stopped_and_cancelled_at_the_next_start() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let pid_file = dir.path().join("child.pid");
    let Some(b) = board("checks_killed", commands(&sleeper(&pid_file), "true", "")).await else { return };
    b.f.c.post_empty(&url(&b.ticket)).await.assert_status(202);
    let child = noted_pid(&pid_file).await;
    let noted = "SELECT pid_started_at FROM ticket_check WHERE ticket_id = ? AND kind = 'test'";
    until(20, async || !scalar(&b.f.server, noted, &[json!(b.ticket)]).await.is_null()).await;

    let next = restarted(&b).await;

    until(10, async || !alive(&child)).await;
    let rows = next.client().get(&url(&b.ticket)).await.json();
    assert_eq!(rows[0]["state"], "cancelled", "{rows}");
    assert_eq!(rows[0]["reason"], json!({"code": "closed"}));
    assert_eq!(rows[1]["state"], "cancelled", "{rows}");
}

#[tokio::test]
async fn test_a_check_waits_until_the_run_of_the_team_has_ended_and_takes_its_commit() {
    let Some(b) = board("checks_waits_run", commands("cat calc.py", "", "")).await else { return };
    let c = &b.f.c;
    let team_id = team(&b.f.server, &b.pid, "Claude Code · Backend", json!({})).await;
    let run_id = run(&b.f.server, &b.pid, &team_id, &b.ticket, "running", None).await;
    // the team is at work: the folder is not clean, and the check is accepted all the same
    std::fs::write(b.folder.join("calc.py"), "half done\n").expect("edit");
    let r = c.post_empty(&url(&b.ticket)).await;
    r.assert_status(202);
    assert_eq!(r.json()["commit"], Value::Null);
    let info = format!("/tickets/{}/checks/folder", b.ticket);
    until(20, async || c.get(&info).await.json()["waits"] == "run").await;
    assert_eq!(row_state(c, &b.ticket, 0).await, "queued");

    std::fs::write(b.folder.join("calc.py"), "done\n").expect("edit");
    git(&b.folder, &["commit", "-q", "-am", "second"]);
    exec(&b.f.server, "UPDATE ai_run SET state = 'finished' WHERE id = ?", &[json!(run_id)]).await;
    let rows = ended(c, &b.ticket).await;
    assert_eq!(rows[0]["state"], "passed", "{}", rows[0]);
    assert_eq!(rows[0]["commit"], git(&b.folder, &["rev-parse", "--short=7", "HEAD"]).trim());
    assert_eq!(rows[0]["tail"], "done");
}

#[tokio::test]
async fn test_a_run_of_the_team_does_not_start_while_the_checks_run() {
    let Some(b) = board("checks_hold_run", commands("sleep 600", "", "")).await else { return };
    let c = &b.f.c;
    c.post_empty(&url(&b.ticket)).await.assert_status(202);
    until(20, async || row_state(c, &b.ticket, 0).await == "running").await;
    let team_id = team(&b.f.server, &b.pid, "Claude Code · Backend", json!({})).await;
    c.patch(&format!("/tickets/{}", b.ticket), json!({"assignee": team_id})).await.assert_status(200);
    let runs = format!("/tickets/{}/ai/runs", b.ticket);
    until(30, async || {
        c.get(&runs).await.json()[0]["waiting_reason"] == "Waiting for the checks in this ticket's folder to end"
    })
    .await;
    assert_eq!(c.get(&runs).await.json()[0]["state"], "queued");
}

#[tokio::test]
async fn test_a_check_tells_open_pages_with_an_event() {
    let Some(b) = board("checks_events", commands("true", "", "")).await else { return };
    let mut events = b.f.server.events().await;
    b.f.c.post_empty(&url(&b.ticket)).await.assert_status(202);
    let mut states = Vec::new();
    while states.last().is_none_or(|last| last != "done") {
        let data = events.next(Duration::from_secs(20)).await.expect("an event");
        let event: Value = serde_json::from_str(&data).expect("JSON");
        if event["type"] == "ai.check" {
            assert_eq!(event["ticket_id"], b.ticket);
            states.push(event["state"].as_str().expect("state").to_string());
        }
    }
    assert_eq!(states, ["queued", "running", "passed", "done"]);
}

#[tokio::test]
async fn test_a_viewer_reads_the_checks_but_does_not_run_them() {
    let Some(b) = board("checks_viewer", commands("true", "", "")).await else { return };
    let c = &b.f.c;
    let r = c.post(&format!("/projects/{}/members", b.pid), json!({"name": "Vi Le", "role": "viewer"})).await;
    r.assert_status(201);
    let viewer = b.f.server.client().header("x-actor", "Vi Le");
    let refused = viewer.post_empty(&url(&b.ticket)).await;
    refused.assert_status(403);
    assert_eq!(refused.detail(), "You can read this project, not run its commands.");
    viewer.get(&url(&b.ticket)).await.assert_status(200);
    assert_eq!(viewer.get(&format!("/tickets/{}/checks/folder", b.ticket)).await.json()["can_run"], false);
    assert_eq!(c.get(&format!("/tickets/{}/checks/folder", b.ticket)).await.json()["can_run"], true);
}

#[tokio::test]
async fn test_a_deleted_ticket_takes_its_checks_with_it() {
    let Some(b) = board("checks_deleted", commands("true", "", "")).await else { return };
    checked(&b).await;
    let count = "SELECT COUNT(*) FROM ticket_check WHERE ticket_id = ?";
    assert_eq!(scalar(&b.f.server, count, &[json!(b.ticket)]).await, 3);
    b.f.c.delete(&format!("/tickets/{}", b.ticket)).await.assert_status(204);
    assert_eq!(scalar(&b.f.server, count, &[json!(b.ticket)]).await, 0);
}

/// A command that says it has started and then waits for a file to appear.
fn waits_for(started: &Path, go: &Path) -> String {
    format!("touch '{}'; while [ ! -f '{}' ]; do sleep 0.1; done", started.display(), go.display())
}

#[tokio::test]
async fn test_nothing_is_handed_over_and_no_answer_is_taken_while_a_check_works_in_the_folder() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let (started, go) = (dir.path().join("started"), dir.path().join("go"));
    let Some(b) = board("checks_folder_busy", commands(&waits_for(&started, &go), "", "")).await else { return };
    let c = &b.f.c;
    let team_id = team(&b.f.server, &b.pid, "Claude Code · Backend", json!({})).await;
    let asking = run(&b.f.server, &b.pid, &team_id, &b.ticket, "needs_input", None).await;
    c.post_empty(&url(&b.ticket)).await.assert_status(202);
    until(20, async || started.exists()).await;

    let busy = "The checks are running in this ticket's folder. Stop them or let them end first.";
    let worktree = format!("/tickets/{}/ai/worktree", b.ticket);
    let comments = "SELECT comments FROM ticket WHERE id = ?";
    let before = scalar(&b.f.server, comments, &[json!(b.ticket)]).await;
    let answered = c.post(&format!("/ai/runs/{asking}/answer"), json!({"text": "Yes"})).await;
    answered.assert_status(409);
    assert_eq!(answered.detail(), busy);
    assert_eq!(scalar(&b.f.server, comments, &[json!(b.ticket)]).await, before, "no comment for an answer not taken");
    for action in ["commit", "outputs"] {
        let r = c.post_empty(&format!("{worktree}/{action}")).await;
        r.assert_status(409);
        assert_eq!(r.detail(), busy, "{action}");
    }
    let removed = c.post(&format!("{worktree}/remove"), json!({"force": true})).await;
    removed.assert_status(409);
    assert_eq!(removed.detail(), busy);
    let merged = c.post_empty(&format!("/tickets/{}/ai/merge", b.ticket)).await;
    assert_eq!(merged.json(), json!({"merged": false, "refused": busy}));
    assert!(b.folder.join(".git").exists());

    std::fs::write(&go, "").expect("go");
    assert_eq!(ended(c, &b.ticket).await[0]["state"], "passed");
    c.post(&format!("{worktree}/remove"), json!({"force": true})).await.assert_status(200);
}

#[tokio::test]
async fn test_a_clicked_answer_waits_for_the_check_in_the_folder_and_then_starts_the_run() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let (started, go) = (dir.path().join("started"), dir.path().join("go"));
    let Some(b) = board("checks_clicked_answer", commands(&waits_for(&started, &go), "", "")).await else { return };
    let (c, server) = (&b.f.c, &b.f.server);
    let team_id = team(server, &b.pid, "Claude Code · Backend", json!({})).await;
    let asking = run(server, &b.pid, &team_id, &b.ticket, "needs_input", None).await;
    insert(
        server,
        "ai_question",
        &json!({"id": "q1", "project_id": b.pid, "ticket_id": b.ticket, "run_id": asking,
                "asker": "{\"kind\": \"team\"}", "level": "stops", "text": "Go on?", "reversible": false,
                "options": "[{\"key\": \"yes\", \"label\": \"Yes\"}]", "state": "open", "asked_at": common::NOW}),
    )
    .await;
    c.post_empty(&url(&b.ticket)).await.assert_status(202);
    until(20, async || started.exists()).await;
    c.post("/questions/q1/answer", json!({"key": "yes"})).await.assert_status(200);

    // past its ten seconds, and past a few more passes: the answer stands and has not started the run
    let sent = "SELECT COUNT(*) FROM ai_question WHERE id = ? AND delivered_at IS NOT NULL";
    let state = "SELECT state FROM ai_run WHERE id = ?";
    until(20, async || {
        scalar(server, "SELECT COUNT(*) FROM ai_question WHERE id = ? AND state = 'answered'", &[json!("q1")]).await
            == 1
    })
    .await;
    tokio::time::sleep(Duration::from_secs(5)).await;
    assert_eq!(scalar(server, state, &[json!(asking)]).await, "needs_input");
    assert_eq!(scalar(server, sent, &[json!("q1")]).await, 0);
    // and the person is told why nothing happens
    assert_eq!(question_of(&b, "q1").await["waits_for_check"], true);
    assert_eq!(folder_of(&b).await["words_wait"], json!([asking]));

    std::fs::write(&go, "").expect("go");
    assert_eq!(ended(c, &b.ticket).await[0]["state"], "passed");
    until(20, async || scalar(server, sent, &[json!("q1")]).await == 1).await;
    assert_ne!(scalar(server, state, &[json!(asking)]).await, "needs_input");
    assert_eq!(scalar(server, "SELECT answer FROM ai_run WHERE id = ?", &[json!(asking)]).await, "Yes");
    assert_eq!(question_of(&b, "q1").await["waits_for_check"], false);
    let ticket = c.get(&format!("/tickets/{}", b.ticket)).await.json();
    let answers = ticket["comments"].as_array().expect("comments").iter().filter(|x| x["text"] == "**Answer:** Yes");
    assert_eq!(answers.count(), 1, "started once: {}", ticket["comments"]);
}

#[tokio::test]
async fn test_a_chat_message_refused_during_a_check_leaves_the_question_and_the_chat_as_they_were() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let (started, go) = (dir.path().join("started"), dir.path().join("go"));
    let Some(b) = board("checks_chat_answer", commands(&waits_for(&started, &go), "", "")).await else { return };
    let (c, server) = (&b.f.c, &b.f.server);
    let team_id = team(server, &b.pid, "Claude Code · Backend", json!({})).await;
    c.patch(&format!("/tickets/{}", b.ticket), json!({"assignee": team_id})).await.assert_status(200);
    let asking = run(server, &b.pid, &team_id, &b.ticket, "needs_input", None).await;
    let question = |id: &str, state: &str, answer: Value| {
        json!({"id": id, "project_id": b.pid, "ticket_id": b.ticket, "run_id": asking,
               "asker": "{\"kind\": \"team\"}", "level": "stops", "text": "Go on?", "reversible": false,
               "options": "[{\"key\": \"yes\", \"label\": \"Yes\"}]", "state": state, "asked_at": common::NOW,
               "answer": answer, "answered_at": if state == "open" { Value::Null } else { json!(common::NOW) }})
    };
    let click = json!("{\"key\": \"yes\", \"label\": \"Yes\"}");
    insert(server, "ai_question", &question("clicked", "answered", click)).await;
    insert(server, "ai_question", &question("asked", "open", Value::Null)).await;
    let chat = c.post_empty(&format!("/ai/scopes/ticket/{}/chat", b.ticket)).await.json();
    let messages = format!("/ai/assist/chats/{}/messages", chat["id"].as_str().expect("id"));
    c.post_empty(&url(&b.ticket)).await.assert_status(202);
    until(20, async || started.exists()).await;

    let said = json!({"text": "Use SQLite", "mode": "ask"});
    let refused = c.post(&messages, said.clone()).await;
    assert!((400..500).contains(&refused.status), "{}: {}", refused.status, refused.text());
    assert!(refused.text().contains("check"), "{}", refused.text());
    let asked = question_of(&b, "asked").await;
    assert_eq!((&asked["state"], &asked["answer"]), (&json!("open"), &Value::Null), "{asked}");
    assert_eq!(question_of(&b, "clicked").await["state"], "answered");
    assert_eq!(scalar(server, "SELECT COUNT(*) FROM ai_chat_message WHERE id <> ?", &[json!("")]).await, 0);

    // the same words again, after the check: the run gets them, with the click
    std::fs::write(&go, "").expect("go");
    ended(c, &b.ticket).await;
    let sent = c.post(&messages, said).await;
    assert!(sent.status < 300, "{}: {}", sent.status, sent.text());
    assert_eq!(question_of(&b, "asked").await["answer"], json!({"text": "Use SQLite"}));
    let told = scalar(server, "SELECT answer FROM ai_run WHERE id = ?", &[json!(asking)]).await;
    let told = told.as_str().expect("the run's answer");
    assert!(told.contains("Yes") && told.contains("Use SQLite"), "{told}");
}

#[tokio::test]
async fn test_files_that_are_not_in_a_commit_are_never_checked() {
    let Some(b) = board("checks_dirty_waiting", commands("sleep 600", "", "")).await else { return };
    let c = &b.f.c;
    // both places of this computer are taken, so the third check waits with its commit noted
    let repo = tmp(&b.f).join("repo");
    let mut others = Vec::new();
    for title in ["Second", "Third"] {
        let tid = ticket(c, &b.pid, title, "todo").await;
        add_worktree(&b.f, &repo, &b.pid, &tid).await;
        c.post_empty(&url(&tid)).await.assert_status(202);
        until(20, async || row_state(c, &tid, 0).await == "running").await;
        others.push(tid);
    }
    c.post_empty(&url(&b.ticket)).await.assert_status(202);
    std::fs::write(b.folder.join("calc.py"), "not committed\n").expect("edit");
    let first = c.get(&url(&others[0])).await.json()[0]["id"].as_str().expect("id").to_string();
    c.post_empty(&format!("/checks/{first}/cancel")).await.assert_status(200);
    let rows = ended(c, &b.ticket).await;
    assert_eq!(rows[0]["state"], "cancelled", "{}", rows[0]);
    assert_eq!(rows[0]["reason"]["code"], "uncommitted");
    assert_eq!(rows[0]["started_at"], Value::Null);
    assert_eq!(std::fs::read_to_string(b.folder.join("calc.py")).expect("kept"), "not committed\n");
}

#[tokio::test]
async fn test_a_commit_made_while_a_command_runs_is_not_blamed_on_the_command() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let (started, go) = (dir.path().join("started"), dir.path().join("go"));
    let Some(b) = board("checks_new_commit", commands(&waits_for(&started, &go), "true", "")).await else { return };
    b.f.c.post_empty(&url(&b.ticket)).await.assert_status(202);
    until(20, async || started.exists()).await;
    std::fs::write(b.folder.join("calc.py"), "committed by a person\n").expect("edit");
    git(&b.folder, &["commit", "-q", "-am", "by hand"]);
    std::fs::write(&go, "").expect("go");
    let rows = ended(&b.f.c, &b.ticket).await;
    assert_eq!(rows[0]["state"], "cancelled", "{}", rows[0]);
    assert_eq!(rows[0]["reason"]["code"], "new_commit");
    assert_eq!(rows[0]["tail"], "The branch got a new commit while this ran. Nothing was put back.");
    // nor do the other commands run on a commit nobody asked about
    assert_eq!((rows[1]["state"].as_str(), rows[1]["reason"]["code"].as_str()), (Some("cancelled"), Some("moved")));
    assert_eq!(git(&b.folder, &["show", "HEAD:calc.py"]), "committed by a person\n");
}

#[tokio::test]
async fn test_what_a_command_leaves_running_does_not_outlive_it() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let pid_file = dir.path().join("child.pid");
    let command = format!("sleep 600 >/dev/null 2>&1 & echo $! > '{}'", pid_file.display());
    let Some(b) = board("checks_background", commands(&command, "", "")).await else { return };
    assert_eq!(checked(&b).await[0]["state"], "passed");
    let child = noted_pid(&pid_file).await;
    until(10, async || !alive(&child)).await;
}

#[tokio::test]
async fn test_a_ticket_deleted_while_its_check_runs_takes_the_command_with_it() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let pid_file = dir.path().join("child.pid");
    let Some(b) = board("checks_deleted_running", commands(&sleeper(&pid_file), "", "")).await else { return };
    b.f.c.post_empty(&url(&b.ticket)).await.assert_status(202);
    let child = noted_pid(&pid_file).await;
    b.f.c.delete(&format!("/tickets/{}", b.ticket)).await.assert_status(204);
    until(10, async || !alive(&child)).await;
}

#[tokio::test]
async fn test_after_a_killed_board_a_command_is_found_by_its_mark_and_the_files_it_left_are_named() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let pid_file = dir.path().join("child.pid");
    // the child leaves the shell's process group, so only its mark tells whose it is
    let command = format!("echo snap > left.txt; setsid sleep 600 & echo $! > '{}'; wait", pid_file.display());
    let Some(b) = board("checks_killed_marked", commands(&command, "", "")).await else { return };
    b.f.c.post_empty(&url(&b.ticket)).await.assert_status(202);
    let child = noted_pid(&pid_file).await;
    // as when the board is killed after it made the copy of a row's files
    let id = b.f.c.get(&url(&b.ticket)).await.json()[0]["id"].as_str().expect("id").to_string();
    let copy = format!("refs/kanban/checks/{id}");
    git(&b.folder, &["update-ref", &copy, "HEAD"]);
    let next = restarted(&b).await;

    until(10, async || !alive(&child)).await;
    let rows = next.client().get(&url(&b.ticket)).await.json();
    assert_eq!(rows[0]["state"], "cancelled", "{rows}");
    let left = "The stopped command may have left changes in the folder: left.txt";
    let kept = format!("The board kept a copy of the changed files: git show {copy}");
    assert_eq!(rows[0]["tail"], format!("{kept}\n{left}"));
    assert!(b.folder.join("left.txt").exists(), "nothing is removed when nobody can say whose it is");
}

#[tokio::test]
async fn test_a_command_that_switches_branch_is_cancelled_and_nothing_is_put_back() {
    let command = "git checkout -q -b side; echo x >> calc.py";
    let Some(b) = board("checks_switched", commands(command, "true", "")).await else { return };
    let branch = git(&b.folder, &["symbolic-ref", "--short", "HEAD"]).trim().to_string();
    let rows = checked(&b).await;
    assert_eq!(rows[0]["state"], "cancelled", "{}", rows[0]);
    assert_eq!(rows[0]["reason"], json!({"code": "switched_branch", "branch": branch, "now": "side"}));
    assert_eq!(git(&b.folder, &["symbolic-ref", "--short", "HEAD"]).trim(), "side", "the board switches no branch");
    assert_eq!(git(&b.folder, &["status", "--porcelain"]), " M calc.py\n");
    let why = format!("The folder is on side, not on the ticket's branch {branch}. Go back to it first.");
    assert_eq!(rows[1]["reason"], json!({"code": "blocked", "text": why}), "nothing runs off the branch");
    let refused = b.f.c.post_empty(&url(&b.ticket)).await;
    refused.assert_status(409);
    assert_eq!(refused.detail(), why);
}

/// A branch `other` with a file of its own beside the folder's branch, whose last commit is another one.
fn other_branch(folder: &Path) {
    let own = git(folder, &["symbolic-ref", "--short", "HEAD"]);
    git(folder, &["checkout", "-q", "-b", "other"]);
    std::fs::write(folder.join("theirs.txt"), "theirs\n").expect("theirs");
    git(folder, &["add", "."]);
    git(folder, &["commit", "-q", "-m", "theirs"]);
    git(folder, &["checkout", "-q", own.trim()]);
    git(folder, &["commit", "-q", "--allow-empty", "-m", "ours"]);
}

const OPEN_MERGE: &str = "A merge is open in this folder. Finish or abort it first.";

#[tokio::test]
async fn test_with_an_open_merge_no_check_starts() {
    let Some(b) = board("checks_open_merge", commands("true", "", "")).await else { return };
    let info = format!("/tickets/{}/checks/folder", b.ticket);
    assert_eq!(b.f.c.get(&info).await.json()["blocked"], Value::Null);
    other_branch(&b.folder);
    git(&b.folder, &["merge", "-q", "--no-commit", "--no-ff", "other"]);
    let refused = b.f.c.post_empty(&url(&b.ticket)).await;
    refused.assert_status(409);
    assert_eq!(refused.detail(), OPEN_MERGE);
    let seen = b.f.c.get(&info).await.json();
    let head = git(&b.folder, &["rev-parse", "--short=7", "HEAD"]);
    assert_eq!((seen["blocked"].as_str(), seen["head"].as_str()), (Some(OPEN_MERGE), Some(head.trim())), "{seen}");
    assert_eq!(b.f.c.get(&url(&b.ticket)).await.json(), json!([]));
    assert_eq!(git(&b.folder, &["status", "--porcelain"]), "A  theirs.txt\n");
}

#[tokio::test]
async fn test_a_merge_opened_while_a_command_runs_is_not_touched() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let (started, go) = (dir.path().join("started"), dir.path().join("go"));
    let ops = commands(&waits_for(&started, &go), "true", "");
    let Some(b) = board("checks_merge_meanwhile", ops).await else { return };
    other_branch(&b.folder);
    b.f.c.post_empty(&url(&b.ticket)).await.assert_status(202);
    until(20, async || started.exists()).await;
    git(&b.folder, &["merge", "-q", "--no-commit", "--no-ff", "other"]);
    std::fs::write(&go, "").expect("go");

    let rows = ended(&b.f.c, &b.ticket).await;

    assert_eq!(rows[0]["state"], "cancelled", "{}", rows[0]);
    assert_eq!(rows[0]["reason"], json!({"code": "unfinished", "what": "merge"}));
    assert_eq!(rows[0]["tail"], "A merge was opened in this folder while this ran. Nothing was put back.");
    assert_eq!(rows[1]["reason"], json!({"code": "blocked", "text": OPEN_MERGE}), "{}", rows[1]);
    // the merge can be finished, with the work of the other branch
    git(&b.folder, &["commit", "-q", "-m", "joined"]);
    assert_eq!(git(&b.folder, &["show", "HEAD:theirs.txt"]), "theirs\n");
    git(&b.folder, &["merge-base", "--is-ancestor", "other", "HEAD"]);
}

#[tokio::test]
async fn test_a_folder_git_cannot_read_is_not_checked() {
    let Some(b) = board("checks_unreadable", commands("true", "", "")).await else { return };
    let index = git(&b.folder, &["rev-parse", "--absolute-git-dir"]).trim().to_string() + "/index";
    std::fs::write(&index, "broken").expect("break it");
    let refused = b.f.c.post_empty(&url(&b.ticket)).await;
    refused.assert_status(409);
    let detail = refused.detail().as_str().expect("detail").to_string();
    assert!(detail.starts_with("The board cannot read the git state of this folder: "), "{detail}");
}

#[tokio::test]
async fn test_a_folder_a_command_made_unreadable_is_left_as_it_is() {
    let command = "echo n > new.txt; printf broken > \"$(git rev-parse --absolute-git-dir)/index\"";
    let Some(b) = board("checks_made_unreadable", commands(command, "true", "")).await else { return };
    let rows = checked(&b).await;
    assert_eq!((&rows[0]["state"], &rows[0]["reason"]), (&json!("could_not_run"), &json!({"code": "error"})));
    let tail = rows[0]["tail"].as_str().expect("tail");
    assert!(tail.starts_with("The board could not look at the folder afterwards: "), "{tail}");
    assert_eq!((&rows[1]["state"], &rows[1]["reason"]["code"]), (&json!("cancelled"), &json!("blocked")));
    assert!(b.folder.join("new.txt").exists(), "nothing is put back in a folder that cannot be read");
}

#[tokio::test]
async fn test_a_merge_the_team_left_open_is_told_by_the_waiting_rows() {
    let Some(b) = board("checks_run_left_merge", commands("true", "true", "")).await else { return };
    let c = &b.f.c;
    other_branch(&b.folder);
    let team_id = team(&b.f.server, &b.pid, "Claude Code · Backend", json!({})).await;
    let run_id = run(&b.f.server, &b.pid, &team_id, &b.ticket, "running", None).await;
    c.post_empty(&url(&b.ticket)).await.assert_status(202);
    git(&b.folder, &["merge", "-q", "--no-commit", "--no-ff", "other"]);
    exec(&b.f.server, "UPDATE ai_run SET state = 'finished' WHERE id = ?", &[json!(run_id)]).await;
    let rows = ended(c, &b.ticket).await;
    for row in &rows[..2] {
        assert_eq!(row["reason"], json!({"code": "blocked", "text": OPEN_MERGE}), "{row}");
        assert_eq!((row["state"].as_str(), row["started_at"].as_str()), (Some("cancelled"), None));
    }
}

#[tokio::test]
async fn test_a_message_that_would_answer_is_refused_during_a_check_and_not_stored() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let (started, go) = (dir.path().join("started"), dir.path().join("go"));
    let Some(b) = board("checks_message", commands(&waits_for(&started, &go), "", "")).await else { return };
    let c = &b.f.c;
    let team_id = team(&b.f.server, &b.pid, "Claude Code · Backend", json!({})).await;
    let asking = run(&b.f.server, &b.pid, &team_id, &b.ticket, "needs_input", None).await;
    c.post_empty(&url(&b.ticket)).await.assert_status(202);
    until(20, async || started.exists()).await;
    let send = format!("/ai/runs/{asking}/message");
    for _ in 0..2 {
        let refused = c.post(&send, json!({"text": "Use port 8000."})).await;
        refused.assert_status(422);
        assert_eq!(
            refused.detail(),
            "The checks are running in this ticket's folder. Stop them or let them end first."
        );
    }
    let stored = "SELECT COUNT(*) FROM ai_run_message WHERE run_id = ?";
    assert_eq!(scalar(&b.f.server, stored, &[json!(asking)]).await, 0);
    std::fs::write(&go, "").expect("go");
    ended(c, &b.ticket).await;
    let sent = c.post(&send, json!({"text": "Use port 8000."})).await;
    sent.assert_status(200);
    assert_eq!(sent.json()["delivered"], "answer");
    assert_eq!(scalar(&b.f.server, stored, &[json!(asking)]).await, 1);
}

/// A commit in the ticket's folder, a remote for it in `dir` (whose path is returned) and a stand-in `gh` that notes the
/// first three words of each call in `dir/gh.log` once it has done `first`.
fn hands_over_to_github(b: &Board, dir: &Path, first: &str) -> PathBuf {
    use std::os::unix::fs::PermissionsExt;
    let origin = dir.join("origin.git");
    std::fs::create_dir_all(&origin).expect("origin");
    git(&origin, &["init", "-q", "--bare"]);
    git(&b.folder, &["remote", "add", "origin", "https://github.com/o/r.git"]);
    git(&b.folder, &["remote", "set-url", "--push", "origin", &origin.to_string_lossy()]);
    git(&b.folder, &["commit", "-q", "--allow-empty", "-m", "work"]);
    let gh = b.f.bin.join("gh");
    let log = dir.join("gh.log");
    let script =
        format!("#!/bin/sh\n{first}\necho \"$1 $2 $3\" >> '{}'\necho https://github.com/o/r/pull/7\n", log.display());
    std::fs::write(&gh, script).expect("gh");
    std::fs::set_permissions(&gh, std::fs::Permissions::from_mode(0o755)).expect("executable");
    origin
}

#[tokio::test]
async fn test_review_and_then_done_during_a_check_still_opens_the_pull_request() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let (started, go, said) = (dir.path().join("started"), dir.path().join("go"), dir.path().join("gh.log"));
    let mut ops = commands(&waits_for(&started, &go), "", "");
    ops["worktrees"] = json!({"on": true, "handover": "pr"});
    let Some(b) = board("checks_review_then_done", ops).await else { return };
    let origin = hands_over_to_github(&b, dir.path(), ":");

    b.f.c.post_empty(&url(&b.ticket)).await.assert_status(202);
    until(20, async || started.exists()).await;
    for status in ["review", "done"] {
        b.f.c.patch(&format!("/tickets/{}", b.ticket), json!({"status": status})).await.assert_status(200);
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    assert!(!said.exists(), "nothing is handed over while the check runs");
    assert_eq!(folder_of(&b).await["handover_waits"], true, "and the ticket says that it waits");
    std::fs::write(&go, "").expect("go");

    let told = || std::fs::read_to_string(&said).unwrap_or_default();
    until(20, async || told().lines().count() >= 2).await;
    assert_eq!(told(), "pr create --draft\npr ready 7\n");
    assert_eq!(folder_of(&b).await["handover_waits"], false);
    let branch = git(&b.folder, &["symbolic-ref", "--short", "HEAD"]);
    assert_eq!(git(&origin, &["rev-parse", branch.trim()]), git(&b.folder, &["rev-parse", "HEAD"]));
}

#[tokio::test]
async fn test_review_waits_for_nothing_when_the_work_is_merged_on_this_machine() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let (started, go) = (dir.path().join("started"), dir.path().join("go"));
    let mut ops = commands(&waits_for(&started, &go), "", "");
    ops["worktrees"] = json!({"on": true, "handover": "local"});
    let Some(b) = board("checks_review_local", ops).await else { return };
    std::fs::write(b.folder.join("done.txt"), "work\n").expect("work");
    git(&b.folder, &["add", "."]);
    git(&b.folder, &["commit", "-q", "-m", "work"]);
    b.f.c.post_empty(&url(&b.ticket)).await.assert_status(202);
    until(20, async || started.exists()).await;
    b.f.c.patch(&format!("/tickets/{}", b.ticket), json!({"status": "review"})).await.assert_status(200);
    tokio::time::sleep(Duration::from_millis(500)).await;
    assert_eq!(folder_of(&b).await["handover_waits"], false);
    b.f.c.patch(&format!("/tickets/{}", b.ticket), json!({"status": "done"})).await.assert_status(200);
    until(10, async || folder_of(&b).await["handover_waits"] == true).await;
    std::fs::write(&go, "").expect("go");
    until(20, async || !b.folder.exists()).await;
    assert!(git(&tmp(&b.f).join("repo"), &["log", "--oneline", "main"]).contains("work"), "merged");
    assert_eq!(folder_of(&b).await["handover_waits"], false);
}

#[tokio::test]
async fn test_done_soon_after_review_opens_the_pull_request_also_when_gh_is_slow_to_answer() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let (started, go, said) = (dir.path().join("started"), dir.path().join("go"), dir.path().join("gh.log"));
    let mut ops = commands(&waits_for(&started, &go), "", "");
    ops["worktrees"] = json!({"on": true, "handover": "auto"});
    let Some(b) = board("checks_slow_gh", ops).await else { return };
    hands_over_to_github(&b, dir.path(), "[ \"$1\" = auth ] && { sleep 3; exit 0; }");
    b.f.c.post_empty(&url(&b.ticket)).await.assert_status(202);
    until(20, async || started.exists()).await;
    for status in ["review", "done"] {
        b.f.c.patch(&format!("/tickets/{}", b.ticket), json!({"status": status})).await.assert_status(200);
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    tokio::time::sleep(Duration::from_secs(4)).await;
    std::fs::write(&go, "").expect("go");
    let told = || std::fs::read_to_string(&said).unwrap_or_default();
    until(40, async || told().contains("pr ready")).await;
    assert_eq!(told(), "pr create --draft\npr ready 7\n");
}

#[tokio::test]
async fn test_a_hand_over_the_person_took_back_is_not_announced() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let (started, go, said) = (dir.path().join("started"), dir.path().join("go"), dir.path().join("gh.log"));
    let mut ops = commands(&waits_for(&started, &go), "", "");
    ops["worktrees"] = json!({"on": true, "handover": "pr"});
    let Some(b) = board("checks_taken_back", ops).await else { return };
    hands_over_to_github(&b, dir.path(), ":");
    b.f.c.post_empty(&url(&b.ticket)).await.assert_status(202);
    until(20, async || started.exists()).await;
    b.f.c.patch(&format!("/tickets/{}", b.ticket), json!({"status": "review"})).await.assert_status(200);
    until(10, async || folder_of(&b).await["handover_waits"] == true).await;
    b.f.c.patch(&format!("/tickets/{}", b.ticket), json!({"status": "in-progress"})).await.assert_status(200);
    assert_eq!(folder_of(&b).await["handover_waits"], false);
    std::fs::write(&go, "").expect("go");
    ended(&b.f.c, &b.ticket).await;
    tokio::time::sleep(Duration::from_secs(3)).await;
    assert!(!said.exists(), "and it does not happen");
}

#[tokio::test]
async fn test_a_commit_of_the_command_is_named() {
    let command = "echo c >> calc.py; git -c user.email=t@t -c user.name=T commit -qam by-command";
    let Some(b) = board("checks_command_commit", commands(command, "", "")).await else { return };
    let rows = checked(&b).await;
    assert_eq!(rows[0]["reason"]["code"], "new_commit", "{}", rows[0]);
    let head = git(&b.folder, &["rev-parse", "--short=7", "HEAD"]);
    assert_eq!(rows[0]["reason"]["new_head"], format!("{} “by-command”", head.trim()));
}

#[tokio::test]
async fn test_a_child_that_left_the_group_is_stopped_at_the_end_and_by_stop() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let (ended_pid, stopped_pid) = (dir.path().join("ended.pid"), dir.path().join("stopped.pid"));
    let apart = |pid_file: &Path| format!("setsid sleep 600 >/dev/null 2>&1 & echo $! > '{}'", pid_file.display());
    let test = apart(&ended_pid);
    let lint = format!("{}; sleep 600", apart(&stopped_pid));
    let Some(b) = board("checks_apart", commands(&test, &lint, "")).await else { return };
    b.f.c.post_empty(&url(&b.ticket)).await.assert_status(202);
    let first = noted_pid(&ended_pid).await;
    until(10, async || !alive(&first)).await;
    let second = noted_pid(&stopped_pid).await;
    let lint = b.f.c.get(&url(&b.ticket)).await.json()[1]["id"].as_str().expect("id").to_string();
    b.f.c.post_empty(&format!("/checks/{lint}/cancel")).await.assert_status(200);
    until(10, async || !alive(&second)).await;
}

#[tokio::test]
async fn test_a_ticket_taken_out_of_done_during_a_check_is_not_merged() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let (started, go) = (dir.path().join("started"), dir.path().join("go"));
    let Some(b) = board("checks_done_and_back", commands(&waits_for(&started, &go), "", "")).await else { return };
    let c = &b.f.c;
    let repo = tmp(&b.f).join("repo");
    git(&b.folder, &["commit", "-q", "--allow-empty", "-m", "work"]);
    let main = git(&repo, &["rev-parse", "main"]);
    c.post_empty(&url(&b.ticket)).await.assert_status(202);
    until(20, async || started.exists()).await;
    let ticket = format!("/tickets/{}", b.ticket);
    for status in ["done", "in-progress"] {
        c.patch(&ticket, json!({"status": status})).await.assert_status(200);
    }
    std::fs::write(&go, "").expect("go");
    assert_eq!(ended(c, &b.ticket).await[0]["state"], "passed");
    // longer than the second the waiting move looks again in
    tokio::time::sleep(Duration::from_secs(3)).await;
    assert_eq!(git(&repo, &["rev-parse", "main"]), main);
    assert!(b.folder.join(".git").exists());
}

#[tokio::test]
async fn test_stopping_the_board_stops_the_command_while_a_page_still_listens() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let pid_file = dir.path().join("child.pid");
    let Some(b) = board("checks_sigterm", commands(&sleeper(&pid_file), "", "")).await else { return };
    let _page = b.f.server.events().await;
    b.f.c.post_empty(&url(&b.ticket)).await.assert_status(202);
    let child = noted_pid(&pid_file).await;
    signal(&b.f.server, "-TERM").await;
    until(10, async || !alive(&child)).await;
}

#[tokio::test]
async fn test_an_answer_is_refused_during_a_check_also_with_a_separate_runner() {
    let dir = tempfile::tempdir().expect("temporary folder");
    let (started, go) = (dir.path().join("started"), dir.path().join("go"));
    let name = "checks_runner_answer";
    let Some(f) = common::start(name, true, &[("KANBAN_RUNNER", "process")]).await else { return };
    let (pid, _) = project(&f.c).await;
    let repo = tmp(&f).join("repo");
    std::fs::create_dir_all(&repo).expect("repo folder");
    git(&repo, &["init", "-q", "-b", "main"]);
    git(&repo, &["commit", "-q", "--allow-empty", "-m", "first"]);
    let tid = ticket(&f.c, &pid, "Ask", "todo").await;
    add_worktree(&f, &repo, &pid, &tid).await;
    set_ops(&f.c, &pid, commands(&waits_for(&started, &go), "", "")).await;
    let team_id = team(&f.server, &pid, "Claude Code · Backend", json!({})).await;
    let asking = run(&f.server, &pid, &team_id, &tid, "needs_input", None).await;
    f.c.post_empty(&url(&tid)).await.assert_status(202);
    until(20, async || started.exists()).await;
    let answered = f.c.post(&format!("/ai/runs/{asking}/answer"), json!({"text": "Yes"})).await;
    answered.assert_status(409);
    let queued = "SELECT COUNT(*) FROM ai_run_command WHERE run_id = ? AND command = 'answer'";
    assert_eq!(scalar(&f.server, queued, &[json!(asking)]).await, 0);
    std::fs::write(&go, "").expect("go");
}
