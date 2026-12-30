//! The last look and Go (issue #499) on a real server with the stand-in CLI, a repository with a bare remote and a
//! stand-in `gh`: the last pass, the six lines, the bugs it finds, the base branch that moved, and the two ways out.

// Unix only: it starts shell commands (Windows CI only compiles the tests). Debug only: a release build has no test
// clock.
#![cfg(all(unix, debug_assertions))]

mod common;

use std::path::PathBuf;
use std::time::{Duration, Instant};

use common::releases::{Board, Said, draft_on, git};
use common::{scalar, until};
use serde_json::{Value, json};

const TEST: &str = "if [ -f red.txt ]; then echo 'filters.test.ts: red'; exit 1; fi; echo ok";

/// A ready-made release: every ticket's run commits its own file.
struct Out {
    b: Board,
    /// Where the stand-in `gh` keeps its log and what it is told to answer.
    gh: PathBuf,
    remote: PathBuf,
    /// What `script` writes for the runs on the tickets.
    work: String,
}

impl Out {
    /// An approved release of `count` tickets, on the way to ready. `handover` is the project's setting.
    async fn start(name: &str, count: usize, handover: &str, last: &str) -> Option<Out> {
        let b = draft_on(name, count, TEST, &[], true).await?;
        let gh = b.repo.with_file_name("gh");
        std::fs::create_dir_all(&gh).expect("folder");
        let remote = b.repo.with_file_name("remote.git");
        git(&b.repo, &["init", "-q", "--bare", remote.to_str().expect("path")]);
        git(&b.repo, &["remote", "add", "origin", remote.to_str().expect("path")]);
        git(&b.repo, &["push", "-q", "origin", "main"]);
        install_gh(&b, &gh);
        let ops = json!({"worktrees": {"on": true, "handover": handover},
            "commands": {"test": TEST, "lint": "", "build": ""}});
        b.f.c.patch(&format!("/projects/{}/ai/settings", b.pid), json!({"ops": ops})).await.assert_status(200);
        // in a release named `.._slow` the last ticket stays at work for a while
        let slow = name.ends_with("_slow").then(|| b.tickets.last().cloned()).flatten();
        let cases = b.tickets.iter().map(|key| {
            let wait = if slow.as_ref() == Some(key) { "sleep 45; " } else { "" };
            // in a release named `.._secret` each run also commits a file the board never pushes by itself
            // and in `.._many_secrets` ten of them, more than the board's sentence names
            let extra = match name {
                _ if name.ends_with("_secret") => "echo LOCAL=1 > .env; ",
                _ if name.ends_with("_many_secrets") => {
                    "for n in 0 1 2 3 4 5 6 7 8 9; do mkdir -p s$n; echo LOCAL=$n > s$n/.env; done; "
                }
                _ => "",
            };
            format!(
                "ai/{key}-*) {wait}{extra}echo done > {key}.txt; git add -A -f; \
                 git -c user.email=t@t -c user.name=T commit -qm '{key}' || true\n;;\n"
            )
        });
        let work = format!(
            "case \"$(git branch --show-current 2>/dev/null)\" in\n{}esac\n",
            cases.collect::<String>().replace("\n;;", "\n:;;")
        );
        let out = Out { b, gh, remote, work };
        out.script(last);
        out.b.act("approve", json!({"anyway": true, "confirm": true})).await.assert_status(200);
        Some(out)
    }

    /// What the last pass does from now on.
    fn script(&self, last: &str) {
        let log = self.gh.with_file_name("release.log");
        let log = log.to_str().expect("path");
        self.b.ctl.write(&[("FAKE_CLAUDE_RELEASE_LAST", last), ("FAKE_CLAUDE_RELEASE_LOG", log)], &self.work);
    }

    async fn before(&self) -> Value {
        self.b.f.c.get(&format!("/releases/{}/before-go", self.b.key)).await.json()
    }

    async fn line(&self, key: &str) -> Value {
        let all = self.before().await;
        all["lines"]
            .as_array()
            .and_then(|lines| lines.iter().find(|line| line["key"] == key))
            .cloned()
            .unwrap_or_default()
    }

    /// The list once everything but the pictures is ticked, then "Seen".
    async fn ticked(&self) {
        until(90, async || self.line("last_pass").await["ok"] == true).await;
        assert_eq!(self.before().await["ok"], false, "the pictures are not seen yet");
        self.b.act("seen", json!({})).await.assert_status(200);
        let all = self.before().await;
        assert_eq!(all["ok"], true, "{all:#}");
    }

    fn gh_log(&self) -> Vec<String> {
        let log = std::fs::read_to_string(self.gh.join("gh.log")).unwrap_or_default();
        log.lines().filter(|line| line.starts_with("pr ")).map(str::to_string).collect()
    }

    fn created(&self) -> usize {
        self.gh_log().iter().filter(|line| line.starts_with("pr create")).count()
    }

    fn pr_is(&self, state: &str, checks: Value) {
        let answer = json!({"state": state, "statusCheckRollup": checks}).to_string();
        std::fs::write(self.gh.join("gh.view.json"), answer).expect("answer");
    }

    fn remote_tip(&self, branch: &str) -> String {
        git(&self.remote, &["rev-parse", "--verify", "-q", &format!("refs/heads/{branch}")])
    }

    fn remote_has(&self, branch: &str) -> bool {
        !git(&self.remote, &["for-each-ref", "--format=%(refname)", &format!("refs/heads/{branch}")]).is_empty()
    }

    fn folder(&self) -> PathBuf {
        let name = self.b.repo.file_name().expect("name").to_string_lossy().into_owned();
        self.b.repo.with_file_name(format!("{name}.worktrees")).join("release-5.12")
    }

    /// How many merges were taken back in the release's folder: git notes each as a reset of `HEAD`.
    fn taken_back(&self) -> usize {
        git(&self.folder(), &["reflog"]).lines().filter(|line| line.ends_with("reset: moving to HEAD")).count()
    }

    /// The folder of the ticket whose run committed `.env`.
    fn ticket_folder(&self) -> PathBuf {
        let release = self.folder();
        git(&self.b.repo, &["worktree", "list", "--porcelain"])
            .lines()
            .filter_map(|line| line.strip_prefix("worktree "))
            .map(PathBuf::from)
            .find(|path| path.join(".env").exists() && *path != release)
            .expect("the folder of the ticket")
    }

    async fn ticket(&self, key: &str) -> Value {
        self.b.f.c.get(&format!("/tickets/{key}")).await.json()
    }

    async fn passes(&self) -> i64 {
        let sql = "SELECT count(*) FROM ai_run WHERE trigger = 'last_pass'";
        common::scalar(&self.b.f.server, sql, &[]).await.as_i64().unwrap_or_default()
    }
}

