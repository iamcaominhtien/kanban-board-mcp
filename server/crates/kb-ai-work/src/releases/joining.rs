//! How the work of a ticket gets on the branch of its release.
//!
//! A ticket whose run ended well is `checking`; so is, in effect, one that a person accepted. A task looks for them
//! every two seconds ([`start`]) and makes one try for each: the ticket's folder is committed, what is missing is
//! gathered, the release is merged into it and it is checked again, and then the checked tree goes on the release
//! branch. A try ends in one of four ways: the ticket is in, it is sent back (something is missing, or both branches
//! change the same lines), it stays and says why (nobody's failed try, looked at again by itself), or it does not
//! count any more because a person changed something meanwhile.

use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{LazyLock, Mutex, PoisonError};
use std::time::{Duration, Instant};

use kb_board::tickets::releases as board;
use kb_board::tickets::{MAX_WORK_LOG_NOTE, NewWorkLog, add_work_log};
use kb_db::entities::{ai_run, ai_worktree, release, release_ticket, review_finding, ticket};
use kb_db::sea_orm::{ColumnTrait, Condition, DbErr, EntityTrait, QueryFilter};
use kb_db::{Session, database};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::{Notify, watch};

use super::git::{self, Left, Stopped, named};
use super::last_look::HeldBack;
use super::lock;
use super::rows::{self, Accept, Change, Note, Why, Works, active_runs, folder, note_of};
use super::states::{ReleaseEvent, ReleaseState, TicketEvent, TicketState, next_release, next_ticket};
use super::{Asker, Error, NOT_FOR_A_RUN, for_change, not_in, refuse, refused, turn_of};
use crate::checks::{self, Verdict, changes, short};
use crate::freshness::{self, Freshness};
use crate::worktrees::{self, Prepare, Start};

/// How long the request to join waits for the end of the try.
const ANSWER_WITHIN: Duration = Duration::from_secs(25);
/// Why a ticket with a run does not join yet.
const TEAM_AT_WORK: &str = "The team is at work on this ticket. It joins when the run has ended.";
/// How often the board looks for tickets that can join.
const EVERY: Duration = Duration::from_secs(2);
/// How long a ticket rests after a try that something stood in the way of.
const REST: Duration = Duration::from_secs(20);
/// How long it rests while a run works in one of the folders.
const REST_FOR_A_RUN: Duration = Duration::from_secs(3);
/// How long after the end of a run the board says it itself, when nobody else has.
const SAID_BY_NOW: Duration = Duration::from_secs(60);
/// How often a try looks again because one of the two branches has moved.
const MOST_ROUNDS: usize = 10;
/// Who the checks of a join are asked by.
pub(super) const BOARD: &str = "Kanban Board";
const REASON_FIRST: &str = "Write a reason first";

tokio::task_local! {
    static THE_JOIN: ();
}

/// Whether the current task is a join: what it does in the folders is not held up by itself.
pub(super) fn is_the_join() -> bool {
    THE_JOIN.try_with(|()| ()).is_ok()
}

/// What a request to join gets back.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Joined {
    /// The ticket is in the release.
    In,
    /// It is still on its way; it goes on without the request.
    Going,
}

/// How a try ended.
#[derive(Debug, Clone, PartialEq, Eq)]
enum End {
    In,
    Missing(Vec<String>),
    Conflict(Vec<String>),
    /// Something stands in the way; it is tried again.
    Refused(String),
    /// A run works in one of the folders.
    Busy(String),
    /// A command of the checks does not exist: the release is paused.
    CouldNotRun(String),
    /// The ticket does not join any more, or the board is closing.
    Off,
    /// A person accepted it meanwhile: the try starts again.
    Again,
}

/// Why a try stops before the ticket is in.
enum Stop {
    End(End),
    Error(Error),
}

impl<E: Into<Error>> From<E> for Stop {
    fn from(err: E) -> Self {
        match err.into() {
            // git and the checks refuse with a sentence: that is something in the way, not a fault
            Error::Refused(text) => Stop::End(End::Refused(text)),
            err => Stop::Error(err),
        }
    }
}

impl From<Stopped> for Stop {
    fn from(why: Stopped) -> Self {
        Stop::End(match why {
            Stopped::Conflict(files) => End::Conflict(files),
            Stopped::Refused(text) => End::Refused(text),
        })
    }
}

/// How often the first try of an accepted ticket looks whether its folder is free, twice a second.
const MOST_LOOKS: usize = 20;
/// Said when the board stopped before it had tied the word of a person to a commit.
const ACCEPT_AGAIN: &str = "The board stopped before it could join. Look at it and accept it again.";

type Tries = HashMap<(String, String), watch::Receiver<Option<End>>>;

/// The tries that are on their way: release and ticket, and how each ends.
static TRIES: LazyLock<Mutex<Tries>> = LazyLock::new(Default::default);
/// The tickets that rest, and until when.
static RESTS: LazyLock<Mutex<HashMap<(String, String), Instant>>> = LazyLock::new(Default::default);
static LOOK: LazyLock<Notify> = LazyLock::new(Notify::new);
static CLOSING: AtomicBool = AtomicBool::new(false);
/// How often the board was started in this process, and when the last time.
static STARTED: Mutex<(u64, String)> = Mutex::new((0, String::new()));
/// The start of the board and the turn of its lock for which what another server left was put right.
static PUT_RIGHT: tokio::sync::Mutex<Option<(u64, u64)>> = tokio::sync::Mutex::const_new(None);

fn locked<T>(slot: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    slot.lock().unwrap_or_else(PoisonError::into_inner)
}

pub(super) fn closing() -> bool {
    CLOSING.load(Ordering::Relaxed)
}

/// Something changed that a ticket may have waited for: the board looks at once.
pub(super) fn look() {
    locked(&RESTS).clear();
    LOOK.notify_one();
}

/// Puts right what the last run of the board left, and looks for tickets that can join from now on. A merge that was
/// open is taken back when its ticket is tried again, before anything else happens in the folder.
pub fn start() {
    CLOSING.store(false, Ordering::Relaxed);
    {
        let mut started = locked(&STARTED);
        *started = (started.0 + 1, kb_base::time::now_iso());
    }
    lock::open();
    tokio::spawn(kb_base::ctx::scope(async {
        while !closing() {
            if let Err(err) = pass().await {
                tracing::error!(target: "kanban.ai.releases", "The releases were not looked at: {err}");
            }
            let _ = tokio::time::timeout(EVERY, LOOK.notified()).await;
        }
    }));
}

/// One look, if this server has the lock and there is something to look at.
async fn pass() -> Result<(), Error> {
    let start = locked(&STARTED).0;
    let seen_before = PUT_RIGHT.lock().await.is_some_and(|(of, _)| of == start);
    if something_to_do(&database::session(), seen_before).await? && ready().await? {
        look_once().await?;
    }
    Ok(())
}

/// Whether this server may work on the releases: it has the lock, and what the server before it left is put right. A
/// merge of a server that still works is never touched.
///
/// # Errors
/// A database error.
pub async fn ready() -> Result<bool, Error> {
    let mut put_right = PUT_RIGHT.lock().await;
    let Some(turn) = lock::turn().await? else { return Ok(false) };
    let (start, since) = locked(&STARTED).clone();
    if *put_right == Some((start, turn)) {
        return Ok(true);
    }
    // a try of our own from before another server had the lock comes to its end first
    if !locked(&TRIES).is_empty() {
        return Ok(false);
    }
    recover(&since).await?;
    *put_right = Some((start, turn));
    Ok(true)
}

