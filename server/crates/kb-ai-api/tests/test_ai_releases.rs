//! Releases (issue #494) through the routes of `api/ai_releases.rs`, with runs of the stand-in CLI over a real git
//! repository: what the board does by itself after a run, and what a run, a viewer and the ticket routes may not do.
//! The joins themselves have their tests in `kb-ai-work/tests/test_releases.rs`.

// Unix only: it starts shell commands (Windows CI only compiles the tests).
#![cfg(unix)]

mod common;

use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use common::{Ctl, Fixture, exec, project, repo, run, runner_in, sign_in, start_ctl, ticket, until, wait_run};
use serde_json::{Value, json};
use testkit::Resp;

/// `git` in a folder, which must succeed; its output.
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

/// A project with a repository, a team on the stand-in CLI and a draft of release 5.12 with some tickets.
struct Board {
    f: Fixture,
    ctl: Ctl,
    _runs: tempfile::TempDir,
    pid: String,
    repo: PathBuf,
    team: Value,
    key: String,
    tickets: Vec<String>,
}

async fn draft(name: &str, count: usize, test: &str) -> Option<Board> {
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
    let ops = json!({"worktrees": {"on": true, "handover": "pr"}, "commands": {"test": test, "lint": "", "build": ""}});
    f.c.patch(&format!("/projects/{pid}/ai/settings"), json!({"ops": ops})).await.assert_status(200);
    let team = runner_in(&f, &pid, &repo, "Backend team", json!({})).await;
    let made = f.c.post("/releases", release(&pid, "5.12")).await;
    made.assert_status(201);
    let key = made.json()["key"].as_str().expect("key").to_string();
    let mut tickets = Vec::new();
    for n in 0..count {
        let tid = ticket(&f.c, &pid, &format!("Ticket {n}"), "todo").await;
        f.c.post(&format!("/releases/{key}/tickets"), json!({"key": tid})).await.assert_status(200);
        tickets.push(tid);
    }
    Some(Board { f, ctl, _runs: runs, pid, repo, team, key, tickets })
}

async fn running(name: &str, count: usize, test: &str) -> Option<Board> {
    let b = draft(name, count, test).await?;
    b.act("approve", json!({})).await.assert_status(200);
    Some(b)
}

fn release(pid: &str, version: &str) -> Value {
    json!({"project_id": pid, "title": "Filters that stay", "version": version, "description": "They stay"})
}

/// The sentence of a refusal.
trait Said {
    fn said(&self) -> String;
}

impl Said for Resp {
    fn said(&self) -> String {
        self.detail().as_str().unwrap_or_default().to_string()
    }
}

impl Board {
    async fn act(&self, what: &str, body: Value) -> Resp {
        self.f.c.post(&format!("/releases/{}/{what}", self.key), body).await
    }

    async fn view(&self) -> Value {
        self.f.c.get(&format!("/releases/{}", self.key)).await.json()
    }

    async fn state(&self, n: usize) -> String {
        self.view().await["tickets"][n]["state"].as_str().unwrap_or_default().to_string()
    }

    /// Gives a ticket to the team and waits for the end of its run.
    async fn work(&self, tid: &str, wanted: &str) -> Value {
        let runs = format!("/tickets/{tid}/ai/runs");
        let before = self.f.c.get(&runs).await.json().as_array().map_or(0, Vec::len);
        if before == 0 {
            let to = json!({"assignee": self.team["id"]});
            self.f.c.patch(&format!("/tickets/{tid}"), to).await.assert_status(200);
        } else {
            let started = self.f.c.post(&format!("/tickets/{tid}/ai/run"), json!({})).await;
            assert!(started.status < 300, "{}", started.text());
        }
        until(20, async || self.f.c.get(&runs).await.json().as_array().map_or(0, Vec::len) > before).await;
        wait_run(&self.f.c, tid, &[wanted]).await
    }

    fn tip(&self, name: &str) -> String {
        git(&self.repo, &["rev-parse", name])
    }
}

