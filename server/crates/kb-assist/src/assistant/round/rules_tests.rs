//! A table of boards: for each kind one that is found and one just below its limit that is not.

use std::collections::HashMap;

use chrono::{DateTime, Duration, FixedOffset, Utc};
use kb_db::entities::{ai_question, member, ticket};
use kb_db::sea_orm::{ActiveValue, TryIntoModel};
use serde_json::json;

use super::{Facts, Finding, Run, find};
use crate::assistant::round::config::Config;

/// Monday noon.
const NOW: &str = "2027-01-04T12:00:00+00:00";

fn now() -> DateTime<FixedOffset> {
    DateTime::parse_from_rfc3339(NOW).expect("now")
}

/// An ISO time `hours` hours and `minutes` minutes before now.
fn ago(hours: i64, minutes: i64) -> String {
    (now() - Duration::hours(hours) - Duration::minutes(minutes)).to_rfc3339()
}

fn ticket(id: &str, set: impl FnOnce(&mut ticket::Model)) -> ticket::Model {
    let mut row = ticket::new();
    row.id = ActiveValue::Set(id.to_string());
    row.project_id = ActiveValue::Set("p".to_string());
    row.title = ActiveValue::Set(format!("Title of {id}"));
    row.created_at = ActiveValue::Set(ago(1, 0));
    row.updated_at = ActiveValue::Set(ago(1, 0));
    let mut model: ticket::Model = row.try_into_model().expect("ticket");
    set(&mut model);
    model
}

/// A ticket in progress that nothing happened to for `hours`.
fn idle(id: &str, hours: i64, assignee: Option<&str>) -> ticket::Model {
    ticket(id, |t| {
        t.status = "in-progress".to_string();
        t.created_at = ago(hours, 0);
        t.updated_at = ago(hours, 0);
        t.assignee = assignee.map(str::to_string);
    })
}

fn facts(tickets: Vec<ticket::Model>) -> Facts {
    let mut members = HashMap::new();
    for (id, name, kind) in [("ha", "Ha My", "human"), ("docs", "Docs", "ai")] {
        let mut row = member::new();
        row.id = ActiveValue::Set(id.to_string());
        row.project_id = ActiveValue::Set("p".to_string());
        row.name = ActiveValue::Set(name.to_string());
        row.kind = ActiveValue::Set(kind.to_string());
        row.color = ActiveValue::Set("#000000".to_string());
        members.insert(id.to_string(), row.try_into_model().expect("member"));
    }
    Facts { tickets, members, ..Facts::default() }
}

fn config() -> Config {
    Config::from_map(&super::super::config::defaults())
}

/// (kind, ticket, score) of what is found, in order.
fn found(facts: &Facts) -> Vec<(&'static str, String, i64)> {
    find(facts, &config(), &now())
        .into_iter()
        .map(|f| (f.kind, f.ticket_id.unwrap_or_default(), f.score as i64))
        .collect()
}

fn of_kind(facts: &Facts, kind: &str) -> Vec<Finding> {
    find(facts, &config(), &now()).into_iter().filter(|f| f.kind == kind).collect()
}

fn question(id: &str, ticket_id: Option<&str>, asked: String, asker: &str) -> ai_question::Model {
    let mut row = ai_question::new();
    row.id = ActiveValue::Set(id.to_string());
    row.project_id = ActiveValue::Set("p".to_string());
    row.ticket_id = ActiveValue::Set(ticket_id.map(str::to_string));
    row.asker = ActiveValue::Set(asker.to_string());
    row.level = ActiveValue::Set("can_wait".to_string());
    row.text = ActiveValue::Set("Which version?".to_string());
    row.asked_at = ActiveValue::Set(asked);
    row.delivered_at = ActiveValue::Set(None);
    row.try_into_model().expect("question")
}

const TEAM: &str = r#"{"kind":"team","team":"Docs"}"#;

#[test]
fn stuck_after_three_days_without_activity() {
    let below = facts(vec![idle("T-1", 71, Some("ha"))]);
    assert_eq!(found(&below), []);
    let at = facts(vec![idle("T-1", 72, Some("ha"))]);
    assert_eq!(found(&at), [("stuck", "T-1".to_string(), 50)]);
    assert_eq!(of_kind(&at, "stuck")[0].detail, "Ha My has it. Nothing happened for 3 days.");
    for (days, score) in [(5, 60), (20, 90)] {
        assert_eq!(found(&facts(vec![idle("T-1", days * 24, None)]))[0].2, score);
    }
}

#[test]
fn a_comment_ends_stuck_unless_board_ai_wrote_it() {
    let comment = |author: &str| {
        let mut t = idle("T-1", 100, Some("ha"));
        t.comments = json!([{"author": author, "at": ago(2, 0), "text": "?"}]).to_string();
        t.activity_log = json!([{"field": "priority", "actor": author, "at": ago(2, 0)}]).to_string();
        t.updated_at = ago(2, 0);
        facts(vec![t])
    };
    assert_eq!(found(&comment("Board AI")), [("stuck", "T-1".to_string(), 55)]);
    assert_eq!(found(&comment("Ha My")), []);
}

