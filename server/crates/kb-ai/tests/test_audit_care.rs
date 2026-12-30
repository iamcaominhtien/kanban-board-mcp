//! The log that looks after itself (issue #539): one chain with two writing processes, the check that names the first
//! wrong place, and the nightly emptying that keeps the chain whole.

mod common;

use std::process::{Command, Stdio};

use chrono::{Duration, Utc};
use kb_ai::audit::{self, Entry};
use kb_ai::audit_care::{self, Choice, Fault, From, Job};
use kb_db::entities::{ai_audit, ai_audit_state, ai_project_settings};
use kb_db::sea_orm::{ColumnTrait, ConnectionTrait, EntityTrait, QueryFilter, QueryOrder};
use kb_db::{database, targets};
use serde_json::{Map, Value, json};

/// Set in the child processes of the two-writer test: the project they write into.
const WRITER: &str = "KB_TEST_AUDIT_WRITER";
const EACH: usize = 1000;
const PREPARE: &str = "prepare";
const VERIFY: &str = "verify";
/// The project of the entries on a server database; the log asks for none to exist.
const SERVER_PROJECT: &str = "p_audit_chain";

async fn fresh() -> String {
    common::clear::<ai_audit::Entity>().await;
    common::clear::<ai_audit_state::Entity>().await;
    common::clear::<ai_project_settings::Entity>().await;
    common::project().await.0
}

fn detail(text: &str) -> Map<String, Value> {
    Map::from_iter([("reason".to_string(), json!(text))])
}

async fn write(project: &str, action: &str, result: &str) -> ai_audit::Model {
    let entry = Entry { detail: detail("because"), ..Entry::default() };
    audit::record(project, action, result, entry).await.expect("record")
}

async fn all() -> Vec<ai_audit::Model> {
    let session = database::session();
    ai_audit::Entity::find().order_by_asc(ai_audit::Column::Seq).all(&session).await.expect("entries")
}

async fn sql(statement: &str) {
    let session = database::session();
    session.execute_unprepared(statement).await.expect(statement);
    session.commit().await.expect("commit");
}

async fn check() -> Option<(i32, Fault)> {
    let session = database::session();
    let verdict = audit_care::verify(&session, From::Baseline).await.expect("check");
    verdict.broken.map(|b| (b.seq, b.fault))
}

async fn four_entries() -> String {
    let project = fresh().await;
    for _ in 0..4 {
        write(&project, "team_paused", "info").await;
    }
    assert_eq!(check().await, None);
    project
}

#[tokio::test]
async fn the_check_names_the_first_wrong_place() {
    let _lock = common::init().await;

    four_entries().await;
    sql("UPDATE ai_audit SET detail = '{}' WHERE seq = 2").await;
    assert_eq!(check().await, Some((2, Fault::Changed)), "the text");
    four_entries().await;
    sql("UPDATE ai_audit SET result = 'allowed' WHERE seq = 3").await;
    assert_eq!(check().await, Some((3, Fault::Changed)), "a field of the chain");

    four_entries().await;
    sql("DELETE FROM ai_audit WHERE seq = 2").await;
    assert_eq!(check().await, Some((2, Fault::Missing)));

    four_entries().await;
    sql("UPDATE ai_audit SET seq = 90 WHERE seq = 2").await;
    sql("UPDATE ai_audit SET seq = 2 WHERE seq = 3").await;
    sql("UPDATE ai_audit SET seq = 3 WHERE seq = 90").await;
    assert_eq!(check().await, Some((2, Fault::Swapped)));

    four_entries().await;
    sql("DELETE FROM ai_audit WHERE seq = 4").await;
    assert_eq!(check().await, Some((4, Fault::End)));
}

#[tokio::test]
async fn a_deleted_last_entry_stays_a_gap_when_more_is_written() {
    let _lock = common::init().await;
    let project = four_entries().await;
    sql("DELETE FROM ai_audit WHERE seq = 4").await;
    assert_eq!(write(&project, "team_resumed", "info").await.seq, 5, "the number is not used again");
    assert_eq!(check().await, Some((4, Fault::Missing)));
}

