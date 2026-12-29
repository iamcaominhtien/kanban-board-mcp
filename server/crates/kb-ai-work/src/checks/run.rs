//! The task that works through a check: wait for the team and for a free place, run the commands one after the other,
//! stop them when asked, and put back what they changed.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, LazyLock, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use kb_db::entities::{ai_run, ai_worktree, ticket_check};
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter};
use kb_db::{Session, database};
use serde_json::{Map, Value, json};
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;

use super::output::Tail;
use super::{MAX_AT_ONCE, Setup, batch_rows, changes, order_of, process, team_at_work, ticket_setup};
use crate::{proc, shell};

/// How often a check that waits for a run of the team looks again.
const LOOK_AGAIN: Duration = Duration::from_secs(1);
/// How long after the run of the team has ended its folder is left alone: the board still tidies it.
const SETTLE: Duration = Duration::from_secs(2);
/// How long the output is still read after the command has ended or was stopped.
const DRAIN: Duration = Duration::from_secs(2);
/// How often a running command looks whether its row is still there: a deleted ticket takes its command with it.
const STILL_WANTED: Duration = Duration::from_secs(1);
/// The most names of changed files a row carries; the count says how many there were.
const MOST_FILES: usize = 100;

/// The places for checks that run at the same time on this computer; who asks first gets the next one.
static PLACES: LazyLock<Arc<Semaphore>> = LazyLock::new(|| Arc::new(Semaphore::new(MAX_AT_ONCE)));

/// Set while the board closes: nothing that waited for a folder goes on then.
static CLOSING: AtomicBool = AtomicBool::new(false);

/// Whether the board is closing.
pub(super) fn closing() -> bool {
    CLOSING.load(Ordering::Relaxed)
}

/// What a check waits for before it starts.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Waits {
    Nothing,
    Run,
    Computer,
}

/// Why a row is to stop.
#[derive(Debug, Clone)]
enum Why {
    Stopped(String),
    Closed,
}

#[derive(Default)]
struct Stop {
    token: CancellationToken,
    why: Mutex<Option<Why>>,
}

impl Stop {
    fn now(&self, why: Why) {
        locked(&self.why).get_or_insert(why);
        self.token.cancel();
    }

    fn reason(&self) -> Value {
        match locked(&self.why).clone() {
            Some(Why::Stopped(by)) => json!({"code": "stopped", "by": by}),
            _ => json!({"code": "closed"}),
        }
    }
}

struct Batch {
    stops: HashMap<String, Arc<Stop>>,
    waits: Waits,
}

/// The checks this process works on, by ticket.
static BATCHES: LazyLock<Mutex<HashMap<String, Batch>>> = LazyLock::new(Default::default);

fn locked<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// `"run"` or `"computer"` while the ticket's check waits for one of them.
pub(super) fn waits(ticket_id: &str) -> Option<&'static str> {
    match locked(&BATCHES).get(ticket_id)?.waits {
        Waits::Nothing => None,
        Waits::Run => Some("run"),
        Waits::Computer => Some("computer"),
    }
}

fn set_waits(ticket_id: &str, waits: Waits) -> bool {
    match locked(&BATCHES).get_mut(ticket_id) {
        Some(batch) if batch.waits != waits => {
            batch.waits = waits;
            true
        }
        _ => false,
    }
}

/// `{"type": "ai.check", "ticket_id", "state"}`: something about the ticket's checks changed.
pub(super) async fn publish(ticket_id: &str, state: &str) {
    let mut event = Map::new();
    event.insert("ticket_id".into(), json!(ticket_id));
    event.insert("state".into(), json!(state));
    kb_base::events::publish_typed("ai.check", &event).await;
}

/// Starts the task of a new check.
pub(super) fn spawn(ticket_id: &str, batch: &str, rows: &[ticket_check::Model]) {
    let stops: HashMap<String, Arc<Stop>> = rows
        .iter()
        .filter(|row| row.state == "queued")
        .map(|row| (row.id.clone(), Arc::new(Stop::default())))
        .collect();
    if stops.is_empty() {
        return;
    }
    locked(&BATCHES).insert(ticket_id.to_string(), Batch { stops, waits: Waits::Nothing });
    let (ticket_id, batch) = (ticket_id.to_string(), batch.to_string());
    tokio::spawn(async move {
        let done = Done(ticket_id.clone());
        if let Err(err) = drive(&ticket_id, &batch).await {
            tracing::error!(target: "kanban.ai.checks", "The check of {ticket_id} stopped: {err}");
            let why = json!({"code": "error", "text": err.to_string()});
            if let Err(err) = end_rows(&batch, &why, &format!("The board could not go on: {err}")).await {
                tracing::error!(target: "kanban.ai.checks", "Could not end the check of {ticket_id}: {err}");
            }
        }
        drop(done);
        publish(&ticket_id, "done").await;
    });
}

