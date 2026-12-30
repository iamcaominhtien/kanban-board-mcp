//! The questions of the AI (ticket #491), through the real server with the stand-in CLI and the test clock: asking
//! with options, ten seconds to take an answer back, "later", the suggestion taken after the waiting time, and one
//! resume with every answer.

// Unix only: it starts shell scripts, makes files executable or links them (Windows CI only compiles the tests).
// Debug only: a release build has no test clock.
#![cfg(all(unix, debug_assertions))]

mod common;

use std::time::Duration;

use chrono::{DateTime, TimeDelta, Utc};
use common::{Fixture, exec, id, insert, project, runner, scalar, sign_in, start_with_clock, ticket, wait_run};
use serde_json::{Value, json};
use testkit::{Client, Events, Resp};

const TOKEN: &str = "kbr_questions_test";

struct Board {
    f: Fixture,
    pid: String,
    team: String,
}

async fn board(name: &str, extra: &[(&str, &str)]) -> Option<Board> {
    let f = start_with_clock(name, extra).await?;
    sign_in(&f);
    let (pid, _) = project(&f.c).await;
    let team = id(&runner(&f, &pid, "Frontend team", json!({})).await);
    Some(Board { f, pid, team })
}

impl Board {
    async fn ticket(&self, title: &str) -> String {
        ticket(&self.f.c, &self.pid, title, "todo").await
    }

    /// A run that the test speaks for: `ai_run` calls with its token.
    async fn run(&self, ticket_id: &str, run_id: &str) {
        let token = format!("{TOKEN}_{run_id}");
        let hash = kb_ai::guard::token_hash(&token);
        let row = json!({
            "id": run_id, "project_id": self.pid, "ticket_id": ticket_id, "member_id": self.team, "kind": "team",
            "number": 1, "mode": "work", "trigger": "assign", "state": "running", "started_by": "An Nguyen",
            "instruction": "", "queued_at": common::NOW, "report": "{}", "files": "[]", "tokens_in": 0,
            "tokens_out": 0, "cost_usd": 0.0, "metered": false, "paused": false, "restarts": "[]", "retries": "[]",
            "steps_count": 0, "live": false, "depth": 0, "token_hash": hash,
        });
        insert(&self.f.server, "ai_run", &row).await;
    }

    /// `ai_run(action='ask', ...)` from that run: `Ok` what it answered, `Err` the tool's error text.
    async fn ask(&self, run_id: &str, args: Value) -> Result<Value, String> {
        let mut args = args;
        args["action"] = json!("ask");
        let mcp = self.f.server.mcp().bearer(&format!("{TOKEN}_{run_id}"));
        let out = mcp.call_tool("ai_run", args).await;
        if out.is_error {
            return Err(out.text);
        }
        Ok(out.json())
    }

    async fn questions(&self, query: &str) -> Vec<Value> {
        let path = format!("/projects/{}/questions{query}", self.pid);
        let r = self.f.c.get(&path).await;
        r.assert_status(200);
        r.json().as_array().cloned().expect("a list")
    }

    async fn only(&self) -> Value {
        let mut all = self.questions("").await;
        assert_eq!(all.len(), 1, "{all:?}");
        all.remove(0)
    }

    async fn question(&self, ticket_id: &str) -> Value {
        let mut all = self.questions(&format!("?ticket={ticket_id}")).await;
        assert_eq!(all.len(), 1, "{all:?}");
        all.remove(0)
    }

    /// The real time plus what the test clock was moved.
    fn now(&self) -> DateTime<Utc> {
        Utc::now() + TimeDelta::seconds(self.f.server.clock().seconds())
    }

    /// Moves the server's clock on.
    fn forward(&self, seconds: i64) {
        let clock = self.f.server.clock();
        clock.set_seconds(clock.seconds() + seconds);
    }

