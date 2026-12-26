//! The Idea Space's AI helpers on the assistant engine (AI v2 stage 7): status and switches, triage advice, Shape, Ask,
//! Prepare a ticket and the digest are turns of the Idea assistant with a skill; the ideas are given to it
//! (`server/tests/test_idea_ai_v2.py`).
//!
//! The Python tests go through the routes of `api/idea_ai.py`, which a later task ports. Here the calls are the
//! service functions the routes make, with the same names; what a test asserts about a route alone (a status code,
//! the per-idea `errors` and `none` lists of `POST /advice`, a path that answers `{stopped: false}`) waits with the
//! routes and is named in a comment where it was left out.

// Unix only: it starts shell scripts, makes files executable or links them (Windows CI only compiles the tests).
#![cfg(unix)]

mod common;

use kb_assist::assistant::{idea_digest, ideas};
use kb_db::database;
use kb_db::entities::{idea_assumption, idea_ticket, member, ticket};
use kb_db::sea_orm::{ActiveModelTrait, EntityTrait, Set};
use serde_json::{Map, Value, json};

const BY: &str = "An Nguyen";

/// `_ideas(env, monkeypatch, answers)`: a project with a team and two ideas, and the answers of the stand-in CLI per
/// skill. Returns the project's id and the two ideas' ids.
async fn ideas_in_project(answers: Value) -> (String, String, String) {
    // Python's tests each have a database of their own: what the other tests of this file spent is not today's here
    common::clear::<kb_db::entities::ai_usage::Entity>().await;
    let (pid, _an) = common::project().await;
    common::team_of(&pid, "Claude Code · Backend", json!({})).await;
    let s = database::session();
    let mut ids = Vec::new();
    for (title, description) in [("Dark mode", "People ask for it."), ("Night theme", "")] {
        let mut row = idea_ticket::new();
        row.id = Set(format!("IDEA-{}", &kb_base::time::uuid4_hex()[..8]));
        row.project_id = Set(Some(pid.clone()));
        row.title = Set(title.to_string());
        row.description = Set(description.to_string());
        ids.push(row.insert(&s).await.expect("idea").id);
    }
    s.commit().await.expect("commit");
    common::fake(&[("FAKE_CLAUDE_ASSISTANT_BY_SKILL", &answers.to_string())]);
    (pid, ids.remove(0), ids.remove(0))
}

fn map(value: Value) -> Map<String, Value> {
    value.as_object().cloned().expect("an object")
}

#[tokio::test]
async fn test_status_and_switches() {
    let _guard = common::init().await;
    let (pid, _a, _b) = ideas_in_project(json!({})).await;
    let s = database::session();
    let st = ideas::status(&s, Some(&pid)).await.expect("status");
    assert!(st["state"] == "on" && st["settings"]["enabled"] == true && st["cap"] == 1.0 && st["limited"] == false);
    ideas::update_settings(&s, Some(&pid), &map(json!({"enabled": false}))).await.expect("off");
    assert_eq!(ideas::status(&s, Some(&pid)).await.expect("status")["state"], "off");
    // `POST /ask` answers 409 with the code of this error
    let err = ideas::ask(&s, "What next?", Some(&pid), "project", BY).await.expect_err("off");
    match err {
        ideas::Error::Idea(e) => assert_eq!(e.code, "off"),
        other => panic!("{other}"),
    }
    assert_eq!(ideas::status(&s, None).await.expect("status")["limited"], true);
}

#[tokio::test]
async fn advice_from_a_signed_out_cli_says_so_by_its_code() {
    let _guard = common::init().await;
    let (_pid, a, _b) = ideas_in_project(json!({})).await;
    common::fake(&[("FAKE_CLAUDE_MODE", "run_logged_out")]);
    let s = database::session();
    match ideas::advise(&s, &a, BY).await.expect_err("signed out") {
        ideas::Error::Idea(e) => {
            assert_eq!(e.code, "signed_out", "{}", e.message);
            assert!(e.message.starts_with("Claude Code is signed out."), "{}", e.message);
        }
        other => panic!("{other}"),
    }
}

