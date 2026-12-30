//! Board AI's round (gh-535): when it looks, when the AI is asked and when it is not, and what stays after. Time is
//! moved with the test clock (a debug build), in UTC; the AI is the stand-in CLI.

mod common;

use chrono::{DateTime, Datelike, Duration, NaiveDate, NaiveTime, Utc};
use kb_assist::assistant::tidy::may::Kind;
use kb_assist::assistant::{facts, health, round};
use kb_base::events;
use kb_db::database;
use kb_db::entities::{ai_account, ai_digest, ai_project_settings, ai_run, ai_team, ai_usage, board_round, ticket};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ActiveModelTrait, ColumnTrait, EntityTrait, IntoActiveModel, QueryFilter, QueryOrder};
use serde_json::{Value, json};
use tokio::sync::MutexGuard;

const BY: &str = "Cao";

/// The file the test clock reads, one per test process.
fn clock_file() -> std::path::PathBuf {
    std::env::temp_dir().join(format!("kb-board-round-clock-{}", std::process::id()))
}

async fn init() -> MutexGuard<'static, ()> {
    let file = clock_file().to_string_lossy().into_owned();
    let guard = common::init_with(&[("KANBAN_TEST_CLOCK", &file), ("TZ", "UTC")]).await;
    set_clock(Utc::now());
    common::fake(&[]);
    guard
}

/// Moves the board's clock to `at`.
fn set_clock(at: DateTime<Utc>) {
    let seconds = (at - Utc::now()).num_seconds() + 1;
    std::fs::write(clock_file(), seconds.to_string()).expect("the clock file");
}

/// The Monday at least a week from now, so no row of an earlier test is in the way.
fn monday(weeks: i64) -> NaiveDate {
    let today = Utc::now().date_naive();
    today + Duration::days(7 * weeks - i64::from(today.weekday().num_days_from_monday()))
}

fn at(day: NaiveDate, hour: u32, minute: u32) -> DateTime<Utc> {
    day.and_time(NaiveTime::from_hms_opt(hour, minute, 0).expect("a time of day")).and_utc()
}

async fn rounds(project_id: &str, kind: &str) -> Vec<board_round::Model> {
    board_round::Entity::find()
        .filter(board_round::Column::ProjectId.eq(project_id))
        .filter(board_round::Column::Kind.eq(kind))
        .order_by_asc(board_round::Column::StartedAt)
        .all(&database::session())
        .await
        .expect("rounds")
}

async fn runs(project_id: &str) -> Vec<ai_run::Model> {
    ai_run::Entity::find()
        .filter(ai_run::Column::ProjectId.eq(project_id))
        .order_by_asc(ai_run::Column::QueuedAt)
        .all(&database::session())
        .await
        .expect("runs")
}

async fn set(project_id: &str, given: Value) {
    let session = database::session();
    let mut cfg = round::config::stored(&session, project_id).await.expect("settings");
    let given = round::config::check(given.as_object().expect("an object")).expect("settings that hold");
    cfg.extend(given);
    round::config::save(&session, project_id, cfg).await.expect("save");
    session.commit().await.expect("commit");
}

async fn change(ticket_id: &str, edit: impl FnOnce(&mut ticket::ActiveModel)) {
    let session = database::session();
    let row = ticket::Entity::find_by_id(ticket_id).one(&session).await.expect("read").expect("the ticket");
    let mut row = row.into_active_model();
    edit(&mut row);
    row.update(&session).await.expect("update");
    session.commit().await.expect("commit");
}

/// Critical and nobody has it: a finding the rules report at once.
async fn urgent_ticket(project_id: &str, title: &str) -> String {
    let id = common::ticket(project_id, title, "todo").await.id;
    change(&id, |t| t.priority = Set("critical".to_string())).await;
    id
}

fn answer(body: Value) {
    common::fake(&[("FAKE_CLAUDE_ASSISTANT_JSON", &body.to_string())]);
}

fn two_sentences() {
    answer(json!({"order": [], "insights": [], "summary": "One ticket waits. Give it to someone."}));
}

fn kinds(panel: &serde_json::Map<String, Value>, list: &str) -> Vec<String> {
    panel[list].as_array().expect("a list").iter().map(|i| i["kind"].as_str().expect("kind").to_string()).collect()
}

