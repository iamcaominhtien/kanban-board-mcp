//! What `board_ai` reads, without a server: it changes nothing, it keeps to the projects of the person, and a person who
//! may only read cannot press the button.

mod common;

use kb_assist::assistant::facts::{self, Action, Query, offer};
use kb_assist::assistant::round::{config, rules, store};
use kb_db::database;
use kb_db::entities::{ai_insight, board_action, board_checkin, member, project, ticket};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ActiveModelTrait, EntityTrait, IntoActiveModel};
use serde_json::{Value, json};

const ACTIONS: [Action; 5] = [Action::Today, Action::Log, Action::Rounds, Action::Actions, Action::Checkins];

fn query(action: Action) -> Query<'static> {
    Query { action, ticket: None, since: None, until: None, all_projects: false, limit: None }
}

async fn ask(project_id: &str, by: &str, query: Query<'_>) -> Value {
    let session = database::session();
    match facts::answer(&session, project_id, by, "run_test", query).await {
        Ok(answer) => answer,
        Err(err) => json!({"refused": format!("{err:?}")}),
    }
}

#[tokio::test]
async fn reading_changes_nothing() {
    let _guard = common::init().await;
    let (pid, _) = common::project().await;
    let ticket = common::ticket(&pid, "Payment retries", "todo").await;
    let now = kb_base::time::now_iso();
    // a finding whose snooze is over and a suggestion that no longer fits: the pages write both when they read them
    common::insert_rows(
        "ai_insight",
        &[json!({"id": "ins_snoozed", "project_id": pid, "kind": "at_risk", "key": "at_risk:x",
                 "ticket_id": ticket.id, "title": "At risk", "detail": "Late.", "data": "{}", "score": 3.0,
                 "state": "snoozed", "snoozed_until": "2001-01-01T00:00:00+00:00", "seen": false, "created_at": now,
                 "updated_at": now})],
    )
    .await;
    common::insert_rows(
        "board_action",
        &[json!({"id": "act_stale", "project_id": pid, "kind": "status", "ticket_id": ticket.id,
                 "change": json!({"from": "review", "to": "done"}).to_string(), "reason": "\"Merged.\"", "by": "rules",
                 "evidence": "{}", "checked": "{}", "state": "suggested", "created_at": now})],
    )
    .await;
    let rows = || async {
        let session = database::session();
        let insights = ai_insight::Entity::find().all(&session).await.expect("insights");
        let actions = board_action::Entity::find().all(&session).await.expect("actions");
        (insights, actions)
    };
    let before = rows().await;
    for action in ACTIONS {
        let answer = ask(&pid, "user", query(action)).await;
        assert!(answer.get("refused").is_none(), "{action:?}: {answer}");
    }
    assert_eq!(rows().await, before);
}

#[tokio::test]
async fn another_project_is_read_only_when_asked_and_only_one_of_the_person() {
    let _guard = common::init().await;
    let (mine, _) = common::project().await;
    let (theirs, _) = common::project().await;
    let session = database::session();
    let mut binh = member::new();
    binh.project_id = Set(mine.clone());
    binh.name = Set("Binh Tran".into());
    binh.color = Set("#3B82F6".into());
    binh.insert(&session).await.expect("a member of one project");
    for (id, name) in [(&mine, "Mine"), (&theirs, "Theirs")] {
        let row = project::Entity::find_by_id(id.as_str()).one(&session).await.expect("read").expect("project");
        let mut row = row.into_active_model();
        row.name = Set(name.to_string());
        row.update(&session).await.expect("name");
    }
    session.commit().await.expect("commit");
    let names = |answer: &Value| -> Vec<String> {
        let list = answer["projects"].as_array().cloned().unwrap_or_default();
        list.iter().filter_map(|one| one["project"].as_str().map(str::to_string)).collect()
    };

    let one = ask(&mine, "user", query(Action::Today)).await;
    assert!(one["project"] == "Mine" && one.get("projects").is_none(), "{one}");
    // the person of this board has every project, a member only the ones they belong to
    let all = Query { all_projects: true, ..query(Action::Today) };
    let every = names(&ask(&mine, "user", all).await);
    assert!(every.iter().any(|n| n == "Mine") && every.iter().any(|n| n == "Theirs"), "{every:?}");
    assert_eq!(names(&ask(&mine, "Binh Tran", all).await), ["Mine"]);
}

