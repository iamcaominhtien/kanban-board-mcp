//! Releases (issue #494): a ticket that holds others, with one branch that finished tickets join.
//!
//! - [`states`] has the two tables: what may happen to a release and to a ticket in one. Every change goes through
//!   them, in one transaction that holds the row of the release (`rows`).
//! - [`approve`] makes the branch `release/<version>` from the project's base branch and a folder for it. Tickets of an
//!   approved release start their work from that branch ([`start_of`]).
//! - A ticket whose run ended well joins by itself (`joining`): its folder is committed, looked at, brought up to date
//!   with the release and checked again when that changed it. What gets on the release branch is the tree that was
//!   checked (`git`).
//! - Nothing here merges into the base branch, pushes or deletes a branch, and no run is started.
//!
//! The runs tell what happens to them with [`run_started`] and [`run_ended`], from whichever process they run in; the
//! joins happen in the process that has [`start`]ed them.

mod git;
mod joining;
mod rows;
pub mod states;
mod view;

use std::collections::HashMap;
use std::sync::{Arc, LazyLock, Mutex};

use async_trait::async_trait;
use kb_db::entities::{ai_team, ai_worktree, member, project, release, release_ticket, ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter};
use kb_db::{Session, database};

pub use joining::{Joined, join, shutdown, start};
pub use view::{of_ticket, open_ones, view};

use crate::checks;
use crate::worktrees::{self, Prepare, Start};
use rows::{Change, Note, Why, active_runs, compare_with, note_of};
use states::{Refusal, ReleaseEvent, ReleaseState, TicketEvent, TicketState, move_out_idle, next_release};

/// What a person with the role viewer is told.
pub const NO_RIGHT: &str = "You can read this project, not change it.";
/// What a run is told that wants more than reading, joining a ticket or adding a new one.
pub const NOT_FOR_A_RUN: &str = "Only a person can do this with a release.";
/// What approving a project without checks is answered until it is confirmed.
pub const NO_CHECKS: &str = "The board checks nothing here. Only the team's own word counts";
const ADD_FIRST: &str = "Add a ticket first";
const NO_FOLDERS: &str = "Turn on a folder per ticket first";
const NO_REPOSITORY: &str =
    "The folder of this project is no git repository. You can plan the release, not approve it.";

/// Why something with a release is refused.
#[derive(Debug)]
pub enum Error {
    /// No release or ticket with that key.
    NotFound(String),
    /// Not for this person, or not for a run.
    Forbidden(String),
    /// It cannot be done as things are; one sentence says why.
    Refused(String),
    /// The ticket cannot join yet.
    Missing {
        /// The sentence.
        detail: String,
        /// Everything that is missing, one line each.
        missing: Vec<String>,
    },
    /// The database call failed.
    Db(DbErr),
    /// Git, the file system or something of the board failed.
    Other(String),
}

impl From<DbErr> for Error {
    fn from(err: DbErr) -> Self {
        Error::Db(err)
    }
}

impl From<worktrees::Error> for Error {
    fn from(err: worktrees::Error) -> Self {
        match err {
            worktrees::Error::Db(err) => Error::Db(err),
            worktrees::Error::Worktree(text) | worktrees::Error::NeedsYou(text) => Error::Refused(text),
            worktrees::Error::Other(text) => Error::Other(text),
        }
    }
}

impl From<checks::Error> for Error {
    fn from(err: checks::Error) -> Self {
        match err {
            checks::Error::NotFound(text) => Error::NotFound(text.into()),
            checks::Error::Forbidden(text) => Error::Forbidden(text.into()),
            checks::Error::Refused(text) => Error::Refused(text),
            checks::Error::Db(err) => Error::Db(err),
            checks::Error::Other(text) => Error::Other(text),
        }
    }
}

impl From<kb_board::tickets::Error> for Error {
    fn from(err: kb_board::tickets::Error) -> Self {
        use kb_board::tickets::Error as T;
        match err {
            T::Value(text) | T::Conflict(text) => Error::Refused(text),
            T::NoResult(text) | T::Other(text) => Error::Other(text),
            T::Db(err) => Error::Db(err),
        }
    }
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Error::NotFound(text) | Error::Forbidden(text) | Error::Refused(text) | Error::Other(text) => {
                f.write_str(text)
            }
            Error::Missing { detail, .. } => f.write_str(detail),
            Error::Db(err) => write!(f, "{err}"),
        }
    }
}

