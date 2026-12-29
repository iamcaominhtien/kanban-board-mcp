//! Queueing and the scheduler (`services/ai/runs.py` lines 237-562): `create_run`, `_blocking_reason`, `tick`, `_loop`,
//! `start_scheduler`, `stop_scheduler`, `recover_on_startup`, `_start`.

use std::time::{Duration, Instant};

use chrono::Utc;
use kb_ai::providers::merged_config;
use kb_ai::store::{active_runs, get_profile, get_settings, loads, now_iso, parse_iso};
use kb_ai::{audit, budget, guard, quota, runner_link};
use kb_ai_work::releases::last_look::STARTS_PASS;
use kb_ai_work::releases::{self, driving};
use kb_base::ctx;
use kb_base::ctx::BoxFuture;
use kb_db::Session;
use kb_db::database;
use kb_db::entities::{ai_account, ai_project_settings, ai_run, ai_team, member, ticket};
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{
    ActiveModelTrait, ActiveValue::Set, ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect,
};
use serde_json::{Map, Value, json};

use super::describe::publish_dict;
use super::{BOARD_CLOSED, RT, RunError, cancel, defers_to_runner, join_notes, refuse, spawn_execute};
use crate::{cli, seams, teams};

/// The keyword arguments of `create_run`.
#[derive(Debug, Clone, Copy)]
pub struct NewRun<'a> {
    /// The ticket the run is on (None: a run on a target).
    pub ticket_id: Option<&'a str>,
    /// The team.
    pub member_id: &'a str,
    /// work | ask
    pub mode: &'a str,
    /// What started the run.
    pub trigger: &'a str,
    /// Who started it.
    pub started_by: &'a str,
    /// What the lead is asked.
    pub instruction: &'a str,
    /// The CLI session to continue.
    pub resume_session: Option<&'a str>,
    /// team | assistant | schedule
    pub kind: &'a str,
    /// An assistant's target.
    pub target: Option<&'a str>,
    /// How many AI-to-AI hand-offs lie behind the run.
    pub depth: i32,
}

impl Default for NewRun<'_> {
    fn default() -> Self {
        NewRun {
            ticket_id: None,
            member_id: "",
            mode: "work",
            trigger: "assign",
            started_by: "user",
            instruction: "",
            resume_session: None,
            kind: "team",
            target: None,
            depth: 0,
        }
    }
}

/// Refuses new work on a ticket whose code is on the branch of a release already.
async fn refuse_joined(session: &Session, ticket_id: Option<&str>) -> Result<(), RunError> {
    let Some(ticket_id) = ticket_id else { return Ok(()) };
    match releases::is_joined(session, ticket_id).await? {
        Some(why) => refuse(why),
        None => Ok(()),
    }
}

