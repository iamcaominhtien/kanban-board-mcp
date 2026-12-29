//! A board with a repository, a team on the stand-in CLI and a release with some tickets.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde_json::{Value, json};
use testkit::{Resp, Server};

use super::{Ctl, Fixture, exec, insert, project, repo, runner_in, sign_in, start_ctl_on, ticket, until, wait_run};

/// `git` in a folder, which must succeed; its output.
pub fn git(folder: &Path, args: &[&str]) -> String {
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
pub struct Board {
    pub f: Fixture,
    pub ctl: Ctl,
    _runs: tempfile::TempDir,
    pub pid: String,
    pub repo: PathBuf,
    pub team: Value,
    pub key: String,
    pub tickets: Vec<String>,
}

pub async fn draft(name: &str, count: usize, test: &str) -> Option<Board> {
    draft_on(name, count, test, &[], false).await
}

/// [`draft`] on a server with more variables, and with a clock the test moves.
pub async fn draft_on(name: &str, count: usize, test: &str, extra: &[(&str, &str)], clock: bool) -> Option<Board> {
    let runs = tempfile::tempdir().expect("temporary folder");
    let runs_dir = runs.path().join("ai-runs").to_string_lossy().into_owned();
    let mut env = vec![("FAKE_CLAUDE_MODE", "v2"), ("KANBAN_AI_RUNS_DIR", runs_dir.as_str())];
    env.extend(extra);
    let (f, ctl) = start_ctl_on(name, &env, clock).await?;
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

/// An approved release in which the board starts nothing by itself: its owner keeps the rest of the usage window, and
/// the test starts each run as a person does.
pub async fn running_by_hand(name: &str, count: usize, test: &str) -> Option<Board> {
    let b = draft(name, count, test).await?;
    b.keep_for_me().await;
    b.act("approve", json!({})).await.assert_status(200);
    Some(b)
}

pub fn release(pid: &str, version: &str) -> Value {
    json!({"project_id": pid, "title": "Filters that stay", "version": version, "description": "They stay"})
}

/// The sentence of a refusal.
pub trait Said {
    fn said(&self) -> String;
}

impl Said for Resp {
    fn said(&self) -> String {
        self.detail().as_str().unwrap_or_default().to_string()
    }
}

/// The state of the board's account in which `five_hour` and `seven_day` (parts of 1) are used, read just now.
pub async fn reading(server: &Server, five_hour: f64, seven_day: f64) {
    let now = chrono::Utc::now();
    let at = |hours: i64| (now + chrono::Duration::hours(hours)).to_rfc3339();
    exec(server, "DELETE FROM ai_account_state WHERE key = 'local'", &[]).await;
    let row = json!({
        "key": "local", "max_parallel": 2, "move_urgent": false, "five_hour_used": five_hour,
        "five_hour_resets_at": at(2), "seven_day_used": seven_day, "seven_day_resets_at": at(48),
        "updated_at": at(0), "keep_five_hour": 25, "keep_week": 10,
    });
    insert(server, "ai_account_state", &row).await;
}

impl Board {
    /// So much of the usage window is used that the board starts nothing by itself; a person still can.
    pub async fn keep_for_me(&self) {
        reading(&self.f.server, 0.99, 0.1).await;
    }

    pub async fn act(&self, what: &str, body: Value) -> Resp {
        self.f.c.post(&format!("/releases/{}/{what}", self.key), body).await
    }

    pub async fn view(&self) -> Value {
        self.f.c.get(&format!("/releases/{}", self.key)).await.json()
    }

    pub async fn state(&self, n: usize) -> String {
        self.view().await["tickets"][n]["state"].as_str().unwrap_or_default().to_string()
    }

    /// Gives a ticket to the team and waits for the end of its run.
    pub async fn work(&self, tid: &str, wanted: &str) -> Value {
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

    pub fn tip(&self, name: &str) -> String {
        git(&self.repo, &["rev-parse", name])
    }
}
