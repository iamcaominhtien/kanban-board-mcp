//! Board AI asks a team how it is going (gh-537): which runs it asks, what it reads first, its limits, and what the
//! owner hears of it. The runs are real ones on the stand-in CLI; time is moved with the test clock (a debug build).

mod common;

use std::sync::Arc;

use kb_ai::runner_link;
use kb_ai_run::runs::{self, NewRun};
use kb_assist::assistant::checkin::{self, state, view};
use kb_assist::assistant::round::{config, rules};
use kb_assist::assistant::tidy;
use kb_db::database;
use kb_db::entities::{
    ai_project_settings, ai_question, ai_run, ai_run_command, ai_run_message, ai_run_step, board_action, board_checkin,
    release, release_ticket, ticket,
};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ActiveModelTrait, ColumnTrait, EntityTrait, IntoActiveModel, QueryFilter, QueryOrder};
use serde_json::{Value, json};
use tokio::sync::MutexGuard;

const PERSON: &str = "An Nguyen";

fn clock_file() -> std::path::PathBuf {
    std::env::temp_dir().join(format!("kb-checkin-clock-{}", std::process::id()))
}

/// Moves the board's clock `minutes` ahead of the computer's.
fn ahead(minutes: i64) {
    std::fs::write(clock_file(), (minutes * 60 + 1).to_string()).expect("the clock file");
}

/// A board with an empty run queue whose scheduler is up; the CLIs started from now on behave as `fake` says.
async fn init(fake: &[(&str, &str)]) -> MutexGuard<'static, ()> {
    let file = clock_file().to_string_lossy().into_owned();
    let guard = common::init_with(&[("KANBAN_TEST_CLOCK", file.as_str()), ("TZ", "UTC")]).await;
    ahead(0);
    checkin::set_before_delivery(None);
    kb_ai_run::register();
    runs::RT.reset();
    kb_ai_run::resources::MON.reset();
    runner_link::set_mode(Some("inprocess"));
    runner_link::set_in_runner(None);
    common::clear::<ai_run::Entity>().await;
    common::clear::<ai_run_step::Entity>().await;
    common::clear::<ai_run_message::Entity>().await;
    common::clear::<ai_run_command::Entity>().await;
    common::clear::<board_checkin::Entity>().await;
    common::clear::<board_action::Entity>().await;
    // what one test's CLI said about the account's limit must not hold the next one's questions
    common::clear::<kb_db::entities::ai_account_state::Entity>().await;
    let vars = [("FAKE_CLAUDE_MODE", "quiet")].iter().chain(fake);
    runs::set_cli_env(vars.map(|(k, v)| (k.to_string(), v.to_string())).collect());
    runs::start_scheduler().await.expect("the scheduler starts");
    guard
}

async fn stop() {
    runs::stop_scheduler().await;
    runs::set_cli_env(Vec::new());
    runner_link::set_mode(None);
}

async fn set(project_id: &str, given: Value) {
    let session = database::session();
    let given = config::check(given.as_object().expect("an object")).expect("settings that hold");
    config::save(&session, project_id, given).await.expect("save");
}

/// A project where Board AI asks quiet teams.
async fn project() -> String {
    let (pid, _) = common::project().await;
    set(&pid, json!({"ask_teams": true})).await;
    pid
}

async fn ai_settings(project_id: &str, edit: impl FnOnce(&mut ai_project_settings::ActiveModel)) {
    let session = database::session();
    let found = ai_project_settings::Entity::find_by_id(project_id).one(&session).await.expect("read");
    let mut row = match found {
        Some(row) => row.into_active_model(),
        None => ai_project_settings::new(),
    };
    row.project_id = Set(project_id.to_string());
    edit(&mut row);
    row.save(&session).await.expect("settings");
    session.commit().await.expect("commit");
}

async fn run_row(run_id: &str) -> ai_run::Model {
    ai_run::Entity::find_by_id(run_id).one(&database::session()).await.expect("read").expect("the run")
}

async fn steps(run_id: &str) -> Vec<String> {
    ai_run_step::Entity::find()
        .filter(ai_run_step::Column::RunId.eq(run_id))
        .order_by_asc(ai_run_step::Column::Seq)
        .all(&database::session())
        .await
        .expect("steps")
        .into_iter()
        .map(|s| s.title)
        .collect()
}

/// Waits until the run has a step whose title holds `words`.
async fn step_with(run_id: &str, words: &str) {
    let end = std::time::Instant::now() + std::time::Duration::from_secs(20);
    while !steps(run_id).await.iter().any(|s| s.contains(words)) {
        let row = run_row(run_id).await;
        assert!(std::time::Instant::now() < end, "no step with {words}: {} {:?}", row.state, row.waiting_reason);
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }
}

/// A team that works in a new folder of its own.
fn opts() -> common::TeamOpts {
    let folder = common::tmp_path("work").to_string_lossy().into_owned();
    common::TeamOpts { working_dir: Some(folder), ..common::TeamOpts::default() }
}

struct Work {
    ticket: String,
    run: String,
}

/// A team that works on a ticket of its own and has said its first line.
async fn working(project_id: &str, team: &str) -> Work {
    working_as(project_id, team, opts()).await
}

async fn working_as(project_id: &str, team: &str, opts: common::TeamOpts) -> Work {
    let (member, _) = common::team(project_id, team, opts).await;
    let ticket = common::ticket(project_id, &format!("Work of {team}"), "in-progress").await.id;
    let session = database::session();
    let new = NewRun {
        ticket_id: Some(&ticket),
        member_id: &member.id,
        started_by: PERSON,
        instruction: "Do it",
        ..NewRun::default()
    };
    let run = runs::create_run(&session, new).await.expect("a run").id;
    drop(session);
    step_with(&run, "Working").await;
    Work { ticket, run }
}