#[tokio::test]
async fn the_daily_check_goes_on_from_the_last_good_entry() {
    let _lock = common::init().await;
    let project = four_entries().await;
    assert!(audit_care::begin_check().await.expect("begin"));
    assert!(!audit_care::begin_check().await.expect("begin"), "a check that runs is joined");
    assert_eq!(audit_care::finish_check(From::Baseline).await.expect("check").to_tell, None);
    let session = database::session();
    let state = audit_care::state(&session).await.expect("state");
    assert_eq!((state.state.as_str(), state.good_seq, state.checked_entries), ("ok", 4, Some(4)));

    write(&project, "team_resumed", "info").await;
    // an old entry changed by hand is for "Check the log now": the daily check starts after it
    sql("UPDATE ai_audit SET result = 'allowed' WHERE seq = 2").await;
    let verdict = audit_care::verify(&database::session(), From::LastGood).await.expect("daily");
    assert_eq!(verdict.broken, None);
    assert_eq!(check().await, Some((2, Fault::Changed)));

    sql("UPDATE ai_audit SET result = 'allowed' WHERE seq = 5").await;
    assert!(audit_care::begin_check().await.expect("begin"));
    let told = audit_care::finish_check(From::LastGood).await.expect("check").to_tell.expect("told");
    assert_eq!((told.seq, told.fault), (5, Fault::Changed));
    audit_care::mark_told(&told).await.expect("told");
    assert!(audit_care::begin_check().await.expect("begin"));
    let again = audit_care::finish_check(From::LastGood).await.expect("check").to_tell;
    assert_eq!(again, None, "one notification for each wrong entry");
    assert_eq!(audit_care::state(&database::session()).await.expect("state").state, "broken");
}

#[tokio::test]
async fn the_daily_check_steps_over_a_deleted_project_that_holds_its_last_good_entry() {
    let _lock = common::init().await;
    let project = fresh().await;
    let other = common::project().await.0;
    for id in [&project, &other, &other] {
        write(id, "team_paused", "info").await;
    }
    assert!(audit_care::begin_check().await.expect("begin"));
    audit_care::finish_check(From::Baseline).await.expect("check");
    sql("UPDATE ai_audit_state SET good_seq = 2, good_hash = (SELECT hash FROM ai_audit WHERE seq = 2)").await;
    write(&other, "team_resumed", "info").await;
    write(&project, "team_resumed", "info").await;
    let session = database::session();
    assert!(kb_board::projects::delete_project(&session, &other).await.expect("delete"));
    let verdict = audit_care::verify(&database::session(), From::LastGood).await.expect("daily");
    assert_eq!(verdict.broken, None, "the last good entry went with its project, in the middle of a run");
    assert_eq!(check().await, None);
}

#[tokio::test]
async fn an_entry_changed_and_hashed_again_is_named_and_not_the_one_after_it() {
    let _lock = common::init().await;
    four_entries().await;
    let mut second = all().await.remove(1);
    second.result = "allowed".to_string();
    let hash = audit::digest(&second.prev_hash, &second);
    sql(&format!("UPDATE ai_audit SET result = 'allowed', hash = '{hash}' WHERE seq = 2")).await;
    assert_eq!(check().await, Some((2, Fault::Changed)));
    four_entries().await;
    sql("UPDATE ai_audit SET seq = 90 WHERE seq = 2").await;
    sql("UPDATE ai_audit SET seq = 2 WHERE seq = 4").await;
    sql("UPDATE ai_audit SET seq = 4 WHERE seq = 90").await;
    assert_eq!(check().await, Some((2, Fault::Changed)), "two that are not neighbours are not called neighbours");
}

/// One whole check, as the board runs it: who it tells.
async fn run_check(from: From) -> Option<(i32, Fault)> {
    assert!(audit_care::begin_check().await.expect("begin"));
    let to_tell = audit_care::finish_check(from).await.expect("check").to_tell;
    if let Some(broken) = &to_tell {
        audit_care::mark_told(broken).await.expect("told");
    }
    to_tell.map(|b| (b.seq, b.fault))
}

