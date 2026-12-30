//! The rows of a release: read, moved through the tables of [`super::states`] and written in one transaction, and what
//! follows a move (the status of the tickets on the board, the event for the open windows).

use std::path::Path;

use kb_db::entities::{ai_run, ai_worktree, release, release_ticket, ticket};
use kb_db::sea_orm::{ActiveModelTrait, ColumnTrait, DbErr, EntityTrait, IntoActiveModel, QueryFilter, QueryOrder};
use kb_db::{Session, database};
use serde::{Deserialize, Serialize};
use serde_json::{Map, json};

use super::states::{Place, ReleaseEvent, ReleaseState, TicketEvent, TicketState, next_release, next_ticket};
use super::{Error, refused};

/// Why a release is paused or closed.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Why {
    /// paused | stopped | goal | team | team_unwell | no_team | could_not_run | nothing_left | updated | closed
    pub code: String,
    /// The person who did it; empty when the board did.
    pub by: String,
    /// The sentence, where the code does not say all of it.
    pub text: String,
}

impl Why {
    pub fn new(code: &str, by: &str, text: impl Into<String>) -> Why {
        Why { code: code.into(), by: by.into(), text: text.into() }
    }
}

/// The word of a person who takes a ticket as it is.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Accept {
    pub by: String,
    pub reason: String,
    /// Tells this word from another one of the same person: when it was given.
    pub given: String,
    /// The commit of the ticket's branch the word is for. The first try sets it, with what lay in the folder; a word
    /// without it is worth that one try only. The board's own merges on top of it move it along.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub at: Option<String>,
}

/// The folder the board works in for a ticket that joins now.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Works {
    /// The ticket's own.
    Ticket,
    /// The one of the release, and the ticket's own stays as it is.
    Release,
}

/// What a ticket's row says beside its state.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Note {
    /// missing | conflict | run_failed | no_note | stopped | refused | accepted | accept_conflict, or empty
    #[serde(skip_serializing_if = "String::is_empty")]
    pub code: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub by: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub text: String,
    /// What was missing when it was sent back.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub missing: Vec<String>,
    /// The files both branches change.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<String>,
    /// A person accepted it and it has not joined yet.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub accept: Option<Accept>,
    /// The board works in a folder for it now.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub works: Option<Works>,
    /// The checked commit of the ticket that the board puts on the release branch. It is written before the merge, so
    /// a merge that was made and not written down is known as the board's own.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub puts: Option<String>,
    /// Blockers a person let it start without.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub without: Vec<String>,
    /// When its present try began.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub began: Option<String>,
    /// When the try before that one began: what it does differently now has to be said after this.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_began: Option<String>,
    /// The board asked once what this try does differently.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub asked: bool,
    /// Its run hit the usage limit, or the AI service was away; the board goes on with it then.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resume_at: Option<String>,
    /// How often in a row its run ended because the AI service was away.
    #[serde(skip_serializing_if = "is_none_yet")]
    pub outages: u32,
    /// The run that is at work on it, until the release is told how that ended.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub run: Option<String>,
    /// What the reader said of it before it started.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub read: Option<super::plan::Reading>,
    /// A person accepted it as it is, although it was not ready.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anyway: Option<super::plan::Anyway>,
    /// Held files of the ticket's commits that a person looked at and said are fine. It stays through every move.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub fine: Vec<crate::worktrees::Fine>,
    /// The held files the row named last, as they were then: what the accept of a person is the word for.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) named: Option<super::last_look::HeldBack>,
}

/// serde calls it with a reference.
fn is_none_yet(times: &u32) -> bool {
    *times == 0
}

impl Note {
    pub fn code(code: &str) -> Note {
        Note { code: code.into(), ..Note::default() }
    }

    /// Takes along from `before`, the note of the ticket so far, what stays true after a move between two places.
    fn carry(&mut self, before: &Note, event: TicketEvent, from: Place, to: Place) {
        if matches!(to.state, TicketState::MovedOut | TicketState::In) || from.state == TicketState::MovedOut {
            return;
        }
        self.goes_without(&before.without);
        self.last_began.clone_from(&before.last_began);
        // the note of a run that starts says itself when its try began
        if event != TicketEvent::RunStarted || to.attempts > from.attempts {
            self.began.clone_from(&before.began);
        }
        if event == TicketEvent::RunStarted {
            self.resume_at = None;
        }
        if to.attempts > from.attempts && from.attempts > 0 {
            self.last_began = self.began.take();
            self.asked = false;
        } else {
            self.asked = before.asked;
        }
        // the board closed, or the run could not work, before the question could be answered: it is asked again
        let not_answered = event == TicketEvent::RunInterrupted || self.resume_at.is_some();
        self.asked &= !not_answered;
        if to.state == TicketState::AtWork && self.began.is_none() {
            self.began = Some(kb_base::time::now_iso());
        }
    }

