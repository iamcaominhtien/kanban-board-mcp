//! What the answers to the driver's questions do. They are read from the database: an answer that was given before the
//! board stopped, or that another process sent, is carried out at the next look, and only once.

use kb_ai_work::releases::driving;
use kb_ai_work::releases::states::{ReleaseState, TicketState};
use kb_ai_work::releases::{self, Error as Refused, Runs};
use kb_base::pytext;
use kb_db::entities::{ai_question, release, release_ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter};
use kb_db::{Session, database};

use super::asks::{ABOUT_A_TICKET, ABOUT_THE_RELEASE, Action, all_in, names, start_now};
use super::{BOARD, Error};
use crate::questions::{self, Answer};

/// A person's click on "Accept anyway" of a question about a ticket counts only for the held files as they are at the
/// click, which are those `seen` stands for. When they are others, the question is given them, so its window shows the
/// new list. Any other answer, and any other question, passes.
///
/// # Errors
/// [`Refused::Refused`] with [`releases::LIST_CHANGED`] when the list they saw is not the one held now.
pub async fn seen_at_click(question_id: &str, picked: Option<&str>, seen: Option<&str>) -> Result<(), Refused> {
    if picked.map(pytext::strip) != Some("accept") {
        return Ok(());
    }
    let session = database::session();
    let Some(row) = ai_question::Entity::find_by_id(question_id).one(&session).await? else { return Ok(()) };
    // a row that takes no answer is left as it is: the refusal of the answer says why
    if !questions::takes_answer(&row) {
        return Ok(());
    }
    let read = |action: &str| serde_json::from_str::<Action>(action).ok();
    let action = row.action.as_deref().and_then(read).filter(|action| action.kind == ABOUT_A_TICKET);
    let Some(mut action) = action else { return Ok(()) };
    let now = releases::held_now(&action.release, &action.ticket).await?;
    let mark = now.as_ref().map(|held| held.mark.clone());
    if let Some(why) = action.why.as_mut().filter(|why| why.held != now) {
        let old = why.held.as_ref().map(|held| held.said.clone()).filter(|said| !said.is_empty());
        let new = now.as_ref().map(|held| held.said.clone()).unwrap_or_default();
        if let Some(old) = old {
            for line in why.missing.iter_mut().chain(&mut action.missing) {
                *line = line.replace(&old, &new);
            }
            why.missing.retain(|line| !line.is_empty());
            action.missing.retain(|line| !line.is_empty());
        } else if !new.is_empty() {
            for lines in [&mut why.missing, &mut action.missing] {
                if !lines.iter().any(|line| line.contains(&new)) {
                    lines.push(new.clone());
                }
            }
        }
        why.held = now;
        questions::set_action(&session, &row, &action.json()).await?;
    }
    if seen == mark.as_deref() { Ok(()) } else { Err(Refused::Refused(releases::LIST_CHANGED.into())) }
}

/// What came of an answer.
enum Came {
    /// It was carried out; the sentence says what happened.
    Of(String),
    /// Not yet: the release is paused.
    Later,
}

/// Carries out every answer that was sent and not carried out yet. One that cannot be is said on its ticket, and holds
/// no other one up.
pub(super) async fn carry_out() -> Result<(), Error> {
    let session = database::session();
    for (row, action) in all_in(&session, &["answered", "defaulted"]).await? {
        if let Err(err) = carry_out_one(&row, action).await {
            tracing::error!(target: "kanban.ai.releases", "The answer of question {} waits: {err}", row.id);
        }
    }
    Ok(())
}

async fn carry_out_one(row: &ai_question::Model, action: Action) -> Result<(), Error> {
    let session = database::session();
    let Some(sent) = row.delivered_at.clone().filter(|at| *at != action.done) else { return Ok(()) };
    let Some(answer) = questions::answer_of(row) else { return Ok(()) };
    let done = match act(&session, row, &action, &answer).await {
        Ok(Came::Later) => return Ok(()),
        Ok(Came::Of(result)) => Action { done: sent, result, failed: false, ..action },
        Err(Refused::Db(err)) => return Err(err.into()),
        Err(err) => {
            tracing::warn!(target: "kanban.ai.releases", "The answer of question {} was refused: {err}", row.id);
            Action { done: sent, result: format!("Nothing was changed: {err}"), failed: true, ..action }
        }
    };
    if !questions::set_action(&session, row, &done.json()).await? {
        // it was answered again meanwhile
        return Ok(());
    }
    say(row, &answer, &done.result).await
}

/// Writes the answer and what came of it in the comments of the ticket.
async fn say(row: &ai_question::Model, answer: &Answer, result: &str) -> Result<(), Error> {
    let by = row.answered_by.as_deref().filter(|_| row.state != "defaulted").unwrap_or(BOARD);
    let text =
        if row.state == "defaulted" { result.to_string() } else { format!("**Answer:** {}\n{result}", answer.words()) };
    // the ticket may be gone; its question then has nobody to tell
    if let Err(err) = questions::comment(row.ticket_id.as_deref(), by, &text, &row.id).await {
        tracing::warn!(target: "kanban.ai.releases", "The answer of question {} is not in the comments: {err}", row.id);
    }
    Ok(())
}

