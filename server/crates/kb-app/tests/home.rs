//! `GET /api/home`: the one answer the Home screen is drawn from, over HTTP on a seeded board.
#![allow(dead_code)]

mod common;

use std::collections::{BTreeMap, BTreeSet};
use std::time::{Duration, Instant};

use chrono::{Local, Utc};
use serde_json::{Map, Value, json};
use sqlx::sqlite::{SqliteArguments, SqliteConnectOptions};
use sqlx::{Arguments, ConnectOptions, Connection, SqliteConnection};
use testkit::{Client, Options, Server, skip_unless_available};

/// A server with stand-ins for `claude` and `gh` first on its `PATH`, so that nothing real can be started.
struct Home {
    server: Server,
    c: Client,
    _bin: tempfile::TempDir,
}

fn stand_ins() -> tempfile::TempDir {
    let bin = tempfile::tempdir().expect("a folder for the stand-ins");
    for name in ["claude", "gh"] {
        let path = bin.path().join(name);
        std::fs::write(&path, "#!/bin/sh\nexit 1\n").expect("write a stand-in");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).expect("make it runnable");
        }
    }
    bin
}

async fn start() -> Home {
    start_with_env(Vec::new()).await
}

async fn start_with_env(mut env: Vec<(String, String)>) -> Home {
    let bin = stand_ins();
    let inherited = std::env::var_os("PATH").unwrap_or_default();
    let path = std::env::join_paths(std::iter::once(bin.path().to_path_buf()).chain(std::env::split_paths(&inherited)))
        .expect("a PATH");
    env.push(("PATH".to_string(), path.to_string_lossy().into_owned()));
    let server = Server::start_with(Options { env, ..Options::default() }).await;
    let c = server.client();
    Home { server, c, _bin: bin }
}

/// A moment `ago` before now, as the board stores one.
fn before(ago: chrono::Duration) -> String {
    (Utc::now() - ago).format("%Y-%m-%dT%H:%M:%S%.6f+00:00").to_string()
}

fn minutes(n: i64) -> String {
    before(chrono::Duration::minutes(n))
}

fn days(n: i64) -> String {
    before(chrono::Duration::days(n))
}

fn date(days_from_today: i64) -> String {
    (Local::now() + chrono::Duration::days(days_from_today)).format("%Y-%m-%d").to_string()
}

/// `base` with the fields of `over` put in.
fn with(mut base: Value, over: Value) -> Value {
    let fields = base.as_object_mut().expect("an object");
    for (name, value) in over.as_object().expect("an object") {
        fields.insert(name.clone(), value.clone());
    }
    base
}

impl Home {
    async fn db(&self) -> SqliteConnection {
        SqliteConnectOptions::new()
            .filename(self.server.db_path())
            .busy_timeout(Duration::from_secs(10))
            .foreign_keys(false)
            .disable_statement_logging()
            .connect()
            .await
            .expect("open the server's database")
    }

    /// Add rows to `table`, one per object: its keys are the columns.
    async fn add(&self, table: &str, rows: Vec<Value>) {
        let mut db = self.db().await;
        let mut all = db.begin().await.expect("begin");
        for row in rows {
            let row: &Map<String, Value> = row.as_object().expect("a row");
            let columns: Vec<String> = row.keys().map(|k| format!("\"{k}\"")).collect();
            let marks = vec!["?"; row.len()].join(",");
            let statement = format!("INSERT INTO \"{table}\" ({}) VALUES ({marks})", columns.join(","));
            let mut args = SqliteArguments::default();
            for value in row.values() {
                let added = match value {
                    Value::Null => args.add(None::<String>),
                    Value::Bool(b) => args.add(*b),
                    Value::Number(n) => args.add(n.as_i64().expect("a whole number")),
                    Value::String(s) => args.add(s.clone()),
                    other => args.add(other.to_string()),
                };
                added.expect("bind a value");
            }
            sqlx::query_with(sqlx::AssertSqlSafe(statement), args)
                .execute(&mut *all)
                .await
                .unwrap_or_else(|e| panic!("add to {table}: {e}"));
        }
        all.commit().await.expect("commit");
        db.close().await.expect("close");
    }

    async fn run(&self, statement: &'static str) {
        let mut db = self.db().await;
        sqlx::query(statement).execute(&mut db).await.expect(statement);
        db.close().await.expect("close");
    }

    async fn projects(&self, projects: &[(&str, &str, &str)]) {
        let rows = projects.iter().map(|(id, name, prefix)| {
            json!({"id": id, "name": name, "prefix": prefix, "color": "#4A48B8", "ticket_counter": 900})
        });
        self.add("project", rows.collect()).await;
    }

    async fn members(&self, members: &[(&str, &str, &str, &str)]) {
        let rows = members.iter().map(|(id, project, name, kind)| {
            json!({"id": id, "project_id": project, "name": name, "color": "#2E6F40", "kind": kind,
                   "created_at": days(30)})
        });
        self.add("member", rows.collect()).await;
    }

    /// One request; `actor` empty is the board's own user.
    async fn home(&self, actor: &str, query: &str) -> Value {
        let c = if actor.is_empty() { self.server.client() } else { self.server.client().header("X-Actor", actor) };
        let reply = c.get(&format!("/api/home?{query}")).await;
        reply.assert_status(200);
        reply.json()
    }
}

/// A ticket row in `todo`, changed an hour ago, with `over` put in.
fn ticket(id: &str, project: &str, over: Value) -> Value {
    let base = json!({"id": id, "project_id": project, "title": format!("Title of {id}"), "description": "",
        "type": "task", "status": "todo", "priority": "medium", "tags": "[]", "comments": "[]",
        "acceptance_criteria": "[]", "activity_log": "[]", "work_log": "[]", "test_cases": "[]",
        "sub_tasks": "[]", "blocked_by": "[]", "pending": false, "created_at": days(20), "updated_at": minutes(60)});
    with(base, over)
}

/// A team run row that is running since 30 minutes, with `over` put in.
fn run(id: &str, key: &str, over: Value) -> Value {
    let base = json!({"id": id, "project_id": "p1", "kind": "team", "ticket_id": key, "member_id": "team1",
        "number": 1, "mode": "work", "trigger": "assign", "state": "running", "started_by": "user",
        "instruction": "", "queued_at": minutes(31), "started_at": minutes(30), "report": "{}", "files": "[]",
        "tokens_in": 0, "tokens_out": 0, "cost_usd": 0, "metered": false, "paused": false, "restarts": "[]",
        "retries": "[]", "steps_count": 0, "live": false, "depth": 0});
    with(base, over)
}

fn step(run: &str, seq: i64, title: &str, ago: i64) -> Value {
    json!({"run_id": run, "seq": seq, "at": minutes(ago), "kind": "command", "title": title, "detail": "{}"})
}

fn question(id: &str, key: Value, run: Value, project: &str) -> Value {
    json!({"id": id, "project_id": project, "ticket_id": key, "run_id": run,
        "asker": {"kind": "team", "team": "Frontend team", "role": "pm"}, "level": "stops",
        "text": "Keep the filter state in the URL?", "options": [
            {"key": "url", "label": "In the URL", "cost": "Longer links.", "suggested": true}],
        "reversible": true, "state": "open", "asked_at": minutes(5), "default_at": before(chrono::Duration::days(-1))})
}

fn moved(to: &str, actor: &str, at: String) -> Value {
    json!([{"field": "status", "from": "in-progress", "to": to, "actor": actor, "at": at}])
}

fn checklist(done: usize, total: usize) -> Value {
    let items: Vec<Value> = (0..total).map(|n| json!({"id": n, "text": "x", "done": n < done})).collect();
    Value::String(Value::Array(items).to_string())
}