#[tokio::test]
async fn test_triage_advice() {
    let _guard = common::init().await;
    let (_pid, a, b) = ideas_in_project(json!({})).await;
    let record = common::record_file();
    let merge = json!({"action": "merge", "reason": "Same as Dark mode.", "confidence": "high", "target_id": a});
    common::fake(&[("FAKE_CLAUDE_PROMPTS", &record), ("FAKE_CLAUDE_ASSISTANT_JSON", &merge.to_string())]);
    let s = database::session();
    // `POST /advice` with `["nope"]` lists `{idea_id, code: "not_found", message}` in `errors`
    let err = ideas::advise(&s, "nope", BY).await.expect_err("no such idea");
    match err {
        ideas::Error::Idea(e) => assert_eq!((e.code.as_str(), e.message.as_str()), ("not_found", "Idea not found.")),
        other => panic!("{other}"),
    }
    let advice = ideas::advise(&s, &b, BY).await.expect("advise").expect("advice");
    let listed = ideas::advice_for(&s, std::slice::from_ref(&b), false, BY).await.expect("advice");
    let adv = &listed[0];
    assert!(
        advice.action == "merge"
            && adv["action"] == "merge"
            && adv["target_id"] == a.as_str()
            && adv["target_title"] == "Dark mode"
            && adv["stale"] == false
    );
    let prompts = common::prompts(&record);
    let prompt = prompts.last().expect("a recorded turn")["prompt"].as_str().expect("prompt");
    assert!(
        prompt.contains("kanban-assistant:idea-triage")
            && prompt.contains("Night theme")
            && prompt.contains("Dark mode")
    );
    let unsure = json!({"action": "none", "reason": "Not sure.", "confidence": "low"});
    common::fake(&[("FAKE_CLAUDE_PROMPTS", &record), ("FAKE_CLAUDE_ASSISTANT_JSON", &unsure.to_string())]);
    // an answer of "none" is `none` in the route's reply and no advice for the person
    assert!(ideas::advise(&s, &a, BY).await.expect("advise").is_none());
    let all = ideas::advice_for(&s, &[a.clone(), b.clone()], true, BY).await.expect("advice");
    let mut actions: Vec<&str> = all.iter().map(|x| x["action"].as_str().expect("action")).collect();
    actions.sort_unstable();
    assert_eq!(actions, ["merge", "none"]);
    let done = ideas::set_advice_state(&s, adv["id"].as_str().expect("id"), "accepted").await.expect("state");
    assert_eq!((done.id.as_str(), done.state.as_str()), (adv["id"].as_str().expect("id"), "accepted"));
    assert!(ideas::advice_for(&s, std::slice::from_ref(&b), false, BY).await.expect("advice").is_empty());
}

#[tokio::test]
async fn advice_for_an_idea_that_moved_while_the_ai_was_reading_it_is_not_kept() {
    let _guard = common::init().await;
    let (_pid, a, b) = ideas_in_project(json!({})).await;
    let (other, _) = common::project().await;
    let keep = json!({"action": "keep", "reason": "Clear.", "confidence": "high"}).to_string();
    common::fake(&[("FAKE_CLAUDE_ASSISTANT_JSON", &keep), ("FAKE_CLAUDE_ASSISTANT_WAIT", "2")]);
    let s = database::session();
    let move_it = async {
        tokio::time::sleep(std::time::Duration::from_millis(700)).await;
        let s = database::session();
        let row = idea_ticket::Entity::find_by_id(&a).one(&s).await.expect("read").expect("the idea");
        let mut row = kb_db::edit(row);
        row.project_id = Set(Some(other.clone()));
        row.update(&s).await.expect("move");
        s.commit().await.expect("commit");
    };
    let (asked, ()) = tokio::join!(ideas::advise(&s, &a, BY), move_it);
    match asked.expect_err("the idea moved") {
        ideas::Error::Idea(e) => assert_eq!(e.code, "moved"),
        other => panic!("{other}"),
    }
    assert!(ideas::advice_for(&s, std::slice::from_ref(&a), true, BY).await.expect("advice").is_empty());
    // one that stayed gets its advice
    assert!(ideas::advise(&s, &b, BY).await.expect("advise").is_some());
}

