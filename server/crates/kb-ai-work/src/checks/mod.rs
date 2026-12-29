//! The checks the board runs itself (issue #493): a project's test, lint and build commands, run on the commit of a
//! ticket's folder, and what came out of them (table `ticket_check`).
//!
//! - A check is three rows, one for each command, sharing a `batch`. They run one after the other in the ticket's
//!   worktree, each in a process group of its own and with a time limit (`ops.check_minutes`).
//! - One check at a time for a ticket and [`MAX_AT_ONCE`] on this computer. A check waits while a run of the team
//!   works in the folder, and a run waits while a check runs there ([`holds_folder`]).
//! - A command runs only on a folder without changes that are not in a commit. One that changes files fails; the
//!   files are kept in a ref (`refs/kanban/checks/<row>`) and then put back.
//! - The board touches nothing else there. While a merge, rebase, cherry-pick, revert or bisect is open in the folder,
//!   it is off the ticket's branch or git cannot read it, no command starts, nothing is put back and no branch is
//!   switched; the row says why.
//! - At start, what the last run of the board left running is stopped ([`recover`]).

pub(crate) mod changes;
mod output;
mod process;
mod run;

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::{Arc, LazyLock, Mutex, PoisonError};

use kb_db::entities::{
    ai_project_settings, ai_question, ai_run, ai_run_command, ai_team, ai_worktree, project, ticket, ticket_check,
};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use kb_db::{Session, database};
use serde_json::{Map, Value, json};

pub use output::{TAIL_BYTES, TAIL_LINES, Tail};
pub use process::started_at;
pub use run::{recover, shutdown};

/// The commands of a check, in the order they run.
pub const KINDS: [&str; 3] = ["test", "lint", "build"];
/// How many checks run at the same time on this computer.
pub const MAX_AT_ONCE: usize = 2;
/// The time limit of one command when the project sets none, in minutes.
pub const DEFAULT_MINUTES: f64 = 30.0;

const UNCOMMITTED: &str = "The folder has changes that are not in a commit";
const NO_WORKTREE: &str = "There is no work on this ticket yet. Its folder comes with the first run.";
const FOLDER_GONE: &str = "The folder of this ticket is gone, so nothing can be checked again.";
const OFF: &str = "Turn on a folder per ticket first";
const RUNNING: &str = "Checks are already running for this ticket.";
const CLOSING: &str = "The board is closing. Start the checks when it is open again.";
/// What an action on a ticket's folder is told while a check works in it ([`holds_folder`]).
pub const BUSY_FOLDER: &str = "The checks are running in this ticket's folder. Stop them or let them end first.";
/// What a person with the role viewer is told.
pub const NO_RIGHT: &str = "You can read this project, not run its commands.";

/// Why a request about checks is refused.
#[derive(Debug)]
pub enum Error {
    /// No ticket or check with that id.
    NotFound(&'static str),
    /// The person may only read.
    Forbidden(&'static str),
    /// It cannot be done as things are; the text says what to do.
    Refused(String),
    /// The database call failed.
    Db(DbErr),
    /// Git or the file system failed.
    Other(String),
}

impl From<DbErr> for Error {
    fn from(err: DbErr) -> Self {
        Error::Db(err)
    }
}

impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Error::NotFound(text) | Error::Forbidden(text) => f.write_str(text),
            Error::Refused(text) | Error::Other(text) => f.write_str(text),
            Error::Db(err) => write!(f, "{err}"),
        }
    }
}

impl std::error::Error for Error {}

/// What the project says about checks: its commands, the ones switched off and the time limit.
#[derive(Debug, Clone)]
struct Setup {
    worktrees_on: bool,
    commands: Map<String, Value>,
    off: Vec<String>,
    minutes: f64,
    env_path: Vec<String>,
    /// the repository the project's settings name for the folders
    repo: bool,
}