/// Whether a release runs, or something is left to write down of one that does not. The first time any release
/// that was approved and is open counts. Without it the lock is not taken: that is a write, and a board without
/// releases leaves its database alone.
async fn something_to_do(session: &Session, seen_before: bool) -> Result<bool, DbErr> {
    // nothing has been put in a draft yet
    let approved = [ReleaseState::Running, ReleaseState::Paused, ReleaseState::Ready, ReleaseState::HandedOver];
    let approved = release::Column::State.is_in(approved.map(ReleaseState::name));
    let open = release::Entity::find().filter(approved).all(session).await?;
    if open.is_empty() || !seen_before {
        return Ok(!open.is_empty());
    }
    if open.iter().any(|release| release.state == ReleaseState::Running.name()) {
        return Ok(true);
    }
    let noted = |what: &str| release_ticket::Column::Reason.contains(format!("\"{what}\""));
    let left = release_ticket::Entity::find()
        .filter(release_ticket::Column::ReleaseId.is_in(open.iter().map(|release| release.ticket_id.as_str())))
        .filter(release_ticket::Column::State.ne(TicketState::In.name()))
        .filter(Condition::any().add(noted("puts")).add(noted("works")).add(noted("run")))
        .one(session)
        .await?;
    Ok(left.is_some())
}

