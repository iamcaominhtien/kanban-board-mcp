//! The weekly digest: what it counts without a model, the sentence the AI may add, and the Mondays it is written on.
//! The clock is given to `run_due_digests`, so a test moves it as it likes.

mod common;

use chrono::{DateTime, Duration, FixedOffset, Utc};
use kb_assist::assistant::{idea_digest, ideas};
use kb_db::database;
use kb_db::entities::{ai_usage, idea_ai_settings, idea_assumption, idea_digest as digest_row, idea_ticket};
use kb_db::sea_orm::{ActiveModelTrait, ColumnTrait, EntityTrait, QueryFilter, Set};
use serde_json::{Value, json};

const BY: &str = "An Nguyen";
const NOTE: &str = "Merge the two cost ideas first.";

/// A clock seven hours ahead of UTC. 2030-01-07 is a Monday.
fn at(text: &str) -> DateTime<FixedOffset> {
    DateTime::parse_from_rfc3339(&format!("{text}:00+07:00")).expect("a time")
}

/// An idea of the project in `stage`, last changed `days` days ago.
async fn idea(pid: Option<&str>, title: &str, stage: &str, days: i64) -> String {
    let s = database::session();
    let when = kb_base::time::iso(&(Utc::now() - Duration::days(days)));
    let mut row = idea_ticket::new();
    row.id = Set(format!("IDEA-{}", &kb_base::time::uuid4_hex()[..8]));
    row.project_id = Set(pid.map(str::to_string));
    row.title = Set(title.to_string());
    row.stage = Set(stage.to_string());
    row.created_at = Set(when.clone());
    row.updated_at = Set(when);
    let id = row.insert(&s).await.expect("idea").id;
    s.commit().await.expect("commit");
    id
}

/// An assumption of the idea, tested by the ticket.
async fn tested_by(idea_id: &str, ticket_id: &str) {
    let s = database::session();
    let mut row = idea_assumption::new();
    row.idea_id = Set(idea_id.to_string());
    row.text = Set("People want it".into());
    row.status = Set("testing".into());
    row.test_ticket_id = Set(Some(ticket_id.to_string()));
    row.insert(&s).await.expect("assumption");
    s.commit().await.expect("commit");
}

/// An empty board but for one project with an AI team; every turn is answered with `NOTE` and recorded in the file.
async fn setup() -> (String, String) {
    common::clear::<ai_usage::Entity>().await;
    common::clear::<digest_row::Entity>().await;
    common::clear::<idea_ai_settings::Entity>().await;
    common::clear::<idea_assumption::Entity>().await;
    common::clear::<idea_ticket::Entity>().await;
    let (pid, _an) = common::project().await;
    common::team_of(&pid, "Claude Code · Backend", json!({})).await;
    let record = common::record_file();
    let answer = json!({"text": NOTE}).to_string();
    common::fake(&[("FAKE_CLAUDE_PROMPTS", &record), ("FAKE_CLAUDE_ASSISTANT_JSON", &answer)]);
    (pid, record)
}

async fn switch(pid: Option<&str>, values: Value) {
    let values = values.as_object().cloned().expect("an object");
    ideas::update_settings(&database::session(), pid, &values).await.expect("settings");
}

/// Weekly grooming on since long before the Mondays of these tests.
async fn groomed(pid: Option<&str>) {
    switch(pid, json!({"weekly_grooming": true})).await;
}

async fn digests(pid: &str) -> Vec<digest_row::Model> {
    let rows = digest_row::Entity::find().filter(digest_row::Column::ProjectId.eq(pid));
    rows.all(&database::session()).await.expect("digests")
}

async fn run(now: &str) -> usize {
    idea_digest::run_due_digests(at(now)).await.expect("run")
}

fn texts(d: &digest_row::Model) -> Vec<String> {
    let items: Value = serde_json::from_str(&d.items).expect("items");
    items.as_array().expect("a list").iter().map(|i| i["text"].as_str().expect("text").to_string()).collect()
}