/// A board on which every list of the answer has something, seen by `Minh Le`.
async fn seeded() -> Home {
    let h = start().await;
    h.projects(&[("p1", "Kanban Redesign", "KAN"), ("p2", "Cửa hàng trực tuyến", "SHP"), ("p3", "Notes", "NOT")]).await;
    h.members(&[
        ("me", "p1", "Minh Le", "human"),
        ("hamy", "p1", "Ha My", "human"),
        ("an", "p1", "An Nguyen", "human"),
        ("team1", "p1", "Frontend team", "ai"),
        ("me2", "p2", "Minh Le", "human"),
        ("tran", "p2", "Tran Vu", "human"),
    ])
    .await;
    h.add(
        "ai_team",
        vec![json!({"id": "team1", "project_id": "p1", "provider": "claude-code", "connection": "local",
            "description": "", "persona": "", "config": "{}", "permission_mode": "bypass", "max_parallel": 2,
            "scope": "assigned", "paused": false, "health": "unknown", "created_at": days(30),
            "updated_at": days(30)})],
    )
    .await;
    h.add(
        "ticket",
        vec![
            ticket("KAN-1", "p1", json!({"status": "backlog", "assignee": "an", "updated_at": days(3)})),
            ticket("KAN-2", "p1", json!({"status": "backlog", "assignee": "an", "updated_at": days(10)})),
            ticket("KAN-3", "p1", json!({"priority": "high", "assignee": "hamy", "updated_at": days(2)})),
            ticket("KAN-4", "p1", json!({"priority": "critical", "blocked_by": "[\"KAN-3\"]"})),
            ticket("KAN-5", "p1", json!({"priority": "low", "assignee": "me", "due_date": date(-2)})),
            ticket(
                "KAN-10",
                "p1",
                json!({"status": "in-progress", "sub_tasks": checklist(3, 5),
                "assignee": "team1", "updated_at": days(9)}),
            ),
            ticket("KAN-11", "p1", json!({"status": "in-progress", "sub_tasks": checklist(2, 6)})),
            ticket("KAN-12", "p1", json!({"status": "in-progress", "assignee": "team1"})),
            ticket("KAN-13", "p1", json!({"status": "in-progress", "assignee": "team1"})),
            ticket("KAN-14", "p1", json!({"status": "in-progress"})),
            ticket("KAN-15", "p1", json!({"status": "in-progress", "parent_id": "KAN-14"})),
            ticket("KAN-16", "p1", json!({"parent_id": "KAN-14"})),
            ticket(
                "KAN-20",
                "p1",
                json!({"status": "review", "assignee": "an", "review_requested_from": "me",
                "acceptance_criteria": checklist(4, 4), "activity_log": moved("review", "An Nguyen", minutes(90)),
                "updated_at": days(9)}),
            ),
            ticket(
                "KAN-21",
                "p1",
                json!({"status": "review", "assignee": "hamy", "review_requested_from": "hamy",
                "acceptance_criteria": checklist(3, 4)}),
            ),
            ticket("KAN-30", "p1", json!({"status": "done", "activity_log": moved("done", "Minh Le", minutes(1))})),
            ticket(
                "KAN-31",
                "p1",
                json!({"status": "done", "activity_log": moved("done", "Minh Le", days(2)),
                "updated_at": days(2)}),
            ),
            ticket("KAN-40", "p1", json!({"type": "release", "title": "Filters that stay", "status": "todo"})),
            ticket("SHP-1", "p2", json!({"status": "in-progress", "assignee": "tran", "updated_at": days(3)})),
            ticket("SHP-2", "p2", json!({"status": "in-progress", "assignee": "tran", "updated_at": days(2)})),
            ticket("SHP-3", "p2", json!({"status": "in-progress", "assignee": "tran"})),
        ],
    )
    .await;
    h.add(
        "ai_run",
        vec![
            run("r10", "KAN-10", json!({"state": "needs_input"})),
            run("r11", "KAN-11", json!({"context_used": 84, "context_window": 100})),
            run("r12", "KAN-12", json!({"started_at": minutes(50), "queued_at": minutes(51)})),
            run(
                "r13",
                "KAN-13",
                json!({"state": "failed", "ended_at": minutes(20),
                "ended_reason": "The tests failed.\nSee the log."}),
            ),
            run("r15", "KAN-15", json!({})),
        ],
    )
    .await;
    h.add(
        "ai_run_agent",
        vec![
            json!({"id": "a1", "run_id": "r11", "agent_type": "frontend", "started_at": minutes(20),
                "ended_at": minutes(10), "steps_count": 0}),
            json!({"id": "a2", "run_id": "r11", "agent_type": "qa", "started_at": minutes(9), "steps_count": 0}),
        ],
    )
    .await;
    h.add("ai_run_step", vec![step("r11", 1, "Running cargo test", 1), step("r12", 1, "Read the code", 40)]).await;
    h.add("ai_question", vec![question("q1", json!("KAN-10"), json!("r10"), "p1")]).await;
    h.add(
        "mcp_client",
        vec![json!({"id": "c1", "client_name": "claude-code", "label": "Your Claude Code", "first_seen": minutes(4),
            "last_seen": minutes(1), "ticket_id": "KAN-14", "project_id": "p1", "last_action": "comment"})],
    )
    .await;
    h.add(
        "ai_watched_pr",
        vec![("KAN-11", 212, "red"), ("KAN-10", 214, "pending"), ("KAN-30", 209, "green"), ("KAN-12", 7, "none")]
            .into_iter()
            .map(|(key, number, ci)| {
                json!({"ticket_id": key, "project_id": "p1", "number": number, "branch": "b", "repo": "o/r",
                    "url": format!("https://github.com/o/r/pull/{number}"), "state": "open", "ci": ci,
                    "seen_comments": "[]", "pending_comments": "[]"})
            })
            .collect(),
    )
    .await;
    h.add(
        "release",
        vec![json!({"ticket_id": "KAN-40", "project_id": "p1", "version": "5.12", "branch": "release/5.12",
            "base_branch": "main", "state": "paused", "pause_reason": "", "created_at": days(3)})],
    )
    .await;
    let places = ["in", "in", "checking", "waiting", "set_aside", "moved_out"];
    let keys = ["KAN-30", "KAN-31", "KAN-11", "KAN-3", "KAN-13", "KAN-2"];
    h.add(
        "release_ticket",
        places
            .iter()
            .zip(keys)
            .enumerate()
            .map(|(n, (state, key))| {
                json!({"id": format!("KAN-40:{key}"), "release_id": "KAN-40", "ticket_id": key, "position": n,
                    "state": state, "attempts": 0, "reason": ""})
            })
            .collect(),
    )
    .await;
    // the account is held, so that the run that waits stays in the queue
    h.add(
        "ai_account_state",
        vec![json!({"key": "local", "max_parallel": 2, "move_urgent": false, "keep_five_hour": 25, "keep_week": 10,
            "five_hour_used": "0.62", "five_hour_resets_at": before(chrono::Duration::hours(-2)),
            "seven_day_used": "0.41", "seven_day_resets_at": before(chrono::Duration::days(-3)),
            "held_until": before(chrono::Duration::hours(-2)), "updated_at": minutes(1)})],
    )
    .await;
    h.add("ai_run", vec![run("r3", "KAN-3", json!({"state": "queued", "started_at": null}))]).await;
    h
}

fn column<'a>(body: &'a Value, status: &str) -> &'a Value {
    body["columns"].as_array().expect("columns").iter().find(|c| c["status"] == status).expect("the column")
}

fn keys_of(list: &Value) -> Vec<&str> {
    list.as_array().expect("a list").iter().filter_map(|row| row["key"].as_str()).collect()
}

fn card<'a>(body: &'a Value, key: &str) -> &'a Value {
    body["columns"]
        .as_array()
        .expect("columns")
        .iter()
        .flat_map(|c| c["tickets"].as_array().expect("tickets"))
        .find(|t| t["key"] == key)
        .unwrap_or_else(|| panic!("no card {key}"))
}

/// Every key of `value` by its path, with the JSON types found there; a list adds `[]` to the path.
fn shape(value: &Value, path: &str, out: &mut BTreeMap<String, BTreeSet<&'static str>>) {
    let kind = match value {
        Value::Null => "null",
        Value::Bool(_) => "bool",
        Value::Number(_) => "number",
        Value::String(_) => "string",
        Value::Array(items) => {
            for item in items {
                shape(item, &format!("{path}[]"), out);
            }
            "list"
        }
        Value::Object(fields) => {
            for (name, item) in fields {
                shape(item, &format!("{path}.{name}"), out);
            }
            "object"
        }
    };
    out.entry(path.to_string()).or_default().insert(kind);
}

#[tokio::test]
async fn resting_teams_are_the_ai_teams_of_the_project_with_no_run_by_name() {
    if !skip_unless_available("resting_teams_are_the_ai_teams_of_the_project_with_no_run_by_name") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "Kanban Redesign", "KAN"), ("p2", "Notes", "NOT")]).await;
    h.members(&[
        ("busy", "p1", "Frontend team", "ai"),
        ("done", "p1", "docs team", "ai"),
        ("new", "p1", "Design team", "ai"),
        ("me", "p1", "Minh Le", "human"),
        ("far", "p2", "Data team", "ai"),
    ])
    .await;
    h.add(
        "ai_run",
        vec![
            run("r1", "KAN-1", json!({"member_id": "busy"})),
            run("r2", "KAN-2", json!({"member_id": "done", "state": "done", "number": 2, "ended_at": minutes(1)})),
        ],
    )
    .await;

    let answer = h.home("", "project=p1&days=7").await;

    assert_eq!(
        answer["resting_teams"],
        json!([
            {"id": "new", "name": "Design team", "color": "#2E6F40"},
            {"id": "done", "name": "docs team", "color": "#2E6F40"},
        ])
    );
}

#[tokio::test]
async fn the_answer_has_the_keys_of_the_sample() {
    if !skip_unless_available("the_answer_has_the_keys_of_the_sample") {
        return;
    }
    let h = seeded().await;
    let body = h.home("Minh Le", &format!("project=p1&since={}", "2020-01-01T00:00:00Z")).await;
    let mut sample = BTreeMap::new();
    for name in ["home-snapshot.json", "home-snapshot-60.json"] {
        let path = format!("{}/../../../design/home/{name}", env!("CARGO_MANIFEST_DIR"));
        let text = std::fs::read_to_string(path).expect("the sample");
        shape(&serde_json::from_str(&text).expect("JSON"), "", &mut sample);
    }
    let mut answer = BTreeMap::new();
    shape(&body, "", &mut answer);
    // A second team rests, so that the list of resting teams has a row to compare. Added only now: with two teams
    // "next up" names none. Another `since`, so that the stored answer is not given again.
    h.members(&[("team9", "p1", "Docs team", "ai")]).await;
    let rested = h.home("Minh Le", "project=p1&since=2020-01-02T00:00:00Z").await;
    shape(&rested, "", &mut answer);

    let missing: Vec<&String> = sample.keys().filter(|path| !answer.contains_key(*path)).collect();
    assert!(missing.is_empty(), "in the sample and not in the answer (an empty list?): {missing:#?}\n{body:#}");
    // `questions` are the rows of `GET /questions` unchanged, which say more than the sample keeps of them
    let extra: Vec<&String> =
        answer.keys().filter(|path| !sample.contains_key(*path) && !path.starts_with(".questions[]")).collect();
    assert!(extra.is_empty(), "in the answer and not in the sample: {extra:#?}");
    for (path, kinds) in &sample {
        let own = &answer[path];
        // a field that is only `null` in the samples (`parent`) says nothing about its type
        let other: Vec<&&str> = own.iter().filter(|kind| !kinds.contains(**kind) && **kind != "null").collect();
        if kinds.iter().all(|kind| *kind == "null") {
            continue;
        }
        assert!(other.is_empty(), "{path} is {own:?}, the sample has {kinds:?}");
    }
}