/// Starts nothing more, waits (at most ten seconds) until no merge is in the middle, and gives the lock back.
pub async fn shutdown() {
    CLOSING.store(true, Ordering::Relaxed);
    LOOK.notify_one();
    for _ in 0..200 {
        if locked(&TRIES).is_empty() {
            if let Err(err) = lock::free().await {
                tracing::warn!(target: "kanban.ai.releases", "Another server goes on in half a minute: {err}");
            }
            return;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
}

/// No try of the last run goes on: its folders are free again and its merges are taken back, and each release ticket
/// gets the status of its release. `since` is when this board started.
async fn recover(since: &str) -> Result<(), Error> {
    let session = database::session();
    let open = release::Entity::find().filter(release::Column::State.is_not_in(board::ENDED)).all(&session).await?;
    // one that a later version of the board wrote is not ours to put right
    for release in open.into_iter().filter(|release| rows::release_state(release).is_ok()) {
        // before the notes that hold the folders are taken away: a person may move a ticket out from then on
        let known = write_what_joined(&release.ticket_id).await;
        if let Err(err) = &known {
            // one repository that cannot be read holds up no other release
            tracing::error!(target: "kanban.ai.releases", "What joined {} is not known: {err}", release.ticket_id);
        }
        let mut change = Change::open(&release.ticket_id).await?;
        let held: Vec<String> =
            change.rows().filter(|row| note_of(row).works.is_some()).map(|row| row.ticket_id.clone()).collect();
        for ticket_id in std::iter::once(&release.ticket_id).filter(|_| !held.is_empty()).chain(&held) {
            // while the note still holds the folder: no run starts in an open merge
            if let Some(row) = folder(&session, ticket_id).await? {
                if let Err(why) = take_back(ticket_id, &row).await {
                    tracing::warn!(target: "kanban.ai.releases", "The merge in the folder of {ticket_id}: {why:?}");
                }
            }
        }
        // a word given since this board started holds; at worst another server was killed while it tied it, and then
        // it is tied to what is in the folder now
        let not_tied: Vec<String> = change
            .rows()
            .filter(|row| {
                note_of(row).accept.is_some_and(|accept| accept.at.is_none() && accept.given.as_str() < since)
            })
            .map(|row| row.ticket_id.clone())
            .collect();
        for ticket_id in not_tied {
            change.note(&ticket_id, true, |note| {
                note.accept = None;
                note.code = "refused".into();
                note.text = ACCEPT_AGAIN.into();
            })?;
        }
        for ticket_id in held {
            change.note(&ticket_id, true, |note| {
                note.works = None;
                if known.is_ok() {
                    note.puts = None;
                }
            })?;
        }
        change.save().await?;
        rows::follow_release(&release).await?;
    }
    tell_lost_ends(Duration::ZERO).await
}

/// Writes down the joins that are on the release branch and not in the list: the board was closed, or the database
/// could not be written, between the two. To be called while nothing is put on that branch ([`turn_of`]).
pub(super) async fn write_what_joined(release_id: &str) -> Result<(), Error> {
    let session = database::session();
    for row in rows::tickets_of(&session, release_id).await? {
        let Some(head) = note_of(&row).puts.filter(|_| row.state != TicketState::In.name()) else { continue };
        let Some(merge) = made(&session, release_id, &head).await? else { continue };
        came_in(&session, release_id, &row.ticket_id, &head, &merge).await?;
    }
    Ok(())
}

/// The merge the board made of the checked commit `head` on the branch of the release, `None` when there is none.
async fn made(session: &Session, release_id: &str, head: &str) -> Result<Option<String>, Error> {
    let release = release::Entity::find_by_id(release_id).one(session).await?;
    let tree = ai_worktree::Entity::find_by_id(release_id).one(session).await?;
    let (Some(release), Some(tree)) = (release, tree) else { return Ok(None) };
    if !git::readable(&tree.repo).await {
        return Err(Error::Refused(format!("The board cannot read the repository {}.", tree.repo)));
    }
    let Some(merge) = git::merge_of(&tree.repo, &release.branch, head).await? else { return Ok(None) };
    // another tree is a merge somebody made by hand: it says nothing about checks
    Ok(git::same_tree(&tree.repo, &merge, head).await?.then_some(merge))
}

/// Writes that the ticket is in, with the commit `merge` of the release branch, which holds its commit `head`.
async fn came_in(session: &Session, release_id: &str, ticket_id: &str, head: &str, merge: &str) -> Result<(), Error> {
    let mut change = Change::open(release_id).await?;
    change.joined(ticket_id, merge)?;
    change.settle()?;
    let version = change.release.version.clone();
    change.save().await?;
    if let Err(err) = rows::free_port(session, ticket_id).await {
        tracing::warn!(target: "kanban.ai.releases", "The port of {ticket_id} was not freed: {err}");
    }
    tracing::info!(
        target: "kanban.ai.releases",
        "{ticket_id} joined release {version} with {} as {}", short(head), short(merge)
    );
    Ok(())
}

/// Tells the releases of runs that ended `ago` or longer and that they did not hear of: the board was closed, or the
/// database could not be written, before it was said.
async fn tell_lost_ends(ago: Duration) -> Result<(), Error> {
    let session = database::session();
    let at_work = release_ticket::Entity::find()
        .filter(release_ticket::Column::State.eq(TicketState::AtWork.name()))
        .filter(release_ticket::Column::Reason.contains("\"run\""))
        .all(&session)
        .await?;
    for row in at_work {
        let Some(run) = note_of(&row).run else { continue };
        let Some(run) = ai_run::Entity::find_by_id(run).one(&session).await? else { continue };
        let ended = run.ended_at.as_deref().and_then(|at| chrono::DateTime::parse_from_rfc3339(at).ok());
        let long_ago = ended.is_some_and(|at| {
            (kb_base::time::now().signed_duration_since(at)).to_std().is_ok_and(|passed| passed >= ago)
        });
        if worktrees::RUN_ENDED.contains(&run.state.as_str()) && long_ago {
            tracing::info!(target: "kanban.ai.releases", "The end of the run on {} is told late", row.ticket_id);
            super::run_ended(&row.ticket_id, &run.id, super::RunEnd::of(&run)).await?;
        }
    }
    Ok(())
}

/// Takes back a merge of the board that is open in the folder; one that was finished is noted.
async fn take_back(ticket_id: &str, row: &ai_worktree::Model) -> Result<(), Stopped> {
    if let Left::Finished { merge, .. } = git::clean_up(&row.path).await? {
        worktrees::note_board_commit(ticket_id, &merge, freshness::RELEASE_MERGE, None).await?;
    }
    Ok(())
}

/// Writes down the joins of the releases that have one in no row, also of a paused one.
async fn look_for_lost_joins(session: &Session) -> Result<(), Error> {
    let puts = release_ticket::Entity::find()
        .filter(release_ticket::Column::State.ne(TicketState::In.name()))
        .filter(release_ticket::Column::Reason.contains("\"puts\""))
        .all(session)
        .await?;
    for row in puts.into_iter().filter(|row| note_of(row).works.is_none()) {
        let turn = turn_of(&row.release_id);
        let _one = turn.lock().await;
        if let Err(err) = write_what_joined(&row.release_id).await {
            say_once(&row.release_id, &format!("What joined {} is not known: {err}", row.release_id));
        }
    }
    Ok(())
}

/// Writes an error about a release to the log, once until it is another one: the board looks every two seconds.
fn say_once(release_id: &str, text: &str) {
    static SAID: LazyLock<Mutex<HashMap<String, String>>> = LazyLock::new(Default::default);
    if locked(&SAID).insert(release_id.to_string(), text.to_string()).as_deref() != Some(text) {
        tracing::error!(target: "kanban.ai.releases", "{text}");
    }
}

/// Pauses a running release whose branch is gone or does not hold what joined any more: a person changed it in git, and
/// no row may say "In" for code that is not there. It is looked at again when the branch has moved.
async fn pause_without_code(session: &Session, release: &release::Model) -> Result<(), Error> {
    static SEEN: LazyLock<Mutex<HashMap<String, String>>> = LazyLock::new(Default::default);
    let Some(tree) = ai_worktree::Entity::find_by_id(release.ticket_id.as_str()).one(session).await? else {
        return Ok(());
    };
    // with the number of joins: a branch set back right after a join may be on a commit that was seen before it
    let joined = rows::tickets_of(session, &release.ticket_id).await?;
    let joined = joined.iter().filter(|row| row.state == TicketState::In.name()).count();
    // a repository that cannot be read has no tip; `lost_code` says so
    let tip = if git::readable(&tree.repo).await { git::tip(&tree.repo, &release.branch).await? } else { None };
    let seen = tip.map(|tip| format!("{tip} {joined}"));
    if seen.is_some() && locked(&SEEN).get(&release.ticket_id) == seen.as_ref() {
        return Ok(());
    }
    // the rows are read before the branch, so a join in between cannot look like a loss
    let Some(text) = lost_code(session, release).await? else {
        if let Some(seen) = seen {
            locked(&SEEN).insert(release.ticket_id.clone(), seen);
        }
        return Ok(());
    };
    locked(&SEEN).remove(&release.ticket_id);
    let mut change = Change::open(&release.ticket_id).await?;
    if change.state()? != ReleaseState::Running {
        return Ok(());
    }
    tracing::warn!(target: "kanban.ai.releases", "Release {} is paused: {text}", release.version);
    change.fire(ReleaseEvent::CouldNotRun, Some(Why::new("branch", "", text)))?;
    change.save().await
}

/// What the branch of the release has lost, as a sentence that says how to bring it back; `None` when it holds the code
/// of every ticket that is in.
pub(super) async fn lost_code(session: &Session, release: &release::Model) -> Result<Option<String>, Error> {
    let mut joined: Vec<(String, String, String)> = rows::tickets_of(session, &release.ticket_id)
        .await?
        .into_iter()
        .filter(|row| row.state == TicketState::In.name())
        .filter_map(|row| Some((row.joined_at.unwrap_or_default(), row.ticket_id, row.joined_commit?)))
        .collect();
    joined.sort();
    let Some(tree) = ai_worktree::Entity::find_by_id(release.ticket_id.as_str()).one(session).await? else {
        return Ok(None);
    };
    if !git::readable(&tree.repo).await {
        return Ok(Some(format!(
            "The board cannot read the repository {}. Bring it back, then go on. Or close this release.",
            tree.repo
        )));
    }
    let branch = &release.branch;
    // twelve letters name a commit in any repository of a normal size, and fit in the note on a phone
    let last = joined.last().map(|(_, _, commit)| commit.get(..12).unwrap_or(commit));
    let Some(tip) = git::tip(&tree.repo, branch).await? else {
        let from = last.unwrap_or(&release.base_branch);
        return Ok(Some(format!(
            "The branch {branch} is gone. Bring it back with git branch {branch} {from}, then go on. Or close this \
             release."
        )));
    };
    let mut lost = Vec::new();
    for (_, ticket_id, commit) in &joined {
        if !git::holds(&tree.repo, &tip, commit).await? {
            lost.push(ticket_id.clone());
        }
    }
    let Some(last) = last.filter(|_| !lost.is_empty()) else { return Ok(None) };
    let path = &tree.path;
    let merge = format!("git -C {path:?} merge {last}");
    let there = tree.state != "removed" && Path::new(path).join(".git").exists();
    let command =
        if there { merge } else { format!("git worktree prune && git worktree add {path:?} {branch} && {merge}") };
    Ok(Some(format!(
        "The branch {branch} was changed in git and does not hold the code of {} any more. Bring it back with {command} \
         in {}, then go on. Or close this release.",
        git::named(&lost),
        tree.repo
    )))
}

/// Starts a try for every ticket that waits to join and does not rest.
async fn look_once() -> Result<(), Error> {
    let session = database::session();
    look_for_lost_joins(&session).await?;
    tell_lost_ends(SAID_BY_NOW).await?;
    let running =
        release::Entity::find().filter(release::Column::State.eq(ReleaseState::Running.name())).all(&session).await?;
    for release in &running {
        // one release never holds up the others
        if let Err(err) = pause_without_code(&session, release).await {
            say_once(&release.ticket_id, &format!("Release {} was not looked at: {err}", release.version));
        }
    }
    let waiting = release_ticket::Entity::find()
        .filter(release_ticket::Column::ReleaseId.is_in(running.iter().map(|release| release.ticket_id.as_str())))
        .filter(
            Condition::any()
                .add(release_ticket::Column::State.eq(TicketState::Checking.name()))
                .add(release_ticket::Column::State.eq(TicketState::SetAside.name())),
        )
        .all(&session)
        .await?;
    for row in waiting {
        if row.state == TicketState::SetAside.name() && note_of(&row).accept.is_none() {
            continue;
        }
        let key = (row.release_id, row.ticket_id);
        let rests = locked(&RESTS).get(&key).is_some_and(|until| *until > Instant::now());
        if !rests {
            begin(key.0, key.1);
        }
    }
    Ok(())
}

/// The try of this ticket: the one that is on its way, or a new one.
fn begin(release_id: String, ticket_id: String) -> watch::Receiver<Option<End>> {
    let mut tries = locked(&TRIES);
    let key = (release_id, ticket_id);
    if let Some(going) = tries.get(&key) {
        return going.clone();
    }
    let (tell, told) = watch::channel(None);
    if closing() {
        let _ = tell.send(Some(End::Off));
        return told;
    }
    tries.insert(key.clone(), told.clone());
    drop(tries);
    // a context of its own: what the board does here is not done by the person whose request started it
    tokio::spawn(kb_base::ctx::scope(THE_JOIN.scope((), async move {
        let _token = kb_base::activity::set_actor(Some(BOARD));
        let end = {
            // also when the try panics, the ticket can be tried again
            let _gone = Gone(key.clone());
            try_it(&key.0, &key.1).await
        };
        let _ = tell.send(Some(end));
        LOOK.notify_one();
    })));
    told
}

/// Takes the try off the list when it is dropped.
struct Gone((String, String));

impl Drop for Gone {
    fn drop(&mut self) {
        locked(&TRIES).remove(&self.0);
    }
}

fn rest(release_id: &str, ticket_id: &str, time: Duration) {
    locked(&RESTS).insert((release_id.to_string(), ticket_id.to_string()), Instant::now() + time);
}

/// The held files a person is shown, with the mark their word is tied to.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct HeldShown {
    /// Their paths, in the order the sentence counts them.
    pub files: Vec<String>,
    /// Stands for these paths with what they held.
    pub mark: String,
    /// The sentence that names them.
    pub said: String,
}

impl HeldShown {
    /// What to show of `held`; `None` when nothing is held.
    pub(super) fn of(held: &HeldBack) -> Option<Self> {
        (!held.files.is_empty()).then(|| Self {
            files: held.files.iter().map(|one| one.path.clone()).collect(),
            mark: mark_of_list(&held.files),
            said: held.said.clone(),
        })
    }
}

/// The mark of a list of held files: another path, or other content, gives another mark.
fn mark_of_list(files: &[worktrees::Fine]) -> String {
    let list: Vec<(&str, &[String])> = files.iter().map(|one| (one.path.as_str(), one.blobs.as_slice())).collect();
    kb_ai::guard::sha256_hex(serde_json::to_string(&list).unwrap_or_default().as_bytes())
}

/// Refuses a word about held files unless it is about exactly `held`: `seen` is the mark of the list the person was
/// shown, `None` when they were shown none.
///
/// # Errors
/// [`Error::Refused`] when the list they saw is not the one held.
pub(super) fn seen_these(held: Option<&HeldBack>, seen: Option<&str>) -> Result<(), Error> {
    let mark = held.and_then(HeldShown::of).map(|held| held.mark);
    if seen == mark.as_deref() { Ok(()) } else { refuse(LIST_CHANGED) }
}

/// The files that the commits up to `head` of a ticket's branch may not push, but for those a person called fine.
async fn held_in(
    session: &Session,
    release: &release::Model,
    ticket_id: &str,
    repo: &str,
    head: &str,
) -> Result<Option<HeldBack>, Error> {
    let other = |e: worktrees::Error| Error::Other(e.to_string());
    let base = &release.base_branch;
    let pushed = format!("origin/{base}");
    let not = [release.branch.as_str(), base, &pushed];
    let found = worktrees::in_history(repo, head, &not).await.map_err(other)?;
    let rows = rows::tickets_of(session, &release.ticket_id).await?;
    let fine = rows.iter().find(|row| row.ticket_id == ticket_id).map(|row| note_of(row).fine).unwrap_or_default();
    let found = worktrees::not_said_fine(repo, head, &not, found, &fine).await.map_err(other)?;
    if found.is_empty() {
        return Ok(None);
    }
    let said = worktrees::in_commits(&found);
    let files = worktrees::looked_at(repo, head, &not, &found).await.map_err(other)?;
    Ok(Some(HeldBack { said, files }))
}

/// Puts what is held now in the place of what the row named: its sentence in the lines of the row, and its files.
fn name_anew(note: &mut Note, held: Option<HeldBack>) {
    let held = held.unwrap_or_default();
    let old = note.named.take().map(|named| named.said).filter(|said| !said.is_empty());
    if let Some(old) = old {
        for line in note.missing.iter_mut().chain([&mut note.text]) {
            *line = line.replace(&old, &held.said);
        }
        note.missing.retain(|line| !line.trim().is_empty());
    }
    let new = &held.said;
    if !new.is_empty() && !note.missing.iter().chain([&note.text]).any(|line| line.contains(new)) {
        note.missing.push(new.clone());
    }
    note.named = Some(held);
}

/// Looks at what holds a ticket's branch now and, when its row names something else, names it anew: a person's word is
/// checked, at their click, against the code as it is.
///
/// Returns what is held, `None` when nothing is. A ticket without a folder or a branch keeps what its row names.
///
/// # Errors
/// An unknown release, or git or the database cannot be asked.
pub async fn held_now(key: &str, ticket_id: &str) -> Result<Option<HeldShown>, Error> {
    let session = database::session();
    let release = for_change(&session, key).await?;
    let rows = rows::tickets_of(&session, key).await?;
    let Some(row) = rows.iter().find(|row| row.ticket_id == ticket_id) else { return Ok(None) };
    let named = shown_and_held(&note_of(row)).cloned().filter(|held| !held.files.is_empty());
    let Some(tree) = folder(&session, ticket_id).await? else { return Ok(named.as_ref().and_then(HeldShown::of)) };
    let unread =
        |why: String| Error::Refused(format!("The board cannot read the repository, so it took nothing: {why}"));
    let tip = git::tip(&tree.repo, &tree.branch).await.map_err(|e| unread(e.to_string()))?;
    let Some(head) = tip else { return Ok(named.as_ref().and_then(HeldShown::of)) };
    let held = held_in(&session, &release, ticket_id, &tree.repo, &head).await.map_err(|e| unread(e.to_string()))?;
    if named != held {
        let mut change = Change::open(key).await?;
        change.note(ticket_id, true, |note| name_anew(note, held.clone()))?;
        change.save().await?;
    }
    Ok(held.as_ref().and_then(HeldShown::of))
}

/// What a person reads when the list they accepted is not the one the board holds.
pub const LIST_CHANGED: &str = "The held files changed since they were listed. Look at the list again, then accept.";

/// A person's word that a ticket joins as it is.
#[derive(Debug, Clone, Copy)]
pub struct Word<'a> {
    /// Why it is good enough.
    pub reason: &'a str,
    /// The mark of the held files they were shown; `None` when they were shown none.
    pub seen: Option<&'a str>,
}

