//! The two questions of the driver: what becomes of a ticket that was set aside, and what a release does in which every
//! ticket that is left waits. Each is there once; it goes away when it is not needed any more.

use kb_ai_work::releases::driving::{self, Aside, AtIt, Candidate, Seen};
use kb_ai_work::releases::states::{MOST_ATTEMPTS, ReleaseState, TicketState};
use kb_db::entities::{ai_question, release};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter};
use kb_db::{Session, database};
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::Error;
use crate::questions::{self, Ask, Choice, Level, NewQuestion};

/// `action.kind` of the question about a ticket that was set aside.
pub(super) const ABOUT_A_TICKET: &str = "release_ticket";
/// `action.kind` of the question about a release that is blocked.
pub(super) const ABOUT_THE_RELEASE: &str = "release_blocked";

/// What a question of the driver is about, and what came of its answer (`ai_question.action`).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(super) struct Action {
    /// [`ABOUT_A_TICKET`] or [`ABOUT_THE_RELEASE`].
    pub kind: String,
    /// The key of the release.
    pub release: String,
    /// Its version.
    pub version: String,
    /// The ticket that was set aside.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub ticket: String,
    /// The work attempts of the ticket when it was asked about.
    #[serde(skip_serializing_if = "is_zero")]
    pub attempts: i32,
    /// The answer to the question before this one that could not be carried out, when no try has begun since.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub unmet: String,
    /// What was missing, one line each, for the window that asks for a reason.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub missing: Vec<String>,
    /// Why it was set aside.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub why: Option<Aside>,
    /// What the blocked tickets wait for.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub roots: Vec<String>,
    /// The blocked tickets and the blockers they would start without.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub waiting: Vec<(String, Vec<String>)>,
    /// Those of them that then start.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub start: Vec<String>,
    /// `delivered_at` of the answer that was carried out.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub done: String,
    /// What came of it, as a sentence.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub result: String,
    /// It could not be carried out.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub failed: bool,
    /// The release is over: the answer cannot be changed any more.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub closed: bool,
}

#[expect(clippy::trivially_copy_pass_by_ref, reason = "serde passes a reference")]
fn is_zero(n: &i32) -> bool {
    *n == 0
}

impl Action {
    pub(super) fn json(&self) -> serde_json::Value {
        serde_json::to_value(self).unwrap_or_default()
    }
}

/// The driver's part of a question, `None` for one of somebody else.
pub(super) fn action_of(row: &ai_question::Model) -> Option<Action> {
    let action: Action = serde_json::from_str(row.action.as_deref()?).ok()?;
    [ABOUT_A_TICKET, ABOUT_THE_RELEASE].contains(&action.kind.as_str()).then_some(action)
}

/// The questions of the driver in one of these states.
pub(super) async fn all_in(session: &Session, states: &[&str]) -> Result<Vec<(ai_question::Model, Action)>, DbErr> {
    let rows = ai_question::Entity::find()
        .filter(ai_question::Column::State.is_in(states.iter().copied()))
        .filter(ai_question::Column::Action.contains("\"release_"))
        .all(session)
        .await?;
    Ok(rows.into_iter().filter_map(|row| action_of(&row).map(|action| (row, action))).collect())
}

/// Whether nobody has carried out the present answer of a question yet, or it has none.
fn is_pending(row: &ai_question::Model, action: &Action) -> bool {
    match row.state.as_str() {
        "open" | "answering" => true,
        "answered" | "defaulted" => row.delivered_at.as_deref().is_none_or(|at| at != action.done),
        _ => false,
    }
}