/// Steps 4 and 7: one full round at the time on a working day, none on a weekend, none again after a restart.
#[tokio::test]
async fn one_full_round_at_the_time_on_a_working_day() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    let monday = monday(2);

    set_clock(at(monday - Duration::days(1), 8, 0));
    round::tick().await.expect("Sunday");
    assert!(rounds(&pid, "full").await.is_empty(), "no round on Sunday");

    set_clock(at(monday, 7, 59) - Duration::seconds(5));
    round::tick().await.expect("Monday before the time");
    assert!(rounds(&pid, "full").await.is_empty(), "no round before the time");

    set_clock(at(monday, 8, 0));
    round::tick().await.expect("Monday at the time");
    round::tick().await.expect("Monday again");
    let full = rounds(&pid, "full").await;
    assert_eq!(full.len(), 1);
    assert_eq!(full[0].id, format!("full-{monday}-{pid}"));
    assert!(full[0].ended_at.is_some());

    set_clock(at(monday, 12, 0));
    round::recover().await.expect("a restart");
    round::tick().await.expect("after a restart");
    assert_eq!(rounds(&pid, "full").await.len(), 1, "a restart makes no second round");

    set_clock(at(monday + Duration::days(5), 9, 0));
    round::tick().await.expect("Saturday");
    assert_eq!(rounds(&pid, "full").await.len(), 1, "no round on Saturday");
    set(&pid, json!({"weekend": true})).await;
    round::tick().await.expect("Saturday, weekends on");
    assert_eq!(rounds(&pid, "full").await.len(), 2, "weekends add Saturday");
}

/// Step 4: a computer that was off makes the round once at the next start of the same day.
#[tokio::test]
async fn a_missed_round_is_made_at_the_next_start_of_the_same_day() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    let monday = monday(3);
    // the board knew the project before the time
    set_clock(at(monday, 6, 0));
    set(&pid, json!({"time": "08:00"})).await;
    set_clock(at(monday, 11, 0));
    round::tick().await.expect("the late start");
    assert_eq!(rounds(&pid, "full").await.len(), 1);

    // a project made after today's time waits for the next day
    let (late, _team) = common::board().await;
    round::tick().await.expect("a new project");
    assert!(rounds(&late, "full").await.is_empty());
}

/// Steps 7 and the edge "two servers on one database": one round, one look.
#[tokio::test]
async fn two_loops_make_one_round_and_two_presses_join() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    let monday = monday(4);
    set_clock(at(monday, 7, 0));
    set(&pid, json!({})).await;
    set_clock(at(monday, 8, 0));
    let (a, b) = tokio::join!(round::tick(), round::tick());
    a.and(b).expect("both loops");
    assert_eq!(rounds(&pid, "full").await.len(), 1);
    assert_eq!(rounds(&pid, "look").await.len(), 1);

    let (a, b) = tokio::join!(round::check_now(&pid, BY), round::check_now(&pid, BY));
    a.expect("the first press");
    b.expect("the second press");
    assert_eq!(rounds(&pid, "full").await.len(), 2, "the second press joins the round that is being made");
}

/// Steps 3 and 5: a day of an idle board with AI on: 24 looks, one full round, no AI run, no change.
#[tokio::test]
async fn an_idle_day_starts_no_ai_run() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    set(&pid, json!({"ai": true})).await;
    let done = common::ticket(&pid, "Old work", "done").await;
    let monday = monday(5);
    for hour in 0..24 {
        set_clock(at(monday, 0, 0) + Duration::seconds(hour * 3605));
        round::tick().await.expect("a tick");
    }
    assert_eq!(rounds(&pid, "look").await.len(), 24);
    let full = rounds(&pid, "full").await;
    assert_eq!(full.len(), 1);
    assert_eq!((full[0].ai.as_str(), full[0].found, full[0].error.as_deref()), ("nothing_new", 0, None));
    assert!(runs(&pid).await.is_empty(), "an idle board asks no AI");
    let session = database::session();
    let spent = ai_usage::Entity::find().filter(ai_usage::Column::ProjectId.eq(&pid)).all(&session).await;
    assert!(spent.expect("usage").is_empty());
    let after = ticket::Entity::find_by_id(&done.id).one(&session).await.expect("read").expect("the ticket");
    assert_eq!((after.updated_at, after.comments), (done.updated_at, done.comments));
}

/// Step 5: AI off, the round counts and writes its digest from the numbers.
#[tokio::test]
async fn without_ai_the_round_still_counts() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    urgent_ticket(&pid, "Ship it").await;
    let listening = events::subscribe();
    round::check_now(&pid, BY).await.expect("the round");
    let full = rounds(&pid, "full").await;
    assert_eq!((full[0].ai.as_str(), full[0].found, full[0].new), ("off", 1, 1));
    // the rounds route tells its times in UTC with a Z
    let out = round::round_out(&full[0]);
    for field in ["started_at", "ended_at"] {
        assert!(out[field].as_str().is_some_and(|at| at.ends_with('Z')), "{field}: {out}");
    }
    // the end of the round is told to the open pages
    let told: Vec<Value> = std::iter::from_fn(|| listening.try_recv())
        .filter_map(|text| serde_json::from_str(&text).ok())
        .filter(|event: &Value| event["type"] == "board_ai.round")
        .collect();
    events::unsubscribe(&listening);
    assert_eq!(told, [json!({"type": "board_ai.round", "project_id": pid, "id": full[0].id})]);
    assert!(runs(&pid).await.is_empty());
    let session = database::session();
    let digest = ai_digest::Entity::find().filter(ai_digest::Column::ProjectId.eq(&pid)).all(&session).await;
    let digest = digest.expect("digests");
    assert_eq!(digest.len(), 1);
    let panel = health::panel(&session, &pid).await.expect("panel");
    assert_eq!(panel["digest"]["by_ai"], false);
    assert_eq!(panel["digest"]["text"], "0 done yesterday, 0 in progress, 0 blocked. 1 thing needs your attention.");

    // the log of the AIs is said only once a check found it wrong
    let mut state = kb_db::edit(kb_ai::audit::lock_state(&session).await.expect("state"));
    state.state = kb_db::sea_orm::ActiveValue::Set("broken".to_string());
    state.update(&session).await.expect("broken");
    session.commit().await.expect("commit");
    drop(session);
    round::check_now(&pid, BY).await.expect("the next round");
    let panel = health::panel(&database::session(), &pid).await.expect("panel");
    let text = panel["digest"]["text"].as_str().expect("text");
    assert!(text.ends_with(" The log of the AIs is not in order."), "{text}");
}