#[tokio::test]
async fn one_digest_on_monday_and_none_an_hour_later() {
    let _guard = common::init().await;
    let (pid, record) = setup().await;
    idea(Some(&pid), "Gamified onboarding", "exploring", 40).await;
    groomed(Some(&pid)).await;
    // the Monday before is not missed twice
    assert_eq!(run("2030-01-07T09:05").await, 1);
    assert_eq!(run("2030-01-07T10:05").await, 0);
    // a server started again, later in the week, on Sunday and before nine on the next Monday
    for now in ["2030-01-07T17:00", "2030-01-10T08:00", "2030-01-13T23:59", "2030-01-14T08:59"] {
        assert_eq!(run(now).await, 0, "{now}");
    }
    let mine = digests(&pid).await;
    assert_eq!(mine.len(), 1);
    assert!(mine[0].created_at.starts_with("2030-01-07T02:05:00"), "{}", mine[0].created_at);
    assert_eq!((mine[0].ai, mine[0].cost.get()), (true, 0.02));
    assert!(mine[0].text.ends_with(&format!("\n\n{NOTE}")), "{}", mine[0].text);
    assert_eq!(common::prompts(&record).len(), 1);
    assert_eq!(run("2030-01-14T09:00").await, 1);
}

#[tokio::test]
async fn a_missed_monday_is_written_once() {
    let _guard = common::init().await;
    let (pid, _) = setup().await;
    groomed(Some(&pid)).await;
    // off for weeks, on again on a Thursday
    assert_eq!(run("2030-01-24T14:00").await, 1);
    assert_eq!(run("2030-01-24T15:00").await, 0);
    assert_eq!(run("2030-01-28T09:01").await, 1);
    assert_eq!(digests(&pid).await.len(), 2);
}

#[tokio::test]
async fn a_digest_written_by_hand_this_week_is_the_digest_of_the_week() {
    let _guard = common::init().await;
    let (pid, _) = setup().await;
    groomed(Some(&pid)).await;
    let s = database::session();
    let d = idea_digest::groom(&s, Some(&pid), BY).await.expect("groom");
    let mut row = kb_db::edit(d);
    row.created_at = Set("2030-01-07T02:01:00+00:00".into());
    row.update(&s).await.expect("move");
    s.commit().await.expect("commit");
    assert_eq!(run("2030-01-07T09:05").await, 0);
}

#[tokio::test]
async fn nothing_is_written_unless_a_person_turned_it_on() {
    let _guard = common::init().await;
    let (pid, record) = setup().await;
    idea(Some(&pid), "Gamified onboarding", "exploring", 40).await;
    // a row made by reading the Idea Space starts with grooming off
    let s = database::session();
    assert!(!ideas::get_settings(&s, Some(&pid)).await.expect("settings").weekly_grooming);
    assert_eq!(run("2030-01-07T09:05").await, 0);
    switch(Some(&pid), json!({"weekly_grooming": true, "enabled": false})).await;
    assert_eq!(run("2030-01-07T09:05").await, 0);
    assert!(common::prompts(&record).is_empty());
}

#[tokio::test]
async fn a_monday_from_before_it_was_turned_on_is_not_missed() {
    let _guard = common::init().await;
    let (pid, _) = setup().await;
    let s = database::session();
    let on_at = |when: &'static str| {
        let (s, pid) = (&s, pid.clone());
        async move {
            let row = ideas::get_settings(s, Some(&pid)).await.expect("settings");
            let mut row = kb_db::edit(row);
            row.weekly_grooming_at = Set(Some(when.into()));
            row.update(s).await.expect("update");
            s.commit().await.expect("commit");
        }
    };
    groomed(Some(&pid)).await;
    let row = ideas::get_settings(&s, Some(&pid)).await.expect("settings");
    assert!(row.weekly_grooming_at.is_some());
    // Wednesday 2030-01-09, noon in UTC
    on_at("2030-01-09T12:00:00+00:00").await;
    assert_eq!(run("2030-01-10T10:00").await, 0);
    // another setting saved after Monday does not count as turning it on
    switch(Some(&pid), json!({"weekly_grooming": true, "daily_cap": 2})).await;
    let row = ideas::get_settings(&s, Some(&pid)).await.expect("settings");
    assert_eq!(row.weekly_grooming_at.as_deref(), Some("2030-01-09T12:00:00+00:00"));
    assert_eq!(run("2030-01-14T09:05").await, 1);
}