    /// From now on it does not wait for these.
    pub fn goes_without(&mut self, blockers: &[String]) {
        for blocker in blockers {
            if !self.without.contains(blocker) {
                self.without.push(blocker.clone());
            }
        }
    }

    fn text(&self) -> String {
        if *self == Note::default() { String::new() } else { serde_json::to_string(self).unwrap_or_default() }
    }
}

/// The note of a stored row; an empty one when it cannot be read.
pub(crate) fn note_of(row: &release_ticket::Model) -> Note {
    serde_json::from_str(&row.reason).unwrap_or_default()
}

/// Why a stored release is paused or closed, `None` when it says nothing.
pub(crate) fn why_of(row: &release::Model) -> Option<Why> {
    serde_json::from_str(&row.pause_reason).ok().filter(|why: &Why| !why.code.is_empty())
}

pub(crate) fn release_state(row: &release::Model) -> Result<ReleaseState, Error> {
    ReleaseState::parse(&row.state).ok_or_else(|| Error::Other(format!("Unknown state of a release: {}", row.state)))
}

pub(crate) fn place_of(row: &release_ticket::Model) -> Result<Place, Error> {
    let state = TicketState::parse(&row.state)
        .ok_or_else(|| Error::Other(format!("Unknown state of a ticket in a release: {}", row.state)))?;
    Ok(Place { state, attempts: row.attempts })
}

/// The tickets of a release, in their order.
pub(crate) async fn tickets_of(session: &Session, release_id: &str) -> Result<Vec<release_ticket::Model>, DbErr> {
    release_ticket::Entity::find()
        .filter(release_ticket::Column::ReleaseId.eq(release_id))
        .order_by_asc(release_ticket::Column::Position)
        .order_by_asc(release_ticket::Column::Id)
        .all(session)
        .await
}

/// The runs of the ticket that have not ended.
pub(crate) async fn active_runs(session: &Session, ticket_id: &str) -> Result<Vec<ai_run::Model>, DbErr> {
    ai_run::Entity::find()
        .filter(ai_run::Column::TicketId.eq(ticket_id))
        .filter(ai_run::Column::State.is_in(crate::timeline::ACTIVE))
        .all(session)
        .await
}

/// The status on the board that goes with a state; `None` leaves it as it is.
fn board_status(state: ReleaseState) -> Option<&'static str> {
    match state {
        ReleaseState::Draft => Some("todo"),
        ReleaseState::Running | ReleaseState::Paused => Some("in-progress"),
        ReleaseState::Ready | ReleaseState::HandedOver => Some("review"),
        ReleaseState::Released => Some("done"),
        ReleaseState::Closed => None,
    }
}

/// The status on the board that goes with a ticket's move; `None` leaves it as it is.
fn status_after(event: TicketEvent, to: TicketState) -> Option<&'static str> {
    use TicketEvent as E;
    match (event, to) {
        (E::RunRests | E::RunCancelled | E::MoveOut, _) => None,
        (E::SentBack | E::SaidNothing | E::PutBack, TicketState::SetAside) => Some("review"),
        (E::TryAgain | E::TryOnce, TicketState::Waiting) => Some("todo"),
        (_, TicketState::Checking) => Some("review"),
        (_, TicketState::In) => Some("done"),
        _ => Some("in-progress"),
    }
}

/// Whether a status that a person gave the ticket stays although the release would give it another.
fn persons_word(event: TicketEvent, status: &str) -> bool {
    use TicketEvent as E;
    let of_a_run = matches!(event, E::RunStarted | E::RunEndedWell | E::RunFailed | E::RunInterrupted);
    status == "wont_do" || (of_a_run && status == "done")
}

struct Row {
    /// As it was read; `None` for a new one.
    before: Option<release_ticket::Model>,
    now: release_ticket::Model,
}

/// One change of a release: its lock is held from [`Change::open`] to [`Change::save`], so nothing that was read can
/// change in between. Only the database is used meanwhile.
pub(crate) struct Change {
    pub session: Session,
    before: release::Model,
    pub release: release::Model,
    rows: Vec<Row>,
    statuses: Vec<(String, TicketEvent, &'static str)>,
    /// Something an open window shows has changed.
    told: bool,
}

impl Change {
    /// Takes the release for a change.
    ///
    /// # Errors
    /// An unknown release, or a database error.
    pub async fn open(release_id: &str) -> Result<Change, Error> {
        let session = database::session();
        let Some(release) = session.read_for_edit::<release::Entity, _>(release_id.to_string()).await? else {
            return Err(Error::NotFound(format!("Release {release_id} not found")));
        };
        let rows = tickets_of(&session, release_id).await?;
        let rows = rows.into_iter().map(|row| Row { before: Some(row.clone()), now: row }).collect();
        Ok(Change { session, before: release.clone(), release, rows, statuses: Vec::new(), told: false })
    }