/// Takes the ticket out of the registry when its task ends, however it ends.
struct Done(String);

impl Drop for Done {
    fn drop(&mut self) {
        locked(&BATCHES).remove(&self.0);
    }
}

fn stop_of(ticket_id: &str, id: &str) -> Option<Arc<Stop>> {
    locked(&BATCHES).get(ticket_id)?.stops.get(id).cloned()
}

/// Whether every row that was to run has been told to stop.
fn all_stopped(ticket_id: &str) -> bool {
    locked(&BATCHES).get(ticket_id).is_none_or(|batch| batch.stops.values().all(|s| s.token.is_cancelled()))
}

/// Marks a row that has not started as ended.
async fn end_queued(session: &Session, id: &str, state: &str, reason: &Value) -> Result<(), DbErr> {
    ticket_check::Entity::update_many()
        .col_expr(ticket_check::Column::State, Expr::value(state))
        .col_expr(ticket_check::Column::Reason, Expr::value(kb_base::pyjson::dumps(reason)))
        .col_expr(ticket_check::Column::EndedAt, Expr::value(kb_base::time::now_iso()))
        .filter(ticket_check::Column::Id.eq(id))
        .filter(ticket_check::Column::State.eq("queued"))
        .exec(session)
        .await?;
    session.commit().await
}

/// Ends every row of the batch that has not ended, with `text` as its last line.
async fn end_rows(batch: &str, reason: &Value, text: &str) -> Result<(), DbErr> {
    let session = database::session();
    for row in batch_rows(&session, batch).await? {
        if !matches!(row.state.as_str(), "queued" | "running") {
            continue;
        }
        let tail = if row.tail.is_empty() { text.to_string() } else { format!("{}\n{text}", row.tail) };
        let mut active = kb_db::edit(row);
        use kb_db::sea_orm::ActiveValue::Set;
        active.state = Set("cancelled".to_string());
        active.tail = Set(tail);
        active.reason = Set(kb_base::pyjson::dumps(reason));
        active.ended_at = Set(Some(kb_base::time::now_iso()));
        active.update(&session).await?;
    }
    session.commit().await
}

/// Stops one row: its command when it runs here, or the row itself when it has not started.
pub(super) async fn stop(session: &Session, row: &ticket_check::Model, by: &str) -> Result<(), DbErr> {
    let reason = json!({"code": "stopped", "by": by});
    match stop_of(&row.ticket_id, &row.id) {
        Some(stop) => {
            stop.now(Why::Stopped(by.to_string()));
            end_queued(session, &row.id, "cancelled", &reason).await?;
        }
        // nothing here works on it: what is left of its command is stopped and the row is ended
        None => {
            kill_leftover(row).await;
            end_rows(&row.batch, &reason, "Stopped.").await?;
        }
    }
    publish(&row.ticket_id, "cancelled").await;
    Ok(())
}

/// Waits until no run of the team is in the folder and a place is free. `None` when every row was stopped meanwhile.
async fn take_place(ticket_id: &str) -> Result<Option<tokio::sync::OwnedSemaphorePermit>, DbErr> {
    let session = database::session();
    let mut waited = false;
    // kept while it waits, so the check keeps its turn; dropped while the team works, so it holds nobody up
    let mut turn = Box::pin(PLACES.clone().acquire_owned());
    loop {
        if all_stopped(ticket_id) {
            return Ok(None);
        }
        if team_at_work(&session, ticket_id).await? {
            if set_waits(ticket_id, Waits::Run) {
                publish(ticket_id, "queued").await;
            }
            waited = true;
            turn = Box::pin(PLACES.clone().acquire_owned());
            tokio::time::sleep(LOOK_AGAIN).await;
            continue;
        }
        if waited {
            waited = false;
            tokio::time::sleep(SETTLE).await;
            continue;
        }
        if PLACES.available_permits() == 0 && set_waits(ticket_id, Waits::Computer) {
            publish(ticket_id, "queued").await;
        }
        let permit = tokio::select! {
            permit = &mut turn => permit.ok(),
            () = tokio::time::sleep(LOOK_AGAIN) => continue,
        };
        // a run may have started while the check waited for its place
        if team_at_work(&session, ticket_id).await? {
            turn = Box::pin(PLACES.clone().acquire_owned());
            continue;
        }
        set_waits(ticket_id, Waits::Nothing);
        return Ok(permit);
    }
}

