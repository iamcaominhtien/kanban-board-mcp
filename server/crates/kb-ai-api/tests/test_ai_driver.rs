//! The driver of the releases (issue #497) on a real server with the stand-in CLI: which ticket starts next, what
//! becomes of one that fails, the two questions of the board, the usage a person keeps, and a board that is killed. The
//! order of the starts is read from the database.

// Unix only: it starts shell commands (Windows CI only compiles the tests). Debug only: a release build has no test
// clock.
#![cfg(all(unix, debug_assertions))]

mod common;

use std::time::Duration;

use common::releases::{Board, draft_on, git, reading};
use common::{another, column, exec, runner_in, scalar, ticket, until, wait_run};
use serde_json::{Value, json};

/// The checks: they fail while the work left `red.txt`.
const TEST: &str = "if [ -f red.txt ]; then echo 'filters.test.ts: opens the same filters'; exit 1; fi; echo ok";

/// What the run on a ticket does before the stand-in CLI answers.
#[derive(Clone, Copy)]
enum Work<'a> {
    /// It commits something good.
    Good,
    /// It commits something the checks refuse, and writes a note in the work log.
    Red,
    /// As `Red`, without a note.
    RedAndSilent,
    /// `Good`, with these shell lines too.
    And(&'a str),
}

/// The shell lines run before the stand-in CLI says that it is there.
const AT_WORK: &[&str] = &["starting", "running"];

const NOTE: &str = "export FAKE_CLAUDE_V2_NOTE='I will look at the parser this time, the filter got lost there.'";

/// The shell lines that make the run on each ticket do its work.
fn script(work: &[(&str, Work)]) -> String {
    let cases = work.iter().map(|(key, work)| {
        let (file, more) = match work {
            Work::Good => ("rm -f red.txt", ""),
            Work::Red => ("date +%s%N > red.txt", NOTE),
            Work::RedAndSilent => ("date +%s%N > red.txt", ""),
            Work::And(more) => ("rm -f red.txt", *more),
        };
        format!(
            "ai/{key}-*) echo done > {key}.txt; {file}; git add -A; \
             git -c user.email=t@t -c user.name=T commit -qm '{key}' || true\n{more};;\n"
        )
    });
    format!(
        "case \"$(git branch --show-current 2>/dev/null)\" in\n{}esac\n",
        cases.collect::<String>().replace("\n;;", "\n:;;")
    )
}

/// An approved release with a moved clock; each ticket in `blocked` waits for the other one.
async fn approved(name: &str, count: usize, blocked: &[(usize, usize)], extra: &[(&str, &str)]) -> Option<Board> {
    let b = draft_on(name, count, TEST, extra, true).await?;
    for (waits, blocker) in blocked {
        block(&b, *waits, *blocker).await;
    }
    Some(b)
}

async fn block(b: &Board, waits: usize, blocker: usize) {
    let url = format!("/tickets/{}/blocks/{}", b.tickets[blocker], b.tickets[waits]);
    let made = b.f.c.post(&url, json!({})).await;
    assert!(made.status < 300, "{}", made.text());
}

async fn approve(b: &Board) {
    b.act("approve", json!({"anyway": true, "confirm": true})).await.assert_status(200);
}

/// The tickets in the order their runs were queued, as the database has them.
async fn starts(b: &Board) -> Vec<String> {
    let sql = "SELECT ticket_id AS x FROM ai_run WHERE mode = 'work' ORDER BY queued_at, number";
    column(&b.f.server, sql, &[]).await
}

/// The keys of these tickets.
fn keys(b: &Board, which: &[usize]) -> Vec<String> {
    which.iter().map(|n| b.tickets[*n].clone()).collect()
}

/// The newest question of the board, `null` when there is none.
async fn question(b: &Board) -> Value {
    let all = b.f.c.get(&format!("/projects/{}/questions?state=open", b.pid)).await.json();
    all.as_array().and_then(|list| list.first().cloned()).unwrap_or(Value::Null)
}

async fn asked(b: &Board) -> Value {
    until(40, async || !question(b).await.is_null()).await;
    question(b).await
}

async fn answer(b: &Board, question: &Value, body: Value) {
    let id = question["id"].as_str().expect("id");
    b.f.c.post(&format!("/questions/{id}/answer"), body).await.assert_status(200);
    // it can be taken back for 20 seconds
    let clock = b.f.server.clock();
    clock.set_seconds(clock.seconds() + 25);
}

/// Long enough for the driver to look more than twice.
async fn a_few_looks() {
    tokio::time::sleep(Duration::from_millis(2500)).await;
}