impl<'a> From<&'a str> for Word<'a> {
    fn from(reason: &'a str) -> Self {
        Self { reason, seen: None }
    }
}

/// Joins the ticket to the release; with `accept` as it is, whatever its checks say.
///
/// # Errors
/// An unknown release or ticket, a person who may not, a run that wants to accept, no reason, a release or a ticket
/// that is not at that point ([`Error::Refused`]), or something that is missing ([`Error::Missing`]).
pub async fn join(
    key: &str,
    ticket_id: &str,
    by: &str,
    asker: Asker,
    accept: Option<Word<'_>>,
) -> Result<Joined, Error> {
    if accept.is_some() && asker == Asker::Run {
        return Err(Error::Forbidden(NOT_FOR_A_RUN.into()));
    }
    let mut told = ask_to_join(key, ticket_id, by, accept).await?;
    let end = match tokio::time::timeout(ANSWER_WITHIN, told.wait_for(Option::is_some)).await {
        Err(_) => return Ok(Joined::Going),
        Ok(Err(_)) => return Err(Error::Other("The board could not join this ticket. See the log.".into())),
        Ok(Ok(end)) => end.clone(),
    };
    let missing =
        |missing: Vec<String>| Err(Error::Missing { detail: format!("{ticket_id} cannot join yet"), missing });
    match end {
        Some(End::In) => Ok(Joined::In),
        Some(End::Missing(list)) => missing(list),
        Some(End::Conflict(files)) => missing(vec![both_change(&files)]),
        Some(End::Refused(text) | End::Busy(text) | End::CouldNotRun(text)) => refuse(text),
        Some(End::Off | End::Again) | None => Ok(Joined::Going),
    }
}

/// Takes the ticket as it is, for the reason a person gave, and does not wait for the join.
///
/// # Errors
/// As [`join`], but for what only the try finds out.
pub async fn accept(key: &str, ticket_id: &str, by: &str, word: Word<'_>) -> Result<(), Error> {
    ask_to_join(key, ticket_id, by, Some(word)).await.map(|_| ())
}

/// Writes on a ticket who said that `files` are fine, in its work log and its Activity: the first of them by name, how
/// many more there are, and the mark of the whole list.
pub(super) async fn note_who_called_fine(ticket_id: &str, by: &str, files: &[worktrees::Fine]) -> Result<(), Error> {
    let other = |e: kb_board::tickets::Error| Error::Other(e.to_string());
    let (paths, mark) = (first_named(files), mark_of_list(files));
    let note = format!("{by} looked at {paths} and said they are fine to push. The mark of the list is {mark}.");
    let entry = NewWorkLog {
        author: by,
        role: "Other",
        note: &note,
        kind: "resolved",
        pinned: false,
        attachments: None,
        linked_branch: None,
        linked_test_case: None,
    };
    add_work_log(&database::session(), ticket_id, entry).await.map_err(other)?;
    let field = format!("Held files, fine by {by}");
    let said = format!("{paths} (mark {mark})");
    kb_board::tickets::releases::note_activity(&database::session(), ticket_id, &field, "held back", &said)
        .await
        .map_err(other)
}

/// The first paths of `files` by name and how many more there are: a long list is not written out.
fn first_named(files: &[worktrees::Fine]) -> String {
    const NAMED: usize = 20;
    // room in a work log entry for the sentence around the list
    const MOST: usize = MAX_WORK_LOG_NOTE - 500;
    let mut said = String::new();
    let mut named = 0;
    for one in files.iter().take(NAMED) {
        let path = format!("`{}`", one.path);
        if named > 0 {
            if said.len() + 2 + path.len() > MOST {
                break;
            }
            said.push_str(", ");
        }
        said.push_str(&path);
        named += 1;
    }
    if files.len() > named {
        said.push_str(&format!(" and {} more", files.len() - named));
    }
    said
}