#[tokio::test]
async fn a_fault_is_told_once_and_again_when_it_comes_back() {
    let _lock = common::init().await;
    four_entries().await;
    sql("UPDATE ai_audit SET result = 'allowed' WHERE seq = 2").await;
    assert!(audit_care::begin_check().await.expect("begin"));
    assert!(audit_care::finish_check(From::Baseline).await.expect("check").to_tell.is_some());
    assert_eq!(run_check(From::Baseline).await, Some((2, Fault::Changed)), "nobody was reached: it is told again");
    assert_eq!(run_check(From::Baseline).await, None);
    sql("UPDATE ai_audit SET result = 'info' WHERE seq = 2").await;
    assert_eq!(run_check(From::Baseline).await, None);
    sql("UPDATE ai_audit SET result = 'allowed' WHERE seq = 2").await;
    assert_eq!(run_check(From::Baseline).await, Some((2, Fault::Changed)), "changed again after it was put back");

    let project = four_entries().await;
    sql("DELETE FROM ai_audit WHERE seq = 4").await;
    assert_eq!(run_check(From::Baseline).await, Some((4, Fault::End)));
    write(&project, "team_resumed", "info").await;
    assert_eq!(run_check(From::Baseline).await, None, "the lost end is the same place as the gap it leaves");
}

#[tokio::test]
async fn a_check_that_cannot_finish_keeps_what_the_one_before_found() {
    let _lock = common::init().await;
    four_entries().await;
    sql("UPDATE ai_audit SET result = 'allowed' WHERE seq = 2").await;
    run_check(From::Baseline).await;
    let before = audit_care::state(&database::session()).await.expect("state");
    sql("ALTER TABLE ai_audit RENAME TO ai_audit_away").await;
    assert!(audit_care::begin_check().await.expect("begin"));
    let failed = audit_care::finish_check(From::Baseline).await;
    sql("ALTER TABLE ai_audit_away RENAME TO ai_audit").await;
    assert!(failed.is_err());
    let after = audit_care::state(&database::session()).await.expect("state");
    assert_eq!(
        (after.state.as_str(), &after.checked_at, &after.broken),
        ("broken", &before.checked_at, &before.broken)
    );
    assert!(after.failed_at.is_some() && after.running_at.is_none(), "{after:?}");
    run_check(From::Baseline).await;
    assert_eq!(audit_care::state(&database::session()).await.expect("state").failed_at, None);
}

#[tokio::test]
async fn the_job_does_not_empty_a_text_that_was_changed_by_hand() {
    let _lock = common::init().await;
    let project = fresh().await;
    write(&project, "run_finished", "info").await;
    write(&project, "run_finished", "info").await;
    confirm(&project, 30).await;
    sql("UPDATE ai_audit SET detail = '{\"reason\": \"another\"}' WHERE seq = 2").await;
    assert_eq!(audit_care::empty_old_at(Utc::now() + Duration::days(31)).await.expect("empty"), 1);
    assert_eq!(emptied().await, [1]);
    assert_eq!(check().await, Some((2, Fault::Changed)), "the alarm stays until a person looks");
}

#[tokio::test]
async fn a_day_taken_by_a_clock_far_ahead_does_not_stop_the_jobs() {
    let _lock = common::init().await;
    fresh().await;
    audit_care::claim(Job::Check).await.expect("first look");
    sql("UPDATE ai_audit_state SET check_day = '2999-01-01'").await;
    assert!(audit_care::claim(Job::Check).await.expect("claim"));
}

#[tokio::test]
async fn a_log_that_refuses_an_entry_does_not_hold_the_action_up() {
    let _lock = common::init().await;
    let project = fresh().await;
    sql("CREATE TRIGGER log_down BEFORE INSERT ON ai_audit BEGIN SELECT RAISE(ABORT, 'the log is down'); END").await;
    let started = std::time::Instant::now();
    let lost = audit::record(&project, "team_paused", "info", Entry::default()).await;
    let took = started.elapsed();
    sql("DROP TRIGGER log_down").await;
    assert_eq!(lost, None);
    assert!(took < std::time::Duration::from_millis(500), "{took:?}: only a number taken or a busy database waits");
}

/// An entry as an older version of the app writes it: no `content_hash`, the hash over the content itself.
async fn write_old_form(project: &str) {
    let last = all().await.pop().expect("an entry to follow");
    let mut entry = last.clone();
    entry.id = kb_base::time::prefixed_id("aud_", 10);
    entry.seq = last.seq + 1;
    entry.project_id = project.to_string();
    entry.prev_hash = last.hash;
    entry.content_hash = None;
    entry.hash = audit::digest(&entry.prev_hash, &entry);
    let session = database::session();
    let row = ai_audit::ActiveModel::from(entry);
    ai_audit::Entity::insert(kb_db::sea_orm::ActiveModelTrait::reset_all(row)).exec(&session).await.expect("insert");
    session.commit().await.expect("commit");
}