#[tokio::test]
async fn a_person_who_only_reads_cannot_press_the_button() {
    let _guard = common::init().await;
    let (pid, person) = common::project().await;
    let (team, _) = common::team(&pid, "Claude Code · Backend", common::TeamOpts::default()).await;
    let ticket = common::ticket(&pid, "Export", "in-progress").await;
    common::run(&pid, &team.id, Some(&ticket.id), "running", |_| {}).await;
    let session = database::session();
    let wish = offer::Wish::AskTeam(ticket.id.clone());
    let free = offer::check(&session, "An Nguyen", &wish).await.expect("check").expect("offer");
    assert_eq!(free, json!({"ask_team": ticket.id, "project_id": pid}));
    let row = member::Entity::find_by_id(person.as_str()).one(&session).await.expect("read").expect("member");
    let mut row = row.into_active_model();
    row.role = Set("viewer".to_string());
    row.update(&session).await.expect("viewer");
    session.commit().await.expect("commit");
    let session = database::session();
    let read_only = offer::check(&session, "An Nguyen", &wish).await.expect("check").expect("offer");
    assert_eq!(read_only["refused"], "You can read this project, not change it.");
    // somebody who is not in the project gets no button at all
    assert_eq!(offer::check(&session, "Somebody Else", &wish).await.expect("check"), None);
}

/// One ticket as it is now, changed by `edit` and written again.
async fn edit(id: &str, edit: impl FnOnce(&mut ticket::ActiveModel)) {
    let session = database::session();
    let row = ticket::Entity::find_by_id(id).one(&session).await.expect("read").expect("ticket");
    let mut row = row.into_active_model();
    edit(&mut row);
    row.update(&session).await.expect("write");
    session.commit().await.expect("commit");
}

#[tokio::test]
async fn a_review_waits_since_it_went_to_review_and_what_is_pending_is_told() {
    let _guard = common::init().await;
    let (pid, _) = common::project().await;
    let reviewed = common::ticket(&pid, "Export", "review").await;
    let parked = common::ticket(&pid, "Import", "todo").await;
    let went = json!([{"field": "status", "from": "in-progress", "to": "review", "at": "2001-01-05T09:00:00+00:00"},
                      {"field": "comment", "at": "2001-03-09T09:00:00+00:00"}]);
    edit(&reviewed.id, |row| row.activity_log = Set(went.to_string())).await;
    edit(&parked.id, |row| {
        row.pending = Set(true);
        row.pending_party = Set(Some("The bank".into()));
    })
    .await;
    let today = ask(&pid, "user", query(Action::Today)).await;
    let since = today["reviews"][0]["since"].as_str().expect("since");
    assert!(since.starts_with("5 Jan 2001"), "{since}");
    assert_eq!(today["pending"][0]["ticket"], parked.id);
    assert_eq!(today["pending"][0]["waits_on"], "The bank");
    // no look yet: there is none to speak of
    assert!(today["looked_at"].is_null(), "{today}");
}

#[tokio::test]
async fn a_run_that_goes_on_is_not_told_as_done() {
    let _guard = common::init().await;
    let (pid, _) = common::project().await;
    let (team, _) = common::team(&pid, "Claude Code · Backend", common::TeamOpts::default()).await;
    let ticket = common::ticket(&pid, "Export", "in-progress").await;
    let run = common::run(&pid, &team.id, Some(&ticket.id), "running", |_| {}).await;
    let entry = json!({"id": format!("log_{}", run.id), "seq": 7001, "project_id": pid, "member_name": "Backend",
                       "run_id": run.id, "action": "run_queued", "target": ticket.id, "result": "ok", "detail": "{}",
                       "created_at": kb_base::time::now_iso(), "prev_hash": "", "hash": ""});
    common::insert_rows("ai_audit", &[entry]).await;
    let log = ask(&pid, "user", query(Action::Log)).await;
    assert_eq!(log["entries"][0]["ending"], "at_work", "{log}");
}

#[tokio::test]
async fn no_button_when_asking_would_ask_nobody() {
    let _guard = common::init().await;
    let (pid, _) = common::project().await;
    let (team, _) = common::team(&pid, "Claude Code · Backend", common::TeamOpts::default()).await;
    // the tool reads a key in capitals, as a person's key is
    let session = database::session();
    let mut row = ticket::new();
    row.id = Set("PAUSED-1".to_string());
    row.project_id = Set(pid.clone());
    row.title = Set("Export".to_string());
    row.status = Set("in-progress".to_string());
    let ticket = row.insert(&session).await.expect("ticket");
    session.commit().await.expect("commit");
    common::run(&pid, &team.id, Some(&ticket.id), "running", |run| run.paused = Set(true)).await;
    let session = database::session();
    let wish = offer::Wish::AskTeam(ticket.id.clone());
    assert_eq!(offer::check(&session, "An Nguyen", &wish).await.expect("check"), None);
    drop(session);
    let one = Query { ticket: Some("PAUSED-1"), ..query(Action::Checkins) };
    let checkins = ask(&pid, "user", one).await;
    assert_eq!(checkins["now_on_ticket"]["board_already_knows"], "paused", "{checkins}");
}

