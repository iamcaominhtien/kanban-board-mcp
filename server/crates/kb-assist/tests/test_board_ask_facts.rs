//! What `board_ai` reads, without a server: it changes nothing, it keeps to the projects of the person, and a person who
//! may only read cannot press the button.

mod common;

use kb_assist::assistant::facts::{self, Action, Query, offer};
use kb_db::database;
use kb_db::entities::{ai_insight, board_action, member, project};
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