#[tokio::test]
async fn test_shape_ask_prepare_and_digest() {
    let _guard = common::init().await;
    let (pid, a, _b) = ideas_in_project(json!({
        "idea-shape": {"assumptions": [{"text": "People work at night", "impact": "high", "cheapest_test": "Ask five users"}]},
        "idea-ask": {"answer": "Test Dark mode first.", "sources": [{"id": "IDEA_A"}], "actions": []},
        "idea-prepare-ticket": {"title": "Add a dark theme", "description": "Do it.", "acceptance_criteria": ["Toggle in settings"], "sub_tickets": []},
    }))
    .await;
    let s = database::session();
    let shaped = ideas::shape(&s, &a, "assumptions", None, &[], BY).await.expect("shape");
    assert!(
        shaped["kind"] == "assumptions"
            && shaped["ai"] == true
            && shaped["member"] == "Idea AI"
            && shaped["assumptions"][0]["impact"] == "high"
    );
    // `POST /shape` answers 400 for an `ask` with no question and 404 for an idea that is not there
    assert!(matches!(ideas::shape(&s, &a, "ask", None, &[], BY).await, Err(ideas::Error::Value(_))));
    match ideas::shape(&s, "nope", "problem", None, &[], BY).await {
        Err(ideas::Error::Idea(e)) => assert_eq!(e.code, "not_found"),
        other => panic!("{other:?}"),
    }
    assert!(!ideas::stop_shape("req-12345678"));
    let asked = ideas::ask(&s, "What should we test next?", Some(&pid), "project", BY).await.expect("ask");
    assert!(asked["answer"] == "Test Dark mode first." && asked["ideas_read"] == 2 && asked["sources"] == json!([]));
    let prepared = ideas::prepare_ticket(&s, &a, BY).await.expect("prepare");
    assert!(
        prepared["title"] == "Add a dark theme"
            && prepared["acceptance_criteria"] == json!(["Toggle in settings"])
            && prepared["cost"] == 0.02
    );
    assert!(idea_digest::latest_digest(&s, Some(&pid)).await.expect("digest").is_none());
    let d = idea_digest::groom(&s, Some(&pid), BY).await.expect("groom");
    let out = idea_digest::digest_out(&d);
    assert!(
        out["text"] == "**Weekly digest** · read 2 ideas\n\n- Nothing needs attention this week."
            && out["ideas_read"] == 2
            && out["items"] == json!([])
    );
    let latest = idea_digest::latest_digest(&s, Some(&pid)).await.expect("digest").expect("a digest");
    assert_eq!(latest.id, d.id);
    assert_eq!(ideas::status(&s, Some(&pid)).await.expect("status")["spent_today"], 0.06);
}

/// The rows of one idea's open advice as `person` sees them.
async fn advice_of(idea: &str, person: &str) -> Vec<Value> {
    let s = database::session();
    ideas::advice_for(&s, &[idea.to_string()], true, person).await.expect("advice")
}

async fn assumption(idea: &str, text: &str, status: &str, position: i32) -> String {
    let s = database::session();
    let mut row = idea_assumption::new();
    row.idea_id = Set(idea.to_string());
    row.text = Set(text.to_string());
    row.impact = Set("high".to_string());
    row.status = Set(status.to_string());
    row.position = Set(position);
    let row = row.insert(&s).await.expect("assumption");
    s.commit().await.expect("commit");
    row.id
}

