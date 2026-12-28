//! The goal page of a release (issue #495) through the routes of `api/ai_goal.rs`, with the stand-in CLI as the PM of
//! a team: what a person writes and answers, what the run writes through the board's MCP tool, and what is refused.

// Unix only: it starts shell commands (Windows CI only compiles the tests).
#![cfg(unix)]

mod common;

use common::{Ctl, Fixture, exec, project, repo, run, runner_in, sign_in, start_ctl, ticket, until};
use serde_json::{Value, json};
use testkit::Resp;

/// What the PM writes: a goal that may not replace the owner's, two lines and two points with a suggestion each.
const PAGE: &str = r#"{"goal":{"goal":"The PM's own words","for_whom":"People who filter every day",
"done_when":["A filter is still there after a reload"],"not_this_time":["Shared filters"]},
"said":"Filters you set stay. That is all of it.",
"points":[
{"text":"Do filters stay per person?","options":[
{"label":"Per person","cost":"one column","suggested":true,"line":"Each person has their own filters"},
{"label":"For everybody","cost":"nothing","line":"Filters are the same for everybody"}]},
{"text":"Do they stay after sign-out?","options":[
{"label":"Yes","suggested":true,"line":"They stay after sign-out"},
{"label":"No","line":"Sign-out clears them"}]}]}"#;

/// A project with a team on the stand-in CLI and the draft of release 5.12.
struct Draft {
    f: Fixture,
    ctl: Ctl,
    _runs: tempfile::TempDir,
    pid: String,
    team: String,
    key: String,
}

async fn draft(name: &str) -> Option<Draft> {
    let runs = tempfile::tempdir().expect("temporary folder");
    let runs_dir = runs.path().join("ai-runs").to_string_lossy().into_owned();
    let env = [("FAKE_CLAUDE_MODE", "v2"), ("KANBAN_AI_RUNS_DIR", runs_dir.as_str())];
    let (f, ctl) = start_ctl(name, &env).await?;
    sign_in(&f);
    let repo = repo(&f);
    for args in [&["init", "-q", "-b", "main"][..], &["add", "-A"], &["commit", "-q", "-m", "first"]] {
        let git = std::process::Command::new("git")
            .args(["-c", "user.email=t@t", "-c", "user.name=T"])
            .args(args)
            .current_dir(&repo)
            .status();
        assert!(git.expect("git runs").success(), "git {args:?}");
    }
    let (pid, _) = project(&f.c).await;
    let team = runner_in(&f, &pid, &repo, "Backend team", json!({"pack_key": "feature_ui"})).await;
    // a team without a PM cannot be asked about a goal
    runner_in(&f, &pid, &repo, "Quick fixes", json!({"pack_key": "bugfix"})).await;
    let team = team["id"].as_str().expect("team").to_string();
    let release = json!({"project_id": pid, "title": "Filters that stay", "version": "5.12"});
    let made = f.c.post("/releases", release).await;
    made.assert_status(201);
    let key = made.json()["key"].as_str().expect("key").to_string();
    Some(Draft { f, ctl, _runs: runs, pid, team, key })
}

fn said(r: &Resp) -> (u16, String) {
    (r.status, r.detail().as_str().unwrap_or_default().to_string())
}

impl Draft {
    fn url(&self, what: &str) -> String {
        format!("/releases/{}/{what}", self.key)
    }

    async fn view(&self) -> Value {
        self.f.c.get(&format!("/releases/{}", self.key)).await.json()
    }

    async fn write(&self, field: &str, value: Value, was: Value) -> Resp {
        self.f.c.put(&self.url("goal"), json!({"field": field, "value": value, "was": was})).await
    }

    async fn post(&self, what: &str, body: Value) -> Resp {
        self.f.c.post(&self.url(what), body).await
    }

    /// Asks the PM and waits until the question is over.
    async fn ask(&self) -> Value {
        let asked = self.post("ask", json!({"team_id": self.team})).await;
        asked.assert_status(200);
        until(30, async || self.view().await["asking"] != "asking").await;
        self.view().await
    }
}

