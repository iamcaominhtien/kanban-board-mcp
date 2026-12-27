//! The clock a test moves (`KANBAN_TEST_CLOCK`): the server and the runner process read the same file, a schedule for
//! tomorrow runs when a day is let pass, and going back runs nothing again.

// Unix only: it starts shell scripts, makes files executable or links them (Windows CI only compiles the tests).
// Debug only: a release build has no test clock.
#![cfg(all(unix, debug_assertions))]

mod common;

use std::time::Duration;

use chrono::{DateTime, TimeDelta, Utc};
use common::{Fixture, id, project, scalar, start_with_clock, ticket, tmp};
use serde_json::{Value, json};
use testkit::{Options, Server, skip_unless_available};

async fn team(f: &Fixture, pid: &str) -> String {
    std::fs::write(f.claude.join(".fake-login"), "an@work.example").expect("login file");
    let repo = tmp(f).join("repo");
    std::fs::create_dir_all(&repo).expect("repo folder");
    let cli = f.bin.join("claude");
    let body = json!({"name": "Dev An", "working_dir": repo.to_string_lossy(), "cli_path": cli.to_string_lossy()});
    let r = f.c.post(&format!("/projects/{pid}/ai/teams"), body).await;
    r.assert_status(201);
    id(&r.json())
}