/// Step 5: the small model at low effort unless another was chosen; asked only when something is new.
#[tokio::test]
async fn the_ai_is_asked_only_for_something_new_and_with_the_chosen_model() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    set(&pid, json!({"ai": true})).await;
    let id = urgent_ticket(&pid, "Ship it").await;
    two_sentences();
    round::check_now(&pid, BY).await.expect("the first round");
    round::check_now(&pid, BY).await.expect("nothing changed");
    let full = rounds(&pid, "full").await;
    assert_eq!([full[0].ai.as_str(), full[1].ai.as_str()], ["used", "nothing_new"]);
    let asked = runs(&pid).await;
    assert_eq!(asked.len(), 1);
    assert_eq!((asked[0].model.as_deref(), asked[0].effort.as_deref()), (Some("haiku"), Some("low")));
    assert_eq!(full[0].run_id.as_deref(), Some(asked[0].id.as_str()));

    set(&pid, json!({"model": "sonnet", "effort": "medium"})).await;
    change(&id, |t| {
        t.title = Set("Ship it today".to_string());
        t.updated_at = Set(kb_base::time::now_iso());
    })
    .await;
    round::check_now(&pid, BY).await.expect("after a change");
    let asked = runs(&pid).await;
    assert_eq!(asked.len(), 2);
    assert_eq!((asked[1].model.as_deref(), asked[1].effort.as_deref()), (Some("sonnet"), Some("medium")));
}

/// The AI part keeps its order and groups on the rows, and adds what it found about a ticket it was told about.
#[tokio::test]
async fn the_ai_orders_and_groups_what_the_rules_found() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    set(&pid, json!({"ai": true})).await;
    urgent_ticket(&pid, "First").await;
    urgent_ticket(&pid, "Second").await;
    round::check_now(&pid, BY).await.expect("a round to get the ids");
    let session = database::session();
    let before = health::panel(&session, &pid).await.expect("panel");
    let ids: Vec<String> =
        before["needs_action"].as_array().expect("list").iter().map(|i| i["id"].as_str().expect("id").into()).collect();
    drop(session);
    // a new finding makes the next round ask again
    urgent_ticket(&pid, "Third").await;
    answer(json!({"order": [ids[1], ids[0]], "groups": [[ids[0], ids[1]]], "insights": [], "summary": "Two wait."}));
    round::check_now(&pid, BY).await.expect("the round");
    let after = health::panel(&database::session(), &pid).await.expect("panel");
    let rows = after["needs_action"].as_array().expect("list");
    assert_eq!(rows.len(), 3);
    assert_eq!([rows[0]["id"].as_str(), rows[1]["id"].as_str()], [Some(ids[1].as_str()), Some(ids[0].as_str())]);
    assert_eq!(rows[0]["data"]["group"], rows[1]["data"]["group"]);
    assert!(rows[0]["data"]["group"].is_number(), "{}", rows[0]);
    assert!(rows[2]["data"].get("group").is_none());
}

/// The edge "the AI part fails or answers no JSON": the findings stay, the error says why, the next round asks again.
#[tokio::test]
async fn a_failed_ai_part_keeps_what_was_counted() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    set(&pid, json!({"ai": true})).await;
    urgent_ticket(&pid, "Ship it").await;
    answer(json!({"order": "none"}));
    round::check_now(&pid, BY).await.expect("the round ends");
    let full = rounds(&pid, "full").await;
    assert_eq!(full[0].error.as_deref(), Some("The AI's answer could not be read."));
    let panel = health::panel(&database::session(), &pid).await.expect("panel");
    assert_eq!(kinds(&panel, "needs_action"), ["unassigned"]);
    assert_eq!(panel["digest"]["by_ai"], false);

    two_sentences();
    round::check_now(&pid, BY).await.expect("try again");
    let full = rounds(&pid, "full").await;
    assert_eq!((full[1].ai.as_str(), full[1].error.as_deref()), ("used", None));
}