/// What became of a row's turn.
enum Turn {
    Done,
    /// A run of the team got into the folder first: the row waits again.
    TeamFirst,
}

async fn drive(ticket_id: &str, batch: &str) -> Result<(), super::Error> {
    // again from the top when a run of the team got in between: rows that have ended stay as they are
    loop {
        let Some(_place) = take_place(ticket_id).await? else {
            // a row that was given back to wait while it was told to stop is still queued
            let session = database::session();
            for row in batch_rows(&session, batch).await? {
                if let Some(stop) = stop_of(ticket_id, &row.id) {
                    end_queued(&session, &row.id, "cancelled", &stop.reason()).await?;
                }
            }
            return Ok(());
        };
        if let Turn::Done = work(ticket_id, batch).await? {
            return Ok(());
        }
    }
}

/// The commit the rows run on, noted now when a run of the team was at work when they were asked for; `None` when
/// what that run left cannot be checked.
async fn commit_of(
    session: &Session,
    batch: &str,
    dir: &Path,
    branch: &str,
    rows: &[ticket_check::Model],
) -> Result<Option<String>, DbErr> {
    if let Some(commit) = rows.iter().find_map(|row| row.commit.clone()) {
        return Ok(Some(commit));
    }
    // the run has ended: what it left must be in a commit, or nothing is checked
    let seen = match changes::look_to_run(dir, branch).await {
        Ok(seen) => seen,
        Err(why) => {
            for row in rows {
                end_queued(session, &row.id, "cancelled", &blocked(&why)).await?;
            }
            return Ok(None);
        }
    };
    if !seen.files.is_empty() {
        ticket_check::Entity::delete_many().filter(ticket_check::Column::Batch.eq(batch)).exec(session).await?;
        session.commit().await?;
        return Ok(None);
    }
    ticket_check::Entity::update_many()
        .col_expr(ticket_check::Column::Commit, Expr::value(seen.head.clone()))
        .filter(ticket_check::Column::Batch.eq(batch))
        .exec(session)
        .await?;
    session.commit().await?;
    if let Some(row) = rows.first() {
        publish(&row.ticket_id, "queued").await;
    }
    Ok(Some(seen.head))
}

/// The reason of a row that did not start because of how the folder is; `why` is the whole sentence.
fn blocked(why: &str) -> Value {
    json!({"code": "blocked", "text": kb_base::secrets::redact(why)})
}

/// Why a row whose turn it is does not start: the results of one check are of one commit, and of nothing that is not
/// in it.
async fn not_now(dir: &Path, branch: &str, commit: &str) -> Option<Value> {
    match changes::look_to_run(dir, branch).await {
        Err(why) => Some(blocked(&why)),
        Ok(seen) if seen.head != commit => Some(json!({"code": "moved"})),
        Ok(seen) if !seen.files.is_empty() => Some(json!({"code": "uncommitted"})),
        Ok(_) => None,
    }
}