#[tokio::test]
async fn an_empty_board_gets_every_key_and_a_tag_that_answers_304() {
    if !skip_unless_available("an_empty_board_gets_every_key_and_a_tag_that_answers_304") {
        return;
    }
    let h = start().await;
    let first = h.c.get("/api/home").await;
    first.assert_status(200);
    let body = first.json();
    for list in [
        "projects",
        "columns",
        "questions",
        "reviews",
        "overdue",
        "waiting_on",
        "queue",
        "pulls",
        "recent",
        "people",
        "context",
        "ready_to_close",
        "usage",
    ] {
        assert_eq!(body[list], json!([]), "{list}");
    }
    for null in ["project", "next_up", "release", "away"] {
        assert!(body[null].is_null() && body.as_object().unwrap().contains_key(null), "{null}");
    }
    assert_eq!((&body["days"], &body["done_today"]), (&json!(7), &json!(0)));
    assert_eq!(body["board_ai"], json!({"ready": false, "account": null}));

    let tag = first.headers["etag"].to_str().expect("a tag").to_string();
    let again = h.c.request("GET", "/api/home", &[("If-None-Match", &tag)], None).await;
    again.assert_status(304);
    assert!(again.text().is_empty());
    assert_eq!(again.headers["etag"].to_str().ok(), Some(tag.as_str()));
    // the time of asking is no change
    tokio::time::sleep(Duration::from_millis(1100)).await;
    h.c.request("GET", "/api/home", &[("If-None-Match", &tag)], None).await.assert_status(304);
    h.c.request("GET", "/api/home", &[("If-None-Match", "\"wrong\"")], None).await.assert_status(200);
}

#[tokio::test]
async fn the_same_question_within_a_second_gets_the_stored_answer_until_the_board_announces_a_change() {
    if !skip_unless_available("the_same_question_within_a_second_gets_the_stored_answer") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "One", "ONE")]).await;
    h.add("ticket", vec![ticket("ONE-1", "p1", json!({}))]).await;
    let first = h.home("", "").await;
    // written past the server: nothing is announced
    h.run("UPDATE ticket SET title = 'Written behind the back'").await;
    let second = h.home("", "").await;
    assert_eq!(second, first, "the stored answer, the time in it too");
    // another question is not answered from it
    assert_eq!(column(&h.home("", "days=30").await, "todo")["tickets"][0]["title"], "Written behind the back");
    // a change through the board drops it at once
    h.c.patch("/tickets/ONE-1", json!({"title": "Renamed"})).await.assert_status(200);
    assert_eq!(column(&h.home("", "").await, "todo")["tickets"][0]["title"], "Renamed");
}

#[tokio::test]
async fn days_all_shows_every_ticket_however_old() {
    if !skip_unless_available("days_all_shows_every_ticket_however_old") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "One", "ONE")]).await;
    h.add("ticket", vec![ticket("ONE-1", "p1", json!({"updated_at": days(400)}))]).await;
    let ninety = h.home("", "days=90").await;
    assert_eq!(column(&ninety, "todo")["total"], 0);
    let all = h.home("", "days=all").await;
    assert_eq!(keys_of(&column(&all, "todo")["tickets"]), ["ONE-1"]);
    assert_eq!(all["days"], "all");
    // the counts by day stay as long as the longest period that has a number
    assert_eq!(all["tokens_by_day"].as_array().map(Vec::len), Some(90));
}

#[tokio::test]
async fn a_wrong_query_is_named_in_the_error() {
    if !skip_unless_available("a_wrong_query_is_named_in_the_error") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "First", "ONE"), ("p2", "Second", "TWO")]).await;
    h.add("ticket", vec![ticket("ONE-1", "p1", json!({"status": "done"})), ticket("TWO-1", "p2", json!({}))]).await;
    for (query, field) in [
        ("days=0", "days"),
        ("days=91", "days"),
        ("days=-1", "days"),
        ("days=abc", "days"),
        ("days=7.5", "days"),
        ("since=yesterday", "since"),
    ] {
        let reply = h.c.get(&format!("/api/home?{query}")).await;
        reply.assert_status(422);
        assert_eq!(reply.detail()[0]["loc"], json!(["query", field]), "{query}");
    }
    let unknown = h.c.get("/api/home?project=nope").await;
    unknown.assert_status(404);
    assert_eq!(unknown.detail(), json!("Project not found"));
    for days in [1, 90] {
        assert_eq!(h.home("", &format!("days={days}")).await["days"], days);
    }
    // the first project has nothing open
    assert_eq!(h.home("", "").await["project"]["id"], "p2");
    assert_eq!(h.home("", "project=p1").await["project"]["id"], "p1");
    h.c.post("/api/home", json!({})).await.assert_status(405);
}

#[tokio::test]
async fn a_column_holds_what_changed_runs_or_waits_and_counts_all_before_the_cut() {
    if !skip_unless_available("a_column_holds_what_changed_runs_or_waits") {
        return;
    }
    let h = seeded().await;
    // the server moves the seeded release out of To do a few seconds after it starts: done here, so that the count of
    // that column does not depend on how fast the test runs
    h.run("UPDATE ticket SET status = 'in-progress' WHERE id = 'KAN-40'").await;
    let body = h.home("Minh Le", "project=p1").await;
    // KAN-2 has not changed for ten days
    assert_eq!(keys_of(&column(&body, "backlog")["tickets"]), ["KAN-1"]);
    assert_eq!(column(&body, "backlog")["total"], 1);
    assert_eq!(column(&h.home("Minh Le", "project=p1&days=30").await, "backlog")["total"], 2);
    // children: the one with a run, not the idle one
    assert_eq!(card(&body, "KAN-15")["parent"], "KAN-14");
    assert!(!keys_of(&column(&body, "todo")["tickets"]).contains(&"KAN-16"));
    // a review asked of you stays however old
    assert_eq!(card(&body, "KAN-20")["why"], "review");

    let many = (100..175).map(|n| ticket(&format!("KAN-{n}"), "p1", json!({}))).collect();
    h.add("ticket", many).await;
    let oldest = ticket("KAN-200", "p1", json!({"updated_at": days(6)}));
    h.add("ticket", vec![oldest]).await;
    h.add("ai_question", vec![question("q2", json!("KAN-200"), Value::Null, "p1")]).await;
    let body = h.home("Minh Le", "project=p1&days=8").await;
    let todo = column(&body, "todo");
    // 75 new, the one that waits, KAN-3, KAN-4 and KAN-5
    assert_eq!(todo["total"], 79);
    assert_eq!(todo["tickets"].as_array().unwrap().len(), 60);
    assert_eq!(todo["tickets"][0]["key"], "KAN-200", "what waits comes first however old");
}

#[tokio::test]
async fn cards_say_why_and_come_in_that_order() {
    if !skip_unless_available("cards_say_why_and_come_in_that_order") {
        return;
    }
    let h = seeded().await;
    let body = h.home("Minh Le", "project=p1").await;
    let doing = column(&body, "in-progress");
    let why: Vec<(&str, &str)> = doing["tickets"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| (t["key"].as_str().unwrap(), t["why"].as_str().unwrap()))
        .collect();
    assert_eq!(why.first(), Some(&("KAN-10", "waits")));
    assert_eq!(why.last(), Some(&("KAN-13", "failed")));
    let places: BTreeMap<&str, &str> = why.iter().copied().collect();
    assert_eq!(places["KAN-11"], "running");
    assert_eq!(places["KAN-12"], "quiet", "no step for 40 minutes");
    assert_eq!(places["KAN-14"], "running", "a session from outside is at it");
    assert_eq!(card(&body, "KAN-30")["why"], "changed");
    // somebody else is asked
    assert_eq!(card(&body, "KAN-21")["why"], "changed");

    h.run("UPDATE ai_run_step SET at = datetime('now', '-24 minutes') || '+00:00' WHERE run_id = 'r12'").await;
    h.run("UPDATE ai_run SET stop_code = 'rate_limited' WHERE id = 'r13'").await;
    tokio::time::sleep(Duration::from_millis(1100)).await;
    let body = h.home("Minh Le", "project=p1").await;
    assert_eq!(card(&body, "KAN-12")["why"], "running");
    assert_eq!(card(&body, "KAN-13")["why"], "changed", "the usage limit is no failure");
}

#[tokio::test]
async fn a_card_says_who_works_on_it_and_how_far_it_is() {
    if !skip_unless_available("a_card_says_who_works_on_it_and_how_far_it_is") {
        return;
    }
    let h = seeded().await;
    let body = h.home("Minh Le", "project=p1").await;
    let asks = card(&body, "KAN-10");
    assert_eq!((&asks["tasks_done"], &asks["tasks_total"]), (&json!(3), &json!(5)));
    assert_eq!(
        asks["worker"],
        json!({"kind": "team", "name": "Frontend team", "color": "#2E6F40",
        "role": "lead", "state": "ask"})
    );
    assert_eq!(
        (&asks["note"], &asks["run_id"], &asks["person"]),
        (&json!("Waits for your answer"), &json!("r10"), &Value::Null)
    );
    let works = card(&body, "KAN-11");
    assert_eq!((&works["worker"]["role"], &works["worker"]["state"]), (&json!("qa"), &json!("work")));
    assert_eq!(works["note"], "Running cargo test");
    assert!(works["started_at"].as_str().unwrap().ends_with('Z') && works["last_step_at"].is_string());
    assert_eq!(card(&body, "KAN-12")["note"], "No step for 25 min");
    let stuck = card(&body, "KAN-13");
    assert_eq!((&stuck["worker"]["state"], &stuck["note"]), (&json!("stuck"), &json!("The tests failed.")));
    let outside = card(&body, "KAN-14");
    assert_eq!(
        outside["worker"],
        json!({"kind": "outside", "name": "Your Claude Code", "color": null,
        "role": "guest", "state": "work"})
    );
    assert_eq!((&outside["note"], &outside["run_id"]), (&json!("Wrote a comment"), &Value::Null));
    let person = card(&body, "KAN-1");
    assert_eq!(person["person"], json!({"name": "An Nguyen", "initials": "AN"}));
    assert!(person["worker"].is_null() && person["run_id"].is_null());
    assert_eq!((&person["tasks_done"], &person["tasks_total"]), (&json!(0), &json!(0)));
}