#[tokio::test]
async fn test_an_approved_release_is_finished_without_a_click() {
    let Some(b) = approved("driver_finishes", 3, &[(0, 2)], &[]).await else { return };
    let t = &b.tickets;
    b.ctl.write(&[], &script(&[(&t[0], Work::Good), (&t[1], Work::Good), (&t[2], Work::Good)]));
    approve(&b).await;

    until(60, async || b.view().await["state"] == "ready").await;
    // by position, and the one that waits when its blocker is in
    assert_eq!(starts(&b).await, keys(&b, &[1, 2, 0]));
    let all = "SELECT started_by || ' ' || trigger AS x FROM ai_run";
    assert_eq!(column(&b.f.server, all, &[]).await, ["Kanban Board release"; 3]);
    // one at a time: each is in before the next one starts
    let late = "SELECT count(*) FROM ai_run later JOIN ai_run r ON r.queued_at < later.queued_at \
                JOIN release_ticket t ON t.ticket_id = r.ticket_id WHERE t.joined_at > later.queued_at";
    assert_eq!(scalar(&b.f.server, late, &[]).await, 0);
    let files = git(&b.repo, &["ls-tree", "--name-only", "release/5.12"]);
    assert!(t.iter().all(|key| files.contains(&format!("{key}.txt"))), "{files}");
}

#[tokio::test]
async fn test_a_ticket_that_fails_three_times_is_set_aside_and_the_others_go_on() {
    let Some(b) = approved("driver_sets_aside", 3, &[], &[]).await else { return };
    let (c, t) = (&b.f.c, &b.tickets);
    let (prompts, args) = (b.repo.with_file_name("prompts.log"), b.repo.with_file_name("args.log"));
    let record = [
        ("FAKE_CLAUDE_V2_PROMPTS", prompts.to_str().expect("path")),
        ("FAKE_CLAUDE_RECORD", args.to_str().expect("path")),
    ];
    b.ctl.write(&record, &script(&[(&t[0], Work::Red), (&t[1], Work::Good), (&t[2], Work::Good)]));
    approve(&b).await;

    until(90, async || b.state(1).await == "in" && b.state(2).await == "in").await;
    assert_eq!(starts(&b).await, keys(&b, &[0, 0, 0, 1, 2]));
    let row = b.view().await["tickets"][0].clone();
    assert_eq!((&row["state"], &row["attempts"]), (&json!("set_aside"), &json!(3)));
    let told = std::fs::read_to_string(&prompts).expect("what the runs were told");
    for words in [
        "filters.test.ts: opens the same filters",
        "First write in the work log what is different this time",
        "Record every criterion again after your last change",
    ] {
        assert!(told.contains(words), "{words}: {told}");
    }
    assert!(std::fs::read_to_string(&args).expect("the arguments").contains("--resume"), "the same conversation");

    let q = asked(&b).await;
    let text = q["text"].as_str().unwrap_or_default();
    let lead = format!("{} did not pass in three tries. Still missing: Tests failed on ", t[0]);
    assert!(text.starts_with(&lead) && text.ends_with(". What now?"), "{text}");
    assert_eq!((&q["asker"]["kind"], &q["level"], &q["reversible"]), (&json!("board"), &json!("stops"), &json!(true)));
    let choices: Vec<_> = q["options"].as_array().expect("options").iter().map(|o| o["label"].as_str()).collect();
    assert_eq!(choices, [Some("Leave it for later"), Some("Try once more"), Some("Accept anyway")]);

    b.ctl.write(&record, &script(&[(&t[0], Work::Good)]));
    answer(&b, &q, json!({"key": "once"})).await;
    until(60, async || b.view().await["state"] == "ready").await;
    assert_eq!(starts(&b).await, keys(&b, &[0, 0, 0, 1, 2, 0]));
    assert_eq!(b.view().await["tickets"][0]["attempts"], 4);
    let comments = c.get(&format!("/tickets/{}", t[0])).await.json()["comments"].to_string();
    assert!(comments.contains(&format!("{} is at work, one more try.", t[0])), "{comments}");
}