#[tokio::test]
async fn entries_of_an_older_app_are_accepted_and_stay_whole() {
    let _lock = common::init().await;
    let project = four_entries().await;
    write_old_form(&project).await;
    write(&project, "team_resumed", "info").await;
    assert_eq!(check().await, None);
    confirm(&project, 30).await;
    assert_eq!(audit_care::empty_old_at(Utc::now() + Duration::days(31)).await.expect("empty"), 5);
    let old: Vec<ai_audit::Model> = all().await.into_iter().filter(|e| e.seq == 5).collect();
    assert_eq!(old[0].emptied_at, None, "the old form of hash covers the text");
    assert_eq!(check().await, None);
}

#[tokio::test]
async fn entries_from_before_the_update_are_emptied_after_the_yes_and_the_check_stays_good() {
    let _lock = common::init().await;
    let project = four_entries().await;
    // what the migration writes down: the check starts after what was there
    sql("UPDATE ai_audit SET content_hash = NULL").await;
    sql("UPDATE ai_audit_state SET baseline_seq = 4, good_seq = 4, good_hash = last_hash").await;
    confirm(&project, 90).await;
    assert_eq!(audit_care::empty_old_at(Utc::now() + Duration::days(91)).await.expect("empty"), 4);
    assert_eq!(emptied().await, [1, 2, 3, 4]);
    write(&project, "team_resumed", "info").await;
    assert_eq!(check().await, None);
}

async fn confirm(project: &str, days: i32) {
    let session = database::session();
    let would = audit_care::preview(&session, project, days).await.expect("preview").would_empty;
    let kept = audit_care::choose(&session, project, days, would, "An Nguyen").await.expect("choose");
    assert_eq!(kept, Choice::Kept);
}

async fn emptied() -> Vec<i32> {
    all().await.into_iter().filter(|e| e.emptied_at.is_some()).map(|e| e.seq).collect()
}

#[tokio::test]
async fn nothing_is_emptied_until_the_days_are_confirmed_and_refusals_stay_a_year() {
    let _lock = common::init().await;
    let project = fresh().await;
    write(&project, "run_finished", "info").await;
    write(&project, "team_paused", "blocked").await;
    write(&project, "team_resumed", "denied").await;
    // 90 stands in every settings row, and nobody chose it
    kb_ai::store::get_settings(&database::session(), &project).await.expect("settings");
    let in_200_days = Utc::now() + Duration::days(200);
    assert_eq!(audit_care::empty_old_at(in_200_days).await.expect("empty"), 0);

    confirm(&project, 90).await;
    assert_eq!(audit_care::empty_old_at(Utc::now() + Duration::days(91)).await.expect("empty"), 1);
    assert_eq!(emptied().await, [1], "a refusal of 91 days keeps its text");
    let rows = all().await;
    assert_eq!((rows[0].detail.as_str(), rows[0].action.as_str()), ("{}", "run_finished"), "the stub stays");
    let job = rows.iter().find(|e| e.action == audit::LOG_EMPTIED).expect("the job's own entry");
    let said: Value = serde_json::from_str(&job.detail).expect("detail");
    assert_eq!((said["days"].clone(), said["count"].clone()), (json!(90), json!(1)));
    assert!(said["day"].is_string());
    assert_eq!(check().await, None);
    let session = database::session();
    let said = kb_ai::audit_log::describe(&session, &rows[..1]).await.expect("describe");
    assert_eq!((said[0]["emptied_days"].clone(), said[0]["emptied_by"].clone()), (json!(90), json!("An Nguyen")));
    drop(session);

    assert_eq!(audit_care::empty_old_at(Utc::now() + Duration::days(366)).await.expect("empty"), 2);
    assert_eq!(emptied().await, [1, 2, 3]);
    assert_eq!(check().await, None, "the job's entries are never emptied, so every stub stays explained");
}