#[tokio::test]
async fn test_a_release_is_made_with_its_own_route_and_says_what_is_wrong() {
    let Some(b) = draft("release_made", 1, "true").await else { return };
    let c = &b.f.c;
    let view = b.view().await;
    assert_eq!(
        (&view["state"], &view["version"], &view["branch"]),
        (&json!("draft"), &json!("5.12"), &json!("release/5.12"))
    );
    assert_eq!(
        (&view["pause_reason"], &view["blocked"], &view["can_change"]),
        (&Value::Null, &Value::Null, &json!(true))
    );
    assert_eq!(view["tickets"][0]["state"], "waiting");
    assert_eq!(c.get(&format!("/tickets/{}", b.key)).await.json()["type"], "release");

    let again = c.post("/releases", release(&b.pid, "5.12")).await;
    again.assert_status(400);
    let taken = format!("There is an open release 5.12 already: {}. Give this one another version.", b.key);
    assert_eq!(again.said(), taken);
    for wrong in ["5.12 beta?", "a..b", "x.lock", "5."] {
        let r = c.post("/releases", release(&b.pid, wrong)).await;
        r.assert_status(400);
        assert_eq!(r.said(), "A version can have letters, digits, “.”, “-” and “_”, and no spaces.", "{wrong}");
    }
    let r = c.post("/releases", json!({"project_id": b.pid, "version": "6"})).await;
    assert_eq!((r.status, r.said()), (400, "Write a title first".into()));
    let r = c.post("/releases", json!({"project_id": b.pid, "title": "T"})).await;
    assert_eq!((r.status, r.said()), (400, "Write a version first".into()));
    let plain = c.post(&format!("/projects/{}/tickets", b.pid), json!({"title": "T", "type": "release"})).await;
    plain.assert_status(400);
    assert!(plain.said().contains("/api/releases"), "{}", plain.said());
    // nothing was left of the refused ones
    assert_eq!(c.get(&format!("/releases?project_id={}", b.pid)).await.json().as_array().map(Vec::len), Some(1));
    assert_eq!(c.get(&format!("/projects/{}/tickets", b.pid)).await.json().as_array().map(Vec::len), Some(2));

    c.get("/releases/NO-1").await.assert_status(404);
    for (what, body) in [("approve", json!({})), ("pause", json!({})), ("go-on", json!({})), ("close", json!({}))] {
        c.post(&format!("/releases/NO-1/{what}"), body).await.assert_status(404);
    }
}