#[tokio::test]
async fn the_lists_beside_the_board_follow_their_rules() {
    if !skip_unless_available("the_lists_beside_the_board_follow_their_rules") {
        return;
    }
    let h = seeded().await;
    let body = h.home("Minh Le", "project=p1&since=2020-01-01T00:00:00Z").await;
    let rows = h.server.client().header("X-Actor", "Minh Le").get("/questions?state=open").await.json();
    assert_eq!(body["questions"].as_array().unwrap().len(), rows.as_array().unwrap().len());
    assert_eq!(body["questions"][0]["text"], rows[0]["text"]);
    assert_eq!(keys_of(&body["reviews"]), ["KAN-20"]);
    assert_eq!(body["reviews"][0]["by"], "An Nguyen");
    assert_eq!(keys_of(&body["waiting_on"]), ["SHP-1", "SHP-2"]);
    assert_eq!(body["waiting_on"][0]["person"], "Tran Vu");
    assert_eq!(body["overdue"], json!([{"key": "KAN-5", "title": "Title of KAN-5", "due": date(-2)}]));
    assert_eq!(body["next_up"]["key"], "KAN-16", "KAN-4 is more urgent and blocked, KAN-3 has a run waiting its turn");
    // a person has it, so a run would go to the project's only team
    assert_eq!(body["next_up"]["team"], json!({"id": "team1", "name": "Frontend team", "paused": false}));
    assert_eq!(body["next_up"]["teams"], 1);
    assert_eq!(
        body["ready_to_close"],
        json!([{"key": "KAN-20", "title": "Title of KAN-20", "criteria_done": 4,
        "criteria_total": 4, "tests_pass": false}])
    );
    assert_eq!(body["done_today"], 1);
    // in progress first, else the open one changed last; the newest first
    assert_eq!(keys_of(&body["people"]), ["SHP-3", "KAN-21", "KAN-1"]);
    assert_eq!(body["context"], json!([{"key": "KAN-11", "percent": 84}]));
    let pulls: Vec<(i64, &str)> = body["pulls"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| (p["number"].as_i64().unwrap(), p["state"].as_str().unwrap()))
        .collect();
    assert_eq!(pulls, [(214, "running"), (212, "failed"), (209, "passed")]);
    assert_eq!(body["away"]["questions"], 1);
    assert_eq!(body["away"]["failed_runs"], 1);
    assert_eq!(body["away"]["moved"], 3);
    assert!(h.home("Minh Le", "project=p1").await["away"].is_null());
    let recent = body["recent"].as_array().unwrap();
    let texts: Vec<&str> = recent.iter().filter_map(|r| r["text"].as_str()).collect();
    assert!(texts.contains(&"Minh Le moved KAN-30 to Done"), "{texts:?}");
    assert!(texts.contains(&"An Nguyen asks for your review"), "{texts:?}");
    assert!(texts.contains(&"Frontend team: Running cargo test"), "{texts:?}");
    assert_eq!(body["board_ai"], json!({"ready": true, "account": "This computer's own Claude login"}));

    // a check where every command passed, then a newer one where one failed
    let check = |batch: &str, kind: &str, state: &str, ago: i64| {
        json!({"id": format!("{batch}-{kind}"), "ticket_id": "KAN-20", "batch": batch, "kind": kind,
            "command": "true", "state": state, "tail": "", "asked_by": "user", "reason": "", "created_at": minutes(ago)})
    };
    h.add("ticket_check", vec![check("b1", "test", "passed", 9), check("b1", "lint", "skipped", 9)]).await;
    tokio::time::sleep(Duration::from_millis(1100)).await;
    assert_eq!(h.home("Minh Le", "").await["ready_to_close"][0]["tests_pass"], true);
    h.add("ticket_check", vec![check("b2", "test", "failed", 1)]).await;
    tokio::time::sleep(Duration::from_millis(1100)).await;
    assert_eq!(h.home("Minh Le", "").await["ready_to_close"], json!([]));
}

#[tokio::test]
async fn the_release_the_queue_and_the_usage_limits() {
    if !skip_unless_available("the_release_the_queue_and_the_usage_limits") {
        return;
    }
    let h = seeded().await;
    let body = h.home("Minh Le", "project=p2").await;
    let release = &body["release"];
    assert_eq!(
        (&release["key"], &release["version"], &release["name"], &release["state"]),
        (&json!("KAN-40"), &json!("5.12"), &json!("Filters that stay"), &json!("paused"))
    );
    assert_eq!(release["stones"], json!(["in", "in", "at_work", "waiting", "set_aside"]));
    assert_eq!(
        (&release["total"], &release["in"], &release["at_work"], &release["waiting"], &release["set_aside"]),
        (&json!(5), &json!(2), &json!(1), &json!(1), &json!(1))
    );
    let queue = body["queue"].as_array().unwrap();
    assert_eq!(queue.len(), 1, "{queue:?}");
    assert_eq!(
        (&queue[0]["key"], &queue[0]["reason"], &queue[0]["after"]),
        (&json!("KAN-3"), &json!("limit"), &Value::Null)
    );
    assert!(queue[0]["at"].as_str().unwrap().ends_with('Z'));
    let usage = h.c.get("/ai/usage").await.json();
    assert_eq!(body["usage"], usage);
    assert_eq!(body["usage"][0]["five_hour"]["used"], 62);
}

#[tokio::test]
async fn tokens_of_a_day_add_board_ai_and_the_runs() {
    if !skip_unless_available("tokens_of_a_day_add_board_ai_and_the_runs") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "One", "ONE")]).await;
    h.add(
        "ai_usage",
        vec![json!({"id": "u1", "project_id": "p1", "feature": "chat", "tokens_in": 100, "tokens_out": 50,
            "cost": 0, "metered": false, "created_at": minutes(0)})],
    )
    .await;
    let spent = |id: &str, kind: &str| {
        run(
            id,
            "ONE-1",
            json!({"kind": kind, "state": "finished", "started_at": minutes(0), "ended_at": minutes(0),
            // as the runner stores them: what was read counts what came from the cache too
            "tokens_in": 91_000, "tokens_out": 200, "tokens_cached": 90_000}),
        )
    };
    // an assistant's turn is in `ai_usage` already
    h.add("ai_run", vec![spent("r1", "team"), spent("r2", "assistant")]).await;
    let body = h.home("", "").await;
    let by_day = body["tokens_by_day"].as_array().unwrap();
    assert_eq!(by_day.len(), 7);
    let today = by_day.last().unwrap();
    assert_eq!(today["tokens"], 1350);
    assert!(by_day[..6].iter().all(|d| d["tokens"] == 0));
}

#[tokio::test]
async fn the_day_shows_when_a_team_worked_and_when_it_waited() {
    if !skip_unless_available("the_day_shows_when_a_team_worked_and_when_it_waited") {
        return;
    }
    let h = seeded().await;
    // one run with a wait in its middle, today
    h.run("DELETE FROM ai_run").await;
    h.run("DELETE FROM ai_question").await;
    h.add(
        "ai_run",
        vec![run(
            "d1",
            "KAN-11",
            json!({"state": "finished", "started_at": minutes(40),
        "ended_at": minutes(10)}),
        )],
    )
    .await;
    h.add(
        "ai_question",
        vec![with(
            question("q9", json!("KAN-11"), json!("d1"), "p1"),
            json!({"state": "answered", "asked_at": minutes(30), "answered_at": minutes(20)}),
        )],
    )
    .await;
    let body = h.home("Minh Le", "").await;
    let row = &body["day"]["rows"][0];
    assert_eq!(row["name"], "Frontend team");
    let kinds: Vec<&str> = row["spans"].as_array().unwrap().iter().filter_map(|s| s["kind"].as_str()).collect();
    assert_eq!(kinds, ["work", "waited", "work"]);
    let from = body["day"]["from"].as_str().unwrap();
    assert!(row["spans"].as_array().unwrap().iter().all(|s| s["from"].as_str().unwrap() >= from), "{body:#}");

    // a run that reached the usage limit days ago and never went on: nothing waits for that any more
    h.run("DELETE FROM ai_run").await;
    h.run("DELETE FROM ai_question").await;
    h.run("UPDATE ai_account_state SET held_until = NULL").await;
    h.add(
        "ai_run",
        vec![run(
            "d2",
            "KAN-11",
            json!({"state": "failed", "stop_code": "rate_limited",
        "queued_at": days(5), "started_at": days(5), "ended_at": days(5)}),
        )],
    )
    .await;
    tokio::time::sleep(Duration::from_millis(1100)).await;
    assert_eq!(h.home("Minh Le", "").await["day"]["rows"], json!([]));
}

#[tokio::test]
async fn a_project_the_person_is_not_a_member_of_is_left_out() {
    if !skip_unless_available("a_project_the_person_is_not_a_member_of_is_left_out") {
        return;
    }
    let h = seeded().await;
    h.projects(&[("p4", "Zebra Secret", "ZEB")]).await;
    h.members(&[("z", "p4", "Tran Vu", "human")]).await;
    h.add(
        "ticket",
        vec![
            ticket("ZEB-1", "p4", json!({"title": "CANARY", "priority": "critical", "status": "todo"})),
            ticket(
                "ZEB-2",
                "p4",
                json!({"title": "CANARY", "status": "in-progress", "assignee": "z",
            "updated_at": days(3)}),
            ),
        ],
    )
    .await;
    h.add("ai_question", vec![with(question("q4", Value::Null, Value::Null, "p4"), json!({"text": "CANARY?"}))]).await;
    for query in ["", "since=2020-01-01T00:00:00Z"] {
        let text = h.home("Minh Le", query).await.to_string();
        assert!(!text.contains("CANARY") && !text.contains("ZEB") && !text.contains("Zebra"), "{text}");
    }
    h.server.client().header("X-Actor", "Minh Le").get("/api/home?project=p4").await.assert_status(404);
    // a member of it, and the board's own user, see it; right after, the other still does not
    assert_eq!(h.home("Tran Vu", "project=p4").await["project"]["name"], "Zebra Secret");
    assert_eq!(h.home("", "project=p4").await["project"]["name"], "Zebra Secret");
    h.server.client().header("X-Actor", "Minh Le").get("/api/home?project=p4").await.assert_status(404);
    // the board's own user owns what nobody is named on, and no member's tickets
    let own = h.home("", "").await;
    assert!(keys_of(&own["overdue"]).is_empty());
    // everything outside the columns counts every project
    assert_eq!(own["projects"].as_array().unwrap().len(), 4);
    assert!(keys_of(&own["waiting_on"]).contains(&"ZEB-2"));
}