/// Runs the rows of the batch that are still queued, one after the other.
async fn work(ticket_id: &str, batch: &str) -> Result<Turn, super::Error> {
    let session = database::session();
    let (_, setup) = ticket_setup(&session, ticket_id).await?;
    let Some(worktree) = ai_worktree::Entity::find_by_id(ticket_id).one(&session).await? else {
        return Err(super::Error::Other(super::FOLDER_GONE.into()));
    };
    let dir = PathBuf::from(&worktree.path);
    let mut rows = batch_rows(&session, batch).await?;
    let Some(commit) = commit_of(&session, batch, &dir, &worktree.branch, &rows).await? else {
        return Ok(Turn::Done);
    };
    rows.sort_by_key(|row| order_of(&row.kind));
    for row in rows.into_iter().filter(|row| row.state == "queued") {
        // the command before this one may have outlived the old session, as in `run_row`
        let session = database::session();
        let Some(stop) = stop_of(ticket_id, &row.id) else { continue };
        if stop.token.is_cancelled() {
            end_queued(&session, &row.id, "cancelled", &stop.reason()).await?;
            continue;
        }
        if let Some(reason) = not_now(&dir, &worktree.branch, &commit).await {
            end_queued(&session, &row.id, "cancelled", &reason).await?;
            continue;
        }
        if let Turn::TeamFirst = run_row(&session, &setup, &worktree, &commit, row, &stop).await? {
            return Ok(Turn::TeamFirst);
        }
    }
    Ok(Turn::Done)
}

/// How a command ended.
enum Ended {
    Exited(i32),
    TimedOut,
    Stopped,
    Lost(String),
}

fn exit_code(status: std::process::ExitStatus) -> i32 {
    #[cfg(unix)]
    {
        use std::os::unix::process::ExitStatusExt;
        status.code().unwrap_or_else(|| -status.signal().unwrap_or(0))
    }
    #[cfg(not(unix))]
    {
        status.code().unwrap_or(-1)
    }
}

/// The shell could not run the command: not found, not allowed, or (Windows) not a command.
fn could_not_run(code: i32) -> bool {
    matches!(code, 126 | 127 | 9009)
}

/// Reads the output until the command ends, the limit is reached or a person stops it; then stops everything the
/// command started, also what it left behind after it ended.
async fn wait_for(
    child: &mut tokio::process::Child,
    out: &mut shell::Output,
    tail: &mut Tail,
    minutes: f64,
    stop: &CancellationToken,
    row_id: &str,
) -> Ended {
    let pid = child.id();
    let limit = tokio::time::sleep(Duration::from_secs_f64(minutes * 60.0));
    tokio::pin!(limit);
    let mut open = true;
    let mut wanted = tokio::time::interval(STILL_WANTED);
    let ended = loop {
        tokio::select! {
            chunk = out.next(), if open => match chunk {
                Some(chunk) => tail.push(&chunk),
                None => open = false,
            },
            status = child.wait() => break match status {
                Ok(status) => Ended::Exited(exit_code(status)),
                Err(err) => Ended::Lost(err.to_string()),
            },
            () = &mut limit => break Ended::TimedOut,
            () = stop.cancelled() => break Ended::Stopped,
            _ = wanted.tick() => {
                if gone(row_id).await {
                    break Ended::Stopped;
                }
            }
        }
    };
    // also after it ended by itself: nothing it started stays behind to write into the folder
    proc::kill_group(pid).await;
    let _ = child.kill().await;
    let _ = child.wait().await;
    // what left the group (setsid, a daemon) is found by the mark in its environment
    let marked = row_id.to_string();
    let _ = tokio::task::spawn_blocking(move || process::kill_marked(&marked)).await;
    // what is still in the pipe; a child that left the group may keep it open for ever
    let _ = tokio::time::timeout(DRAIN, async {
        while open {
            match out.next().await {
                Some(chunk) => tail.push(&chunk),
                None => open = false,
            }
        }
    })
    .await;
    ended
}

/// Whether the row was deleted: its ticket or project is gone.
async fn gone(row_id: &str) -> bool {
    let session = database::session();
    matches!(ticket_check::Entity::find_by_id(row_id).one(&session).await, Ok(None))
}

/// What a row holds when its command is over.
struct Outcome {
    state: &'static str,
    exit_code: Option<i32>,
    reason: Value,
    note: Option<String>,
}

fn outcome(ended: &Ended, minutes: f64, stop: &Stop) -> Outcome {
    let plain = |state, exit_code| Outcome { state, exit_code, reason: Value::Null, note: None };
    match ended {
        Ended::Exited(0) => plain("passed", Some(0)),
        Ended::Exited(code) if could_not_run(*code) => plain("could_not_run", Some(*code)),
        Ended::Exited(code) => plain("failed", Some(*code)),
        Ended::TimedOut => {
            let unit = if (minutes - 1.0).abs() < f64::EPSILON { "minute" } else { "minutes" };
            Outcome {
                state: "failed",
                exit_code: None,
                reason: json!({"code": "timeout", "minutes": minutes}),
                note: Some(format!("Stopped after {minutes} {unit}.")),
            }
        }
        Ended::Stopped => Outcome { state: "cancelled", exit_code: None, reason: stop.reason(), note: None },
        Ended::Lost(text) => {
            Outcome { state: "could_not_run", exit_code: None, reason: Value::Null, note: Some(text.clone()) }
        }
    }
}