impl std::error::Error for Error {}

fn refused(why: Refusal) -> Error {
    Error::Refused(why.0)
}

fn refuse<T>(text: impl Into<String>) -> Result<T, Error> {
    Err(Error::Refused(text.into()))
}

/// Keeps the changes of one release's folder and the moves that depend on it apart, in this process.
fn turn_of(release_id: &str) -> Arc<tokio::sync::Mutex<()>> {
    static TURNS: LazyLock<Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>> = LazyLock::new(Default::default);
    let mut turns = TURNS.lock().unwrap_or_else(|e| e.into_inner());
    turns.entry(release_id.to_string()).or_default().clone()
}

/// Refuses a member of the project whose role is viewer.
///
/// # Errors
/// The person may only read, or a database error.
pub async fn may_change(session: &Session, project_id: &str) -> Result<(), Error> {
    use kb_doctext::docs_access::{has_access, members_of, role_in};
    let members = members_of(session, project_id).await?;
    let actor = kb_base::activity::current_actor();
    if has_access(&members, &actor) && role_in(&members, &actor) == "viewer" {
        return Err(Error::Forbidden(NO_RIGHT.into()));
    }
    Ok(())
}

async fn release_row(session: &Session, key: &str) -> Result<release::Model, Error> {
    let found = release::Entity::find_by_id(key).one(session).await?;
    found.ok_or_else(|| Error::NotFound(format!("Release {key} not found")))
}

/// The release, after a look whether the person may change it.
async fn for_change(session: &Session, key: &str) -> Result<release::Model, Error> {
    let release = release_row(session, key).await?;
    may_change(session, &release.project_id).await?;
    Ok(release)
}

/// Where the folder of a ticket starts from: its release, when it is in an approved one, or is one.
pub(crate) async fn start_of(session: &Session, ticket: &ticket::Model) -> Result<Start, DbErr> {
    use kb_board::tickets::releases as board;
    if let Some(release) = board::release_of(session, &ticket.id).await? {
        if release.base_branch.is_empty() {
            return Ok(Start::Planning);
        }
        let repo = repo_of_release(session, &release).await?;
        return Ok(Start::Release {
            repo,
            version: release.version,
            branch: release.branch,
            base: release.base_branch,
        });
    }
    match board::open_release_with(session, &ticket.id).await? {
        Some((release, _)) if !release.base_branch.is_empty() => {
            let repo = repo_of_release(session, &release).await?;
            Ok(Start::InRelease { repo, branch: release.branch })
        }
        _ => Ok(Start::Own),
    }
}