#[tokio::test]
async fn test_a_person_writes_one_field_and_nobody_overwrites_unseen() {
    let Some(d) = draft("goal_field").await else { return };
    let view = d.view().await;
    assert_eq!(view["goal"]["goal"], "");
    assert_eq!(view["goal"]["done_when"], json!([]));
    assert_eq!((&view["points"], &view["asking"]), (&json!([]), &json!("idle")));
    assert_eq!(view["pm_teams"], json!([{"id": d.team, "name": "Backend team"}]));

    d.write("goal", json!("  Bộ lọc được giữ lại  "), json!("")).await.assert_status(200);
    assert_eq!(d.view().await["goal"]["goal"], "Bộ lọc được giữ lại");
    let stale = d.write("goal", json!("Something else"), json!("")).await;
    assert_eq!(said(&stale), (409, "Changed by user".into()));
    // the same value again is no change, whatever was seen before
    d.write("goal", json!("Bộ lọc được giữ lại"), json!("")).await.assert_status(200);
    d.write("done_when", json!(["One", "  ", "Two"]), json!([])).await.assert_status(200);
    assert_eq!(d.view().await["goal"]["done_when"], json!(["One", "Two"]));

    assert_eq!(said(&d.write("colour", json!("red"), json!("")).await).0, 400);
    assert_eq!(said(&d.write("goal", json!(["a list"]), json!("")).await).0, 400);
    assert_eq!(said(&d.write("goal", json!("x".repeat(4001)), json!("")).await).0, 400);
    let unknown = d.f.c.put("/releases/NO-1/goal", json!({"field": "goal", "value": "x", "was": ""})).await;
    unknown.assert_status(404);
    let person = json!({"name": "Vi Le", "role": "viewer"});
    d.f.c.post(&format!("/projects/{}/members", d.pid), person).await.assert_status(201);
    let viewer = d.f.server.client().header("x-actor", "Vi Le");
    for (what, body) in [("ask", json!({"team_id": d.team})), ("ask/stop", json!({}))] {
        let r = viewer.post(&d.url(what), body).await;
        assert_eq!(said(&r), (403, "You can read this project, not change it.".into()), "{what}");
    }
    let r = viewer.put(&d.url("goal"), json!({"field": "goal", "value": "x", "was": ""})).await;
    r.assert_status(403);
}

#[tokio::test]
async fn test_the_pm_writes_the_page_and_keeps_what_the_owner_wrote() {
    let Some(d) = draft("goal_asked").await else { return };
    let empty = d.post("ask", json!({"team_id": d.team})).await;
    assert_eq!(said(&empty), (400, "Write the goal first".into()));
    d.write("goal", json!("Filters stay"), json!("")).await.assert_status(200);
    let nobody = d.post("ask", json!({"team_id": "mem_none"})).await;
    assert_eq!(said(&nobody), (400, "That is no team of this project with a PM.".into()));
    let status = d.f.c.get(&format!("/tickets/{}", d.key)).await.json()["status"].clone();

    let page = PAGE.replace('\n', " ");
    d.ctl.set(&[("FAKE_CLAUDE_GOAL", page.as_str())]);
    let view = d.ask().await;
    assert_eq!(view["asking"], "idle");
    assert_eq!(view["goal"]["goal"], "Filters stay", "the owner's words are kept");
    assert_eq!(view["goal"]["for_whom"], "People who filter every day");
    assert_eq!(view["said"], "Filters you set stay. That is all of it.");
    assert_eq!(view["points"].as_array().map(Vec::len), Some(2));
    assert_eq!(view["points"][0]["answer"], Value::Null);
    // the answer stands on the goal page: no closing comment repeats it on the ticket
    let ticket_now = d.f.c.get(&format!("/tickets/{}", d.key)).await.json();
    let comments = ticket_now["comments"].as_array().cloned().unwrap_or_default();
    assert!(comments.iter().all(|c| c["meta"]["kind"] != "summary"), "{comments:?}");
    // asking changes nothing on the ticket itself
    assert_eq!(d.f.c.get(&format!("/tickets/{}", d.key)).await.json()["status"], status);

    let first = view["points"][0]["id"].as_str().expect("point").to_string();
    let second = view["points"][1]["id"].as_str().expect("point").to_string();
    let keys: Vec<&str> =
        view["points"][0]["options"].as_array().expect("options").iter().filter_map(|o| o["key"].as_str()).collect();
    let answer = d.url(&format!("points/{first}/answer"));
    d.f.c.post(&answer, json!({"option": keys[1]})).await.assert_status(200);
    let view = d.view().await;
    assert_eq!(view["points"][0]["answer"]["text"], "For everybody");
    assert_eq!(
        view["goal"]["done_when"],
        json!(["A filter is still there after a reload", "Filters are the same for everybody"])
    );
    let other = d.f.c.post(&answer, json!({"option": keys[0]})).await;
    assert_eq!(said(&other), (409, "Changed by user".into()));
    d.f.c.post(&answer, json!({})).await.assert_status(400);

    d.post(&format!("points/{first}/reopen"), json!({})).await.assert_status(200);
    assert_eq!(d.view().await["goal"]["done_when"], json!(["A filter is still there after a reload"]));
    d.f.c.post(&answer, json!({"text": "Only on this computer"})).await.assert_status(200);
    d.post("points/take-suggestions", json!({})).await.assert_status(200);
    let view = d.view().await;
    assert_eq!(view["points"][0]["answer"]["text"], "Only on this computer");
    assert_eq!(view["points"][1]["answer"]["text"], "Yes");
    d.post("points/nope/answer", json!({"text": "x"})).await.assert_status(404);

    // asked again, the answered points stay answered and their lines stay in the list
    let view = d.ask().await;
    assert_eq!(view["points"].as_array().map(Vec::len), Some(2));
    assert_eq!(view["points"][1]["id"].as_str(), Some(second.as_str()));
    assert_eq!(view["points"][1]["answer"]["text"], "Yes");
    let lines = view["goal"]["done_when"].as_array().expect("lines");
    assert!(lines.contains(&json!("Only on this computer")), "{lines:?}");
}