#[test]
fn asking_a_team_and_hearing_nothing_are_not_activity() {
    for (what, by) in [("asked", "Ha My"), ("no_answer", "Board AI")] {
        let mut t = idle("T-1", 100, Some("ha"));
        t.activity_log = json!([{"field": "checkin", "actor": by, "at": ago(2, 0), "to": what}]).to_string();
        t.updated_at = ago(2, 0);
        assert_eq!(found(&facts(vec![t])), [("stuck", "T-1".to_string(), 55)], "{what}");
    }
}

#[test]
fn a_step_of_a_run_is_activity() {
    let mut board = facts(vec![idle("T-1", 100, Some("ha"))]);
    let last = DateTime::parse_from_rfc3339(&ago(20, 0)).ok().map(|at| at.with_timezone(&Utc));
    board.runs.push(Run { ticket_id: "T-1".into(), state: "finished".into(), last, ended: None });
    assert_eq!(found(&board), []);
}

#[test]
fn wip_counts_for_each_person_or_team() {
    let many = |n: usize, who: &str| facts((0..n).map(|i| idle(&format!("T-{i}"), 1, Some(who))).collect());
    assert_eq!(found(&many(3, "ha")), []);
    assert_eq!(found(&many(4, "ha")), [("wip", String::new(), 40)]);
    assert_eq!(found(&many(5, "docs")), [("wip", String::new(), 50)]);
    let wip = &of_kind(&many(4, "ha"), "wip")[0];
    assert_eq!(wip.title, "Ha My has 4 tickets in progress");
    assert_eq!(wip.detail, "More than 3 at once.");
    assert_eq!(wip.subject, "ha");
}

fn chain_of(n: usize, done: Option<usize>) -> Facts {
    facts(
        (1..=n)
            .map(|i| {
                ticket(&format!("T-{i}"), |t| {
                    if i < n {
                        t.blocks = json!([format!("T-{}", i + 1)]).to_string();
                    }
                    if done == Some(i) {
                        t.status = "done".to_string();
                    }
                })
            })
            .collect(),
    )
}

#[test]
fn a_chain_of_three_is_named_at_its_first_ticket() {
    assert_eq!(found(&chain_of(2, None)), []);
    assert_eq!(found(&chain_of(3, Some(2))), []);
    assert_eq!(found(&chain_of(3, None)), [("chain", "T-1".to_string(), 75)]);
    assert_eq!(of_kind(&chain_of(3, None), "chain")[0].detail, "T-2 waits for it, and T-3 waits for that one.");
    assert_eq!(found(&chain_of(4, None))[0].2, 80);
    assert_eq!(found(&chain_of(10, None))[0].2, 100);
}

#[test]
fn tickets_that_wait_for_each_other_are_named_once() {
    let circle_of = |n: usize| {
        let mut facts = chain_of(n, None);
        facts.tickets[n - 1].blocks = json!(["T-1"]).to_string();
        facts
    };
    // two that block each other are no three in a row
    assert_eq!(found(&circle_of(2)), []);
    assert_eq!(found(&circle_of(3)), [("chain", "T-1".to_string(), 75)]);
    let detail = "4 tickets wait for each other in a circle, so none of them can start.";
    assert_eq!(of_kind(&circle_of(4), "chain")[0].detail, detail);
    // one that waits behind the circle does not get a second finding
    let mut tail = circle_of(3);
    tail.tickets[2].blocks = json!(["T-1", "T-4"]).to_string();
    tail.tickets.push(ticket("T-4", |_| {}));
    assert_eq!(found(&tail), [("chain", "T-1".to_string(), 75)]);
}

#[test]
fn unassigned_is_urgent_work_nobody_has() {
    let one = |priority: &str, status: &str, assignee: Option<&str>| {
        facts(vec![ticket("T-1", |t| {
            t.priority = priority.to_string();
            t.status = status.to_string();
            t.assignee = assignee.map(str::to_string);
        })])
    };
    assert_eq!(found(&one("critical", "todo", None)), [("unassigned", "T-1".to_string(), 55)]);
    assert_eq!(found(&one("high", "in-progress", None)), [("unassigned", "T-1".to_string(), 55)]);
    assert_eq!(found(&one("medium", "todo", None)), []);
    assert_eq!(found(&one("high", "backlog", None)), []);
    assert_eq!(found(&one("high", "todo", Some("ha"))), []);
    assert_eq!(of_kind(&one("high", "todo", None), "unassigned")[0].detail, "High priority, and nobody has it.");
}