impl Setup {
    fn of(settings: &ai_project_settings::Model) -> Setup {
        let cfg = kb_ai::ops::get(Some(settings));
        let worktrees_on = cfg
            .get("worktrees")
            .and_then(Value::as_object)
            .and_then(|w| w.get("on"))
            .is_some_and(kb_base::pyjson::truthy);
        let commands = cfg.get("commands").and_then(Value::as_object).cloned().unwrap_or_default();
        let off = cfg
            .get("checks_off")
            .and_then(Value::as_array)
            .map(|list| list.iter().filter_map(Value::as_str).map(str::to_string).collect())
            .unwrap_or_default();
        let repo = cfg
            .get("worktrees")
            .and_then(Value::as_object)
            .and_then(|w| w.get("repo"))
            .and_then(Value::as_str)
            .is_some_and(|path| !path.trim().is_empty());
        let minutes = cfg.get("check_minutes").and_then(minutes_of).unwrap_or(DEFAULT_MINUTES);
        Setup { worktrees_on, commands, off, minutes, env_path: crate::project_env::extra(Some(settings)), repo }
    }

    fn command(&self, kind: &str) -> String {
        self.commands.get(kind).and_then(Value::as_str).unwrap_or("").trim().to_string()
    }
}

/// `ops.check_minutes` as a number of minutes: a number (or its text) above zero, at most a day.
fn minutes_of(value: &Value) -> Option<f64> {
    let minutes = match value {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.trim().parse().ok(),
        _ => None,
    }?;
    (minutes.is_finite() && minutes > 0.0).then(|| minutes.min(24.0 * 60.0))
}

/// The first seven letters of a commit, as the screen names it.
pub fn short(commit: &str) -> &str {
    commit.get(..7).unwrap_or(commit)
}

/// A row as the API gives it: the commit shortened, the reason as an object, `cut` for an output that is only
/// the end of what was printed, and nothing about the process.
pub fn to_dict(row: &ticket_check::Model) -> Value {
    let mut reason = serde_json::from_str::<Value>(&row.reason).unwrap_or(Value::Null);
    // Kept with the reason in the table, given beside it: a passed row has an output to cut and no reason.
    let cut = reason.as_object_mut().and_then(|map| map.remove("cut")).is_some();
    if reason.as_object().is_some_and(serde_json::Map::is_empty) {
        reason = Value::Null;
    }
    json!({
        "id": row.id,
        "ticket_id": row.ticket_id,
        "kind": row.kind,
        "command": row.command,
        "state": row.state,
        "exit_code": row.exit_code,
        "commit": row.commit.as_deref().map(short),
        "tail": row.tail,
        "cut": cut,
        "asked_at": row.created_at,
        "started_at": row.started_at,
        "ended_at": row.ended_at,
        "asked_by": row.asked_by,
        "reason": reason,
    })
}

fn order_of(kind: &str) -> usize {
    KINDS.iter().position(|k| *k == kind).unwrap_or(KINDS.len())
}

/// The rows of the ticket's newest check, in the order test, lint, build; empty before the first one.
///
/// # Errors
/// A database error.
pub async fn latest(session: &Session, ticket_id: &str) -> Result<Vec<ticket_check::Model>, DbErr> {
    let newest = ticket_check::Entity::find()
        .filter(ticket_check::Column::TicketId.eq(ticket_id))
        .order_by_desc(ticket_check::Column::CreatedAt)
        .order_by_desc(ticket_check::Column::Batch)
        .one(session)
        .await?;
    let Some(newest) = newest else { return Ok(Vec::new()) };
    let mut rows = batch_rows(session, &newest.batch).await?;
    rows.sort_by_key(|row| order_of(&row.kind));
    Ok(rows)
}

async fn batch_rows(session: &Session, batch: &str) -> Result<Vec<ticket_check::Model>, DbErr> {
    let mut rows = ticket_check::Entity::find().filter(ticket_check::Column::Batch.eq(batch)).all(session).await?;
    rows.sort_by_key(|row| order_of(&row.kind));
    Ok(rows)
}

async fn unfinished(session: &Session, ticket_id: &str) -> Result<Vec<ticket_check::Model>, DbErr> {
    ticket_check::Entity::find()
        .filter(ticket_check::Column::TicketId.eq(ticket_id))
        .filter(ticket_check::Column::State.is_in(["queued", "running"]))
        .all(session)
        .await
}