/// Whether a run of the team was at work in the folder at any time since `since`.
async fn team_was_there(session: &Session, ticket_id: &str, since: &str) -> Result<bool, DbErr> {
    let since = kb_base::time::parse_iso(since);
    let runs = ai_run::Entity::find().filter(ai_run::Column::TicketId.eq(ticket_id)).all(session).await?;
    let later = |at: &Option<String>| {
        let at = at.as_deref().and_then(kb_base::time::parse_iso);
        matches!((at, since.as_ref()), (Some(at), Some(since)) if at.utc() >= since.utc())
    };
    Ok(runs.iter().any(|run| {
        matches!(run.state.as_str(), "starting" | "running")
            || [&run.started_at, &run.ended_at, &run.last_output_at].into_iter().any(later)
    }))
}

/// The row did not pass or fail: nothing it did counts, and the folder is left as it is.
fn set_aside(result: &mut Outcome, reason: Value, note: String) {
    // a time limit that was reached is still told in the output
    let note = match result.note.take() {
        Some(earlier) => format!("{earlier}\n{note}"),
        None => note,
    };
    *result = Outcome { state: "cancelled", exit_code: None, reason, note: Some(note) };
}

/// What the folder was like when the command of a row started: on its branch, with nothing that is not in a commit.
struct Before {
    commit: String,
    branch: String,
    at: String,
    /// what git ignored, which is never removed
    ignored: Vec<Vec<u8>>,
}

/// Adds `key` to the reason of a result, which becomes an object with `code` when it had none.
fn add_to_reason(reason: &mut Value, code: &str, key: &str, value: Value) {
    if reason.is_null() {
        *reason = json!({"code": code});
    }
    if let Some(map) = reason.as_object_mut() {
        map.insert(key.to_string(), value);
    }
}

/// Looks at the folder after a command and puts back the files it changed, of which a copy is kept. That is all the
/// board ever does there: with an unfinished merge or the like, another branch or a new commit, nothing is touched.
async fn tidy(
    session: &Session,
    row: &ticket_check::Model,
    dir: &Path,
    before: &Before,
    result: &mut Outcome,
) -> Result<(), super::Error> {
    let seen = changes::look(dir).await.map_err(super::Error::Other)?;
    let on_branch = seen.branch.as_deref() == Some(before.branch.as_str());
    if seen.operation.is_none() && on_branch && seen.head == before.commit && seen.files.is_empty() {
        return Ok(());
    }
    // someone else is or was in the folder: what changed may be theirs, so nothing is touched
    if team_was_there(session, &row.ticket_id, &before.at).await? {
        let note = "The team started work in this folder while this ran. Nothing was put back.";
        set_aside(result, json!({"code": "team_started"}), note.to_string());
        return Ok(());
    }
    if let Some(operation) = seen.operation {
        let note = format!("A {operation} was opened in this folder while this ran. Nothing was put back.");
        set_aside(result, json!({"code": "unfinished", "what": operation}), note);
        return Ok(());
    }
    if !on_branch {
        let (branch, now) = (&before.branch, seen.place());
        let note =
            format!("The folder left its branch {branch} while this ran and is now on {now}. Nothing was put back.");
        set_aside(result, json!({"code": "switched_branch", "branch": branch, "now": now}), note);
        return Ok(());
    }
    if seen.head != before.commit {
        let mut reason = json!({"code": "new_commit"});
        if let Some(commit) = changes::last_commit(dir).await {
            add_to_reason(&mut reason, "new_commit", "new_head", json!(kb_base::secrets::redact(&commit)));
        }
        let note = "The branch got a new commit while this ran. Nothing was put back.";
        set_aside(result, reason, note.to_string());
        return Ok(());
    }
    let mine: Vec<changes::Change> =
        seen.files.iter().filter(|c| !changes::was_ignored(c, &before.ignored)).cloned().collect();
    if mine.is_empty() {
        return Ok(());
    }
    put_back(row, dir, &seen, &mine, result).await
}