#[tokio::test]
async fn five_thousand_tickets_and_twenty_runs_answer_in_time() {
    if !skip_unless_available("five_thousand_tickets_and_twenty_runs_answer_in_time") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "Big", "BIG")]).await;
    h.members(&[("team1", "p1", "Frontend team", "ai")]).await;
    let statuses = ["backlog", "todo", "in-progress", "review", "testing", "done"];
    let text = "A long comment. ".repeat(40);
    let rows = (0..5000usize)
        .map(|n| {
            let age = if n % 10 == 0 { minutes(30) } else { days(30) };
            ticket(
                &format!("BIG-{n}"),
                "p1",
                json!({"status": statuses[n % 6], "updated_at": age,
                "description": text, "comments": json!([{"id": "c", "text": text}]).to_string(),
                "activity_log": moved(statuses[n % 6], "user", days(30))}),
            )
        })
        .collect();
    h.add("ticket", rows).await;
    h.add("ai_run", (0..20).map(|n| run(&format!("r{n}"), &format!("BIG-{}", n * 6 + 2), json!({}))).collect()).await;
    // six hundred steps each, as a run at work has
    h.run(
        "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 600)
         INSERT INTO ai_run_step (run_id, seq, at, kind, title, detail)
         SELECT r.id, n.i, r.queued_at, 'command', 'Ran a command', '{}' FROM ai_run r, n WHERE r.state = 'running'",
    )
    .await;
    // the promise is 150 ms of a release build (CI runs it at night); an unoptimised server takes a few times longer,
    // and there the limit only catches a reading that grows with the square of the board
    let release = std::env::var("KANBAN_SERVER_BIN")
        .is_ok_and(|bin| std::path::Path::new(&bin).components().any(|part| part.as_os_str() == "release"));
    let limit = Duration::from_millis(if release { 150 } else { 1000 });
    let median = median_time(&h, 90).await;
    println!("5,000 tickets, 20 running runs: median {median:?}");
    assert!(median < limit, "median {median:?}");

    // a board that has worked for months: runs that are long over, with their texts, some ended for the usage limit.
    // Past the promise, so with room to spare: it catches a reading that grows faster than the board
    let long = "What the team reported. ".repeat(250);
    let old_runs = (0..3000usize).map(|n| {
        let stop = if n % 6 == 0 { json!("rate_limited") } else { Value::Null };
        run(
            &format!("old{n}"),
            &format!("BIG-{n}"),
            json!({"state": "failed", "stop_code": stop, "queued_at": days(40), "started_at": days(40),
                "ended_at": days(40), "report": long, "instruction": long, "summary": long}),
        )
    });
    h.add("ai_run", old_runs.collect()).await;
    // the same for each old run of a card that is likely shown (the tickets changed last)
    h.run(
        "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 600)
         INSERT INTO ai_run_step (run_id, seq, at, kind, title, detail)
         SELECT r.id, n.i, r.queued_at, 'command', 'Ran a command', '{}' FROM ai_run r, n WHERE r.id LIKE 'old%' AND r.ticket_id LIKE '%0'",
    )
    .await;
    let median = median_time(&h, 60).await;
    println!("and 3,000 old runs with their steps: median {median:?}");
    assert!(median < limit * 2, "median {median:?}");
}

/// The median time of seven answers of the big board, each to a question not asked before, as the server takes it
/// (the test's own reading of the answer is not counted). `most_days` sets those questions apart.
async fn median_time(h: &Home, most_days: i64) -> Duration {
    let mut times = Vec::new();
    for round in 0..7 {
        let path = format!("/api/home?project=p1&days={}", most_days - round);
        let started = Instant::now();
        let reply = h.c.get(&path).await;
        times.push(started.elapsed());
        reply.assert_status(200);
        let body = reply.json();
        assert!(body["columns"].as_array().unwrap().iter().all(|c| c["tickets"].as_array().unwrap().len() <= 60));
        assert!(column(&body, "todo")["total"].as_u64().unwrap() > 800);
    }
    times.sort();
    times[3]
}

#[tokio::test]
async fn a_team_at_work_does_not_change_the_tag_every_second() {
    if !skip_unless_available("a_team_at_work_does_not_change_the_tag_every_second") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "One", "ONE")]).await;
    h.members(&[("team1", "p1", "Frontend team", "ai")]).await;
    h.add("ticket", vec![ticket("ONE-1", "p1", json!({"status": "in-progress", "assignee": "team1"}))]).await;
    h.add("ai_run", vec![run("r1", "ONE-1", json!({}))]).await;
    // two questions two seconds apart, inside one minute of the clock
    let second = u64::from(chrono::Timelike::second(&Utc::now()));
    if second > 50 {
        tokio::time::sleep(Duration::from_secs(61 - second)).await;
    }
    let first = h.c.get("/api/home").await;
    let tag = first.headers["etag"].to_str().expect("a tag").to_string();
    assert!(!first.json()["day"]["rows"].as_array().expect("rows").is_empty(), "the team is on the timeline");
    tokio::time::sleep(Duration::from_secs(2)).await;
    h.c.request("GET", "/api/home", &[("If-None-Match", &tag)], None).await.assert_status(304);
}

#[tokio::test]
async fn a_team_that_is_over_stays_on_a_card_nobody_has_taken_and_a_given_up_ticket_is_gone() {
    if !skip_unless_available("a_team_that_is_over_stays_on_a_card") {
        return;
    }
    let h = seeded().await;
    h.run("UPDATE ai_run SET state = 'finished', ended_at = queued_at WHERE id = 'r11'").await;
    h.run("UPDATE ai_run SET state = 'cancelled', ended_at = queued_at WHERE id = 'r12'").await;
    h.run("UPDATE ticket SET assignee = NULL WHERE id = 'KAN-12'").await;
    let body = h.home("Minh Le", "project=p1").await;
    assert_eq!(card(&body, "KAN-11")["worker"]["state"], "done");
    assert_eq!(card(&body, "KAN-12")["worker"]["state"], "rest");
    // a person who took the ticket over is who it shows
    h.run("UPDATE ticket SET assignee = 'an' WHERE id = 'KAN-11'").await;
    h.run("UPDATE ticket SET status = 'wont_do' WHERE id = 'KAN-30'").await;
    tokio::time::sleep(Duration::from_millis(1100)).await;
    let body = h.home("Minh Le", "project=p1").await;
    assert_eq!(
        (&card(&body, "KAN-11")["worker"], &card(&body, "KAN-11")["person"]["initials"]),
        (&Value::Null, &json!("AN"))
    );
    assert!(!body.to_string().contains("KAN-30 to Done"), "a given-up ticket is nowhere");
    assert!(!keys_of(&body["pulls"]).contains(&"KAN-30"));
}

/// Today's midnight where the server under test is told it runs, as a moment.
fn midnight() -> chrono::DateTime<Utc> {
    let east = i32::try_from(testkit::server_hours_east()).expect("hours") * 3600;
    midnight_in(chrono::FixedOffset::east_opt(east).expect("an offset"))
}

fn midnight_in(zone: chrono::FixedOffset) -> chrono::DateTime<Utc> {
    let start = Utc::now().with_timezone(&zone).date_naive().and_time(chrono::NaiveTime::MIN);
    start.and_local_timezone(zone).single().expect("a midnight").with_timezone(&Utc)
}

fn iso(at: chrono::DateTime<Utc>) -> String {
    at.format("%Y-%m-%dT%H:%M:%S%.6f+00:00").to_string()
}

/// A board with one project, `p1`, and two teams on it.
async fn two_teams(h: &Home) {
    h.projects(&[("p1", "One", "ONE")]).await;
    h.members(&[("team1", "p1", "Frontend team", "ai"), ("team2", "p1", "Backend team", "ai")]).await;
}

fn team(id: &str, connection: &str) -> Value {
    json!({"id": id, "project_id": "p1", "provider": "claude-code", "connection": connection, "description": "",
        "persona": "", "config": "{}", "permission_mode": "bypass", "max_parallel": 2, "scope": "assigned",
        "paused": false, "health": "unknown", "created_at": days(30), "updated_at": days(30)})
}

#[tokio::test]
async fn a_night_of_work_is_on_the_day_and_a_queued_run_is_not_drawn_as_working() {
    if !skip_unless_available("a_night_of_work_is_on_the_day") {
        return;
    }
    let h = start().await;
    two_teams(&h).await;
    h.add("ticket", vec![ticket("ONE-1", "p1", json!({})), ticket("ONE-2", "p1", json!({}))]).await;
    let night = midnight() - chrono::Duration::hours(2);
    let waits = before(chrono::Duration::minutes(170));
    h.add(
        "ai_run",
        vec![
            // worked from the evening until now
            run(
                "r1",
                "ONE-1",
                json!({"state": "finished", "queued_at": iso(night), "started_at": iso(night),
                    "ended_at": iso(Utc::now() - chrono::Duration::seconds(1))}),
            ),
            // put back in the queue after a restart of the board: it keeps when it started
            run(
                "r2",
                "ONE-2",
                json!({"state": "queued", "member_id": "team2", "queued_at": waits, "started_at": waits}),
            ),
        ],
    )
    .await;
    let body = h.home("", "").await;
    assert_eq!(body["day"]["from"], midnight().format("%Y-%m-%dT%H:%M:%SZ").to_string(), "{}", body["day"]);
    let rows = body["day"]["rows"].as_array().expect("rows");
    assert_eq!(rows.iter().map(|r| r["name"].as_str().unwrap()).collect::<Vec<_>>(), ["Frontend team"]);
    assert_eq!(rows[0]["spans"][0]["from"], body["day"]["from"]);
}