    async fn state_becomes(&self, ticket_id: &str, state: &str) -> Value {
        for _ in 0..150 {
            let row = self.question(ticket_id).await;
            if row["state"] == state {
                return row;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        panic!("never {state}: {}\n{}", self.question(ticket_id).await, self.f.server.output());
    }

    async fn wait_setting(&self, minutes: i64) {
        let path = format!("/projects/{}/ai/settings", self.pid);
        let r = self.f.c.patch(&path, json!({"ops": {"question_wait_minutes": minutes}})).await;
        r.assert_status(200);
    }
}

async fn answer(c: &Client, question: &Value, body: Value) -> Resp {
    c.post(&format!("/questions/{}/answer", id(question)), body).await
}

async fn act(c: &Client, question: &Value, what: &str) -> Resp {
    c.post_empty(&format!("/questions/{}/{what}", id(question))).await
}

fn time(value: &Value) -> DateTime<Utc> {
    let text = value.as_str().unwrap_or_else(|| panic!("no time in {value}"));
    DateTime::parse_from_rfc3339(text).unwrap_or_else(|e| panic!("{text}: {e}")).with_timezone(&Utc)
}

fn close_to(value: &Value, want: DateTime<Utc>) {
    let got = time(value);
    assert!((got - want).num_seconds().abs() <= 5, "{got} is not {want}");
}

fn two_options() -> Value {
    json!([
        {"key": "leave", "label": "Leave it for 5.13", "cost": "The other 10 can go out in 5.12.", "suggested": true},
        {"key": "retry", "label": "Try once more", "cost": "About 2 more hours of work. The release waits."},
    ])
}

fn leave_or_retry(reversible: bool) -> Value {
    json!({"question": "Leave the note about hidden tickets for 5.13, or try once more?",
           "options": two_options(), "reversible": reversible})
}

#[tokio::test]
async fn an_ask_gives_the_row_of_the_example_and_an_answer_has_ten_seconds() {
    let Some(b) = board("an_ask_gives_the_row_of_the_example", &[]).await else { return };
    let t = b.ticket("Release notes").await;
    b.run(&t, "run_a").await;
    let said = b.ask("run_a", leave_or_retry(true)).await.expect("asked");
    assert_eq!(said["next"], "Stop now and end your turn. The board resumes this run with the answer.");

    let row = b.only().await;
    assert_eq!(row["ticket_id"], t.as_str());
    assert_eq!(row["asker"]["kind"], "team");
    assert_eq!(row["asker"]["team"], "Frontend team");
    assert_eq!((&row["level"], &row["reversible"], &row["state"]), (&json!("stops"), &json!(true), &json!("open")));
    assert_eq!(row["blocks"], 0);
    assert_eq!(
        row["options"][0],
        json!({"key": "leave", "label": "Leave it for 5.13", "cost": "The other 10 can go out in 5.12.",
               "suggested": true, "needs_reason": false})
    );
    assert_eq!(row["options"][1]["suggested"], false);
    assert_eq!(time(&row["default_at"]) - time(&row["asked_at"]), TimeDelta::minutes(10));
    // the run keeps the old record too
    let old = scalar(&b.f.server, "SELECT question FROM ai_run WHERE id = ?", &[json!("run_a")]).await;
    assert!(old.as_str().unwrap_or_default().contains("Leave it for 5.13"), "{old}");

    let r = answer(&b.f.c, &row, json!({"key": "leave"})).await;
    r.assert_status(200);
    let got = r.json();
    assert_eq!((&got["state"], &got["answered_by"]), (&json!("answering"), &json!("Admin")));
    close_to(&got["undo_until"], b.now() + TimeDelta::seconds(10));
    // what is left is the board's own count: a window needs no clock of its own to show it
    let left = |row: &Value| row["undo_left_ms"].as_i64().unwrap_or(-1);
    assert!((5_000..=10_000).contains(&left(&got)), "{got}");
    tokio::time::sleep(Duration::from_millis(300)).await;
    let read = b.question(&t).await;
    assert!(left(&read) >= 0 && left(&read) <= left(&got) - 300, "{read}");
    assert_eq!(row["undo_left_ms"], Value::Null, "only an answer can be taken back");
    assert!(b.questions("").await.is_empty(), "the list holds only open questions");

    let second = answer(&b.f.c, &row, json!({"key": "retry"})).await;
    second.assert_status(409);
    assert_eq!(second.json()["detail"], "Answered by Admin");

    let other = b.f.c.clone().header("X-Actor", "Ha Nguyen");
    let not_theirs = act(&other, &row, "undo").await;
    not_theirs.assert_status(409);
    assert_eq!(not_theirs.json()["detail"], "Answered by Admin");
    // the board's own user and the member "Admin" are shown as one person, so either may take it back
    let admin = b.f.c.clone().header("X-Actor", "Admin");
    let undone = act(&admin, &row, "undo").await;
    undone.assert_status(200);
    assert_eq!(undone.json()["state"], "open");
    assert!(time(&undone.json()["default_at"]) >= time(&row["default_at"]));

    answer(&b.f.c, &row, json!({"key": "retry"})).await.assert_status(200);
    b.forward(11);
    let late = act(&b.f.c, &row, "undo").await;
    late.assert_status(409);
    assert_eq!(late.json()["detail"], "Already sent");
    let sent = b.state_becomes(&t, "answered").await;
    assert_eq!(sent["answer"]["key"], "retry");
}

#[tokio::test]
async fn what_an_answer_and_an_ask_may_say() {
    let Some(b) = board("what_an_answer_and_an_ask_may_say", &[]).await else { return };
    let t = b.ticket("Release notes").await;
    b.run(&t, "run_a").await;
    let many: Vec<Value> = (1..=7).map(|n| json!(n.to_string())).collect();
    let err = b.ask("run_a", json!({"question": "Which?", "options": many})).await.expect_err("seven options");
    assert!(err.contains("At most 6 options."), "{err}");
    let err = b.ask("run_a", json!({"question": "Which?", "level": "can_wait"})).await.expect_err("no suggestion");
    assert!(err.contains("needs one suggested option"), "{err}");
    let err = b.ask("run_a", json!({"question": "Which?", "level": "soon"})).await.expect_err("a level");
    assert!(err.contains("`level` is stops or can_wait."), "{err}");

    b.ask("run_a", json!({"question": "Which name?"})).await.expect("asked");
    b.ask("run_a", json!({"question": "Which name?"})).await.expect("the same again");
    let row = b.only().await;
    assert_eq!((&row["options"], &row["default_at"]), (&json!([]), &Value::Null));
    answer(&b.f.c, &row, json!({})).await.assert_status(422);
    answer(&b.f.c, &row, json!({"key": "yes"})).await.assert_status(422);
    b.f.c.post("/questions/nope/answer", json!({"text": "x"})).await.assert_status(404);
    b.f.c.get("/projects/nope/questions").await.assert_status(404);
    let r = answer(&b.f.c, &row, json!({"text": "Kanban"})).await;
    r.assert_status(200);
    assert_eq!(r.json()["answer"], json!({"text": "Kanban"}));
}

#[tokio::test]
async fn the_clock_takes_the_suggestion_only_of_a_question_that_can_be_undone() {
    let name = "the_clock_takes_the_suggestion";
    let Some(b) = board(name, &[]).await else { return };
    let (t1, t2) = (b.ticket("Can be undone").await, b.ticket("Cannot be undone").await);
    b.run(&t1, "run_a").await;
    b.run(&t2, "run_b").await;
    b.ask("run_a", leave_or_retry(true)).await.expect("asked");
    b.ask("run_b", leave_or_retry(false)).await.expect("asked");
    assert_eq!(b.question(&t2).await["default_at"], Value::Null);

    // the first run is over: the suggestion is then what the work went on with, not an answer still to be sent
    exec(&b.f.server, "UPDATE ai_run SET state = 'finished' WHERE id = ?", &[json!("run_a")]).await;
    b.forward(9 * 60);
    tokio::time::sleep(Duration::from_secs(3)).await;
    assert_eq!(b.question(&t1).await["state"], "open", "not before ten minutes");
    b.forward(61);
    let row = b.state_becomes(&t1, "defaulted").await;
    assert_eq!((&row["answer"]["key"], &row["answered_by"]), (&json!("leave"), &Value::Null));
    for _ in 0..50 {
        let sent =
            scalar(&b.f.server, "SELECT COUNT(delivered_at) FROM ai_question WHERE id = ?", &[json!(id(&row))]).await;
        if sent == 1 {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }

    // changed, taken back and answered again: the work went on with the suggestion, so it is still a change
    let changed = answer(&b.f.c, &row, json!({"key": "retry"})).await;
    changed.assert_status(200);
    assert_eq!(changed.json()["changed"], true);
    let undone = b.f.c.post_empty(&format!("/questions/{}/undo", id(&row))).await.json();
    assert_eq!(
        (&undone["state"], &undone["answer"], &undone["changed"]),
        (&json!("open"), &Value::Null, &json!(false))
    );
    let again = answer(&b.f.c, &row, json!({"key": "retry"})).await;
    again.assert_status(200);
    assert_eq!(again.json()["changed"], true, "the team gets it as a message, it does not go on a second time");

    b.forward(24 * 3600);
    tokio::time::sleep(Duration::from_secs(3)).await;
    assert_eq!(b.question(&t2).await["state"], "open", "it waits without end");
}

#[tokio::test]
async fn later_and_undo_never_shorten_the_wait() {
    let Some(b) = board("later_and_undo_never_shorten_the_wait", &[]).await else { return };
    for (n, (wait, reversible)) in [(0, true), (10, true), (60, true), (10, false)].into_iter().enumerate() {
        b.wait_setting(wait).await;
        let t = b.ticket(&format!("Waits {wait}, undo {reversible}")).await;
        let run = format!("run_{n}");
        b.run(&t, &run).await;
        b.ask(&run, leave_or_retry(reversible)).await.expect("asked");
        let row = b.question(&t).await;
        let timed = wait > 0 && reversible;
        assert_eq!(row["default_at"].is_null(), !timed, "{row}");

        let put_off = act(&b.f.c, &row, "later").await;
        put_off.assert_status(200);
        let put_off = put_off.json();
        close_to(&put_off["remind_at"], b.now() + TimeDelta::minutes(10));
        if timed {
            // remind_at + the waiting time, and never earlier than it was
            assert_eq!(time(&put_off["default_at"]), time(&put_off["remind_at"]) + TimeDelta::minutes(wait));
            assert!(time(&put_off["default_at"]) > time(&row["default_at"]));
        } else {
            assert_eq!(put_off["default_at"], Value::Null);
        }

        answer(&b.f.c, &row, json!({"key": "retry"})).await.assert_status(200);
        let undone = act(&b.f.c, &row, "undo").await.json();
        if timed {
            assert!(time(&undone["default_at"]) >= time(&put_off["default_at"]), "{undone}");
        } else {
            assert_eq!(undone["default_at"], Value::Null);
        }
    }
}

/// Whether the board tells open windows to refetch tickets before it falls silent for ten seconds.
async fn says_ticket_changed(events: &mut Events) -> bool {
    while let Some(data) = events.next(Duration::from_secs(10)).await {
        let event: Value = serde_json::from_str(&data).unwrap_or_default();
        if event["type"] == "invalidate" && event["topics"] == json!(["tickets"]) {
            return true;
        }
    }
    false
}

#[tokio::test]
async fn a_report_with_two_asks_resumes_the_run_once_with_both_answers() {
    let asks = json!([
        {"text": "Leave the note for 5.13?", "options": two_options()},
        "What should the note say?",
    ])
    .to_string();
    let env = [("FAKE_CLAUDE_MODE", "v2"), ("FAKE_CLAUDE_V2_ASKS", asks.as_str())];
    let Some(b) = board("a_report_with_two_asks", &env).await else { return };
    let t = b.ticket("Release notes").await;
    b.f.c.patch(&format!("/tickets/{t}"), json!({"assignee": b.team})).await.assert_status(200);
    let run = wait_run(&b.f.c, &t, &["needs_input"]).await;
    assert_eq!(run["question"]["options"], json!(["Leave it for 5.13", "Try once more"]));

    let rows = b.questions("").await;
    assert_eq!(rows.len(), 2, "{rows:?}");
    assert_eq!((&rows[0]["text"], &rows[0]["waits_for_other"]), (&json!("Leave the note for 5.13?"), &json!(true)));
    assert_eq!(rows[0]["options"].as_array().map(Vec::len), Some(2));
    assert_eq!(rows[1]["options"], json!([]));

    answer(&b.f.c, &rows[0], json!({"key": "leave"})).await.assert_status(200);
    b.forward(11);
    for _ in 0..40 {
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    let still = wait_run(&b.f.c, &t, &["needs_input"]).await;
    assert_eq!(still["id"], run["id"], "one answer of two does not resume");

    answer(&b.f.c, &rows[1], json!({"text": "Hidden tickets are kept."})).await.assert_status(200);
    let mut events = b.f.c.events().await;
    b.forward(11);
    // the answer goes out without a request, so nothing else tells an open window that the ticket changed
    assert!(says_ticket_changed(&mut events).await, "no announcement for the ticket");
    let done = wait_run(&b.f.c, &t, &["finished"]).await;
    assert_eq!(done["id"], run["id"]);
    let said = done["answer"].as_str().unwrap_or_default();
    assert!(said.contains("Leave it for 5.13") && said.contains("Hidden tickets are kept."), "{said}");
    let ticket_now = b.f.c.get(&format!("/tickets/{t}")).await.json();
    let comments = ticket_now["comments"].as_array().expect("comments");
    let answers = comments.iter().filter(|c| c["text"].as_str().unwrap_or_default().starts_with("**Answers:**"));
    assert_eq!(answers.count(), 1, "{comments:?}");
    let turns = scalar(&b.f.server, "SELECT COUNT(*) FROM ai_run WHERE ticket_id = ?", &[json!(t)]).await;
    assert_eq!(turns, 1);
}

#[tokio::test]
async fn an_answer_on_the_old_route_closes_the_row_at_once() {
    let env = [("FAKE_CLAUDE_MODE", "v2"), ("FAKE_CLAUDE_V2_ASKS", r#"["Which database?"]"#)];
    let Some(b) = board("an_answer_on_the_old_route_closes_the_row", &env).await else { return };
    let t = b.ticket("Pick a database").await;
    b.f.c.patch(&format!("/tickets/{t}"), json!({"assignee": b.team})).await.assert_status(200);
    let run = wait_run(&b.f.c, &t, &["needs_input"]).await;
    let row = b.only().await;
    let r = b.f.c.post(&format!("/ai/runs/{}/answer", id(&run)), json!({"text": "SQLite"})).await;
    r.assert_status(200);
    let closed = b.question(&t).await;
    assert_eq!((&closed["id"], &closed["state"]), (&row["id"], &json!("answered")));
    assert_eq!(closed["answer"], json!({"text": "SQLite"}));
    wait_run(&b.f.c, &t, &["finished"]).await;
}

#[tokio::test]
async fn a_message_in_the_ticket_chat_closes_the_row_with_the_persons_words() {
    let env = [("FAKE_CLAUDE_MODE", "v2"), ("FAKE_CLAUDE_V2_ASKS", r#"["Which database?"]"#)];
    let Some(b) = board("a_message_in_the_ticket_chat_closes_the_row", &env).await else { return };
    let t = b.ticket("Pick a database").await;
    b.f.c.patch(&format!("/tickets/{t}"), json!({"assignee": b.team})).await.assert_status(200);
    wait_run(&b.f.c, &t, &["needs_input"]).await;
    let chat = b.f.c.post_empty(&format!("/ai/scopes/ticket/{t}/chat")).await;
    assert!(chat.status < 300, "{}: {}", chat.status, chat.text());
    let path = format!("/ai/assist/chats/{}/messages", id(&chat.json()));
    let r = b.f.c.post(&path, json!({"text": "Use SQLite", "mode": "ask"})).await;
    assert!(r.status < 300, "{}: {}", r.status, r.text());
    let closed = b.question(&t).await;
    assert_eq!((&closed["state"], &closed["answer"]), (&json!("answered"), &json!({"text": "Use SQLite"})));
    wait_run(&b.f.c, &t, &["finished"]).await;
}

#[tokio::test]
async fn a_question_that_can_wait_closes_when_its_ticket_is_done() {
    let Some(b) = board("a_question_that_can_wait", &[]).await else { return };
    let t = b.ticket("Release notes").await;
    b.run(&t, "run_a").await;
    let said = b.ask("run_a", json!({"question": "Which?", "level": "can_wait", "options": two_options()})).await;
    assert_eq!(said.expect("asked")["next"], "Go on with your suggestion; the person can change it.");
    let row = b.only().await;
    assert_eq!((&row["level"], &row["default_at"]), (&json!("can_wait"), &Value::Null));
    let old = scalar(&b.f.server, "SELECT question FROM ai_run WHERE id = ?", &[json!("run_a")]).await;
    assert_eq!(old, Value::Null, "the run does not wait");
    b.f.c.patch(&format!("/tickets/{t}"), json!({"status": "done"})).await.assert_status(200);
    let closed = b.state_becomes(&t, "defaulted").await;
    assert_eq!(closed["answer"]["key"], "leave");
    let r = answer(&b.f.c, &closed, json!({"key": "retry"})).await;
    r.assert_status(409);
}

#[tokio::test]
async fn a_cancelled_run_and_a_deleted_ticket_withdraw_their_questions() {
    let Some(b) = board("a_cancelled_run_and_a_deleted_ticket", &[]).await else { return };
    let (t1, t2) = (b.ticket("Cancelled").await, b.ticket("Deleted").await);
    b.run(&t1, "run_a").await;
    b.run(&t2, "run_b").await;
    b.ask("run_a", leave_or_retry(true)).await.expect("asked");
    b.ask("run_b", leave_or_retry(true)).await.expect("asked");
    b.f.c.post_empty("/ai/runs/run_a/cancel").await.assert_status(200);
    assert_eq!(b.question(&t1).await["state"], "withdrawn");
    b.f.c.delete(&format!("/tickets/{t2}")).await.assert_status(204);
    assert!(b.questions("").await.is_empty());
    let all = b.f.c.get("/questions").await.json();
    assert_eq!(all, json!([]));
    let withdrawn = b.f.c.get("/questions?state=withdrawn").await.json();
    let mut said: Vec<(&str, bool)> = withdrawn
        .as_array()
        .expect("rows")
        .iter()
        .map(|q| (q["ticket_id"].as_str().expect("ticket"), q["ticket_deleted"] == json!(true)))
        .collect();
    said.sort_unstable();
    let mut want = vec![(t1.as_str(), false), (t2.as_str(), true)];
    want.sort_unstable();
    assert_eq!(said, want);
}

#[tokio::test]
async fn the_most_blocking_question_comes_first() {
    let Some(b) = board("the_most_blocking_question_comes_first", &[]).await else { return };
    let mut tickets = Vec::new();
    for title in ["Old", "Blocks two", "Blocked", "Blocked through it"] {
        tickets.push(b.ticket(title).await);
    }
    for (blocker, blocked) in [(1, 2), (2, 3)] {
        let path = format!("/tickets/{}/blocks/{}", tickets[blocker], tickets[blocked]);
        let r = b.f.c.post_empty(&path).await;
        assert!(r.status < 300, "{}: {}", r.status, r.text());
    }
    for (n, t) in tickets.iter().take(2).enumerate() {
        let run = format!("run_{n}");
        b.run(t, &run).await;
        b.ask(&run, json!({"question": format!("Question {n}?")})).await.expect("asked");
    }
    let rows = b.questions("?state=open").await;
    let got: Vec<(&str, u64)> =
        rows.iter().map(|r| (r["text"].as_str().unwrap_or(""), r["blocks"].as_u64().unwrap_or(99))).collect();
    assert_eq!(got, [("Question 1?", 2), ("Question 0?", 0)]);
}

#[tokio::test]
async fn an_answer_given_just_before_a_stop_goes_out_at_the_next_start() {
    let Some(b) = board("an_answer_given_just_before_a_stop", &[]).await else { return };
    let t = b.ticket("Release notes").await;
    // a row as a stopped board left it: answered one second ago, not sent
    let now = b.now();
    let row = json!({
        "id": "q_stop", "project_id": b.pid, "ticket_id": t, "asker": "{\"kind\": \"board\"}",
        "action": "{\"kind\": \"test\"}", "level": "stops", "text": "Accept it?",
        "options": "[{\"key\": \"yes\", \"label\": \"Accept\", \"needs_reason\": true}]", "reversible": false,
        "state": "open", "asked_at": now.to_rfc3339(),
    });
    insert(&b.f.server, "ai_question", &row).await;
    let q = json!({"id": "q_stop"});
    answer(&b.f.c, &q, json!({"key": "yes"})).await.assert_status(422);
    answer(&b.f.c, &q, json!({"text": "because"})).await.assert_status(422);
    answer(&b.f.c, &q, json!({"key": "yes", "text": "It is fine."})).await.assert_status(200);
    b.forward(11);
    let done = b.state_becomes(&t, "answered").await;
    assert_eq!(done["answer"], json!({"key": "yes", "label": "Accept", "text": "It is fine."}));
    for _ in 0..100 {
        let ticket_now = b.f.c.get(&format!("/tickets/{t}")).await.json();
        let comments = ticket_now["comments"].as_array().expect("comments");
        if comments.iter().any(|c| c["text"] == "Test action: yes It is fine.") {
            return;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    panic!("the board never did what the answer says\n{}", b.f.server.output());
}

#[tokio::test]
async fn a_member_who_may_only_read_cannot_answer_for_the_project() {
    let Some(b) = board("a_member_who_may_only_read", &[]).await else { return };
    let ticket = b.ticket("Read only").await;
    b.run(&ticket, "run_a").await;
    b.ask("run_a", leave_or_retry(true)).await.expect("asked");
    let id = b.question(&ticket).await["id"].as_str().expect("id").to_string();
    let members = format!("/projects/{}/members", b.pid);
    let vy = b.f.c.post(&members, json!({"name": "Vy Tran"})).await.json();
    let role = format!("{members}/{}", vy["id"].as_str().expect("id"));
    b.f.c.patch(&role, json!({"role": "viewer"})).await.assert_status(200);
    let viewer = b.f.c.clone().header("X-Actor", "Vy Tran");
    let answer = viewer.post(&format!("/questions/{id}/answer"), json!({"key": "1"})).await;
    answer.assert_status(403);
    assert_eq!(answer.json()["detail"], json!("You can read this project, not answer for it."));
    viewer.post_empty(&format!("/questions/{id}/later")).await.assert_status(403);
    viewer.post_empty(&format!("/questions/{id}/undo")).await.assert_status(403);
    assert_eq!(b.question(&ticket).await["state"], "open");
    viewer.post_empty("/questions/q_none/undo").await.assert_status(404);
    // the routes the bell and the run panel use answer too
    let refused = viewer.post("/ai/runs/run_a/answer", json!({"text": "Yes"})).await;
    refused.assert_status(403);
    exec(&b.f.server, "UPDATE ai_run SET state = 'needs_input' WHERE id = ?", &[json!("run_a")]).await;
    let refused = viewer.post("/ai/runs/run_a/message", json!({"text": "Yes"})).await;
    refused.assert_status(403);
    assert_eq!(b.question(&ticket).await["state"], "open");
}

/// A run that asks two things through its report, and the two rows.
async fn two_asks(name: &str) -> Option<(Board, String, Value, Vec<Value>)> {
    let asks = json!([{"text": "Leave the note for 5.13?", "options": two_options()}, "What should it say?"]);
    let asks = asks.to_string();
    let env = [("FAKE_CLAUDE_MODE", "v2"), ("FAKE_CLAUDE_V2_ASKS", asks.as_str())];
    let b = board(name, &env).await?;
    let t = b.ticket("Release notes").await;
    b.f.c.patch(&format!("/tickets/{t}"), json!({"assignee": b.team})).await.assert_status(200);
    let run = wait_run(&b.f.c, &t, &["needs_input"]).await;
    let rows = b.questions("").await;
    assert_eq!(rows.len(), 2, "{rows:?}");
    Some((b, t, run, rows))
}

#[tokio::test]
async fn a_stopped_run_is_not_started_again_by_an_answer_it_never_got() {
    let Some((b, t, run, rows)) = two_asks("a_stopped_run_is_not_started_again").await else { return };
    answer(&b.f.c, &rows[0], json!({"key": "leave"})).await.assert_status(200);
    b.forward(11);
    for _ in 0..30 {
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    b.f.c.post_empty(&format!("/ai/runs/{}/cancel", id(&run))).await.assert_status(200);
    for _ in 0..50 {
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    let runs = scalar(&b.f.server, "SELECT COUNT(*) FROM ai_run WHERE ticket_id = ?", &[json!(t)]).await;
    assert_eq!(runs, 1, "{}", b.f.server.output());
    let all = b.questions(&format!("?ticket={t}")).await;
    assert!(all.iter().all(|q| q["state"] == "withdrawn"), "{all:?}");
}

#[tokio::test]
async fn words_typed_to_the_run_do_not_overwrite_an_answer_on_its_way() {
    let Some((b, t, run, rows)) = two_asks("words_do_not_overwrite_an_answer").await else { return };
    answer(&b.f.c, &rows[0], json!({"key": "leave"})).await.assert_status(200);
    let path = format!("/ai/runs/{}/answer", id(&run));
    b.f.c.post(&path, json!({"text": "Keep it short."})).await.assert_status(200);
    let all = b.questions(&format!("?ticket={t}")).await;
    let of = |text: &str| all.iter().find(|q| q["text"] == text).unwrap_or_else(|| panic!("{all:?}")).clone();
    let first = of("Leave the note for 5.13?");
    assert_eq!((&first["state"], &first["answer"]["key"]), (&json!("answered"), &json!("leave")));
    assert_eq!(of("What should it say?")["answer"], json!({"text": "Keep it short."}));
    // sent with the words, so it cannot be taken back
    act(&b.f.c, &rows[0], "undo").await.assert_status(409);
    let done = wait_run(&b.f.c, &t, &["finished"]).await;
    // the run keeps everything it was started with: a board stopped while starting repeats all of it
    let kept = done["answer"].as_str().unwrap_or_default();
    let (choice, words) = (kept.find("Leave it for 5.13"), kept.find("Keep it short."));
    assert!(choice.is_some() && choice < words, "the choice, then the words: {kept}");
}

#[tokio::test]
async fn a_suggestion_not_yet_sent_is_replaced_not_changed() {
    let Some(b) = board("a_suggestion_not_yet_sent", &[]).await else { return };
    let t = b.ticket("Release notes").await;
    b.run(&t, "run_a").await;
    b.ask("run_a", leave_or_retry(true)).await.expect("asked");
    b.ask("run_a", json!({"question": "What else?"})).await.expect("asked");
    b.forward(10 * 60 + 5);
    let mut taken = Value::Null;
    for _ in 0..100 {
        let all = b.questions(&format!("?ticket={t}")).await;
        if let Some(row) = all.iter().find(|q| q["state"] == "defaulted") {
            taken = row.clone();
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    assert_eq!(taken["waits_for_other"], true, "{taken}");
    let r = answer(&b.f.c, &taken, json!({"key": "retry"})).await;
    r.assert_status(200);
    assert_eq!(r.json()["changed"], false, "the run has not gone on with the suggestion yet");
}

#[tokio::test]
async fn the_clock_takes_no_suggestion_while_ai_is_paused() {
    let Some(b) = board("the_clock_takes_no_suggestion_while_paused", &[]).await else { return };
    let t = b.ticket("Release notes").await;
    b.run(&t, "run_a").await;
    b.ask("run_a", leave_or_retry(true)).await.expect("asked");
    let pause = format!("/projects/{}/ai/pause-all", b.pid);
    b.f.c.post(&pause, json!({"cancel_running": false})).await.assert_status(200);
    b.forward(10 * 60 + 5);
    for _ in 0..40 {
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    let held = b.question(&t).await;
    assert_eq!(held["state"], "open");
    assert!(time(&held["default_at"]) > b.now(), "it is put off, not left in the past: {held}");
    b.f.c.post_empty(&format!("/projects/{}/ai/resume-all", b.pid)).await.assert_status(200);
    b.forward(5 * 60 + 5);
    b.state_becomes(&t, "defaulted").await;
}

#[tokio::test]
async fn the_bell_offers_no_one_click_answer_when_there_are_two_questions() {
    let Some((b, ..)) = two_asks("the_bell_offers_no_one_click_answer").await else { return };
    for _ in 0..100 {
        let data = scalar(&b.f.server, "SELECT MAX(data) FROM notification WHERE kind = ?", &[json!("question")]).await;
        if let Some(data) = data.as_str() {
            let data: Value = serde_json::from_str(data).expect("json");
            assert_eq!(data["options"], json!([]), "{data}");
            return;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    panic!("no notification\n{}", b.f.server.output());
}