#[tokio::test]
async fn the_findings_are_counted_here_and_name_no_other_project() {
    let _guard = common::init().await;
    let (pid, record) = setup().await;
    let (other, _) = common::project().await;
    let digest = idea(Some(&pid), "Weekly digest of stale tickets", "exploring", 38).await;
    let game = idea(Some(&pid), "Gamified onboarding", "ready", 30).await;
    idea(Some(&pid), "Fresh enough", "exploring", 29).await;
    let a = idea(Some(&pid), "Show cost on every run card", "exploring", 0).await;
    let b = idea(Some(&pid), "Show cost on the run card", "inbox", 1).await;
    idea(Some(&pid), "Waits since long", "inbox", 14).await;
    idea(Some(&pid), "Archived long ago", "archived", 90).await;
    idea(Some(&other), "Gamified onboarding", "exploring", 60).await;
    idea(None, "Gamified onboarding", "exploring", 60).await;
    let free = common::ticket(&pid, "Ask five users", "todo").await.id;
    let done = common::ticket(&pid, "Asked them", "done").await.id;
    tested_by(&a, &free).await;
    tested_by(&digest, &free).await;
    tested_by(&digest, &done).await;
    let voice = idea(Some(&pid), "Voice notes on tickets", "parked", 20).await;
    let s = database::session();
    let row = idea_ticket::Entity::find_by_id(&voice).one(&s).await.expect("read").expect("idea");
    let mut row = kb_db::edit(row);
    row.park_until = Set(Some("2026-01-01".into()));
    row.update(&s).await.expect("park");
    s.commit().await.expect("commit");

    // AI help is off: the findings are there, nobody was asked
    switch(Some(&pid), json!({"enabled": false})).await;
    let d = idea_digest::groom(&s, Some(&pid), BY).await.expect("groom");
    assert_eq!(
        texts(&d),
        [
            "2 ideas are stale (no change for 30 days or more): Gamified onboarding, Weekly digest of stale tickets.",
            "1 pair looks the same: Show cost on every run card / Show cost on the run card.",
            &format!("1 test has no owner: {free}."),
            "1 parked idea is due: Voice notes on tickets.",
            "1 idea has waited in the Inbox for 14 days or more: Waits since long.",
        ]
    );
    assert_eq!((d.ai, d.cost.get(), d.ideas_read), (false, 0.0, 7));
    let items: Value = serde_json::from_str(&d.items).expect("items");
    assert_eq!(items[0]["idea_ids"], json!([game, digest]));
    let pair = items[1]["idea_ids"].as_array().expect("ids");
    assert!(pair.contains(&json!(a)) && pair.contains(&json!(b)));
    assert_eq!(items[2]["targets"], json!([{"type": "ticket", "id": free, "title": "Ask five users"}]));
    assert!(common::prompts(&record).is_empty());
}

#[tokio::test]
async fn at_the_cap_or_with_a_broken_answer_there_are_findings_and_no_sentence() {
    let _guard = common::init().await;
    let (pid, record) = setup().await;
    idea(Some(&pid), "Gamified onboarding", "exploring", 40).await;
    switch(Some(&pid), json!({"weekly_grooming": true, "daily_cap": 0})).await;
    assert_eq!(run("2030-01-07T09:05").await, 1);
    let capped = digests(&pid).await.remove(0);
    assert_eq!((capped.ai, texts(&capped).len()), (false, 1));
    assert!(capped.text.ends_with("Gamified onboarding."), "{}", capped.text);
    assert!(common::prompts(&record).is_empty(), "a turn was paid for at the cap");

    switch(Some(&pid), json!({"daily_cap": 1})).await;
    common::fake(&[("FAKE_CLAUDE_PROMPTS", &record), ("FAKE_CLAUDE_ASSISTANT_JSON", "[\"not what was asked\"]")]);
    assert_eq!(run("2030-01-14T09:05").await, 1);
    let latest = idea_digest::latest_digest(&database::session(), Some(&pid)).await.expect("read").expect("digest");
    assert!(!latest.ai && !latest.text.contains("not what was asked"), "{}", latest.text);
    assert_eq!(common::prompts(&record).len(), 1);
}

#[tokio::test]
async fn with_no_findings_nobody_is_asked() {
    let _guard = common::init().await;
    let (pid, record) = setup().await;
    idea(Some(&pid), "Fresh", "exploring", 0).await;
    groomed(Some(&pid)).await;
    assert_eq!(run("2030-01-07T09:05").await, 1);
    let d = digests(&pid).await.remove(0);
    assert!(d.items == "[]" && !d.ai && d.text.ends_with("Nothing needs attention this week."), "{d:?}");
    assert!(common::prompts(&record).is_empty());
}

