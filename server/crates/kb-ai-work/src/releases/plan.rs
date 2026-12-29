//! What a release keeps of its plan beside each ticket (issue #496): what the reader said of it, and a person's word
//! that it is good enough. Both are part of the note of the ticket's row, so a ticket that starts loses them with the
//! rest of the note.

use kb_db::database;
use kb_db::entities::release_ticket;
use serde::{Deserialize, Serialize};

use super::Error;
use super::rows::{self, Change, note_of};
use super::states::TicketState;

/// What the reader said of one ticket, and of what text it said it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Reading {
    /// The reader's run.
    pub run: String,
    /// The reader has said what it thinks; not set while its run goes, or after a run that did not finish.
    pub done: bool,
    /// The goal it was read for, as a fingerprint.
    pub goal: String,
    /// The ticket as it was read, as a fingerprint.
    pub ticket: String,
    /// What the reader would have to ask; empty when the ticket can be built without asking.
    pub questions: Vec<String>,
    /// The BA answered the questions in the ticket. The reader does not read a second time.
    pub answered: bool,
}

/// A person's word that a ticket is good enough as it was.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Anyway {
    /// Who said it.
    pub by: String,
    /// The ticket they said it of, as a fingerprint.
    pub ticket: String,
}

/// One ticket of a release that has not started: what its plan keeps.
#[derive(Debug, Clone)]
pub struct PlanTicket {
    /// The ticket.
    pub ticket_id: String,
    /// What the reader said, when it has read it.
    pub reading: Option<Reading>,
    /// A person's "Accept anyway".
    pub accepted: Option<Anyway>,
}

fn waits(row: &release_ticket::Model) -> bool {
    row.state == TicketState::Waiting.name()
}

/// The tickets of the release `key` that wait to start, in their order.
///
/// # Errors
/// A database error.
pub async fn waiting(key: &str) -> Result<Vec<PlanTicket>, Error> {
    let session = database::session();
    let rows = rows::tickets_of(&session, key).await?;
    Ok(rows
        .iter()
        .filter(|row| waits(row))
        .map(|row| {
            let note = note_of(row);
            PlanTicket { ticket_id: row.ticket_id.clone(), reading: note.read, accepted: note.anyway }
        })
        .collect())
}

/// The tickets of the release `key` that were not moved out, in their order: the ticket id, and whether it still waits
/// to start.
///
/// # Errors
/// A database error.
pub async fn listed(key: &str) -> Result<Vec<(String, bool)>, Error> {
    let session = database::session();
    let rows = rows::tickets_of(&session, key).await?;
    Ok(rows
        .iter()
        .filter(|row| row.state != TicketState::MovedOut.name())
        .map(|row| (row.ticket_id.clone(), waits(row)))
        .collect())
}

/// Writes what the reader said of tickets of the release `key`. A ticket that no longer waits is left as it is.
///
/// # Errors
/// An unknown release, or a database error.
pub async fn keep_readings(key: &str, readings: Vec<(String, Reading)>) -> Result<(), Error> {
    let mut change = Change::open(key).await?;
    for (ticket_id, reading) in readings {
        if change.row(&ticket_id).is_some_and(waits) {
            change.note(&ticket_id, true, |note| note.read = Some(reading))?;
        }
    }
    change.save().await
}

/// Writes a person's "Accept anyway" on a waiting ticket of the release `key`.
///
/// # Errors
/// An unknown release, a ticket that does not wait in it, or a database error.
pub async fn accept_as_is(key: &str, ticket_id: &str, anyway: Anyway) -> Result<(), Error> {
    let mut change = Change::open(key).await?;
    if !change.row(ticket_id).is_some_and(waits) {
        return Err(Error::Refused(format!("{ticket_id} does not wait in this release.")));
    }
    change.note(ticket_id, true, |note| note.anyway = Some(anyway))?;
    change.save().await
}