/// Queue a run of a team on a ticket; the scheduler starts it when it can.
///
/// Errors: `RunError::Conflict`: the ticket already has a run going (send it a message instead); `RunError::Run`:
/// the team cannot run.
pub async fn create_run(session: &Session, new: NewRun<'_>) -> Result<ai_run::Model, RunError> {
    let ticket_id = new.ticket_id.filter(|t| !t.is_empty());
    let member_id = new.member_id;
    let ticket = match ticket_id {
        Some(id) => ticket::Entity::find_by_id(id).one(session).await?,
        None => None,
    };
    if let (Some(id), None) = (ticket_id, &ticket) {
        return refuse(format!("Ticket {id} not found."));
    }
    let (member, profile) = get_profile(session, member_id).await?;
    let mut resume_session = new.resume_session.filter(|s| !s.is_empty()).map(str::to_string);
    if let (Some(wanted), Some(ticket_id)) = (&resume_session, ticket_id) {
        // a conversation a person started over is closed: the new run starts a new one
        if seams::closed_session_ids(session, ticket_id).await?.contains(wanted) {
            resume_session = None;
        }
    }
    let project_id = match (&ticket, &profile) {
        (Some(ticket), _) => Some(ticket.project_id.clone()),
        (None, Some(profile)) => Some(profile.project_id.clone()),
        (None, None) => None,
    };
    let (member, profile) = match (member, profile) {
        (Some(member), Some(profile))
            if member.kind == "ai" && ticket.as_ref().is_none_or(|t| member.project_id == t.project_id) =>
        {
            (member, profile)
        }
        _ => return refuse("Only an AI team of this project can run on this ticket."),
    };
    if !matches!(new.mode, "work" | "ask") {
        return refuse("mode must be work or ask");
    }
    refuse_joined(session, ticket_id.filter(|_| new.mode == "work")).await?;
    if let Some(ticket_id) = ticket_id {
        for r in active_runs(session, None, Some(ticket_id)).await? {
            if r.state == "queued" && r.member_id == member_id {
                // one queue entry per team and ticket: the new request joins it
                let instruction = join_notes(&r.instruction, new.instruction);
                let mut row = kb_db::edit(r);
                row.instruction = Set(instruction);
                let r = row.update(session).await?;
                session.commit().await?;
                RT.wake.set();
                return Ok(r);
            }
            if matches!(r.state.as_str(), "starting" | "running" | "needs_input") {
                let who = if r.member_id != member_id {
                    member::Entity::find_by_id(r.member_id.as_str()).one(session).await?
                } else {
                    Some(member.clone())
                };
                return Err(RunError::Conflict(format!(
                    "{ticket_id} already has a run going ({}, run #{}, {}). Send it a message instead of starting another run.",
                    who.map_or_else(|| "a team".to_string(), |w| w.name),
                    r.number,
                    r.state
                )));
            }
        }
    }
    let last = match ticket_id {
        Some(ticket_id) => {
            ai_run::Entity::find()
                .filter(ai_run::Column::TicketId.eq(ticket_id))
                .order_by_desc(ai_run::Column::Number)
                .limit(1)
                .one(session)
                .await?
        }
        None => None,
    };
    let config = match loads(Some(&profile.config), json!({})) {
        Value::Object(map) => map,
        _ => Map::new(),
    };
    let effort = profile.effort.clone().filter(|e| !e.is_empty()).or_else(|| {
        merged_config(Some(&config)).get("effort").filter(|v| !v.is_null()).map(|v| match v {
            Value::String(s) => s.clone(),
            other => kb_base::pyjson::py_str(other),
        })
    });
    let mut run = ai_run::new();
    // (`project_id` is None only for a run with neither a ticket nor a team, which was refused above)
    run.project_id = Set(project_id.unwrap_or_default());
    run.kind = Set(new.kind.to_string());
    run.ticket_id = Set(new.ticket_id.map(str::to_string));
    run.target = Set(new.target.map(str::to_string));
    run.member_id = Set(member_id.to_string());
    run.number = Set(last.map_or(1, |l| l.number + 1));
    run.mode = Set(new.mode.to_string());
    run.trigger = Set(new.trigger.to_string());
    run.depth = Set(new.depth);
    run.started_by = Set(new.started_by.to_string());
    run.instruction = Set(new.instruction.to_string());
    run.session_id = Set(resume_session);
    run.session_name = Set(ticket_id.or(new.target.filter(|t| !t.is_empty())).map(str::to_string));
    run.model = Set(profile.model.clone());
    run.effort = Set(effort);
    run.account_id = Set(profile.account_id.clone());
    let run = run.insert(session).await?;
    session.commit().await?;
    let mut detail = Map::new();
    detail.insert("trigger".into(), json!(new.trigger));
    detail.insert("mode".into(), json!(new.mode));
    audit::record(
        &run.project_id,
        "run_queued",
        "info",
        audit::Entry {
            member_id: Some(member_id.to_string()),
            member_name: member.name.clone(),
            on_behalf_of: Some(new.started_by.to_string()),
            run_id: Some(run.id.clone()),
            target: new.ticket_id.map(str::to_string),
            detail,
        },
    )
    .await?;
    RT.wake.set();
    publish_dict(&run).await;
    Ok(run)
}

