//! Releases (issue #494): a ticket that holds others, with one branch that finished tickets join.
//!
//! - [`states`] has the two tables: what may happen to a release and to a ticket in one. Every change goes through
//!   them, in one transaction that holds the row of the release (`rows`).
//! - [`approve`] makes the branch `release/<version>` from the project's base branch and a folder for it. Tickets of an
//!   approved release start their work from that branch ([`start_of`]).
//! - A ticket whose run ended well joins by itself (`joining`): its folder is committed, looked at, brought up to date
//!   with the release and checked again when that changed it. What gets on the release branch is the tree that was
//!   checked (`git`).
//! - What starts next is decided in [`driving`]; the driver in `kb-ai-run` carries it out.
//! - A release with every ticket in gets its last look (`last_look`): the base branch is brought in, the checks run
//!   and one last pass tries the whole app. Only the owner's Go (`go`) pushes it or merges it into the base branch.
//! - Nothing else here merges into the base branch or pushes, nothing deletes a branch, and nothing starts a run.
//!
//! The runs tell what happens to them with [`run_started`] and [`run_ended`], from whichever process they run in; the
//! joins happen in the process that has [`start`]ed them, and of several servers on one database in the one that has the
//! [`lock`].

pub mod driving;
pub mod first_part;
mod git;
pub mod go;
mod joining;
pub mod last_look;
pub mod lock;
pub mod morning;
pub mod plan;
mod rows;
pub mod states;
mod view;
mod whose;

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, LazyLock, Mutex, PoisonError};

use async_trait::async_trait;
use kb_base::ctx::BoxFuture;
use kb_db::entities::{ai_run, ai_team, ai_worktree, member, project, release, release_ticket, ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter};
use kb_db::{Session, database};

pub use joining::{HeldShown, Joined, LIST_CHANGED, Word, accept, held_now, join, ready, shutdown, start};
pub use view::{asked_run, of_ticket, open_ones, pm_teams, view};

use crate::checks;
use crate::worktrees::{self, Prepare, Start};
use rows::{Change, Note, Why, active_runs, compare_with, note_of};
use states::{Refusal, ReleaseEvent, ReleaseState, TicketEvent, TicketState, move_out_idle, next_release};

/// The stop code of a run that was cancelled because its team was removed, or paused with its work.
pub const TEAM_STOPPED: &str = "team_stopped";
/// The stop code of a run that was cancelled because all AI of its project was paused.
pub const AI_PAUSED: &str = "ai_paused";
/// What a person with the role viewer is told.
pub const NO_RIGHT: &str = "You can read this project, not change it.";
/// What a run is told that wants more than reading, joining a ticket or adding a new one.
pub const NOT_FOR_A_RUN: &str = "Only a person can do this with a release.";
/// The stop code of a run that ended because the AI service answered with an error of its own (a status from 500 on).
pub const SERVICE_AWAY: &str = "service_away";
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
            T::Forbidden(text) => Error::Forbidden(text),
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
    let mut turns = TURNS.lock().unwrap_or_else(PoisonError::into_inner);
    turns.entry(release_id.to_string()).or_default().clone()
}

/// The keys of the tickets that are in the release `key`: every one that was not moved out.
///
/// # Errors
/// A database error.
pub async fn live_keys(session: &Session, key: &str) -> Result<HashSet<String>, DbErr> {
    let rows = rows::tickets_of(session, key).await?;
    let live = rows.into_iter().filter(|row| row.state != TicketState::MovedOut.name());
    Ok(live.map(|row| row.ticket_id).collect())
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
    // a closed one that was deleted is still written down, for the branches that hold its code only
    let there = ticket::Entity::find_by_id(key).one(session).await?.is_some();
    let found = release::Entity::find_by_id(key).one(session).await?.filter(|_| there);
    found.ok_or_else(|| Error::NotFound(format!("Release {key} not found")))
}

/// Refuses a person who may not change the release `key`.
///
/// # Errors
/// An unknown release, a person who may only read, or a database error.
pub async fn may_change_release(key: &str) -> Result<(), Error> {
    for_change(&database::session(), key).await.map(|_| ())
}