async fn checkins(run_id: &str) -> Vec<board_checkin::Model> {
    board_checkin::Entity::find()
        .filter(board_checkin::Column::RunId.eq(run_id))
        .order_by_asc(board_checkin::Column::AskedAt)
        .order_by_asc(board_checkin::Column::Id)
        .all(&database::session())
        .await
        .expect("check-ins")
}

async fn only(run_id: &str) -> board_checkin::Model {
    let mut rows = checkins(run_id).await;
    assert_eq!(rows.len(), 1, "{rows:?}");
    rows.remove(0)
}

async fn messages(run_id: &str) -> Vec<ai_run_message::Model> {
    ai_run_message::Entity::find()
        .filter(ai_run_message::Column::RunId.eq(run_id))
        .all(&database::session())
        .await
        .expect("messages")
}

async fn run_count() -> usize {
    ai_run::Entity::find().all(&database::session()).await.expect("runs").len()
}

async fn suggestions(ticket_id: &str, state: &str) -> Vec<board_action::Model> {
    board_action::Entity::find()
        .filter(board_action::Column::TicketId.eq(ticket_id))
        .filter(board_action::Column::State.eq(state))
        .all(&database::session())
        .await
        .expect("suggestions")
}

/// The sentence of a suggestion.
fn why(row: &board_action::Model) -> String {
    serde_json::from_str(&row.reason).expect("a sentence")
}

async fn read(ticket_id: &str) -> ticket::Model {
    ticket::Entity::find_by_id(ticket_id).one(&database::session()).await.expect("read").expect("the ticket")
}

fn list_of(text: &str) -> Vec<Value> {
    serde_json::from_str(if text.is_empty() { "[]" } else { text }).expect("a list")
}

/// The Activity lines of the check-ins of a ticket: (who, what).
async fn lines(ticket_id: &str) -> Vec<(String, String)> {
    let text = |v: &Value| v.as_str().unwrap_or_default().to_string();
    list_of(&read(ticket_id).await.activity_log)
        .iter()
        .filter(|e| e["field"] == "checkin")
        .map(|e| (text(&e["actor"]), text(&e["to"])))
        .collect()
}

async fn edit_run(run_id: &str, edit: impl FnOnce(&mut ai_run::ActiveModel)) {
    let session = database::session();
    let mut row = run_row(run_id).await.into_active_model();
    edit(&mut row);
    row.update(&session).await.expect("update");
    session.commit().await.expect("commit");
}

/// The run asks a person something, and the question is open.
async fn asks_a_person(project_id: &str, run_id: &str) {
    let session = database::session();
    let mut row = ai_question::new();
    row.project_id = Set(project_id.to_string());
    row.run_id = Set(Some(run_id.to_string()));
    row.asker = Set("{}".into());
    row.level = Set("stops".into());
    row.text = Set("Which one?".into());
    row.insert(&session).await.expect("question");
    session.commit().await.expect("commit");
}

async fn off(ticket_id: &str) -> Value {
    view::line(&database::session(), ticket_id).await.expect("read").expect("the ticket")["off"].clone()
}

#[tokio::test]
async fn a_quiet_run_is_asked_once_and_its_answer_is_kept() {
    let answering = json!({"*": {"answer": "All green."}}).to_string();
    let _guard = init(&[("FAKE_CLAUDE_CHECKIN", &answering)]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;

    ahead(20);
    checkin::look(&pid).await.expect("look");
    assert!(checkins(&work.run).await.is_empty(), "20 minutes is not quiet yet");

    ahead(26);
    checkin::look(&pid).await.expect("look");
    let row = only(&work.run).await;
    assert_eq!((row.state.as_str(), row.question.as_str(), row.asked_by), ("asked", checkin::QUESTION, None));
    let said = messages(&work.run).await;
    assert_eq!(said.len(), 1);
    assert!(format!("{:?}", said[0]).contains("Board AI"), "{:?}", said[0]);
    // the question reached the conversation: the stand-in answers it with its status tool
    step_with(&work.run, "ai_run").await;
    assert_eq!(run_count().await, 1, "a question starts no run");
    assert_eq!(lines(&work.ticket).await, [("Board AI".to_string(), "asked".to_string())]);

    checkin::status(&work.run, "Tests are green. Next: docs.", false).await.expect("a status");
    let row = only(&work.run).await;
    assert_eq!((row.state.as_str(), row.answer.as_deref()), (state::ANSWERED, Some("Tests are green. Next: docs.")));
    assert!(row.answered_at.is_some());
    assert_eq!(lines(&work.ticket).await[1], ("Backend".to_string(), "answered".to_string()));
    assert!(suggestions(&work.ticket, "suggested").await.is_empty(), "nothing for the owner");
    assert!(list_of(&read(&work.ticket).await.comments).is_empty());

    ahead(60);
    checkin::look(&pid).await.expect("look");
    assert_eq!(checkins(&work.run).await.len(), 1, "not again within two hours");
    stop().await;
}

#[tokio::test]
async fn nobody_is_asked_while_the_switch_is_off_or_all_ai_is_paused() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;
    ahead(40);
    set(&pid, json!({"ask_teams": false})).await;
    checkin::look(&pid).await.expect("look");
    set(&pid, json!({"ask_teams": true})).await;
    ai_settings(&pid, |row| row.paused_all = Set(true)).await;
    checkin::look(&pid).await.expect("look");
    assert!(checkins(&work.run).await.is_empty());
    assert!(messages(&work.run).await.is_empty());
    stop().await;
}