/// Moves the queued runs of an AI member to the account the member runs as now.
///
/// A run keeps the account it was queued with so that a started run finishes where it began; one that has not started
/// yet follows the member, or it would wait for the old account's sign-in after the member was moved to another one.
/// `account_id` is the member's new account (`None`: the login already on this computer). The caller commits.
///
/// # Errors
/// A database error.
pub async fn follow_member_account(session: &Session, member_id: &str, account_id: Option<&str>) -> Result<(), DbErr> {
    let queued = ai_run::Entity::find()
        .filter(ai_run::Column::MemberId.eq(member_id))
        .filter(ai_run::Column::State.eq("queued"))
        .all(session)
        .await?;
    for run in queued {
        if run.account_id.as_deref() == account_id {
            continue;
        }
        let mut row: ai_run::ActiveModel = run.into();
        row.account_id = Set(account_id.map(str::to_string));
        row.update(session).await?;
    }
    Ok(())
}

/// Why the ticket of a queued run holds it: its folder is in use by the checks, or its release has it already or is
/// paused. `None` when nothing does, or the run has no ticket.
async fn ticket_reason(session: &Session, run: &ai_run::Model) -> Result<Option<String>, DbErr> {
    let Some(ticket_id) = run.ticket_id.as_deref().filter(|id| !id.is_empty()) else { return Ok(None) };
    // the checks' commands change files and put them back: an AI in the same folder would be mixed with them
    if kb_ai_work::checks::holds_folder(session, ticket_id).await? {
        return Ok(Some("Waiting for the checks in this ticket's folder to end".to_string()));
    }
    if run.mode != "work" {
        return Ok(None);
    }
    // it joined between the request for this run and now
    if let Some(why) = releases::is_joined(session, ticket_id).await? {
        return Ok(Some(why));
    }
    let paused = releases::paused_for(session, ticket_id).await?;
    Ok(paused.map(|version| format!("Waiting until release {version} goes on")))
}

/// How long a run that is tried again still waits, or `None` when its time has come or it has none.
fn retry_reason(run: &ai_run::Model) -> Option<String> {
    let own_retry = parse_iso(run.retry_at.as_deref())?;
    let now = kb_base::time::now();
    if own_retry <= now {
        return None;
    }
    let left = own_retry.with_timezone(&Utc) - now;
    let secs = (left.num_milliseconds() / 1000).max(1);
    Some(if secs < 120 {
        format!("Retrying in about {secs} s")
    } else {
        // `round(secs / 60)`: halves go to the even number
        format!("Retrying in about {} min", (secs as f64 / 60.0).round_ties_even() as i64)
    })
}