/// The release, after a look whether the person may change it.
async fn for_change(session: &Session, key: &str) -> Result<release::Model, Error> {
    let release = release_row(session, key).await?;
    may_change(session, &release.project_id).await?;
    Ok(release)
}

/// Whether it has a branch. A draft may know its base branch already, when an Approve stopped half way.
fn was_approved(release: &release::Model) -> bool {
    release.state != ReleaseState::Draft.name() && !release.base_branch.is_empty()
}

/// Where the folder of a ticket starts from: its release, when it is in an approved one, or is one.
pub(crate) fn start_of<'a>(session: &'a Session, ticket: &'a ticket::Model) -> BoxFuture<'a, Result<Start, DbErr>> {
    Box::pin(start_of_inner(session, ticket))
}

async fn start_of_inner(session: &Session, ticket: &ticket::Model) -> Result<Start, DbErr> {
    use kb_board::tickets::releases as board;
    if let Some(release) = board::release_of(session, &ticket.id).await? {
        if !was_approved(&release) {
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
        Some((release, _)) if was_approved(&release) => {
            let repo = repo_of_release(session, &release).await?;
            Ok(Start::InRelease { repo, branch: release.branch })
        }
        _ => Ok(Start::Own),
    }
}

/// The base branch of the approved release the ticket is, or is in: the branch its runs never push to.
///
/// # Errors
/// A database error.
pub async fn base_of(session: &Session, ticket_id: &str) -> Result<Option<String>, DbErr> {
    use kb_board::tickets::releases as board;
    let release = match board::release_of(session, ticket_id).await? {
        Some(release) => Some(release),
        None => board::open_release_with(session, ticket_id).await?.map(|(release, _)| release),
    };
    Ok(release.filter(was_approved).map(|release| release.base_branch))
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
    if tokio::fs::symlink_metadata(&folder).await.is_ok() {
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
pub fn approve<'a>(key: &'a str, by: &'a str, confirm: Confirm) -> BoxFuture<'a, Result<(), Error>> {
    Box::pin(approve_inner(key, by, confirm))
}

async fn approve_inner(key: &str, by: &str, confirm: Confirm) -> Result<(), Error> {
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
pub fn pause<'a>(key: &'a str, by: &'a str, runs: Runs) -> BoxFuture<'a, Result<(), Error>> {
    Box::pin(pause_inner(key, by, runs))
}

async fn pause_inner(key: &str, by: &str, runs: Runs) -> Result<(), Error> {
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
    if let Some(lost) = joining::lost_code(&session, &change.release).await? {
        return refuse(lost);
    }
    if let Some(gone) = driving::still_gone(&session, &change.release).await? {
        return refuse(gone);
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
pub fn close<'a>(key: &'a str, by: &'a str) -> BoxFuture<'a, Result<(), Error>> {
    Box::pin(close_inner(key, by))
}

async fn close_inner(key: &str, by: &str) -> Result<(), Error> {
    let session = database::session();
    for_change(&session, key).await?;
    // not in the middle of a merge, and with what has joined
    let turn = turn_of(key);
    let _one = turn.lock().await;
    let known = joining::write_what_joined(key).await;
    let mut change = Change::open(key).await?;
    if let Err(err) = known {
        // a repository that is gone does not keep the release open; the note stays, and the board looks again
        tracing::warn!(target: "kanban.ai.releases", "What joined {key} is not known: {err}");
    }
    change.fire(ReleaseEvent::Close, Some(Why::new("closed", by, "")))?;
    let release = change.release.clone();
    // one that was moved out may be in another release by now
    let over = [TicketState::In.name(), TicketState::MovedOut.name()];
    let open: Vec<String> =
        change.rows().filter(|r| !over.contains(&r.state.as_str())).map(|r| r.ticket_id.clone()).collect();
    for ticket_id in &open {
        change.note(ticket_id, false, |note| note.accept = None)?;
    }
    change.save().await?;
    leave(&session, &release, &open).await
}

/// These tickets are not in the release any more: they are handed over by themselves again. One whose branch holds code
/// of the release is not: its work log says so, and its folder goes on being compared with the branch of the release.
async fn leave(session: &Session, release: &release::Model, tickets: &[String]) -> Result<(), Error> {
    if release.base_branch.is_empty() {
        return Ok(());
    }
    let mut free = Vec::new();
    for ticket_id in tickets {
        let said = match carries(session, release, ticket_id).await {
            Ok(false) => {
                free.push(ticket_id.clone());
                continue;
            }
            Ok(true) => foreign_code(session, ticket_id, release).await,
            Err(err) => Err(err),
        };
        let text = match said {
            Ok(text) => format!("{}. Until then the board hands it over to nobody.", text.trim_end_matches('.')),
            // the ticket has left all the same; what its branch holds is looked at again at each hand-over
            Err(err) => {
                tracing::warn!(target: "kanban.ai.releases", "What {ticket_id} takes along is not known: {err}");
                continue;
            }
        };
        say_on(session, ticket_id, &text).await?;
    }
    Ok(compare_with(session, &free, &release.base_branch).await?)
}

/// A line of the board in the work log of the ticket.
async fn say_on(session: &Session, ticket_id: &str, text: &str) -> Result<(), Error> {
    let note = kb_board::tickets::NewWorkLog::new("Kanban Board", "Other", text);
    kb_board::tickets::add_work_log(session, ticket_id, note).await?;
    Ok(())
}

/// Whether the ticket's branch holds code of this release that is not in the base branch: other tickets' work that
/// would go along with it.
async fn carries(session: &Session, release: &release::Model, ticket_id: &str) -> Result<bool, Error> {
    if release.base_branch.is_empty() || release.state == ReleaseState::Released.name() {
        return Ok(false);
    }
    let Some(tree) = ai_worktree::Entity::find_by_id(ticket_id).one(session).await? else { return Ok(false) };
    if git::carries(&tree.repo, &tree.branch, &release.branch, &release.base_branch).await? {
        return Ok(true);
    }
    // the same when the branch of the release was deleted
    for row in rows::tickets_of(session, &release.ticket_id).await? {
        let Some(joined) = row.joined_commit else { continue };
        if git::holds(&tree.repo, &format!("refs/heads/{}", tree.branch), &joined).await?
            && !git::in_base(&tree.repo, &joined, &release.base_branch).await?
        {
            return Ok(true);
        }
    }
    Ok(false)
}

/// The release whose code the ticket's branch holds and that the ticket is not in: it was moved out, the release was
/// closed, or the ticket never was in it.
async fn carried(session: &Session, ticket_id: &str) -> Result<Option<release::Model>, Error> {
    let rows =
        release_ticket::Entity::find().filter(release_ticket::Column::TicketId.eq(ticket_id)).all(session).await?;
    let mut was_in = Vec::new();
    for row in rows {
        let Some(release) = release::Entity::find_by_id(row.release_id.as_str()).one(session).await? else { continue };
        let left = row.state == TicketState::MovedOut.name() || !kb_board::tickets::releases::is_open(&release.state);
        if left && carries(session, &release, ticket_id).await? {
            return Ok(Some(release));
        }
        was_in.push(row.release_id);
    }
    merged_in(session, ticket_id, &was_in).await
}

/// The release that is not released and whose branch was merged into the ticket's branch by hand or by a run, though the
/// ticket is not one of `known`, the releases it is or was in. Only the merges the board made on the branch of a release
/// tell: a commit of the ticket itself may be in a release with another ticket, and stays the ticket's own.
async fn merged_in(session: &Session, ticket_id: &str, known: &[String]) -> Result<Option<release::Model>, Error> {
    let Some(tree) = ai_worktree::Entity::find_by_id(ticket_id).one(session).await? else { return Ok(None) };
    let Some(ticket) = ticket::Entity::find_by_id(ticket_id).one(session).await? else { return Ok(None) };
    let others = release::Entity::find()
        .filter(release::Column::TicketId.is_not_in(known.iter().map(String::as_str).chain([ticket_id])))
        .filter(release::Column::State.ne(ReleaseState::Released.name()))
        .filter(release::Column::BaseBranch.ne(""))
        .all(session)
        .await?;
    let mut new_in: HashMap<String, HashSet<String>> = HashMap::new();
    for release in others {
        let folder = ai_worktree::Entity::find_by_id(release.ticket_id.as_str()).one(session).await?;
        if release.project_id != ticket.project_id && folder.is_none_or(|folder| folder.repo != tree.repo) {
            continue;
        }
        let rows = rows::tickets_of(session, &release.ticket_id).await?;
        let joined: Vec<String> = rows.into_iter().filter_map(|row| row.joined_commit).collect();
        if joined.is_empty() {
            continue;
        }
        if !new_in.contains_key(&release.base_branch) {
            // without the repository nothing is merged or pushed
            if !git::readable(&tree.repo).await {
                return Ok(None);
            }
            let commits = git::not_in_base(&tree.repo, &tree.branch, &release.base_branch).await?;
            new_in.insert(release.base_branch.clone(), commits);
        }
        if joined.iter().any(|commit| new_in[&release.base_branch].contains(commit)) {
            return Ok(Some(release));
        }
    }
    Ok(None)
}

/// Why the ticket is handed over by nobody but a person in git: its branch holds the code of a release it is not in,
/// or of another ticket ([`whose`]), and that work would go along. `None` for every other ticket; the folder of one
/// that held code of a release before is compared with the base branch again. `origin` may be asked for the base branch.
pub(crate) fn held_back<'a>(session: &'a Session, ticket_id: &'a str) -> BoxFuture<'a, Result<Option<String>, Error>> {
    Box::pin(held_back_inner(session, ticket_id))
}

async fn held_back_inner(session: &Session, ticket_id: &str) -> Result<Option<String>, Error> {
    if let Some(why) = release_code(session, ticket_id).await? {
        return Ok(Some(why));
    }
    let Some(tree) = ai_worktree::Entity::find_by_id(ticket_id).one(session).await? else { return Ok(None) };
    let was_in =
        release_ticket::Entity::find().filter(release_ticket::Column::TicketId.eq(ticket_id)).all(session).await?;
    let old = release::Entity::find()
        .filter(release::Column::TicketId.is_in(was_in.iter().map(|row| row.release_id.as_str())))
        .filter(release::Column::Branch.eq(tree.base.as_str()))
        .filter(release::Column::BaseBranch.ne(""))
        .one(session)
        .await?;
    if let Some(release) = old {
        compare_with(session, &[ticket_id.to_string()], &release.base_branch).await?;
    }
    whose::why_ticket(session, ticket_id, true).await
}

/// What [`held_back`] says, and it changes nothing.
pub(crate) fn why_held_back<'a>(
    session: &'a Session,
    ticket_id: &'a str,
) -> BoxFuture<'a, Result<Option<String>, Error>> {
    Box::pin(why_held_back_inner(session, ticket_id))
}

async fn why_held_back_inner(session: &Session, ticket_id: &str) -> Result<Option<String>, Error> {
    match release_code(session, ticket_id).await? {
        Some(why) => Ok(Some(why)),
        None => whose::why_ticket(session, ticket_id, false).await,
    }
}

/// Why the code of a release that is on the ticket's branch holds it back.
async fn release_code(session: &Session, ticket_id: &str) -> Result<Option<String>, Error> {
    let Some(release) = carried(session, ticket_id).await? else { return Ok(None) };
    let row = rows::tickets_of(session, &release.ticket_id).await?.into_iter().find(|r| r.ticket_id == ticket_id);
    if row.is_some_and(|row| row.state == TicketState::In.name()) {
        return Ok(Some(format!(
            "{ticket_id} joined release {}, which was closed. Its code is on the branch {}.",
            release.version, release.branch
        )));
    }
    Ok(Some(foreign_code(session, ticket_id, &release).await?))
}

/// Whether the board starts no run that pushes the ticket's branch, because it holds code that must not be handed over.
/// The work log of the ticket is told why.
pub(crate) async fn keeps_from_pushing(ticket_id: &str) -> bool {
    let session = database::session();
    let said = match why_held_back(&session, ticket_id).await {
        Ok(None) => return false,
        Ok(Some(why)) => say_on(&session, ticket_id, &format!("No run was started for its pull request. {why}")).await,
        Err(err) => Err(err),
    };
    if let Err(err) = said {
        tracing::warn!(target: "kanban.ai.releases", "No run was started on {ticket_id}: {err}");
    }
    true
}

/// Says that the ticket's branch holds code of the release. No command is named: a rebase that leaves some of that code
/// gives it new ids, and then nobody can tell whose it was.
async fn foreign_code(session: &Session, ticket_id: &str, release: &release::Model) -> Result<String, Error> {
    let (version, base) = (&release.version, &release.base_branch);
    let from = own_base(session, release, ticket_id).await?;
    Ok(format!(
        "The branch of {ticket_id} also holds code of release {version} that is not in {base}. First make its branch new \
         from {from}, with only the commits of {ticket_id}."
    ))
}

/// The branch the ticket's own work started from: the one its folder was made from, or the base branch of `release`
/// when it has no folder or started from a release.
async fn own_base(session: &Session, release: &release::Model, ticket_id: &str) -> Result<String, Error> {
    let tree = ai_worktree::Entity::find_by_id(ticket_id).one(session).await?;
    let Some(base) = tree.map(|tree| tree.base).filter(|base| !base.is_empty()) else {
        return Ok(release.base_branch.clone());
    };
    let of_a_release = release::Entity::find().filter(release::Column::Branch.eq(base.as_str())).one(session).await?;
    Ok(if of_a_release.is_some() { release.base_branch.clone() } else { base })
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
    let other = carried(&session, ticket_id).await?.filter(|other| other.ticket_id != key);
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
    let runs = active_runs(&change.session, ticket_id).await?;
    let working = runs.iter().find(|run| run.state != "queued" && run.mode == "work").map(|run| run.id.clone());
    if again {
        let aside = change.row(ticket_id).is_some_and(|row| row.state == TicketState::SetAside.name());
        if aside && state == ReleaseState::Paused {
            return refuse("The release is paused. Let it go on first.");
        }
        change.move_ticket(ticket_id, TicketEvent::TryAgain, Note::default())?;
    } else {
        change.add(ticket_id);
    }
    // a run that is at work already, also one that was started while the ticket was set aside: its end counts
    let waits = [TicketState::Waiting.name(), TicketState::AtWork.name()];
    if working.is_some() && change.row(ticket_id).is_some_and(|row| waits.contains(&row.state.as_str())) {
        change.move_ticket(ticket_id, TicketEvent::RunStarted, Note { run: working, ..Note::default() })?;
    }
    if matches!(state, ReleaseState::Ready | ReleaseState::HandedOver) {
        change.fire(ReleaseEvent::TicketAdded, None)?;
    }
    let approved = (!change.release.base_branch.is_empty()).then(|| change.release.branch.clone());
    let version = change.release.version.clone();
    change.save().await?;
    if let Some(other) = other {
        // said now, as the join will be refused
        let text = format!(
            "Added to release {version}. Its branch also holds code of release {} that is not in {base}. It joins \
             release {version} only once that code is in {base}, or with its branch made new, with only its own \
             commits.",
            other.version,
            base = other.base_branch
        );
        say_on(&session, ticket_id, &text).await?;
    }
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
        "done" => return refuse(format!("{key} is done already. To add it, set it back to In progress first.")),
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
pub fn move_out<'a>(key: &'a str, ticket_id: &'a str) -> BoxFuture<'a, Result<(), Error>> {
    Box::pin(move_out_inner(key, ticket_id))
}

async fn move_out_inner(key: &str, ticket_id: &str) -> Result<(), Error> {
    let session = database::session();
    for_change(&session, key).await?;
    // not in the middle of a merge, and not one that has joined
    let turn = turn_of(key);
    let _one = turn.lock().await;
    let known = joining::write_what_joined(key).await;
    let mut change = Change::open(key).await?;
    let state = change.state()?;
    if matches!(state, ReleaseState::Released | ReleaseState::Closed) {
        next_release(state, ReleaseEvent::TicketAdded).map_err(refused)?;
    }
    let place = change.row(ticket_id).map(rows::place_of).transpose()?;
    if place.is_none() {
        return Err(not_in(&change.session, &change.release, ticket_id).await);
    }
    if known.is_err() && change.row(ticket_id).is_some_and(|row| note_of(row).puts.is_some()) {
        return refuse(
            "The board cannot tell whether it has joined: the repository cannot be read. Bring it back first.",
        );
    }
    let runs = active_runs(&change.session, ticket_id).await?;
    match place {
        // sent there by hand while the ticket was set aside, or not told of yet
        Some(place) if place.state != TicketState::In && runs.iter().any(|run| run.state != "queued") => {
            return refuse("Stop the run first");
        }
        Some(place) if place.state == TicketState::AtWork && runs.is_empty() => {
            change.place(ticket_id, move_out_idle(place), Note::default())?;
        }
        _ => {
            change.move_ticket(ticket_id, TicketEvent::MoveOut, Note::default())?;
        }
    }
    change.settle()?;
    let release = change.release.clone();
    change.save().await?;
    leave(&session, &release, &[ticket_id.to_string()]).await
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
    /// It could not work because the CLI is signed out: not counted, and the release is paused.
    SignedOut,
    /// The AI service was away: not counted, and tried again a little later.
    Away,
    /// It was only asked what its ticket does differently, and had its say: no try.
    Asked,
    /// This person cancelled it.
    Cancelled(String),
}

impl RunEnd {
    /// How a run that has ended counts for the release of its ticket. What the board itself did to it is no failed try.
    pub fn of(run: &ai_run::Model) -> RunEnd {
        let reason = run.ended_reason.clone().unwrap_or_default();
        match (run.state.as_str(), run.stop_code.as_deref()) {
            (_, Some("board_closed" | "reassigned" | "board_fault" | TEAM_STOPPED | AI_PAUSED)) => RunEnd::Closed,
            ("failed", Some("rate_limited")) => RunEnd::Limit,
            ("failed", Some(SERVICE_AWAY)) => RunEnd::Away,
            ("cancelled", _) => RunEnd::Cancelled(run.ended_by.clone().unwrap_or_default()),
            ("failed", _) if says_signed_out(&reason) => RunEnd::SignedOut,
            ("failed", _) if says_away(&reason) => RunEnd::Away,
            ("finished", _) if run.trigger == driving::ASKS => RunEnd::Asked,
            ("finished", _) => {
                let report: serde_json::Value = serde_json::from_str(&run.report).unwrap_or_default();
                if report["status"] == "blocked" { RunEnd::Failed(reason) } else { RunEnd::Well }
            }
            _ => RunEnd::Failed(reason),
        }
    }
}

/// Whether a run's last words say that its CLI is not signed in: no fault of the work.
fn says_signed_out(reason: &str) -> bool {
    let reason = reason.to_lowercase();
    ["not logged in", "please run /login", "claude auth login", "oauth token has expired", "authentication_error"]
        .iter()
        .any(|words| reason.contains(words))
}

/// Whether a run's last words say that the AI service did not answer: no fault of the work. These are the words of the
/// CLI for an error that has no number.
fn says_away(reason: &str) -> bool {
    let reason = reason.to_lowercase();
    let said = [
        "api error: 5",
        "api error: connection",
        "api error: overloaded",
        "api error: repeated 5",
        "api error: request timed out",
        "api error: no response",
        "api error: server error",
        "api error: the response st",
        "api error: part of the response",
        "api error: your computer went to sleep",
        "unable to connect to api",
        "is experiencing high load",
        "overloaded_error",
    ];
    reason.starts_with("request timed out") || said.iter().any(|words| reason.contains(words))
}

/// A change to the row of a ticket in its open release, from what happened to its run. What the table refuses changes
/// nothing: the ticket is where another run or a person has put it. So does the end of a run `run_id` that is not the
/// one at work there, or whose end was told before.
async fn from_run(
    ticket_id: &str,
    run_id: &str,
    event: TicketEvent,
    note: impl FnOnce(Note) -> Note,
) -> Result<(), Error> {
    let found = kb_board::tickets::releases::open_release_with(&database::session(), ticket_id).await?;
    let Some((release, _)) = found else { return Ok(()) };
    let mut change = Change::open(&release.ticket_id).await?;
    let Some(row) = change.row(ticket_id) else { return Ok(()) };
    let before = note_of(row);
    if event != TicketEvent::RunStarted && before.run.as_deref() != Some(run_id) {
        return Ok(());
    }
    let accepted = before.accept.is_some();
    let note = note(before);
    match change.move_ticket(ticket_id, event, note) {
        Ok(_) => change.save().await,
        // set aside, it stays so; but the word of a person was for the code before this run
        Err(Error::Refused(_)) if event == TicketEvent::RunStarted && accepted => {
            change.note(ticket_id, true, |note| {
                *note = Note {
                    text: "A run worked on it after you accepted it. Look at it and accept it again.".into(),
                    works: note.works,
                    puts: note.puts.take(),
                    ..Note::code("refused")
                };
            })?;
            change.save().await
        }
        Err(Error::Refused(_)) => Ok(()),
        Err(err) => Err(err),
    }
}

/// The run `run_id` started on the ticket. A ticket without an open release: nothing happens.
///
/// # Errors
/// A database error.
pub fn run_started<'a>(ticket_id: &'a str, run_id: &'a str) -> BoxFuture<'a, Result<(), Error>> {
    Box::pin(run_started_inner(ticket_id, run_id))
}

async fn run_started_inner(ticket_id: &str, run_id: &str) -> Result<(), Error> {
    // the word of a person was for the code as it was before
    let session = database::session();
    let without = driving::started_without(&session, ticket_id, run_id).await?;
    let only_asks =
        ai_run::Entity::find_by_id(run_id).one(&session).await?.is_some_and(|run| run.trigger == driving::ASKS);
    let note = |before| {
        let mut note = Note { run: Some(run_id.to_string()), accept: None, ..before };
        if note.asked && !only_asks {
            // what it was asked to say is said of this try, not of the one after it
            note.began = Some(kb_base::time::now_iso());
        }
        note.goes_without(&without);
        note
    };
    from_run(ticket_id, run_id, TicketEvent::RunStarted, note).await
}

/// The run `run_id` on the ticket ended. A ticket without an open release: nothing happens. One whose run ended well joins by
/// itself.
///
/// # Errors
/// A database error.
pub fn run_ended<'a>(ticket_id: &'a str, run_id: &'a str, end: RunEnd) -> BoxFuture<'a, Result<(), Error>> {
    Box::pin(run_ended_inner(ticket_id, run_id, end))
}

async fn run_ended_inner(ticket_id: &str, run_id: &str, end: RunEnd) -> Result<(), Error> {
    match end {
        RunEnd::Well => from_run(ticket_id, run_id, TicketEvent::RunEndedWell, |_| Note::default()).await?,
        RunEnd::Failed(why) => {
            let why = kb_base::secrets::redact(&why);
            from_run(ticket_id, run_id, TicketEvent::RunFailed, |_| Note { text: why, ..Note::code("run_failed") })
                .await?;
        }
        RunEnd::Limit => {
            let at = driving::after_the_limit(run_id).await?;
            let note = |note| Note { resume_at: Some(at), outages: 0, ..note };
            from_run(ticket_id, run_id, TicketEvent::RunRests, note).await?;
        }
        RunEnd::Away => driving::service_away(ticket_id, run_id).await?,
        RunEnd::Asked => from_run(ticket_id, run_id, TicketEvent::RunRests, |note| Note { outages: 0, ..note }).await?,
        RunEnd::Closed => from_run(ticket_id, run_id, TicketEvent::RunInterrupted, |note| note).await?,
        RunEnd::SignedOut => {
            from_run(ticket_id, run_id, TicketEvent::RunInterrupted, |note| note).await?;
            driving::pause_signed_out(ticket_id, run_id).await?;
        }
        RunEnd::Cancelled(by) => {
            from_run(ticket_id, run_id, TicketEvent::RunCancelled, |_| Note { by, ..Note::code("stopped") }).await?;
        }
    }
    joining::look();
    driving::look();
    Ok(())
}

/// The last lines a run is told that tries a ticket again.
const TRY_AGAIN: &str = "First write in the work log what is different this time. Record every criterion again after \
                         your last change.";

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
    let told = match note.code.as_str() {
        "missing" => Some(format!("{head} It was sent back with this list:\n- {}", note.missing.join("\n- "))),
        "conflict" => Some(format!(
            "{head} It could not join: both branches change these files: {}. Merge {} into this branch, bring the two \
             together and commit.",
            note.files.join(", "),
            release.branch
        )),
        "run_failed" if !note.text.is_empty() => Some(format!("{head} The last run ended with: {}", note.text)),
        _ => None,
    };
    Ok(told.map(|told| format!("{told}\n{TRY_AGAIN}")))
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
pub fn team_gone<'a>(session: &'a Session, team: &'a member::Model) -> BoxFuture<'a, Result<(), Error>> {
    Box::pin(team_gone_inner(session, team))
}

async fn team_gone_inner(session: &Session, team: &member::Model) -> Result<(), Error> {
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
            let text = format!(
                "{} is not there any more. Give its tickets to another team, then go on.",
                driving::the_team(&team.name)
            );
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

#[cfg(test)]
mod tests {
    use kb_db::sea_orm::ActiveValue::Set;
    use kb_db::sea_orm::TryIntoModel;

    use super::*;

    #[test]
    fn what_the_board_did_to_a_run_is_no_failed_try() {
        let end = |state: &str, code: Option<&str>, report: &str| {
            let mut run = ai_run::new();
            run.project_id = Set("p".into());
            run.member_id = Set("m".into());
            run.state = Set(state.into());
            run.stop_code = Set(code.map(str::to_string));
            run.report = Set(report.into());
            run.ended_reason = Set(Some("why".into()));
            run.ended_by = Set(Some("An".into()));
            let run: ai_run::Model = run.try_into_model().expect("a whole row");
            RunEnd::of(&run)
        };
        for code in ["board_closed", "reassigned", "board_fault", TEAM_STOPPED, AI_PAUSED] {
            assert_eq!(end("failed", Some(code), "{}"), RunEnd::Closed, "{code}");
            assert_eq!(end("cancelled", Some(code), "{}"), RunEnd::Closed, "{code}");
        }
        assert_eq!(end("failed", Some("rate_limited"), "{}"), RunEnd::Limit);
        assert_eq!(end("failed", Some(SERVICE_AWAY), "{}"), RunEnd::Away);
        assert_eq!(end("failed", None, "{}"), RunEnd::Failed("why".into()));
        assert_eq!(end("cancelled", None, "{}"), RunEnd::Cancelled("An".into()));
        assert_eq!(end("finished", None, r#"{"status": "blocked"}"#), RunEnd::Failed("why".into()));
        assert_eq!(end("finished", None, r#"{"status": "done"}"#), RunEnd::Well);
        assert_eq!(end("finished", None, ""), RunEnd::Well);
    }

    #[test]
    fn the_words_of_a_cli_whose_service_is_away_are_known() {
        for said in [
            "API Error: 529 Overloaded",
            "API Error: 500 {\"type\":\"error\"}",
            "API Error: Repeated 529 Overloaded errors",
            "API Error: Overloaded",
            "API Error: Connection error.",
            "API Error: Unable to connect to API (ECONNREFUSED)",
            "Unable to connect to API due to poor internet connection",
            "API Error: Request timed out.",
            "Request timed out",
            "API Error: No response from API",
            "Opus is experiencing high load, please use /model to switch to Sonnet",
        ] {
            assert!(says_away(said), "{said}");
        }
        for words in [
            "Connection lost mid-response",
            "Connection lost before a response was produced",
            "Connection lost while your computer was asleep",
            "Server error mid-response",
            "The response stalled before a response was produced",
            "The response stopped arriving",
            "The response stream was malformed",
            "Part of the response never arrived",
            "Your computer went to sleep mid-response",
            "Your computer went to sleep before a response was produced",
            "Your computer went to sleep or its clock changed while connecting",
        ] {
            assert!(says_away(&format!("API Error: {words}. Try again.")), "{words}");
        }
        for said in [
            "API Error: 400 the prompt is too long",
            "The test failed: request timed out after 5 s",
            "The test failed: the response stream was malformed",
            "Claude Code exited with code 1",
            "why",
        ] {
            assert!(!says_away(said), "{said}");
        }
    }
}