#[tokio::test]
async fn test_a_question_is_stopped_or_fails_and_one_is_asked_at_a_time() {
    let Some(d) = draft("goal_stopped").await else { return };
    d.write("goal", json!("Filters stay"), json!("")).await.assert_status(200);
    // a run that ends without writing the goal
    assert_eq!(d.ask().await["asking"], "failed");

    d.ctl.set(&[("FAKE_CLAUDE_V2_HANG", "1")]);
    let body = || json!({"team_id": d.team});
    let (one, other) = tokio::join!(d.post("ask", body()), d.post("ask", body()));
    let mut both = [one.status, other.status];
    both.sort_unstable();
    assert_eq!(both, [200, 409], "two clients at once start one run");
    assert_eq!(d.view().await["asking"], "asking");
    let twice = d.post("ask", json!({"team_id": d.team})).await;
    assert_eq!(said(&twice), (409, "The PM is reading your goal already.".into()));
    d.post("ask/stop", json!({})).await.assert_status(200);
    until(30, async || d.view().await["asking"] == "idle").await;
    assert_eq!(d.view().await["goal"]["goal"], "Filters stay");
    d.post("ask/stop", json!({})).await.assert_status(200);
}

#[tokio::test]
async fn test_a_run_writes_only_the_goal_of_a_release_that_is_not_approved_and_answers_nothing() {
    let Some(d) = draft("goal_run").await else { return };
    let server = &d.f.server;
    let tid = ticket(&d.f.c, &d.pid, "A ticket", "todo").await;
    d.post("tickets", json!({"key": tid})).await.assert_status(200);
    let run_id = run(server, &d.pid, &d.team, &tid, "running", None).await;
    // the SHA-256 of `kbr_test`
    let hash = "2f0c3c3e342050e9f0fc789b3d6b3516240304661a2e8c2dcc9e6dc8171818cd";
    exec(server, "UPDATE ai_run SET token_hash = ? WHERE id = ?", &[json!(hash), json!(run_id)]).await;
    let as_run = server.client().header("authorization", "Bearer kbr_test");
    let body = json!({"field": "goal", "value": "From a run", "was": ""});
    let refused = as_run.put(&d.url("goal"), body).await;
    assert_eq!(said(&refused), (403, "Only a person can do this with a release.".into()));
    assert_eq!(d.view().await["goal"]["goal"], "");
    for (what, sent) in [
        ("ask", json!({"team_id": d.team})),
        ("ask/stop", json!({})),
        ("points/take-suggestions", json!({})),
        ("points/x/answer", json!({"text": "x"})),
        ("points/x/reopen", json!({})),
    ] {
        let r = as_run.post(&d.url(what), sent).await;
        assert_eq!(said(&r), (403, "Only a person can do this with a release.".into()), "{what}");
    }

    let ops =
        json!({"worktrees": {"on": true, "handover": "pr"}, "commands": {"test": "true", "lint": "", "build": ""}});
    d.f.c.patch(&format!("/projects/{}/ai/settings", d.pid), json!({"ops": ops})).await.assert_status(200);
    d.post("approve", json!({})).await.assert_status(200);
    let asked = d.post("ask", json!({"team_id": d.team})).await;
    assert_eq!(said(&asked), (409, "The PM is asked before the release is approved.".into()));
    // a person changes the goal of a running release: it is written, and the release waits for them
    d.write("goal", json!("Changed after approval"), json!("")).await.assert_status(200);
    let view = d.view().await;
    assert_eq!((&view["state"], &view["pause_reason"]["code"]), (&json!("paused"), &json!("goal")));
}