    pub fn state(&self) -> Result<ReleaseState, Error> {
        release_state(&self.release)
    }

    /// Writes what the last look remembers; the open windows are told when it differs.
    pub fn look(&mut self, look: &super::last_look::LastLook) {
        let text =
            (*look != super::last_look::LastLook::default()).then(|| serde_json::to_string(look).unwrap_or_default());
        if text != self.release.last_look {
            self.release.last_look = text;
            self.told = true;
        }
    }

    pub fn row(&self, ticket_id: &str) -> Option<&release_ticket::Model> {
        self.rows.iter().map(|row| &row.now).find(|row| row.ticket_id == ticket_id)
    }

    pub fn rows(&self) -> impl Iterator<Item = &release_ticket::Model> {
        self.rows.iter().map(|row| &row.now)
    }

    /// The tickets that were not moved out.
    pub fn has_tickets(&self) -> bool {
        self.rows().any(|row| row.state != TicketState::MovedOut.name())
    }

    /// Moves the release.
    pub fn fire(&mut self, event: ReleaseEvent, why: Option<Why>) -> Result<(), Error> {
        let to = next_release(self.state()?, event).map_err(refused)?;
        self.release.state = to.name().to_string();
        self.say(why);
        Ok(())
    }

    /// Writes why the release is paused, without a move.
    pub fn say(&mut self, why: Option<Why>) {
        self.release.pause_reason = why.map(|why| serde_json::to_string(&why).unwrap_or_default()).unwrap_or_default();
        self.told = true;
    }

    fn row_mut(&mut self, ticket_id: &str) -> Result<&mut release_ticket::Model, Error> {
        let release = &self.release.version;
        let missing = || Error::Refused(format!("{ticket_id} is not in release {release}."));
        self.rows.iter_mut().map(|row| &mut row.now).find(|row| row.ticket_id == ticket_id).ok_or_else(missing)
    }

    /// Moves a ticket and writes `note` beside its new state. Returns that state.
    pub fn move_ticket(&mut self, ticket_id: &str, event: TicketEvent, mut note: Note) -> Result<TicketState, Error> {
        let row = self.row_mut(ticket_id)?;
        if event != TicketEvent::RunStarted {
            note.run = None;
        }
        let from = place_of(row)?;
        let to = next_ticket(from, event).map_err(refused)?;
        note.carry(&note_of(row), event, from, to);
        self.place(ticket_id, to, note)?;
        if let Some(status) = status_after(event, to.state) {
            self.statuses.push((ticket_id.to_string(), event, status));
        }
        Ok(to.state)
    }

    /// Writes a place that is not from the table: a ticket without a run that is moved out while it is sent back.
    pub fn place(&mut self, ticket_id: &str, to: Place, mut note: Note) -> Result<(), Error> {
        let row = self.row_mut(ticket_id)?;
        let before = note_of(row);
        (note.fine, note.named) = (before.fine, before.named);
        row.state = to.state.name().to_string();
        row.attempts = to.attempts;
        row.reason = note.text();
        self.told = true;
        Ok(())
    }

    /// Changes the note of a ticket. `told`: an open window shows the difference.
    pub fn note(&mut self, ticket_id: &str, told: bool, change: impl FnOnce(&mut Note)) -> Result<(), Error> {
        let row = self.row_mut(ticket_id)?;
        let mut note = note_of(row);
        let before = note.clone();
        change(&mut note);
        // a note that is written anew does not take back what a person said of files
        if note.fine.is_empty() {
            note.fine.clone_from(&before.fine);
        }
        if note.named.is_none() {
            note.named.clone_from(&before.named);
        }
        if note != before {
            row.reason = note.text();
            self.told |= told;
        }
        Ok(())
    }

    /// The ticket is in with the commit `commit` of the release branch. That has happened already, so it is written
    /// wherever the ticket stands; one that was deleted meanwhile gets its row back.
    pub fn joined(&mut self, ticket_id: &str, commit: &str) -> Result<(), Error> {
        if self.row(ticket_id).is_none() {
            self.add(ticket_id);
        }
        let row = self.row_mut(ticket_id)?;
        let note = match note_of(row).accept {
            Some(accept) => Note { by: accept.by, text: accept.reason, ..Note::code("accepted") },
            None => Note::default(),
        };
        let attempts = row.attempts;
        self.place(ticket_id, Place { state: TicketState::In, attempts }, note)?;
        self.statuses.push((ticket_id.to_string(), TicketEvent::Joined, "done"));
        let row = self.row_mut(ticket_id)?;
        row.joined_commit = Some(commit.to_string());
        row.joined_at = Some(kb_base::time::now_iso());
        Ok(())
    }