#[test]
fn at_risk_is_due_in_two_days_and_not_started_or_late() {
    let one = |due: &str, status: &str| {
        facts(vec![ticket("T-1", |t| {
            t.due_date = Some(due.to_string());
            t.status = status.to_string();
        })])
    };
    assert_eq!(found(&one("2027-01-06", "todo")), [("at_risk", "T-1".to_string(), 70)]);
    assert_eq!(found(&one("2027-01-07", "todo")), []);
    assert_eq!(found(&one("2027-01-06", "in-progress")), []);
    assert_eq!(found(&one("2027-01-03", "in-progress")), [("at_risk", "T-1".to_string(), 85)]);
    assert_eq!(found(&one("2027-01-03", "done")), []);
    assert_eq!(of_kind(&one("2027-01-06", "todo"), "at_risk")[0].detail, "Due on Wednesday, not started.");
}

#[test]
fn priority_is_a_higher_ticket_waiting_for_a_lower_one() {
    let pair = |first: &str| {
        facts(vec![
            ticket("T-1", |t| t.priority = first.to_string()),
            ticket("T-2", |t| {
                t.priority = "high".to_string();
                t.status = "backlog".to_string();
                t.blocked_by = json!(["T-1"]).to_string();
            }),
        ])
    };
    assert_eq!(found(&pair("high")), []);
    assert_eq!(found(&pair("medium")), [("priority", "T-2".to_string(), 45)]);
    assert_eq!(of_kind(&pair("medium"), "priority")[0].detail, "It is High and waits for T-1, which is Medium.");
}

#[test]
fn ended_is_a_run_that_stopped_an_hour_ago_and_nothing_followed() {
    let board = |ended_ago: String, state: &str| {
        let mut board = facts(vec![idle("T-1", 5, Some("docs"))]);
        let ended = DateTime::parse_from_rfc3339(&ended_ago).ok().map(|at| at.with_timezone(&Utc));
        board.runs.push(Run { ticket_id: "T-1".into(), state: state.into(), last: ended, ended });
        board
    };
    assert_eq!(found(&board(ago(0, 59), "finished")), []);
    assert_eq!(found(&board(ago(1, 1), "failed")), [("ended", "T-1".to_string(), 65)]);
    // the sentence says how long ago, in whole hours
    let said = |ended_ago: String| of_kind(&board(ended_ago, "finished"), "ended")[0].detail.clone();
    assert_eq!(said(ago(1, 1)), "The Docs team’s last run ended 1 hour ago, and it is still in progress.");
    assert_eq!(said(ago(3, 20)), "The Docs team’s last run ended 3 hours ago, and it is still in progress.");
    // a run that goes on, a question of the run, and somebody's later comment
    assert_eq!(found(&board(ago(1, 1), "needs_input")), []);
    let mut asked = board(ago(1, 1), "finished");
    asked.questions.push(question("q", Some("T-1"), ago(1, 0), TEAM));
    assert_eq!(found(&asked), []);
    let mut answered = board(ago(3, 0), "finished");
    answered.tickets[0].comments = json!([{"author": "Ha My", "at": ago(2, 0)}]).to_string();
    assert_eq!(found(&answered), []);
}

#[test]
fn question_is_open_for_more_than_four_hours() {
    let board = |asked: String, asker: &str| {
        let mut board = facts(vec![ticket("T-1", |_| {})]);
        board.questions.push(question("q", Some("T-1"), asked, asker));
        board
    };
    assert_eq!(found(&board(ago(3, 59), TEAM)), []);
    assert_eq!(found(&board(ago(4, 1), TEAM)), [("question", "T-1".to_string(), 75)]);
    let detail = of_kind(&board(ago(5, 1), TEAM), "question")[0].detail.clone();
    assert_eq!(detail, "A question of the Docs team is open for 5 hours.");
    assert_eq!(found(&board(ago(5, 0), r#"{"kind":"board"}"#)), []);
}

#[test]
fn no_criteria_is_work_a_team_has_with_nothing_to_check() {
    let one = |assignee: &str, criteria: &str| {
        facts(vec![ticket("T-1", |t| {
            t.status = "todo".to_string();
            t.assignee = Some(assignee.to_string());
            t.acceptance_criteria = criteria.to_string();
        })])
    };
    assert_eq!(found(&one("docs", "[]")), [("no_criteria", "T-1".to_string(), 35)]);
    assert_eq!(found(&one("docs", r#"[{"text":"a"}]"#)), []);
    assert_eq!(found(&one("ha", "[]")), []);
    assert_eq!(of_kind(&one("docs", "[]"), "no_criteria")[0].detail, "The Docs team has it, and it has no criteria.");
}

#[test]
fn releases_and_their_tickets_keep_only_their_questions() {
    let mut board = facts(vec![
        idle("T-1", 100, None),
        ticket("R-1", |t| {
            t.r#type = "release".to_string();
            t.status = "in-progress".to_string();
            t.created_at = ago(100, 0);
            t.updated_at = ago(100, 0);
        }),
    ]);
    board.tickets[0].priority = "critical".to_string();
    board.releasing.insert("T-1".to_string());
    board.questions.push(question("q", Some("T-1"), ago(5, 0), TEAM));
    assert_eq!(found(&board), [("question", "T-1".to_string(), 75)]);
}