#[tokio::test]
async fn what_the_teams_said_ends_where_the_question_does() {
    let _guard = common::init().await;
    let (pid, _) = common::project().await;
    let (team, _) = common::team(&pid, "Claude Code · Backend", common::TeamOpts::default()).await;
    let ticket = common::ticket(&pid, "Export", "in-progress").await;
    let run = common::run(&pid, &team.id, Some(&ticket.id), "running", |_| {}).await;
    let session = database::session();
    for (id, at) in [("chk_old", "2001-01-05T09:00:00+00:00"), ("chk_new", "2001-03-05T09:00:00+00:00")] {
        let mut row = <board_checkin::ActiveModel as kb_db::sea_orm::ActiveModelBehavior>::new();
        row.id = Set(format!("{id}_{}", run.id));
        row.project_id = Set(pid.clone());
        row.run_id = Set(run.id.clone());
        row.ticket_id = Set(ticket.id.clone());
        row.team = Set("Backend".into());
        row.known = Set("{}".into());
        row.question = Set(String::new());
        row.asked_at = Set(at.into());
        row.state = Set("answered".into());
        row.insert(&session).await.expect("check-in");
    }
    session.commit().await.expect("commit");
    let until = facts::moment_given("2001-02-01");
    assert!(until.is_some());
    let told = ask(&pid, "user", Query { until, ..query(Action::Checkins) }).await;
    assert_eq!(told["total"], 1, "{told}");
}

#[tokio::test]
async fn a_question_is_not_answered_as_if_a_part_of_it_was_not_asked() {
    let _guard = common::init().await;
    let (pid, _) = common::project().await;
    let old = json!({"id": "aud_old", "seq": 6001, "project_id": pid, "member_name": "Backend", "action": "run_finished",
                     "result": "ok", "detail": "{}", "created_at": "2001-01-05T09:00:00+00:00", "prev_hash": "",
                     "hash": ""});
    common::insert_rows("ai_audit", &[old]).await;
    let until = facts::moment_given("2001-02-01");
    // everything before a day, not only since yesterday evening
    let before = ask(&pid, "user", Query { until, ..query(Action::Log) }).await;
    assert_eq!(before["total"], 1, "{before}");
    let since = facts::moment_given("2001-03-01");
    let turned = ask(&pid, "user", Query { since, until, ..query(Action::Log) }).await;
    assert!(turned["refused"].as_str().is_some_and(|why| why.contains("since must be before until")), "{turned}");
    for action in [Action::Today, Action::Rounds] {
        let one = ask(&pid, "user", Query { ticket: Some("A-1"), ..query(action) }).await;
        assert!(one["refused"].as_str().is_some_and(|why| why.contains("whole board")), "{one}");
    }
}

/// What a look of the rounds stores, made at once.
async fn look(project_id: &str) {
    let session = database::session();
    let cfg = config::load(&session, project_id).await.expect("settings");
    let facts = rules::load(&session, project_id).await.expect("facts");
    let found = rules::find(&facts, &cfg, &kb_base::time::local_now());
    let ids: Vec<String> = facts.tickets.iter().map(|t| t.id.clone()).collect();
    let tickets = store::Tickets { all: ids.iter().cloned().collect(), open: ids.into_iter().collect() };
    store::apply(&session, project_id, &found, &tickets, cfg.return_if_worse, true).await.expect("store");
    session.commit().await.expect("commit");
}

/// The findings of `today` as `kind ticket`, sorted.
async fn found_today(project_id: &str) -> Vec<String> {
    let today = ask(project_id, "user", query(Action::Today)).await;
    let list = today["findings"].as_array().cloned().unwrap_or_default();
    let mut out: Vec<String> = list
        .iter()
        .map(|f| format!("{} {}", f["kind"].as_str().unwrap_or("?"), f["ticket"].as_str().unwrap_or("-")))
        .collect();
    out.sort();
    out
}