/// AI help turned on after a round without it: what came since that round is new to the AI, also with no finding.
#[tokio::test]
async fn the_first_round_with_ai_reads_what_changed_since_the_round_without_it() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    let start = at(monday(5), 8, 0);
    set_clock(start);
    round::check_now(&pid, BY).await.expect("without AI");
    set_clock(start + Duration::hours(1));
    common::ticket(&pid, "Just written", "backlog").await;
    set(&pid, json!({"ai": true})).await;
    two_sentences();
    set_clock(start + Duration::hours(2));
    round::check_now(&pid, BY).await.expect("with AI");
    let full = rounds(&pid, "full").await;
    assert_eq!([full[0].ai.as_str(), full[1].ai.as_str()], ["off", "used"]);
}

/// The team of `member_id` works on the account, which is signed out.
async fn sign_out(account_id: &str, member_id: &str) {
    let session = database::session();
    let account = ai_account::Entity::find_by_id(account_id).one(&session).await.expect("read").expect("account");
    let mut account = account.into_active_model();
    account.status = Set("signed_out".to_string());
    account.update(&session).await.expect("signed out");
    let team = ai_team::Entity::find_by_id(member_id).one(&session).await;
    let mut team = team.expect("read").expect("the team").into_active_model();
    team.account_id = Set(Some(account_id.to_string()));
    team.update(&session).await.expect("the team's account");
    session.commit().await.expect("commit");
}

/// Step 5: nobody to ask, and the limits of A8.
#[tokio::test]
async fn nobody_to_ask_and_a_reached_limit_leave_the_ai_out() {
    let _guard = init().await;
    let (nobody, team) = common::board().await;
    set(&nobody, json!({"ai": true})).await;
    urgent_ticket(&nobody, "Ship it").await;
    let account = common::account("round-signed-out").await;
    sign_out(&account.id, team["id"].as_str().expect("the team's member id")).await;
    round::check_now(&nobody, BY).await.expect("a signed-out account");
    assert_eq!(rounds(&nobody, "full").await[0].ai, "not_ready");
    let panel = health::panel(&database::session(), &nobody).await.expect("panel");
    let why = "The Claude account of the team is signed out.";
    assert_eq!(panel["not_ready"], json!({"why": why, "account": true}));
    // the chat says why it cannot be asked (issue #541)
    assert_eq!(facts::blocked(&nobody).await.expect("blocked"), Some(json!({"why": "no_account"})));
    assert!(panel.get("uses_plan").is_none(), "{panel:?}");
    // signed in again: a press now asks, so the panel says before it that the plan is used
    sign_in(&account.id).await;
    let panel = health::panel(&database::session(), &nobody).await.expect("panel");
    assert!(panel.get("not_ready").is_none(), "{panel:?}");
    assert!(uses_plan(&nobody).await);

    let (pid, _team) = common::board().await;
    set(&pid, json!({"ai": true})).await;
    urgent_ticket(&pid, "Ship it").await;
    assert!(uses_plan(&pid).await, "AI help is on and somebody can be asked");
    let key = kb_ai::quota::key_for(None, None);
    let until = (Utc::now() + Duration::days(400)).to_rfc3339();
    kb_ai::quota::hold_until(&key, &until, None).await.expect("a limit");
    round::check_now(&pid, BY).await.expect("held back");
    assert_eq!(rounds(&pid, "full").await[0].ai, "limit");
    assert!(runs(&pid).await.is_empty());
    assert!(!uses_plan(&pid).await, "held back by the limit");
    assert_eq!(facts::blocked(&pid).await.expect("blocked"), Some(json!({"why": "limit", "until": until})));
    let session = database::session();
    let held = kb_db::entities::ai_account_state::Entity::find_by_id(key).one(&session).await;
    let mut held = held.expect("read").expect("the state").into_active_model();
    held.held_until = Set(None);
    held.update(&session).await.expect("free again");
    session.commit().await.expect("commit");
    assert!(uses_plan(&pid).await);
    assert_eq!(facts::blocked(&pid).await.expect("blocked"), None);
    set_paused(&pid, true).await;
    assert!(!uses_plan(&pid).await, "paused");
    let panel = health::panel(&database::session(), &pid).await.expect("panel");
    assert_eq!(panel.get("paused"), Some(&json!(true)));
    set_paused(&pid, false).await;
    let panel = health::panel(&database::session(), &pid).await.expect("panel");
    assert!(panel.get("paused").is_none(), "{panel:?}");
    set(&pid, json!({"ai": false})).await;
    assert!(!uses_plan(&pid).await, "AI help is off");
}

/// Whether the panel says that a round of this project uses the person's plan.
async fn uses_plan(project_id: &str) -> bool {
    let panel = health::panel(&database::session(), project_id).await.expect("panel");
    panel.get("uses_plan") == Some(&json!(true))
}

async fn set_paused(project_id: &str, paused: bool) {
    let session = database::session();
    let row = ai_project_settings::Entity::find_by_id(project_id).one(&session).await.expect("settings").expect("row");
    let mut row = kb_db::edit(row);
    row.paused_all = Set(paused);
    row.update(&session).await.expect("pause");
    session.commit().await.expect("commit");
}