/// Waits until the query answers something other than null.
async fn stored(f: &Fixture, sql: &str, params: &[Value]) -> Value {
    for _ in 0..600 {
        let value = scalar(&f.server, sql, params).await;
        if !value.is_null() {
            return value;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    panic!("never stored: {sql}\n{}", f.server.output());
}

/// Asserts that the stored time is `ahead` of the real time somewhere between `from` and now, 2 seconds apart at most.
fn assert_ahead(stored: &Value, ahead: TimeDelta, from: DateTime<Utc>, what: &str) {
    let text = stored.as_str().unwrap_or_else(|| panic!("{what}: no time"));
    let at = DateTime::parse_from_rfc3339(text).unwrap_or_else(|e| panic!("{what}: {text:?}: {e}"));
    let real = at.with_timezone(&Utc) - ahead;
    let slack = TimeDelta::seconds(2);
    assert!(real >= from - slack && real <= Utc::now() + slack, "{what}: {text} is not {ahead} ahead of real time");
}

#[tokio::test]
async fn server_and_runner_store_the_same_moved_time() {
    let name = "server_and_runner_store_the_same_moved_time";
    let Some(f) = start_with_clock(name, &[("KANBAN_RUNNER", "process")]).await else { return };
    let (pid, _an) = project(&f.c).await;
    let team = team(&f, &pid).await;
    let t = ticket(&f.c, &pid, "Fix add()", "todo").await;
    f.server.clock().set_seconds(28_800);
    let from = Utc::now();
    f.c.patch(&format!("/tickets/{t}"), json!({"assignee": team})).await.assert_status(200);

    let of_run = |column: &str| format!("SELECT {column} FROM ai_run WHERE ticket_id = ?");
    let ahead = TimeDelta::hours(8);
    // the server queues the run, the runner process starts and ends it
    assert_ahead(&stored(&f, &of_run("queued_at"), &[json!(t)]).await, ahead, from, "queued_at (server)");
    assert_ahead(&stored(&f, &of_run("started_at"), &[json!(t)]).await, ahead, from, "started_at (runner)");
    assert_ahead(&stored(&f, &of_run("ended_at"), &[json!(t)]).await, ahead, from, "ended_at (runner)");
    let runner = f.c.get("/ai/runner").await.json();
    assert_eq!((&runner["mode"], &runner["alive"]), (&json!("process"), &json!(true)), "{runner}");
}

/// The server is given the database and the folder to its runner, so the runner alone cannot tell that it must not
/// move the time: a server that lacks one of the folders of its own refuses the clock for both.
#[tokio::test]
async fn a_server_that_refuses_the_clock_keeps_it_from_its_runner() {
    let name = "a_server_that_refuses_the_clock_keeps_it_from_its_runner";
    let home = tempfile::tempdir().expect("a home folder");
    let home = home.path().to_string_lossy().into_owned();
    let env = [("KANBAN_RUNNER", "process"), ("KANBAN_CONFIG_DIR", ""), ("HOME", home.as_str())];
    let Some(f) = start_with_clock(name, &env).await else { return };
    let (pid, _an) = project(&f.c).await;
    let team = team(&f, &pid).await;
    let t = ticket(&f.c, &pid, "Fix add()", "todo").await;
    f.server.clock().set_seconds(28_800);
    let from = Utc::now();
    f.c.patch(&format!("/tickets/{t}"), json!({"assignee": team})).await.assert_status(200);

    for column in ["queued_at", "started_at", "ended_at"] {
        let sql = format!("SELECT {column} FROM ai_run WHERE ticket_id = ?");
        assert_ahead(&stored(&f, &sql, &[json!(t)]).await, TimeDelta::zero(), from, column);
    }
    let runner = f.c.get("/ai/runner").await.json();
    assert_eq!((&runner["mode"], &runner["alive"]), (&json!("process"), &json!(true)), "{runner}");
}

/// Another workspace folder chosen while the board runs ends the moved time in the server and in the runner that is
/// already there.
#[tokio::test]
async fn a_clock_refused_while_running_is_refused_by_the_runner_too() {
    let name = "a_clock_refused_while_running_is_refused_by_the_runner_too";
    let Some(f) = start_with_clock(name, &[("KANBAN_RUNNER", "process")]).await else { return };
    let (pid, _an) = project(&f.c).await;
    let team = team(&f, &pid).await;
    f.server.clock().set_seconds(28_800);
    let first = ticket(&f.c, &pid, "Fix add()", "todo").await;
    let from = Utc::now();
    f.c.patch(&format!("/tickets/{first}"), json!({"assignee": team})).await.assert_status(200);
    let ended = "SELECT ended_at FROM ai_run WHERE ticket_id = ?";
    assert_ahead(&stored(&f, ended, &[json!(first)]).await, TimeDelta::hours(8), from, "the runner moved");

    let other = tmp(&f).join("other");
    f.c.patch("/workspace/settings", json!({"root_path": other.to_string_lossy()})).await.assert_status(200);
    // both look once a second
    tokio::time::sleep(Duration::from_secs(4)).await;
    let second = ticket(&f.c, &pid, "Fix sub()", "todo").await;
    let from = Utc::now();
    f.c.patch(&format!("/tickets/{second}"), json!({"assignee": team})).await.assert_status(200);
    for column in ["queued_at", "started_at", "ended_at"] {
        let sql = format!("SELECT {column} FROM ai_run WHERE ticket_id = ?");
        assert_ahead(&stored(&f, &sql, &[json!(second)]).await, TimeDelta::zero(), from, column);
    }
}

/// The runner stays on the database it was started with and cannot see that the server opened another one: the server
/// tells it, also when it is still starting. Each says so in its log.
#[tokio::test]
async fn another_data_folder_ends_the_moved_time_of_the_runner_too() {
    let name = "another_data_folder_ends_the_moved_time_of_the_runner_too";
    let home = tempfile::tempdir().expect("a home folder");
    let home_text = home.path().to_string_lossy().into_owned();
    let env = [("KANBAN_RUNNER", "process"), ("HOME", home_text.as_str())];
    let Some(f) = start_with_clock(name, &env).await else { return };
    f.server.clock().set_seconds(28_800);
    let has = |what: &str| {
        let files = std::fs::read_dir(f.server.log_dir()).expect("log folder").flatten();
        files.into_iter().any(|file| std::fs::read_to_string(file.path()).unwrap_or_default().contains(what))
    };
    for _ in 0..100 {
        if f.c.get("/ai/runner").await.json()["alive"] == json!(true) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    let (server, runner) = ("the board opened its database again", "another process of the board refused it");
    assert!(!has(server) && !has(runner));
    let folder = home.path().join("moved");
    f.c.post("/settings/data-path", json!({"path": folder.to_string_lossy()})).await.assert_status(200);
    assert!(has(server), "{}", f.server.output());
    for _ in 0..50 {
        if has(runner) {
            return;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    panic!("the runner kept the moved time\n{}", f.server.output());
}

async fn runs(f: &Fixture, ticket_id: &str) -> usize {
    let r = f.c.get(&format!("/tickets/{ticket_id}/ai/runs")).await;
    r.assert_status(200);
    let body = r.json();
    body.as_array().or_else(|| body["runs"].as_array()).unwrap_or_else(|| panic!("no runs in {body}")).len()
}

#[tokio::test]
async fn a_schedule_for_tomorrow_runs_once_and_going_back_runs_nothing_again() {
    let name = "a_schedule_for_tomorrow_runs_once";
    let Some(f) = start_with_clock(name, &[]).await else { return };
    let (pid, _an) = project(&f.c).await;
    let team = team(&f, &pid).await;
    let t = ticket(&f.c, &pid, "Fix add()", "todo").await;
    let run_at = (Utc::now() + TimeDelta::hours(23)).to_rfc3339();
    let schedule = json!({"ticket_id": t, "member_id": team, "kind": "once", "run_at": run_at, "tz": "UTC",
                          "instruction": "say hello"});
    f.c.post(&format!("/projects/{pid}/ai/schedules"), schedule).await.assert_status(201);
    tokio::time::sleep(Duration::from_secs(2)).await;
    assert_eq!(runs(&f, &t).await, 0, "not due yet");

    let from = Utc::now();
    f.server.clock().forward(24);
    let ended = stored(&f, "SELECT ended_at FROM ai_run WHERE ticket_id = ?", &[json!(t)]).await;
    assert_ahead(&ended, TimeDelta::hours(24), from, "ended_at");

    for seconds in [0, 86_400] {
        f.server.clock().set_seconds(seconds);
        // the loops look at least once a second
        tokio::time::sleep(Duration::from_secs(3)).await;
        assert_eq!(runs(&f, &t).await, 1, "with {seconds} on the clock");
    }
}

/// The `created_at` of a ticket made now on `server`.
async fn made_at(server: &Server, pid: &str) -> Value {
    let r = server.client().post(&format!("/projects/{pid}/tickets"), json!({"title": "t"})).await;
    r.assert_status(201);
    r.json()["created_at"].clone()
}

#[tokio::test]
async fn each_server_has_its_own_clock_and_a_bad_file_adds_nothing() {
    if !skip_unless_available("each_server_has_its_own_clock") {
        return;
    }
    // in the server's own process: a runner beside it would log its own line about the bad file
    let env = vec![("KANBAN_RUNNER".to_string(), "inprocess".to_string())];
    let options = Options { env, clock: true, ..Options::default() };
    let (a, b) = (Server::start_with(options.clone()).await, Server::start_with(options).await);
    let (pid_a, _) = project(&a.client()).await;
    let (pid_b, _) = project(&b.client()).await;
    let from = Utc::now();
    a.clock().forward(12);
    a.clock().forward(12);
    assert_ahead(&made_at(&a, &pid_a).await, TimeDelta::hours(24), from, "A moved");
    assert_ahead(&made_at(&b, &pid_b).await, TimeDelta::zero(), from, "B did not");

    // `echo 60 > clock` empties the file first: until the new number is there, the last one stays
    std::fs::write(a.clock().path(), "").expect("empty the clock file");
    assert_ahead(&made_at(&a, &pid_a).await, TimeDelta::hours(24), from, "an empty clock file");
    for bad in [Some("tomorrow"), None] {
        match bad {
            Some(text) => std::fs::write(a.clock().path(), text).expect("write the clock file"),
            None => std::fs::remove_file(a.clock().path()).expect("remove the clock file"),
        }
        assert_ahead(&made_at(&a, &pid_a).await, TimeDelta::zero(), from, "a bad clock file");
        assert_ahead(&made_at(&a, &pid_a).await, TimeDelta::zero(), from, "a bad clock file");
    }
    let log: String = std::fs::read_dir(a.log_dir())
        .expect("the log folder")
        .flatten()
        .map(|entry| std::fs::read_to_string(entry.path()).unwrap_or_default())
        .collect();
    assert_eq!(log.matches("holds no whole number of seconds").count(), 1, "one line for one bad spell:\n{log}");
}