#[tokio::test]
async fn test_nobody_answers_so_it_moves_out_and_a_later_change_accepts_it() {
    let Some(b) = approved("driver_defaults", 2, &[], &[]).await else { return };
    let t = &b.tickets;
    let slow = Work::And("sleep 600");
    b.ctl.write(&[], &script(&[(&t[0], Work::Red), (&t[1], slow)]));
    approve(&b).await;
    let q = asked(&b).await;
    // ten minutes, and nobody was there
    let clock = b.f.server.clock();
    clock.set_seconds(clock.seconds() + 11 * 60);
    until(30, async || b.state(0).await == "moved_out").await;
    let result = "SELECT json_extract(action, '$.result') FROM ai_question WHERE id = ?";
    let said = format!("Nobody answered: {} moved out of 5.12.", t[0]);
    until(10, async || scalar(&b.f.server, result, &[q["id"].clone()]).await == json!(said)).await;

    let ticket = format!("/tickets/{}", t[0]);
    let told = async || b.f.c.get(&ticket).await.text().matches("Nobody answered").count();
    let before = told().await;
    // changed and taken back: it is as it was, and nothing is done a second time
    let url = format!("/questions/{}", q["id"].as_str().expect("id"));
    b.f.c.post(&format!("{url}/answer"), json!({"key": "once"})).await.assert_status(200);
    let row = b.f.c.post_empty(&format!("{url}/undo")).await.json();
    assert_eq!(
        (&row["state"], &row["answer"]["key"], &row["changed"]),
        (&json!("defaulted"), &json!("leave"), &json!(false))
    );
    b.f.c.post_empty(&format!("{url}/undo")).await.assert_status(200);
    a_few_looks().await;
    assert_eq!(scalar(&b.f.server, result, &[q["id"].clone()]).await, json!(said));
    assert_eq!(told().await, before);
    assert_eq!(b.state(0).await, "moved_out");

    answer(&b, &q, json!({"key": "accept", "text": "Only the old browsers fail"})).await;
    until(40, async || b.state(0).await == "in").await;
    let said = format!("{} joins 5.12 with what is missing.", t[0]);
    assert_eq!(scalar(&b.f.server, result, &[q["id"].clone()]).await, json!(said));
    // three tries, and no fourth for a word of the owner
    let mine = "SELECT count(*) FROM ai_run WHERE ticket_id = ?";
    assert_eq!(scalar(&b.f.server, mine, &[json!(t[0])]).await, 3);
}

/// F19 of #497: the release must not get ready around an answer that is still on its way.
#[tokio::test]
async fn test_a_change_on_its_way_when_the_release_gets_ready_is_still_carried_out() {
    let Some(b) = approved("driver_late_change", 2, &[], &[]).await else { return };
    let t = &b.tickets;
    let go = b.repo.with_file_name("go");
    let held = format!("while [ ! -e '{}' ]; do sleep 0.2; done", go.display());
    b.ctl.write(&[], &script(&[(&t[0], Work::Red), (&t[1], Work::And(&held))]));
    approve(&b).await;
    let q = asked(&b).await;
    let clock = b.f.server.clock();
    clock.set_seconds(clock.seconds() + 11 * 60);
    until(30, async || b.state(0).await == "moved_out").await;

    // changed within the ten seconds in which the last other ticket joins
    let url = format!("/questions/{}", q["id"].as_str().expect("id"));
    let changed = json!({"key": "accept", "text": "Only the old browsers fail"});
    b.f.c.post(&format!("{url}/answer"), changed).await.assert_status(200);
    std::fs::write(&go, "").expect("go file");
    until(40, async || b.view().await["state"] == "ready").await;
    let state = "SELECT state FROM ai_question WHERE id = ?";
    assert_eq!(scalar(&b.f.server, state, &[q["id"].clone()]).await, json!("answering"), "still to be sent");

    clock.set_seconds(clock.seconds() + 25);
    until(40, async || b.state(0).await == "in").await;
    let result = "SELECT json_extract(action, '$.result') FROM ai_question WHERE id = ?";
    let said = format!("{} joins 5.12 with what is missing.", t[0]);
    until(10, async || scalar(&b.f.server, result, &[q["id"].clone()]).await == json!(said)).await;
    until(20, async || b.view().await["state"] == "ready").await;
}

#[tokio::test]
async fn test_a_try_that_does_not_say_what_is_different_is_asked_once() {
    let Some(b) = approved("driver_asks_why", 3, &[], &[]).await else { return };
    let t = &b.tickets;
    // the first ticket answers when it is asked, the second one says nothing, the third one answers each time and fails
    let once = b.repo.with_file_name("once");
    let first = format!(
        "export FAKE_CLAUDE_V2_NOTE_ASKED='The filter is read from the link now'\n\
         [ -f '{0}' ] || {{ touch '{0}' red.txt; git add -A; git -c user.email=t@t -c user.name=T commit -qm red; }}",
        once.display()
    );
    let each = "export FAKE_CLAUDE_V2_NOTE_ASKED='Another way this time'; date +%s%N > red.txt; git add -A; \
                git -c user.email=t@t -c user.name=T commit -qm red";
    b.ctl.write(&[], &script(&[(&t[0], Work::And(&first)), (&t[1], Work::RedAndSilent), (&t[2], Work::And(each))]));
    approve(&b).await;

    until(60, async || b.state(0).await == "in").await;
    let asks = "SELECT trigger AS x FROM ai_run WHERE ticket_id = ? ORDER BY number";
    assert_eq!(column(&b.f.server, asks, &[json!(t[0])]).await, ["release", "release_ask", "release"]);
    assert_eq!(b.view().await["tickets"][0]["attempts"], 2, "a question is no try");

    until(60, async || b.state(1).await == "set_aside").await;
    assert_eq!(column(&b.f.server, asks, &[json!(t[1])]).await, ["release", "release_ask"]);
    let text = format!("{} did not say what it does differently, so it is set aside. What now?", t[1]);
    assert_eq!(asked(&b).await["text"], json!(text));

    // what it answered was about its second try: before the third one it is asked again
    until(60, async || b.state(2).await == "set_aside").await;
    let runs = ["release", "release_ask", "release", "release_ask", "release"];
    assert_eq!(column(&b.f.server, asks, &[json!(t[2])]).await, runs);
}