/// Refuses while a run of the ticket is at work or waits: a person's word is for the code as it is, not for what a
/// run still writes.
async fn no_run(session: &Session, ticket_id: &str) -> Result<(), Error> {
    let runs = active_runs(session, ticket_id).await?;
    if runs.iter().any(|run| run.state != "queued") {
        return refuse("A run is at work on this ticket. Accept it when the run has ended, or stop the run first.");
    }
    if !runs.is_empty() {
        return refuse("A run on this ticket waits to start. Cancel it first, or accept it when the run has ended.");
    }
    Ok(())
}

/// Looks whether the ticket can join, writes the word of a person down and begins the try.
async fn ask_to_join(
    key: &str,
    ticket_id: &str,
    by: &str,
    accept: Option<Word<'_>>,
) -> Result<watch::Receiver<Option<End>>, Error> {
    let session = database::session();
    let release = for_change(&session, key).await?;
    let reason = accept.map(|word| word.reason.trim());
    if reason == Some("") {
        return refuse(REASON_FIRST);
    }
    let state = rows::release_state(&release)?;
    let paused = state == ReleaseState::Paused;
    let found = rows::tickets_of(&session, key).await?.into_iter().find(|row| row.ticket_id == ticket_id);
    let Some(row) = found else { return Err(not_in(&session, &release, ticket_id).await) };
    let place = rows::place_of(&row)?;
    if matches!(state, ReleaseState::Draft | ReleaseState::Released | ReleaseState::Closed) {
        next_release(state, ReleaseEvent::Pause).map_err(refused)?;
    }
    let event = if reason.is_some() { TicketEvent::Accepted } else { TicketEvent::Joined };
    // one that was accepted already is on its way, wherever it stands
    if note_of(&row).accept.is_none() || place.state == TicketState::In {
        next_ticket(place, event).map_err(refused)?;
    }
    if paused {
        return refuse("The release is paused. Let it go on first.");
    }
    if let Some(reason) = reason {
        let mut change = Change::open(key).await?;
        let Some(now) = change.row(ticket_id).map(rows::place_of).transpose()? else {
            return refuse(format!("{ticket_id} is not in release {}.", release.version));
        };
        next_ticket(now, TicketEvent::Accepted).map_err(refused)?;
        no_run(&change.session, ticket_id).await?;
        // looked at now, and written on the row when it is not what the row named; in a transaction of its own
        drop(change);
        held_now(key, ticket_id).await?;
        change = Change::open(key).await?;
        no_run(&change.session, ticket_id).await?;
        let held = change.row(ticket_id).and_then(|row| shown_and_held(&rows::note_of(row)).cloned());
        let held = held.filter(|held| !held.files.is_empty());
        seen_these(held.as_ref(), accept.and_then(|word| word.seen))?;
        let fine = held.map(|held| held.files).unwrap_or_default();
        let accept = Accept {
            by: by.to_string(),
            reason: kb_base::secrets::redact(reason),
            given: kb_base::time::now_iso(),
            at: None,
        };
        // written down before it counts; the log is its own transaction, so this one is given up and opened anew
        if !fine.is_empty() {
            drop(change);
            note_who_called_fine(ticket_id, by, &fine).await?;
            change = Change::open(key).await?;
            no_run(&change.session, ticket_id).await?;
            // and it counts only while the ticket is held for the files that were written down
            let note = change.row(ticket_id).map(rows::note_of).unwrap_or_default();
            if shown_and_held(&note).map(|held| &held.files) != Some(&fine) {
                return refuse(LIST_CHANGED);
            }
        }
        change.note(ticket_id, true, |note| {
            note.accept = Some(accept);
            note.fine.extend(fine);
        })?;
        change.save().await?;
        // what they would say does not matter any more
        checks::stop_all(ticket_id, by).await?;
    }
    locked(&RESTS).remove(&(key.to_string(), ticket_id.to_string()));
    if !ready().await? {
        // the server that has the lock, or gets it, finds it by itself
        return Ok(watch::channel(Some(End::Off)).1);
    }
    Ok(begin(key.to_string(), ticket_id.to_string()))
}

/// The files that the row has named as holding the ticket back, as they were when it did, so that the accept of a
/// person is their word for these. None while the row does not show them: the try then does, and the next accept is for
/// them.
pub(super) fn shown_and_held(note: &Note) -> Option<&HeldBack> {
    let named = note.named.as_ref()?;
    let shows = |line: &String| line.contains(&named.said);
    note.missing.iter().chain([&note.text]).any(shows).then_some(named)
}

/// The sentence about files that both branches change.
fn both_change(files: &[String]) -> String {
    let what = if files.len() == 1 { "this file" } else { "these files" };
    format!("Both branches change {what}: {}", named(files))
}

/// One try, from the note that holds the folder to what follows from its end.
async fn try_it(release_id: &str, ticket_id: &str) -> End {
    loop {
        let before = lock::turn().await;
        let mut word = None;
        let end = match attempt(release_id, ticket_id, &mut word).await {
            Ok(()) => End::In,
            Err(Stop::End(end)) => end,
            Err(Stop::Error(err)) => {
                tracing::error!(target: "kanban.ai.releases", "{ticket_id} did not join {release_id}: {err}");
                End::Refused("The board could not join this ticket. It tries again; the log says more.".into())
            }
        };
        // another server took over while this one stood still: what becomes of the ticket is its business
        if end != End::In && !closing() {
            if let (Ok(before), Ok(after)) = (before, lock::turn().await) {
                if before != after {
                    return end;
                }
            }
        }
        let settled = settle(release_id, ticket_id, &end, word.as_deref()).await;
        if let Err(err) = settled {
            tracing::error!(target: "kanban.ai.releases", "The end of the join of {ticket_id} was not kept: {err}");
            rest(release_id, ticket_id, REST);
            return end;
        }
        match end {
            End::Again if !closing() => {}
            End::Refused(_) => {
                rest(release_id, ticket_id, REST);
                return end;
            }
            End::Busy(_) => {
                rest(release_id, ticket_id, REST_FOR_A_RUN);
                return end;
            }
            _ => return end,
        }
    }
}

/// Writes what a try came to. A ticket that joined was written already.
/// `word` names the word of a person the try went by.
async fn settle(release_id: &str, ticket_id: &str, end: &End, word: Option<&str>) -> Result<(), Error> {
    let session = database::session();
    let put = rows::tickets_of(&session, release_id).await?.into_iter().find(|row| row.ticket_id == ticket_id);
    let on_the_branch = match put.and_then(|row| note_of(&row).puts) {
        // when git does not say it, the note stays and it is asked again
        Some(head) => made(&session, release_id, &head).await.map_or(true, |merge| merge.is_some()),
        None => false,
    };
    let mut change = match Change::open(release_id).await {
        Err(Error::NotFound(_)) => return Ok(()),
        change => change?,
    };
    let Some(row) = change.row(ticket_id) else { return Ok(()) };
    let note = note_of(row);
    let accepted = note.accept.is_some();
    let checking = row.state == TicketState::Checking.name();
    match end {
        End::Missing(missing) if checking && !accepted => {
            let note = Note { missing: missing.clone(), ..Note::code("missing") };
            change.move_ticket(ticket_id, TicketEvent::SentBack, note)?;
        }
        End::Conflict(files) if checking => {
            let code = if accepted { "accept_conflict" } else { "conflict" };
            let by = note.accept.map(|accept| accept.by).unwrap_or_default();
            let note = Note { by, files: files.clone(), ..Note::code(code) };
            change.move_ticket(ticket_id, TicketEvent::SentBack, note)?;
        }
        End::Conflict(files) => {
            change.note(ticket_id, true, |note| {
                let by = note.accept.take().map(|accept| accept.by).unwrap_or_default();
                *note = Note { by, files: files.clone(), ..Note::code("accept_conflict") };
            })?;
        }
        // not over what a set-aside ticket says for itself, when nobody's word holds any more
        End::Refused(text) | End::Busy(text) if checking || accepted => {
            let told = note.code != "refused" || note.text != *text;
            change.note(ticket_id, told, |note| {
                note.code = "refused".into();
                note.text = text.clone();
                note.works = None;
            })?;
        }
        End::CouldNotRun(text) if change.state()? == ReleaseState::Running => {
            change.fire(ReleaseEvent::CouldNotRun, Some(Why::new("could_not_run", "", text.clone())))?;
        }
        _ => {}
    }
    // whatever came of it, the board has left the folder
    let not_tied = |accept: &Accept| accept.at.is_none() && Some(accept.given.as_str()) == word;
    change.note(ticket_id, false, |note| {
        if note.accept.as_ref().is_some_and(not_tied) && *end != End::Again {
            note.accept = None;
            if note.text.is_empty() {
                note.code = "refused".into();
                note.text = ACCEPT_AGAIN.into();
            }
        }
        note.works = None;
        if !on_the_branch {
            note.puts = None;
        }
    })?;
    change.save().await
}