#[tokio::test]
async fn advice_keeps_its_reasons_what_it_read_and_the_target() {
    let _guard = common::init().await;
    let (_pid, a, b) = ideas_in_project(json!({})).await;
    let merge = json!({"action": "merge", "reason": "Same goal.", "confidence": "high", "target_id": a,
        "reasons": ["Same goal.", " ", "Same source.", "x".repeat(300), "A fourth."]});
    common::fake(&[("FAKE_CLAUDE_ASSISTANT_JSON", &merge.to_string())]);
    ideas::advise(&database::session(), &b, BY).await.expect("advise").expect("advice");
    let adv = advice_of(&b, BY).await.remove(0);
    // a long reason is cut and says so
    assert_eq!(adv["reasons"], json!(["Same goal.", "Same source.", format!("{}…", "x".repeat(199))]));
    assert_eq!((adv["ideas_read"].as_u64(), adv["docs_read"].as_u64()), (Some(2), Some(0)));
    assert_eq!((adv["target_stage"].as_str(), adv["target_votes"].as_u64()), (Some("inbox"), Some(0)));
    assert_eq!(adv["stale"], false);
    // the target left the open ideas: there is nothing to merge into any more
    let s = database::session();
    let row = idea_ticket::Entity::find_by_id(&a).one(&s).await.expect("read").expect("the idea");
    let mut row = kb_db::edit(row);
    row.stage = Set("archived".to_string());
    row.update(&s).await.expect("archive");
    s.commit().await.expect("commit");
    let after = advice_of(&b, BY).await.remove(0);
    assert_eq!((after["stale"].as_bool(), after["target_gone"].as_bool()), (Some(true), Some(true)));
}

#[tokio::test]
async fn reasons_made_from_a_doc_are_not_shown_to_a_person_who_cannot_read_it() {
    let _guard = common::init().await;
    let (pid, a, _b) = ideas_in_project(json!({})).await;
    let s = database::session();
    let page = kb_docs::docs::create_page(&s, &pid, "Dark mode", None, "blank", Some("Dark mode people ask for it."))
        .await
        .expect("page");
    s.commit().await.expect("commit");
    let park = json!({"action": "park", "reason": "The page covers it.", "confidence": "high",
        "reasons": ["The Doc says so."]});
    let record = common::record_file();
    common::fake(&[("FAKE_CLAUDE_PROMPTS", &record), ("FAKE_CLAUDE_ASSISTANT_JSON", &park.to_string())]);
    ideas::advise(&database::session(), &a, BY).await.expect("advise").expect("advice");
    let prompt = common::prompts(&record).pop().expect("a turn")["prompt"].as_str().expect("prompt").to_string();
    assert!(prompt.contains(page["id"].as_str().expect("id")), "the page was not given to the turn: {prompt}");
    let member = advice_of(&a, BY).await.remove(0);
    assert_eq!((member["docs_read"].as_u64(), member["reasons"].clone()), (Some(1), json!(["The Doc says so."])));
    let outsider = advice_of(&a, "A Stranger").await.remove(0);
    assert_eq!((outsider["reason"].as_str(), outsider["reasons"].clone()), (Some(""), json!([])));
    assert_eq!((outsider["action"].as_str(), outsider["hidden"].as_bool()), (Some("park"), Some(true)));
}

#[tokio::test]
async fn reasons_made_from_a_ticket_are_not_shown_to_a_person_outside_its_project() {
    let _guard = common::init().await;
    let (pid, a, _b) = ideas_in_project(json!({})).await;
    let made = common::ticket(&pid, "Dark mode", "backlog").await;
    let park = json!({"action": "park", "reason": "A ticket covers it.", "confidence": "high",
        "reasons": ["The ticket says so."]});
    let record = common::record_file();
    common::fake(&[("FAKE_CLAUDE_PROMPTS", &record), ("FAKE_CLAUDE_ASSISTANT_JSON", &park.to_string())]);
    ideas::advise(&database::session(), &a, "An Nguyen").await.expect("advise").expect("advice");
    let prompt = common::prompts(&record).pop().expect("a turn")["prompt"].as_str().expect("prompt").to_string();
    assert!(prompt.contains(&made.id), "the ticket was not given to the turn: {prompt}");
    let member = advice_of(&a, "An Nguyen").await.remove(0);
    assert_eq!(member["reasons"], json!(["The ticket says so."]));
    assert_eq!(member.get("hidden"), None);
    let outsider = advice_of(&a, "A Stranger").await.remove(0);
    assert_eq!((outsider["reason"].as_str(), outsider["reasons"].clone()), (Some(""), json!([])));
    assert_eq!(outsider["hidden"], true);

    // deleting the ticket hides them from nobody who could read it before
    let s = database::session();
    ticket::Entity::delete_by_id(made.id.as_str()).exec(&s).await.expect("delete");
    s.commit().await.expect("commit");
    let member = advice_of(&a, "An Nguyen").await.remove(0);
    assert_eq!(member["reasons"], json!(["The ticket says so."]));
    assert_eq!(advice_of(&a, "A Stranger").await.remove(0)["hidden"], true);
}