/// A `gh` in front of the real one: it writes down what it is asked and answers from files.
fn install_gh(b: &Board, dir: &std::path::Path) {
    let dir = dir.to_str().expect("path");
    let script = format!(
        "#!/bin/sh\necho \"$1 $2 $3 $4 $5 $6\" >> '{dir}/gh.log'\ncase \"$1 $2\" in\n\
         'pr create') if [ -f '{dir}/gh.out' ]; then echo 'To get started with GitHub CLI, please run:  gh auth login' >&2; exit 4; fi\n\
         if [ -f '{dir}/gh.fail' ]; then echo 'gh: could not create pull request: HTTP 502' >&2; exit 1; fi\n\
         echo https://github.com/o/r/pull/812 ;;\n\
         'pr view') cat '{dir}/gh.view.json' 2>/dev/null || echo '{{\"state\":\"OPEN\",\"statusCheckRollup\":[]}}' ;;\n\
         esac\n"
    );
    let path = b.f.bin.join("gh");
    std::fs::write(&path, script).expect("gh");
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).expect("chmod");
}

/// Commits `content` as the `.env` of `folder`.
fn commit_env(folder: &std::path::Path, content: &str) {
    std::fs::write(folder.join(".env"), content).expect("file");
    git(folder, &["add", "-f", ".env"]);
    git(folder, &["-c", "user.email=t@t", "-c", "user.name=T", "commit", "-qm", "another"]);
}

const LIST_CHANGED: &str = "The held files changed since they were listed. Look at the list again, then accept.";

#[tokio::test]
async fn test_a_person_who_has_looked_at_held_files_says_they_are_fine() {
    let Some(o) = Out::start("go_fine_secret", 1, "local", "{}").await else { return };
    let b = &o.b;
    until(90, async || b.state(0).await == "set_aside").await;
    let row = b.view().await["tickets"][0].clone();
    assert!(row["missing"][0].as_str().is_some_and(|line| line.contains("`.env`")), "{row}");

    let join = format!("/releases/{}/tickets/{}/join", b.key, b.tickets[0]);
    let body = json!({"accept": true, "reason": "a development default", "held_mark": row["held_mark"]});
    // a word is about the files the person was shown: with none named, it counts for nothing
    let unseen = b.f.c.post(&join, json!({"accept": true, "reason": "a development default"})).await;
    assert_eq!((unseen.status, unseen.said()), (409, LIST_CHANGED.into()));
    // not the word of a run: the SHA-256 of `kbr_test`
    let server = &b.f.server;
    let team = b.team["id"].as_str().expect("team");
    let run_id = common::run(server, &b.pid, team, &b.tickets[0], "running", None).await;
    let hash = "2f0c3c3e342050e9f0fc789b3d6b3516240304661a2e8c2dcc9e6dc8171818cd";
    let set = "UPDATE ai_run SET token_hash = ? WHERE id = ?";
    common::exec(server, set, &[json!(hash), json!(run_id)]).await;
    let as_run = server.client().header("authorization", "Bearer kbr_test");
    as_run.post(&join, body.clone()).await.assert_status(403);
    common::exec(server, "UPDATE ai_run SET state = 'done' WHERE id = ?", &[json!(run_id)]).await;

    // a file that changes while the window is open: nothing is accepted, and the row names what is held now
    commit_env(&o.ticket_folder(), "PASSWORD=swapped\n");
    let stale = b.f.c.post(&join, body).await;
    assert_eq!((stale.status, stale.said()), (409, LIST_CHANGED.into()));
    let now = b.view().await["tickets"][0].clone();
    assert_eq!((&now["accepted"], &now["state"]), (&Value::Null, &json!("set_aside")), "{now}");
    assert_eq!(now["held_files"], json!([".env"]), "{now}");
    assert_ne!(now["held_mark"], row["held_mark"], "{now}");

    // an edit left in the folder is taken along by the join: the word was not for it, so it is over and asked anew
    std::fs::write(o.ticket_folder().join(".env"), "PASSWORD=left\n").expect("file");
    let body = json!({"accept": true, "reason": "a development default", "held_mark": now["held_mark"]});
    b.f.c.post(&join, body).await.assert_status(409);
    let last = b.view().await["tickets"][0].clone();
    assert_eq!((&last["accepted"], &last["state"]), (&Value::Null, &json!("set_aside")), "{last}");
    assert_ne!(last["held_mark"], now["held_mark"], "{last}");

    let body = json!({"accept": true, "reason": "a development default", "held_mark": last["held_mark"]});
    let joined = b.f.c.post(&join, body).await;
    assert!(joined.status < 300, "{}", joined.text());
    until(40, async || b.state(0).await == "in").await;
    let log = o.ticket(&b.tickets[0]).await["activity_log"].to_string();
    assert!(log.contains("Held files, fine by ") && log.contains("`.env`"), "{log}");
    // the same word lets the release go out
    o.ticked().await;
    b.act("go", json!({})).await.assert_status(200);
    assert!(git(&b.repo, &["show", "--name-only", "--format=", "main", "--diff-merges=first-parent"]).contains(".env"));
}

#[tokio::test]
async fn test_an_answered_question_accepts_the_held_files_it_showed_and_no_others() {
    let Some(o) = Out::start("go_card_secret", 1, "local", "{}").await else { return };
    let b = &o.b;
    until(90, async || b.state(0).await == "set_aside").await;
    let open = async || {
        let all = b.f.c.get(&format!("/projects/{}/questions?state=open", b.pid)).await.json();
        all.as_array().and_then(|list| list.first().cloned()).unwrap_or(Value::Null)
    };
    until(40, async || !open().await.is_null()).await;
    let asked = open().await;
    assert_eq!(asked["action"]["why"]["held"]["files"], json!([".env"]), "{asked}");

    let answer = async |question: &Value, mark: &Value| {
        let url = format!("/questions/{}/answer", question["id"].as_str().expect("id"));
        let body = json!({"key": "accept", "text": "a development default", "held_mark": mark});
        b.f.c.post(&url, body).await
    };
    // it can be taken back for 20 seconds, then it is carried out
    let send = || {
        let clock = b.f.server.clock();
        clock.set_seconds(clock.seconds() + 25);
    };
    let untouched = async || {
        let row = b.view().await["tickets"][0].clone();
        assert_eq!((&row["accepted"], &row["state"]), (&Value::Null, &json!("set_aside")), "{row}");
    };

    // a file that changes while the window is open: nothing is answered, and the question is given the new list
    let folder = o.ticket_folder();
    let first = asked["action"]["why"]["held"]["mark"].clone();
    commit_env(&folder, "LOCAL=2\n");
    let stale = answer(&asked, &first).await;
    assert_eq!((stale.status, stale.said()), (409, LIST_CHANGED.into()));
    let now = open().await;
    assert_eq!((&now["id"], &now["state"]), (&asked["id"], &json!("open")), "{now}");
    let second = now["action"]["why"]["held"]["mark"].clone();
    assert_ne!(first, second, "{now}");
    untouched().await;

    // and one that changes after the click, before the answer is sent: the board asks again
    answer(&now, &second).await.assert_status(200);
    commit_env(&folder, "LOCAL=3\n");
    // another click while it is on its way is refused and changes nothing of what the first one accepts
    answer(&now, &second).await.assert_status(409);
    send();
    until(40, async || {
        let now = open().await;
        !now.is_null() && now["id"] != asked["id"]
    })
    .await;
    untouched().await;

    let again = open().await;
    let third = again["action"]["why"]["held"]["mark"].clone();
    assert!(third != first && third != second, "{again}");
    answer(&again, &third).await.assert_status(200);
    send();
    until(90, async || b.state(0).await == "in").await;
    let log = o.ticket(&b.tickets[0]).await["work_log"].to_string();
    assert!(log.contains("fine to push") && log.contains("`.env`") && log.contains("The mark of the list is"), "{log}");
}