async fn sign_in(account_id: &str) {
    let session = database::session();
    let account = ai_account::Entity::find_by_id(account_id).one(&session).await.expect("read").expect("account");
    let mut account = account.into_active_model();
    account.status = Set("signed_in".to_string());
    account.update(&session).await.expect("signed in");
    session.commit().await.expect("commit");
}

/// A finding only the AI made stays dismissed, however often a later answer leaves it out and names it again.
#[tokio::test]
async fn a_dismissed_finding_of_the_ai_stays_dismissed() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    set(&pid, json!({"ai": true})).await;
    let ticket = urgent_ticket(&pid, "Ship it").await;
    let added = json!({"kind": "stuck", "ticket_id": ticket, "title": "Waits for the owner", "detail": "No word."});
    answer(json!({"order": [], "insights": [added], "summary": "One."}));
    round::check_now(&pid, BY).await.expect("the AI adds one");
    let session = database::session();
    let panel = health::panel(&session, &pid).await.expect("panel");
    let mine = panel["needs_action"].as_array().expect("list").iter().find(|i| i["kind"] == "stuck").expect("added");
    health::set_state(&session, mine["id"].as_str().expect("id"), "dismiss", 24).await.expect("dismiss");
    session.commit().await.expect("commit");

    // something new each time, so the AI is asked: once without the finding, once with it
    urgent_ticket(&pid, "Another").await;
    two_sentences();
    round::check_now(&pid, BY).await.expect("a silent answer");
    urgent_ticket(&pid, "A third").await;
    answer(json!({"order": [], "insights": [added], "summary": "One."}));
    round::check_now(&pid, BY).await.expect("named again");
    assert_eq!(runs(&pid).await.len(), 3);
    let panel = health::panel(&database::session(), &pid).await.expect("panel");
    assert!(!kinds(&panel, "needs_action").contains(&"stuck".to_string()), "{panel:?}");
    assert_eq!(kinds(&panel, "dismissed"), ["stuck"]);
}

/// Steps 3 and 6: a dismissed finding stays dismissed until it is 10 worse; Board AI's own words end nothing.
#[tokio::test]
async fn dismissed_stays_and_board_ai_is_no_activity() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    let start = at(monday(6), 12, 0);
    set_clock(start);
    let id = common::ticket(&pid, "Stands still", "in-progress").await.id;
    set_clock(start + Duration::days(4) + Duration::hours(1));
    round::check_now(&pid, BY).await.expect("the round");
    let session = database::session();
    let panel = health::panel(&session, &pid).await.expect("panel");
    assert_eq!(kinds(&panel, "needs_action"), ["stuck"]);
    assert_eq!(panel["needs_action"][0]["score"], 55.0);
    let insight = panel["needs_action"][0]["id"].as_str().expect("id").to_string();
    health::set_state(&session, &insight, "dismiss", 24).await.expect("dismiss");
    session.commit().await.expect("commit");

    set_clock(start + Duration::days(5) + Duration::hours(1));
    round::check_now(&pid, BY).await.expect("a day later");
    let panel = health::panel(&database::session(), &pid).await.expect("panel");
    assert_eq!(kinds(&panel, "dismissed"), ["stuck"]);
    assert!(kinds(&panel, "needs_action").is_empty());

    set_clock(start + Duration::days(6) + Duration::hours(1));
    round::check_now(&pid, BY).await.expect("10 worse");
    let panel = health::panel(&database::session(), &pid).await.expect("panel");
    assert_eq!(kinds(&panel, "needs_action"), ["stuck"]);

    let comment = |author: &str| {
        let now = kb_base::time::now_iso();
        json!([{"id": "c1", "text": "Looking.", "author": author, "at": now}]).to_string()
    };
    let by_board = comment("Board AI");
    change(&id, |t| {
        t.comments = Set(by_board);
        t.updated_at = Set(kb_base::time::now_iso());
    })
    .await;
    round::check_now(&pid, BY).await.expect("after Board AI's comment");
    let panel = health::panel(&database::session(), &pid).await.expect("panel");
    assert_eq!(kinds(&panel, "needs_action"), ["stuck"], "Board AI's own comment is no activity");

    let by_person = comment("An Nguyen");
    change(&id, |t| {
        t.comments = Set(by_person);
        t.updated_at = Set(kb_base::time::now_iso());
    })
    .await;
    round::check_now(&pid, BY).await.expect("after a person's comment");
    let panel = health::panel(&database::session(), &pid).await.expect("panel");
    assert!(kinds(&panel, "needs_action").is_empty(), "{panel:?}");
}

