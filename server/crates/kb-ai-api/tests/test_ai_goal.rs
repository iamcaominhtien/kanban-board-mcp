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
        let git = tokio::process::Command::new("git")
            .args(["-c", "user.email=t@t", "-c", "user.name=T"])
            .args(args)
            .current_dir(&repo)
            .status()
            .await;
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

    /// One line of "Done when"; `was` null adds it.
    async fn line(&self, id: &str, text: &str, was: Value) -> Resp {
        self.f.c.put(&self.url(&format!("goal/lines/{id}")), json!({"text": text, "was": was})).await
    }

    /// Puts a removed line back, on purpose.
    async fn put_back(&self, id: &str, text: &str, at: usize) -> Resp {
        let back = json!({"text": text, "was": null, "at": at, "back": true});
        self.f.c.put(&self.url(&format!("goal/lines/{id}")), back).await
    }

    /// How many notices say that an AI has finished work.
    async fn finished_notices(&self) -> usize {
        let panel = self.f.c.get("/notifications?view=panel&tab=all").await.json();
        panel["items"].as_array().expect("items").iter().filter(|item| item["kind"] == "ai_finished").count()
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
    assert!(comments.iter().all(|c| c["kind"] != "summary"), "{comments:?}");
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
    // what the PM asked and a person answered counts as asked
    let asked: Vec<&str> =
        view["asked"].as_array().into_iter().flatten().filter_map(|a| a["answer"].as_str()).collect();
    assert_eq!(asked, ["Only on this computer", "Yes"], "{view}");
    d.post("points/nope/answer", json!({"text": "x"})).await.assert_status(404);

    // asked again, the answered points stay answered and their lines stay in the list
    let view = d.ask().await;
    assert_eq!(view["points"].as_array().map(Vec::len), Some(2));
    assert_eq!(view["points"][1]["id"].as_str(), Some(second.as_str()));
    assert_eq!(view["points"][1]["answer"]["text"], "Yes");
    let lines = view["goal"]["done_when"].as_array().expect("lines");
    assert!(lines.contains(&json!("Only on this computer")), "{lines:?}");
    // asked for last, so a notice of the first run has had time to come: it is written a moment after the run is over
    assert_eq!(d.finished_notices().await, 0, "the answer stands on the goal page");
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

#[tokio::test]
async fn test_a_change_reaches_its_own_line_however_the_list_moved() {
    let Some(d) = draft("goal_line").await else { return };
    let lines = async || d.view().await["goal"]["done_when"].clone();
    d.write("done_when", json!(["One", "Two", "Two", "Three"]), json!([])).await.assert_status(200);
    let view = d.view().await;
    let ids: Vec<String> =
        view["lines"].as_array().expect("lines").iter().map(|l| l["id"].as_str().expect("id").to_string()).collect();
    assert_eq!(view["lines"][3], json!({"id": ids[3], "text": "Three"}));

    // somebody removes the first line: the others are still the same lines
    let ha = d.f.server.client().header("x-actor", "Ha Nguyen");
    let gone = ha.put(&d.url(&format!("goal/lines/{}", ids[0])), json!({"text": "", "was": "One"})).await;
    gone.assert_status(200);
    d.line(&ids[2], "Second two", json!("Two")).await.assert_status(200);
    d.line(&ids[3], "My three", json!("Three")).await.assert_status(200);
    assert_eq!(lines().await, json!(["Two", "Second two", "My three"]));

    // the removed line is not mistaken for the one that took its place
    let refused = d.line(&ids[0], "My one", json!("One")).await;
    assert_eq!(said(&refused), (409, "Changed by Ha Nguyen".into()));
    assert_eq!(said(&d.line(&ids[3], "Stale", json!("Three")).await), (409, "Changed by user".into()));
    assert_eq!(lines().await, json!(["Two", "Second two", "My three"]));

    // a late retry of an add does not bring back what somebody removed; "Save mine" does, and says so
    assert_eq!(said(&d.line(&ids[0], "One", Value::Null).await), (409, "Changed by Ha Nguyen".into()));
    // sent twice, an edit is made once
    for _ in 0..2 {
        d.put_back(&ids[0], "My one", 9).await.assert_status(200);
        d.line(&ids[3], "My three", json!("Three")).await.assert_status(200);
        d.line(&ids[1], "", json!("Two")).await.assert_status(200);
    }
    d.put_back(&ids[1], "Two", 0).await.assert_status(200);
    assert_eq!(lines().await, json!(["Two", "Second two", "My three", "My one"]));

    // two people at once, on two lines and on a new one: all of it is kept
    let (a, b, c) = tokio::join!(
        d.line(&ids[3], "A", json!("My three")),
        d.line(&ids[0], "B", json!("My one")),
        d.line("c-new", "C", Value::Null)
    );
    assert_eq!((a.status, b.status, c.status), (200, 200, 200));
    assert_eq!(lines().await, json!(["Two", "Second two", "A", "B", "C"]));

    assert_eq!(said(&d.line("NO.1", "x", Value::Null).await).0, 400);
    assert_eq!(said(&d.line("c-long", &"x".repeat(4001), Value::Null).await).0, 400);
}

#[tokio::test]
async fn test_withdrawing_an_answer_takes_its_own_line_and_nobody_elses() {
    let Some(d) = draft("goal_withdraw").await else { return };
    d.write("goal", json!("Filters stay"), json!("")).await.assert_status(200);
    let asks = json!({"goal": {"done_when": ["Known"]}, "points": [
        {"text": "One?", "options": [{"label": "Yes", "line": "Added"}, {"label": "No"}]},
        {"text": "Two?", "options": [{"label": "Yes", "line": "Known"}, {"label": "No"}]}]});
    d.ctl.set(&[("FAKE_CLAUDE_GOAL", asks.to_string().as_str())]);
    let view = d.ask().await;
    let point = |n: usize| view["points"][n]["id"].as_str().expect("point").to_string();
    let answer = async |n: usize| {
        d.post(&format!("points/{}/answer", point(n)), json!({"option": "1"})).await.assert_status(200);
    };
    let reopen = async |n: usize| {
        d.post(&format!("points/{}/reopen", point(n)), json!({})).await.assert_status(200);
        d.view().await["goal"]["done_when"].clone()
    };

    // the answer's line was worded anew, and somebody wrote the same words as a line of their own
    answer(0).await;
    let added = d.view().await["lines"][1]["id"].as_str().expect("line").to_string();
    d.line(&added, "Reworded", json!("Added")).await.assert_status(200);
    let ha = d.f.server.client().header("x-actor", "Ha Nguyen");
    ha.put(&d.url("goal/lines/ha"), json!({"text": "Added", "was": null})).await.assert_status(200);
    assert_eq!(reopen(0).await, json!(["Known", "Reworded", "Added"]));
    // it was there when the answer was given again: it stays when the answer goes
    answer(0).await;
    assert_eq!(reopen(0).await, json!(["Known", "Reworded", "Added"]));

    // a line of the PM that an answer asked for is the PM's again: it may word it better
    answer(1).await;
    assert_eq!(reopen(1).await, json!(["Known", "Reworded", "Added"]));
    // and so is one that a person deleted and put back
    let known = d.view().await["lines"][0]["id"].as_str().expect("line").to_string();
    d.line(&known, "", json!("Known")).await.assert_status(200);
    d.put_back(&known, "Known", 0).await.assert_status(200);
    d.ctl.set(&[("FAKE_CLAUDE_GOAL", r#"{"goal": {"done_when": ["Known, better"]}, "points": []}"#)]);
    assert_eq!(d.ask().await["goal"]["done_when"], json!(["Known, better", "Reworded", "Added"]));
}

#[tokio::test]
async fn test_an_answer_never_lands_on_a_question_the_pm_has_changed() {
    let Some(d) = draft("goal_seen").await else { return };
    d.write("goal", json!("Filters stay"), json!("")).await.assert_status(200);
    let ask = |yes: &str, no: &str| {
        json!({"points": [{"text": "Which?", "options": [
            {"label": yes, "suggested": true, "line": yes}, {"label": no, "line": no}]}]})
        .to_string()
    };
    d.ctl.set(&[("FAKE_CLAUDE_GOAL", ask("Red", "Blue").as_str())]);
    d.ask().await;
    // the PM asks again and lists the answers the other way round
    d.ctl.set(&[("FAKE_CLAUDE_GOAL", ask("Blue", "Red").as_str())]);
    let view = d.ask().await;
    let id = view["points"][0]["id"].as_str().expect("point").to_string();
    let answer = format!("points/{id}/answer");
    let changed = (409, "The PM changed this question meanwhile. Read it again.".to_string());
    let stale = json!({"option": "1", "label": "Red", "question": "Which?"});
    assert_eq!(said(&d.post(&answer, stale).await), changed);
    assert_eq!(said(&d.post(&answer, json!({"text": "Green", "question": "What?"})).await), changed);
    let all = json!({"seen": [{"point": id, "question": "Which?", "label": "Red"}]});
    let stale = d.post("points/take-suggestions", all).await;
    assert_eq!(said(&stale), (409, "The PM changed the points meanwhile. Read them again.".into()));
    assert_eq!(d.view().await["points"][0]["answer"], Value::Null);

    let all = json!({"seen": [{"point": id, "question": "Which?", "label": "Blue"}]});
    d.post("points/take-suggestions", all).await.assert_status(200);
    let given = d.view().await["points"][0]["answer"].clone();
    assert_eq!(given["text"], "Blue");
    // a newer answer than the one that was seen stays
    let reopen = format!("points/{id}/reopen");
    let newer = d.post(&reopen, json!({"at": "2026-01-01T00:00:00+00:00"})).await;
    assert_eq!(said(&newer), (409, "Changed by user".into()));
    d.post(&reopen, json!({"at": given["at"]})).await.assert_status(200);
    assert_eq!(d.view().await["points"][0]["answer"], Value::Null);
}

#[tokio::test]
async fn test_the_pm_rewrites_its_own_lines_after_the_owner_answered() {
    let Some(d) = draft("goal_own_lines").await else { return };
    d.write("goal", json!("Filters stay"), json!("")).await.assert_status(200);
    let page = PAGE.replace('\n', " ");
    d.ctl.set(&[("FAKE_CLAUDE_GOAL", page.as_str())]);
    d.ask().await;
    d.post("points/take-suggestions", json!({})).await.assert_status(200);
    d.line("mine", "Mine", Value::Null).await.assert_status(200);
    let better = json!({"goal": {"done_when": ["After a reload the same filters are on"]}}).to_string();
    d.ctl.set(&[("FAKE_CLAUDE_GOAL", better.as_str())]);
    let view = d.ask().await;
    let wanted = json!([
        "After a reload the same filters are on",
        "Each person has their own filters",
        "They stay after sign-out",
        "Mine"
    ]);
    assert_eq!(view["goal"]["done_when"], wanted);
}

#[tokio::test]
async fn test_a_run_that_wrote_no_goal_says_so_on_the_ticket_and_a_restarted_retry_still_counts() {
    let Some(d) = draft("goal_silent").await else { return };
    d.write("goal", json!("Filters stay"), json!("")).await.assert_status(200);
    assert_eq!(d.ask().await["asking"], "failed");
    // its last words are on the ticket: nowhere else do they stand
    let summaries = async || {
        let ticket = d.f.c.get(&format!("/tickets/{}", d.key)).await.json();
        let comments = ticket["comments"].as_array().cloned().unwrap_or_default();
        comments.iter().filter(|c| c["kind"] == "summary").count()
    };
    assert_eq!(summaries().await, 1);
    // the run is over a moment before its notice is written
    until(30, async || d.finished_notices().await == 1).await;

    let runs = d.f.c.get(&format!("/tickets/{}/ai/runs", d.key)).await.json();
    let failed = runs[0]["id"].as_str().expect("run").to_string();
    d.ctl.set(&[("FAKE_CLAUDE_V2_HANG", "1")]);
    let retry = d.f.c.post(&format!("/ai/runs/{failed}/retry"), json!({})).await.json();
    // what a restart of the board adds to a run that was at work
    let restarted = "UPDATE ai_run SET instruction = instruction || ' The board restarted.' WHERE id = ?";
    exec(&d.f.server, restarted, &[retry["id"].clone()]).await;
    assert_eq!(d.view().await["asking"], "asking");
    d.post("ask/stop", json!({})).await.assert_status(200);
    until(30, async || d.view().await["asking"] == "idle").await;
}