#[tokio::test]
async fn test_more_held_files_than_the_sentence_names_are_accepted_as_one_list_that_is_written_down() {
    let Some(o) = Out::start("go_many_secrets", 1, "local", "{}").await else { return };
    let b = &o.b;
    until(90, async || b.state(0).await == "set_aside").await;
    let row = b.view().await["tickets"][0].clone();
    assert!(row["missing"][0].as_str().is_some_and(|line| line.contains(" and 2 more.")), "{row}");
    assert_eq!(row["held_files"].as_array().map(Vec::len), Some(10), "{row}");

    let join = format!("/releases/{}/tickets/{}/join", b.key, b.tickets[0]);
    let body = json!({"accept": true, "reason": "made-up settings", "held_mark": row["held_mark"]});
    // a word that cannot be written to the work log does not count
    let server = &b.f.server;
    let set = "UPDATE ticket SET work_log = ? WHERE id = ?";
    common::exec(server, set, &[json!("not a list"), json!(b.tickets[0])]).await;
    let refused = b.f.c.post(&join, body.clone()).await;
    assert!(refused.status >= 400, "{}", refused.said());
    let row = b.view().await["tickets"][0].clone();
    assert_eq!((&row["accepted"], &row["state"]), (&Value::Null, &json!("set_aside")), "{row}");

    common::exec(server, set, &[json!("[]"), json!(b.tickets[0])]).await;
    b.f.c.post(&join, body).await.assert_status(200);
    until(90, async || b.state(0).await == "in").await;
    let log = o.ticket(&b.tickets[0]).await["work_log"].to_string();
    for n in 0..10 {
        assert!(log.contains(&format!("`s{n}/.env`")), "{n}: {log}");
    }
}

#[tokio::test]
async fn test_a_release_that_already_holds_such_a_commit_goes_out_on_a_persons_word() {
    let Some(o) = Out::start("go_held_release", 1, "local", "{}").await else { return };
    let b = &o.b;
    o.ticked().await;
    let folder = o.folder();
    let commit = async |content: &str| {
        std::fs::write(folder.join(".env"), content).expect("file");
        git(&folder, &["add", "-f", ".env"]);
        git(&folder, &["-c", "user.email=t@t", "-c", "user.name=T", "commit", "-qm", "settings"]);
        until(90, async || o.before().await["ok"] == true).await;
    };
    commit("LOCAL=1\n").await;
    let fine = format!("/releases/{}/go/files-fine", b.key);
    // nothing was named yet
    b.f.c.post(&fine, json!({})).await.assert_status(409);
    b.act("go", json!({})).await.assert_status(409);
    let held = o.before().await["held"].to_string();
    assert!(held.contains("`.env`"), "{held}");

    // not the word of a run: the SHA-256 of `kbr_test`
    let server = &b.f.server;
    let team = b.team["id"].as_str().expect("team");
    let run_id = common::run(server, &b.pid, team, &b.tickets[0], "running", None).await;
    let hash = "2f0c3c3e342050e9f0fc789b3d6b3516240304661a2e8c2dcc9e6dc8171818cd";
    let set = "UPDATE ai_run SET token_hash = ? WHERE id = ?";
    common::exec(server, set, &[json!(hash), json!(run_id)]).await;
    let as_run = server.client().header("authorization", "Bearer kbr_test");
    as_run.post(&fine, json!({})).await.assert_status(403);
    common::exec(server, "UPDATE ai_run SET state = 'done' WHERE id = ?", &[json!(run_id)]).await;

    let unseen = b.f.c.post(&fine, json!({})).await;
    assert_eq!((unseen.status, unseen.said()), (409, LIST_CHANGED.into()));
    // a file that changes while the window is open: nothing counts, and the page is given the new list
    let seen = json!({"held_mark": o.before().await["held_mark"]});
    commit("LOCAL=1b\n").await;
    let stale = b.f.c.post(&fine, seen.clone()).await;
    assert_eq!((stale.status, stale.said()), (409, LIST_CHANGED.into()));
    assert!(!o.ticket(&b.key).await["work_log"].to_string().contains("fine to push"));
    let now = o.before().await;
    assert_eq!(now["held_files"], json!([".env"]), "{now}");
    assert_ne!(now["held_mark"], seen["held_mark"], "{now}");
    let seen = json!({"held_mark": now["held_mark"]});
    b.f.c.post(&fine, seen.clone()).await.assert_status(200);
    assert_eq!(o.before().await["held"], Value::Null);
    let release = o.ticket(&b.key).await;
    let log = release["work_log"].to_string();
    assert!(log.contains("fine to push") && log.contains("`.env`"), "{log}");

    // the word was for the file as it was
    commit("LOCAL=2\n").await;
    b.act("go", json!({})).await.assert_status(409);
    // the list of the earlier Go is not this one, though it names the same path
    let stale = b.f.c.post(&fine, seen).await;
    assert_eq!((stale.status, stale.said()), (409, LIST_CHANGED.into()));
    let seen = json!({"held_mark": o.before().await["held_mark"]});
    b.f.c.post(&fine, seen).await.assert_status(200);
    b.act("go", json!({})).await.assert_status(200);
    assert_eq!(git(&b.repo, &["show", "main:.env"]), "LOCAL=2");
}