#[tokio::test]
async fn test_a_release_in_which_everything_waits_asks_how_it_goes_on() {
    let Some(b) = approved("driver_blocked", 3, &[(1, 0), (2, 1)], &[]).await else { return };
    let t = &b.tickets;
    b.ctl.write(&[], &script(&[(&t[0], Work::Red), (&t[1], Work::Good), (&t[2], Work::Good)]));
    approve(&b).await;
    until(60, async || b.state(0).await == "set_aside").await;
    let about = |kind: &str| format!("SELECT id FROM ai_question WHERE state = 'open' AND action LIKE '%\"{kind}\"%'");
    let open = async |kind: &str| scalar(&b.f.server, &about(kind), &[]).await;
    until(30, async || !open("release_blocked").await.is_null()).await;
    assert!(!open("release_ticket").await.is_null(), "both questions are there");
    let id = open("release_blocked").await;
    let all = b.f.c.get(&format!("/projects/{}/questions?state=open", b.pid)).await.json();
    let q = all.as_array().expect("list").iter().find(|q| q["id"] == id).expect("the question").clone();
    assert_eq!(q["text"], json!(format!("Every ticket that is left waits for {}, which is set aside.", t[0])));
    assert_eq!((&q["ticket_id"], &q["reversible"]), (&json!(b.key), &json!(false)));
    let costs: Vec<_> = q["options"].as_array().expect("options").iter().map(|o| o["cost"].clone()).collect();
    assert_eq!(
        costs,
        [
            json!("Nothing new starts until you go on."),
            json!(format!("{} starts now.", t[1])),
            json!(format!("{} and {} leave 5.12 with {}.", t[1], t[2], t[0]))
        ]
    );
    let clock = b.f.server.clock();
    clock.set_seconds(clock.seconds() + 3600);
    a_few_looks().await;
    assert_eq!(starts(&b).await, keys(&b, &[0, 0, 0]), "the clock does not answer this one");

    answer(&b, &q, json!({"key": "without"})).await;
    until(60, async || b.state(2).await == "in").await;
    assert_eq!(starts(&b).await, keys(&b, &[0, 0, 0, 1, 2]));
}

#[tokio::test]
async fn test_no_ticket_starts_above_what_the_person_keeps() {
    let Some(b) = approved("driver_usage", 3, &[], &[]).await else { return };
    let (c, server, t) = (&b.f.c, &b.f.server, &b.tickets);
    let hold = b.repo.with_file_name("hold");
    std::fs::write(&hold, "").expect("hold");
    let waits = format!("while [ -f '{}' ]; do sleep 0.1; done", hold.display());
    b.ctl.write(&[], &script(&[(&t[0], Work::And(&waits)), (&t[1], Work::Good), (&t[2], Work::Good)]));
    for (five_hour, week, window) in [(0.76, 0.1, "five_hour"), (0.74, 0.91, "seven_day")] {
        reading(server, five_hour, week).await;
        if b.view().await["state"] == "draft" {
            approve(&b).await;
        }
        a_few_looks().await;
        assert!(starts(&b).await.is_empty(), "nothing starts at {five_hour} and {week}");
        assert_eq!(b.view().await["rest"]["window"], window);
    }
    reading(server, 0.74, 0.1).await;
    wait_run(c, &t[0], AT_WORK).await;

    // it goes up while the ticket is at work: that one finishes, and no other one starts
    reading(server, 0.80, 0.1).await;
    std::fs::remove_file(&hold).expect("go on");
    until(40, async || b.state(0).await == "in").await;
    a_few_looks().await;
    assert_eq!(starts(&b).await, keys(&b, &[0]));
    let rest = b.view().await["rest"].clone();
    assert_eq!((&rest["used"], &rest["keep"]), (&json!(80), &json!(25)));

    // the person keeps less: it goes on at once, without a restart
    let less = json!({"accounts": [{"key": "local", "keep_five_hour": 10}]});
    std::fs::write(&hold, "").expect("hold");
    b.ctl.write(&[], &script(&[(&t[1], Work::And(&waits)), (&t[2], Work::Good)]));
    c.patch(&format!("/projects/{}/ai/alone", b.pid), less).await.assert_status(200);
    wait_run(c, &t[1], AT_WORK).await;

    // and after the window was reset
    exec(server, "UPDATE ai_account_state SET five_hour_used = 0.95", &[]).await;
    std::fs::remove_file(&hold).expect("go on");
    until(40, async || b.state(1).await == "in").await;
    a_few_looks().await;
    assert_eq!(starts(&b).await, keys(&b, &[0, 1]));
    server.clock().set_seconds(2 * 3600 + 60);
    until(40, async || b.view().await["state"] == "ready").await;
}