/// Copies the files and takes them back; returns the refs of the copy and what still differs.
///
/// # Errors
/// There is no copy, or the folder is not what was copied any more: nothing was put back.
async fn copy_and_restore(
    row: &ticket_check::Model,
    dir: &Path,
    seen: &changes::Look,
    mine: &[changes::Change],
) -> Result<(Vec<String>, Vec<changes::Change>), String> {
    let marks = changes::mark(dir, mine).await?;
    let kept = changes::backup(dir, &row.id, mine).await.map_err(|err| format!("No copy could be kept: {err}"))?;
    if changes::look(dir).await.as_ref() != Ok(seen) {
        return Err(changes::NOT_ALONE.to_string());
    }
    let left = changes::restore(dir, mine, &marks).await?;
    Ok((kept, left))
}

/// The lines of the output that say where the copies are.
fn copy_lines(kept: &[String]) -> Vec<String> {
    let says = ["The board kept a copy of the changed files", "What was staged is kept too"];
    says.iter().zip(kept).map(|(says, name)| format!("{says}: git show {name}")).collect()
}

/// Keeps the files in a ref and puts them back; the result says which, and where the copy is.
async fn put_back(
    row: &ticket_check::Model,
    dir: &Path,
    seen: &changes::Look,
    mine: &[changes::Change],
    result: &mut Outcome,
) -> Result<(), super::Error> {
    let files = changes::names(mine);
    // no copy, no putting back: the files stay as they are
    let (kept, restored, mut lines) = match copy_and_restore(row, dir, seen, mine).await {
        Ok((kept, left)) => {
            let mut lines = copy_lines(&kept);
            if !left.is_empty() {
                lines.push(format!("These could not be put back: {}", some_of(&changes::names(&left))));
            }
            (kept.into_iter().next(), left.is_empty(), lines)
        }
        Err(err) => (None, false, vec![err]),
    };
    // the lines only the output says come first: the screen cuts it where the lines it says itself begin
    if let Some(earlier) = result.note.take() {
        lines.push(earlier);
    }
    let were = match (restored, files.len()) {
        (false, _) => String::new(),
        (true, 1) => "\nIt was put back.".to_string(),
        (true, _) => "\nThey were put back.".to_string(),
    };
    lines.push(format!("The command changed files: {}{were}", some_of(&files)));
    result.note = Some(lines.join("\n"));
    // why it stopped (a time limit, a person) stays; the files are added to it
    let shown: Vec<String> = files.iter().take(MOST_FILES).map(|f| kb_base::secrets::redact(f)).collect();
    add_to_reason(&mut result.reason, "changed_files", "files", json!(shown));
    add_to_reason(&mut result.reason, "changed_files", "count", json!(files.len()));
    add_to_reason(&mut result.reason, "changed_files", "restored", json!(restored));
    if let Some(kept) = kept {
        add_to_reason(&mut result.reason, "changed_files", "kept", json!(kept));
    }
    // a stopped command stays stopped; anything else failed
    if result.state != "cancelled" {
        result.state = "failed";
    }
    Ok(())
}

/// The first names, then how many more.
fn some_of(files: &[String]) -> String {
    let shown = files.iter().take(MOST_FILES).map(String::as_str).collect::<Vec<_>>().join(", ");
    let more = files.len().saturating_sub(MOST_FILES);
    if more == 0 { shown } else { format!("{shown} and {more} more") }
}