#[tokio::test]
async fn test_a_ready_release_is_tried_once_and_goes_out_as_one_pull_request() {
    let Some(o) = Out::start("go_pr", 2, "pr", "{}").await else { return };
    let b = &o.b;
    b.act("go", json!({})).await.assert_status(409);
    o.ticked().await;

    // the pass ran in the release's folder, on the commit that goes out
    let log = std::fs::read_to_string(o.gh.with_file_name("release.log")).expect("log");
    let folder = o.folder();
    assert!(log.contains(folder.to_str().expect("path")), "{log}");
    assert_eq!(git(&folder, &["rev-parse", "HEAD"]), b.tip("release/5.12"));
    assert!(!folder.join("last-look-shots").exists(), "its screenshots are on the tickets now");
    assert_eq!(o.passes().await, 1);
    let release = o.ticket(&b.key).await;
    assert_eq!(release["test_cases"][0]["title"], "The whole app, start to end");
    let proof = o.ticket(&b.tickets[0]).await["test_cases"][0]["proof"].clone();
    assert!(proof.as_str().is_some_and(|proof| proof.contains("](/uploads/")), "{proof}");
    let all = o.before().await;
    assert_eq!(all["handover"], "pr");
    assert_eq!(all["pictures"].as_array().map(Vec::len), Some(2));
    assert_eq!(o.line("checks").await["text"], "No check set for lint and build, so it was not checked.");
    assert_eq!(o.line("checks").await["head"], "Tests pass on the release branch");
    assert!(!o.remote_has("release/5.12"), "nothing leaves before Go");
    assert_eq!(o.created(), 0);

    let main = b.tip("main");
    let went = b.act("go", json!({})).await;
    went.assert_status(200);
    assert_eq!(went.json()["state"], "handed_over");
    assert_eq!(went.json()["pr"], json!({"number": 812, "url": "https://github.com/o/r/pull/812"}));
    assert_eq!(o.created(), 1);
    assert_eq!(
        o.gh_log().iter().find(|l| l.starts_with("pr create")).map(String::as_str),
        Some("pr create --base main --head release/5.12")
    );
    assert_eq!(o.remote_tip("release/5.12"), b.tip("release/5.12"));
    assert_eq!((b.tip("main"), o.remote_tip("main")), (main.clone(), main.clone()));
    // a second press does nothing more
    let again = b.act("go", json!({})).await;
    again.assert_status(200);
    assert!(again.json()["already"].as_str().is_some_and(|name| !name.is_empty()), "{}", again.text());
    assert_eq!(o.created(), 1);

    // red CI is shown and starts nothing
    o.pr_is("OPEN", json!([{"name": "test", "conclusion": "FAILURE"}]));
    until(20, async || o.before().await["ci"] == json!(["test"])).await;
    assert_eq!((o.passes().await, o.before().await["state"].as_str()), (1, Some("handed_over")));

    // a ticket that comes after Go goes to the same pull request
    let asked = b.act("not-yet", json!({"text": "On a phone the filter is gone.", "request_key": "one"})).await;
    asked.assert_status(201);
    let new = asked.json()["ticket"].as_str().expect("key").to_string();
    assert_eq!(o.ticket(&new).await["title"], "On a phone the filter is gone.");
    let repeated = Instant::now();
    let again = b.act("not-yet", json!({"text": "On a phone the filter is gone.", "request_key": "one"})).await;
    again.assert_status(201);
    assert_eq!(again.json()["ticket"], new.as_str());
    assert!(
        repeated.elapsed() < Duration::from_secs(10),
        "the same text twice holds no lock: {:?}",
        repeated.elapsed()
    );
    assert_eq!(o.before().await["state"], "running");
    o.pr_is("OPEN", json!([]));
    until(90, async || o.line("tickets").await["ok"] == true && o.passes().await == 2).await;
    until(90, async || o.line("last_pass").await["ok"] == true).await;
    // the same picture under a new name stays opened; the new ticket's one is not
    let pictures = o.before().await["pictures"].clone();
    let seen: Vec<bool> = pictures.as_array().into_iter().flatten().map(|p| p["seen"] == true).collect();
    assert_eq!(seen, [true, true, false], "{pictures:#}");
    o.ticked().await;
    b.act("go", json!({})).await.assert_status(200);
    assert_eq!(o.created(), 1, "{:?}", o.gh_log());
    assert_eq!(o.remote_tip("release/5.12"), b.tip("release/5.12"));

    // closed without merging: ready again; merged: released
    o.pr_is("CLOSED", json!([]));
    until(20, async || o.before().await["state"] == "ready").await;
    assert_eq!(o.before().await["closed_pr"], 812);
    std::fs::remove_file(o.gh.join("gh.view.json")).expect("removed");
    b.act("go", json!({})).await.assert_status(200);
    assert_eq!(o.created(), 2, "a new pull request after the closed one");
    assert_eq!(o.before().await["state"], "handed_over");
    o.pr_is("MERGED", json!([]));
    until(20, async || o.before().await["state"] == "released").await;
    assert_eq!(o.ticket(&b.key).await["status"], "done");
    // the pull request took it out, not this press: a Go now is refused, however soon it comes
    let late = b.act("go", json!({})).await;
    late.assert_status(409);
    assert_eq!(late.said(), "Release 5.12 is out already.");
    assert_eq!(o.created(), 2);
}

/// The remote waits `seconds` before it takes a push; the file it returns appears once it is waiting.
fn slow_remote(o: &Out, seconds: u32) -> PathBuf {
    let waiting = o.gh.join("pushing");
    let path = waiting.to_str().expect("path");
    let hook = o.remote.join("hooks/pre-receive");
    std::fs::write(&hook, format!("#!/bin/sh\ntouch '{path}'\nsleep {seconds}\n")).expect("hook");
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o700)).expect("chmod");
    waiting
}

#[tokio::test]
async fn test_a_press_is_finished_without_its_page_and_a_ticket_added_meanwhile_is_not_lost() {
    let Some(o) = Out::start("go_slow", 1, "pr", "{}").await else { return };
    let b = &o.b;
    o.ticked().await;
    let waiting = slow_remote(&o, 3);
    // the page is closed while the push runs: the pull request is still opened
    let gone = tokio::time::timeout(Duration::from_secs(1), b.act("go", json!({}))).await;
    assert!(gone.is_err(), "the press was still at work");
    until(30, async || o.before().await["state"] == "handed_over").await;
    assert_eq!((o.created(), o.remote_tip("release/5.12")), (1, b.tip("release/5.12")));

    // a ticket joins while the next push runs: the release is not marked as sent with it
    o.pr_is("CLOSED", json!([]));
    until(20, async || o.before().await["state"] == "ready").await;
    o.pr_is("OPEN", json!([]));
    // the branch has something new to push; the pictures are seen already
    std::fs::write(o.folder().join("late.txt"), "x").expect("write");
    git(&o.folder(), &["add", "-A"]);
    git(&o.folder(), &["commit", "-qm", "late"]);
    until(90, async || o.before().await["ok"] == true).await;
    std::fs::remove_file(&waiting).expect("removed");
    let project = format!("/projects/{}/tickets", b.pid);
    let late = b.f.c.post(&project, json!({"title": "Late", "status": "todo"})).await.json()["id"].clone();
    let (went, added) = tokio::join!(b.act("go", json!({})), async {
        until(30, async || waiting.exists()).await;
        b.act("tickets", json!({"key": late})).await
    });
    added.assert_status(200);
    went.assert_status(409);
    assert_eq!(
        went.said(),
        "The pull request has release/5.12 as it was checked. The release changed while it was sent: press Go again \
         once the list is ticked."
    );
    let all = o.before().await;
    assert_ne!(all["state"], "handed_over", "{all:#}");
    assert_eq!(all["pr"]["number"], 812);
}

#[tokio::test]
async fn test_a_look_while_a_ticket_waits_for_a_new_pass_does_not_count_for_it() {
    let Some(o) = Out::start("go_look", 1, "pr", "{}").await else { return };
    let b = &o.b;
    until(90, async || o.line("last_pass").await["ok"] == true).await;
    // nothing new starts, so the added ticket stays out and the pass is one to be run again
    b.keep_for_me().await;
    let project = format!("/projects/{}/tickets", b.pid);
    let late = b.f.c.post(&project, json!({"title": "Late", "status": "todo"})).await.json()["id"].clone();
    b.act("tickets", json!({"key": late})).await.assert_status(200);
    b.act("seen", json!({})).await.assert_status(200);
    let sql = "SELECT last_look FROM release WHERE ticket_id = ?";
    let look = scalar(&b.f.server, sql, &[json!(b.key)]).await;
    let look: Value = serde_json::from_str(look.as_str().expect("JSON")).expect("JSON");
    assert_eq!(look["opened"], json!([]), "{look}");
}