#[tokio::test]
async fn a_command_that_still_runs_explains_the_quiet() {
    let _guard = init(&[("FAKE_CLAUDE_MODE", "dev_server")]).await;
    let pid = project().await;
    let (member, _) = common::team(&pid, "Backend", opts()).await;
    let ticket = common::ticket(&pid, "Build", "in-progress").await.id;
    let new = NewRun { ticket_id: Some(&ticket), member_id: &member.id, ..NewRun::default() };
    let run = runs::create_run(&database::session(), new).await.expect("a run").id;
    step_with(&run, "npm run dev").await;

    ahead(40);
    checkin::look(&pid).await.expect("look");
    let row = only(&run).await;
    assert_eq!((row.state.as_str(), row.reason.as_deref(), row.question.as_str()), ("not_needed", Some("command"), ""));
    assert!(row.known.contains("npm run dev"), "{}", row.known);
    assert!(messages(&run).await.is_empty());
    assert!(lines(&ticket).await.is_empty());

    ahead(60);
    checkin::look(&pid).await.expect("look");
    assert_eq!(checkins(&run).await.len(), 1, "said once, not at every look");
    stop().await;
}

#[tokio::test]
async fn an_open_question_or_a_pause_explains_the_quiet() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let asking = working(&pid, "Backend").await;
    let paused = working(&pid, "Docs").await;
    asks_a_person(&pid, &asking.run).await;
    edit_run(&paused.run, |r| r.paused = Set(true)).await;

    ahead(40);
    checkin::look(&pid).await.expect("look");
    assert_eq!(only(&asking.run).await.reason.as_deref(), Some("question"));
    assert_eq!(only(&paused.run).await.reason.as_deref(), Some("paused"));
    assert!(messages(&asking.run).await.is_empty() && messages(&paused.run).await.is_empty());
    stop().await;
}

#[tokio::test]
async fn a_day_of_looks_asks_a_run_once_in_two_hours_and_three_teams_a_look() {
    let _guard = init(&[]).await;
    let pid = project().await;
    // five teams work at the same time
    ai_settings(&pid, |row| row.board_max_parallel = Set(10)).await;
    let mut runs_at_work = Vec::new();
    for team in ["Backend", "Frontend", "Docs", "Tests", "Design"] {
        // an account runs two at once, so each team has its own
        let account = common::account(team).await;
        common::login(&account.folder, "team@example.com");
        runs_at_work.push(working_as(&pid, team, common::TeamOpts { account_id: Some(account.id), ..opts() }).await);
    }
    let mut asked: Vec<Vec<i64>> = vec![Vec::new(); runs_at_work.len()];
    let mut before = 0;
    for minute in (30..=24 * 60).step_by(10) {
        ahead(minute);
        checkin::look(&pid).await.expect("look");
        let mut now = 0;
        for (at, work) in runs_at_work.iter().enumerate() {
            let rows = checkins(&work.run).await.len();
            now += rows;
            if rows > asked[at].len() {
                asked[at].push(minute);
            }
        }
        assert!(now - before <= checkin::PER_LOOK, "{} teams in one look", now - before);
        before = now;
    }
    for times in &asked {
        assert!(times.len() >= 11, "every run is asked through the day: {times:?}");
        assert!(times.windows(2).all(|w| w[1] - w[0] >= 120), "twice within two hours: {times:?}");
    }
    assert_eq!(run_count().await, 5, "no question starts a run");
    stop().await;
}

