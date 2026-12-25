//! Nobody pays for idea AI by surprise: a closed idea, a person who may not change it, and requests made at once
//! against the day's cap.

// Unix only: it starts shell scripts (Windows CI only compiles the tests).
#![cfg(unix)]

mod common;

use kb_assist::assistant::chat::{self, SendOpts};
use kb_assist::assistant::errors::Error as AssistFailure;
use kb_assist::assistant::{editor, ideas};
use kb_db::database;
use kb_db::entities::{ai_usage, idea_ticket, member};
use kb_db::sea_orm::{ActiveModelTrait, EntityTrait, Set};
use serde_json::{Map, Value, json};

const BY: &str = "An Nguyen";
const OUTSIDER: &str = "A Stranger";

async fn setup() -> (String, String, String) {
    common::clear::<ai_usage::Entity>().await;
    let (pid, _an) = common::project().await;
    common::team_of(&pid, "Claude Code · Backend", json!({})).await;
    let s = database::session();
    let mut row = idea_ticket::new();
    row.id = Set(format!("IDEA-{}", &kb_base::time::uuid4_hex()[..8]));
    row.project_id = Set(Some(pid.clone()));
    row.title = Set("Offline mode".into());
    row.stage = Set("exploring".into());
    let id = row.insert(&s).await.expect("idea").id;
    s.commit().await.expect("commit");
    let record = common::record_file();
    let answer = json!({"title": "t", "problem": "p", "answer": "a", "action": "keep", "reason": "r"});
    common::fake(&[("FAKE_CLAUDE_PROMPTS", &record), ("FAKE_CLAUDE_ASSISTANT_JSON", &answer.to_string())]);
    (pid, id, record)
}

async fn stage(id: &str, stage: &str) {
    let s = database::session();
    let row = idea_ticket::Entity::find_by_id(id).one(&s).await.expect("idea").expect("row");
    let mut row = kb_db::edit(row);
    row.stage = Set(stage.into());
    row.update(&s).await.expect("update");
    s.commit().await.expect("commit");
}

/// Move the idea to a project whose only member is somebody else.
async fn move_to_others_project(id: &str) {
    let (other, an) = common::project().await;
    let s = database::session();
    let row = member::Entity::find_by_id(an).one(&s).await.expect("member").expect("row");
    let mut row = kb_db::edit(row);
    row.name = Set("Someone Else".into());
    row.update(&s).await.expect("rename");
    let row = idea_ticket::Entity::find_by_id(id).one(&s).await.expect("idea").expect("row");
    let mut row = kb_db::edit(row);
    row.project_id = Set(Some(other));
    row.update(&s).await.expect("move");
    s.commit().await.expect("commit");
}

fn runs(record: &str) -> usize {
    if std::path::Path::new(record).exists() { common::prompts(record).len() } else { 0 }
}

fn draft_body(idea_id: &str) -> Map<String, Value> {
    json!({"surface": "idea", "action": "improve", "selection": "Offline mode", "idea_id": idea_id})
        .as_object()
        .cloned()
        .expect("an object")
}

fn idea_code<T>(result: Result<T, ideas::Error>) -> String {
    match result {
        Err(ideas::Error::Idea(e)) => e.code,
        Err(other) => other.to_string(),
        Ok(_) => "ok".into(),
    }
}

fn assist_code<T>(result: Result<T, AssistFailure>) -> String {
    match result {
        Err(AssistFailure::Assist(e)) => e.code,
        Err(other) => other.to_string(),
        Ok(_) => "ok".into(),
    }
}

#[tokio::test]
async fn a_closed_idea_gets_no_paid_turn() {
    let _guard = common::init().await;
    let (pid, id, record) = setup().await;
    let s = database::session();
    // the chat was opened while the idea was still open
    let chat_row = chat::scope_chat(&s, "idea", &id, BY, false).await.expect("chat");
    for closed in ["shipped", "archived", "merged"] {
        stage(&id, closed).await;
        let s = database::session();
        assert_eq!(idea_code(ideas::advise(&s, &id, BY).await), "idea_closed", "{closed}");
        assert_eq!(idea_code(ideas::shape(&s, &id, "problem", None, &[], BY).await), "idea_closed", "{closed}");
        assert_eq!(idea_code(ideas::prepare_ticket(&s, &id, BY).await), "idea_closed", "{closed}");
        let sent = chat::send(&s, &chat_row.id, BY, "hi", SendOpts::default()).await;
        assert_eq!(assist_code(sent), "idea_closed", "{closed}");
        assert_eq!(assist_code(editor::start(&s, &pid, &draft_body(&id), BY).await), "idea_closed", "{closed}");
    }
    assert_eq!(runs(&record), 0);
}

#[tokio::test]
async fn somebody_outside_the_project_cannot_chat_or_draft_on_its_idea() {
    let _guard = common::init().await;
    let (pid, id, record) = setup().await;
    let s = database::session();
    // not even an empty chat
    assert_eq!(assist_code(chat::scope_chat(&s, "idea", &id, OUTSIDER, false).await), "not_member");
    // a chat opened by a member takes nothing more once they are off the project
    let chat_row = chat::scope_chat(&s, "idea", &id, BY, false).await.expect("chat");
    move_to_others_project(&id).await;
    let s = database::session();
    let sent = chat::send(&s, &chat_row.id, BY, "hi", SendOpts::default()).await;
    assert_eq!(assist_code(sent), "not_member");
    assert_eq!(assist_code(editor::start(&s, &pid, &draft_body(&id), OUTSIDER).await), "not_member");
    assert_eq!(runs(&record), 0);
}

#[tokio::test]
async fn requests_made_at_once_cannot_all_pass_a_cap_one_of_them_fits_in() {
    let _guard = common::init().await;
    let (pid, id, record) = setup().await;
    let answer = json!({"problem": "p"}).to_string();
    common::fake(&[
        ("FAKE_CLAUDE_PROMPTS", &record),
        ("FAKE_CLAUDE_ASSISTANT_JSON", &answer),
        ("FAKE_CLAUDE_ASSISTANT_WAIT", "2"),
    ]);
    let s = database::session();
    let mut settings = Map::new();
    settings.insert("daily_cap".into(), json!(0.01));
    ideas::update_settings(&s, Some(&pid), &settings).await.expect("cap");
    s.commit().await.expect("commit");
    let ask = || async {
        let s = database::session();
        idea_code(ideas::shape(&s, &id, "problem", None, &[], BY).await)
    };
    let (a, b, c, d) = tokio::join!(ask(), ask(), ask(), ask());
    let mut codes = [a, b, c, d];
    codes.sort();
    assert_eq!(codes, ["cap", "cap", "cap", "ok"]);
    assert_eq!(runs(&record), 1);
}