/// Whether a run on the ticket is a planning run of a release that was not approved: it only reads.
///
/// # Errors
/// A database error.
pub async fn is_planning(session: &Session, ticket: &ticket::Model) -> Result<bool, DbErr> {
    Ok(ticket.r#type == "release" && start_of(session, ticket).await? == Start::Planning)
}

/// The repository of an approved release: where its folder was made; empty when that is not known.
async fn repo_of_release(session: &Session, release: &release::Model) -> Result<String, DbErr> {
    let row = ai_worktree::Entity::find_by_id(release.ticket_id.as_str()).one(session).await?;
    match row {
        Some(row) => Ok(row.repo),
        None => Ok(repository(session, &release.project_id).await?.unwrap_or_default()),
    }
}

/// The folder of the project's code: the one of the settings, the project's own, or that of a team.
async fn wanted_folder(session: &Session, project_id: &str) -> Result<Option<String>, DbErr> {
    let settings = kb_ai::store::get_settings(session, project_id).await?;
    if let Some(set) = worktrees::repo_setting(&settings) {
        return Ok(Some(set));
    }
    let project = project::Entity::find_by_id(project_id).one(session).await?;
    if let Some(own) = project.and_then(|p| p.repo_path).filter(|path| !path.is_empty()) {
        return Ok(Some(own));
    }
    let teams = ai_team::Entity::find().filter(ai_team::Column::ProjectId.eq(project_id)).all(session).await?;
    Ok(teams.into_iter().filter_map(|team| team.working_dir).find(|dir| !dir.is_empty()))
}

/// The top of the project's git repository, `None` when its folder is none.
async fn repository(session: &Session, project_id: &str) -> Result<Option<String>, DbErr> {
    let Some(folder) = wanted_folder(session, project_id).await? else { return Ok(None) };
    Ok(worktrees::repo_root(Some(&kb_base::pypath::expanduser(&folder))).await)
}

/// Whether the board works in the ticket's folder, or in the release's when the ticket is one, to join a ticket. The
/// join itself is not held up by it.
///
/// # Errors
/// A database error.
pub(crate) async fn holds_folder(session: &Session, ticket_id: &str) -> Result<bool, DbErr> {
    if joining::is_the_join() {
        return Ok(false);
    }
    let own = release_ticket::Entity::find()
        .filter(release_ticket::Column::TicketId.eq(ticket_id))
        .all(session)
        .await?
        .iter()
        .any(|row| note_of(row).works.is_some());
    Ok(own
        || rows::tickets_of(session, ticket_id)
            .await?
            .iter()
            .any(|row| note_of(row).works == Some(rows::Works::Release)))
}

/// Where the branch of a release will come from, looked at before anything is made.
struct Plan {
    repo: String,
    base: String,
}

/// Everything that can stand in the way of a first Approve, in the order the page says it.
async fn plan(session: &Session, release: &release::Model) -> Result<Plan, Error> {
    let settings = kb_ai::store::get_settings(session, &release.project_id).await?;
    let Some(repo) = repository(session, &release.project_id).await? else { return refuse(NO_REPOSITORY) };
    if !checks::folders_on(&settings) {
        return refuse(NO_FOLDERS);
    }
    if !release.base_branch.is_empty() {
        // it was approved once, or that stopped half way: the branch and the folder are its own
        return Ok(Plan { repo, base: release.base_branch.clone() });
    }
    let branch = &release.branch;
    if git::tip(&repo, branch).await?.is_some() {
        return refuse(format!(
            "The branch {branch} exists and is not of this release. Nothing was changed. Rename that branch, or close \
             this release and make one with another version."
        ));
    }
    let base = match worktrees::base_setting(&settings) {
        Some(base) => base,
        None => {
            let out = worktrees::git_try(&repo, &["symbolic-ref", "--short", "--quiet", "HEAD"]).await?;
            let name = kb_base::pytext::strip(&out.stdout).to_string();
            if name.is_empty() {
                return refuse(
                    "The folder of this project is on no branch, so the release has nothing to start from. Set the \
                     base branch in the settings of the AI team first.",
                );
            }
            name
        }
    };
    if git::commit(&repo, &base).await?.is_none() {
        return refuse(format!(
            "The base branch {base} has no commit in the project's repository. Make one, or set another base branch in \
             the settings of the AI team."
        ));
    }
    let folder = worktrees::release_path(&repo, &release.version);
    if std::fs::symlink_metadata(&folder).is_ok() {
        return refuse(format!(
            "The folder {} is there already and is not of this release. Nothing was changed. Move it away first.",
            std::path::Path::new(&folder).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()
        ));
    }
    Ok(Plan { repo, base })
}

/// How sure the person is who approves.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Confirm {
    /// They were not asked yet whether they do without checks.
    NotAsked,
    /// They know that the board checks nothing.
    WithoutChecks,
}

/// Approves the release `key`: for the first time (its branch and its folder are made) or after a changed goal.
///
/// # Errors
/// An unknown release, a person who may not, a state that does not allow it, no ticket, no folder per ticket, no
/// repository, a branch or folder of that name that is not its own, nothing to check with until `confirm` says so, or
/// git fails. The release is as it was then.
pub async fn approve(key: &str, by: &str, confirm: Confirm) -> Result<(), Error> {
    let turn = turn_of(key);
    let _one = turn.lock().await;
    let session = database::session();
    let release = for_change(&session, key).await?;
    let state = rows::release_state(&release)?;
    next_release(state, ReleaseEvent::Approve).map_err(refused)?;
    let goal = rows::why_of(&release).is_some_and(|why| why.code == "goal");
    if state == ReleaseState::Paused && !goal {
        return refuse("This release was approved already. Let it go on.");
    }
    let tickets = rows::tickets_of(&session, key).await?;
    let live = |row: &&release_ticket::Model| row.state != TicketState::MovedOut.name();
    if tickets.iter().filter(live).count() == 0 {
        return refuse(ADD_FIRST);
    }
    let made = plan(&session, &release).await?;
    let settings = kb_ai::store::get_settings(&session, &release.project_id).await?;
    if confirm == Confirm::NotAsked && checks::nothing_to_run(&settings) {
        return refuse(NO_CHECKS);
    }
    let Some(ticket) = ticket::Entity::find_by_id(key).one(&session).await? else {
        return Err(Error::NotFound(format!("Release {key} not found")));
    };
    // kept first: when the board stops after the branch was made, it is still known as this release's own
    let mut change = Change::open(key).await?;
    change.release.base_branch = made.base.clone();
    change.save().await?;
    let start = Start::Release {
        repo: made.repo.clone(),
        version: release.version.clone(),
        branch: release.branch.clone(),
        base: made.base,
    };
    if let Err(err) = worktrees::make(&session, &ticket, None, &start, Prepare::Later).await {
        if git::tip(&made.repo, &release.branch).await?.is_none() {
            let mut change = Change::open(key).await?;
            change.release.base_branch = release.base_branch.clone();
            change.save().await?;
        }
        return Err(err.into());
    }
    let mut change = Change::open(key).await?;
    change.fire(ReleaseEvent::Approve, None)?;
    change.release.approved_by = Some(by.to_string());
    change.release.approved_at = Some(kb_base::time::now_iso());
    change.settle()?;
    change.save().await?;
    let keys: Vec<String> = tickets.iter().filter(live).map(|row| row.ticket_id.clone()).collect();
    compare_with(&session, &keys, &release.branch).await?;
    joining::look();
    Ok(())
}