#[tokio::test]
async fn a_full_limit_holds_every_question_back() {
    let _guard = init(&[("FAKE_CLAUDE_QUOTA", "0.95")]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;
    ahead(26);
    checkin::look(&pid).await.expect("look");
    assert!(checkins(&work.run).await.is_empty() && messages(&work.run).await.is_empty());
    let refused = checkin::ask_team(&work.ticket, PERSON).await;
    let Err(checkin::Error::Refused(why)) = refused else { panic!("{refused:?}") };
    assert!(why.starts_with("Held back by your limit until "), "{why}");
    assert_eq!(off(&work.ticket).await, "limit");
    stop().await;
}

#[tokio::test]
async fn a_person_asks_also_within_two_hours_and_a_waiting_question_is_not_doubled() {
    let _guard = init(&[]).await;
    let pid = project().await;
    set(&pid, json!({"ask_teams": false})).await;
    let work = working(&pid, "Backend").await;

    let first = checkin::ask_team(&work.ticket, PERSON).await.expect("asked");
    assert_eq!((first.state.as_str(), first.asked_by.as_deref()), ("asked", Some(PERSON)));
    let again = checkin::ask_team(&work.ticket, PERSON).await.expect("the same question");
    assert_eq!(again.id, first.id);
    assert_eq!(messages(&work.run).await.len(), 1);

    checkin::status(&work.run, "Half done.", false).await.expect("a status");
    let second = checkin::ask_team(&work.ticket, PERSON).await.expect("asked again");
    assert_ne!(second.id, first.id);
    assert_eq!(
        lines(&work.ticket).await,
        [
            (PERSON.to_string(), "asked".to_string()),
            ("Backend".to_string(), "answered_person".to_string()),
            (PERSON.to_string(), "asked".to_string()),
        ]
    );

    let other = common::ticket(&pid, "Nobody on it", "todo").await.id;
    for ticket in [other.as_str(), "T-none"] {
        let refused = checkin::ask_team(ticket, PERSON).await;
        let Err(checkin::Error::Refused(why)) = refused else { panic!("{refused:?}") };
        assert_eq!(why, "No team works on this ticket now.");
    }
    runs::cancel(&work.run, PERSON, None, None, false).await.expect("stopped");
    assert!(matches!(checkin::ask_team(&work.ticket, PERSON).await, Err(checkin::Error::Refused(_))));
    assert_eq!(off(&work.ticket).await, "no_run");
    stop().await;
}

/// What happens between the look and the delivery, and the reason the row then gives.
async fn between(meanwhile: &'static str, pid: &str, work: &Work) {
    let (project, run) = (pid.to_string(), work.run.clone());
    checkin::set_before_delivery(Some(Arc::new(move || {
        let (project, run) = (project.clone(), run.clone());
        Box::pin(async move {
            if meanwhile == "question" {
                asks_a_person(&project, &run).await;
            } else {
                // the run ends where it is held, not by a command the runner has still to take
                let mode = runner_link::mode();
                runner_link::set_mode(Some("inprocess"));
                runs::cancel(&run, PERSON, None, None, false).await.expect("stopped");
                runner_link::set_mode(Some(mode));
            }
        })
    })));
    ahead(26);
    checkin::look(pid).await.expect("look");
    checkin::set_before_delivery(None);
    let row = only(&work.run).await;
    assert_eq!((row.state.as_str(), row.reason.as_deref()), ("not_needed", Some(meanwhile)));
    assert!(messages(&work.run).await.is_empty(), "nothing was said to the run");
    assert!(lines(&work.ticket).await.is_empty());
    assert_eq!(run_count().await, 1, "no run was started");
}

#[tokio::test]
async fn a_run_that_ends_or_asks_between_look_and_delivery_hears_nothing() {
    for mode in ["inprocess", "process"] {
        for meanwhile in ["ended", "question"] {
            let _guard = init(&[]).await;
            let pid = project().await;
            let work = working(&pid, &format!("Backend {mode} {meanwhile}")).await;
            // in process mode the test is the runner as well
            runner_link::set_mode(Some(mode));
            let runner = tokio::spawn(async {
                loop {
                    kb_ai_run::runner::poll_commands(false).await.expect("poll");
                    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
                }
            });
            between(meanwhile, &pid, &work).await;
            runner.abort();
            runner_link::set_mode(Some("inprocess"));
            if meanwhile == "question" {
                common::clear::<ai_question::Entity>().await;
            }
            stop().await;
        }
    }
}

#[tokio::test]
async fn in_process_mode_the_runner_delivers_and_a_runner_that_is_too_late_says_nothing() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let delivered = working(&pid, "Backend").await;
    runner_link::set_mode(Some("process"));
    let runner = tokio::spawn(async {
        loop {
            kb_ai_run::runner::poll_commands(false).await.expect("poll");
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
    });
    let row = checkin::ask_team(&delivered.ticket, PERSON).await.expect("asked");
    assert_eq!(row.state, "asked");
    assert_eq!(messages(&delivered.run).await.len(), 1);
    runner.abort();
    let _ = runner.await;

    runner_link::set_mode(Some("inprocess"));
    let late = working(&pid, "Docs").await;
    runner_link::set_mode(Some("process"));
    runner_link::set_command_wait(1.0);
    let row = checkin::ask_team(&late.ticket, PERSON).await.expect("answered");
    assert_eq!((row.state.as_str(), row.reason.as_deref()), ("not_needed", Some("not_live")));
    // the runner comes round after the board gave up
    kb_ai_run::runner::poll_commands(false).await.expect("poll");
    assert!(messages(&late.run).await.is_empty());
    assert_eq!(run_count().await, 2);
    runner_link::set_command_wait(8.0);
    runner_link::set_mode(Some("inprocess"));
    stop().await;
}

#[tokio::test]
async fn a_question_to_a_run_that_ends_is_dropped() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;
    checkin::ask_team(&work.ticket, PERSON).await.expect("asked");
    runs::cancel(&work.run, PERSON, None, None, false).await.expect("stopped");
    checkin::sweep().await.expect("sweep");
    let row = only(&work.run).await;
    assert_eq!((row.state.as_str(), row.reason.as_deref()), ("not_needed", Some("ended")));
    stop().await;
}

#[tokio::test]
async fn a_team_that_cannot_go_on_waits_under_needs_your_yes_until_a_person_writes() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;
    checkin::ask_team(&work.ticket, PERSON).await.expect("asked");
    let long = format!("I need the key. {}", "ă".repeat(500));
    checkin::status(&work.run, &long, true).await.expect("a status");

    let row = only(&work.run).await;
    let answer = row.answer.clone().expect("the answer");
    assert_eq!(answer.chars().count(), checkin::ANSWER_MAX + 1, "cut, with an ellipsis");
    assert!(answer.ends_with('…'));
    let found = suggestions(&work.ticket, "suggested").await;
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].kind, "answer");
    let why = why(&found[0]);
    assert!(why.starts_with("I asked at ") && why.contains(". It answered at "), "{why}");
    let comments = list_of(&read(&work.ticket).await.comments);
    assert_eq!((comments.len(), &comments[0]["author"]), (1, &json!("Backend")));
    let member = run_row(&work.run).await.member_id;
    assert_eq!(comments[0]["ai"]["member_id"], json!(member), "a reply under it asks the team again");
    assert_eq!(off(&work.ticket).await, "waits");
    assert!(tidy::yes(&found[0].id, PERSON, false).await.is_err(), "it waits for words, not a yes");

    checkin::sweep().await.expect("sweep");
    assert_eq!(suggestions(&work.ticket, "suggested").await.len(), 1, "its own comment answers nothing");

    for own in ["Backend", kb_assist::assistant::round::rules::BOARD_AI] {
        checkin::hear(&work.ticket, "Noted.", own).await.expect("heard");
    }
    assert_eq!(messages(&work.run).await.len(), 1, "only the question: an AI's words answer nothing");

    checkin::hear(&work.ticket, "Here is the key.", PERSON).await.expect("heard");
    let said = messages(&work.run).await;
    let answer = said.iter().find(|m| m.peer == PERSON).expect("the person's words reached the run");
    assert_eq!((answer.direction.as_str(), answer.text.as_str()), ("in", "Here is the key."));
    assert!(suggestions(&work.ticket, "suggested").await.is_empty());
    assert_eq!(off(&work.ticket).await, Value::Null);

    checkin::hear(&work.ticket, "And one more thing.", PERSON).await.expect("heard");
    assert_eq!(messages(&work.run).await.len(), 2, "the answer is passed on once, not every later comment");
    stop().await;
}