/// Whether a check is working in the ticket's folder: a command of it runs, or one has run and another is to come.
/// A run of the team does not start then, or the command's changes would be mixed with the AI's work.
///
/// # Errors
/// A database error.
pub async fn holds_folder(session: &Session, ticket_id: &str) -> Result<bool, DbErr> {
    // while the board joins the ticket to its release it merges there
    if crate::releases::holds_folder(session, ticket_id).await? {
        return Ok(true);
    }
    let waiting = unfinished(session, ticket_id).await?;
    if waiting.iter().any(|row| row.state == "running") {
        return Ok(true);
    }
    let Some(queued) = waiting.first() else { return Ok(false) };
    Ok(batch_rows(session, &queued.batch).await?.iter().any(|row| row.started_at.is_some()))
}

/// The runs of the ticket that ask something and whose answer is there: words that lie with the runner, or a choice for
/// every question that stops them. They get it when the check in the folder has ended.
async fn words_wait(session: &Session, ticket_id: &str) -> Result<Vec<String>, DbErr> {
    let asking = ai_run::Entity::find()
        .filter(ai_run::Column::TicketId.eq(ticket_id))
        .filter(ai_run::Column::State.eq("needs_input"))
        .all(session)
        .await?;
    if asking.is_empty() {
        return Ok(Vec::new());
    }
    let left = ai_run_command::Entity::find()
        .filter(ai_run_command::Column::RunId.is_in(asking.iter().map(|run| run.id.as_str())))
        .filter(ai_run_command::Column::Command.is_in(["message", "answer"]))
        .filter(ai_run_command::Column::TakenAt.is_null())
        .all(session)
        .await?;
    let mut runs: HashSet<String> = left.into_iter().map(|command| command.run_id).collect();
    let questions = ai_question::Entity::find()
        .filter(ai_question::Column::RunId.is_in(asking.iter().map(|run| run.id.as_str())))
        .filter(ai_question::Column::Level.eq("stops"))
        .filter(ai_question::Column::DeliveredAt.is_null())
        .all(session)
        .await?;
    let of = |run_id: &str, states: [&str; 2]| {
        questions.iter().any(|q| q.run_id.as_deref() == Some(run_id) && states.contains(&q.state.as_str()))
    };
    for run in &asking {
        if of(&run.id, ["answered", "defaulted"]) && !of(&run.id, ["open", "answering"]) {
            runs.insert(run.id.clone());
        }
    }
    Ok(runs.into_iter().collect())
}

/// Whether the hand-over that the ticket's status asks for waits for its folder. One of a status that the ticket has
/// left meanwhile does not happen any more, and Review hands nothing over on the route `local`.
async fn handover_waits(session: &Session, ticket: &ticket::Model, row: &ai_worktree::Model) -> bool {
    if !move_waits(&ticket.id, &ticket.status) {
        return false;
    }
    // one line that cannot be decided does not take the rest of the answer away
    ticket.status != "review"
        || crate::worktrees::review_pushes(session, row).await.unwrap_or_else(|err| {
            tracing::warn!(target: "kanban.ai.checks", "The hand-over route of {} is unknown: {err}", ticket.id);
            false
        })
}

/// Whether a run of the team is at work in the ticket's folder now.
async fn team_at_work(session: &Session, ticket_id: &str) -> Result<bool, DbErr> {
    let run = ai_run::Entity::find()
        .filter(ai_run::Column::TicketId.eq(ticket_id))
        .filter(ai_run::Column::State.is_in(["starting", "running"]))
        .one(session)
        .await?;
    Ok(run.is_some())
}

/// The ticket and what its project says about checks.
async fn ticket_setup(session: &Session, ticket_id: &str) -> Result<(ticket::Model, Setup), Error> {
    let Some(ticket) = ticket::Entity::find_by_id(ticket_id).one(session).await? else {
        return Err(Error::NotFound("Ticket not found"));
    };
    let settings = kb_ai::store::get_settings(session, &ticket.project_id).await?;
    Ok((ticket, Setup::of(&settings)))
}