/// What a pause does with the runs that work.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Runs {
    /// They go on to their end.
    GoOn,
    /// They are cancelled, and their tickets wait.
    Stop,
}

/// Pauses the release: nothing joins until it goes on.
///
/// # Errors
/// An unknown release, a person who may not, or a release that does not run.
pub async fn pause(key: &str, by: &str, runs: Runs) -> Result<(), Error> {
    let session = database::session();
    for_change(&session, key).await?;
    let turn = turn_of(key);
    let _one = turn.lock().await;
    let mut change = Change::open(key).await?;
    if runs == Runs::GoOn {
        change.fire(ReleaseEvent::Pause, Some(Why::new("paused", by, "")))?;
        return change.save().await;
    }
    change.fire(ReleaseEvent::Stop, Some(Why::new("stopped", by, "")))?;
    let at_work: Vec<String> =
        change.rows().filter(|row| row.state == TicketState::AtWork.name()).map(|row| row.ticket_id.clone()).collect();
    for ticket_id in &at_work {
        // before the runs are cancelled: a cancelled run of a ticket that waits says nothing about it
        let note = change.row(ticket_id).map(note_of).unwrap_or_default();
        change.move_ticket(ticket_id, TicketEvent::RunInterrupted, note)?;
    }
    let version = change.release.version.clone();
    change.save().await?;
    let Some(seam) = crate::seams::runs() else { return Ok(()) };
    for ticket_id in at_work {
        if let Err(err) = seam.cancel_for_ticket(&ticket_id, by, &format!("Release {version} was stopped")).await {
            tracing::error!(target: "kanban.ai.releases", "The run on {ticket_id} could not be stopped: {err}");
        }
    }
    Ok(())
}

/// Lets a paused release go on.
///
/// # Errors
/// An unknown release, a person who may not, a release that is not paused, one whose goal has to be approved again, or
/// one with no ticket left.
pub async fn go_on(key: &str) -> Result<(), Error> {
    let session = database::session();
    for_change(&session, key).await?;
    let mut change = Change::open(key).await?;
    next_release(change.state()?, ReleaseEvent::GoOn).map_err(refused)?;
    if rows::why_of(&change.release).is_some_and(|why| why.code == "goal") {
        return refuse("The goal changed. Read it and approve it again to go on.");
    }
    if !change.has_tickets() {
        return refuse(ADD_FIRST);
    }
    change.fire(ReleaseEvent::GoOn, None)?;
    change.settle()?;
    change.save().await?;
    joining::look();
    Ok(())
}

/// Closes the release: nothing joins it any more. Its branch, its tickets and their runs stay.
///
/// # Errors
/// An unknown release, a person who may not, or a release that is released or closed already.
pub async fn close(key: &str, by: &str) -> Result<(), Error> {
    let session = database::session();
    for_change(&session, key).await?;
    // not in the middle of a merge
    let turn = turn_of(key);
    let _one = turn.lock().await;
    let mut change = Change::open(key).await?;
    change.fire(ReleaseEvent::Close, Some(Why::new("closed", by, "")))?;
    let base = change.release.base_branch.clone();
    let mut open = Vec::new();
    for ticket_id in change.rows().filter(|r| r.state != TicketState::In.name()).map(|r| r.ticket_id.clone()) {
        open.push(ticket_id);
    }
    for ticket_id in &open {
        change.note(ticket_id, false, |note| note.accept = None)?;
    }
    change.save().await?;
    if !base.is_empty() {
        // they are handed over by themselves again
        compare_with(&session, &open, &base).await?;
    }
    Ok(())
}