#[tokio::test]
async fn the_day_starts_on_a_full_hour_of_a_zone_that_is_half_an_hour_off() {
    if !skip_unless_available("the_day_starts_on_a_full_hour") {
        return;
    }
    let h = start_with_env(vec![("TZ".to_string(), "Asia/Kolkata".to_string())]).await;
    two_teams(&h).await;
    h.add("ticket", vec![ticket("ONE-1", "p1", json!({}))]).await;
    let zone = chrono::FixedOffset::east_opt(5 * 3600 + 1800).expect("an offset");
    let start = midnight_in(zone);
    h.add(
        "ai_run",
        vec![run(
            "r1",
            "ONE-1",
            json!({"state": "finished", "queued_at": iso(start), "started_at": iso(start + chrono::Duration::seconds(1)),
                "ended_at": iso(Utc::now() - chrono::Duration::seconds(1))}),
        )],
    )
    .await;
    let body = h.home("", "").await;
    assert_eq!(body["day"]["from"], start.format("%Y-%m-%dT%H:%M:%SZ").to_string());
}

#[tokio::test]
async fn a_release_is_not_offered_as_work_and_what_is_over_is_not_shown_as_going_on() {
    if !skip_unless_available("a_release_is_not_offered_as_work") {
        return;
    }
    let h = start().await;
    two_teams(&h).await;
    h.add(
        "ticket",
        vec![
            ticket(
                "ONE-1",
                "p1",
                json!({"type": "release", "priority": "critical", "acceptance_criteria": checklist(2, 2)}),
            ),
            ticket("ONE-2", "p1", json!({"type": "story", "priority": "critical"})),
            ticket("ONE-3", "p1", json!({"priority": "low", "parent_id": "ONE-2"})),
            ticket("ONE-4", "p1", json!({"status": "done"})),
            ticket("ONE-5", "p1", json!({"status": "in-progress"})),
        ],
    )
    .await;
    h.add(
        "mcp_client",
        vec![json!({"id": "c1", "client_name": "claude-code", "label": "Your Claude Code", "first_seen": minutes(4),
            "last_seen": minutes(1), "ticket_id": "ONE-4", "project_id": "p1", "last_action": "status"})],
    )
    .await;
    h.add(
        "release",
        vec![json!({"ticket_id": "ONE-1", "project_id": "p1", "version": "1.0", "branch": "release/1.0",
            "base_branch": "main", "state": "closed", "pause_reason": "", "created_at": days(3)})],
    )
    .await;
    h.add(
        "release_ticket",
        vec![json!({"id": "x", "release_id": "ONE-1", "ticket_id": "ONE-5", "position": 0, "state": "set_aside",
            "attempts": 1, "reason": ""})],
    )
    .await;
    h.add("ai_run", vec![run("r1", "ONE-5", json!({"state": "finished", "ended_at": minutes(5)}))]).await;
    let body = h.home("", "").await;
    assert_eq!(body["next_up"]["key"], "ONE-3", "{}", body["next_up"]);
    assert!(keys_of(&body["ready_to_close"]).is_empty());
    // a release that is closed sets nothing aside any more
    assert_eq!(card(&body, "ONE-5")["worker"]["state"], "done");
    // the session that moved it to Done is not still at it
    assert_eq!(card(&body, "ONE-4")["why"], "changed");
    assert_eq!(card(&body, "ONE-4")["worker"], Value::Null);
}

#[tokio::test]
async fn what_a_running_release_tries_again_is_not_a_failure_and_waits_in_the_queue() {
    if !skip_unless_available("what_a_running_release_tries_again") {
        return;
    }
    let h = start().await;
    two_teams(&h).await;
    h.add("ai_team", vec![team("team1", "local"), team("team2", "api_key")]).await;
    let soon = before(chrono::Duration::hours(-2));
    h.add(
        "ticket",
        vec![
            ticket("ONE-1", "p1", json!({"type": "release", "updated_at": days(2)})),
            ticket("ONE-2", "p1", json!({"status": "in-progress", "assignee": "team1", "updated_at": minutes(1)})),
            ticket("ONE-3", "p1", json!({"status": "in-progress", "assignee": "team1"})),
            ticket("ONE-4", "p1", json!({"assignee": "team2"})),
            ticket("ONE-9", "p1", json!({"type": "release", "updated_at": minutes(30)})),
        ],
    )
    .await;
    let release = |key: &str, state: &str| {
        json!({"ticket_id": key, "project_id": "p1", "version": key, "branch": "b", "base_branch": "main",
            "state": state, "pause_reason": "", "created_at": days(3)})
    };
    h.add("release", vec![release("ONE-1", "running"), release("ONE-9", "paused")]).await;
    let row = |key: &str, position: i64, note: Value| {
        json!({"id": key, "release_id": "ONE-1", "ticket_id": key, "position": position, "state": "at_work",
            "attempts": 1, "reason": note.to_string()})
    };
    h.add("release_ticket", vec![row("ONE-2", 0, json!({"outages": 1})), row("ONE-3", 1, json!({"resume_at": soon}))])
        .await;
    h.add(
        "ai_run",
        vec![
            run(
                "r2",
                "ONE-2",
                json!({"state": "failed", "stop_code": "service_away", "ended_at": minutes(5),
                    "ended_reason": "The AI service did not answer."}),
            ),
            run("r3", "ONE-3", json!({"state": "failed", "stop_code": "rate_limited", "ended_at": minutes(5)})),
            // an API key has no usage window: this run does not wait for one
            run("r4", "ONE-4", json!({"state": "queued", "member_id": "team2", "started_at": null})),
        ],
    )
    .await;
    h.add(
        "ai_account_state",
        vec![json!({"key": "local", "max_parallel": 2, "move_urgent": false, "keep_five_hour": 25, "keep_week": 10,
            "held_until": soon, "updated_at": minutes(1)})],
    )
    .await;
    let body = h.home("", "since=2020-01-01T00:00:00Z").await;
    assert_ne!(card(&body, "ONE-2")["why"], "failed", "{}", card(&body, "ONE-2"));
    assert_ne!(card(&body, "ONE-2")["worker"]["state"], "stuck");
    assert_eq!(body["away"]["failed_runs"], 0);
    assert_eq!(keys_of(&body["queue"]), ["ONE-3"], "{}", body["queue"]);
    assert_eq!(body["queue"][0]["reason"], "limit");
    // the release whose tickets were worked on last is the one shown
    assert_eq!(body["release"]["key"], "ONE-1");
    // the other one that goes on is named, so that the widget can say there are more
    let also = body["release"]["also"].as_array().expect("the other releases");
    assert_eq!(also.len(), 1, "{also:?}");
    assert!(also[0].as_str().is_some_and(|name| name.starts_with("Release ONE-9, ")), "{also:?}");
}

#[tokio::test]
async fn a_new_project_is_seen_by_name_until_it_has_members_and_board_ai_follows_its_switch() {
    if !skip_unless_available("a_new_project_is_seen_by_name") {
        return;
    }
    let h = start().await;
    let made = h.c.post("/projects", json!({"name": "Fresh", "prefix": "NEW", "color": "#4A48B8"})).await;
    made.assert_status(201);
    let id = made.json()["id"].as_str().expect("an id").to_string();
    // every new project has a member `Admin` that stands for nobody yet
    let body = h.home("Minh Le", "").await;
    assert_eq!(body["project"]["name"], "Fresh", "{body}");
    assert_eq!(body["board_ai"]["ready"], true);
    let off = h.c.patch(&format!("/projects/{id}/ai/assist"), json!({"features": {"chat": false}})).await;
    off.assert_status(200);
    assert_eq!(h.home("Minh Le", "").await["board_ai"]["ready"], false);
    h.c.post(&format!("/projects/{id}/members"), json!({"name": "Tran Vu"})).await.assert_status(201);
    assert_eq!(h.home("Minh Le", "").await["project"], Value::Null);
}

/// The spans of the day rows of `name`, one list per row, as `(from, to, kind)`.
fn rows_of<'a>(body: &'a Value, name: &str) -> Vec<Vec<(&'a str, &'a str, &'a str)>> {
    let span = |s: &'a Value| (s["from"].as_str().unwrap(), s["to"].as_str().unwrap(), s["kind"].as_str().unwrap());
    let rows = body["day"]["rows"].as_array().expect("rows");
    let named = rows.iter().filter(|row| row["name"] == name);
    named.map(|row| row["spans"].as_array().expect("spans").iter().map(span).collect()).collect()
}