/// Step 1: two projects keep their own settings, and a bad value names its field.
#[tokio::test]
async fn each_project_keeps_its_own_settings() {
    let _guard = init().await;
    let (one, _team) = common::board().await;
    let (two, _team) = common::board().await;
    set(&one, json!({"every_minutes": 15, "stuck_days": 7})).await;
    let session = database::session();
    let one = round::config::load(&session, &one).await.expect("settings");
    let two = round::config::load(&session, &two).await.expect("settings");
    assert_eq!((one.every_minutes, one.stuck_days), (15, 7));
    assert_eq!((two.every_minutes, two.stuck_days), (60, 3));
    assert!(!two.ai, "AI is off until someone turns it on");

    for (field, value) in [("every_minutes", json!(14)), ("every_minutes", json!(241)), ("time", json!("8h"))] {
        let given = json!({field: value});
        let refused = round::config::check(given.as_object().expect("object")).expect_err("refused");
        assert!(format!("{refused:?}").contains(&format!("health.{field}")), "{refused:?}");
    }
}

/// Steps 3, 7 and 8: looks older than 30 days go, an interrupted round is closed, and the panel says what comes next.
#[tokio::test]
async fn old_looks_go_open_rounds_close_and_the_next_times_are_told() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    let friday = monday(7) + Duration::days(4);
    set_clock(at(friday - Duration::days(40), 7, 0));
    round::tick().await.expect("an old look");
    set_clock(at(friday, 9, 0));
    round::tick().await.expect("a look today");
    let looks = rounds(&pid, "look").await;
    assert_eq!(looks.len(), 1, "{looks:?}");

    let session = database::session();
    let (look, full) = round::next_times(&session, &pid).await.expect("times");
    assert!(look.as_str().is_some_and(|t| t.starts_with(&format!("{friday}T10:00"))), "{look}");
    let monday = friday + Duration::days(3);
    assert_eq!(full, format!("{monday}T08:00:00+00:00"));

    let long_ago = (kb_base::time::now() - Duration::minutes(5)).to_rfc3339();
    for (name, beat) in [("dead", long_ago), ("live", kb_base::time::now_iso())] {
        let mut open = looks[0].clone().into_active_model().reset_all();
        open.id = Set(format!("full-{name}-{pid}"));
        open.kind = Set("full".to_string());
        open.ended_at = Set(None);
        open.beat_at = Set(Some(beat));
        open.insert(&session).await.expect("an open round");
    }
    session.commit().await.expect("commit");
    // another server starts: the round somebody still makes stays open
    round::recover().await.expect("recover");
    let full = rounds(&pid, "full").await;
    let find = |name: &str| full.iter().find(|r| r.id == format!("full-{name}-{pid}")).expect("the round");
    assert!(find("live").ended_at.is_none(), "{full:?}");
    assert!(find("dead").ended_at.is_some());
    assert_eq!(find("dead").error.as_deref(), Some("The board closed while it was checking."));
}

/// A round somebody makes, here or elsewhere, holds the clock's back; a dead one does not, and is closed.
#[tokio::test]
async fn the_clock_waits_for_a_round_that_goes_on() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    let monday = monday(8);
    set_clock(at(monday, 7, 59));
    set(&pid, json!({"every_minutes": 0})).await;
    round::check_now(&pid, BY).await.expect("a person's round");
    let session = database::session();
    let mut open = rounds(&pid, "full").await[0].clone().into_active_model();
    open.ended_at = Set(None);
    open.beat_at = Set(Some(at(monday, 8, 0).to_rfc3339()));
    open.update(&session).await.expect("still going");
    session.commit().await.expect("commit");

    set_clock(at(monday, 8, 0));
    round::tick().await.expect("the loop");
    assert_eq!(rounds(&pid, "full").await.len(), 1);

    set_clock(at(monday, 8, 5));
    round::tick().await.expect("the loop");
    let full = rounds(&pid, "full").await;
    assert_eq!(full.len(), 2, "{full:?}");
    assert!(full.iter().all(|r| r.ended_at.is_some()), "{full:?}");
}

/// A round that takes long says it is alive, so nobody takes it for dead.
#[tokio::test]
async fn a_long_round_says_it_is_alive() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    set(&pid, json!({"ai": true})).await;
    urgent_ticket(&pid, "Ship it").await;
    let slow = json!({"order": [], "insights": [], "summary": "Slow."}).to_string();
    common::fake(&[("FAKE_CLAUDE_ASSISTANT_JSON", &slow), ("FAKE_CLAUDE_ASSISTANT_WAIT", "13")]);
    let project = pid.clone();
    let made = tokio::spawn(async move { round::check_now(&project, BY).await });
    tokio::time::sleep(std::time::Duration::from_secs(12)).await;
    let open = rounds(&pid, "full").await;
    assert!(open[0].ended_at.is_none(), "{open:?}");
    assert!(open[0].beat_at.as_ref().is_some_and(|beat| *beat > open[0].started_at), "{open:?}");
    made.await.expect("the task").expect("the round");
}