#[tokio::test]
async fn test_a_bug_ticket_moved_out_is_left_and_not_built_again() {
    let bug = r#"{"bugs": [{"title": "The filter is lost on a phone"}]}"#;
    let silent = r#"{"bugs": [{"title": "The filter is lost on a phone"}], "notes": ""}"#;
    let Some(o) = Out::start("go_left", 1, "pr", silent).await else { return };
    let b = &o.b;
    // the run of the bug's ticket is slow, so it can be moved out while it is at work
    let commit = "date +%s%N > \"f$$.txt\"; git add -A; git -c user.email=t@t -c user.name=T commit -qm work || true";
    let first = &b.tickets[0];
    let branch = "case \"$(git branch --show-current 2>/dev/null)\" in";
    let slow = format!("{branch}\nai/{first}-*) {commit}\n:;;\nai/*) sleep 30\n:;;\nesac\n");
    b.ctl.write(&[("FAKE_CLAUDE_RELEASE_LAST", silent)], &slow);
    until(90, async || b.view().await["tickets"].as_array().map_or(0, Vec::len) == 2).await;
    let made = b.view().await["tickets"][1]["key"].as_str().expect("key").to_string();
    until(60, async || b.act(&format!("tickets/{made}/move-out"), json!({})).await.status == 200).await;
    let quick = format!("{branch}\nai/*) {commit}\n:;;\nesac\n");
    b.ctl.write(&[("FAKE_CLAUDE_RELEASE_LAST", bug)], &quick);
    // trying again for the notes does not forget what was taken out
    until(90, async || o.line("notes").await["retry"] == true).await;
    b.act("last-pass", json!({})).await.assert_status(200);
    until(90, async || o.passes().await == 2 && o.line("last_pass").await["ok"] == true).await;
    assert_eq!(o.line("last_pass").await["text"], "1 bug is left for the next release.");

    // the next pass finds it again, and makes nothing of it
    let passes = o.passes().await;
    b.act("not-yet", json!({"text": "One more thing.", "request_key": "more"})).await.assert_status(201);
    until(120, async || o.passes().await > passes && o.line("last_pass").await["ok"] == true).await;
    assert_eq!(o.line("last_pass").await["text"], "1 bug is left for the next release.");
    assert_eq!(b.view().await["tickets"].as_array().map_or(0, Vec::len), 3);
    assert_eq!(o.before().await["bugs"], json!([]));

    // put back into the release, its bug is looked for again
    b.act("tickets", json!({"key": made})).await.assert_status(200);
    until(120, async || b.view().await["tickets"].as_array().map_or(0, Vec::len) == 4).await;
    assert_eq!(o.line("last_pass").await["ok"], false);
}