#[tokio::test]
async fn a_text_emptied_by_hand_is_reported_also_after_the_job_has_run() {
    let _lock = common::init().await;
    let project = fresh().await;
    write(&project, "run_finished", "info").await;
    write(&project, "run_finished", "info").await;
    confirm(&project, 30).await;
    sql("UPDATE ai_audit SET detail = '{}' WHERE seq = 2").await;
    assert_eq!(check().await, Some((2, Fault::Changed)));
    sql("UPDATE ai_audit SET emptied_at = '2026-01-01T00:00:00+00:00' WHERE seq = 2").await;
    assert_eq!(check().await, Some((2, Fault::Changed)), "with a made-up stamp");
    assert_eq!(audit_care::empty_old_at(Utc::now() + Duration::days(31)).await.expect("empty"), 1);
    assert_eq!(check().await, Some((2, Fault::Changed)), "a later turn of the job does not explain it");
    // the stamp of the real turn does not explain an entry that was too young then
    sql("UPDATE ai_audit SET emptied_at = (SELECT emptied_at FROM ai_audit WHERE seq = 1) WHERE seq = 2").await;
    sql("UPDATE ai_audit SET created_at = '2999-01-01T00:00:00+00:00' WHERE seq = 2").await;
    assert_eq!(check().await, Some((2, Fault::Changed)));
}

#[tokio::test]
async fn a_choice_of_days_is_refused_when_the_number_moved_and_keep_everything_stops_the_job() {
    let _lock = common::init().await;
    let project = fresh().await;
    write(&project, "run_finished", "info").await;
    let session = database::session();
    let answer = audit_care::choose(&session, &project, 30, 7, "An Nguyen").await.expect("choose");
    let Choice::Changed(now) = answer else { panic!("the number was not the number: {answer:?}") };
    assert_eq!(now.would_empty, 0);
    assert!(now.first_at.is_some(), "when the first one will be");
    let settings = kb_ai::store::get_settings(&session, &project).await.expect("settings");
    assert_eq!(audit_care::confirmed_days(&settings), None, "nothing was saved");

    confirm(&project, 30).await;
    confirm(&project, 0).await;
    let settings = kb_ai::store::get_settings(&database::session(), &project).await.expect("settings");
    assert_eq!(audit_care::confirmed_days(&settings), Some(0));
    assert_eq!(audit_care::confirmed_by(&settings).expect("who")["by"], json!("An Nguyen"));
    assert_eq!(audit_care::empty_old_at(Utc::now() + Duration::days(400)).await.expect("empty"), 0);
}

#[tokio::test]
async fn deleting_a_project_leaves_the_log_in_order() {
    let _lock = common::init().await;
    let project = fresh().await;
    let other = common::project().await.0;
    for id in [&project, &other, &other, &project, &other] {
        write(id, "team_paused", "info").await;
    }
    let session = database::session();
    assert!(kb_board::projects::delete_project(&session, &other).await.expect("delete"));
    assert_eq!(all().await.iter().map(|e| e.seq).collect::<Vec<_>>(), [1, 4]);
    assert_eq!(check().await, None, "the entries that went with the project are not missed, the last one included");
    assert_eq!(write(&project, "team_resumed", "info").await.seq, 6);
    assert_eq!(check().await, None);
    sql("DELETE FROM ai_audit WHERE seq = 4").await;
    assert_eq!(check().await, Some((4, Fault::Missing)), "one removed by hand is still missed");
}

#[tokio::test]
async fn a_daily_job_is_taken_once_a_day_and_not_on_the_first_look() {
    let _lock = common::init().await;
    fresh().await;
    assert!(!audit_care::claim(Job::Check).await.expect("first look"));
    assert!(!audit_care::claim(Job::Check).await.expect("the same day"));
    sql("UPDATE ai_audit_state SET check_day = '2000-01-01'").await;
    assert!(audit_care::claim(Job::Check).await.expect("a week off"), "one turn at the next start");
    assert!(!audit_care::claim(Job::Check).await.expect("and only one"));
}

#[tokio::test]
async fn an_entry_that_cannot_be_written_is_none_and_nothing_else_fails() {
    let _lock = common::init().await;
    let project = fresh().await;
    sql("CREATE TRIGGER log_down BEFORE INSERT ON ai_audit BEGIN SELECT RAISE(ABORT, 'the log is down'); END").await;
    let lost = audit::record(&project, "team_paused", "info", Entry::default()).await;
    sql("DROP TRIGGER log_down").await;
    assert_eq!(lost, None);
    assert_eq!(write(&project, "team_paused", "info").await.seq, 1);
}