#[tokio::test]
async fn two_projects_and_the_ideas_with_none_get_their_own() {
    let _guard = common::init().await;
    let (pid, _) = setup().await;
    let (other, _) = common::project().await;
    for n in 0..200 {
        idea(Some(&pid), &format!("Ý tưởng số {n}"), "exploring", 40).await;
    }
    idea(None, "Notification settings", "exploring", 40).await;
    for project in [Some(pid.as_str()), Some(other.as_str()), None] {
        groomed(project).await;
    }
    assert_eq!(run("2030-01-07T09:05").await, 3);
    assert_eq!(run("2030-01-07T10:05").await, 0);
    let mine = digests(&pid).await.remove(0);
    assert_eq!(mine.ideas_read, 200);
    assert!(texts(&mine)[0].starts_with("200 ideas are stale") && texts(&mine)[0].ends_with(" and 194 more."));
    assert_eq!(digests(&other).await[0].items, "[]");
    assert_eq!(texts(&digests("").await[0]).len(), 1);
}

#[tokio::test]
async fn one_written_by_hand_while_another_project_s_turn_runs_counts() {
    let _guard = common::init().await;
    let (pid, record) = setup().await;
    let (other, _) = common::project().await;
    common::team_of(&other, "Claude Code · Other", json!({})).await;
    for project in [&pid, &other] {
        idea(Some(project), "Gamified onboarding", "exploring", 40).await;
        groomed(Some(project)).await;
    }
    // the projects are done in the order of their ids; the first one's turn takes two seconds
    let last = pid.clone().max(other.clone());
    let answer = json!({"text": NOTE}).to_string();
    common::fake(&[
        ("FAKE_CLAUDE_PROMPTS", &record),
        ("FAKE_CLAUDE_ASSISTANT_JSON", &answer),
        ("FAKE_CLAUDE_ASSISTANT_WAIT", "2"),
    ]);
    let by_hand = async {
        tokio::time::sleep(std::time::Duration::from_millis(700)).await;
        let s = database::session();
        let mut row = digest_row::new();
        row.project_id = Set(last.clone());
        row.created_at = Set("2030-01-07T02:05:01+00:00".into());
        row.insert(&s).await.expect("digest");
        s.commit().await.expect("commit");
    };
    let (written, ()) = tokio::join!(run("2030-01-07T09:05"), by_hand);
    assert_eq!(written, 1);
    assert_eq!(digests(&last).await.len(), 1);
    assert_eq!(common::prompts(&record).len(), 1);
}

#[tokio::test]
async fn turning_ai_help_back_on_does_not_make_up_for_a_past_monday() {
    let _guard = common::init().await;
    let (pid, _) = setup().await;
    groomed(Some(&pid)).await;
    let s = database::session();
    let row = ideas::get_settings(&s, Some(&pid)).await.expect("settings");
    let mut row = kb_db::edit(row);
    row.weekly_grooming_at = Set(Some("2020-01-01T00:00:00+00:00".into()));
    row.update(&s).await.expect("update");
    s.commit().await.expect("commit");
    let since = || async {
        let row = ideas::get_settings(&database::session(), Some(&pid)).await.expect("settings");
        row.weekly_grooming_at.expect("a time")
    };
    switch(Some(&pid), json!({"enabled": false})).await;
    assert!(since().await.starts_with("2020"));
    switch(Some(&pid), json!({"enabled": true})).await;
    assert!(!since().await.starts_with("2020"));
}

#[tokio::test]
async fn a_digest_dated_ahead_of_the_clock_does_not_hide_a_new_one() {
    let _guard = common::init().await;
    let (pid, _) = setup().await;
    let s = database::session();
    let old = idea_digest::groom(&s, Some(&pid), BY).await.expect("groom");
    let mut row = kb_db::edit(old);
    row.created_at = Set("2099-01-05T02:00:00+00:00".into());
    let old = row.update(&s).await.expect("move");
    s.commit().await.expect("commit");
    // alone, it is still the one there is
    assert_eq!(idea_digest::latest_digest(&s, Some(&pid)).await.expect("read").map(|d| d.id), Some(old.id));
    let new = idea_digest::groom(&s, Some(&pid), BY).await.expect("groom");
    assert_eq!(idea_digest::latest_digest(&s, Some(&pid)).await.expect("read").map(|d| d.id), Some(new.id));
}