#[tokio::test]
async fn each_team_has_its_own_row_and_a_stretch_just_begun_is_on_it() {
    if !skip_unless_available("each_team_has_its_own_row") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "One", "ONE"), ("p2", "Two", "TWO")]).await;
    h.members(&[
        ("team1", "p1", "Backend team", "ai"),
        ("team2", "p2", "Backend team", "ai"),
        ("team3", "p1", "New team", "ai"),
        ("team4", "p1", "Quick team", "ai"),
    ])
    .await;
    h.add(
        "ticket",
        vec![ticket("ONE-1", "p1", json!({})), ticket("ONE-2", "p1", json!({})), ticket("TWO-1", "p2", json!({}))],
    )
    .await;
    let quick = Utc::now() - chrono::Duration::minutes(10);
    let quick = quick - chrono::Duration::nanoseconds(i64::from(quick.timestamp_subsec_nanos()));
    let finished = |from: String, to: String, team: &str| json!({"state": "finished", "member_id": team, "queued_at": from, "started_at": from, "ended_at": to});
    h.add(
        "ai_run",
        vec![
            run("r1", "ONE-1", finished(minutes(100), minutes(20), "team1")),
            run("r2", "TWO-1", with(finished(minutes(70), minutes(50), "team2"), json!({"project_id": "p2"}))),
            run("r3", "ONE-2", json!({"member_id": "team3", "queued_at": before(chrono::Duration::seconds(3)), "started_at": before(chrono::Duration::seconds(3))})),
            // over within one second
            run("r4", "ONE-1", finished(iso(quick + chrono::Duration::milliseconds(100)), iso(quick + chrono::Duration::milliseconds(600)), "team4")),
        ],
    )
    .await;
    h.add(
        "ai_question",
        vec![with(question("q1", json!("TWO-1"), json!("r2"), "p2"), json!({"asked_at": minutes(60)}))],
    )
    .await;
    let body = h.home("", "").await;
    let backend = rows_of(&body, "Backend team");
    assert_eq!(backend.len(), 2, "{}", body["day"]);
    // the other team's wait took nothing from this one's work
    assert!(backend.iter().any(|row| row.len() == 1 && row[0].2 == "work"), "{}", body["day"]);
    let new = rows_of(&body, "New team");
    assert_eq!(new.len(), 1, "{}", body["day"]);
    assert!(new[0][0].0 < new[0][0].1, "{new:?}");
    assert!(rows_of(&body, "Quick team").is_empty(), "{}", body["day"]);
}

#[tokio::test]
async fn the_admin_a_project_starts_with_is_nobody_else() {
    if !skip_unless_available("the_admin_a_project_starts_with") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "One", "ONE")]).await;
    h.add(
        "member",
        vec![json!({"id": "admin", "project_id": "p1", "name": "Admin", "color": "#3B82F6", "kind": "human",
            "created_at": days(30)})],
    )
    .await;
    h.add(
        "ticket",
        vec![
            ticket("ONE-1", "p1", json!({"status": "in-progress", "assignee": "admin", "updated_at": days(3)})),
            ticket("ONE-2", "p1", json!({"assignee": "admin", "due_date": date(-1)})),
            ticket(
                "ONE-3",
                "p1",
                json!({"status": "review", "review_requested_from": "admin",
                "updated_at": days(3)}),
            ),
        ],
    )
    .await;
    let body = h.home("", "").await;
    assert_eq!(body["waiting_on"], json!([]));
    assert_eq!(body["people"], json!([]));
    assert_eq!(keys_of(&body["overdue"]), ["ONE-2"]);
    assert_eq!(keys_of(&body["reviews"]), ["ONE-3"]);
}

#[tokio::test]
async fn a_name_is_read_in_any_case_and_an_odd_time_is_refused() {
    if !skip_unless_available("a_name_is_read_in_any_case") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "One", "ONE")]).await;
    h.members(&[("me", "p1", "Minh Le", "human")]).await;
    let asked = moved("review", "user", minutes(5));
    h.add("ticket", vec![ticket("ONE-1", "p1", json!({"status": "review", "activity_log": asked}))]).await;
    assert_eq!(h.home("minh le", "").await["project"]["name"], "One");
    // nobody asks themself for a review
    let body = h.home("", "").await;
    assert_eq!(body["recent"][0]["text"], "You moved ONE-1 to Review", "{}", body["recent"]);
    assert_eq!(body["recent"][0]["kind"], "moved");
    let reply = h.c.get("/api/home?since=9999-12-31T23:59:59-14:00").await;
    reply.assert_status(422);
}

#[tokio::test]
async fn a_card_does_not_say_stuck_when_done_and_says_why_it_stands_still() {
    if !skip_unless_available("a_card_does_not_say_stuck_when_done") {
        return;
    }
    let h = start().await;
    two_teams(&h).await;
    h.members(&[("gone", "p1", "Old team", "ai_removed")]).await;
    h.add(
        "ticket",
        vec![
            ticket("ONE-1", "p1", json!({"status": "done", "assignee": "team1"})),
            ticket("ONE-2", "p1", json!({"status": "in-progress"})),
            ticket("ONE-3", "p1", json!({"status": "in-progress"})),
            ticket("ONE-4", "p1", json!({"status": "in-progress", "assignee": "team2"})),
            ticket("ONE-5", "p1", json!({"blocked_by": "[\"ONE-2\"]"})),
            ticket("ONE-9", "p1", json!({"type": "release"})),
        ],
    )
    .await;
    h.add(
        "release",
        vec![json!({"ticket_id": "ONE-9", "project_id": "p1", "version": "1.0", "branch": "b", "base_branch": "main",
            "state": "running", "pause_reason": "", "created_at": days(3)})],
    )
    .await;
    let row = |key: &str, position: i64, state: &str| {
        json!({"id": key, "release_id": "ONE-9", "ticket_id": key, "position": position, "state": state,
            "attempts": 1, "reason": "{}"})
    };
    h.add("release_ticket", vec![row("ONE-2", 0, "set_aside"), row("ONE-5", 1, "waiting")]).await;
    h.add(
        "ai_run",
        vec![
            run("r1", "ONE-1", json!({"state": "failed", "ended_at": minutes(5), "ended_reason": "Tests failed."})),
            run("r3", "ONE-3", json!({"state": "cancelled", "member_id": "gone", "ended_at": minutes(5)})),
            run(
                "r4",
                "ONE-4",
                json!({"state": "failed", "member_id": "team2", "stop_code": "rate_limited",
                "ended_at": minutes(5)}),
            ),
        ],
    )
    .await;
    let body = h.home("", "").await;
    let done = card(&body, "ONE-1");
    assert_eq!((&done["worker"]["state"], &done["note"]), (&json!("rest"), &Value::Null), "{done}");
    assert_eq!(card(&body, "ONE-2")["note"], "Set aside by its release", "{}", card(&body, "ONE-2"));
    assert_eq!(card(&body, "ONE-3")["worker"], Value::Null, "{}", card(&body, "ONE-3"));
    assert_eq!(card(&body, "ONE-4")["note"], "Stopped at the usage limit", "{}", card(&body, "ONE-4"));
    // what waits for a ticket the release set aside does not start by itself
    assert_eq!(body["queue"], json!([]));
}

#[tokio::test]
async fn what_the_board_did_and_what_cannot_start_are_not_said_otherwise() {
    if !skip_unless_available("what_the_board_did_and_what_cannot_start") {
        return;
    }
    let h = start().await;
    two_teams(&h).await;
    h.members(&[
        ("gone", "p1", "Old team", "ai_removed"),
        ("hamy", "p1", "Ha My", "human"),
        ("an", "p1", "An Nguyen", "human"),
        ("an2", "p1", "an nguyen", "human"),
    ])
    .await;
    let review = moved("review", "user", minutes(5));
    let chain = |key: &str| format!("[\"{key}\"]");
    h.add(
        "ticket",
        vec![
            ticket("ONE-1", "p1", json!({"status": "done", "assignee": "hamy"})),
            ticket("ONE-2", "p1", json!({"status": "in-progress"})),
            ticket("ONE-3", "p1", json!({"status": "in-progress"})),
            ticket("ONE-4", "p1", json!({"blocked_by": chain("ONE-2")})),
            ticket("ONE-5", "p1", json!({"blocked_by": chain("ONE-4")})),
            ticket("ONE-6", "p1", json!({"status": "review", "assignee": "team1", "activity_log": review})),
            ticket("ONE-7", "p1", json!({"status": "in-progress", "assignee": "an"})),
            ticket("ONE-8", "p1", json!({"status": "in-progress", "assignee": "an2"})),
            // the release's own ticket, which only the board moves
            ticket(
                "ONE-9",
                "p1",
                json!({"type": "release", "status": "review",
                "activity_log": moved("review", "user", minutes(6))}),
            ),
            // a release that is over, and one of its tickets
            ticket("ONE-10", "p1", json!({"type": "release", "status": "done"})),
            ticket("ONE-11", "p1", json!({"status": "done", "activity_log": moved("done", "user", minutes(8))})),
            // nobody is assigned: the release gave it to a team
            ticket("ONE-12", "p1", json!({"status": "review", "activity_log": moved("review", "user", minutes(7))})),
            // set aside, then added as a blocker of a ticket already at work, which can still finish
            ticket("ONE-13", "p1", json!({"status": "in-progress"})),
            ticket("ONE-14", "p1", json!({"status": "in-progress", "blocked_by": chain("ONE-13")})),
            ticket("ONE-15", "p1", json!({"blocked_by": chain("ONE-14")})),
        ],
    )
    .await;
    let release = |key: &str, state: &str| {
        json!({"ticket_id": key, "project_id": "p1", "version": key, "branch": "b", "base_branch": "main",
            "state": state, "pause_reason": "", "created_at": days(3)})
    };
    h.add("release", vec![release("ONE-9", "running"), release("ONE-10", "released")]).await;
    let row = |key: &str, position: i64, state: &str| {
        let of = if key == "ONE-11" { "ONE-10" } else { "ONE-9" };
        json!({"id": key, "release_id": of, "ticket_id": key, "position": position, "state": state,
            "attempts": 1, "reason": "{}"})
    };
    h.add(
        "release_ticket",
        vec![
            row("ONE-2", 0, "set_aside"),
            row("ONE-3", 1, "set_aside"),
            row("ONE-4", 2, "waiting"),
            row("ONE-5", 3, "waiting"),
            row("ONE-6", 4, "in"),
            row("ONE-11", 0, "in"),
            row("ONE-12", 5, "in"),
            row("ONE-13", 6, "set_aside"),
            row("ONE-14", 7, "at_work"),
            row("ONE-15", 8, "waiting"),
        ],
    )
    .await;
    h.add(
        "ai_run",
        vec![
            run("r1", "ONE-1", json!({"state": "failed", "ended_at": minutes(5)})),
            run("r3", "ONE-3", json!({"state": "finished", "member_id": "gone", "ended_at": minutes(5)})),
            run("r9", "ONE-9", json!({"state": "finished", "ended_at": minutes(6)})),
            run("r12", "ONE-12", json!({"state": "finished", "ended_at": minutes(7)})),
        ],
    )
    .await;
    let body = h.home("", "").await;
    // the person who finished it, not the team that failed before
    let done = card(&body, "ONE-1");
    assert_eq!((&done["worker"], &done["person"]["name"]), (&Value::Null, &json!("Ha My")), "{done}");
    assert_eq!(card(&body, "ONE-3")["worker"]["name"], "Old team", "{}", card(&body, "ONE-3"));
    // neither what waits for a ticket set aside nor what waits for that; what waits for a ticket still at work does
    assert_eq!(keys_of(&body["queue"]), ["ONE-15"], "{}", body["queue"]);
    // the board moved it at the end of a run, and the log says `user`: not the person's own move
    let by: Vec<&str> =
        body["reviews"].as_array().expect("reviews").iter().map(|r| r["by"].as_str().unwrap()).collect();
    assert_eq!(by, ["Frontend team"; 3], "{}", body["reviews"]);
    let recent = body["recent"].as_array().expect("recent");
    let told: Vec<(&str, &str)> =
        recent.iter().map(|r| (r["kind"].as_str().unwrap(), r["text"].as_str().unwrap())).collect();
    let asks = ("ready_to_read", "Frontend team asks for your review");
    assert_eq!(told, [asks, asks, asks, ("moved", "ONE-11 moved to Done")]);
    // the same name in another case is the same person
    assert_eq!(body["people"].as_array().expect("people").len(), 1, "{}", body["people"]);
}