/// Why a queued run cannot start yet, or None.
async fn blocking_reason(
    session: &Session,
    run: &ai_run::Model,
    profile: &ai_team::Model,
    member: &member::Model,
    settings: &ai_project_settings::Model,
) -> Result<Option<String>, DbErr> {
    if settings.paused_all {
        return Ok(Some("AI is paused for this project".to_string()));
    }
    if profile.paused {
        return Ok(Some(format!("{} is paused", member.name)));
    }
    let account_id = run.account_id.as_deref().filter(|a| !a.is_empty()).or(profile.account_id.as_deref());
    if let Some(account_id) = account_id.filter(|a| !a.is_empty()) {
        let account = ai_account::Entity::find_by_id(account_id).one(session).await?;
        if let Some(account) = account.filter(|a| a.status == "needs_sign_in") {
            return Ok(Some(format!("Account {} needs sign-in", account.name)));
        }
    }
    match profile.health.as_str() {
        "not_logged_in" => return Ok(Some("Claude Code is not signed in".to_string())),
        "runner_missing" => return Ok(Some("Runner not detected".to_string())),
        _ => {}
    }
    if let Some(why) = ticket_reason(session, run).await? {
        return Ok(Some(why));
    }
    // what the board starts by itself leaves a person the part of a usage window they keep; a run that has begun goes
    // on to its end
    let by_itself = [driving::STARTS, driving::ASKS, STARTS_PASS].contains(&run.trigger.as_str());
    if by_itself && run.started_at.is_none() {
        if let Some(rest) = driving::rests(session, profile).await? {
            return Ok(Some(resting(&rest)));
        }
    }
    if let Some(why) = retry_reason(run) {
        return Ok(Some(why));
    }
    // quota is advice, never a reason to stall forever
    let window = quota::blocking(session, run, profile).await.unwrap_or(None);
    if let Some(window) = window.filter(|w| !w.is_empty()) {
        return Ok(Some(window));
    }
    let running = ai_run::Entity::find()
        .filter(ai_run::Column::MemberId.eq(run.member_id.as_str()))
        .filter(ai_run::Column::State.is_in(["starting", "running"]))
        .all(session)
        .await?;
    if running.len() as i64 >= i64::from(profile.max_parallel.max(1)) {
        return Ok(Some(format!("Waiting for a free slot ({} of {} in use)", running.len(), profile.max_parallel)));
    }
    if running.iter().any(|r| r.ticket_id == run.ticket_id && r.id != run.id) {
        return Ok(Some("Waiting for this team's earlier run on the same ticket to finish".to_string()));
    }
    let board_running = ai_run::Entity::find()
        .filter(ai_run::Column::ProjectId.eq(run.project_id.as_str()))
        .filter(ai_run::Column::State.is_in(["starting", "running"]))
        .all(session)
        .await?;
    if board_running.len() as i64 >= i64::from(settings.board_max_parallel.max(1)) {
        return Ok(Some(format!(
            "Waiting for a free slot on the board ({} of {} in use)",
            board_running.len(),
            settings.board_max_parallel
        )));
    }
    let hit = budget::blocked_detail(session, profile, settings, Some("person")).await.unwrap_or(None);
    if let Some(hit) = hit.filter(|h| !h.is_empty()) {
        return Ok(Some(hit.get("reason").map(kb_base::pyjson::py_str).unwrap_or_default()));
    }
    Ok(None)
}

/// Why a run of the driver waits while a person keeps the rest of a usage window.
fn resting(rest: &quota::Rest) -> String {
    let window = if rest.window == "five_hour" { "the 5 hours" } else { "the week" };
    format!("{}% of {window} is used, and you keep {}%", rest.used, rest.keep)
}

/// Why a run that waits could not start now: what would keep it in the queue (a pause, a limit, a signed-out account,
/// no free slot). For what goes on without a person saying so.
pub(crate) async fn held(session: &Session, run: &ai_run::Model) -> Result<Option<String>, DbErr> {
    let (Some(member), Some(profile)) = get_profile(session, &run.member_id).await? else { return Ok(None) };
    let settings = get_settings(session, &run.project_id).await?;
    Ok(blocking_reason(session, run, &profile, &member, &settings).await?.filter(|r| !r.is_empty()))
}

/// Start what can start.
pub async fn tick() -> Result<(), DbErr> {
    let session = database::session();
    if let Err(err) = quota::release_expired(&session).await {
        tracing::debug!(target: "kanban.ai.runs", "quota release failed: {err}");
    }
    let queued = ai_run::Entity::find()
        .filter(ai_run::Column::State.eq("queued"))
        .order_by_asc(ai_run::Column::QueuedAt)
        .all(&session)
        .await?;
    for run in queued {
        if RT.has_task(&run.id) {
            continue;
        }
        let (member, profile) = get_profile(&session, &run.member_id).await?;
        let (Some(member), Some(profile)) = (member, profile) else {
            let mut row = kb_db::edit(run);
            row.state = Set("failed".to_string());
            row.ended_at = Set(Some(now_iso()));
            row.ended_reason = Set(Some("The team no longer exists.".to_string()));
            row.update(&session).await?;
            session.commit().await?;
            continue;
        };
        // the release was closed, or the ticket left it, while the run waited
        if !driving::still_wanted(&session, &run).await? {
            let why = "The release does not wait for this ticket any more.";
            if let Err(err) = cancel(&run.id, "board", Some(why), None, true).await {
                tracing::error!(target: "kanban.ai.runs", "Run {} was not taken back: {err}", run.id);
            }
            continue;
        }
        let settings = get_settings(&session, &run.project_id).await?;
        let reason = blocking_reason(&session, &run, &profile, &member, &settings).await?;
        if let Some(reason) = reason.filter(|r| !r.is_empty()) {
            if run.waiting_reason.as_deref() != Some(reason.as_str()) {
                RT.inner().waiting.insert(run.id.clone(), reason.clone());
                let mut row = kb_db::edit(run);
                row.waiting_reason = Set(Some(reason));
                let run = row.update(&session).await?;
                session.commit().await?;
                publish_dict(&run).await;
            }
            continue;
        }
        RT.inner().waiting.remove(&run.id);
        start(&session, run).await?;
    }
    Ok(())
}

