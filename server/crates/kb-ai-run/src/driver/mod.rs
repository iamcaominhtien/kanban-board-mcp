//! The driver of the releases (issue #497): it starts the next ticket of a running release, sends one that is not done
//! back to its team, and asks a person only when it cannot go on by itself.
//!
//! - [`start`] looks at every running release whenever something changed in one, and every ten seconds. What starts next
//!   is decided in `kb_ai_work::releases::driving`; the finished work is checked and joined by `kb_ai_work::releases`.
//! - `asks` puts the board's two questions: about a ticket that was set aside, and about a release in which every ticket
//!   that is left waits. `answers` carries out what a person, or the clock, answers.
//! - Two servers may work on one database: `kb_ai_work::releases::lock` lets one of them drive. It is taken only while
//!   there is something to do.
//!
//! Everything goes on from what is stored, so a board that was closed or killed finds its place again.

mod answers;
mod asks;

pub use answers::seen_at_click;

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use kb_ai::{ops, quota, store};
use kb_ai_work::releases::driving::{self, ASKS, STARTS, Said, Seen};
use kb_ai_work::releases::lock;
use kb_ai_work::releases::states::TicketState;
use kb_ai_work::releases::{first_part, last_look};
use kb_db::entities::{ai_account_state, ai_run, release, ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use kb_db::{Session, database};
use serde_json::json;
use tokio::task::JoinHandle;

use crate::runs::{NewRun, RunError, create_run};

/// Who the runs of the driver are started by, and who asks its questions.
const BOARD: &str = "Kanban Board";
/// How often the driver looks when nothing has changed.
const EVERY: Duration = Duration::from_secs(10);
/// What a run is told that goes on after the board was closed, or the release stopped, under the last one.
const GO_ON: &str = "Go on with this ticket from where you were.";
/// What a run is told that only says what the next try does differently.
const WHAT_IS_DIFFERENT: &str = "Your last try on this ticket did not do it, and its work log does not say what the next one does differently. Write one line in the work log of this ticket (ticket_items, item work_log): what you will do differently, and why that should work. Change no file and do nothing else, then end your turn.";

/// Why a pass over the releases stopped.
#[derive(Debug, thiserror::Error)]
enum Error {
    #[error(transparent)]
    Db(#[from] DbErr),
    #[error(transparent)]
    Run(#[from] RunError),
    #[error("{0}")]
    Release(#[from] kb_ai_work::releases::Error),
    #[error(transparent)]
    Question(#[from] crate::questions::Error),
}

static CLOSING: AtomicBool = AtomicBool::new(false);
static TASK: Mutex<Option<JoinHandle<()>>> = Mutex::new(None);

fn closing() -> bool {
    CLOSING.load(Ordering::Relaxed)
}

/// Lets an answer to one of the driver's questions wake it. Called once at startup, in every process that owns runs.
pub(crate) fn register() {
    for kind in [asks::ABOUT_A_TICKET, asks::ABOUT_THE_RELEASE] {
        // the driver finds the answer in the database: also when another process sent it, or the board stopped here
        crate::questions::register_action(
            kind,
            std::sync::Arc::new(|_, _| {
                driving::look();
                Box::pin(async { Ok(()) })
            }),
        );
    }
}

/// Drives the running releases from now on, in a task of its own.
pub fn start() {
    CLOSING.store(false, Ordering::Relaxed);
    let task = tokio::spawn(kb_base::ctx::scope(async {
        let _token = kb_base::activity::set_actor(Some(BOARD));
        while !closing() {
            if let Err(err) = pass().await {
                tracing::error!(target: "kanban.ai.releases", "The releases were not driven: {err}");
            }
            let _ = tokio::time::timeout(kb_base::time::nap(EVERY), driving::changed()).await;
        }
    }));
    *TASK.lock().unwrap_or_else(PoisonError::into_inner) = Some(task);
}

/// Starts nothing more and waits (at most ten seconds) for the end of the present look. The lock is given back by
/// `kb_ai_work::releases::shutdown`, when no merge is in the middle any more.
pub async fn shutdown() {
    CLOSING.store(true, Ordering::Relaxed);
    driving::look();
    let task = TASK.lock().unwrap_or_else(PoisonError::into_inner).take();
    if let Some(task) = task {
        let _ = tokio::time::timeout(EVERY, task).await;
    }
}

/// One look at everything. A release that cannot be driven holds no other one up.
async fn pass() -> Result<(), Error> {
    // the lock is a write: a board on which no release goes on leaves its database as it is
    let session = database::session();
    let looks = last_look::to_look_at(&session).await?;
    let idle = driving::running(&session).await?.is_empty()
        && looks.is_empty()
        && !asks::waits_for_the_driver(&session).await?;
    if idle || !kb_ai_work::releases::ready().await? {
        return Ok(());
    }
    if let Err(err) = Box::pin(answers::carry_out()).await {
        tracing::error!(target: "kanban.ai.releases", "The answers were not read: {err}");
    }
    if let Err(err) = Box::pin(first_part::look()).await {
        tracing::error!(target: "kanban.ai.releases", "The first parts were not looked at: {err}");
    }
    for release in driving::running(&session).await? {
        if closing() || !lock::hold().await? {
            return Ok(());
        }
        if let Err(err) = Box::pin(drive(&release)).await {
            tracing::error!(target: "kanban.ai.releases", "Release {} was not driven: {err}", release.version);
        }
    }
    for key in looks {
        if closing() || !lock::hold().await? {
            return Ok(());
        }
        // boxed, like the steps of the look itself: their futures are large, and a worker's stack is 2 MB
        if let Err(err) = Box::pin(look_at(&key)).await {
            tracing::error!(target: "kanban.ai.releases", "Release {key} was not looked at: {err}");
        }
    }
    asks::tidy().await
}

/// The last look at one release: what the board does by itself, and the pass it asks for.
async fn look_at(key: &str) -> Result<(), Error> {
    let Some(instruction) = last_look::tick(key).await? else { return Ok(()) };
    last_look::pass_starts(key).await?;
    let run = crate::ready::queue_pass(key, &instruction).await.map_err(|err| err.to_string());
    Ok(last_look::pass_queued(key, run).await?)
}

/// The tickets that would start on an account whose rest the person keeps, or that is used up.
async fn resting(session: &Session, seen: &[Seen]) -> Result<Vec<String>, DbErr> {
    let account = |ticket: &Seen| {
        let account = ticket.team.as_ref().and_then(|(_, team)| driving::account_of(team))?;
        Some((ticket.candidate.key.clone(), account))
    };
    let tickets = seen.iter().filter_map(account).collect();
    held_back(tickets, |account| async move { quota::state_or_default(session, &account).await }).await
}

/// Of `tickets`, each a key and the account its team uses, those whose account is held or rests. `read` is asked once
/// for each account: a reading that changes during a look must not let a later ticket overtake an earlier one.
///
/// # Errors
/// The error of `read`.
async fn held_back<F>(tickets: Vec<(String, String)>, read: impl Fn(String) -> F) -> Result<Vec<String>, DbErr>
where
    F: Future<Output = Result<ai_account_state::Model, DbErr>>,
{
    let now = kb_base::time::now();
    let mut held = HashMap::new();
    let mut out = Vec::new();
    for (ticket, account) in tickets {
        let is_held = match held.get(&account) {
            Some(known) => *known,
            None => {
                let state = read(account.clone()).await?;
                let found = quota::held(Some(&state), Some(now)).is_some() || quota::rests(&state, now).is_some();
                *held.entry(account).or_insert(found)
            }
        };
        if is_held {
            out.push(ticket);
        }
    }
    Ok(out)
}

/// One look at one release: starts what can start, or says why nothing can.
async fn drive(release: &release::Model) -> Result<(), Error> {
    let session = database::session();
    let seen = driving::see(&session, release).await?;
    let settings = store::get_settings(&session, &release.project_id).await?;
    let resting = resting(&session, &seen).await?;
    // the ones that rest take no place from a team on another account; those at work still do
    let awake = |ticket: &&Seen| {
        let candidate = &ticket.candidate;
        let starts = matches!(candidate.state, TicketState::Waiting | TicketState::AtWork)
            && candidate.at_it == driving::AtIt::Nobody
            && !candidate.rests
            && candidate.open_blockers.is_empty();
        !starts || candidate.cannot.is_some() || !resting.contains(&candidate.key)
    };
    let list: Vec<_> = seen.iter().filter(awake).map(|ticket| ticket.candidate.clone()).collect();
    let all_awake = list.len() == seen.len();
    let next = driving::next(&list, ops::max_tickets(&settings));
    for key in &next.start {
        // a look can take a while: another server may drive by now
        if closing() || !lock::hold().await? {
            return Ok(());
        }
        let Some(ticket) = seen.iter().find(|ticket| ticket.candidate.key == *key) else { continue };
        if !start_ticket(&session, release, ticket).await? {
            return Ok(());
        }
    }
    let stuck = next.stuck.first().filter(|_| all_awake);
    if let Some(ticket) = stuck.and_then(|key| seen.iter().find(|ticket| ticket.candidate.key == *key)) {
        let why = ticket.candidate.cannot.clone().unwrap_or_default();
        return Ok(driving::pause_because(&release.ticket_id, "no_team", &why).await?);
    }
    asks::about_tickets(&session, release, &seen).await?;
    let blocked = if all_awake { next.blocked } else { Vec::new() };
    asks::about_the_release(&session, release, &list, &blocked).await
}

/// Starts the next run on a ticket. False: the release was paused instead.
async fn start_ticket(session: &Session, release: &release::Model, seen: &Seen) -> Result<bool, Error> {
    let (key, ticket_id) = (&release.ticket_id, &seen.candidate.key);
    if let Some(why) = seen.unwell(session).await? {
        driving::pause_because(key, "team_unwell", &why).await?;
        return Ok(false);
    }
    let Some((member, _)) = &seen.team else { return Ok(true) };
    let said = seen.said();
    if said == Said::Nothing {
        driving::said_nothing(key, ticket_id).await?;
        return Ok(true);
    }
    let last = ai_run::Entity::find()
        .filter(ai_run::Column::TicketId.eq(ticket_id.as_str()))
        .filter(ai_run::Column::MemberId.eq(member.id.as_str()))
        .filter(ai_run::Column::Mode.eq("work"))
        .filter(ai_run::Column::SessionId.is_not_null())
        .order_by_desc(ai_run::Column::Number)
        .one(session)
        .await?;
    give_to_team(session, ticket_id, &member.id).await?;
    let went_on = seen.candidate.state == TicketState::Waiting && seen.attempts > 0;
    let instruction = match said {
        Said::NotAsked => WHAT_IS_DIFFERENT,
        _ if went_on => GO_ON,
        _ => "",
    };
    let new = NewRun {
        ticket_id: Some(ticket_id),
        member_id: &member.id,
        trigger: if said == Said::NotAsked { ASKS } else { STARTS },
        started_by: BOARD,
        instruction,
        resume_session: last.as_ref().and_then(|run| run.session_id.as_deref()),
        ..NewRun::default()
    };
    match create_run(session, new).await {
        Ok(run) => {
            tracing::info!(target: "kanban.ai.releases", "Release {}: run #{} on {ticket_id}", release.version, run.number);
            if said == Said::NotAsked {
                driving::asks_what_is_different(key, ticket_id).await?;
            }
            Ok(true)
        }
        // somebody else started one meanwhile: the driver waits for it
        Err(RunError::Conflict(_)) => Ok(true),
        Err(RunError::Run(why)) => {
            driving::pause_because(key, "no_team", &format!("{ticket_id} could not start: {why}")).await?;
            Ok(false)
        }
        Err(err) => Err(err.into()),
    }
}

/// The ticket belongs to the team that works on it, as with the Run button.
async fn give_to_team(session: &Session, ticket_id: &str, team: &str) -> Result<(), Error> {
    let ticket = ticket::Entity::find_by_id(ticket_id).one(session).await?;
    if ticket.is_some_and(|ticket| ticket.assignee.as_deref() != Some(team)) {
        let change = kb_board::tickets::TicketUpdate::of("assignee", json!(team));
        kb_board::tickets::update_ticket(session, ticket_id, &change).await.map_err(RunError::from)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::cell::Cell;

    use super::*;

    #[tokio::test]
    async fn the_tickets_of_one_account_are_judged_by_one_reading() {
        let reads = Cell::new(0);
        // the reading changes while the look goes on: the first one rests, every later one does not
        let read = |key: String| {
            let mut state = quota::default_state(&key);
            state.five_hour_used = Some(kb_db::Float(if reads.replace(reads.get() + 1) == 0 { 0.99 } else { 0.1 }));
            state.updated_at = Some(store::now_iso());
            state.keep_five_hour = 25;
            std::future::ready(Ok(state))
        };
        let tickets = ["KAN-2", "KAN-3"].map(|key| (key.to_string(), "local".to_string()));
        let held = held_back(tickets.to_vec(), read).await.expect("readings");
        assert_eq!(held, ["KAN-2", "KAN-3"], "a later ticket must not overtake an earlier one");
    }
}