#[tokio::test]
async fn test_a_run_that_hits_the_limit_goes_on_after_it_and_that_is_no_try() {
    let Some(b) = approved("driver_limit", 2, &[], &[]).await else { return };
    let t = &b.tickets;
    let limit = Work::And("export FAKE_CLAUDE_MODE=window");
    b.ctl.write(&[], &script(&[(&t[0], limit), (&t[1], Work::Good)]));
    approve(&b).await;
    until(40, async || b.view().await["tickets"][0]["waits"] == "limit").await;
    a_few_looks().await;
    assert_eq!(starts(&b).await, keys(&b, &[0]), "the others are on the same account");
    let row = b.view().await["tickets"][0].clone();
    let at = |name: &str| chrono::DateTime::parse_from_rfc3339(row[name].as_str().unwrap_or_default()).expect(name);
    let after = (at("resume_at") - at("limit_until")).num_seconds();
    assert!((60..=300).contains(&after), "{after} seconds after the limit");

    b.ctl.write(&[], &script(&[(&t[0], Work::Good), (&t[1], Work::Good)]));
    b.f.server.clock().set_seconds(3600 + 400);
    until(60, async || b.view().await["state"] == "ready").await;
    assert_eq!(starts(&b).await, keys(&b, &[0, 0, 1]));
    assert_eq!(b.view().await["tickets"][0]["attempts"], 1);
}

#[tokio::test]
async fn test_an_asking_run_that_hits_the_limit_is_asked_again() {
    let Some(b) = approved("driver_asks_limit", 1, &[], &[]).await else { return };
    let t = &b.tickets;
    let once = b.repo.with_file_name("once");
    let first = format!(
        "[ -f '{0}' ] && export FAKE_CLAUDE_MODE=window || {{ touch '{0}' red.txt; git add -A; \
         git -c user.email=t@t -c user.name=T commit -qm red; }}",
        once.display()
    );
    b.ctl.write(&[], &script(&[(&t[0], Work::And(&first))]));
    approve(&b).await;
    // the time it goes on is counted from the limit: the clock is moved only once it is stored
    until(60, async || !b.view().await["tickets"][0]["resume_at"].is_null()).await;
    b.ctl.write(&[], &script(&[(&t[0], Work::And("export FAKE_CLAUDE_V2_NOTE_ASKED='I read it from the link now'"))]));
    b.f.server.clock().set_seconds(3600 + 400);
    until(60, async || b.state(0).await == "in").await;
    let asks = "SELECT trigger AS x FROM ai_run ORDER BY number";
    assert_eq!(column(&b.f.server, asks, &[]).await, ["release", "release_ask", "release_ask", "release"]);
    assert_eq!(b.view().await["tickets"][0]["attempts"], 2);
}

#[tokio::test]
async fn test_an_ai_service_that_is_away_is_tried_again_a_little_later() {
    let Some(b) = approved("driver_away", 1, &[], &[]).await else { return };
    let t = &b.tickets;
    b.ctl.write(&[], &script(&[(&t[0], Work::And("export FAKE_CLAUDE_MODE=network"))]));
    approve(&b).await;
    until(40, async || !b.view().await["tickets"][0]["queued_why"].is_null()).await;
    a_few_looks().await;
    assert_eq!(starts(&b).await, keys(&b, &[0]), "not at once");
    let code = scalar(&b.f.server, "SELECT stop_code FROM ai_run", &[]).await;
    assert_eq!(code, "service_away", "told by the status, whatever the words are");
    b.ctl.write(&[], &script(&[(&t[0], Work::Good)]));
    b.f.server.clock().set_seconds(90);
    until(60, async || b.view().await["state"] == "ready").await;
    assert_eq!((starts(&b).await.len(), &b.view().await["tickets"][0]["attempts"]), (2, &json!(1)));
}