#[tokio::test]
async fn a_run_that_cannot_take_the_answer_keeps_the_suggestion() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;
    checkin::ask_team(&work.ticket, PERSON).await.expect("asked");
    checkin::status(&work.run, "I need the key.", true).await.expect("a status");
    edit_run(&work.run, |r| r.paused = Set(true)).await;

    checkin::hear(&work.ticket, "Here is the key.", PERSON).await.expect("heard");
    assert_eq!(messages(&work.run).await.len(), 1);
    assert_eq!(suggestions(&work.ticket, "suggested").await.len(), 1, "nothing looks answered that is not");
    stop().await;
}

#[tokio::test]
async fn a_request_that_is_dropped_still_delivers_its_question() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;
    checkin::set_before_delivery(Some(Arc::new(|| {
        Box::pin(tokio::time::sleep(std::time::Duration::from_millis(500)))
    })));
    let ticket = work.ticket.clone();
    let request = tokio::spawn(async move { checkin::ask_team(&ticket, PERSON).await.map(|row| row.id) });
    while checkins(&work.run).await.is_empty() {
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    // the person closes the window while the question is on its way
    request.abort();
    let _ = request.await;
    let end = std::time::Instant::now() + std::time::Duration::from_secs(10);
    while lines(&work.ticket).await.is_empty() {
        assert!(std::time::Instant::now() < end, "the question was never delivered");
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }
    checkin::set_before_delivery(None);
    assert_eq!(messages(&work.run).await.len(), 1);
    stop().await;
}

#[tokio::test]
async fn a_question_that_was_never_sent_is_dropped_not_counted_as_unanswered() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;
    checkin::ask_team(&work.ticket, PERSON).await.expect("asked");
    // as when the board stopped between writing the row and sending the words
    common::clear::<ai_run_message::Entity>().await;
    ahead(16);
    checkin::sweep().await.expect("sweep");
    let row = only(&work.run).await;
    assert_eq!((row.state.as_str(), row.reason.as_deref()), ("not_needed", Some("not_live")));
    assert!(suggestions(&work.ticket, "suggested").await.is_empty());
    stop().await;
}

/// Puts a step of the run on record, at the board's clock.
async fn step(run_id: &str, seq: i64, kind: &str, title: &str, finished: bool) {
    let session = database::session();
    let mut row = ai_run_step::new();
    row.run_id = Set(run_id.to_string());
    row.seq = Set(seq as _);
    row.kind = Set(kind.to_string());
    row.title = Set(title.to_string());
    row.output = Set(finished.then(|| "done".to_string()));
    row.insert(&session).await.expect("a step");
    session.commit().await.expect("commit");
}

#[tokio::test]
async fn a_team_that_moved_or_waits_since_the_question_is_not_offered_a_restart() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let moved = working(&pid, "Backend").await;
    let asking = working(&pid, "Docs").await;
    ahead(26);
    checkin::look(&pid).await.expect("look");
    ahead(30);
    step(&moved.run, 900, "tool", "Reading the code", true).await;
    asks_a_person(&pid, &asking.run).await;
    ahead(42);
    checkin::sweep().await.expect("sweep");
    for work in [&moved, &asking] {
        assert_eq!(only(&work.run).await.state, state::NO_ANSWER);
        assert!(suggestions(&work.ticket, "suggested").await.is_empty());
    }
    stop().await;
}

#[tokio::test]
async fn a_team_that_said_it_waits_is_not_asked_again() {
    let _guard = init(&[]).await;
    let pid = project().await;
    ai_settings(&pid, |row| row.board_max_parallel = Set(10)).await;
    let mut at_work = Vec::new();
    for team in ["Backend", "Docs", "QA", "Ops"] {
        // an account runs two at once, so each team has its own
        let account = common::account(&format!("waits-{team}")).await;
        common::login(&account.folder, "team@example.com");
        at_work.push(working_as(&pid, team, common::TeamOpts { account_id: Some(account.id), ..opts() }).await);
    }
    let [waiting, answered, went_on, said_again] = &at_work[..] else { panic!("four teams") };
    for work in &at_work {
        checkin::ask_team(&work.ticket, PERSON).await.expect("asked");
        checkin::status(&work.run, "I need the key.", true).await.expect("a status");
    }
    let card = suggestions(&waiting.ticket, "suggested").await;
    tidy::no(&card[0].id, PERSON).await.expect("no");
    // nobody asked for this one, and it takes the card with it: no one else would bring it back
    checkin::status(&said_again.run, "Still need the key.", true).await.expect("a status");
    checkin::hear(&answered.ticket, "Here is the key.", PERSON).await.expect("heard");
    ahead(20);
    step(&went_on.run, 900, "tool", "Reading the code", true).await;

    ahead(150);
    checkin::look(&pid).await.expect("look");

    assert_eq!(checkins(&waiting.run).await.len(), 1, "it would only say the same again");
    assert_eq!(checkins(&answered.run).await.len(), 2, "a person wrote: its quiet is news again");
    assert_eq!(checkins(&went_on.run).await.len(), 2, "it went back to work and is quiet now");
    assert_eq!(
        checkins(&said_again.run).await.len(),
        3,
        "its last status answers no question: a person is not told it waits"
    );
    stop().await;
}

