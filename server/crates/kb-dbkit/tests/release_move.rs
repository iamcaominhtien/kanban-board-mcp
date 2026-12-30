//! A release in progress keeps its content through a move (issue #484): the goal and the PM's points, the plan's
//! notes with their ticket marks, the last look, the questions and the rows of the other new tables and columns go
//! SQLite → PostgreSQL → SQLite and then SQLite → MariaDB → SQLite. After every leg the values are compared one by
//! one and the release page shows what it showed before.
//!
//! The release is paused and seeded so that the running server changes none of the compared rows by itself.
//!
//! Needs `KANBAN_TEST_POSTGRES_URL` and `KANBAN_TEST_MYSQL_URL` (`scripts/dev-databases.sh start`).

mod common;

use std::path::Path;

use common::{dump_server, dump_sqlite, options, own_database, server_urls, sqlite_exec, wait, wipe};
use kb_db::targets::{self, Target};
use serde_json::{Map, Value, json};
use testkit::{Client, Server, skip_unless_available};

/// The tables this story adds or widens, and the tickets they are about. Not `release_driver`, the story's eighth new
/// table: its row is the lease of whoever drives the releases, and any running server takes and renews it by itself,
/// so only the count of its rows is checked ([`assert_one_lease`]).
const TABLES: [&str; 9] = [
    "ticket",
    "release",
    "release_ticket",
    "ai_question",
    "ticket_check",
    "board_commit",
    "review_finding",
    "mcp_client",
    "ai_account_state",
];

/// Adds one row to a SQLite board; a column that is not named takes its default.
async fn add(path: &Path, table: &str, row: Value) {
    let row = row.as_object().expect("a row");
    let columns: Vec<String> = row.keys().map(|name| format!("\"{name}\"")).collect();
    let marks = vec!["?"; row.len()].join(", ");
    let sql = format!("INSERT INTO \"{table}\" ({}) VALUES ({marks})", columns.join(", "));
    let values: Vec<Value> = row.values().cloned().collect();
    sqlite_exec(path, &sql, &values).await;
}

/// JSON as the board keeps it in a text column.
fn stored(value: Value) -> Value {
    Value::String(value.to_string())
}

async fn made(client: &Client, path: &str, body: Value) -> Value {
    let answer = client.post(path, body).await;
    assert!(answer.status == 200 || answer.status == 201, "{path}: {}", answer.text());
    answer.json()
}