#[tokio::test]
async fn test_finished_tickets_join_by_themselves_and_nothing_leaves_this_computer() {
    let Some(b) = running("release_joins", 2, "true").await else { return };
    let c = &b.f.c;
    let main = b.tip("main");
    // a stand-in `gh` that notes every call: none may come
    let (log, origin) = (b.repo.with_file_name("gh.log"), b.repo.with_file_name("origin.git"));
    git(&b.repo, &["init", "-q", "--bare", &origin.to_string_lossy()]);
    git(&b.repo, &["remote", "add", "origin", "https://github.com/o/r.git"]);
    git(&b.repo, &["remote", "set-url", "--push", "origin", &origin.to_string_lossy()]);
    let gh = b.f.bin.join("gh");
    std::fs::write(&gh, format!("#!/bin/sh\necho \"$*\" >> '{}'\n", log.display())).expect("gh");
    std::fs::set_permissions(&gh, std::os::unix::fs::PermissionsExt::from_mode(0o755)).expect("executable");

    let mut events = b.f.server.events().await;
    b.ctl.set(&[("FAKE_CLAUDE_COMMIT", "def add(a, b):\n    return a + b\n")]);
    b.work(&b.tickets[0], "finished").await;
    until(30, async || b.state(0).await == "in").await;
    let view = b.view().await;
    let joined = view["tickets"][0]["joined_commit"].as_str().expect("commit").to_string();
    assert_eq!(joined, b.tip("release/5.12"));
    assert_eq!(c.get(&format!("/tickets/{}", b.tickets[0])).await.json()["status"], "done");
    loop {
        let data = events.next(Duration::from_secs(20)).await.expect("an event of the release");
        let event: Value = serde_json::from_str(&data).unwrap_or_default();
        if event["type"] == "release" {
            assert_eq!(event["key"], b.key);
            break;
        }
    }

    // the next one starts from the release
    b.ctl.set(&[("FAKE_CLAUDE_COMMIT", ""), ("FAKE_CLAUDE_LEAVE", "[\"left.txt\"]")]);
    let second = &b.tickets[1];
    b.work(second, "finished").await;
    until(30, async || b.state(1).await == "in").await;
    let folder = c.get(&format!("/tickets/{second}/ai/worktree")).await.json();
    git(Path::new(folder["path"].as_str().expect("path")), &["merge-base", "--is-ancestor", &joined, "HEAD"]);
    assert!(git(&b.repo, &["ls-tree", "--name-only", "release/5.12"]).contains("left.txt"), "what the run left is in");
    assert_eq!(b.view().await["state"], "ready");
    assert_eq!(c.get(&format!("/tickets/{}", b.key)).await.json()["status"], "review");

    // neither the ticket nor the release is merged or handed over by itself, whatever its status becomes
    for (key, words) in [(second, "This ticket joins release 5.12"), (&b.key, "Use Go")] {
        let r = c.post_empty(&format!("/tickets/{key}/ai/merge")).await;
        assert_eq!((r.status, r.said()), (409, words.to_string()));
    }
    for status in ["review", "done"] {
        c.patch(&format!("/tickets/{second}"), json!({"status": status})).await.assert_status(200);
    }
    let r = c.patch(&format!("/tickets/{}", b.key), json!({"status": "done"})).await;
    assert_eq!((r.status, r.said()), (409, "Use Go".into()));
    let r = c.patch(&format!("/tickets/{}", b.key), json!({"status": "todo"})).await;
    assert_eq!((r.status, r.said()), (409, "The status of a release follows the release.".into()));
    tokio::time::sleep(Duration::from_millis(500)).await;
    assert!(!log.exists(), "gh was called: {}", std::fs::read_to_string(&log).unwrap_or_default());
    assert_eq!(git(&origin, &["branch", "--list"]), "", "something was pushed");
    assert_eq!(b.tip("main"), main);
    let of = c.get(&format!("/tickets/{second}/release")).await.json();
    assert_eq!(of, json!({"key": b.key, "version": "5.12", "state": "ready", "ticket_state": "in"}));
    // work on a ticket whose code is in is a new ticket
    let r = c.post(&format!("/tickets/{second}/ai/run"), json!({})).await;
    assert!(r.status >= 400 && r.said().contains("make a new ticket"), "{}", r.text());
}

#[tokio::test]
async fn test_a_run_on_a_draft_only_reads_and_one_on_a_running_release_works_in_its_folder() {
    let Some(b) = draft("release_plans", 1, "true").await else { return };
    let (args, cwd) = (b.repo.with_file_name("args.log"), b.repo.with_file_name("cwd.log"));
    b.ctl.set(&[("FAKE_CLAUDE_RECORD", &args.to_string_lossy()), ("FAKE_CLAUDE_CWD_RECORD", &cwd.to_string_lossy())]);
    std::fs::write(b.repo.join("mine.txt"), "mine").expect("write");
    let before = git(&b.repo, &["status", "--porcelain", "--branch"]);
    let last = |path: &Path| -> Value {
        let text = std::fs::read_to_string(path).expect("the record");
        serde_json::from_str(text.lines().last().expect("a line")).expect("JSON")
    };
    let disallowed = |args: &Value| -> String {
        let args: Vec<&str> = args.as_array().expect("arguments").iter().filter_map(Value::as_str).collect();
        let at = args.iter().position(|arg| *arg == "--disallowedTools" || *arg == "--disallowed-tools");
        at.map(|at| args[at + 1..].iter().take_while(|a| !a.starts_with("--")).copied().collect::<Vec<_>>().join(","))
            .unwrap_or_default()
    };

    b.work(&b.key, "finished").await;
    let tools = disallowed(&last(&args));
    for tool in ["Edit", "Write", "NotebookEdit"] {
        assert!(tools.split([',', ' ']).any(|t| t == tool), "{tool} is allowed: {tools}");
    }
    assert_eq!(Path::new(last(&cwd)["cwd"].as_str().expect("cwd")), b.repo.canonicalize().expect("repo"));
    assert_eq!(git(&b.repo, &["status", "--porcelain", "--branch"]), before);
    assert_eq!(git(&b.repo, &["worktree", "list"]).lines().count(), 1);

    b.act("approve", json!({})).await.assert_status(200);
    b.work(&b.key, "finished").await;
    assert!(!disallowed(&last(&args)).contains("NotebookEdit"));
    let folder = PathBuf::from(last(&cwd)["cwd"].as_str().expect("cwd"));
    assert_eq!(folder.file_name().and_then(|n| n.to_str()), Some("release-5.12"));
    assert_eq!(git(&folder, &["branch", "--show-current"]), "release/5.12");
}