async fn run_loop() {
    loop {
        RT.wake.clear();
        if let Err(err) = crate::questions::tick().await {
            tracing::error!(target: "kanban.ai.runs", "The pass over the questions failed: {err}");
        }
        match tick().await {
            Ok(()) => {
                let due =
                    RT.inner().last_health.is_none_or(|at| at.elapsed().as_secs_f64() >= teams::HEALTH_INTERVAL_S);
                if due {
                    RT.inner().last_health = Some(Instant::now());
                    if let Err(err) = teams::health_check().await {
                        tracing::error!(target: "kanban.ai.runs", "The team health check failed: {err}");
                    }
                }
            }
            Err(err) => tracing::error!(target: "kanban.ai.runs", "The run scheduler failed on one pass: {err}"),
        }
        let _ = tokio::time::timeout(kb_base::time::nap(Duration::from_secs(2)), RT.wake.wait()).await;
    }
}

/// Recover what the last start left, then start what waits. The API process in `process` mode starts the runner
/// instead (it owns the CLIs).
pub async fn start_scheduler() -> Result<(), DbErr> {
    RT.set_db_ready(true);
    if defers_to_runner() {
        runner_link::ensure_started(RT.board_url().as_deref());
        return Ok(());
    }
    recover_on_startup().await?;
    if let Err(err) = crate::questions::recover().await {
        tracing::error!(target: "kanban.ai.runs", "The questions were not recovered: {err}");
    }
    let mut inner = RT.inner();
    if inner.scheduler.as_ref().is_none_or(|t| t.is_finished()) {
        inner.scheduler = Some(ctx::spawn(run_loop()));
    }
    Ok(())
}

/// The board is closing: stop the scheduler and the CLIs; their runs are ended as board_closed.
pub async fn stop_scheduler() {
    if defers_to_runner() {
        runner_link::stop().await;
        return;
    }
    let scheduler = RT.inner().scheduler.take();
    if let Some(scheduler) = scheduler {
        scheduler.abort();
        let _ = scheduler.await;
    }
    let running: Vec<String> = RT.inner().procs.keys().cloned().collect();
    for run_id in running {
        match cancel(&run_id, "board", Some("The board closed."), Some(BOARD_CLOSED), true).await {
            Ok(_) => {}
            Err(err) if err.is_run_error() => {}
            // Python lets any other exception end the shutdown; the CLIs must still be stopped
            Err(err) => tracing::error!(target: "kanban.ai.runs", "Could not end run {run_id} at closing: {err}"),
        }
    }
    let mut inner = RT.inner();
    for task in inner.tasks.values() {
        task.abort.abort();
    }
    inner.tasks.clear();
    // (a process object that is let go stops its CLI)
    inner.procs.clear();
}