#[tokio::test]
async fn an_ask_answer_that_is_not_the_json_asked_for_is_refused_and_never_passed_on() {
    let _guard = common::init().await;
    let (pid, _a, _b) = ideas_in_project(json!({})).await;
    for (name, value) in [
        ("FAKE_CLAUDE_ASSISTANT_TEXT", "Sorry, I cannot do that.".to_string()),
        ("FAKE_CLAUDE_ASSISTANT_JSON", json!({"foo": 1}).to_string()),
        ("FAKE_CLAUDE_ASSISTANT_JSON", json!({"answer": "  "}).to_string()),
        ("FAKE_CLAUDE_ASSISTANT_JSON", json!({"answer": {"text": "x"}}).to_string()),
    ] {
        common::fake(&[(name, &value)]);
        let s = database::session();
        match ideas::ask(&s, "What next?", Some(&pid), "project", BY).await {
            Err(ideas::Error::Idea(e)) => assert_eq!(e.code, "bad_answer", "{value}"),
            other => panic!("{value}: {other:?}"),
        }
    }
}

#[tokio::test]
async fn ask_gets_the_open_assumptions_and_offers_only_what_a_button_can_do() {
    let _guard = common::init().await;
    let (pid, a, b) = ideas_in_project(json!({})).await;
    let open = assumption(&a, "The price table can be kept up to date", "untested", 0).await;
    let done = assumption(&a, "Already proven", "validated", 1).await;
    let tested = assumption(&b, "People choose by price", "testing", 0).await;
    let test = common::ticket(&pid, "Test: People choose by price", "in-progress").await;
    let s = database::session();
    let row = idea_assumption::Entity::find_by_id(&tested).one(&s).await.expect("read").expect("assumption");
    let mut row = kb_db::edit(row);
    row.test_ticket_id = Set(Some(test.id.clone()));
    row.update(&s).await.expect("link");
    s.commit().await.expect("commit");
    let answer = json!({
        "answer": "Test the price table next.",
        "sources": [{"id": a, "title": "<img onerror=x>"}, {"id": test.id}, {"id": "KAN-9999"}, {"id": "javascript:x"}],
        "actions": [
            {"kind": "create_test_ticket", "assumption_id": done},
            {"kind": "create_test_ticket", "assumption_id": tested},
            {"kind": "create_test_ticket", "assumption_id": "nope"},
            {"kind": "delete", "idea_id": a},
            {"kind": "merge", "idea_ids": [b]},
            {"kind": "create_test_ticket", "assumption_id": open},
        ],
    });
    let record = common::record_file();
    common::fake(&[("FAKE_CLAUDE_PROMPTS", &record), ("FAKE_CLAUDE_ASSISTANT_JSON", &answer.to_string())]);
    let out =
        ideas::ask(&database::session(), "What should we test next?", Some(&pid), "project", BY).await.expect("ask");
    let prompt = common::prompts(&record).pop().expect("a turn")["prompt"].as_str().expect("prompt").to_string();
    assert!(prompt.contains("The price table can be kept up to date") && prompt.contains(&test.id));
    assert!(!prompt.contains("Already proven"), "a validated assumption is not open");
    assert_eq!((out["ideas_read"].as_u64(), out["assumptions_read"].as_u64()), (Some(2), Some(2)));
    assert_eq!(
        out["sources"],
        json!([
            {"kind": "idea", "id": a, "title": "Dark mode", "stage": "inbox"},
            {"kind": "ticket", "id": test.id, "title": "Test: People choose by price", "status": "in-progress"},
        ])
    );
    assert_eq!(
        out["actions"],
        json!([
            {"kind": "create_test_ticket", "idea_id": a, "idea_title": "Dark mode", "assumption_id": open,
             "assumption_text": "The price table can be kept up to date"},
            {"kind": "open_idea", "idea_id": a, "idea_title": "Dark mode", "title": null},
            {"kind": "open_idea", "idea_id": b, "idea_title": "Night theme", "title": null},
        ])
    );
    // somebody who may not change the idea gets no button that would
    let viewer = ideas::ask(&database::session(), "And now?", Some(&pid), "project", "A Stranger").await.expect("ask");
    let kinds: Vec<&Value> = viewer["actions"].as_array().expect("actions").iter().map(|x| &x["kind"]).collect();
    assert_eq!(kinds, [&json!("open_idea"), &json!("open_idea")]);
}