#[tokio::test]
async fn test_a_pass_without_release_notes_is_not_ticked() {
    let Some(o) = Out::start("go_notes", 1, "pr", r#"{"notes": ""}"#).await else { return };
    let b = &o.b;
    until(60, async || o.line("notes").await["state"] == "failed").await;
    let line = o.line("notes").await;
    assert_eq!((&line["text"], &line["retry"]), (&json!("The last pass wrote no release notes."), &json!(true)));
    b.act("go", json!({})).await.assert_status(409);
    o.script("{}");
    b.act("last-pass", json!({})).await.assert_status(200);
    until(60, async || o.line("notes").await["ok"] == true).await;
}

#[tokio::test]
async fn test_two_last_runs_with_a_bug_end_in_one_question() {
    let bug = r#"{"bugs": [{"title": "The filter is lost on a phone", "description": "Reload", "expected": "Kept"}]}"#;
    let Some(o) = Out::start("go_bugs", 1, "pr", bug).await else { return };
    let b = &o.b;
    // the first one becomes a ticket of the release, which runs again
    until(60, async || b.view().await["tickets"].as_array().map_or(0, Vec::len) == 2).await;
    let made = b.view().await["tickets"][1]["key"].as_str().expect("key").to_string();
    assert!(o.ticket(&made).await["description"].as_str().unwrap_or_default().contains("Reload"));
    assert_eq!(o.ticket(&made).await["type"], "bug");
    assert_eq!(o.line("last_pass").await["text"], "Found a bug. The release runs again.");
    assert_eq!(o.line("last_pass").await["ticket"]["key"], made.as_str());
    b.act("go", json!({})).await.assert_status(409);
    // the board's test cases write only one file per known ticket: the new one gets its own
    let work = format!(
        "case \"$(git branch --show-current 2>/dev/null)\" in\nai/{made}-*) echo fix > {made}.txt; git add -A; \
         git -c user.email=t@t -c user.name=T commit -qm fix || true\n:;;\nesac\n"
    );
    b.ctl.write(&[("FAKE_CLAUDE_RELEASE_LAST", bug)], &work);

    // the second asks instead
    until(90, async || o.before().await["bugs"] == json!(["The filter is lost on a phone"])).await;
    assert_eq!(o.passes().await, 2);
    assert_eq!(b.view().await["tickets"].as_array().map_or(0, Vec::len), 2, "none joins before the answer");
    assert_eq!(o.line("last_pass").await["text"], "Two last runs found bugs.");
    tokio::time::sleep(Duration::from_millis(2500)).await;
    assert_eq!(o.passes().await, 2, "no third one without the owner");

    // "Leave them": the line is ok and keeps the reason, and no pass follows
    b.act("bugs", json!({"choice": "leave"})).await.assert_status(200);
    // the answer counts as a time the owner was asked
    let asked = b.view().await["asked"].clone();
    assert_eq!(asked[0]["question"], "Two last runs found bugs. What now?", "{asked}");
    assert_eq!(asked[0]["answer"], "Leave them for the next release");
    assert_eq!(b.view().await["looking"], false, "the pass is over");
    let line = o.line("last_pass").await;
    assert_eq!((&line["ok"], &line["text"]), (&json!(true), &json!("1 bug is left for the next release.")));
    assert_eq!(b.view().await["tickets"].as_array().map_or(0, Vec::len), 2);
    tokio::time::sleep(Duration::from_millis(2500)).await;
    assert_eq!(o.passes().await, 2);
    b.act("seen", json!({})).await.assert_status(200);
    assert_eq!(o.before().await["ok"], true, "{:#}", o.before().await);
    b.act("bugs", json!({"choice": "build"})).await.assert_status(409);
}

#[tokio::test]
async fn test_build_them_allows_a_third_run() {
    let bug = r#"{"bugs": [{"title": "Still lost"}], "pictures": false}"#;
    let Some(o) = Out::start("go_build", 1, "pr", bug).await else { return };
    let b = &o.b;
    // whatever branch a ticket is on, its run commits a file of its own
    let work = "case \"$(git branch --show-current 2>/dev/null)\" in\nai/*) date +%s%N > \"f$$.txt\"; git add -A; \
                git -c user.email=t@t -c user.name=T commit -qm work || true\n:;;\nesac\n";
    b.ctl.write(&[("FAKE_CLAUDE_RELEASE_LAST", bug)], work);
    until(120, async || o.before().await["bugs"] == json!(["Still lost"])).await;
    assert_eq!(o.passes().await, 2);
    b.act("bugs", json!({"choice": "build"})).await.assert_status(200);
    assert_eq!(b.view().await["tickets"].as_array().map_or(0, Vec::len), 3);
    until(90, async || o.passes().await == 3).await;
}

#[tokio::test]
async fn test_a_base_branch_that_moved_is_brought_in_and_a_conflict_is_one_ticket() {
    let Some(o) = Out::start("go_base", 1, "pr", "{}").await else { return };
    let (b, t) = (&o.b, &o.b.tickets[0]);
    o.ticked().await;
    // a commit that does not clash: merged into the release branch, checked again, and nothing to push. A log that a
    // run left in the folder is put aside first.
    std::fs::write(o.folder().join("server.log"), "left by a run").expect("write");
    std::fs::write(b.repo.join("other.txt"), "x").expect("write");
    git(&b.repo, &["add", "-A"]);
    git(&b.repo, &["commit", "-qm", "on main"]);
    let main = b.tip("main");
    until(40, async || git(&b.repo, &["merge-base", "release/5.12", "main"]) == main).await;
    until(40, async || o.before().await["ok"] == true).await;
    assert!(!o.folder().join("server.log").exists(), "put aside, not merged over");
    assert_eq!(b.tip("main"), main);
    assert!(!o.remote_has("release/5.12"));
    assert_eq!(o.passes().await, 1, "no ticket joined, so no new pass");

    // a commit that clashes with what the ticket wrote
    let tried = o.taken_back();
    std::fs::write(b.repo.join(format!("{t}.txt")), "other words").expect("write");
    git(&b.repo, &["add", "-A"]);
    git(&b.repo, &["commit", "-qm", "clash"]);
    let (main, release) = (b.tip("main"), b.tip("release/5.12"));
    until(40, async || b.view().await["tickets"].as_array().map_or(0, Vec::len) == 2).await;
    tokio::time::sleep(Duration::from_millis(2500)).await;
    assert_eq!(b.view().await["tickets"].as_array().map_or(0, Vec::len), 2, "one ticket for it");
    // the board looks every second here: it does not try the same two commits again, so no merge is met half done
    assert_eq!(o.taken_back(), tried + 1, "one try for the two commits");
    assert_eq!((b.tip("main"), b.tip("release/5.12")), (main, release));
    assert_eq!(git(&o.folder(), &["status", "--porcelain"]), "");
    let line = o.line("checks").await;
    assert_eq!(line["text"], "main has 1 new commit");
    let first = b.view().await["tickets"][1]["key"].as_str().expect("key").to_string();
    assert_eq!(o.ticket(&first).await["title"], format!("Bring in main: conflict in {t}.txt"));
    b.act("go", json!({})).await.assert_status(409);

    // that ticket joins without bringing the two sides together: the line offers one more, and it is another one
    until(60, async || o.line("checks").await["fix"] == true).await;
    // a file in the way is said while it is there, and not after it is gone
    let mine = o.folder().join("mine.txt");
    std::fs::write(&mine, "mine").expect("write");
    until(40, async || o.line("checks").await["text"].as_str().is_some_and(|text| text.contains("mine.txt"))).await;
    std::fs::remove_file(&mine).expect("removed");
    until(40, async || o.line("checks").await["text"] == "main has 1 new commit").await;
    assert_eq!(o.taken_back(), tried + 1, "neither side moved");
    // the base branch moves on: the two are tried again, once
    std::fs::write(b.repo.join("later.txt"), "x").expect("write");
    git(&b.repo, &["add", "-A"]);
    git(&b.repo, &["commit", "-qm", "later on main"]);
    until(40, async || o.taken_back() == tried + 2).await;
    tokio::time::sleep(Duration::from_millis(2500)).await;
    assert_eq!(o.taken_back(), tried + 2, "one try for the new pair");
    // a merge somebody left open in the release's folder: no ticket can be made, and the press says why
    let folder = o.folder();
    let merge = std::process::Command::new("git")
        .args(["-c", "user.email=t@t", "-c", "user.name=T", "merge", "--no-commit", "--no-ff", "main"])
        .current_dir(&folder)
        .output()
        .expect("git runs");
    assert!(!merge.status.success(), "it clashes");
    let refused = b.act("fix", json!({"line": "checks"})).await;
    refused.assert_status(409);
    assert!(refused.text().contains("The folder is"), "{}", refused.text());
    git(&folder, &["merge", "--abort"]);
    let second = b.act("fix", json!({"line": "checks"})).await;
    second.assert_status(201);
    assert_ne!(second.json()["ticket"], first.as_str());
}

#[tokio::test]
async fn test_a_local_go_merges_only_into_a_clean_checkout() {
    let Some(o) = Out::start("go_local", 1, "local", "{}").await else { return };
    let (b, t) = (&o.b, &o.b.tickets[0]);
    o.ticked().await;
    let main = b.tip("main");
    // a release branch that somebody set back does not go out
    let checked = b.tip("release/5.12");
    git(&o.folder(), &["reset", "-q", "--hard", "HEAD~1"]);
    b.act("go", json!({})).await.assert_status(409);
    assert_eq!(o.line("checks").await["state"], "failed");
    assert_eq!(b.tip("main"), main);
    git(&o.folder(), &["reset", "-q", "--hard", &checked]);
    until(60, async || o.before().await["ok"] == true).await;
    std::fs::write(b.repo.join("notes.txt"), "mine").expect("write");
    let refused = b.act("go", json!({})).await;
    refused.assert_status(409);
    assert_eq!(
        refused.said(),
        "Couldn't merge: main has changes that are not committed. Nothing was changed. notes.txt"
    );
    assert_eq!(b.tip("main"), main);
    let all = o.before().await;
    assert_eq!((&all["state"], &all["failed"]["kind"]), (&json!("ready"), &json!("dirty")));
    std::fs::remove_file(b.repo.join("notes.txt")).expect("removed");

    // two presses at once: one merges, the other is told who won, and nothing is merged twice
    let (one, two) = tokio::join!(b.act("go", json!({})), b.act("go", json!({})));
    one.assert_status(200);
    two.assert_status(200);
    let told =
        [&one, &two].iter().filter(|r| r.json()["already"].as_str().is_some_and(|name| !name.is_empty())).count();
    assert_eq!(told, 1, "{} {}", one.text(), two.text());
    assert_eq!(o.before().await["state"], "released");
    assert_eq!(git(&b.repo, &["rev-parse", "main^2"]), b.tip("release/5.12"));
    assert_eq!(git(&b.repo, &["rev-parse", "main^1"]), main);
    assert!(b.repo.join(format!("{t}.txt")).exists());
    assert_eq!(o.remote_tip("main"), main, "nothing is pushed");
    assert_eq!(o.created(), 0);
    assert_eq!(o.ticket(&b.key).await["status"], "done");
    // a press that comes later is refused, and nothing is merged again
    let merged = b.tip("main");
    let late = b.act("go", json!({})).await;
    late.assert_status(409);
    assert_eq!(late.said(), "Release 5.12 is out already.");
    assert_eq!(b.tip("main"), merged);
}

#[tokio::test]
async fn test_a_release_whose_last_pass_is_at_work_says_it_is_still_looking() {
    let Some(o) = Out::start("go_looking", 1, "pr", "hang").await else { return };
    until(90, async || o.b.view().await["looking"] == true).await;
    let view = o.b.view().await;
    assert_eq!(view["state"], "ready", "{view}");
    assert_eq!(o.line("last_pass").await["state"], "work");
}

#[tokio::test]
async fn test_a_push_or_gh_that_fails_leaves_the_release_ready_with_the_words() {
    let Some(o) = Out::start("go_fails", 1, "pr", "{}").await else { return };
    let b = &o.b;
    o.ticked().await;
    let hook = o.remote.join("hooks/pre-receive");
    std::fs::write(&hook, "#!/bin/sh\necho 'Permission to the repository was denied'\nexit 1\n").expect("hook");
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o700)).expect("chmod");
    let refused = b.act("go", json!({})).await;
    refused.assert_status(409);
    assert!(refused.said().starts_with("Couldn't push. The release is still ready. "), "{}", refused.said());
    assert!(refused.said().contains("Permission to the repository was denied"), "{}", refused.said());
    assert_eq!((o.before().await["state"].as_str(), o.created()), (Some("ready"), 0));
    std::fs::remove_file(&hook).expect("removed");
    // a press on a list that is no longer ticked does not repeat the old failure
    std::fs::write(o.folder().join("late.txt"), "x").expect("write");
    git(&o.folder(), &["add", "-A"]);
    git(&o.folder(), &["commit", "-qm", "late"]);
    b.act("go", json!({})).await.assert_status(409);
    assert_eq!(o.before().await["failed"], Value::Null);
    until(60, async || o.before().await["ok"] == true).await;

    std::fs::write(o.gh.join("gh.fail"), "").expect("write");
    let refused = b.act("go", json!({})).await;
    refused.assert_status(409);
    assert_eq!(
        refused.said(),
        "release/5.12 is pushed, but the pull request could not be opened. gh: could not create pull request: HTTP 502"
    );
    assert_eq!(o.before().await["failed"]["kind"], "pr_failed");
    std::fs::remove_file(o.gh.join("gh.fail")).expect("removed");
    // `origin` is a folder here: signing gh in would not help, whatever it asks for
    std::fs::write(o.gh.join("gh.out"), "").expect("write");
    let refused = b.act("go", json!({})).await;
    assert_eq!(
        refused.said(),
        "release/5.12 is pushed, but the pull request could not be opened. origin is not on GitHub, so no pull request \
         can be opened from here."
    );
    std::fs::remove_file(o.gh.join("gh.out")).expect("removed");
    b.act("go", json!({})).await.assert_status(200);
    let all = o.before().await;
    assert_eq!((&all["state"], &all["failed"]), (&json!("handed_over"), &Value::Null));
}