#[tokio::test]
async fn test_a_failed_run_starts_no_other_and_the_third_sets_the_ticket_aside() {
    let Some(b) = running("release_fails", 1, "true").await else { return };
    b.ctl.set(&[("FAKE_CLAUDE_V2_FAIL", "boom")]);
    let tid = &b.tickets[0];
    for (nth, state) in [(1, "at_work"), (2, "at_work"), (3, "set_aside")] {
        b.work(tid, "failed").await;
        until(20, async || {
            let row = b.view().await["tickets"][0].clone();
            row["state"] == state && row["attempts"] == json!(if nth < 3 { nth + 1 } else { 3 })
        })
        .await;
        let row = b.view().await["tickets"][0].clone();
        assert_eq!((&row["working"], &row["reason"]["code"]), (&json!(false), &json!("run_failed")));
        assert_eq!(b.f.c.get(&format!("/tickets/{tid}/ai/runs")).await.json().as_array().map(Vec::len), Some(nth));
    }
    // once more, and it works
    b.ctl.set(&[("FAKE_CLAUDE_V2_FAIL", "")]);
    b.act("tickets", json!({"key": tid})).await.assert_status(200);
    assert_eq!(b.view().await["tickets"][0]["attempts"], 4);
    b.work(tid, "finished").await;
    until(30, async || b.state(0).await == "in").await;
}

#[tokio::test]
async fn test_a_stop_ends_the_runs_and_a_pause_keeps_new_ones_waiting() {
    let Some(b) = running("release_stops", 1, "true").await else { return };
    let c = &b.f.c;
    let tid = &b.tickets[0];
    b.ctl.set(&[("FAKE_CLAUDE_V2_HANG", "1")]);
    c.patch(&format!("/tickets/{tid}"), json!({"assignee": b.team["id"]})).await.assert_status(200);
    until(20, async || b.state(0).await == "at_work").await;
    let row = b.view().await["tickets"][0].clone();
    assert_eq!(
        (&row["working"], &row["run_id"]),
        (&json!(true), &c.get(&format!("/tickets/{tid}/ai/runs")).await.json()[0]["id"])
    );
    let out = b.act(&format!("tickets/{tid}/move-out"), json!({})).await;
    assert_eq!((out.status, out.said()), (409, "Stop the run first".into()));

    b.act("pause", json!({"stop": true})).await.assert_status(200);
    wait_run(c, tid, &["cancelled"]).await;
    let view = b.view().await;
    assert_eq!((&view["state"], &view["pause_reason"]["code"]), (&json!("paused"), &json!("stopped")));
    assert_eq!((&view["tickets"][0]["state"], &view["tickets"][0]["attempts"]), (&json!("waiting"), &json!(1)));

    b.ctl.set(&[("FAKE_CLAUDE_V2_HANG", "")]);
    c.post(&format!("/tickets/{tid}/ai/run"), json!({})).await;
    until(20, async || {
        let runs = c.get(&format!("/tickets/{tid}/ai/runs")).await.json();
        runs[0]["state"] == "queued" && runs[0]["waiting_reason"] == "Waiting until release 5.12 goes on"
    })
    .await;
    b.act("go-on", json!({})).await.assert_status(200);
    until(40, async || b.state(0).await == "in").await;
}