async fn finish(
    session: &Session,
    row: ticket_check::Model,
    result: Outcome,
    mut tail: String,
    cut: bool,
) -> Result<(), DbErr> {
    if let Some(note) = &result.note {
        if !tail.is_empty() {
            tail.push('\n');
        }
        tail.push_str(&kb_base::secrets::redact(note));
    }
    let mut reason = result.reason;
    if cut {
        match reason.as_object_mut() {
            Some(map) => {
                map.insert("cut".into(), json!(true));
            }
            None => reason = json!({"cut": true}),
        }
    }
    let reason = if reason.is_null() { String::new() } else { kb_base::pyjson::dumps(&reason) };
    let ticket_id = row.ticket_id.clone();
    ticket_check::Entity::update_many()
        .col_expr(ticket_check::Column::State, Expr::value(result.state))
        .col_expr(ticket_check::Column::ExitCode, Expr::value(result.exit_code))
        .col_expr(ticket_check::Column::Tail, Expr::value(tail))
        .col_expr(ticket_check::Column::Reason, Expr::value(reason))
        .col_expr(ticket_check::Column::Pid, Expr::value(Option::<i32>::None))
        .col_expr(ticket_check::Column::PidStartedAt, Expr::value(Option::<i64>::None))
        .col_expr(ticket_check::Column::EndedAt, Expr::value(kb_base::time::now_iso()))
        .filter(ticket_check::Column::Id.eq(row.id.as_str()))
        .exec(session)
        .await?;
    session.commit().await?;
    publish(&ticket_id, result.state).await;
    Ok(())
}

/// Takes the row from queued to running; `false` when it was stopped or deleted meanwhile.
async fn claim(session: &Session, id: &str, at: &str) -> Result<bool, DbErr> {
    let claimed = ticket_check::Entity::update_many()
        .col_expr(ticket_check::Column::State, Expr::value("running"))
        .col_expr(ticket_check::Column::StartedAt, Expr::value(at))
        .filter(ticket_check::Column::Id.eq(id))
        .filter(ticket_check::Column::State.eq("queued"))
        .exec(session)
        .await?;
    session.commit().await?;
    Ok(claimed.rows_affected > 0)
}

async fn release(session: &Session, id: &str) -> Result<(), DbErr> {
    ticket_check::Entity::update_many()
        .col_expr(ticket_check::Column::State, Expr::value("queued"))
        .col_expr(ticket_check::Column::StartedAt, Expr::value(Option::<String>::None))
        .filter(ticket_check::Column::Id.eq(id))
        .filter(ticket_check::Column::State.eq("running"))
        .exec(session)
        .await?;
    session.commit().await
}

async fn note_process(session: &Session, id: &str, pid: u32) -> Result<(), DbErr> {
    let born = tokio::task::spawn_blocking(move || process::started_at(pid)).await.ok().flatten();
    ticket_check::Entity::update_many()
        .col_expr(ticket_check::Column::Pid, Expr::value(i32::try_from(pid).ok()))
        .col_expr(ticket_check::Column::PidStartedAt, Expr::value(born))
        .filter(ticket_check::Column::Id.eq(id))
        .exec(session)
        .await?;
    session.commit().await
}

async fn run_row(
    session: &Session,
    setup: &Setup,
    worktree: &ai_worktree::Model,
    commit: &str,
    row: ticket_check::Model,
    stop: &Stop,
) -> Result<Turn, super::Error> {
    let dir = PathBuf::from(&worktree.path);
    let mut env = crate::project_env::with_path(None, Some(&setup.env_path));
    if let Some(port) = worktree.port {
        env.insert("PORT".to_string(), port.to_string());
    }
    env.insert(process::MARK.to_string(), row.id.clone());
    let ignored = changes::ignored(&dir).await.map_err(super::Error::Other)?;
    let (commit, branch) = (commit.to_string(), worktree.branch.clone());
    let before = Before { commit, branch, at: kb_base::time::now_iso(), ignored };
    let claimed = {
        // not while the folder is being removed
        let turn = super::turn_of(&row.ticket_id);
        let _one = turn.lock().await;
        claim(session, &row.id, &before.at).await?
    };
    if !claimed {
        return Ok(Turn::Done);
    }
    // the row is written first and the runs are looked at second; a run does the same the other way round, so one of
    // the two always sees the other
    if team_at_work(session, &row.ticket_id).await? {
        release(session, &row.id).await?;
        return Ok(Turn::TeamFirst);
    }
    let (mut child, mut out) = match shell::start(&row.command, &dir, &env) {
        Ok(started) => started,
        Err(err) => {
            let result =
                Outcome { state: "could_not_run", exit_code: None, reason: Value::Null, note: Some(err.to_string()) };
            finish(session, row, result, String::new(), false).await?;
            return Ok(Turn::Done);
        }
    };
    if let Some(pid) = child.id() {
        // the command runs either way: without the id it is found again by its mark
        if let Err(err) = note_process(session, &row.id, pid).await {
            tracing::warn!(target: "kanban.ai.checks", "Could not note the process of a check: {err}");
        }
    }
    publish(&row.ticket_id, "running").await;
    let mut tail = Tail::default();
    let ended = wait_for(&mut child, &mut out, &mut tail, setup.minutes, &stop.token, &row.id).await;
    // the command may have taken half an hour: an import or another database since then has closed the old session,
    // and the end has to be written where the rows are now
    let session = &database::session();
    let mut result = outcome(&ended, setup.minutes, stop);
    if let Err(err) = tidy(session, &row, &dir, &before, &mut result).await {
        // what the command left is not known: it must not read as passed
        result = Outcome {
            state: "could_not_run",
            exit_code: None,
            reason: json!({"code": "error"}),
            note: Some(format!("The board could not look at the folder afterwards: {err}")),
        };
    }
    let (text, cut) = tail.finish();
    finish(session, row, result, text, cut).await?;
    Ok(Turn::Done)
}