/// Whether a question has something left to do for the driver: it is not answered, its answer is not carried out, or its
/// release is over and nobody has closed it.
pub(super) async fn waits_for_the_driver(session: &Session) -> Result<bool, DbErr> {
    for (row, action) in all_in(session, &["open", "answering", "answered", "defaulted"]).await? {
        if is_pending(&row, &action)
            || (row.state == "defaulted" && !action.closed && is_over(session, &action).await?)
        {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Whether the release of a question is not at work any more.
async fn is_over(session: &Session, action: &Action) -> Result<bool, DbErr> {
    let release = release::Entity::find_by_id(action.release.as_str()).one(session).await?;
    let state = release.and_then(|release| ReleaseState::parse(&release.state));
    Ok(!matches!(state, Some(ReleaseState::Running | ReleaseState::Paused)))
}

/// "KAN-1", "KAN-1 and KAN-2" or "KAN-1, KAN-2 and KAN-3".
pub(super) fn names(keys: &[String]) -> String {
    match keys {
        [] => String::new(),
        [one] => one.clone(),
        [most @ .., last] => format!("{} and {last}", most.join(", ")),
    }
}

/// "starts" or "start": the ending of a verb after these names.
pub(super) fn verb<'a>(keys: &[String], one: &'a str, many: &'a str) -> &'a str {
    if keys.len() == 1 { one } else { many }
}

/// What "Start them without it" does.
pub(super) fn start_now(keys: &[String]) -> String {
    if keys.is_empty() {
        return "Nothing starts yet: the others still wait for each other.".into();
    }
    format!("{} {} now.", names(keys), verb(keys, "starts", "start"))
}

fn choice(key: &str, label: &str, cost: String) -> Choice {
    Choice { key: key.into(), label: label.into(), cost, ..Choice::default() }
}

/// What is missing, one line each.
fn missing(why: &Aside) -> Vec<String> {
    if !why.missing.is_empty() {
        return why.missing.clone();
    }
    if !why.files.is_empty() {
        return vec![format!("Both branches change {}", names(&why.files))];
    }
    if why.text.is_empty() { Vec::new() } else { vec![why.text.clone()] }
}

/// The question about a ticket that was set aside.
fn aside_text(key: &str, attempts: i32, why: &Aside) -> String {
    let list = missing(why).join("; ");
    let list = list.trim_end_matches('.');
    let lead = match why.code.as_str() {
        "no_note" => {
            return format!("{key} did not say what it does differently, so it is set aside. What now?");
        }
        "stopped" => return format!("The run on {key} was cancelled, so it is set aside. What now?"),
        "accept_conflict" => format!("{key} could not join although you accepted it."),
        "refused" => format!("{key} is set aside."),
        _ if attempts > MOST_ATTEMPTS => format!("One more try did not do it: {key} is set aside."),
        _ => format!("{key} did not pass in three tries."),
    };
    if list.is_empty() { format!("{lead} What now?") } else { format!("{lead} Still missing: {list}. What now?") }
}

/// The answer the next question about a ticket keeps: the one that failed to be carried out, while the ticket stands
/// where it stood (`attempts` is the same). Empty otherwise.
fn unmet(before: Option<(&Action, Option<String>)>, attempts: i32) -> String {
    match before {
        Some((action, Some(key))) if action.failed && action.attempts == attempts => key,
        _ => String::new(),
    }
}

/// Asks about each ticket that is set aside, once.
pub(super) async fn about_tickets(session: &Session, release: &release::Model, seen: &[Seen]) -> Result<(), Error> {
    let aside: Vec<&Seen> = seen.iter().filter(|t| t.aside.is_some() && t.candidate.at_it == AtIt::Nobody).collect();
    if aside.is_empty() {
        return Ok(());
    }
    let asked = all_in(session, &["open", "answering", "answered", "defaulted"]).await?;
    for ticket in aside {
        let key = &ticket.candidate.key;
        let pending = asked.iter().any(|(row, action)| {
            action.release == release.ticket_id && action.ticket == *key && is_pending(row, action)
        });
        let Some(why) = ticket.aside.clone().filter(|_| !pending) else { continue };
        let version = &release.version;
        let leave = choice("leave", "Leave it for later", format!("It moves out of {version}. Its branch stays."));
        let once = choice("once", "Try once more", "One more try, in the same conversation.".into());
        let accept = choice("accept", "Accept anyway", "It joins with what is missing. You say why.".into());
        let ask = Ask {
            text: aside_text(key, ticket.attempts, &why).chars().take(1000).collect(),
            options: vec![Choice { suggested: true, ..leave }, once, Choice { needs_reason: true, ..accept }],
            level: Level::Stops,
            // what a person stopped themselves waits for them
            reversible: why.code != "stopped",
        };
        let before = asked
            .iter()
            .filter(|(_, action)| action.release == release.ticket_id && action.ticket == *key)
            .max_by(|(a, _), (b, _)| a.asked_at.cmp(&b.asked_at))
            .map(|(row, action)| (action, questions::answer_of(row).and_then(|answer| answer.key)));
        let action = Action {
            attempts: ticket.attempts,
            unmet: unmet(before, ticket.attempts),
            kind: ABOUT_A_TICKET.into(),
            release: release.ticket_id.clone(),
            version: version.clone(),
            ticket: key.clone(),
            missing: missing(&why),
            why: Some(why),
            ..Action::default()
        };
        put(session, release, key, action, &ask).await?;
    }
    Ok(())
}

async fn put(session: &Session, release: &release::Model, on: &str, action: Action, ask: &Ask) -> Result<(), Error> {
    let new = NewQuestion {
        project_id: &release.project_id,
        ticket_id: Some(on),
        run_id: None,
        asker: json!({"kind": "board"}),
        action: Some(action.json()),
        ask,
    };
    questions::add(session, new).await?;
    Ok(())
}

/// What the tickets that are left wait for, as the end of "Every ticket that is left waits for …".
fn waits_for(tickets: &[Candidate], roots: &[String], circle: bool) -> String {
    if circle {
        return format!("another one: {} wait for each other.", names(roots));
    }
    let state = |key: &String| tickets.iter().find(|ticket| ticket.key == *key);
    let asks = roots.iter().all(|key| state(key).is_some_and(|ticket| ticket.at_it == AtIt::Asks));
    if asks {
        return format!("your answer on {}.", names(roots));
    }
    let what = |key: &String| match state(key).map(|ticket| ticket.state) {
        Some(TicketState::SetAside) => "set aside",
        Some(TicketState::MovedOut) => "moved out",
        Some(_) => "not in yet",
        None => "not Done yet",
    };
    let first = what(&roots[0]);
    if roots.iter().all(|key| what(key) == first) {
        return format!("{}, which {} {first}.", names(roots), verb(roots, "is", "are"));
    }
    let each: Vec<String> = roots.iter().map(|key| format!("{key} ({})", what(key))).collect();
    format!("{}.", names(&each))
}

/// Asks what the release does while everything that is left waits; `blocked` is empty when that is not so. The question
/// is there once, and says how things are now.
pub(super) async fn about_the_release(
    session: &Session,
    release: &release::Model,
    tickets: &[Candidate],
    blocked: &[String],
) -> Result<(), Error> {
    let asked = all_in(session, &["open", "answering", "answered", "defaulted"]).await?;
    let mine = asked.into_iter().filter(|(row, action)| {
        action.kind == ABOUT_THE_RELEASE && action.release == release.ticket_id && is_pending(row, action)
    });
    let mut mine: Vec<_> = mine.collect();
    if blocked.is_empty() {
        let open = mine.into_iter().map(|(row, _)| row).filter(|row| row.state == "open").collect();
        return Ok(questions::withdraw(session, open).await?);
    }
    let roots = driving::roots(tickets, blocked);
    let circle = roots == blocked;
    let waiting: Vec<(String, Vec<String>)> = tickets
        .iter()
        .filter(|ticket| blocked.contains(&ticket.key))
        .map(|ticket| {
            let without = ticket.open_blockers.iter().filter(|key| roots.contains(key)).cloned().collect();
            (ticket.key.clone(), without)
        })
        .collect();
    let start: Vec<String> = waiting
        .iter()
        .filter(|(key, without)| tickets.iter().any(|t| t.key == *key && t.open_blockers.len() == without.len()))
        .map(|(key, _)| key.clone())
        .collect();
    let text = format!("Every ticket that is left waits for {}", waits_for(tickets, &roots, circle));
    let aside: Vec<String> = tickets
        .iter()
        .filter(|t| roots.contains(&t.key) && t.state == TicketState::SetAside)
        .map(|t| t.key.clone())
        .collect();
    let asking: Vec<String> =
        tickets.iter().filter(|t| roots.contains(&t.key) && t.at_it == AtIt::Asks).map(|t| t.key.clone()).collect();
    let version = &release.version;
    let mut out = format!("{} {} {version}", names(blocked), verb(blocked, "leaves", "leave"));
    if !aside.is_empty() {
        out.push_str(&format!(" with {}", names(&aside)));
    }
    out.push('.');
    if !asking.is_empty() {
        out.push_str(&format!(
            " {} {} and {} for you.",
            names(&asking),
            verb(&asking, "stays", "stay"),
            verb(&asking, "waits", "wait")
        ));
    }
    let pause = choice("pause", "Pause", "Nothing new starts until you go on.".into());
    let without = start_now(&start);
    let ask = Ask {
        text: text.chars().take(1000).collect(),
        options: vec![
            Choice { suggested: true, ..pause },
            choice(
                "without",
                if roots.len() == 1 { "Start them without it" } else { "Start them without those" },
                without,
            ),
            choice("out", "Move the waiting tickets out too", out),
        ],
        level: Level::Stops,
        reversible: false,
    };
    let action = Action {
        kind: ABOUT_THE_RELEASE.into(),
        release: release.ticket_id.clone(),
        version: version.clone(),
        roots,
        waiting,
        start,
        ..Action::default()
    };
    if mine.is_empty() {
        return put(session, release, &release.ticket_id, action, &ask).await;
    }
    let (row, _) = mine.swap_remove(0);
    // an answer that is on its way is for the question as it was read
    if row.state == "open" {
        questions::rewrite(session, &row, &ask, &action.json()).await?;
    }
    Ok(())
}

/// Takes away the questions that are not needed any more: the ticket is not set aside, the release does not run, or a
/// person has done it on the page. In a release that is over, no answer can be changed any more.
pub(super) async fn tidy() -> Result<(), Error> {
    let session = database::session();
    for (row, action) in all_in(&session, &["open"]).await? {
        let release = release::Entity::find_by_id(action.release.as_str()).one(&session).await?;
        let state = release.as_ref().and_then(|release| ReleaseState::parse(&release.state));
        let needed = match (&release, state) {
            (Some(_), Some(ReleaseState::Running)) if action.kind == ABOUT_THE_RELEASE => true,
            (Some(release), Some(ReleaseState::Running | ReleaseState::Paused)) if action.kind == ABOUT_A_TICKET => {
                let seen = driving::see(&session, release).await?;
                seen.iter().any(|t| t.candidate.key == action.ticket && t.aside.is_some())
            }
            _ => false,
        };
        if !needed {
            questions::withdraw(&session, vec![row]).await?;
        }
    }
    for (row, mut action) in all_in(&session, &["defaulted"]).await? {
        if !action.closed && is_over(&session, &action).await? {
            action.closed = true;
            questions::set_action(&session, &row, &action.json()).await?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn keys(list: &[&str]) -> Vec<String> {
        list.iter().map(ToString::to_string).collect()
    }

    #[test]
    fn a_question_says_what_was_tried_and_what_is_missing() {
        let why = Aside { code: "missing".into(), missing: keys(&["Tests failed.", "No note"]), ..Aside::default() };
        let text = "KAN-211 did not pass in three tries. Still missing: Tests failed.; No note. What now?";
        assert_eq!(aside_text("KAN-211", 3, &why), text);
        let again = aside_text("KAN-211", 4, &why);
        assert!(again.starts_with("One more try did not do it: KAN-211 is set aside. Still missing: "), "{again}");
        let silent = Aside { code: "no_note".into(), ..why.clone() };
        let text = "KAN-211 did not say what it does differently, so it is set aside. What now?";
        assert_eq!(aside_text("KAN-211", 2, &silent), text);
        let conflict = Aside { code: "conflict".into(), files: keys(&["a.rs", "b.rs"]), ..Aside::default() };
        assert_eq!(missing(&conflict), ["Both branches change a.rs and b.rs"]);
    }

    #[test]
    fn the_next_question_keeps_the_answer_that_failed_until_a_try_begins() {
        let failed = Action { failed: true, attempts: 3, ..Action::default() };
        let once = || Some("once".to_string());
        assert_eq!(unmet(Some((&failed, once())), 3), "once");
        assert_eq!(unmet(Some((&failed, once())), 4), "");
        let done = Action { failed: false, ..failed.clone() };
        assert_eq!(unmet(Some((&done, once())), 3), "");
        assert_eq!(unmet(None, 3), "");
    }

    #[test]
    fn keys_are_listed_as_a_person_would() {
        assert_eq!(names(&keys(&["1"])), "1");
        assert_eq!(names(&keys(&["1", "2", "3"])), "1, 2 and 3");
    }
}