/// A clock that jumps while a round goes on, as after a sleeping laptop, does not make the round look dead.
#[tokio::test]
async fn a_clock_jump_does_not_end_the_round_that_goes_on() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    let start = at(monday(2), 6, 0);
    set_clock(start);
    set(&pid, json!({"ai": true})).await;
    urgent_ticket(&pid, "Ship it").await;
    let slow = json!({"order": [], "insights": [], "summary": "Slow."}).to_string();
    common::fake(&[("FAKE_CLAUDE_ASSISTANT_JSON", &slow), ("FAKE_CLAUDE_ASSISTANT_WAIT", "4")]);
    let project = pid.clone();
    let first = tokio::spawn(async move { round::check_now(&project, BY).await });
    tokio::time::sleep(std::time::Duration::from_secs(2)).await;
    set_clock(start + Duration::minutes(10));
    // what every turn of the clock does first
    round::recover().await.expect("the dead rounds are closed");
    round::check_now(&pid, BY).await.expect("the second press joins");
    first.await.expect("the task").expect("the round");

    let made = rounds(&pid, "full").await;
    assert_eq!(made.len(), 1, "{made:?}");
    assert_eq!((made[0].error.as_deref(), made[0].ai.as_str()), (None, "used"), "{made:?}");
    assert_eq!(runs(&pid).await.len(), 1);
}

/// The same when another server makes the round: it is given one more beat before it is taken for dead.
#[tokio::test]
async fn a_clock_jump_starts_no_round_beside_the_one_of_another_server() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    set_clock(at(monday(2), 6, 0));
    round::check_now(&pid, BY).await.expect("a round to copy");
    let session = database::session();
    let mut open = rounds(&pid, "full").await[0].clone().into_active_model().reset_all();
    let id = format!("full-elsewhere-{pid}");
    open.id = Set(id.clone());
    open.ended_at = Set(None);
    open.beat_at = Set(Some(kb_base::time::now_iso()));
    open.insert(&session).await.expect("another server's round");
    session.commit().await.expect("commit");
    set_clock(at(monday(2), 6, 10));

    let theirs = id.clone();
    let other = tokio::spawn(async move {
        for ended in [false, true] {
            tokio::time::sleep(std::time::Duration::from_secs(if ended { 12 } else { 3 })).await;
            let session = database::session();
            let row = board_round::Entity::find_by_id(&theirs).one(&session).await.expect("read").expect("theirs");
            let mut row = row.into_active_model();
            row.beat_at = Set(Some(kb_base::time::now_iso()));
            if ended {
                row.ended_at = Set(Some(kb_base::time::now_iso()));
            }
            row.update(&session).await.expect("their beat");
            session.commit().await.expect("commit");
        }
    });
    round::tick().await.expect("the loop");
    let open = rounds(&pid, "full").await;
    assert!(open.iter().find(|r| r.id == id).is_some_and(|r| r.error.is_none()), "{open:?}");
    round::check_now(&pid, BY).await.expect("the press joins");
    other.await.expect("the other server");
    let full = rounds(&pid, "full").await;
    assert_eq!(full.len(), 2, "{full:?}");
}

/// A finding the AI has not read goes before the ones it outscores, and the panel says how many it leaves out.
#[tokio::test]
async fn a_new_urgent_finding_is_not_sorted_behind_the_ai_order() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    set(&pid, json!({"ai": true, "max_insights": 2})).await;
    urgent_ticket(&pid, "First").await;
    urgent_ticket(&pid, "Second").await;
    round::check_now(&pid, BY).await.expect("a round to get the ids");
    let panel = health::panel(&database::session(), &pid).await.expect("panel");
    assert!(panel.get("found_total").is_none());
    let ids: Vec<String> =
        panel["needs_action"].as_array().expect("list").iter().map(|i| i["id"].as_str().expect("id").into()).collect();
    let third = urgent_ticket(&pid, "Third").await;
    answer(json!({"order": [ids[1], ids[0]], "insights": [], "summary": "Two wait."}));
    round::check_now(&pid, BY).await.expect("the AI orders two");

    let yesterday = (Utc::now() - Duration::days(1)).date_naive().to_string();
    change(&third, |t| t.due_date = Set(Some(yesterday))).await;
    set(&pid, json!({"ai": false})).await;
    round::check_now(&pid, BY).await.expect("a round without AI");
    for ai in [false, true] {
        set(&pid, json!({"ai": ai})).await;
        let panel = health::panel(&database::session(), &pid).await.expect("panel");
        assert_eq!(kinds(&panel, "needs_action")[0], "at_risk", "ai {ai}: {panel:?}");
        assert_eq!(panel["found_total"], 4, "ai {ai}");
    }
}