/// Stops what is left of the command of a row: its group when its process is still the one that was started (an id
/// that was given to another program since is left alone), and everything that carries its mark.
async fn kill_leftover(row: &ticket_check::Model) {
    if let Some(pid) = row.pid.and_then(|p| u32::try_from(p).ok()) {
        let born = tokio::task::spawn_blocking(move || process::started_at(pid)).await.ok().flatten();
        if process::same_start(born, row.pid_started_at) {
            proc::kill_group(Some(pid)).await;
        }
    }
    let id = row.id.clone();
    let _ = tokio::task::spawn_blocking(move || process::kill_marked(&id)).await;
}

/// The lines about the files a command that was cut off may have left; they are not put back, as nobody can say any
/// more whose they are. When the board was cut off while it put files back, the copy it had made is named.
async fn left_behind(session: &Session, row: &ticket_check::Model) -> Result<Vec<String>, DbErr> {
    let Some(worktree) = ai_worktree::Entity::find_by_id(&row.ticket_id).one(session).await? else {
        return Ok(Vec::new());
    };
    let dir = Path::new(&worktree.path);
    let mut lines = copy_lines(&changes::copies(dir, &row.id).await);
    let files = changes::status(dir).await.map_or_else(|_| Vec::new(), |list| changes::names(&list));
    if !files.is_empty() {
        let names = kb_base::secrets::redact(&some_of(&files));
        lines.push(format!("The stopped command may have left changes in the folder: {names}"));
    }
    Ok(lines)
}

/// At start: what the last run of the board left queued or running is stopped and marked as cancelled.
///
/// # Errors
/// A database error.
pub async fn recover() -> Result<(), DbErr> {
    let session = database::session();
    let rows = ticket_check::Entity::find()
        .filter(ticket_check::Column::State.is_in(["queued", "running"]))
        .all(&session)
        .await?;
    for row in rows {
        if stop_of(&row.ticket_id, &row.id).is_some() {
            continue;
        }
        let mut tail = row.tail.clone();
        if row.state == "running" {
            kill_leftover(&row).await;
            for line in left_behind(&session, &row).await? {
                tail = if tail.is_empty() { line } else { format!("{tail}\n{line}") };
            }
        }
        let reason = kb_base::pyjson::dumps(&json!({"code": "closed"}));
        ticket_check::Entity::update_many()
            .col_expr(ticket_check::Column::State, Expr::value("cancelled"))
            .col_expr(ticket_check::Column::Tail, Expr::value(tail))
            .col_expr(ticket_check::Column::Reason, Expr::value(reason))
            .col_expr(ticket_check::Column::Pid, Expr::value(Option::<i32>::None))
            .col_expr(ticket_check::Column::PidStartedAt, Expr::value(Option::<i64>::None))
            .col_expr(ticket_check::Column::EndedAt, Expr::value(kb_base::time::now_iso()))
            .filter(ticket_check::Column::Id.eq(row.id.as_str()))
            .exec(&session)
            .await?;
    }
    session.commit().await
}

/// At shutdown: stops what runs and waits a short while for the rows to be written.
pub async fn shutdown() {
    CLOSING.store(true, Ordering::Relaxed);
    for batch in locked(&BATCHES).values() {
        for stop in batch.stops.values() {
            stop.now(Why::Closed);
        }
    }
    for _ in 0..100 {
        if locked(&BATCHES).is_empty() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
}