#[tokio::test]
async fn test_a_retry_of_the_question_answers_it_and_leaving_the_draft_stops_it() {
    let Some(d) = draft("goal_retry").await else { return };
    d.write("goal", json!("Filters stay"), json!("")).await.assert_status(200);
    assert_eq!(d.ask().await["asking"], "failed");

    let runs = d.f.c.get(&format!("/tickets/{}/ai/runs", d.key)).await.json();
    let failed = runs[0]["id"].as_str().expect("run").to_string();
    let page = PAGE.replace('\n', " ");
    d.ctl.set(&[("FAKE_CLAUDE_GOAL", page.as_str())]);
    d.f.c.post(&format!("/ai/runs/{failed}/retry"), json!({})).await.assert_status(200);
    until(10, async || d.view().await["asking"] != "asking").await;
    assert_eq!(d.view().await["asking"], "idle");

    // the PM has nothing to say about a release that is approved: its question is stopped
    d.ctl.set(&[("FAKE_CLAUDE_V2_HANG", "1")]);
    d.post("ask", json!({"team_id": d.team})).await.assert_status(200);
    let tid = ticket(&d.f.c, &d.pid, "A ticket", "todo").await;
    d.post("tickets", json!({"key": tid})).await.assert_status(200);
    let ops =
        json!({"worktrees": {"on": true, "handover": "pr"}, "commands": {"test": "true", "lint": "", "build": ""}});
    d.f.c.patch(&format!("/projects/{}/ai/settings", d.pid), json!({"ops": ops})).await.assert_status(200);
    d.post("approve", json!({})).await.assert_status(200);
    until(30, async || d.view().await["asking"] == "idle").await;
    let runs = d.f.c.get(&format!("/tickets/{}/ai/runs", d.key)).await.json();
    assert_eq!(runs[0]["state"], "cancelled", "{}", runs[0]["ended_reason"]);
}

#[tokio::test]
async fn test_answers_that_share_a_line_keep_it_until_the_last_is_withdrawn() {
    let Some(d) = draft("goal_lines").await else { return };
    d.write("goal", json!("Filters stay"), json!("")).await.assert_status(200);
    let shared = r#"{"points":[
{"text":"One?","options":[{"label":"Yes","suggested":true,"line":"Shared line"},{"label":"No"}]},
{"text":"Two?","options":[{"label":"Yes","suggested":true,"line":"Shared line"},{"label":"No"}]}]}"#;
    let shared = shared.replace('\n', " ");
    d.ctl.set(&[("FAKE_CLAUDE_GOAL", shared.as_str())]);
    let view = d.ask().await;
    d.post("points/take-suggestions", json!({})).await.assert_status(200);
    assert_eq!(d.view().await["goal"]["done_when"], json!(["Shared line"]));
    let ids: Vec<&str> = view["points"].as_array().expect("points").iter().filter_map(|p| p["id"].as_str()).collect();
    d.post(&format!("points/{}/reopen", ids[0]), json!({})).await.assert_status(200);
    assert_eq!(d.view().await["goal"]["done_when"], json!(["Shared line"]), "the second answer still needs it");
    d.post(&format!("points/{}/reopen", ids[1]), json!({})).await.assert_status(200);
    assert_eq!(d.view().await["goal"]["done_when"], json!([]));

    let full: Vec<String> = (1..=50).map(|n| format!("Line {n}")).collect();
    d.write("done_when", json!(full), json!([])).await.assert_status(200);
    let refused = d.post(&format!("points/{}/answer", ids[0]), json!({"option": "1"})).await;
    assert_eq!(said(&refused), (409, "\"Done when\" has 50 lines already. Delete one first.".into()));
}