#[tokio::test]
async fn an_older_command_without_a_result_still_explains_the_quiet() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;
    step(&work.run, 900, "command", "npm run dev", false).await;
    step(&work.run, 901, "command", "ls", true).await;
    ahead(40);
    checkin::look(&pid).await.expect("look");
    let row = only(&work.run).await;
    assert_eq!(row.reason.as_deref(), Some("command"));
    assert!(row.known.contains("npm run dev"), "{}", row.known);
    let line = view::line(&database::session(), &work.ticket).await.expect("read").expect("the ticket");
    assert_eq!((&line["explains"], line["command_since"].is_string()), (&json!("command"), true));
    stop().await;
}

#[tokio::test]
async fn a_team_that_has_not_started_is_not_asked() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;
    edit_run(&work.run, |r| r.state = Set("starting".into())).await;
    assert_eq!(off(&work.ticket).await, "not_started");
    let refused = checkin::ask_team(&work.ticket, PERSON).await;
    let Err(checkin::Error::Refused(why)) = refused else { panic!("{refused:?}") };
    assert_eq!(why, "The team has not started yet.");
    assert!(checkins(&work.run).await.is_empty());
    edit_run(&work.run, |r| r.state = Set("running".into())).await;
    stop().await;
}

#[tokio::test]
async fn a_late_answer_counts_also_after_a_press_that_asked_nothing() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = silent_for_15_minutes(&pid, "Backend").await;
    asks_a_person(&pid, &work.run).await;
    let row = checkin::ask_team(&work.ticket, PERSON).await.expect("a press");
    assert_eq!(row.state, "not_needed");
    common::clear::<ai_question::Entity>().await;

    checkin::status(&work.run, "Here after all.", false).await.expect("a late answer");
    let rows = checkins(&work.run).await;
    assert_eq!(rows.len(), 2, "{rows:?}");
    assert_eq!((rows[0].state.as_str(), rows[0].answer.as_deref()), (state::ANSWERED, Some("Here after all.")));
    stop().await;
}

#[tokio::test]
async fn a_status_nobody_asked_for_is_one_line_every_ten_minutes() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;

    let refused = |result: Result<(), checkin::Error>| match result {
        Err(checkin::Error::Refused(why)) => why,
        other => panic!("{other:?}"),
    };
    assert_eq!(refused(checkin::status(&work.run, "  ", false).await), "ai_run(action='status') needs `text`.");
    assert_eq!(refused(checkin::status("no-run", "x", false).await), "Only a run on a ticket has a status to write.");

    checkin::status(&work.run, "Half done.", true).await.expect("a status");
    let row = only(&work.run).await;
    assert_eq!((row.state.as_str(), row.question.as_str()), (state::ANSWERED, ""));
    assert_eq!(lines(&work.ticket).await, [("Backend".to_string(), "status".to_string())]);
    assert!(suggestions(&work.ticket, "suggested").await.is_empty(), "nobody asked, so nothing for the owner");
    assert!(list_of(&read(&work.ticket).await.comments).is_empty());

    assert_eq!(
        refused(checkin::status(&work.run, "Again.", false).await),
        "You wrote your status a moment ago. Write it again in 10 minutes."
    );
    ahead(11);
    checkin::status(&work.run, "Again.", false).await.expect("after ten minutes");
    assert_eq!(checkins(&work.run).await.len(), 2);
    // an unasked line does not count against the two hours
    ahead(40);
    checkin::look(&pid).await.expect("look");
    assert_eq!(checkins(&work.run).await.len(), 3);
    stop().await;
}

/// A quiet run that was asked and said nothing for 15 minutes.
async fn silent_for_15_minutes(pid: &str, team: &str) -> Work {
    let work = working(pid, team).await;
    ahead(26);
    checkin::look(pid).await.expect("look");
    ahead(40);
    checkin::sweep().await.expect("sweep");
    assert_eq!(only(&work.run).await.state, "asked", "14 minutes is not too long yet");
    ahead(42);
    checkin::sweep().await.expect("sweep");
    assert_eq!(only(&work.run).await.state, state::NO_ANSWER);
    work
}

#[tokio::test]
async fn no_answer_for_15_minutes_suggests_a_restart_and_a_yes_restarts() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = silent_for_15_minutes(&pid, "Backend").await;
    assert_eq!(lines(&work.ticket).await[1], ("Board AI".to_string(), "no_answer".to_string()));
    let found = suggestions(&work.ticket, "suggested").await;
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].kind, "restart");
    assert!(why(&found[0]).ends_with("and there was no answer for 15 minutes."), "{}", found[0].reason);
    assert!(kb_ai_run::resources::restarts_of(&run_row(&work.run).await).is_empty(), "not restarted by itself");

    let line = view::line(&database::session(), &work.ticket).await.expect("read").expect("the ticket");
    assert_eq!(line["moved"], json!(false));
    let row = tidy::yes(&found[0].id, PERSON, false).await.expect("yes");
    assert_eq!(row.state, "done");
    assert!(tidy::undo(&row.id, PERSON).await.is_err(), "a restart cannot be taken back");
    let said = lines(&work.ticket).await;
    assert_eq!(said.last(), Some(&(PERSON.to_string(), "restarted".to_string())), "who said yes is on the ticket");
    let line = view::line(&database::session(), &work.ticket).await.expect("read").expect("the ticket");
    assert_eq!(line["moved"], json!(true), "the old silence is not told as how it goes now");
    stop().await;
}