#[tokio::test]
async fn test_what_only_a_person_may_do_is_not_done_by_a_run_or_a_viewer() {
    let Some(b) = running("release_rights", 2, "true").await else { return };
    let server = &b.f.server;
    let team = b.team["id"].as_str().expect("team");
    let run_id = run(server, &b.pid, team, &b.tickets[0], "running", None).await;
    // the SHA-256 of `kbr_test`
    let hash = "2f0c3c3e342050e9f0fc789b3d6b3516240304661a2e8c2dcc9e6dc8171818cd";
    exec(server, "UPDATE ai_run SET token_hash = ? WHERE id = ?", &[json!(hash), json!(run_id)]).await;
    let as_run = server.client().header("authorization", "Bearer kbr_test");
    let url = |what: &str| format!("/releases/{}/{what}", b.key);
    let join = format!("tickets/{}/join", b.tickets[1]);
    as_run.get(&format!("/releases/{}", b.key)).await.assert_status(200);
    for (what, body) in [
        (join.as_str(), json!({"accept": true, "reason": "x"})),
        ("approve", json!({})),
        ("pause", json!({})),
        ("go-on", json!({})),
        ("close", json!({})),
        (&format!("tickets/{}/move-out", b.tickets[1]), json!({})),
        ("tickets", json!({"key": b.tickets[1]})),
    ] {
        let r = as_run.post(&url(what), body).await;
        assert_eq!((r.status, r.said()), (403, "Only a person can do this with a release.".into()), "{what}");
    }
    as_run.post("/releases", release(&b.pid, "6")).await.assert_status(403);
    let plain = as_run.post(&url(&join), json!({})).await;
    assert_eq!((plain.status, plain.said()), (409, "Its team has not worked on it yet.".into()));
    let more = ticket(&b.f.c, &b.pid, "One more", "todo").await;
    as_run.post(&url("tickets"), json!({"key": more})).await.assert_status(200);

    let made = b.f.c.post(&format!("/projects/{}/members", b.pid), json!({"name": "Vi Le", "role": "viewer"})).await;
    made.assert_status(201);
    let viewer = server.client().header("x-actor", "Vi Le");
    for (what, body) in
        [("pause", json!({})), ("close", json!({})), (join.as_str(), json!({"accept": true, "reason": "x"}))]
    {
        let r = viewer.post(&url(what), body).await;
        assert_eq!((r.status, r.said()), (403, "You can read this project, not change it.".into()), "{what}");
    }
    viewer.post("/releases", release(&b.pid, "6")).await.assert_status(403);
    assert_eq!(viewer.get(&format!("/releases/{}", b.key)).await.json()["can_change"], false);
    assert_eq!(b.view().await["state"], "running");
}

#[tokio::test]
async fn test_a_ticket_that_cannot_join_yet_is_answered_with_everything_that_is_missing() {
    let Some(b) = running("release_missing", 1, "false").await else { return };
    let tid = &b.tickets[0];
    let join = format!("tickets/{tid}/join");
    let r = b.act(&join, json!({"accept": true})).await;
    assert_eq!((r.status, r.said()), (409, "Write a reason first".into()));
    for what in ["join", "move-out"] {
        let r = b.act(&format!("tickets/NO-1/{what}"), json!({})).await;
        assert_eq!((r.status, r.said()), (404, "Ticket NO-1 not found".into()));
    }
    b.act("pause", json!({})).await.assert_status(200);
    b.ctl.set(&[("FAKE_CLAUDE_LEAVE", "[\"a.txt\"]")]);
    let queued = b.f.c.patch(&format!("/tickets/{tid}"), json!({"assignee": b.team["id"]})).await;
    queued.assert_status(200);
    b.act("go-on", json!({})).await.assert_status(200);
    until(40, async || b.view().await["tickets"][0]["attempts"] == 2).await;
    let row = b.view().await["tickets"][0].clone();
    assert_eq!((&row["state"], &row["reason"]["code"]), (&json!("at_work"), &json!("missing")));
    let missing = row["missing"][0].as_str().expect("a line");
    assert!(missing.starts_with("Tests failed on "), "{missing}");
    let main = b.tip("main");
    assert_eq!(b.tip("release/5.12"), main);
}