#[tokio::test]
async fn test_a_board_without_a_running_release_leaves_its_database_alone() {
    let Some(b) = approved("driver_idle", 1, &[], &[]).await else { return };
    let (server, t) = (&b.f.server, &b.tickets);
    // the database is a copy of one an earlier server may have driven
    exec(server, "DELETE FROM release_driver", &[]).await;
    a_few_looks().await;
    assert_eq!(scalar(server, "SELECT count(*) FROM release_driver", &[]).await, 0);
    b.ctl.write(&[], &script(&[(&t[0], Work::Good)]));
    approve(&b).await;
    until(60, async || b.view().await["state"] == "ready").await;
    a_few_looks().await;
    let until = async || scalar(server, "SELECT expires_at FROM release_driver", &[]).await;
    let last = until().await;
    assert!(!last.is_null());
    a_few_looks().await;
    assert_eq!(until().await, last);
}

#[tokio::test]
async fn test_a_pause_lets_the_run_finish_and_starts_nothing() {
    let Some(b) = approved("driver_pause", 2, &[], &[]).await else { return };
    let t = &b.tickets;
    b.ctl.write(&[], &script(&[(&t[0], Work::And("sleep 2")), (&t[1], Work::Good)]));
    approve(&b).await;
    wait_run(&b.f.c, &t[0], AT_WORK).await;
    b.act("pause", json!({})).await.assert_status(200);
    wait_run(&b.f.c, &t[0], &["finished"]).await;
    a_few_looks().await;
    assert_eq!(starts(&b).await, keys(&b, &[0]));
    assert_eq!(b.view().await["state"], "paused");
    b.act("go-on", json!({})).await.assert_status(200);
    until(60, async || b.view().await["state"] == "ready").await;
    assert_eq!(starts(&b).await, keys(&b, &[0, 1]));
}

/// The runs of a ticket that have not ended, and how many there were.
async fn runs_of(b: &Board, ticket: &str) -> (Value, Value) {
    let active = "SELECT count(*) FROM ai_run WHERE ticket_id = ? AND ended_at IS NULL";
    let all = "SELECT count(*) FROM ai_run WHERE ticket_id = ?";
    (scalar(&b.f.server, active, &[json!(ticket)]).await, scalar(&b.f.server, all, &[json!(ticket)]).await)
}

async fn goes_on_after(name: &str, signal: &str) {
    let Some(b) = approved(name, 2, &[], &[]).await else { return };
    let t = &b.tickets;
    b.ctl.write(&[], &script(&[(&t[0], Work::And("sleep 60")), (&t[1], Work::Good)]));
    approve(&b).await;
    wait_run(&b.f.c, &t[0], AT_WORK).await;
    let pid = b.f.server.pid().to_string();
    assert!(tokio::process::Command::new("kill").args([signal, &pid]).status().await.expect("kill").success());
    let proc = std::path::PathBuf::from(format!("/proc/{pid}/exe"));
    until(30, async || std::fs::read_link(&proc).is_err()).await;

    b.ctl.write(&[], &script(&[(&t[0], Work::And("sleep 4")), (&t[1], Work::Good)]));
    let next = another(&b.f).await;
    let view = async || next.client().get(&format!("/releases/{}", b.key)).await.json();
    until(60, async || view().await["tickets"][0]["working"] == true).await;
    a_few_looks().await;
    assert_eq!(runs_of(&b, &t[0]).await.0, 1, "one run is at the ticket");
    until(60, async || view().await["state"] == "ready").await;
    assert_eq!(view().await["tickets"][0]["attempts"], 1);
    assert_eq!(runs_of(&b, &t[1]).await.1, 1);
}

#[tokio::test]
async fn test_a_killed_board_goes_on_with_one_run() {
    goes_on_after("driver_killed", "-9").await;
}

#[tokio::test]
async fn test_a_board_that_was_closed_goes_on_and_the_try_is_the_same() {
    goes_on_after("driver_closed", "-TERM").await;
}

#[tokio::test]
async fn test_two_servers_on_one_database_start_each_ticket_once() {
    let Some(b) = approved("driver_two", 3, &[], &[]).await else { return };
    let t = &b.tickets;
    let work = Work::And("sleep 1");
    b.ctl.write(&[], &script(&[(&t[0], work), (&t[1], work), (&t[2], work)]));
    let second = another(&b.f).await;
    approve(&b).await;
    until(90, async || b.view().await["state"] == "ready").await;
    let runs = "SELECT ticket_id || ' #' || number || ' ' || state || ' ' || instruction AS x FROM ai_run";
    assert_eq!(starts(&b).await, keys(&b, &[0, 1, 2]), "{:?}", column(&b.f.server, runs, &[]).await);
    drop(second);
}