#[tokio::test]
async fn a_late_answer_takes_the_restart_away_and_a_no_leaves_the_run_alone() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let late = silent_for_15_minutes(&pid, "Backend").await;
    checkin::status(&late.run, "Still here: a long download.", false).await.expect("a late answer");
    assert_eq!(only(&late.run).await.state, state::ANSWERED);
    assert!(suggestions(&late.ticket, "suggested").await.is_empty());
    stop().await;

    runs::RT.reset();
    runs::start_scheduler().await.expect("the scheduler starts");
    runs::set_cli_env(vec![("FAKE_CLAUDE_MODE".into(), "quiet".into())]);
    ahead(0);
    let other = project().await;
    let left = silent_for_15_minutes(&other, "Docs").await;
    let found = suggestions(&left.ticket, "suggested").await;
    tidy::no(&found[0].id, PERSON).await.expect("no");
    ahead(42 + 100);
    checkin::look(&other).await.expect("look");
    assert_eq!(checkins(&left.run).await.len(), 1, "left alone for two hours after the no");
    ahead(42 + 125);
    checkin::look(&other).await.expect("look");
    assert_eq!(checkins(&left.run).await.len(), 2);
    stop().await;
}

#[tokio::test]
async fn no_restart_is_suggested_when_the_owner_leaves_it_or_a_release_holds_the_ticket() {
    let _guard = init(&[]).await;
    let pid = project().await;
    set(&pid, json!({"may": {"restart": "leaves"}})).await;
    let left = silent_for_15_minutes(&pid, "Backend").await;
    assert!(suggestions(&left.ticket, "suggested").await.is_empty());

    let held = project().await;
    ahead(0);
    let work = working(&held, "Docs").await;
    let session = database::session();
    let goal = common::ticket(&held, "Release 1.0", "todo").await.id;
    let mut row = release::new();
    row.ticket_id = Set(goal.clone());
    row.project_id = Set(held.clone());
    row.version = Set("1.0.0".into());
    row.state = Set("running".into());
    row.branch = Set("release/next".into());
    row.base_branch = Set("main".into());
    row.pause_reason = Set(String::new());
    row.insert(&session).await.expect("release");
    let mut row = release_ticket::new();
    row.id = Set(release_ticket::row_id(&goal, &work.ticket));
    row.release_id = Set(goal.clone());
    row.ticket_id = Set(work.ticket.clone());
    row.state = Set("waiting".into());
    row.position = Set(1);
    row.attempts = Set(0);
    row.reason = Set(String::new());
    row.insert(&session).await.expect("release ticket");
    session.commit().await.expect("commit");
    ahead(26);
    checkin::look(&held).await.expect("look");
    ahead(42);
    checkin::sweep().await.expect("sweep");
    assert_eq!(only(&work.run).await.state, state::NO_ANSWER);
    assert!(suggestions(&work.ticket, "suggested").await.is_empty());
    checkin::status(&work.run, "I need the key.", true).await.expect("a late answer");
    assert_eq!(list_of(&read(&work.ticket).await.comments).len(), 1, "the line stands on the ticket");
    assert!(suggestions(&work.ticket, "suggested").await.is_empty(), "the release driver decides about its tickets");
    assert_eq!(off(&work.ticket).await, json!("waits"), "the ticket says that the team waits");
    let session = database::session();
    let held = release_ticket::Entity::find()
        .filter(release_ticket::Column::TicketId.eq(work.ticket.as_str()))
        .one(&session)
        .await
        .expect("read")
        .expect("the release ticket");
    let mut held = held.into_active_model();
    held.state = Set("moved_out".into());
    held.update(&session).await.expect("moved out");
    session.commit().await.expect("commit");
    assert_eq!(off(&work.ticket).await, json!("waits"), "the release let go, the team still waits");
    checkin::hear(&work.ticket, "Here is the key.", PERSON).await.expect("heard");
    assert_eq!(off(&work.ticket).await, Value::Null);
    stop().await;
}

#[tokio::test]
async fn a_run_that_waits_for_a_yes_or_no_gets_one_suggestion() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = silent_for_15_minutes(&pid, "Backend").await;
    ahead(42 + 130);
    checkin::look(&pid).await.expect("look");
    assert_eq!(checkins(&work.run).await.len(), 1, "not asked again while the suggestion waits");
    checkin::ask_team(&work.ticket, PERSON).await.expect("a person asks anyway");
    ahead(42 + 147);
    checkin::sweep().await.expect("sweep");
    assert_eq!(checkins(&work.run).await[1].state, state::NO_ANSWER);
    assert_eq!(suggestions(&work.ticket, "suggested").await.len(), 1);
    stop().await;
}