    /// Puts a new ticket at the end of the list.
    pub fn add(&mut self, ticket_id: &str) {
        let position = self.rows().map(|row| row.position + 1).max().unwrap_or(0);
        let now = release_ticket::Model {
            id: release_ticket::row_id(&self.release.ticket_id, ticket_id),
            release_id: self.release.ticket_id.clone(),
            ticket_id: ticket_id.to_string(),
            position,
            state: TicketState::Waiting.name().to_string(),
            attempts: 0,
            reason: String::new(),
            joined_commit: None,
            joined_at: None,
        };
        self.rows.push(Row { before: None, now });
        self.told = true;
    }

    /// The moves a release makes by itself: with nothing left it is paused, with everything in it is ready.
    pub fn settle(&mut self) -> Result<(), Error> {
        if self.state()? != ReleaseState::Running {
            return Ok(());
        }
        let left = |row: &&release_ticket::Model| row.state != TicketState::MovedOut.name();
        if !self.has_tickets() {
            self.fire(ReleaseEvent::NothingLeft, Some(Why::new("nothing_left", "", "")))
        } else if self.rows().filter(left).all(|row| row.state == TicketState::In.name()) {
            self.fire(ReleaseEvent::AllIn, None)
        } else {
            Ok(())
        }
    }

    /// Writes everything at once, then what follows: the statuses on the board and the event.
    pub async fn save(self) -> Result<(), Error> {
        let Change { session, before, release, rows, statuses, told } = self;
        for row in rows {
            match row.before {
                Some(before) if before != row.now => {
                    kb_db::save_model(&session, &before, row.now).await?;
                }
                Some(_) => {}
                None => {
                    row.now.into_active_model().insert(&session).await?;
                }
            }
        }
        let moved = release.state != before.state;
        if release != before {
            kb_db::save_model(&session, &before, release.clone()).await?;
        }
        session.commit().await?;
        for (ticket_id, event, status) in statuses {
            let now = ticket::Entity::find_by_id(ticket_id.as_str()).one(&session).await?;
            if now.is_some_and(|ticket| !persons_word(event, &ticket.status)) {
                follow(&ticket_id, status).await;
            }
        }
        if moved {
            follow_release(&release).await?;
        }
        if told {
            super::driving::look();
            publish(&release.ticket_id).await;
        }
        Ok(())
    }
}

/// Gives a ticket its status; one that cannot get it is said in the log, as the release has moved already.
async fn follow(ticket_id: &str, status: &str) {
    let session = database::session();
    if let Err(err) = kb_board::tickets::releases::follow_status(&session, ticket_id, status).await {
        tracing::error!(target: "kanban.ai.releases", "{ticket_id} did not get the status {status}: {err}");
    }
}

/// Gives the release ticket the status of its state.
pub(crate) async fn follow_release(release: &release::Model) -> Result<(), Error> {
    if let Some(status) = board_status(release_state(release)?) {
        follow(&release.ticket_id, status).await;
    }
    Ok(())
}

/// `{"type": "release", "key"}` for the open windows, and the tickets are read again.
pub(crate) async fn publish(release_id: &str) {
    let mut event = Map::new();
    event.insert("key".into(), json!(release_id));
    kb_base::events::publish_typed("release", &event).await;
    kb_base::events::publish("invalidate", &[]).await;
}

/// The folder of a ticket or a release, when it is there.
pub(crate) async fn folder(session: &Session, ticket_id: &str) -> Result<Option<ai_worktree::Model>, DbErr> {
    let row = ai_worktree::Entity::find_by_id(ticket_id).one(session).await?;
    Ok(row.filter(|row| row.state != "removed" && Path::new(&row.path).join(".git").exists()))
}

/// From now on the folders of these tickets are compared with `base`: the branch of their release, or the project's
/// base branch again.
pub(crate) async fn compare_with(session: &Session, tickets: &[String], base: &str) -> Result<(), DbErr> {
    let rows = ai_worktree::Entity::find()
        .filter(ai_worktree::Column::TicketId.is_in(tickets.iter().map(String::as_str)))
        .all(session)
        .await?;
    for row in rows.into_iter().filter(|row| row.base != base) {
        let mut now = row.clone();
        now.base = base.to_string();
        kb_db::save_model(session, &row, now).await?;
    }
    session.commit().await
}

/// A ticket that is in needs no dev server any more: its port is free for another one. Its folder stays.
pub(crate) async fn free_port(session: &Session, ticket_id: &str) -> Result<(), DbErr> {
    let row = ai_worktree::Entity::find_by_id(ticket_id).one(session).await?;
    if let Some(row) = row.filter(|row| row.port.is_some()) {
        let mut now = row.clone();
        now.port = None;
        kb_db::save_model(session, &row, now).await?;
    }
    session.commit().await
}