/// Who asks for something.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Asker {
    /// A person.
    Person,
    /// A run of the team.
    Run,
}

/// Adds the ticket `ticket_id` to the release; one that is set aside or was moved out is tried once more.
///
/// # Errors
/// An unknown release or ticket, a person who may not, a run that wants to try a ticket once more, a release that has
/// ended, or a ticket that cannot be in this release.
pub async fn add(key: &str, ticket_id: &str, by: Asker) -> Result<(), Error> {
    let session = database::session();
    for_change(&session, key).await?;
    let mut change = Change::open(key).await?;
    let state = change.state()?;
    if matches!(state, ReleaseState::Released | ReleaseState::Closed) {
        next_release(state, ReleaseEvent::TicketAdded).map_err(refused)?;
    }
    let again = change.row(ticket_id).is_some();
    if again && by == Asker::Run {
        return Err(Error::Forbidden(NOT_FOR_A_RUN.into()));
    }
    // its row is held too, so that two releases do not take it at the same time
    let ticket = change.session.read_for_edit::<ticket::Entity, _>(ticket_id.to_string()).await?;
    let Some(ticket) = ticket else { return Err(Error::NotFound(format!("Ticket {ticket_id} not found"))) };
    if change.row(ticket_id).is_none_or(|row| row.state == TicketState::MovedOut.name()) {
        may_be_in(&change, &ticket).await?;
    }
    let working = !active_runs(&change.session, ticket_id).await?.is_empty();
    if again {
        let aside = change.row(ticket_id).is_some_and(|row| row.state == TicketState::SetAside.name());
        if aside && state == ReleaseState::Paused {
            return refuse("The release is paused. Let it go on first.");
        }
        change.move_ticket(ticket_id, TicketEvent::TryAgain, Note::default())?;
    } else {
        change.add(ticket_id);
    }
    if working && change.row(ticket_id).is_some_and(|row| row.state == TicketState::Waiting.name()) {
        change.move_ticket(ticket_id, TicketEvent::RunStarted, Note::default())?;
    }
    if matches!(state, ReleaseState::Ready | ReleaseState::HandedOver) {
        change.fire(ReleaseEvent::TicketAdded, None)?;
    }
    let approved = (!change.release.base_branch.is_empty()).then(|| change.release.branch.clone());
    change.save().await?;
    if let Some(branch) = approved {
        compare_with(&session, &[ticket_id.to_string()], &branch).await?;
    }
    Ok(())
}

/// Whether the ticket can go into the release of `change`.
async fn may_be_in(change: &Change, ticket: &ticket::Model) -> Result<(), Error> {
    let key = &ticket.id;
    if ticket.project_id != change.release.project_id {
        return refuse(format!("{key} is a ticket of another project."));
    }
    match ticket.r#type.as_str() {
        "release" => return refuse("A release cannot be in a release."),
        "story" => return refuse(format!("{key} is a story. Add its tickets instead.")),
        _ => {}
    }
    match ticket.status.as_str() {
        "done" => return refuse(format!("{key} is done already.")),
        "wont_do" => return refuse(format!("{key} will not be done. Open it again first.")),
        _ => {}
    }
    match kb_board::tickets::releases::open_release_with(&change.session, key).await? {
        Some((other, _)) => refuse(format!("In release {} already", other.version)),
        None => Ok(()),
    }
}

/// Why nothing can be done with a ticket that has no row in this release: there is no such ticket, or it is not in it.
async fn not_in(session: &Session, release: &release::Model, ticket_id: &str) -> Error {
    match ticket::Entity::find_by_id(ticket_id).one(session).await {
        Ok(Some(_)) => Error::Refused(format!("{ticket_id} is not in release {}.", release.version)),
        Ok(None) => Error::NotFound(format!("Ticket {ticket_id} not found")),
        Err(err) => err.into(),
    }
}