#[tokio::test]
async fn a_question_and_a_missing_answer_leave_a_hung_ticket_stuck() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;
    ahead(26);
    checkin::ask_team(&work.ticket, PERSON).await.expect("asked");
    ahead(42);
    checkin::sweep().await.expect("sweep");
    assert_eq!(only(&work.run).await.state, state::NO_ANSWER);
    let session = database::session();
    let facts = rules::load(&session, &pid).await.expect("facts");
    let cfg = config::load(&session, &pid).await.expect("settings");
    // one minute short of three days after the question: stuck only if neither it nor the silence counts
    let asked = only(&work.run).await.asked_at;
    let asked = chrono::DateTime::parse_from_rfc3339(&asked).expect("a time");
    let found = rules::find(&facts, &cfg, &(asked + chrono::Duration::days(3) - chrono::Duration::minutes(1)));
    assert!(found.iter().any(|f| f.kind == "stuck" && f.ticket_id.as_deref() == Some(&work.ticket)), "{found:?}");
    stop().await;
}

#[tokio::test]
async fn the_comment_holds_all_of_a_cut_answer() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let long = "done ".repeat(100).trim_end().to_string();
    let asked = working(&pid, "Backend").await;
    checkin::ask_team(&asked.ticket, PERSON).await.expect("asked");
    checkin::status(&asked.run, "All green.", false).await.expect("a short answer");
    assert!(list_of(&read(&asked.ticket).await.comments).is_empty(), "a short answer needs no comment");
    ahead(1);
    checkin::ask_team(&asked.ticket, PERSON).await.expect("asked again");
    checkin::status(&asked.run, &long, false).await.expect("an answer");
    let unasked = working(&pid, "Docs").await;
    checkin::status(&unasked.run, &long, false).await.expect("a line");
    for work in [&asked, &unasked] {
        let kept = checkins(&work.run).await.pop().expect("a check-in").answer.expect("an answer");
        assert!(kept.ends_with('…'));
        let comments = list_of(&read(&work.ticket).await.comments);
        assert_eq!(comments.len(), 1);
        assert!(comments[0].to_string().contains(&long));
    }
    stop().await;
}

#[tokio::test]
async fn the_ticket_line_says_what_the_board_knows() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;
    let session = database::session();
    let line = view::line(&session, &work.ticket).await.expect("read").expect("the ticket");
    assert_eq!((&line["team"], &line["off"], &line["checkin"]), (&json!("Backend"), &Value::Null, &Value::Null));
    assert_eq!(line["run"]["id"], json!(work.run));
    assert_eq!(line["last_step"]["text"], json!("Working on it."));
    drop(session);

    checkin::ask_team(&work.ticket, PERSON).await.expect("asked");
    let line = view::line(&database::session(), &work.ticket).await.expect("read").expect("the ticket");
    assert_eq!((&line["checkin"]["state"], &line["answered"]), (&json!("asked"), &Value::Null));
    let list = view::list(&database::session(), &pid, Some(&work.ticket), None).await.expect("list");
    assert_eq!(list.len(), 1);
    assert_eq!(list[0]["known"]["run"]["state"], json!("running"));
    let none = view::list(&database::session(), &pid, None, Some("2999-01-01T00:00:00Z")).await.expect("list");
    assert!(none.is_empty());
    assert!(view::line(&database::session(), "T-none").await.expect("read").is_none());
    stop().await;
}

/// What the chat is told waits for a yes, and what the page Today shows: the sentences (gh-541).
async fn waiting_words(project_id: &str) -> (Vec<String>, Vec<String>) {
    use kb_assist::assistant::facts;
    let query = facts::Query {
        action: facts::Action::Today,
        ticket: None,
        since: None,
        until: None,
        all_projects: false,
        limit: None,
    };
    let session = database::session();
    let today = facts::answer(&session, project_id, PERSON, "no run", query).await.expect("today");
    let (_, items) = tidy::view::list(&session, project_id, Some("suggested")).await.expect("the list");
    let words = |rows: &[Value], key: &str| rows.iter().filter_map(|r| r[key].as_str().map(str::to_string)).collect();
    (words(today["waits_for_your_yes"].as_array().expect("a list"), "why"), words(&items, "reason"))
}

#[tokio::test]
async fn a_restart_of_an_earlier_day_says_which_day_and_goes_once_the_team_writes() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = silent_for_15_minutes(&pid, "Backend").await;
    let (told, shown) = waiting_words(&pid).await;
    assert_eq!(told, shown, "the chat and the page read the same");
    assert!(told[0].starts_with("I asked at "), "{told:?}");
    ahead(24 * 60 + 20);
    let (told, shown) = waiting_words(&pid).await;
    assert_eq!(told, shown);
    assert!(told[0].starts_with("Yesterday: I asked at "), "{told:?}");
    let found = suggestions(&work.ticket, "suggested").await;
    checkin::status(&work.run, "Still here.", false).await.expect("a status");
    assert_eq!(waiting_words(&pid).await, (vec![], vec![]));
    assert!(tidy::yes(&found[0].id, PERSON, false).await.is_err());
    assert_eq!(suggestions(&work.ticket, "gone").await.len(), 1);
    stop().await;
}

#[tokio::test]
async fn an_answer_that_waits_says_which_day_it_was_asked_and_goes_with_the_run() {
    let _guard = init(&[]).await;
    let pid = project().await;
    let work = working(&pid, "Backend").await;
    checkin::ask_team(&work.ticket, PERSON).await.expect("asked");
    checkin::status(&work.run, "I need the key.", true).await.expect("a status");
    ahead(24 * 60);
    let (told, shown) = waiting_words(&pid).await;
    assert_eq!(told, shown);
    assert!(told[0].starts_with("Yesterday: I asked at "), "{told:?}");
    runs::cancel(&work.run, PERSON, None, None, false).await.expect("stopped");
    assert_eq!(waiting_words(&pid).await, (vec![], vec![]));
    stop().await;
}