/// Everything a try works with.
struct Try {
    session: Session,
    release: release::Model,
    ticket: ticket::Model,
    accept: Option<Accept>,
    tree: ai_worktree::Model,
}

fn end<T>(end: End) -> Result<T, Stop> {
    Err(Stop::End(end))
}

/// `word` is set to the word of a person this try goes by.
async fn attempt(release_id: &str, ticket_id: &str, word: &mut Option<String>) -> Result<(), Stop> {
    // read before anything can fail: a word that this try cannot tie to a commit is over with it
    let rows = rows::tickets_of(&database::session(), release_id).await?;
    let put = rows.into_iter().find(|row| row.ticket_id == ticket_id);
    *word = put.and_then(|row| note_of(&row).accept).map(|accept| accept.given);
    {
        let turn = turn_of(release_id);
        let _one = turn.lock().await;
        write_what_joined(release_id).await?;
    }
    let the_try = claim(release_id, ticket_id, word).await?;
    if the_try.accept.as_ref().is_some_and(|accept| accept.at.is_none()) {
        the_try.tie_the_word().await?;
    } else {
        // a file that came after the word gets a commit of its own here, and then the word does not hold for it
        the_try.commit_what_is_left().await?;
    }
    the_try.go().await
}

/// Takes the ticket's folder for the join: the note is written first and then looked whether a run works there, and a
/// run is noted first and then looks at the note, so one of the two sees the other.
async fn claim(release_id: &str, ticket_id: &str, word: &mut Option<String>) -> Result<Try, Stop> {
    if closing() {
        return end(End::Off);
    }
    let mut change = match Change::open(release_id).await {
        Err(Error::NotFound(_)) => return end(End::Off),
        change => change?,
    };
    let Some(row) = change.row(ticket_id).cloned() else { return end(End::Off) };
    if row.state == TicketState::In.name() {
        return end(End::In);
    }
    let accept = note_of(&row).accept;
    *word = accept.as_ref().map(|accept| accept.given.clone());
    let joins =
        row.state == TicketState::Checking.name() || (row.state == TicketState::SetAside.name() && accept.is_some());
    if change.state()? != ReleaseState::Running || !joins {
        return end(End::Off);
    }
    change.note(ticket_id, false, |note| note.works = Some(Works::Ticket))?;
    let release = change.release.clone();
    change.save().await?;
    let session = database::session();
    if !active_runs(&session, ticket_id).await?.is_empty() {
        return end(End::Busy(TEAM_AT_WORK.into()));
    }
    let Some(ticket) = ticket::Entity::find_by_id(ticket_id).one(&session).await? else { return end(End::Off) };
    if ticket.status == "wont_do" {
        return end(End::Refused(format!("{ticket_id} will not be done. Open it again, or move it out.")));
    }
    let Some(tree) = folder(&session, ticket_id).await? else {
        return end(End::Refused(format!(
            "{ticket_id} has no folder of its own, so there is no branch to join. Run it again, or move it out."
        )));
    };
    Ok(Try { session, release, ticket, accept, tree })
}

impl Try {
    /// Commits what the last run left in the ticket's folder. What was written after that run ended is committed too,
    /// and then it is not that run's: its results are older than the code.
    async fn commit_what_is_left(&self) -> Result<(), Stop> {
        let dir = Path::new(&self.tree.path);
        take_back(&self.ticket.id, &self.tree).await?;
        worktrees::set_aside(&self.tree).await?;
        worktrees::clear(&self.tree).await?;
        let seen = in_the_way(changes::look_to_run(dir, &self.tree.branch).await)?;
        if !seen.files.is_empty() {
            // what is not plainly work is for the run or a person to decide: the board commits no half of it
            let held = worktrees::to_decide(worktrees::held_in(&self.tree.path).await?);
            if !held.is_empty() {
                return self.send_back(worktrees::not_committed(&held));
            }
            let run = worktrees::last_run(&self.ticket.id).await?;
            let run = match run {
                Some(run) if self.is_of(&run, &changes::names(&seen.files)).await? => Some(run),
                _ => None,
            };
            let message = format!("{}: what the run left, committed by the board", self.ticket.id);
            let asked = worktrees::Asked::ByTheBoard;
            worktrees::commit_leftovers(&self.tree, &message, run.as_deref(), asked).await?;
        }
        in_the_way(git::ready(&self.tree.path, &self.tree.branch, "The folder of this ticket").await)?;
        Ok(())
    }

    /// Ends the try with `why`: a ticket goes back to its team, one a person accepted says it on its row.
    fn send_back<T>(&self, why: String) -> Result<T, Stop> {
        end(if self.accept.is_some() { End::Refused(why) } else { End::Missing(vec![why]) })
    }

    /// Ends the try when a commit of the ticket's branch has a file that must not be pushed, unless a person looked at
    /// it and said it is fine.
    async fn nothing_to_keep_out(&self, head: &str) -> Result<(), Stop> {
        let held =
            held_in(&self.session, &self.release, &self.ticket.id, &self.tree.repo, head).await.map_err(Stop::Error)?;
        let Some(named) = held else { return Ok(()) };
        let said = named.said.clone();
        let mut change = Change::open(&self.release.ticket_id).await?;
        change.note(&self.ticket.id, false, |note| note.named = Some(named))?;
        change.save().await?;
        // a word given before is not for these: it is over, and the row offers the accept again, with their list
        self.change_my_word(|note| {
            note.accept = None;
            note.code = "refused".into();
            note.text.clone_from(&said);
        })
        .await?;
        self.send_back(said)
    }

    /// Ends the try when `head`, the commit of the ticket's branch, is not the one a person accepted: the word was for the
    /// code as it was, and what came later is for a person or for the checks. It stays on the ticket's branch.
    async fn as_accepted(&self, head: &str) -> Result<(), Stop> {
        let Some(mine) = &self.accept else { return Ok(()) };
        let rows = rows::tickets_of(&self.session, &self.release.ticket_id).await?;
        let row = rows.into_iter().find(|row| row.ticket_id == self.ticket.id);
        let Some(word) = row.and_then(|row| note_of(&row).accept).filter(|word| word.given == mine.given) else {
            return end(End::Again);
        };
        if word.at.as_deref() == Some(head) {
            return Ok(());
        }
        self.change_my_word(|note| {
            note.accept = None;
            note.code = "refused".into();
            note.text = "Its code changed after you accepted it. Look at it and accept it again.".into();
        })
        .await?;
        end(End::Off)
    }

    /// The word of a person is for the commit `head` from now on.
    async fn accepted_at(&self, head: &str) -> Result<(), Stop> {
        self.change_my_word(|note| {
            if let Some(accept) = note.accept.as_mut() {
                accept.at = Some(head.to_string());
            }
        })
        .await
    }

    /// Changes the note while it still has the word this try goes by; a newer one is left alone.
    async fn change_my_word(&self, how: impl FnOnce(&mut Note)) -> Result<(), Stop> {
        let Some(mine) = &self.accept else { return Ok(()) };
        let mut change = Change::open(&self.release.ticket_id).await?;
        change.note(&self.ticket.id, true, |note| {
            if note.accept.as_ref().is_some_and(|word| word.given == mine.given) {
                how(note);
            }
        })?;
        Ok(change.save().await?)
    }