#[tokio::test]
async fn test_a_server_without_the_lock_joins_nothing_until_it_has_run_out() {
    let Some(b) = approved("driver_lock", 1, &[], &[]).await else { return };
    let (server, t) = (&b.f.server, &b.tickets);
    let lock =
        |expires: &str| format!("INSERT OR REPLACE INTO release_driver VALUES ('driver', 'another', '{expires}')");
    server.clock().set_seconds(40);
    let soon = chrono::Utc::now() + chrono::Duration::seconds(40 + 55);
    exec(server, &lock(&soon.to_rfc3339()), &[]).await;
    b.ctl.write(&[], &script(&[(&t[0], Work::Good)]));
    approve(&b).await;
    let run = json!({"assignee": b.team["id"]});
    b.f.c.patch(&format!("/tickets/{}", t[0]), run).await.assert_status(200);
    wait_run(&b.f.c, &t[0], &["finished"]).await;
    a_few_looks().await;
    assert_eq!(b.state(0).await, "checking", "the other server joins it");
    let asked = b.act(&format!("tickets/{}/join", t[0]), json!({})).await;
    assert!(asked.status < 300, "{}", asked.text());
    assert_eq!(b.state(0).await, "checking");

    // the other server was killed
    exec(server, &lock("2000-01-01T00:00:00+00:00"), &[]).await;
    until(40, async || b.state(0).await == "in").await;
}

#[tokio::test]
async fn test_two_tickets_at_a_time_and_a_question_takes_no_place() {
    let Some(b) = approved("driver_two_at_a_time", 4, &[], &[]).await else { return };
    let (c, t) = (&b.f.c, &b.tickets);
    c.patch(&format!("/projects/{}/ai/alone", b.pid), json!({"max_tickets": 2})).await.assert_status(200);
    let long = Work::And("sleep 60");
    let asks = Work::And("export FAKE_CLAUDE_MODE=v2_ask");
    b.ctl.write(&[], &script(&[(&t[0], asks), (&t[1], long), (&t[2], long), (&t[3], long)]));
    approve(&b).await;
    until(40, async || b.view().await["tickets"][0]["waits"] == "answer").await;
    until(40, async || starts(&b).await.len() == 3).await;
    a_few_looks().await;
    assert_eq!(starts(&b).await, keys(&b, &[0, 1, 2]), "two at work, and the one that asks");
}

#[tokio::test]
async fn test_a_team_that_cannot_work_pauses_the_release_with_the_reason() {
    let Some(b) = approved("driver_unwell", 2, &[], &[]).await else { return };
    let (c, t) = (&b.f.c, &b.tickets);
    b.ctl.write(&[], &script(&[(&t[0], Work::Good), (&t[1], Work::Good)]));
    let signed_out = "UPDATE ai_team SET health = 'not_logged_in'";
    exec(&b.f.server, signed_out, &[]).await;
    approve(&b).await;
    until(20, async || b.view().await["state"] == "paused").await;
    let why = b.view().await["pause_reason"].clone();
    assert_eq!(why["code"], "team_unwell");
    let text = "The Backend team is signed out. Sign in, then go on. \
                It uses the login of this computer: run “claude auth login” in a terminal.";
    assert_eq!(why["text"], text);
    assert!(starts(&b).await.is_empty());

    // two teams and a ticket of nobody: it says which one
    exec(&b.f.server, "UPDATE ai_team SET health = 'ok'", &[]).await;
    runner_in(&b.f, &b.pid, &b.repo, "Frontend", json!({})).await;
    b.act("go-on", json!({})).await.assert_status(200);
    until(20, async || b.view().await["state"] == "paused").await;
    let why = b.view().await["pause_reason"].clone();
    assert_eq!(why["text"], json!(format!("{} has no AI team. Give it to one, then go on.", t[0])));
    for key in t {
        // the owner gives them to a team; the run this starts is one try, and the board waits for it
        c.patch(&format!("/tickets/{key}"), json!({"assignee": b.team["id"]})).await.assert_status(200);
    }
    b.act("go-on", json!({})).await.assert_status(200);
    until(60, async || b.view().await["state"] == "ready").await;
    for key in t {
        assert_eq!(runs_of(&b, key).await.1, 1);
    }
}