/// A project with a paused release of two tickets, one joined and one that waits. Returns the release's key.
async fn a_release_in_progress(client: &Client, db: &Path) -> String {
    let project = made(client, "/projects", json!({"name": "Sổ quỹ", "prefix": "SQ", "color": "#2E6F40"})).await;
    let project = project["id"].as_str().expect("id").to_string();
    // no morning note: the running server would write it on the release ticket half a minute after its start
    let set = client.patch(&format!("/projects/{project}/ai/alone"), json!({"morning_note": ""})).await;
    assert_eq!(set.status, 200, "{}", set.text());
    let tickets = format!("/projects/{project}/tickets");
    let joined = made(client, &tickets, json!({"title": "Nhập phiếu thu", "status": "done"})).await;
    let waiting = made(client, &tickets, json!({"title": "Xuất file 🎯", "status": "todo"})).await;
    let joined = joined["id"].as_str().expect("id").to_string();
    let waiting = waiting["id"].as_str().expect("id").to_string();
    let release =
        made(client, "/releases", json!({"project_id": project, "title": "Quỹ tháng 12", "version": "2.0"})).await;
    let key = release["key"].as_str().expect("key").to_string();
    let now = kb_base::time::now_iso();
    let mai = json!({"name": "Mai", "person": true});

    let goal = json!({
        "goal": "Thủ quỹ chốt sổ trong 5 phút", "for_whom": "Thủ quỹ", "example": "Chốt tháng 12",
        "done_when": [{"id": "L1", "text": "Số dư khớp ngân hàng", "by": mai}], "last_line": 1,
        "not_this_time": ["Ngoại tệ"], "reject_if": ["Lệch 1 đồng"], "must_not_break": ["Phiếu cũ"],
        "by": {"goal": mai}
    });
    let points = json!({
        "said": "Chốt sổ nhanh và đúng.",
        "points": [
            {"id": "P1", "text": "Đơn vị tiền?", "options": [{"key": "a", "label": "Đồng", "cost": "không", "suggested": true}]},
            {"id": "P2", "text": "Ai được mở lại?", "answer": {"key": null, "text": "Chỉ kế toán trưởng", "by": "Mai", "at": now}}
        ],
        "asked": "run-pm", "wrote": ["run-pm"], "last_point": 2
    });
    let last_look = json!({
        "pass": {"run_id": "run-pass", "state": "done", "at": now, "tickets": [joined], "head": "a1b2", "ended": "c3d4"},
        "bug_passes": 1,
        "left": [{"title": "Tổng lệch khi lọc", "ticket": null, "case": "TC-3"}],
        "decided": [{"at": now, "answer": "Leave them for the next release"}],
        "shown": {(joined.clone()): now},
        "fine": [{"path": "seed/demo.sql", "blobs": ["f00d"]}],
        "brought": "9e8d", "clashed": {"release": "a1b2", "base": "7c6b"}
    });
    sqlite_exec(
        db,
        "UPDATE release SET state = 'paused', base_branch = 'main', pause_reason = ?, approved_by = 'Mai', \
         approved_at = ?, pr_number = 7, pr_url = 'https://example.test/pr/7', goal = ?, points = ?, last_look = ? \
         WHERE ticket_id = ?",
        &[
            stored(json!({"code": "paused", "by": "Mai", "text": "Chờ thứ Hai"})),
            json!(now),
            stored(goal),
            stored(points),
            stored(last_look),
            json!(key),
        ],
    )
    .await;

    add(
        db,
        "release_ticket",
        json!({
            "id": "row-1", "release_id": key, "ticket_id": joined, "position": 1, "state": "in", "attempts": 1,
            "reason": "", "joined_commit": "c3d4", "joined_at": now
        }),
    )
    .await;
    // the note of a waiting ticket: what the reader said of which text, a person's word and the held files
    let note = json!({
        "read": {"run": "run-read", "done": true, "goal": "mark-of-goal", "ticket": "mark-of-ticket",
                 "questions": ["Xuất file kiểu nào?"], "answered": false},
        "anyway": {"by": "Mai", "ticket": "mark-of-ticket"},
        "fine": [{"path": ".env.example", "blobs": ["beef"]}]
    });
    add(
        db,
        "release_ticket",
        json!({
            "id": "row-2", "release_id": key, "ticket_id": waiting, "position": 2, "state": "waiting", "attempts": 0,
            "reason": stored(note), "joined_commit": null, "joined_at": null
        }),
    )
    .await;
    // the running server moves the ticket of a paused release to this status by itself: seeded, so that it has
    // nothing to change while the rows are compared
    sqlite_exec(db, "UPDATE ticket SET status = 'in-progress' WHERE id = ?", &[json!(key)]).await;

    add(db, "release_driver", json!({"id": "driver", "owner": "server-a", "expires_at": "2020-01-01T00:00:00+00:00"}))
        .await;

    let options_text = stored(json!([{"key": "csv", "label": "CSV"}, {"key": "xlsx", "label": "Excel"}]));
    add(
        db,
        "ai_question",
        json!({
            "id": "q-open", "project_id": project, "ticket_id": waiting, "run_id": "run-ba", "asker": "BA",
            "action": null, "level": "stops", "text": "Xuất file kiểu nào? 🎯", "options": options_text,
            "reversible": true, "state": "open", "answer": null, "asked_at": now, "default_at": null,
            "remind_at": null, "answered_at": null, "answered_by": null, "delivered_at": null
        }),
    )
    .await;
    add(
        db,
        "ai_question",
        json!({
            "id": "q-answered", "project_id": project, "ticket_id": joined, "run_id": "run-dev", "asker": "Dev",
            "action": null, "level": "stops", "text": "Làm tròn thế nào?", "options": "[]", "reversible": false,
            "state": "answered", "answer": stored(json!({"text": "Đến hàng đồng"})), "asked_at": now,
            "default_at": null, "remind_at": null, "answered_at": now, "answered_by": "Mai", "delivered_at": now
        }),
    )
    .await;

    add(db, "ticket_check", json!({
        "id": "check-1", "ticket_id": joined, "batch": "b1", "commit": "c3d4", "kind": "test", "command": "npm test",
        "state": "passed", "exit_code": 0, "tail": "3 passed ✓\nđạt", "pid": 4242,
        "pid_started_at": 1_900_000_000_000_i64, "started_at": now, "ended_at": now, "asked_by": "BA",
        "reason": "trước khi ghép", "created_at": now
    }))
    .await;
    add(
        db,
        "board_commit",
        json!({
            "id": "commit-1", "ticket_id": joined, "sha": "c3d4", "kind": "join", "at": now, "run_id": "run-dev"
        }),
    )
    .await;
    add(
        db,
        "review_finding",
        json!({
            "id": "finding-1", "ticket_id": joined, "text": "Thiếu kiểm tra số âm", "must_fix": true, "state": "open",
            "by_name": "Reviewer", "run_id": "run-review", "at": now
        }),
    )
    .await;
    add(
        db,
        "mcp_client",
        json!({
            "id": "client-1", "client_name": "claude-code", "label": "Máy của Mai", "first_seen": now, "last_seen": now,
            "ticket_id": waiting, "project_id": project, "last_action": "read the ticket"
        }),
    )
    .await;
    add(db, "ai_account_state", json!({"key": "claude:default", "keep_five_hour": 40, "keep_week": 0})).await;
    key
}