/// The ticket's worktree: `"off"`, `"none"`, `"gone"` or `"ready"`, and the row when there is one.
async fn folder_of(
    session: &Session,
    setup: &Setup,
    ticket_id: &str,
) -> Result<(&'static str, Option<ai_worktree::Model>), DbErr> {
    if !setup.worktrees_on {
        return Ok(("off", None));
    }
    let Some(row) = ai_worktree::Entity::find_by_id(ticket_id).one(session).await? else {
        return Ok(("none", None));
    };
    let there = row.state != "removed" && Path::new(&row.path).join(".git").exists();
    Ok((if there { "ready" } else { "gone" }, Some(row)))
}

/// Refuses a member of the project whose role is viewer. Everybody else may, as they may change the ticket.
async fn may_run(session: &Session, project_id: &str) -> Result<(), Error> {
    let members = kb_doctext::docs_access::members_of(session, project_id).await?;
    let actor = kb_base::activity::current_actor();
    if kb_doctext::docs_access::has_access(&members, &actor)
        && kb_doctext::docs_access::role_in(&members, &actor) == "viewer"
    {
        return Err(Error::Forbidden(NO_RIGHT));
    }
    Ok(())
}

fn uncommitted(count: usize) -> String {
    let files = if count == 1 { "file" } else { "files" };
    format!("{UNCOMMITTED}: {count} {files}. Commit them first.")
}

/// Whether the project has an AI team and a repository for it to work in: without both, the ticket shows no checks.
async fn has_ai_and_repository(session: &Session, project_id: &str, setup: &Setup) -> Result<bool, DbErr> {
    let teams = ai_team::Entity::find().filter(ai_team::Column::ProjectId.eq(project_id)).all(session).await?;
    if teams.is_empty() {
        return Ok(false);
    }
    if setup.repo || teams.iter().any(|team| team.working_dir.as_deref().is_some_and(|dir| !dir.is_empty())) {
        return Ok(true);
    }
    let found = project::Entity::find_by_id(project_id).one(session).await?;
    Ok(found.and_then(|p| p.repo_path).is_some_and(|path| !path.is_empty()))
}

/// What `GET /api/tickets/{id}/checks/folder` answers: where the ticket's folder is, what stops a check, and what a
/// check would run.
///
/// # Errors
/// An unknown ticket, or a database error.
pub async fn folder_info(ticket_id: &str) -> Result<Value, Error> {
    let session = database::session();
    let (ticket, setup) = ticket_setup(&session, ticket_id).await?;
    let (folder, row) = folder_of(&session, &setup, ticket_id).await?;
    let mut head = None;
    let mut dirty = 0;
    let mut blocked = None;
    // while a check runs, its own commands change the folder: that is not a person's doing
    let busy = holds_folder(&session, ticket_id).await?;
    if let ("ready", Some(row)) = (folder, &row) {
        let seen = changes::look_to_run(Path::new(&row.path), &row.branch).await;
        match seen {
            Ok(seen) => {
                head = Some(short(&seen.head).to_string());
                dirty = if busy { 0 } else { seen.files.len() };
            }
            Err(why) => {
                head = changes::look(Path::new(&row.path)).await.ok().map(|seen| short(&seen.head).to_string());
                blocked = (!busy).then(|| kb_base::secrets::redact(&why));
            }
        }
    }
    let handover = match &row {
        Some(row) if busy => handover_waits(&session, &ticket, row).await,
        _ => false,
    };
    let words = if busy { words_wait(&session, ticket_id).await? } else { Vec::new() };
    let commands: Map<String, Value> =
        KINDS.iter().map(|kind| ((*kind).to_string(), json!(setup.command(kind)))).collect();
    Ok(json!({
        // a folder that was made once shows its results, whatever the team list says now
        "available": row.is_some() || has_ai_and_repository(&session, &ticket.project_id, &setup).await?,
        "folder": folder,
        "head": head,
        "uncommitted": dirty,
        // an unfinished merge and the like, another branch, or a folder git cannot read: the whole sentence
        "blocked": blocked,
        "waits": run::waits(ticket_id),
        // what the person asked for meanwhile and does not see happen: it goes on when the check has ended
        "handover_waits": handover,
        "words_wait": words,
        "commands": commands,
        "off": setup.off,
        "minutes": setup.minutes,
        "can_run": may_run(&session, &ticket.project_id).await.is_ok(),
    }))
}