/// Moves a ticket that has not joined out of the release. It stays on the board, its branch too.
///
/// # Errors
/// An unknown release, a person who may not, a release that has ended, a ticket that is not in it or has joined, or
/// one whose run has to be stopped first.
pub async fn move_out(key: &str, ticket_id: &str) -> Result<(), Error> {
    let session = database::session();
    for_change(&session, key).await?;
    // not in the middle of a merge
    let turn = turn_of(key);
    let _one = turn.lock().await;
    let mut change = Change::open(key).await?;
    let state = change.state()?;
    if matches!(state, ReleaseState::Released | ReleaseState::Closed) {
        next_release(state, ReleaseEvent::TicketAdded).map_err(refused)?;
    }
    let place = change.row(ticket_id).map(rows::place_of).transpose()?;
    if place.is_none() {
        return Err(not_in(&change.session, &change.release, ticket_id).await);
    }
    match place {
        Some(place)
            if place.state == TicketState::AtWork && active_runs(&change.session, ticket_id).await?.is_empty() =>
        {
            change.place(ticket_id, move_out_idle(place), Note::default())?;
        }
        _ => {
            change.move_ticket(ticket_id, TicketEvent::MoveOut, Note::default())?;
        }
    }
    change.settle()?;
    let base = change.release.base_branch.clone();
    change.save().await?;
    if !base.is_empty() {
        compare_with(&session, &[ticket_id.to_string()], &base).await?;
    }
    Ok(())
}

/// How a run ended, as its ticket sees it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RunEnd {
    /// It did its work.
    Well,
    /// It failed or was blocked, for this reason.
    Failed(String),
    /// The account's usage limit was reached: not counted.
    Limit,
    /// The board closed under it: not counted.
    Closed,
    /// This person cancelled it.
    Cancelled(String),
}

/// A change to the row of a ticket in its open release, from what happened to its run. What the table refuses changes
/// nothing: the ticket is where another run or a person has put it.
async fn from_run(ticket_id: &str, event: TicketEvent, note: impl FnOnce(Note) -> Note) -> Result<(), Error> {
    let found = kb_board::tickets::releases::open_release_with(&database::session(), ticket_id).await?;
    let Some((release, _)) = found else { return Ok(()) };
    let mut change = Change::open(&release.ticket_id).await?;
    let Some(row) = change.row(ticket_id) else { return Ok(()) };
    let note = note(note_of(row));
    match change.move_ticket(ticket_id, event, note) {
        Ok(_) => change.save().await,
        Err(Error::Refused(_)) => Ok(()),
        Err(err) => Err(err),
    }
}

/// A run started on the ticket. A ticket without an open release: nothing happens.
///
/// # Errors
/// A database error.
pub async fn run_started(ticket_id: &str) -> Result<(), Error> {
    from_run(ticket_id, TicketEvent::RunStarted, |note| note).await
}

/// A run on the ticket ended. A ticket without an open release: nothing happens. One whose run ended well joins by
/// itself.
///
/// # Errors
/// A database error.
pub async fn run_ended(ticket_id: &str, end: RunEnd) -> Result<(), Error> {
    match end {
        RunEnd::Well => from_run(ticket_id, TicketEvent::RunEndedWell, |_| Note::default()).await?,
        RunEnd::Failed(why) => {
            let why = kb_base::secrets::redact(&why);
            from_run(ticket_id, TicketEvent::RunFailed, |_| Note { text: why, ..Note::code("run_failed") }).await?;
        }
        RunEnd::Limit => from_run(ticket_id, TicketEvent::RunRests, |note| note).await?,
        RunEnd::Closed => from_run(ticket_id, TicketEvent::RunInterrupted, |note| note).await?,
        RunEnd::Cancelled(by) => {
            from_run(ticket_id, TicketEvent::RunCancelled, |_| Note { by, ..Note::code("stopped") }).await?;
        }
    }
    joining::look();
    Ok(())
}

/// What a run on the ticket is told of its last try in a release: what was missing, the files that both branches
/// change, or why the last run failed. `None` when there is nothing to tell.
///
/// # Errors
/// A database error.
pub async fn told_to_run(session: &Session, ticket_id: &str) -> Result<Option<String>, DbErr> {
    let found = kb_board::tickets::releases::open_release_with(session, ticket_id).await?;
    let Some((release, row)) = found else { return Ok(None) };
    let note = note_of(&row);
    let head =
        format!("This ticket joins release {} (branch {}) when its work is done.", release.version, release.branch);
    Ok(match note.code.as_str() {
        "missing" => Some(format!("{head} It was sent back with this list:\n- {}", note.missing.join("\n- "))),
        "conflict" => Some(format!(
            "{head} It could not join: both branches change these files: {}. Merge {} into this branch, bring the two \
             together and commit.",
            note.files.join(", "),
            release.branch
        )),
        "run_failed" if !note.text.is_empty() => Some(format!("{head} The last run ended with: {}", note.text)),
        _ => None,
    })
}