#[tokio::test]
async fn test_a_red_check_a_pass_that_did_not_finish_and_a_gone_branch_are_said() {
    let Some(o) = Out::start("go_said", 1, "pr", "fail").await else { return };
    let b = &o.b;
    until(60, async || o.line("last_pass").await["retry"] == true).await;
    assert_eq!(o.line("last_pass").await["text"], "The last pass did not finish.");
    o.script("{}");
    b.act("last-pass", json!({})).await.assert_status(200);
    o.ticked().await;
    assert_eq!(o.passes().await, 2);

    // a commit made by hand on the release branch is checked again, and a red one is said with a way out
    let folder = o.folder();
    std::fs::write(folder.join("red.txt"), "x").expect("write");
    git(&folder, &["add", "-A"]);
    git(&folder, &["commit", "-qm", "red"]);
    let head = b.tip("release/5.12")[..7].to_string();
    until(40, async || o.line("checks").await["state"] == "failed").await;
    assert_eq!(o.line("checks").await["text"], format!("Tests failed on {head}."));
    assert_eq!(o.line("checks").await["fix"], true);
    b.act("go", json!({})).await.assert_status(409);
    assert_eq!(b.view().await["tickets"].as_array().map_or(0, Vec::len), 1, "nothing is made by itself");
    let one = b.act("fix", json!({"line": "checks"})).await;
    one.assert_status(201);
    let two = b.act("fix", json!({"line": "checks"})).await;
    two.assert_status(201);
    assert_eq!(one.json()["ticket"], two.json()["ticket"]);
    assert_eq!(b.view().await["tickets"].as_array().map_or(0, Vec::len), 2);
    assert_eq!(o.line("checks").await["ticket"]["title"], "is in 5.12 to fix it");

    // the branch of a ready release that was deleted
    let made = one.json()["ticket"].as_str().expect("key").to_string();
    until(60, async || b.act(&format!("tickets/{made}/move-out"), json!({})).await.status == 200).await;
    until(60, async || b.view().await["state"] == "ready").await;
    git(&b.repo, &["worktree", "remove", "--force", folder.to_str().expect("path")]);
    git(&b.repo, &["branch", "-D", "release/5.12"]);
    let line = o.line("checks").await;
    let text = line["text"].as_str().unwrap_or_default();
    assert!(text.starts_with("The branch release/5.12 is gone. Bring it back with git branch release/5.12 "), "{text}");
    b.act("go", json!({})).await.assert_status(409);
    assert!(!o.remote_has("release/5.12"));
    // the command of the line brings it back, although the folder is gone too
    let from = text.rsplit(' ').next().unwrap_or_default().trim_end_matches('.');
    git(&b.repo, &["branch", "release/5.12", from]);
    until(40, async || o.line("checks").await["ok"] == true).await;
    assert!(folder.join(".git").exists(), "the folder is made again");
}

#[tokio::test]
async fn test_a_finding_names_its_ticket_and_a_second_press_makes_no_other() {
    let Some(o) = Out::start("go_finding", 1, "pr", "{}").await else { return };
    let (b, t) = (&o.b, &o.b.tickets[0]);
    o.ticked().await;
    let find = async |id: &str| {
        let sql = "INSERT INTO review_finding (id, ticket_id, text, must_fix, state, by_name, at) \
                   VALUES (?, ?, 'The filter is lost', 1, 'open', 'Reviewer', '2026-01-01T00:00:00Z')";
        common::exec(&b.f.server, sql, &[json!(id), json!(t)]).await;
    };
    find("one").await;
    let press = async || b.act("fix", json!({"line": "findings"})).await;
    let made = press().await;
    made.assert_status(201);
    let made = made.json()["ticket"].as_str().expect("key").to_string();
    let held = async || b.view().await["tickets"].as_array().map_or(0, Vec::len);
    // the ticket made for it is in, and the finding is still open: the line names it and offers no other
    until(90, async || o.line("tickets").await["ok"] == true).await;
    let line = o.line("findings").await;
    assert_eq!(line["ticket"]["key"], made.as_str(), "{line}");
    assert_eq!(line["fix"], Value::Null, "{line}");
    let words = line["ticket"]["title"].as_str().unwrap_or_default();
    assert!(words.contains("still open") && words.contains(t.as_str()), "{words}");
    let again = press().await;
    again.assert_status(201);
    assert_eq!((again.json()["ticket"].as_str(), held().await), (Some(made.as_str()), 2));
    // another finding has no ticket yet, so it gets its own
    find("two").await;
    assert_eq!(o.line("findings").await["fix"], true);
    let other = press().await;
    other.assert_status(201);
    assert_ne!(other.json()["ticket"], made.as_str());
    assert_eq!(held().await, 3);
}