/// The lock that keeps two starts of one ticket apart; another ticket's slow repository holds nobody up.
pub(crate) fn turn_of(ticket_id: &str) -> Arc<tokio::sync::Mutex<()>> {
    static TURNS: LazyLock<Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>> = LazyLock::new(Default::default);
    let mut turns = TURNS.lock().unwrap_or_else(PoisonError::into_inner);
    turns.entry(ticket_id.to_string()).or_default().clone()
}

/// The moves that already wait for a folder: ticket and status.
static WAITING: LazyLock<Mutex<HashSet<(String, String)>>> = LazyLock::new(Default::default);

/// Waits until no check works in the ticket's folder: a hand-over that a move of the ticket to `status` asked for does
/// not happen in the middle of one. `false` when it is not to happen any more: after a wait the ticket is no longer in
/// that status, another move to it already waits, or the board is closing.
///
/// # Errors
/// A database error.
pub(crate) async fn after_the_checks(ticket_id: &str, status: &str) -> Result<bool, DbErr> {
    if !holds_folder(&database::session(), ticket_id).await? {
        return Ok(true);
    }
    let key = (ticket_id.to_string(), status.to_string());
    if !WAITING.lock().unwrap_or_else(PoisonError::into_inner).insert(key.clone()) {
        return Ok(false);
    }
    run::publish(ticket_id, "handover").await;
    let waited = wait_for_folder(ticket_id, status).await;
    WAITING.lock().unwrap_or_else(PoisonError::into_inner).remove(&key);
    waited
}

/// Whether the hand-over of a move of the ticket to `status` waits for its folder.
pub(crate) fn move_waits(ticket_id: &str, status: &str) -> bool {
    let key = (ticket_id.to_string(), status.to_string());
    WAITING.lock().unwrap_or_else(PoisonError::into_inner).contains(&key)
}

async fn wait_for_folder(ticket_id: &str, status: &str) -> Result<bool, DbErr> {
    while holds_folder(&database::session(), ticket_id).await? {
        tokio::time::sleep(std::time::Duration::from_secs(1)).await;
    }
    // the person may have moved the ticket since: what they asked for first is not what they want now
    let now = ticket::Entity::find_by_id(ticket_id).one(&database::session()).await?;
    Ok(!run::closing() && now.is_some_and(|ticket| ticket.status == status))
}