#[tokio::test]
async fn what_was_done_since_the_last_look_is_not_named_again() {
    let _guard = common::init().await;
    let (pid, _) = common::project().await;
    let taken = common::ticket(&pid, "Rotate the key", "todo").await;
    let closed = common::ticket(&pid, "Close the port", "todo").await;
    let stays = common::ticket(&pid, "Renew the certificate", "todo").await;
    for id in [&taken.id, &closed.id, &stays.id] {
        edit(id, |row| {
            row.priority = Set("high".into());
            row.acceptance_criteria = Set(json!([{"text": "Done", "done": false}]).to_string());
        })
        .await;
    }
    let now = kb_base::time::now_iso();
    // what the AI added of its own goes only when its ticket is closed
    for (row, ticket) in [("ins_ai_open", &stays.id), ("ins_ai_closed", &closed.id)] {
        common::insert_rows(
            "ai_insight",
            &[json!({"id": row, "project_id": pid, "kind": "priority", "key": row, "ticket_id": ticket,
                     "title": "Looks urgent", "detail": "Read by the AI.", "data": "{\"by\": \"ai\"}",
                     "score": 2.0, "state": "open", "seen": false, "created_at": now, "updated_at": now})],
        )
        .await;
    }
    look(&pid).await;
    let both = |id: &str| format!("unassigned {id}");
    let first = found_today(&pid).await;
    for id in [&taken.id, &closed.id, &stays.id] {
        assert!(first.contains(&both(id)), "{first:?}");
    }

    let mut who = member::new();
    who.project_id = Set(pid.clone());
    who.name = Set("Binh Tran".into());
    who.color = Set("#3B82F6".into());
    let session = database::session();
    let who = who.insert(&session).await.expect("member");
    session.commit().await.expect("commit");
    edit(&taken.id, |row| row.assignee = Set(Some(who.id.clone()))).await;
    edit(&closed.id, |row| row.status = Set("done".into())).await;

    let after = found_today(&pid).await;
    let mut want = vec![format!("priority {}", stays.id), both(&stays.id)];
    want.sort();
    assert_eq!(after, want);
    // reading takes nothing from what the look stored
    let session = database::session();
    let open = ai_insight::Entity::find().all(&session).await.expect("insights");
    assert!(open.iter().filter(|row| row.project_id == pid).all(|row| row.state == "open"), "{open:?}");
}

#[tokio::test]
async fn a_finding_still_standing_is_told_as_it_is_now() {
    let _guard = common::init().await;
    let (pid, _) = common::project().await;
    let due = |days: u64| {
        let day = kb_base::time::local_now().date_naive() + chrono::Days::new(days);
        Set(Some(day.format("%Y-%m-%d").to_string()))
    };
    let moved = common::ticket(&pid, "Send the invoices", "todo").await;
    let dismissed = common::ticket(&pid, "Archive the old board", "todo").await;
    edit(&moved.id, |row| row.due_date = Set(Some("2001-01-05".into()))).await;
    edit(&dismissed.id, |row| row.due_date = Set(Some("2001-01-05".into()))).await;
    look(&pid).await;
    let details = |today: &Value| -> Vec<(String, String)> {
        let list = today["findings"].as_array().cloned().unwrap_or_default();
        list.iter()
            .filter(|f| f["kind"] == "at_risk")
            .map(|f| (f["ticket"].as_str().unwrap_or("").to_string(), f["what"].as_str().unwrap_or("").to_string()))
            .collect()
    };
    let session = database::session();
    let rows = ai_insight::Entity::find().all(&session).await.expect("insights");
    let row = rows.into_iter().find(|r| r.ticket_id.as_deref() == Some(dismissed.id.as_str()) && r.kind == "at_risk");
    let mut row = row.expect("a late ticket").into_active_model();
    row.state = Set("dismissed".into());
    row.update(&session).await.expect("dismiss");
    session.commit().await.expect("commit");

    let before = details(&ask(&pid, "user", query(Action::Today)).await);
    assert!(before.len() == 1 && before[0].0 == moved.id && before[0].1.contains("5 Jan"), "{before:?}");

    edit(&moved.id, |row| row.due_date = due(1)).await;
    let tomorrow = details(&ask(&pid, "user", query(Action::Today)).await);
    assert!(tomorrow.len() == 1 && tomorrow[0].1.contains("tomorrow"), "{tomorrow:?}");

    edit(&moved.id, |row| row.due_date = due(30)).await;
    let later = details(&ask(&pid, "user", query(Action::Today)).await);
    assert!(later.is_empty(), "{later:?}");
}

#[tokio::test]
async fn a_change_made_by_hand_is_not_asked_for_again() {
    let _guard = common::init().await;
    let (pid, _) = common::project().await;
    let ticket = common::ticket(&pid, "Payment retries", "todo").await;
    common::insert_rows(
        "board_action",
        &[json!({"id": "act_by_hand", "project_id": pid, "kind": "priority", "ticket_id": ticket.id,
                 "change": json!({"old": "medium", "new": "high"}).to_string(), "reason": "It is due.", "by": "rules",
                 "evidence": "{}", "checked": "{}", "state": "suggested", "created_at": kb_base::time::now_iso()})],
    )
    .await;
    let asked = |today: &Value| today["waits_for_your_yes"].as_array().map_or(0, Vec::len);
    assert_eq!(asked(&ask(&pid, "user", query(Action::Today)).await), 1);

    edit(&ticket.id, |row| row.priority = Set("high".into())).await;
    let today = ask(&pid, "user", query(Action::Today)).await;
    assert_eq!(asked(&today), 0, "{today}");
    let session = database::session();
    let row = board_action::Entity::find_by_id("act_by_hand").one(&session).await.expect("read").expect("row");
    assert_eq!(row.state, "suggested");
}