/// One process of the two tests below, told what to do by `WRITER`; does nothing when it is run by itself.
#[tokio::test]
async fn a_writer_of_the_two_processes_test() {
    let Ok(task) = std::env::var(WRITER) else { return };
    database::setup().await.expect("database");
    match task.as_str() {
        PREPARE => database::init_db().await.expect("schema"),
        VERIFY => whole_chain(SERVER_PROJECT).await,
        project => {
            for _ in 0..EACH {
                write(project, "run_finished", "info").await;
            }
        }
    }
}

/// A process of this test that does `task`, on the database of `url` when there is one.
fn process(task: &str, url: Option<&str>) -> Command {
    let mut command = Command::new(std::env::current_exe().expect("this test"));
    command.args(["--exact", "a_writer_of_the_two_processes_test", "--test-threads=1"]);
    command.env(WRITER, task).stdout(Stdio::null());
    if let Some(url) = url {
        command.env("KANBAN_DATABASE_URL", url);
    }
    command
}

async fn ends_well(mut commands: Vec<Command>) {
    let done = tokio::task::spawn_blocking(move || {
        let started: Vec<_> = commands.iter_mut().map(|c| c.spawn().expect("a writer process")).collect();
        started.into_iter().map(|mut w| w.wait().expect("the writer ends").success()).collect::<Vec<_>>()
    });
    assert!(done.await.expect("waited").into_iter().all(|ended_well| ended_well));
}

/// 2,000 entries, no number twice, none left out, and the check agrees.
async fn whole_chain(project: &str) {
    let session = database::session();
    let seqs: Vec<i32> = ai_audit::Entity::find()
        .filter(ai_audit::Column::ProjectId.eq(project))
        .order_by_asc(ai_audit::Column::Seq)
        .all(&session)
        .await
        .expect("entries")
        .into_iter()
        .map(|e| e.seq)
        .collect();
    let want: Vec<i32> = (1..=2 * EACH as i32).collect();
    assert_eq!(seqs, want, "2,000 entries, no number twice and none left out");
    assert_eq!(check().await, None);
}

#[tokio::test]
async fn two_processes_write_at_once_and_the_chain_stays_whole() {
    let _lock = common::init().await;
    let project = fresh().await;
    // the children inherit the folders `common::init` set, so they write into the same database
    ends_well(vec![process(&project, None), process(&project, None)]).await;
    whole_chain(&project).await;
}

/// A database of this test's own, empty, on the server of `url`; the URL to reach it. The name starts like those of
/// `kb-dbkit`'s tests, which the MariaDB test user may create.
async fn own_database(url: &str) -> String {
    const NAME: &str = "kanban_dbkit_audit_chain";
    let target = targets::from_url(url).expect("a test database URL");
    let server = targets::make_engine(&target, Some("test")).await.expect("engine");
    for statement in [format!("DROP DATABASE IF EXISTS {NAME}"), format!("CREATE DATABASE {NAME}")] {
        server.execute_unprepared(&statement).await.expect("an empty database");
    }
    let (address, query) = url.split_once('?').map_or((url, None), |(address, query)| (address, Some(query)));
    let base = address.rsplit_once('/').map_or(address, |(base, _)| base);
    query.map_or_else(|| format!("{base}/{NAME}"), |query| format!("{base}/{NAME}?{query}"))
}

#[tokio::test]
async fn two_processes_keep_the_chain_whole_on_the_server_databases() {
    let _lock = common::init().await;
    for variable in ["KANBAN_TEST_POSTGRES_URL", "KANBAN_TEST_MYSQL_URL"] {
        let Some(url) = std::env::var(variable).ok().filter(|u| !u.is_empty()) else {
            println!("SKIPPED {variable} is not set");
            continue;
        };
        let url = own_database(&url).await;
        ends_well(vec![process(PREPARE, Some(&url))]).await;
        ends_well(vec![process(SERVER_PROJECT, Some(&url)), process(SERVER_PROJECT, Some(&url))]).await;
        ends_well(vec![process(VERIFY, Some(&url))]).await;
    }
}