/// Starts a check of the ticket: three rows, queued (or skipped when there is nothing to run), and a task that works
/// through them. Returns the commit they run on, `None` while a run of the team is at work in the folder, and the
/// rows.
///
/// # Errors
/// An unknown ticket, a person who may only read, no folder to run in, a folder with an unfinished merge or the like,
/// changes that are not in a commit, a check that is already on its way, a board that is closing, or a database error.
pub async fn start(ticket_id: &str, asked_by: &str) -> Result<(Option<String>, Vec<ticket_check::Model>), Error> {
    if run::closing() {
        return Err(Error::Refused(CLOSING.into()));
    }
    let turn = turn_of(ticket_id);
    let _one = turn.lock().await;
    let session = database::session();
    let (ticket, setup) = ticket_setup(&session, ticket_id).await?;
    may_run(&session, &ticket.project_id).await?;
    let (folder, row) = folder_of(&session, &setup, ticket_id).await?;
    let row = match (folder, row) {
        ("ready", Some(row)) => row,
        ("off", _) => return Err(Error::Refused(OFF.into())),
        ("none", _) => return Err(Error::Refused(NO_WORKTREE.into())),
        _ => return Err(Error::Refused(FOLDER_GONE.into())),
    };
    if !unfinished(&session, ticket_id).await?.is_empty() {
        return Err(Error::Refused(RUNNING.into()));
    }
    // while the team works the folder changes by itself: the commit is noted when its run has ended
    let commit = if team_at_work(&session, ticket_id).await? {
        None
    } else {
        let seen = changes::look_to_run(Path::new(&row.path), &row.branch).await;
        let seen = seen.map_err(|why| Error::Refused(kb_base::secrets::redact(&why)))?;
        if !seen.files.is_empty() {
            return Err(Error::Refused(uncommitted(seen.files.len())));
        }
        Some(seen.head)
    };
    let batch = uuid::Uuid::new_v4().simple().to_string();
    let now = kb_base::time::now_iso();
    let mut rows = Vec::new();
    for kind in KINDS {
        let command = setup.command(kind);
        let mut new = ticket_check::new();
        let skipped = if command.is_empty() {
            Some(("no_command", "No command set"))
        } else if setup.off.iter().any(|off| off == kind) {
            Some(("switched_off", "Known to fail already, so it is off"))
        } else {
            None
        };
        use kb_db::sea_orm::ActiveValue::Set;
        new.id = Set(uuid::Uuid::new_v4().simple().to_string());
        new.ticket_id = Set(ticket_id.to_string());
        new.batch = Set(batch.clone());
        new.commit = Set(commit.clone());
        new.kind = Set(kind.to_string());
        new.command = Set(command);
        new.asked_by = Set(asked_by.to_string());
        new.created_at = Set(now.clone());
        if let Some((code, text)) = skipped {
            new.state = Set("skipped".to_string());
            new.tail = Set(text.to_string());
            new.reason = Set(kb_base::pyjson::dumps(&json!({"code": code})));
            new.ended_at = Set(Some(now.clone()));
        }
        rows.push(kb_db::sea_orm::ActiveModelTrait::insert(new, &session).await?);
    }
    session.commit().await?;
    run::spawn(ticket_id, &batch, &rows);
    run::publish(ticket_id, "queued").await;
    Ok((commit, rows))
}

/// What the newest check of a ticket says about a commit.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Verdict {
    /// Nothing was checked there, or with other commands, or the check did not get to its end.
    Unknown,
    /// It is still on its way.
    Going,
    /// Nothing failed; what has no command was skipped.
    Passed,
    /// These kinds failed.
    Failed(Vec<String>),
    /// The command of this kind does not exist.
    CouldNotRun {
        /// Which of [`KINDS`].
        kind: String,
        /// The command.
        command: String,
    },
    /// A person stopped it.
    Stopped,
    /// It did not start because of how the folder is; the sentence says how.
    Blocked(String),
}

/// What the newest check of the ticket says about the commit `head` (its full id) with the commands of now.
///
/// # Errors
/// An unknown ticket, or a database error.
pub(crate) async fn verdict(session: &Session, ticket_id: &str, head: &str) -> Result<Verdict, Error> {
    let (_, setup) = ticket_setup(session, ticket_id).await?;
    let rows = latest(session, ticket_id).await?;
    if rows.iter().any(|row| matches!(row.state.as_str(), "queued" | "running")) {
        return Ok(Verdict::Going);
    }
    let as_now = |row: &ticket_check::Model| {
        let skip = setup.command(&row.kind).is_empty() || setup.off.contains(&row.kind);
        row.command == setup.command(&row.kind) && (row.state == "skipped") == skip
    };
    if rows.is_empty() || rows.iter().any(|row| row.commit.as_deref() != Some(head) || !as_now(row)) {
        return Ok(Verdict::Unknown);
    }
    if let Some(row) = rows.iter().find(|row| row.state == "could_not_run") {
        return Ok(Verdict::CouldNotRun { kind: row.kind.clone(), command: row.command.clone() });
    }
    let failed: Vec<String> = rows.iter().filter(|row| row.state == "failed").map(|row| row.kind.clone()).collect();
    if !failed.is_empty() {
        return Ok(Verdict::Failed(failed));
    }
    if let Some(row) = rows.iter().find(|row| row.state == "cancelled") {
        let reason = serde_json::from_str::<Value>(&row.reason).unwrap_or_default();
        return Ok(match reason["code"].as_str() {
            Some("stopped") => Verdict::Stopped,
            Some("blocked") => Verdict::Blocked(reason["text"].as_str().unwrap_or_default().to_string()),
            _ => Verdict::Unknown,
        });
    }
    Ok(Verdict::Passed)
}