async fn act(session: &Session, row: &ai_question::Model, action: &Action, answer: &Answer) -> Result<Came, Refused> {
    let release = release::Entity::find_by_id(action.release.as_str()).one(session).await?;
    let state = release.and_then(|release| ReleaseState::parse(&release.state));
    let version = &action.version;
    match state {
        Some(ReleaseState::Running | ReleaseState::Paused) => {}
        // changed within the ten seconds in which the last other ticket joined: the release goes back to work for it
        Some(ReleaseState::Ready) if answer.change && action.kind != ABOUT_THE_RELEASE => {}
        _ => return Err(Refused::Refused(format!("Release {version} is not at work any more."))),
    }
    let by = row.answered_by.as_deref().unwrap_or(BOARD);
    let paused = state == Some(ReleaseState::Paused);
    let picked = answer.key.as_deref().unwrap_or_default();
    if action.kind == ABOUT_THE_RELEASE {
        return blocked(session, action, picked, by, paused).await;
    }
    ticket(session, action, picked, answer, by, paused).await.map(|came| match came {
        Came::Of(result) if row.state == "defaulted" => Came::Of(format!("Nobody answered: {result}")),
        came => came,
    })
}

/// Where the ticket stands in the release.
async fn state_of(session: &Session, action: &Action, ticket_id: &str) -> Result<Option<TicketState>, DbErr> {
    let row = release_ticket::Entity::find()
        .filter(release_ticket::Column::ReleaseId.eq(action.release.as_str()))
        .filter(release_ticket::Column::TicketId.eq(ticket_id))
        .one(session)
        .await?;
    Ok(row.and_then(|row| TicketState::parse(&row.state)))
}

async fn ticket(
    session: &Session,
    action: &Action,
    picked: &str,
    answer: &Answer,
    by: &str,
    paused: bool,
) -> Result<Came, Refused> {
    let (key, id, version) = (&action.release, &action.ticket, &action.version);
    let state = state_of(session, action, id).await?;
    let why = action.why.clone().unwrap_or_default();
    match picked {
        "leave" => {
            if state != Some(TicketState::MovedOut) {
                releases::move_out(key, id).await?;
            }
            Ok(Came::Of(format!("{id} moved out of {version}.")))
        }
        _ if paused => Ok(Came::Later),
        "once" => {
            // the board stopped after it had done this
            let under_way = matches!(state, Some(TicketState::Waiting | TicketState::AtWork | TicketState::Checking));
            if !under_way {
                driving::try_once_more(key, id, &why).await?;
            }
            Ok(Came::Of(if state == Some(TicketState::MovedOut) {
                format!("{id} waits for its turn, one more try.")
            } else {
                format!("{id} is at work, one more try.")
            }))
        }
        "accept" => {
            if state != Some(TicketState::In) {
                driving::put_back(key, id, &why).await?;
                // of the held files the person was shown at their click, and no others
                let seen = answer.held_mark.as_deref();
                let reason = answer.text.as_deref().unwrap_or_default();
                releases::accept(key, id, by, releases::Word { reason, seen }).await?;
            }
            Ok(Came::Of(format!("{id} joins {version} with what is missing.")))
        }
        other => Err(Refused::Refused(format!("“{other}” is no answer to this question."))),
    }
}

async fn blocked(session: &Session, action: &Action, picked: &str, by: &str, paused: bool) -> Result<Came, Refused> {
    let (key, version) = (&action.release, &action.version);
    match picked {
        "pause" => {
            if !paused {
                releases::pause(key, by, Runs::GoOn).await?;
            }
            Ok(Came::Of(format!("Release {version} is paused.")))
        }
        _ if paused => Ok(Came::Later),
        "without" => {
            driving::start_without(key, &action.waiting).await?;
            Ok(Came::Of(start_now(&action.start)))
        }
        "out" => {
            let mut out = Vec::new();
            for id in action.waiting.iter().map(|(key, _)| key).chain(&action.roots) {
                let state = state_of(session, action, id).await?;
                let left = matches!(state, Some(TicketState::Waiting | TicketState::AtWork));
                let waits = left && action.waiting.iter().any(|(key, _)| key == id);
                if (waits || state == Some(TicketState::SetAside)) && !out.contains(id) {
                    releases::move_out(key, id).await?;
                    out.push(id.clone());
                }
            }
            if out.is_empty() {
                return Ok(Came::Of("Nothing was left to move out.".into()));
            }
            Ok(Came::Of(format!("{} moved out of {version}.", names(&out))))
        }
        other => Err(Refused::Refused(format!("“{other}” is no answer to this question."))),
    }
}