    /// The first try of a word: takes what lies in the folder along and ties the word to that commit. A check that is
    /// just being stopped may hold the folder for a moment.
    async fn tie_the_word(&self) -> Result<(), Stop> {
        let mut looks = 0;
        while let Err(why) = self.commit_what_is_left().await {
            looks += 1;
            let busy = matches!(&why, Stop::End(End::Refused(text)) if text == crate::checks::BUSY_FOLDER);
            if looks == MOST_LOOKS || !busy {
                return Err(why);
            }
            tokio::time::sleep(Duration::from_millis(500)).await;
            self.still().await?;
        }
        self.accepted_at(&self.ticket_tip().await?).await
    }

    /// Whether every one of these files was last written before the run ended.
    async fn is_of(&self, run: &str, files: &[String]) -> Result<bool, DbErr> {
        let ended = ai_run::Entity::find_by_id(run).one(&self.session).await?.and_then(|run| run.ended_at);
        let Some(ended) = ended.and_then(|at| chrono::DateTime::parse_from_rfc3339(&at).ok()) else {
            return Ok(false);
        };
        // the board ends a run a moment after its last word
        let ended = ended.timestamp() + 2;
        Ok(files.iter().all(|file| {
            let Ok(seen) = Path::new(&self.tree.path).join(file).symlink_metadata() else { return true };
            seen.modified()
                .ok()
                .and_then(|at| at.duration_since(std::time::UNIX_EPOCH).ok())
                .is_some_and(|at| i64::try_from(at.as_secs()).is_ok_and(|at| at <= ended))
        }))
    }

    /// Stops the try when the release does not run any more, the ticket is somewhere else or was accepted meanwhile.
    async fn still(&self) -> Result<(), Stop> {
        if closing() {
            return end(End::Off);
        }
        let release = release::Entity::find_by_id(self.release.ticket_id.as_str()).one(&self.session).await?;
        if release.is_none_or(|release| release.state != ReleaseState::Running.name()) {
            return end(End::Off);
        }
        let row = rows::tickets_of(&self.session, &self.release.ticket_id).await?;
        let Some(row) = row.into_iter().find(|row| row.ticket_id == self.ticket.id) else { return end(End::Off) };
        let accept = note_of(&row).accept;
        let waits = row.state == TicketState::Checking.name() || row.state == TicketState::SetAside.name();
        if !waits || (accept.is_none() && self.accept.is_some()) {
            return end(End::Off);
        }
        let given = |accept: &Accept| accept.given.clone();
        if accept.as_ref().map(given) == self.accept.as_ref().map(given) { Ok(()) } else { end(End::Again) }
    }

    /// The commit the release branch is on.
    async fn release_tip(&self) -> Result<String, Stop> {
        let branch = &self.release.branch;
        match git::tip(&self.tree.repo, branch).await? {
            Some(tip) => Ok(tip),
            None => end(End::Refused(format!("The branch {branch} is gone. Bring it back, or close this release."))),
        }
    }

    /// The commit the ticket's branch is on.
    async fn ticket_tip(&self) -> Result<String, Stop> {
        let branch = &self.tree.branch;
        match git::tip(&self.tree.repo, branch).await? {
            Some(tip) => Ok(tip),
            None => end(End::Refused(format!("The branch {branch} is gone. Bring it back, or move the ticket out."))),
        }
    }

    async fn go(&self) -> Result<(), Stop> {
        // before minutes of checks: what a person left in the folder of the release holds every join
        self.release_folder().await?;
        for _ in 0..MOST_ROUNDS {
            self.still().await?;
            let head = self.ticket_tip().await?;
            self.as_accepted(&head).await?;
            self.nothing_to_keep_out(&head).await?;
            let onto = self.release_tip().await?;
            // another ticket's code holds it, also when a person accepts the rest
            let other = super::whose::why_join(&self.session, &self.tree, &self.release, &head, &onto).await?;
            if let Some(why) = other {
                return end(End::Refused(why));
            }
            if self.accept.is_none() {
                self.nothing_missing(&head).await?;
            }
            if !git::holds(&self.tree.repo, &head, &onto).await? && !git::holds(&self.tree.repo, &onto, &head).await? {
                self.still().await?;
                let message = format!("Merge {} into {}", self.release.branch, self.tree.branch);
                let made = git::bring_up_to_date(&self.ticket.id, &self.tree.path, &onto, &message).await?;
                if self.accept.is_some() {
                    // a commit that came in between is not what was accepted
                    let under = git::commit(&self.tree.repo, &format!("{made}^1")).await?;
                    if under.as_deref() == Some(head.as_str()) {
                        self.accepted_at(&made).await?;
                    }
                    // for the person to see; what it says does not hold the ticket up
                    self.check_and_go_on(&made).await?;
                }
                continue;
            }
            if self.put_in(&head, &onto).await? {
                return Ok(());
            }
        }
        end(End::Refused(format!(
            "The branch {} kept moving while this ticket was checked. It is tried again.",
            self.release.branch
        )))
    }

    /// Ends the try with everything that keeps the ticket out at the commit `head`.
    async fn nothing_missing(&self, head: &str) -> Result<(), Stop> {
        let failed = self.checked(head).await?;
        let mut missing = Vec::new();
        // read again: the checks may have taken half an hour
        let ticket = ticket::Entity::find_by_id(self.ticket.id.as_str()).one(&self.session).await?;
        let Some(ticket) = ticket else { return end(End::Off) };
        let criteria: Vec<Value> = serde_json::from_str(&ticket.acceptance_criteria).unwrap_or_default();
        for (index, criterion) in criteria.iter().enumerate() {
            let state = freshness::fresh(&self.session, criterion, &ticket.id).await.map_err(Error::Other)?;
            let number = index + 1;
            let text = criterion["text"].as_str().map(str::trim).unwrap_or_default();
            let text = if text.is_empty() { String::new() } else { format!(": {}", kb_base::activity::clip_str(text)) };
            if state != Freshness::Fresh {
                missing.push(format!("Criterion {number} has no fresh result{text}"));
            } else if criterion["result"]["status"].as_str() != Some("pass") {
                missing.push(format!("Criterion {number} did not pass{text}"));
            } else if criterion["done"] != true {
                // the pass stays beside it, but somebody took the tick away: they do not agree with it
                missing.push(format!("Criterion {number} is not ticked{text}"));
            }
        }
        for kind in failed {
            let name = match kind.as_str() {
                "test" => "Tests",
                "lint" => "Lint",
                _ => "Build",
            };
            let what = checks::what_failed(&self.session, &ticket.id, &kind).await?;
            let what = what.map(|line| format!(": {line}")).unwrap_or_default();
            missing.push(format!("{name} failed on {}{what}", short(head)));
        }
        let open = review_finding::Entity::find()
            .filter(review_finding::Column::TicketId.eq(ticket.id.as_str()))
            .filter(review_finding::Column::MustFix.eq(true))
            .filter(review_finding::Column::State.eq("open"))
            .all(&self.session)
            .await?
            .len();
        if open > 0 {
            missing.push(format!("{open} open must-fix finding{}", if open == 1 { "" } else { "s" }));
        }
        let rows = rows::tickets_of(&self.session, &self.release.ticket_id).await?;
        let row = rows.iter().find(|row| row.ticket_id == ticket.id);
        let without = row.map(|row| note_of(row).without).unwrap_or_default();
        missing.extend(board::done_violations(&self.session, &ticket, &without).await?);
        if missing.is_empty() { Ok(()) } else { end(End::Missing(missing)) }
    }