/// The line of the newest check's output that says what failed, for the list a ticket is sent back with.
///
/// # Errors
/// A database error.
pub(crate) async fn what_failed(session: &Session, ticket_id: &str, kind: &str) -> Result<Option<String>, DbErr> {
    let rows = latest(session, ticket_id).await?;
    Ok(rows.into_iter().find(|row| row.kind == kind).and_then(|row| output::what_failed(&row.tail)))
}

/// When the newest check of the ticket ended, if it was of the commit `head`.
///
/// # Errors
/// A database error.
pub(crate) async fn ended_at(session: &Session, ticket_id: &str, head: &str) -> Result<Option<String>, DbErr> {
    let rows = latest(session, ticket_id).await?;
    Ok(rows.into_iter().filter(|row| row.commit.as_deref() == Some(head)).filter_map(|row| row.ended_at).max())
}

/// Whether the project has no command that a check would run.
pub(crate) fn nothing_to_run(settings: &ai_project_settings::Model) -> bool {
    let setup = Setup::of(settings);
    KINDS.iter().all(|kind| setup.command(kind).is_empty() || setup.off.iter().any(|off| off == kind))
}

/// Whether the project gives each ticket a folder of its own.
pub(crate) fn folders_on(settings: &ai_project_settings::Model) -> bool {
    Setup::of(settings).worktrees_on
}

/// Stops what is left of the ticket's check, for `by`.
///
/// # Errors
/// A database error.
pub(crate) async fn stop_all(ticket_id: &str, by: &str) -> Result<(), DbErr> {
    let session = database::session();
    for row in unfinished(&session, ticket_id).await? {
        run::stop(&session, &row, by).await?;
    }
    Ok(())
}

/// Stops the check row `id` (and its command, when it runs); returns the row.
///
/// # Errors
/// An unknown check, a person who may only read, a check that has ended, or a database error.
pub async fn cancel(id: &str, by: &str) -> Result<ticket_check::Model, Error> {
    let session = database::session();
    let Some(row) = ticket_check::Entity::find_by_id(id).one(&session).await? else {
        return Err(Error::NotFound("Check not found"));
    };
    if let Some(ticket) = ticket::Entity::find_by_id(row.ticket_id.as_str()).one(&session).await? {
        may_run(&session, &ticket.project_id).await?;
    }
    if !matches!(row.state.as_str(), "queued" | "running") {
        return Err(Error::Refused("This check has already ended.".into()));
    }
    run::stop(&session, &row, by).await?;
    let row = ticket_check::Entity::find_by_id(id).one(&session).await?.unwrap_or(row);
    Ok(row)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_time_limit_is_a_number_above_zero_and_at_most_a_day() {
        assert_eq!(minutes_of(&json!(30)), Some(30.0));
        assert_eq!(minutes_of(&json!("0.5")), Some(0.5));
        assert_eq!(minutes_of(&json!(100_000)), Some(1440.0));
        for bad in [json!(0), json!(-1), json!("soon"), json!(null), json!(true)] {
            assert_eq!(minutes_of(&bad), None, "{bad}");
        }
    }

    #[test]
    fn a_commit_is_named_by_its_first_seven_letters() {
        assert_eq!(short("1a2b3c4d5e6f"), "1a2b3c4");
        assert_eq!(short("1a"), "1a");
        assert_eq!(uncommitted(1), "The folder has changes that are not in a commit: 1 file. Commit them first.");
        assert_eq!(uncommitted(2), "The folder has changes that are not in a commit: 2 files. Commit them first.");
    }
}