#[tokio::test]
async fn a_ticket_of_a_project_the_person_is_not_in_does_not_reach_the_ai() {
    let _guard = common::init().await;
    let (pid, _a, _b) = ideas_in_project(json!({})).await;
    let (other, _) = common::project().await;
    let s = database::session();
    let mut own = member::new();
    own.project_id = Set(pid.clone());
    own.name = Set("Vy Ngo".into());
    own.color = Set("#3B82F6".into());
    own.insert(&s).await.expect("member");
    s.commit().await.expect("commit");
    common::ticket(&other, "Zebra telemetry secret", "backlog").await;
    let answer = json!({"answer": "Nothing."});
    let record = common::record_file();
    common::fake(&[("FAKE_CLAUDE_PROMPTS", &record), ("FAKE_CLAUDE_ASSISTANT_JSON", &answer.to_string())]);
    for (person, sees) in [("Vy Ngo", false), ("An Nguyen", true)] {
        ideas::ask(&database::session(), "zebra telemetry secret", None, "all", person).await.expect("ask");
        let prompt = common::prompts(&record).pop().expect("a turn")["prompt"].as_str().expect("prompt").to_string();
        assert_eq!(prompt.matches("Zebra telemetry secret").count() > 0, sees, "{person}: {prompt}");
    }
}

#[tokio::test]
async fn ask_is_given_the_docs_the_ideas_came_from_and_may_name_them() {
    let _guard = common::init().await;
    let (pid, a, _b) = ideas_in_project(json!({})).await;
    let s = database::session();
    let page = kb_docs::docs::create_page(&s, &pid, "AI limits", None, "blank", Some("Runs stop at the cap."))
        .await
        .expect("page");
    let id = page["id"].as_str().expect("id").to_string();
    let row = idea_ticket::Entity::find_by_id(&a).one(&s).await.expect("read").expect("the idea");
    let mut row = kb_db::edit(row);
    row.source = Set("doc".to_string());
    row.source_ref = Set(json!({"kind": "doc", "id": id}).to_string());
    row.update(&s).await.expect("source");
    s.commit().await.expect("commit");
    let answer = json!({"answer": "See the page.", "sources": [{"id": id}]});
    common::fake(&[("FAKE_CLAUDE_ASSISTANT_JSON", &answer.to_string())]);
    let out = ideas::ask(&database::session(), "What next?", Some(&pid), "project", BY).await.expect("ask");
    assert_eq!(out["sources"], json!([{"kind": "doc", "id": id, "title": "AI limits"}]));
    // somebody who may not read the Docs of the project is not given the page, so no source can name it
    let out = ideas::ask(&database::session(), "What next?", Some(&pid), "project", "A Stranger").await.expect("ask");
    assert_eq!(out["sources"], json!([]));
}