    /// The kinds of the checks that failed on `head`; they run first when nothing is known of that commit.
    async fn checked(&self, head: &str) -> Result<Vec<String>, Stop> {
        let mut started = false;
        loop {
            match checks::verdict(&self.session, &self.ticket.id, head).await? {
                Verdict::Passed => return Ok(Vec::new()),
                // the last run ended after that check: what failed may be right now, although no file changed
                Verdict::Failed(_) if !started && self.worked_since(head).await? => {
                    self.still().await?;
                    checks::start(&self.ticket.id, BOARD).await?;
                    started = true;
                }
                Verdict::Failed(kinds) => return Ok(kinds),
                Verdict::Going => {}
                Verdict::Stopped => {
                    return end(End::Refused(
                        "Its checks were stopped. Run them again on the ticket, or accept it anyway.".into(),
                    ));
                }
                Verdict::CouldNotRun { kind, command } if started => {
                    let name = match kind.as_str() {
                        "test" => "The tests",
                        "lint" => "Lint",
                        _ => "The build",
                    };
                    return end(End::CouldNotRun(format!(
                        "{name} could not run: the command “{command}” does not exist. This does not count as a try."
                    )));
                }
                Verdict::Blocked(why) if started => return end(End::Refused(why)),
                Verdict::Unknown if started => {
                    return end(End::Refused("The checks did not get to their end. They are started again.".into()));
                }
                _ => {
                    self.still().await?;
                    checks::start(&self.ticket.id, BOARD).await?;
                    started = true;
                }
            }
            tokio::time::sleep(Duration::from_millis(400)).await;
            self.still().await?;
        }
    }

    /// Whether the last run on the ticket ended after the newest check of `head` did.
    async fn worked_since(&self, head: &str) -> Result<bool, Stop> {
        let Some(run) = worktrees::last_run(&self.ticket.id).await? else { return Ok(false) };
        let run = ai_run::Entity::find_by_id(run).one(&self.session).await?.and_then(|run| run.ended_at);
        let checked = checks::ended_at(&self.session, &self.ticket.id, head).await?;
        let moment = |at: &str| chrono::DateTime::parse_from_rfc3339(at).ok();
        Ok(match (run.as_deref().and_then(moment), checked.as_deref().and_then(moment)) {
            (Some(run), Some(checked)) => run > checked,
            _ => false,
        })
    }

    /// Runs the checks on `head` and waits for them, whatever they say.
    async fn check_and_go_on(&self, head: &str) -> Result<(), Stop> {
        match self.checked(head).await {
            Err(Stop::End(End::Off | End::Again)) => self.still().await,
            Err(Stop::Error(err)) => Err(Stop::Error(err)),
            _ => Ok(()),
        }
    }

    /// The folder of the release, made again when it is gone, as it must be for a merge.
    async fn release_folder(&self) -> Result<ai_worktree::Model, Stop> {
        let release = &self.release;
        let row = match folder(&self.session, &release.ticket_id).await? {
            Some(row) => row,
            None => {
                self.release_tip().await?;
                let start = Start::Release {
                    repo: self.tree.repo.clone(),
                    version: release.version.clone(),
                    branch: release.branch.clone(),
                    base: release.base_branch.clone(),
                };
                let own = ticket::Entity::find_by_id(release.ticket_id.as_str()).one(&self.session).await?;
                let Some(own) = own else { return end(End::Off) };
                match worktrees::make(&self.session, &own, None, &start, Prepare::Later).await? {
                    Some(row) => row,
                    None => return end(End::Refused("Turn on a folder per ticket first".into())),
                }
            }
        };
        if !active_runs(&self.session, &release.ticket_id).await?.is_empty() {
            return Ok(row);
        }
        let turn = turn_of(&release.ticket_id);
        let _one = turn.lock().await;
        git::clean_up(&row.path).await?;
        worktrees::set_aside(&row).await?;
        let whose = format!("The folder of release {}", release.version);
        in_the_way(git::ready(&row.path, &release.branch, &whose).await)?;
        Ok(row)
    }

    /// Puts the checked commit `head` on the release branch, which was at `onto`. `false` when one of the two has
    /// moved: then everything is looked at again.
    async fn put_in(&self, head: &str, onto: &str) -> Result<bool, Stop> {
        let release = &self.release;
        let row = self.release_folder().await?;
        let turn = turn_of(&release.ticket_id);
        let _one = turn.lock().await;
        if !lock::hold().await? {
            return end(End::Off);
        }
        self.still().await?;
        let mut change = Change::open(&release.ticket_id).await?;
        change.note(&self.ticket.id, true, |note| {
            note.works = Some(Works::Release);
            note.puts = Some(head.to_string());
        })?;
        change.save().await?;
        if !active_runs(&self.session, &release.ticket_id).await?.is_empty() {
            return end(End::Busy(format!(
                "A run is at work in the folder of release {}. The ticket joins when it has ended.",
                release.version
            )));
        }
        if !active_runs(&self.session, &self.ticket.id).await?.is_empty() {
            // started while the checks ran, it waits for them; its work belongs in the release too
            return end(End::Busy(TEAM_AT_WORK.into()));
        }
        let whose = format!("The folder of release {}", release.version);
        in_the_way(git::ready(&row.path, &release.branch, &whose).await)?;
        if self.release_tip().await? != onto || self.ticket_tip().await? != head {
            let mut change = Change::open(&release.ticket_id).await?;
            change.note(&self.ticket.id, true, |note| {
                note.works = Some(Works::Ticket);
                note.puts = None;
            })?;
            change.save().await?;
            return Ok(false);
        }
        if git::holds(&self.tree.repo, onto, head).await? {
            // nothing of its own, or somebody merged it by hand
            let merge = git::merge_of(&self.tree.repo, &release.branch, head).await?;
            self.write_down(head, merge.as_deref().unwrap_or(onto)).await?;
            return Ok(true);
        }
        let message = format!("{}: {}", self.ticket.id, self.ticket.title);
        let merge = git::join(&row.path, head, &message).await?;
        self.write_down(head, &merge).await?;
        Ok(true)
    }

    /// The ticket is in, with the commit `merge` of the release branch.
    async fn write_down(&self, head: &str, merge: &str) -> Result<(), Stop> {
        Ok(came_in(&self.session, &self.release.ticket_id, &self.ticket.id, head, merge).await?)
    }
}

/// A sentence about how a folder is ends the try.
fn in_the_way<T>(seen: Result<T, String>) -> Result<T, Stop> {
    seen.map_err(|why| Stop::End(End::Refused(kb_base::secrets::redact(&why))))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_long_list_of_files_is_written_as_its_first_twenty_and_how_many_more() {
        let file = |at: usize| worktrees::Fine { path: format!("dist/{at}.js"), blobs: Vec::new() };
        let files: Vec<worktrees::Fine> = (0..25).map(file).collect();
        let said = first_named(&files);
        assert!(said.starts_with("`dist/0.js`, ") && said.ends_with("`dist/19.js` and 5 more"), "{said}");
        assert_eq!(first_named(&files[..2]), "`dist/0.js`, `dist/1.js`");
        // paths too long for one entry: fewer are named, and the count still adds up
        let long = |at: usize| worktrees::Fine { path: format!("{}/{at}", "x".repeat(4000)), blobs: Vec::new() };
        let said = first_named(&(0..20).map(long).collect::<Vec<_>>());
        assert!(said.len() < MAX_WORK_LOG_NOTE - 400 && said.ends_with(" and 16 more"), "{}", said.len());
    }

    #[test]
    fn the_mark_of_a_list_changes_with_a_path_and_with_its_content() {
        let file = |path: &str, blob: &str| worktrees::Fine { path: path.into(), blobs: vec![blob.into()] };
        let mark = mark_of_list(&[file(".env", "1f")]);
        assert_eq!(mark, mark_of_list(&[file(".env", "1f")]));
        assert_ne!(mark, mark_of_list(&[file(".env", "2a")]));
        assert_ne!(mark, mark_of_list(&[file(".env.local", "1f")]));
    }

    #[test]
    fn an_accept_is_the_word_only_for_the_files_the_row_shows() {
        let files = vec![worktrees::Fine { path: ".env".into(), blobs: vec!["1f".into()] }];
        let named = HeldBack { said: "`.env` is held.".into(), files: files.clone() };
        let note = Note { named: Some(named), ..Note::default() };
        // nothing on the row says it: the try will, and the next accept is for it
        assert!(shown_and_held(&note).is_none());
        let in_the_text = Note { text: "`.env` is held.".into(), ..note.clone() };
        let among_the_missing = Note { missing: vec!["`.env` is held.".into()], ..note };
        assert_eq!(shown_and_held(&in_the_text).map(|held| &held.files), Some(&files));
        assert_eq!(shown_and_held(&among_the_missing).map(|held| &held.files), Some(&files));
    }
}