/// The board's widgets need three numbers beside what the lists hold.
#[tokio::test]
async fn the_widgets_get_a_week_of_tokens_the_time_a_limit_opened_and_how_many_are_waited_on() {
    if !skip_unless_available("the_widgets_get_a_week_of_tokens_the_time_a_limit_opened_and_how_many_are_waited_on") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "One", "ONE")]).await;
    h.members(&[("me", "p1", "Minh Le", "human"), ("hamy", "p1", "Ha My", "human")]).await;
    let others = |n: usize| {
        let waited = json!({"status": "in-progress", "assignee": "hamy", "updated_at": days(3)});
        (1..=n).map(|i| ticket(&format!("ONE-{i}"), "p1", waited.clone())).collect::<Vec<_>>()
    };
    h.add("ticket", others(5)).await;
    // a team on the local account makes it one the board knows
    h.add("ai_team", vec![team("team1", "local")]).await;
    h.add(
        "ai_account_state",
        vec![json!({"key": "local", "max_parallel": 2, "move_urgent": false, "keep_five_hour": 25, "keep_week": 10,
            "five_hour_used": "0.9", "five_hour_resets_at": minutes(10), "updated_at": minutes(20)})],
    )
    .await;

    // one day asked: the week of the tokens widget is still there
    let body = h.home("Minh Le", "days=1").await;
    assert_eq!(body["tokens_by_day"].as_array().unwrap().len(), 7);
    let window = &body["usage"][0]["five_hour"];
    assert_eq!(window["used"], 0);
    assert!(body["usage"][0]["opened_at"].as_str().is_some_and(|at| at.ends_with('Z')), "{body:#}");
    // five are listed and there are five: nothing more to say
    assert!(body.get("waiting_on_total").is_none(), "{body:#}");

    let more = json!({"status": "in-progress", "assignee": "hamy", "updated_at": days(4)});
    h.add("ticket", vec![ticket("ONE-6", "p1", more)]).await;
    tokio::time::sleep(Duration::from_millis(1100)).await;
    let body = h.home("Minh Le", "").await;
    assert_eq!(body["waiting_on"].as_array().unwrap().len(), 5);
    assert_eq!(body["waiting_on_total"], 6);
}

/// Home loaded while an answer is held still offers "Undo".
#[tokio::test]
async fn an_answer_the_board_still_holds_is_listed_apart_from_the_open_questions() {
    if !skip_unless_available("an_answer_the_board_still_holds_is_listed_apart_from_the_open_questions") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "One", "ONE")]).await;
    h.add("ticket", vec![ticket("ONE-1", "p1", json!({}))]).await;
    let outside = h
        .server
        .client()
        .header("accept", "application/json, text/event-stream")
        .header("x-kanban-client", "home-test")
        .header("x-kanban-client-name", "claude-code");
    let asked = outside
        .post(
            "/mcp/",
            json!({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "ask_person",
                "arguments": {"question": "Which one?", "ticket_id": "ONE-1",
                    "options": [{"key": "a", "label": "A", "suggested": true}, {"key": "b", "label": "B"}]}}}),
        )
        .await;
    assert!(asked.status == 200, "{}", asked.text());
    let body = h.home("", "").await;
    assert!(body.get("answering").is_none(), "{body:#}");
    let id = body["questions"][0]["id"].as_str().expect("the question").to_string();

    let answered = h.c.post(&format!("/questions/{id}/answer"), json!({"key": "a"})).await;
    assert!(answered.status == 200, "{}", answered.text());
    let body = h.home("", "").await;
    assert_eq!(body["questions"].as_array().map(Vec::len), Some(0), "{body:#}");
    assert_eq!(body["answering"][0]["id"], id.as_str(), "{body:#}");
    assert!(body["answering"][0]["undo_left_ms"].as_i64().is_some_and(|left| left > 0), "{body:#}");
    // "Undo" is the answerer's: nobody else is offered it
    assert!(h.home("Minh Le", "").await.get("answering").is_none());
}

#[tokio::test]
async fn next_up_names_no_team_when_there_is_none_or_more_than_one_to_pick() {
    if !skip_unless_available("next_up_names_no_team_when_there_is_none_or_more_than_one_to_pick") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "Kanban Redesign", "KAN"), ("p2", "Notes", "NOT")]).await;
    h.members(&[
        ("a", "p1", "Backend team", "ai"),
        ("b", "p1", "Frontend team", "ai"),
        ("gone", "p2", "Old team", "ai_removed"),
    ])
    .await;
    h.add("ticket", vec![ticket("KAN-1", "p1", json!({}))]).await;
    let next = h.home("Minh Le", "").await["next_up"].clone();
    assert_eq!((&next["team"], &next["teams"]), (&Value::Null, &json!(2)), "two teams");

    // a removed team counts for nothing, also when the ticket still names it
    h.add("ticket", vec![ticket("NOT-1", "p2", json!({"priority": "critical", "assignee": "gone"}))]).await;
    tokio::time::sleep(Duration::from_millis(1100)).await;
    let next = h.home("Minh Le", "").await["next_up"].clone();
    assert_eq!((&next["key"], &next["team"], &next["teams"]), (&json!("NOT-1"), &Value::Null, &json!(0)));
}

#[tokio::test]
async fn next_up_passes_over_a_ticket_somebody_is_on_and_says_whose_it_is() {
    if !skip_unless_available("next_up_passes_over_a_ticket_somebody_is_on_and_says_whose_it_is") {
        return;
    }
    let h = start().await;
    h.projects(&[("p1", "Kanban Redesign", "KAN")]).await;
    h.members(&[
        ("team1", "p1", "Frontend team", "ai"),
        ("an", "p1", "An Nguyen", "human"),
        ("me", "p1", "Minh Le", "human"),
    ])
    .await;
    h.add(
        "ai_team",
        vec![json!({"id": "team1", "project_id": "p1", "provider": "claude-code", "connection": "local",
            "description": "", "persona": "", "config": "{}", "permission_mode": "bypass", "max_parallel": 2,
            "scope": "assigned", "paused": false, "health": "unknown", "created_at": days(30),
            "updated_at": days(30)})],
    )
    .await;
    // the urgent one has a run waiting its turn: a second "Start" must not be offered for it
    h.add(
        "ticket",
        vec![ticket("KAN-1", "p1", json!({"priority": "critical"})), ticket("KAN-2", "p1", json!({"assignee": "an"}))],
    )
    .await;
    h.add("ai_run", vec![run("r1", "KAN-1", json!({"state": "queued", "started_at": null}))]).await;
    let next = h.home("Minh Le", "").await["next_up"].clone();
    assert_eq!(
        (&next["key"], &next["assignee"], &next["project_id"]),
        (&json!("KAN-2"), &json!("An Nguyen"), &json!("p1"))
    );
    assert_eq!(next["team"]["paused"], json!(false));

    // a start would only queue the run: Home says so before anybody clicks
    h.run("UPDATE ai_team SET paused = 1 WHERE id = 'team1'").await;
    tokio::time::sleep(Duration::from_millis(1100)).await;
    assert_eq!(h.home("Minh Le", "").await["next_up"]["team"]["paused"], json!(true));
    assert_eq!(next["team"]["paused"], json!(false));

    // the same when the project's AI is paused as a whole
    h.run("UPDATE ai_team SET paused = 0 WHERE id = 'team1'").await;
    // the server may have made the row of the project's settings by itself before this: then it is changed
    h.run(
        "INSERT INTO ai_project_settings (project_id, paused_all, board_max_parallel, board_at_cap, \
         run_memory_limit_mb, permission_mode, deny_list, lessons_mode, lessons_max, ops) \
         VALUES ('p1', 1, 1, 'pause', 0, 'ask', '[]', 'auto', 0, '{}') \
         ON CONFLICT (project_id) DO UPDATE SET paused_all = 1",
    )
    .await;
    tokio::time::sleep(Duration::from_millis(1100)).await;
    assert_eq!(h.home("Minh Le", "").await["next_up"]["team"]["paused"], json!(true));
}