/// The release page as a window gets it.
async fn page(client: &Client, key: &str) -> Value {
    let answer = client.get(&format!("/releases/{key}")).await;
    assert_eq!(answer.status, 200, "{}", answer.text());
    answer.json()
}

/// Copies the server's database into `target` with the wizard and switches the server to it.
async fn move_to(client: &Client, target: &Target) {
    let body = if target.is_sqlite() {
        json!({"engine": "sqlite", "path": target.path})
    } else {
        let mut body = Value::Object(target.public());
        body["password"] = json!(target.password);
        body
    };
    let check = client.post("/database/move/check", body).await;
    assert_eq!(check.status, 200, "{}", check.text());
    assert_eq!(check.json()["plan"]["problems"], json!([]));
    let confirm = if target.is_sqlite() {
        Path::new(&target.path).file_name().expect("file name").to_string_lossy().into_owned()
    } else {
        target.name.clone()
    };
    let started =
        client.post("/database/move/start", json!({"mode": "copy", "empty_first": true, "confirm": confirm})).await;
    assert_eq!(started.status, 200, "{}", started.text());
    let job = wait(client, &["verified", "verified_with_differences", "failed", "stopped"]).await;
    assert_eq!(job["state"], "verified", "{} {}", job["error"], job["stop"]);
    let switched = client.post("/database/move/switch", json!({})).await;
    assert_eq!(switched.status, 200, "{}", switched.text());
}

/// A value in one form for every engine: a yes or no is 1 or 0 on SQLite and MariaDB, true or false on PostgreSQL,
/// and each engine lists a row's columns in an order of its own.
fn plain(value: &Value) -> Value {
    match value {
        Value::Bool(yes) => json!(i32::from(*yes)),
        Value::Object(fields) => {
            let mut fields: Vec<(String, Value)> = fields.iter().map(|(name, v)| (name.clone(), plain(v))).collect();
            fields.sort_by(|a, b| a.0.cmp(&b.0));
            Value::Object(fields.into_iter().collect())
        }
        other => other.clone(),
    }
}