#[tokio::test]
async fn test_the_first_ticket_that_joins_ticks_the_checks_and_notes_stay_written() {
    let Some(o) = Out::start("go_first_slow", 2, "pr", "{}").await else { return };
    let b = &o.b;
    until(60, async || o.line("tickets").await["text"] == "1 at work").await;
    until(20, async || o.line("checks").await["ok"] == true).await;
    assert_eq!(o.line("notes").await["ok"], false, "no notes are written yet");

    // once they are written, a ticket added later does not unwrite them
    o.ticked().await;
    b.act("not-yet", json!({"text": "One more thing.", "request_key": "one"})).await.assert_status(201);
    let line = o.line("notes").await;
    assert_eq!(line["ok"], true, "{line}");
}

#[tokio::test]
async fn test_a_commit_made_while_the_pass_ran_is_named_and_holds_go_until_it_is_tried_or_gone() {
    let Some(mut o) = Out::start("go_own_commit", 1, "pr", "{}").await else { return };
    // the pass commits to the release branch, though it is told not to
    let marker = o.gh.with_file_name("committed");
    let marker = marker.to_str().expect("path");
    o.work.push_str(&format!(
        "case \"$(git branch --show-current 2>/dev/null)\" in\nrelease/5.12) [ -f '{marker}' ] || {{ \
         echo x > nobody.txt; git add nobody.txt; git -c user.email=t@t -c user.name=T commit -qm 'fix by the pass'; \
         touch '{marker}'; }}\n:;;\nesac\n"
    ));
    o.script("{}");
    let b = &o.b;
    until(90, async || o.line("last_pass").await["ok"] == false && o.line("last_pass").await["retry"] == true).await;
    let line = o.line("last_pass").await;
    assert!(line["text"].as_str().is_some_and(|text| text.contains("“fix by the pass”")), "{line}");
    b.act("seen", json!({})).await.assert_status(200);
    assert_eq!(o.before().await["ok"], false);
    b.act("go", json!({})).await.assert_status(409);
    assert!(!o.remote_has("release/5.12"), "nothing leaves");

    // taken off the branch it holds nothing; put back, it does again
    let (folder, with_it) = (o.folder(), b.tip("release/5.12"));
    git(&folder, &["reset", "-q", "--hard", "HEAD~1"]);
    until(30, async || o.line("last_pass").await["ok"] == true).await;
    git(&folder, &["reset", "-q", "--hard", &with_it]);
    assert_eq!(o.line("last_pass").await["ok"], false);

    // tried again with it in: it is checked now
    b.act("last-pass", json!({})).await.assert_status(200);
    until(90, async || o.passes().await == 2 && o.line("last_pass").await["ok"] == true).await;

    // one made by hand after a pass runs the checks again, not the pass
    std::fs::write(folder.join("hand.txt"), "x").expect("file");
    git(&folder, &["add", "hand.txt"]);
    git(&folder, &["-c", "user.email=t@t", "-c", "user.name=T", "commit", "-qm", "by hand"]);
    until(90, async || o.before().await["ok"] == true).await;
    assert_eq!(o.passes().await, 2);
}

#[tokio::test]
async fn test_the_last_pass_waits_for_the_part_of_a_usage_window_the_owner_keeps() {
    let Some(mut o) = Out::start("go_keep", 1, "pr", "{}").await else { return };
    o.work = o.work.replace("echo done", "sleep 8; echo done");
    o.script("{}");
    let b = &o.b;
    until(60, async || b.state(0).await == "at_work").await;
    // the ticket's run has begun and goes on to its end; the pass has not
    common::releases::reading(&b.f.server, 0.80, 0.1).await;
    until(60, async || o.passes().await == 1).await;
    until(20, async || o.line("last_pass").await["text"].as_str().is_some_and(|text| text.contains("you keep 25%")))
        .await;
    let sql = "SELECT count(*) FROM ai_run WHERE trigger = 'last_pass' AND started_at IS NOT NULL";
    assert_eq!(scalar(&b.f.server, sql, &[]).await, json!(0));
    common::releases::reading(&b.f.server, 0.10, 0.1).await;
    until(60, async || o.line("last_pass").await["ok"] == true).await;
}

#[tokio::test]
async fn test_a_bug_ticket_goes_to_the_team_that_worked_so_that_a_second_team_does_not_stop_the_release() {
    let bug = r#"{"bugs": [{"title": "The filter is lost on a phone"}]}"#;
    let Some(mut o) = Out::start("go_two_teams", 1, "pr", bug).await else { return };
    // the run on the ticket the pass makes commits something too
    let commit = "date +%s%N > bug.txt; git add -A; git -c user.email=t@t -c user.name=T commit -qm bug || true";
    o.work = o.work.replace("esac", &format!("ai/*) {commit}\n:;;\nesac"));
    o.script(bug);
    let b = &o.b;
    until(60, async || b.state(0).await == "in").await;
    common::runner_in(&b.f, &b.pid, &b.repo, "Second team", json!({})).await;
    until(90, async || b.view().await["tickets"].as_array().map_or(0, Vec::len) == 2).await;
    until(90, async || b.state(1).await == "in").await;
    assert_ne!(b.view().await["state"], "paused");
}

#[tokio::test]
async fn test_go_takes_no_code_of_a_ticket_that_did_not_join() {
    let Some(o) = Out::start("go_other", 2, "local", "{}").await else { return };
    let b = &o.b;
    until(90, async || o.line("tickets").await["ok"] == true).await;
    // a plain ticket's work, merged by hand into the folder of the release
    let plain = common::ticket(&b.f.c, &b.pid, "Unfinished", "todo").await;
    let branch = format!("ai/{plain}-unfinished");
    let work = b.repo.with_file_name("unfinished");
    git(&b.repo, &["worktree", "add", "-q", "-b", &branch, work.to_str().expect("path"), "main"]);
    std::fs::write(work.join("unfinished.txt"), "half").expect("file");
    git(&work, &["add", "-A"]);
    git(&work, &["-c", "user.email=t@t", "-c", "user.name=T", "commit", "-qm", "half"]);
    let folder = o.folder();
    git(&folder, &["-c", "user.email=t@t", "-c", "user.name=T", "merge", "-q", "--no-ff", "--no-edit", &branch]);
    let wanted = format!(
        "Release 5.12 also holds code of {plain} that is not in main and did not join it. Let {plain} into the release \
         or finish it first."
    );
    until(90, async || o.line("tickets").await["text"] == wanted.as_str()).await;
    assert_eq!(o.line("tickets").await["ok"], false);
    // also with everything else ticked, Go says no
    until(90, async || o.line("last_pass").await["ok"] == true).await;
    b.act("seen", json!({})).await.assert_status(200);
    let main = b.tip("main");
    let went = b.act("go", json!({})).await;
    went.assert_status(409);
    assert_eq!(b.tip("main"), main);
}