/// Runs that were starting or running when the board stopped go back to the queue with their conversation; a CLI of
/// ours still alive is stopped.
pub async fn recover_on_startup() -> Result<(), DbErr> {
    let session = database::session();
    let rows =
        ai_run::Entity::find().filter(ai_run::Column::State.is_in(["starting", "running"])).all(&session).await?;
    let mut interrupted = Vec::new();
    for run in rows {
        if RT.has_task(&run.id) {
            continue;
        }
        if let Some(pid) = run.pid.filter(|pid| *pid != 0) {
            if cli::looks_like_cli(i64::from(pid), None) {
                cli::kill_tree(Some(pid));
            }
        }
        let mut said = "The board restarted while you were working: continue from where you were.".to_string();
        // a run stopped while starting may not have heard the answer it was started with
        if let Some(answer) = run.answer.as_deref().filter(|a| !a.is_empty() && run.state == "starting") {
            said = format!("{said}\nThe answer to your question: {answer}");
        }
        let instruction = join_notes(&run.instruction, &said);
        let mut row = kb_db::edit(run);
        row.state = Set("queued".to_string());
        row.token_hash = Set(None);
        row.pid = Set(None);
        row.paused = Set(false);
        row.instruction = Set(instruction);
        let run = row.update(&session).await?;
        if let Some(ticket_id) = run.ticket_id.filter(|id| !id.is_empty() && run.mode == "work") {
            interrupted.push((ticket_id, run.id));
        }
    }
    session.commit().await?;
    for (ticket_id, run_id) in interrupted {
        if let Err(err) = releases::run_ended(&ticket_id, &run_id, releases::RunEnd::Closed).await {
            tracing::error!(target: "kanban.ai.runs", "The release of {ticket_id} was not told of a run: {err}");
        }
    }
    Ok(())
}

/// `_start`: give a queued run its token and its task.
pub(crate) fn start<'a>(session: &'a Session, run: ai_run::Model) -> BoxFuture<'a, Result<(), DbErr>> {
    Box::pin(start_inner(session, run))
}

/// Takes a queued run for this server: it is `starting` with a new token, which is returned. `None` when it does not wait
/// any more: another server on the same database took it first, or it was cancelled.
///
/// # Errors
/// A database error.
pub async fn claim(session: &Session, run: &ai_run::Model) -> Result<Option<(ai_run::Model, String)>, DbErr> {
    let token = guard::new_token();
    let started_at = run.started_at.clone().filter(|s| !s.is_empty()).unwrap_or_else(now_iso);
    let taken = ai_run::Entity::update_many()
        .col_expr(ai_run::Column::WaitingReason, Expr::value(None::<String>))
        .col_expr(ai_run::Column::State, Expr::value("starting"))
        .col_expr(ai_run::Column::StartedAt, Expr::value(started_at))
        .col_expr(ai_run::Column::LastOutputAt, Expr::value(now_iso()))
        .col_expr(ai_run::Column::TokenHash, Expr::value(guard::token_hash(&token)))
        .filter(ai_run::Column::Id.eq(run.id.as_str()))
        .filter(ai_run::Column::State.eq("queued"))
        .exec(session)
        .await?;
    session.commit().await?;
    if taken.rows_affected == 0 {
        return Ok(None);
    }
    let run = ai_run::Entity::find_by_id(run.id.as_str()).one(session).await?;
    Ok(run.map(|run| (run, token)))
}

async fn start_inner(session: &Session, run: ai_run::Model) -> Result<(), DbErr> {
    let (was_started, last_output) = (run.started_at.clone(), run.last_output_at.clone());
    let Some((run, token)) = claim(session, &run).await? else { return Ok(()) };
    // the run is written first and the checks are looked at second; a check does the same the other way round
    if let Some(ticket_id) = run.ticket_id.as_deref().filter(|id| !id.is_empty()) {
        // the same with the release: a pause that came first holds the run
        let paused = run.mode == "work" && releases::paused_for(session, ticket_id).await?.is_some();
        if paused || kb_ai_work::checks::holds_folder(session, ticket_id).await? {
            let mut row = kb_db::edit(run);
            row.state = Set("queued".to_string());
            row.token_hash = Set(None);
            row.started_at = Set(was_started);
            row.last_output_at = Set(last_output);
            row.update(session).await?;
            session.commit().await?;
            return Ok(());
        }
        if run.mode == "work" {
            if let Err(err) = releases::run_started(ticket_id, &run.id).await {
                tracing::error!(target: "kanban.ai.runs", "The release of {ticket_id} was not told of a run: {err}");
            }
        }
    }
    RT.inner().waiting.remove(&run.id);
    spawn_execute(&run.id, token, None);
    publish_dict(&run).await;
    Ok(())
}