#[tokio::test]
async fn test_a_run_the_board_stops_for_its_team_goes_on_later_and_one_a_person_stops_is_set_aside() {
    let Some(b) = approved("driver_stopped_runs", 1, &[], &[]).await else { return };
    let (c, t) = (&b.f.c, &b.tickets);
    let place = async || (b.state(0).await, b.view().await["tickets"][0]["attempts"].clone());
    let waiting = ("waiting".to_string(), json!(1));
    b.ctl.write(&[], &script(&[(&t[0], Work::And("sleep 60"))]));
    approve(&b).await;
    wait_run(c, &t[0], AT_WORK).await;

    // all AI is paused with what is at work, and goes on
    c.post(&format!("/projects/{}/ai/pause-all", b.pid), json!({"cancel_running": true})).await.assert_status(200);
    until(20, async || place().await == waiting).await;
    c.post(&format!("/projects/{}/ai/resume-all", b.pid), json!({})).await.assert_status(200);
    until(20, async || b.state(0).await == "at_work").await;
    wait_run(c, &t[0], AT_WORK).await;

    // its team is removed: the release says so, and goes on with another one
    let team = b.team["id"].as_str().expect("id");
    c.post(&format!("/ai/teams/{team}/remove"), json!({"tickets": "unassign"})).await.assert_status(200);
    until(20, async || b.view().await["state"] == "paused").await;
    assert_eq!(place().await, waiting);
    assert!(question(&b).await.is_null(), "nobody is asked about a run the board stopped");
    let next = runner_in(&b.f, &b.pid, &b.repo, "Frontend", json!({})).await;
    c.patch(&format!("/tickets/{}", t[0]), json!({"assignee": next["id"]})).await.assert_status(200);
    b.act("go-on", json!({})).await.assert_status(200);
    until(20, async || b.state(0).await == "at_work").await;

    // the run itself is stopped by a person: that is about this ticket
    let run = wait_run(c, &t[0], AT_WORK).await;
    c.post(&format!("/ai/runs/{}/cancel", run["id"].as_str().expect("id")), json!({})).await.assert_status(200);
    until(20, async || b.state(0).await == "set_aside").await;
}

#[tokio::test]
async fn test_a_blocker_outside_the_release_counts_when_it_is_done() {
    let Some(b) = approved("driver_outside", 1, &[], &[]).await else { return };
    let (c, t) = (&b.f.c, &b.tickets);
    let other = ticket(c, &b.pid, "Outside", "todo").await;
    let made = c.post(&format!("/tickets/{other}/blocks/{}", t[0]), json!({})).await;
    assert!(made.status < 300, "{}", made.text());
    b.ctl.write(&[], &script(&[(&t[0], Work::Good)]));
    approve(&b).await;
    let q = asked(&b).await;
    assert_eq!(q["text"], json!(format!("Every ticket that is left waits for {other}, which is not Done yet.")));
    assert_eq!(b.view().await["tickets"][0]["waits_for"], json!([other]));
    let own = format!("/tickets/{}/release", t[0]);
    assert_eq!(c.get(&own).await.json()["waits_for"], json!([{"key": other, "here": false}]));
    c.patch(&format!("/tickets/{other}"), json!({"status": "done"})).await.assert_status(200);
    until(60, async || b.view().await["state"] == "ready").await;
    assert!(question(&b).await.is_null(), "the question went away by itself");
    assert!(c.get(&own).await.json()["waits_for"].is_null(), "only a release at work has something to wait for");
}

#[tokio::test]
async fn test_what_a_person_starts_in_spite_of_a_blocker_joins_without_it() {
    let Some(b) = approved("driver_anyway", 2, &[(1, 0)], &[]).await else { return };
    let (c, t) = (&b.f.c, &b.tickets);
    let waits = "sleep 4";
    b.ctl.write(&[], &script(&[(&t[0], Work::And(waits)), (&t[1], Work::Good)]));
    approve(&b).await;
    wait_run(c, &t[0], AT_WORK).await;
    // what the Run button asks about, and that nothing holds up the first one
    let waits_for = async |key: &str| c.get(&format!("/tickets/{key}/release")).await.json()["waits_for"].clone();
    assert_eq!(waits_for(&t[1]).await, json!([{"key": t[0], "here": true}]));
    assert_eq!(waits_for(&t[0]).await, json!([]));
    c.patch(&format!("/tickets/{}", t[1]), json!({"assignee": b.team["id"]})).await.assert_status(200);
    until(40, async || b.state(1).await == "in").await;
    assert_eq!(runs_of(&b, &t[1]).await.1, 1, "it is not sent back for what the person let go");
    until(40, async || b.view().await["state"] == "ready").await;
}

#[tokio::test]
async fn test_a_blocker_that_comes_while_it_is_at_work_holds_the_next_try() {
    let Some(b) = approved("driver_new_blocker", 2, &[], &[]).await else { return };
    let (c, t) = (&b.f.c, &b.tickets);
    let slow = format!("sleep 1\n{NOTE}");
    b.ctl.write(&[], &script(&[(&t[0], Work::And(&slow)), (&t[1], Work::Good)]));
    approve(&b).await;
    wait_run(c, &t[0], AT_WORK).await;
    block(&b, 0, 1).await;
    until(60, async || b.view().await["state"] == "ready").await;
    // sent back once with that blocker, and tried again only when it was in
    assert_eq!(starts(&b).await[..2], keys(&b, &[0, 1]));
    assert_eq!(runs_of(&b, &t[1]).await.1, 1);
}