/// Dismissed or snoozed, then the reason went away: what comes later is a new finding, and nothing wakes for a
/// reason that is over.
#[tokio::test]
async fn a_finding_that_went_and_came_again_is_new() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    let gone_for_good = urgent_ticket(&pid, "Asked again").await;
    let slept = urgent_ticket(&pid, "Slept past it").await;
    let check = || async {
        round::check_now(&pid, BY).await.expect("the round");
        health::panel(&database::session(), &pid).await.expect("panel")
    };
    let panel = check().await;
    for item in panel["needs_action"].as_array().expect("list") {
        let session = database::session();
        let action = if item["ticket_id"] == gone_for_good.as_str() { "dismiss" } else { "snooze" };
        health::set_state(&session, item["id"].as_str().expect("id"), action, 2).await.expect(action);
        session.commit().await.expect("commit");
    }
    let panel = check().await;
    assert_eq!((kinds(&panel, "dismissed").len(), kinds(&panel, "snoozed").len()), (1, 1), "still the case: {panel:?}");

    for id in [&gone_for_good, &slept] {
        change(id, |t| t.priority = Set("low".to_string())).await;
    }
    let panel = check().await;
    assert!(kinds(&panel, "needs_action").is_empty(), "{panel:?}");
    change(&gone_for_good, |t| t.priority = Set("critical".to_string())).await;
    set_clock(Utc::now() + Duration::hours(3));
    let panel = check().await;
    assert_eq!(kinds(&panel, "needs_action"), ["unassigned"], "{panel:?}");
    assert_eq!(panel["needs_action"][0]["ticket_id"], gone_for_good.as_str());
    assert!(kinds(&panel, "snoozed").is_empty() && kinds(&panel, "dismissed").is_empty(), "{panel:?}");
}

/// A round found dead and closed while a press waits for its last beat is not joined: the press makes one.
#[tokio::test]
async fn a_press_makes_a_round_when_the_one_it_waited_for_was_interrupted() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    set_clock(at(monday(2), 6, 0));
    round::check_now(&pid, BY).await.expect("a round to copy");
    let session = database::session();
    let mut open = rounds(&pid, "full").await[0].clone().into_active_model().reset_all();
    open.id = Set(format!("full-gone-{pid}"));
    open.ended_at = Set(None);
    open.beat_at = Set(Some((kb_base::time::now() - Duration::minutes(5)).to_rfc3339()));
    open.insert(&session).await.expect("a round whose server is gone");
    session.commit().await.expect("commit");
    let project = pid.clone();
    let press = tokio::spawn(async move { round::check_now(&project, BY).await });
    tokio::time::sleep(std::time::Duration::from_secs(2)).await;
    // another board starts meanwhile and closes it
    round::recover().await.expect("recover");
    press.await.expect("the task").expect("the press");
    let made = rounds(&pid, "full").await;
    assert_eq!(made.len(), 3, "{made:?}");
}

/// gh-536: a setting saved while the round notes its first look (`since`) is not overwritten by it.
#[tokio::test]
async fn the_first_note_of_since_keeps_what_was_saved_meanwhile() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    kb_ai::store::get_settings(&database::session(), &pid).await.expect("the row");

    // another writer has the row: what reads it now gets it as it was, and cannot write before this one commits
    let other = database::session();
    let row = other.read_for_edit::<ai_project_settings::Entity, _>(pid.clone()).await.expect("read").expect("row");
    let first_look = {
        let pid = pid.clone();
        tokio::spawn(async move { round::config::stored(&database::session(), &pid).await })
    };
    tokio::time::sleep(std::time::Duration::from_millis(500)).await;
    assert!(!first_look.is_finished(), "the first look waits for the other writer");
    let mut row = row.into_active_model();
    row.ops = Set(json!({"worktrees": {"on": true}}).to_string());
    row.update(&other).await.expect("update");
    other.commit().await.expect("commit");

    let told = first_look.await.expect("join").expect("settings");
    let row =
        ai_project_settings::Entity::find_by_id(&pid).one(&database::session()).await.expect("read").expect("row");
    let ops: Value = serde_json::from_str(&row.ops).expect("ops");
    assert_eq!(ops["worktrees"], json!({"on": true}), "{ops}");
    assert_eq!(ops["board_ai"], json!({"since": told["since"]}), "the first note writes nothing else");
}

/// gh-536: taking a kind back to "Asks me" does not replace a choice a person saves at the same moment.
#[tokio::test]
async fn a_choice_saved_meanwhile_is_not_taken_back() {
    let _guard = init().await;
    let (pid, _team) = common::board().await;
    set(&pid, json!({"may": {"tag": "does"}})).await;

    let other = database::session();
    let row = other.read_for_edit::<ai_project_settings::Entity, _>(pid.clone()).await.expect("read").expect("row");
    let taking = {
        let pid = pid.clone();
        tokio::spawn(async move { round::config::learned(&database::session(), &pid, Kind::Tag).await })
    };
    tokio::time::sleep(std::time::Duration::from_millis(500)).await;
    assert!(!taking.is_finished(), "it waits for the other writer");
    let mut ops: Value = serde_json::from_str(&row.ops).expect("ops");
    ops["board_ai"]["may"]["tag"] = json!("leaves");
    let mut row = row.into_active_model();
    row.ops = Set(ops.to_string());
    row.update(&other).await.expect("update");
    other.commit().await.expect("commit");

    assert!(!taking.await.expect("join").expect("settings"), "nothing was taken back");
    let cfg = round::config::stored(&database::session(), &pid).await.expect("settings");
    assert_eq!(cfg["may"]["tag"], "leaves");
    assert_eq!(cfg["learned"], Value::Null);
}