/// Fails on the first of [`TABLES`] whose rows are not the same, and says which.
fn assert_same_rows(what: &str, got: &[(&str, Vec<String>)], wanted: &[(&str, Vec<String>)]) {
    for (got, wanted) in got.iter().zip(wanted) {
        assert_eq!(got, wanted, "{what}");
    }
}

/// The lease came along, whoever holds it by now.
fn assert_one_lease(what: &str, dump: &Map<String, Value>) {
    assert_eq!(dump["release_driver"].as_array().expect("rows").len(), 1, "{what}: the driver's lease");
}

/// The rows of [`TABLES`], each table's in one order. A server database gives a row as JSON text.
fn content(dump: &Map<String, Value>) -> Vec<(&'static str, Vec<String>)> {
    TABLES
        .iter()
        .map(|table| {
            let mut rows: Vec<String> = dump[*table]
                .as_array()
                .expect("rows")
                .iter()
                .map(|row| match row {
                    Value::String(text) => serde_json::from_str(text).expect("row json"),
                    other => other.clone(),
                })
                .map(|row| plain(&row).to_string())
                .collect();
            rows.sort();
            (*table, rows)
        })
        .collect()
}

#[tokio::test]
async fn a_release_in_progress_is_the_same_after_a_move_to_postgresql_and_to_mariadb_and_back() {
    let name = "a_release_in_progress_is_the_same_after_a_move_to_postgresql_and_to_mariadb_and_back";
    let Some((pg, my)) = server_urls(name) else { return };
    if !skip_unless_available(name) {
        return;
    }
    let tmp = tempfile::tempdir().expect("tmp");
    let server = Server::start_with(options(tmp.path())).await;
    let client = server.client();
    let key = a_release_in_progress(&client, &server.db_path()).await;

    let shown = page(&client, &key).await;
    // the page reads what was put in: otherwise "the same page" would say nothing
    assert_eq!(shown["state"], "paused");
    assert_eq!(shown["goal"]["goal"], "Thủ quỹ chốt sổ trong 5 phút");
    assert_eq!(shown["points"][1]["answer"]["text"], "Chỉ kế toán trưởng");
    assert_eq!(shown["pause_reason"]["text"], "Chờ thứ Hai");
    assert_eq!((&shown["pr_number"], &shown["questions"]), (&json!(7), &json!(1)));
    assert_eq!(shown["tickets"][0]["state"], "in");
    assert!(shown["tickets"][0]["shown_at"].is_string(), "the last look was not read: {shown}");
    assert_eq!(shown["tickets"][1]["state"], "waiting");
    let asked = shown["asked"].to_string();
    for words in ["Đến hàng đồng", "Leave them for the next release"] {
        assert!(asked.contains(words), "{words} is not in {asked}");
    }

    let original = content(&dump_sqlite(&server.db_path()).await);
    for (table, rows) in &original {
        assert!(!rows.is_empty(), "{table} is empty: the move would prove nothing about it");
    }

    for (url, engine) in [(&pg, "postgresql"), (&my, "mariadb")] {
        let server_url = own_database(url, "kanban_dbkit_release").await;
        move_to(&client, &targets::from_url(&server_url).expect("target")).await;
        let there = dump_server(&server_url).await;
        assert_same_rows(&format!("on {engine}"), &content(&there), &original);
        assert_one_lease(&format!("on {engine}"), &there);
        assert_eq!(page(&client, &key).await, shown, "the release page on {engine}");

        let back = tmp.path().join(format!("back-from-{engine}.db"));
        move_to(&client, &Target::sqlite(back.to_string_lossy().into_owned())).await;
        let returned = dump_sqlite(&back).await;
        assert_same_rows(&format!("back from {engine}"), &content(&returned), &original);
        assert_one_lease(&format!("back from {engine}"), &returned);
        assert_eq!(page(&client, &key).await, shown, "the release page back from {engine}");
        wipe(&server_url).await;
    }
}