/// Whether work on the ticket is refused because its code is in an open release: what is still wrong with it is a new
/// ticket.
///
/// # Errors
/// A database error.
pub async fn is_joined(session: &Session, ticket_id: &str) -> Result<Option<String>, DbErr> {
    let found = kb_board::tickets::releases::open_release_with(session, ticket_id).await?;
    let joined = found.filter(|(_, row)| row.state == TicketState::In.name());
    Ok(joined.map(|(release, _)| {
        format!(
            "{ticket_id} is in release {} already. For what is still wrong with it, make a new ticket.",
            release.version
        )
    }))
}

/// The version of the paused release the ticket waits in: no work starts on it until the release goes on.
///
/// # Errors
/// A database error.
pub async fn paused_for(session: &Session, ticket_id: &str) -> Result<Option<String>, DbErr> {
    let found = kb_board::tickets::releases::open_release_with(session, ticket_id).await?;
    Ok(found.filter(|(release, _)| release.state == ReleaseState::Paused.name()).map(|(release, _)| release.version))
}

/// An AI team is removed: every running release with an open ticket of it is paused. To be called while its tickets
/// still name it.
///
/// # Errors
/// A database error.
pub async fn team_gone(session: &Session, team: &member::Model) -> Result<(), Error> {
    let running = release::Entity::find()
        .filter(release::Column::ProjectId.eq(team.project_id.as_str()))
        .filter(release::Column::State.eq(ReleaseState::Running.name()))
        .all(session)
        .await?;
    for release in running {
        let open: Vec<String> = rows::tickets_of(session, &release.ticket_id)
            .await?
            .into_iter()
            .filter(|row| row.state != TicketState::In.name() && row.state != TicketState::MovedOut.name())
            .map(|row| row.ticket_id)
            .collect();
        let its = ticket::Entity::find()
            .filter(ticket::Column::Id.is_in(open))
            .filter(ticket::Column::Assignee.eq(team.id.as_str()))
            .one(session)
            .await?;
        if its.is_none() {
            continue;
        }
        let mut change = Change::open(&release.ticket_id).await?;
        if change.state()? == ReleaseState::Running {
            let name = team.name.trim();
            let team = if name.to_lowercase().ends_with("team") { "" } else { " team" };
            let text = format!("The {name}{team} is not there any more. Give its tickets to another team, then go on.");
            change.fire(ReleaseEvent::TeamGone, Some(Why::new("team", "", text)))?;
            change.save().await?;
        }
    }
    Ok(())
}

/// What the board tells the releases (`kb_ai::seams::Releases`).
pub struct BoardReleases;

async fn goal_changed(release_id: &str) -> Result<(), Error> {
    let mut change = Change::open(release_id).await?;
    let why = Why::new("goal", &kb_base::activity::current_actor(), "");
    match change.state()? {
        ReleaseState::Running => change.fire(ReleaseEvent::GoalChanged, Some(why))?,
        // paused for something else: it does not go on without a look at the goal either
        ReleaseState::Paused => change.say(Some(why)),
        _ => return Ok(()),
    }
    change.save().await
}

async fn lost_ticket(release_id: &str) -> Result<(), Error> {
    let mut change = Change::open(release_id).await?;
    change.settle()?;
    change.save().await?;
    rows::publish(release_id).await;
    Ok(())
}

#[async_trait]
impl kb_ai::seams::Releases for BoardReleases {
    async fn goal_changed(&self, release_id: &str) {
        if let Err(err) = goal_changed(release_id).await {
            tracing::error!(target: "kanban.ai.releases", "Release {release_id} was not paused: {err}");
        }
    }

    async fn lost_ticket(&self, release_ids: &[String]) {
        for release_id in release_ids {
            if let Err(err) = lost_ticket(release_id).await {
                tracing::error!(target: "kanban.ai.releases", "Release {release_id} was not looked at: {err}");
            }
        }
    }
}
