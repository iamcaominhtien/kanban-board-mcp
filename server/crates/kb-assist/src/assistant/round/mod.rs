//! Board AI's round (issue #535). A **look** is plain code, often and free: it reads the board and keeps what needs a
//! person in `ai_insight`. A **full round** is a look and then the AI part, once on each working day at the time the
//! project chose, and whenever a person presses "Check the board now". Every round is one row of `board_round`; two
//! servers on one database make one round, because the one that inserts the row's id first has it.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, LazyLock, Mutex, PoisonError};
use std::time::{Duration, Instant};

use chrono::{DateTime, Local, SecondsFormat, TimeZone, Utc};
use kb_ai::audit_care;
use kb_ai::store::{get_settings, loads, now_iso, parse_iso};
use kb_base::{events, pyjson, time};
use kb_db::Session;
use kb_db::database;
use kb_db::entities::{ai_digest, ai_insight, board_round, project, ticket};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{
    ActiveModelTrait, ColumnTrait, Condition, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect,
};
use serde_json::{Map, Value, json};
use tokio::sync::OwnedMutexGuard;

use self::ai::Skip;
use self::config::Config;
use self::rules::{BOARD_AI, Facts};
use self::store::{Changes, Tickets};
use super::errors::Error;
use super::settings as svc_settings;
use crate::docs_ai;

pub mod ai;
pub mod config;
pub mod rules;
pub mod store;

/// How long a look is kept.
const LOOKS_KEPT_DAYS: i64 = 30;
/// How often the loop looks for a round that is due.
const CHECK_EVERY: Duration = Duration::from_secs(30);
/// How often the process that makes a round says it is still at it.
const BEAT_EVERY: Duration = Duration::from_secs(10);
/// An open round whose last sign of life is older than this, in seconds, is dead.
const DEAD_AFTER: i64 = 60;
/// The error of a round the board was closed in the middle of.
const INTERRUPTED: &str = "The board closed while it was checking.";

/// One lock for each project, so this process makes one round of it at a time.
static LOCKS: LazyLock<Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// How many full rounds this process has started for each project.
static STARTED: LazyLock<Mutex<HashMap<String, u64>>> = LazyLock::new(Mutex::default);
/// The full rounds this process is making. A clock that jumps (a sleeping computer) makes their last sign of life
/// look old, so they are known here too.
static LIVE: LazyLock<Mutex<HashSet<String>>> = LazyLock::new(Mutex::default);

fn full_rounds_started(project_id: &str) -> u64 {
    STARTED.lock().unwrap_or_else(PoisonError::into_inner).get(project_id).copied().unwrap_or(0)
}

fn count_full_round(project_id: &str) {
    *STARTED.lock().unwrap_or_else(PoisonError::into_inner).entry(project_id.to_string()).or_default() += 1;
}

fn lock_of(project_id: &str) -> Arc<tokio::sync::Mutex<()>> {
    let mut locks = LOCKS.lock().unwrap_or_else(PoisonError::into_inner);
    locks.entry(project_id.to_string()).or_default().clone()
}

/// `2027-01-04T07:00:00Z`.
fn utc_text(stored: &str) -> String {
    parse_iso(Some(stored))
        .map_or_else(|| stored.to_string(), |at| at.with_timezone(&Utc).to_rfc3339_opts(SecondsFormat::AutoSi, true))
}

/// A round as the API shows it.
pub fn round_out(row: &board_round::Model) -> Value {
    json!({
        "id": row.id,
        "kind": row.kind,
        "started_at": utc_text(&row.started_at),
        "ended_at": row.ended_at.as_deref().map(utc_text),
        "found": row.found,
        "new": row.new,
        "resolved": row.resolved,
        "ai": row.ai,
        "run_id": row.run_id,
        "error": row.error,
    })
}

/// The newest rounds of a project, newest first.
pub async fn list(session: &Session, project_id: &str, limit: u64) -> Result<Vec<board_round::Model>, DbErr> {
    board_round::Entity::find()
        .filter(board_round::Column::ProjectId.eq(project_id))
        .order_by_desc(board_round::Column::StartedAt)
        .order_by_desc(board_round::Column::Id)
        .limit(limit)
        .all(session)
        .await
}

/// The newest round of one kind.
async fn newest(session: &Session, project_id: &str, kind: &str) -> Result<Option<board_round::Model>, DbErr> {
    board_round::Entity::find()
        .filter(board_round::Column::ProjectId.eq(project_id))
        .filter(board_round::Column::Kind.eq(kind))
        .order_by_desc(board_round::Column::StartedAt)
        .one(session)
        .await
}

/// The newest full round of a project.
///
/// # Errors
///
/// When the database cannot be read.
pub async fn last_full(session: &Session, project_id: &str) -> Result<Option<board_round::Model>, DbErr> {
    newest(session, project_id, "full").await
}

/// The id of the full round of a date: the one by the clock; a person's gets a number after it.
fn day_id(project_id: &str, date: chrono::NaiveDate) -> String {
    format!("full-{date}-{project_id}")
}

async fn exists(session: &Session, id: &str) -> Result<bool, DbErr> {
    Ok(board_round::Entity::find_by_id(id).one(session).await?.is_some())
}

/// Whether some process still makes the open round.
fn alive_now(row: &board_round::Model) -> bool {
    if LIVE.lock().unwrap_or_else(PoisonError::into_inner).contains(&row.id) {
        return true;
    }
    let beat = row.beat_at.as_deref().unwrap_or(&row.started_at);
    parse_iso(Some(beat)).is_some_and(|at| (time::now() - at.to_utc()).num_seconds() < DEAD_AFTER)
}

/// The sign of life of one round, given until it is dropped.
struct Beat {
    id: String,
    said: tokio::task::JoinHandle<()>,
}

impl Drop for Beat {
    fn drop(&mut self) {
        self.said.abort();
        LIVE.lock().unwrap_or_else(PoisonError::into_inner).remove(&self.id);
    }
}

async fn note_beat(id: &str) -> Result<(), DbErr> {
    let session = database::session();
    let Some(row) = board_round::Entity::find_by_id(id).one(&session).await? else { return Ok(()) };
    if row.ended_at.is_none() {
        let mut row = kb_db::edit(row);
        row.beat_at = Set(Some(now_iso()));
        row.update(&session).await?;
        session.commit().await?;
    }
    Ok(())
}

fn beat(id: String) -> Beat {
    LIVE.lock().unwrap_or_else(PoisonError::into_inner).insert(id.clone());
    let told = id.clone();
    let said = tokio::spawn(async move {
        loop {
            tokio::time::sleep(BEAT_EVERY).await;
            if let Err(err) = note_beat(&told).await {
                tracing::debug!(target: "kanban.ai.round", "Round {told} could not say it is alive: {err}");
            }
        }
    });
    Beat { id, said }
}

/// Which of the open rounds that look dead are dead. A beat that looks old may be a clock that jumped (a laptop that
/// slept) while another server makes the round, so each gets the time of one more beat to say it is alive.
async fn dead_among(open: Vec<board_round::Model>) -> Result<Vec<board_round::Model>, DbErr> {
    let stale: Vec<_> = open.into_iter().filter(|row| !alive_now(row)).collect();
    if stale.is_empty() {
        return Ok(stale);
    }
    tokio::time::sleep(BEAT_EVERY + Duration::from_secs(1)).await;
    let session = database::session();
    let mut dead = Vec::new();
    for row in stale {
        let now = board_round::Entity::find_by_id(row.id.as_str()).one(&session).await?;
        // it said something, or whoever made it has ended it
        if now.is_some_and(|now| now.beat_at == row.beat_at && now.ended_at.is_none()) {
            dead.push(row);
        }
    }
    Ok(dead)
}

/// How sure [`close_dead`] makes itself before it closes a round that looks dead.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Look {
    /// The loop: waits for one more beat.
    Waits,
    /// The start of a board, which nobody should wait for.
    Once,
}

/// Closes the open rounds nobody makes any more, so no page waits for them.
async fn close_dead(look: Look) -> Result<(), DbErr> {
    let session = database::session();
    let open = board_round::Entity::find().filter(board_round::Column::EndedAt.is_null()).all(&session).await?;
    drop(session);
    let dead = match look {
        Look::Waits => dead_among(open).await?,
        Look::Once => open.into_iter().filter(|row| !alive_now(row)).collect(),
    };
    let session = database::session();
    let mut closed = false;
    for row in dead {
        let mut row = kb_db::edit(row);
        row.ended_at = Set(Some(now_iso()));
        row.error = Set(Some(INTERRUPTED.to_string()));
        row.update(&session).await?;
        closed = true;
    }
    if closed {
        session.commit().await?;
        events::publish(events::INVALIDATE, &[]).await;
    }
    Ok(())
}

/// The full round of the project that is being made right now.
async fn running(project_id: &str) -> Result<Option<String>, DbErr> {
    let session = database::session();
    let row = board_round::Entity::find()
        .filter(board_round::Column::ProjectId.eq(project_id))
        .filter(board_round::Column::Kind.eq("full"))
        .filter(board_round::Column::EndedAt.is_null())
        .order_by_desc(board_round::Column::StartedAt)
        .one(&session)
        .await?;
    drop(session);
    let Some(row) = row else { return Ok(None) };
    let id = row.id.clone();
    if !dead_among(vec![row]).await?.is_empty() {
        return Ok(None);
    }
    // one that ended while we looked was being made: whoever asks joins it, unless it was closed as interrupted
    let now = board_round::Entity::find_by_id(id.as_str()).one(&database::session()).await?;
    Ok(now.filter(|now| now.error.as_deref() != Some(INTERRUPTED)).map(|_| id))
}

/// Inserts the row of a round. False: somebody else already has this id.
async fn claim(id: &str, project_id: &str, kind: &str) -> Result<bool, DbErr> {
    let session = database::session();
    let started = now_iso();
    let row = board_round::ActiveModel {
        id: Set(id.to_string()),
        project_id: Set(project_id.to_string()),
        kind: Set(kind.to_string()),
        started_at: Set(started.clone()),
        ended_at: Set(None),
        found: Set(0),
        new: Set(0),
        resolved: Set(0),
        ai: Set(Skip::Off.word().to_string()),
        run_id: Set(None),
        error: Set(None),
        beat_at: Set(Some(started.clone())),
    };
    database::insert_missing(&session, row).await?;
    session.commit().await?;
    let got = board_round::Entity::find_by_id(id).one(&session).await?;
    Ok(got.is_some_and(|row| row.started_at == started))
}

/// What a round ends with.
#[derive(Debug)]
struct Ended {
    found: i32,
    changes: Changes,
    ai: &'static str,
    run_id: Option<String>,
    error: Option<String>,
}

/// Writes the end of a round and says so on `/events`.
async fn end(id: &str, project_id: &str, ended: Ended) -> Result<(), DbErr> {
    let session = database::session();
    let Some(row) = board_round::Entity::find_by_id(id).one(&session).await? else { return Ok(()) };
    let kind = row.kind.clone();
    let mut row = kb_db::edit(row);
    row.ended_at = Set(Some(now_iso()));
    row.found = Set(ended.found);
    row.new = Set(ended.changes.new);
    row.resolved = Set(ended.changes.resolved);
    row.ai = Set(ended.ai.to_string());
    row.run_id = Set(ended.run_id);
    row.error = Set(ended.error);
    row.update(&session).await?;
    session.commit().await?;
    let mut event = Map::new();
    event.insert("project_id".into(), json!(project_id));
    event.insert("id".into(), json!(id));
    events::publish_typed("board_ai.round", &event).await;
    // a full round wrote a digest; a look is news only when the findings changed
    if kind == "full" || ended.changes != Changes::default() {
        events::publish(events::INVALIDATE, &[]).await;
    }
    Ok(())
}

fn ticket_sets(facts: &Facts) -> Tickets {
    let all = facts.tickets.iter().map(|t| t.id.clone()).collect();
    let open = facts.tickets.iter().filter(|t| !matches!(t.status.as_str(), "done" | "wont_do"));
    Tickets { all, open: open.map(|t| t.id.clone()).collect() }
}

/// [`rules::find`] as of now, off the async threads: it parses every ticket's logs.
pub(crate) async fn find_now(facts: Facts, cfg: Config) -> Result<(Facts, Config, Vec<rules::Finding>), DbErr> {
    let now = time::local_now();
    let found = tokio::task::spawn_blocking(move || {
        let findings = rules::find(&facts, &cfg, &now);
        (facts, cfg, findings)
    });
    found.await.map_err(|err| DbErr::Custom(err.to_string()))
}

/// Asks the quiet teams, as part of a look or of a full round. A team that cannot be asked breaks neither.
async fn ask_teams(project_id: &str) {
    if let Err(err) = Box::pin(super::checkin::look(project_id)).await {
        tracing::warn!(target: "kanban.ai.round", "The teams of {project_id} could not be asked: {err}");
    }
}

async fn look_now(project_id: &str) -> Result<(i32, Changes), DbErr> {
    let session = database::session();
    let cfg = config::load(&session, project_id).await?;
    let facts = rules::load(&session, project_id).await?;
    let (facts, cfg, findings) = find_now(facts, cfg).await?;
    let tickets = ticket_sets(&facts);
    let changes = store::apply(&session, project_id, &findings, &tickets, cfg.return_if_worse, true).await?;
    session.commit().await?;
    Ok((i32::try_from(findings.len()).unwrap_or(i32::MAX), changes))
}

/// Makes the look `id`, unless it was already claimed.
async fn look(project_id: &str, id: &str) -> Result<(), DbErr> {
    let lock = lock_of(project_id);
    let _guard = lock.lock().await;
    if !claim(id, project_id, "look").await? {
        return Ok(());
    }
    let made = look_now(project_id).await;
    ask_teams(project_id).await;
    let (found, changes, error) = match &made {
        Ok((found, changes)) => (*found, *changes, None),
        Err(_) => (0, Changes::default(), Some("The look could not finish.".to_string())),
    };
    end(id, project_id, Ended { found, changes, ai: Skip::Off.word(), run_id: None, error }).await?;
    let session = database::session();
    let old = (time::now() - chrono::Duration::days(LOOKS_KEPT_DAYS)).to_rfc3339();
    board_round::Entity::delete_many()
        .filter(board_round::Column::ProjectId.eq(project_id))
        .filter(board_round::Column::Kind.eq("look"))
        .filter(board_round::Column::StartedAt.lt(old))
        .exec(&session)
        .await?;
    session.commit().await?;
    made.map(|_| ())
}

/// Whether there is something the AI has not read: a finding that came or went, or a ticket somebody changed, since
/// the last full round whose AI part did not fail. A failed one is tried again whatever happened.
async fn has_news(project_id: &str, id: &str, facts: &Facts, changes: Changes, found: i32) -> Result<bool, DbErr> {
    let session = database::session();
    let rounds = || {
        board_round::Entity::find()
            .filter(board_round::Column::ProjectId.eq(project_id))
            .filter(board_round::Column::Id.ne(id))
            .order_by_desc(board_round::Column::StartedAt)
    };
    let full = || rounds().filter(board_round::Column::Kind.eq("full"));
    let last_full = full().filter(board_round::Column::EndedAt.is_not_null()).one(&session).await?;
    if last_full.as_ref().is_some_and(|r| r.error.is_some()) {
        return Ok(true);
    }
    let read = full()
        .filter(board_round::Column::Error.is_null())
        .filter(board_round::Column::Ai.is_in(["used", "nothing_new"]))
        .one(&session)
        .await?;
    let written_since = |started_at: &str| {
        let since = parse_iso(Some(started_at)).map(|at| at.with_timezone(&Utc));
        facts.tickets.iter().any(|t| rules::written_at(t) > since)
    };
    // no round has asked yet: what was written since the last round is new to the AI, with a finding or without
    let Some(baseline) = read else { return Ok(found > 0 || last_full.is_some_and(|r| written_since(&r.started_at))) };
    if changes != Changes::default() {
        return Ok(true);
    }
    let moved = Condition::any().add(board_round::Column::New.gt(0)).add(board_round::Column::Resolved.gt(0));
    let later = rounds().filter(board_round::Column::StartedAt.gt(baseline.started_at.as_str())).filter(moved);
    let came_or_went = later.one(&session).await?.is_some();
    Ok(came_or_went || written_since(&baseline.started_at))
}

/// The tickets that were moved to done yesterday, in progress, and blocked.
fn day_numbers<Tz: TimeZone>(facts: &Facts, now: &DateTime<Tz>) -> (Vec<String>, Vec<String>, Vec<String>) {
    let yesterday = now.date_naive().pred_opt();
    let on_yesterday = |entry: &Value| {
        entry.get("field").and_then(Value::as_str) == Some("status")
            && entry.get("to").and_then(Value::as_str) == Some("done")
            && parse_iso(entry.get("at").and_then(Value::as_str))
                .is_some_and(|at| Some(at.with_timezone(&now.timezone()).date_naive()) == yesterday)
    };
    let done = |t: &ticket::Model| {
        t.status == "done"
            && loads(Some(&t.activity_log), json!([])).as_array().is_some_and(|log| log.iter().any(on_yesterday))
    };
    let open: HashSet<&str> = facts
        .tickets
        .iter()
        .filter(|t| !matches!(t.status.as_str(), "done" | "wont_do"))
        .map(|t| t.id.as_str())
        .collect();
    let blocked = |t: &ticket::Model| {
        let blockers = loads(Some(&t.blocked_by), json!([]));
        let waits = blockers.as_array().is_some_and(|l| l.iter().any(|v| v.as_str().is_some_and(|b| open.contains(b))));
        open.contains(t.id.as_str()) && (t.pending || waits)
    };
    let ids = |wanted: &dyn Fn(&ticket::Model) -> bool| -> Vec<String> {
        facts.tickets.iter().filter(|t| wanted(t)).map(|t| t.id.clone()).collect()
    };
    (ids(&done), ids(&|t| t.status == "in-progress"), ids(&blocked))
}

fn counted(n: usize, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

/// Writes the digest of a full round: "Last check" and the toast read it. Without the AI's two sentences it says
/// the numbers.
async fn write_digest(project_id: &str, facts: &Facts, found: i32, answer: Option<&ai::Answer>) -> Result<(), DbErr> {
    let session = database::session();
    let now = time::local_now();
    let (done, in_progress, blocked) = day_numbers(facts, &now);
    // the Docs AI may be off: then no page is counted
    let docs = docs_ai::health::get(&session, project_id, false).await.ok();
    let stale = docs.and_then(|d| d.get("counts")?.get("out_of_date")?.as_i64()).unwrap_or(0);
    let found = usize::try_from(found).unwrap_or(0);
    let attention = match found {
        0 => "Nothing needs your attention.".to_string(),
        n => format!("{} attention.", counted(n, "thing needs your", "things need your")),
    };
    let numbers = format!(
        "{} done yesterday, {} in progress, {} blocked. {attention}",
        done.len(),
        in_progress.len(),
        blocked.len()
    );
    let mut text = answer.map(|a| a.summary.clone()).filter(|s| !s.is_empty()).unwrap_or(numbers);
    // said only when something is wrong
    if audit_care::state(&session).await?.state == audit_care::BROKEN {
        text.push_str(" The log of the AIs is not in order.");
    }
    let mut row = ai_digest::new();
    row.project_id = Set(project_id.to_string());
    row.day = Set(now.date_naive().to_string());
    row.summary = Set(pyjson::dumps(&json!({
        "text": text,
        "done": done,
        "in_progress": in_progress,
        "blocked": blocked,
        "stale_pages": stale,
        "tickets": found,
        "by_ai": answer.is_some(),
    })));
    row.cost = Set(answer.map_or(0.0, |a| a.cost).into());
    row.tokens = Set(answer.map_or(0, |a| i32::try_from(a.tokens).unwrap_or(i32::MAX)));
    row.insert(&session).await?;
    session.commit().await
}

/// The work of the full round `id`, after it was claimed.
async fn work(project_id: &str, id: &str, by: &str) -> Result<Ended, DbErr> {
    let session = database::session();
    let cfg = config::load(&session, project_id).await?;
    let paused = get_settings(&session, project_id).await?.paused_all;
    let facts = rules::load(&session, project_id).await?;
    drop(session);
    let (facts, cfg, findings) = find_now(facts, cfg).await?;
    let found = i32::try_from(findings.len()).unwrap_or(i32::MAX);
    // "Not here": a person's press still counts, and asks and changes nothing
    let mut skip = if cfg.on { ai::unready(project_id, &cfg, paused).await? } else { Some(Skip::Off) };
    let session = database::session();
    // with AI off nothing speaks for what the AI added before
    let keep_ai = skip != Some(Skip::Off);
    let tickets = ticket_sets(&facts);
    let mut changes = store::apply(&session, project_id, &findings, &tickets, cfg.return_if_worse, keep_ai).await?;
    session.commit().await?;
    drop(session);
    if skip.is_none() && !has_news(project_id, id, &facts, changes, found).await? {
        skip = Some(Skip::NothingNew);
    }
    if skip.is_none() && ai::limited(project_id).await? {
        skip = Some(Skip::Limit);
    }
    let mut ended = Ended { found, changes, ai: "used", run_id: None, error: None };
    let mut answer = None;
    if skip.is_none() {
        let note = id.to_string();
        let on_run = Box::new(move |run_id: &str| note_run(note, run_id.to_string()));
        match ai::ask(project_id, &cfg, &facts, by, on_run).await? {
            Err(why) => skip = Some(why),
            Ok(outcome) => {
                ended.run_id = outcome.run_id;
                match outcome.answer {
                    Ok(said) => answer = Some(said),
                    Err(why) => ended.error = Some(why),
                }
            }
        }
    }
    if let Some(skip) = skip {
        ended.ai = skip.word();
    }
    if let Some(said) = &answer {
        let session = database::session();
        let more = store::apply_ai(&session, project_id, &said.added, cfg.return_if_worse).await?;
        store::arrange(&session, project_id, &said.order, &said.groups).await?;
        session.commit().await?;
        changes.new += more.new;
        changes.resolved += more.resolved;
        ended.changes = changes;
        ended.found = found.saturating_add(i32::try_from(said.added.len()).unwrap_or(0));
    }
    // only a full round changes or suggests anything (issue #536)
    let actions = answer.as_ref().map(|said| said.actions.as_slice()).unwrap_or_default();
    if cfg.on {
        Box::pin(super::tidy::round(project_id, id, actions, paused)).await?;
        ask_teams(project_id).await;
    }
    write_digest(project_id, &facts, ended.found, answer.as_ref()).await?;
    Ok(ended)
}

/// Puts the run of the AI part on its round as soon as it exists, so the page can point at it.
fn note_run(id: String, run_id: String) {
    tokio::spawn(async move {
        let session = database::session();
        let noted = async {
            let Some(row) = board_round::Entity::find_by_id(&id).one(&session).await? else { return Ok(()) };
            if row.ended_at.is_none() {
                let mut row = kb_db::edit(row);
                row.run_id = Set(Some(run_id));
                row.update(&session).await?;
                session.commit().await?;
            }
            Ok::<(), DbErr>(())
        };
        if let Err(err) = noted.await {
            tracing::debug!(target: "kanban.ai.round", "The run of round {id} was not noted: {err}");
        }
    });
}

/// The end of a round that broke off.
fn broke_off() -> Ended {
    Ended {
        found: 0,
        changes: Changes::default(),
        ai: Skip::Off.word(),
        run_id: None,
        error: Some("The round could not finish.".to_string()),
    }
}

/// Makes the claimed full round `id` to its end; a failure or a panic closes the row with a sentence. `turn` is the
/// project's lock, held until then even when whoever asked has gone.
async fn finish_full(project_id: &str, id: &str, by: &str, turn: OwnedMutexGuard<()>) -> Result<(), DbErr> {
    let (project, round, by) = (project_id.to_string(), id.to_string(), by.to_string());
    let made = tokio::spawn(async move {
        let _turn = turn;
        let _alive = beat(round.clone());
        match work(&project, &round, &by).await {
            Ok(ended) => end(&round, &project, ended).await,
            Err(err) => {
                end(&round, &project, broke_off()).await?;
                Err(err)
            }
        }
    });
    match made.await {
        Ok(done) => done,
        Err(err) => {
            end(id, project_id, broke_off()).await?;
            Err(DbErr::Custom(format!("The round stopped: {err}")))
        }
    }
}

/// Waits until the round `id` has ended.
async fn wait_for(id: &str) -> Result<(), DbErr> {
    let started = Instant::now();
    while started.elapsed() < Duration::from_secs(360) {
        let session = database::session();
        let row = board_round::Entity::find_by_id(id).one(&session).await?;
        if row.is_none_or(|r| r.ended_at.is_some()) {
            return Ok(());
        }
        drop(session);
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    Ok(())
}

/// A full round a person asked for. While one is being made, whoever asks joins it. Returns when it has ended.
pub async fn check_now(project_id: &str, by: &str) -> Result<(), Error> {
    let seen = full_rounds_started(project_id);
    loop {
        if let Some(id) = running(project_id).await? {
            return Ok(wait_for(&id).await?);
        }
        let turn = lock_of(project_id).lock_owned().await;
        if running(project_id).await?.is_some() {
            continue;
        }
        // one was made while this press waited for its turn: that is the answer
        if full_rounds_started(project_id) != seen {
            return Ok(());
        }
        let day = day_id(project_id, time::local_now().date_naive());
        let mut n = 1;
        let id = {
            let session = database::session();
            loop {
                let id = format!("{day}-{n}");
                if !exists(&session, &id).await? {
                    break id;
                }
                n += 1;
            }
        };
        if !claim(&id, project_id, "full").await? {
            continue;
        }
        count_full_round(project_id);
        // on its own task: a person who closes the page does not stop the round
        let (project, by) = (project_id.to_string(), by.to_string());
        let made = tokio::spawn(async move { finish_full(&project, &id, &by, turn).await });
        match made.await {
            Ok(done) => done?,
            Err(err) => return Err(Error::Other(format!("The round stopped: {err}"))),
        }
        return Ok(());
    }
}

/// Today's full round by the clock, when it is due and nobody made it.
async fn full_by_clock(project_id: &str, cfg: &Config, now: &DateTime<Local>) -> Result<(), DbErr> {
    if !cfg.due_now(now) {
        return Ok(());
    }
    let id = day_id(project_id, now.date_naive());
    if exists(&database::session(), &id).await? {
        return Ok(());
    }
    let turn = lock_of(project_id).lock_owned().await;
    // a person's round goes on, here or on another server: the clock's waits for it
    if running(project_id).await?.is_some() || !claim(&id, project_id, "full").await? {
        return Ok(());
    }
    count_full_round(project_id);
    finish_full(project_id, &id, BOARD_AI, turn).await
}

/// The look that is due: its id names the moment it was due, so two servers make it once.
async fn due_look(project_id: &str, cfg: &Config) -> Result<Option<String>, DbErr> {
    if cfg.every_minutes == 0 {
        return Ok(None);
    }
    let last = newest(&database::session(), project_id, "look").await?;
    let Some(last) = last.and_then(|row| parse_iso(Some(&row.started_at))) else {
        return Ok(Some(format!("look-first-{project_id}")));
    };
    let next = last.with_timezone(&Utc) + chrono::Duration::minutes(cfg.every_minutes);
    let due = next <= time::now();
    Ok(due.then(|| format!("look-{}-{project_id}", next.format("%Y%m%dT%H%M%SZ"))))
}

/// Whether the board makes rounds by itself for this project: not paused, and board health on.
pub(super) async fn by_itself(session: &Session, project_id: &str, cfg: &Config) -> Result<bool, DbErr> {
    Ok(cfg.on
        && !get_settings(session, project_id).await?.paused_all
        && svc_settings::feature_on(session, "health").await?)
}

/// When the next look and the next full round by the clock come, in UTC; null when none will.
pub async fn next_times(session: &Session, project_id: &str) -> Result<(Value, Value), DbErr> {
    let cfg = config::load(session, project_id).await?;
    if !by_itself(session, project_id, &cfg).await? {
        return Ok((Value::Null, Value::Null));
    }
    let now = time::local_now();
    let text = |at: DateTime<Utc>| json!(time::iso(&at));
    let look = if cfg.every_minutes == 0 {
        Value::Null
    } else {
        let last = newest(session, project_id, "look").await?.and_then(|r| parse_iso(Some(&r.started_at)));
        let next = last.map(|at| at.with_timezone(&Utc) + chrono::Duration::minutes(cfg.every_minutes));
        text(next.map_or_else(time::now, |next| next.max(time::now())))
    };
    let done = exists(session, &day_id(project_id, now.date_naive())).await?;
    let full = cfg.next_full(&now, done).map_or(Value::Null, |at| text(at.with_timezone(&Utc)));
    Ok((look, full))
}

/// Closes the dead rounds, then makes every round that is due, one project after the other.
pub async fn tick() -> Result<(), DbErr> {
    close_dead(Look::Waits).await?;
    // also for a project whose rounds are off: a person may have asked a team, and the answer is still due
    if let Err(err) = super::checkin::sweep().await {
        tracing::error!(target: "kanban.ai.round", "Looking after the check-ins failed: {err}");
    }
    let projects: Vec<String> = project::Entity::find()
        .select_only()
        .column(project::Column::Id)
        .order_by_asc(project::Column::Id)
        .into_tuple()
        .all(&database::session())
        .await?;
    for project_id in projects {
        // one project that fails or panics does not stop the others, nor the loop
        let id = project_id.clone();
        let made = tokio::spawn(async move { tick_project(&id).await }).await;
        let failed = made.map_err(|err| err.to_string()).and_then(|done| done.map_err(|err| err.to_string()));
        if let Err(err) = failed {
            tracing::error!(target: "kanban.ai.round", "The round of project {project_id} failed: {err}");
        }
    }
    // after the rounds, so that a note that waits for one has its numbers
    super::desk::note::sweep().await
}

async fn tick_project(project_id: &str) -> Result<(), DbErr> {
    let session = database::session();
    let cfg = config::load(&session, project_id).await?;
    if !by_itself(&session, project_id, &cfg).await? {
        return Ok(());
    }
    drop(session);
    full_by_clock(project_id, &cfg, &time::local_now()).await?;
    if let Some(id) = due_look(project_id, &cfg).await? {
        look(project_id, &id).await?;
    }
    Ok(())
}

/// At the start: closes the rounds a board that stopped left open. One another server is making stays.
pub async fn recover() -> Result<(), DbErr> {
    close_dead(Look::Once).await
}

/// Makes the rounds for as long as the board runs.
pub async fn round_loop() {
    loop {
        if let Err(err) = tick().await {
            tracing::error!(target: "kanban.ai.round", "Looking for due rounds failed: {err}");
        }
        tokio::time::sleep(time::nap(CHECK_EVERY)).await;
    }
}

/// The open findings the panel may show: none of a ticket that is gone or finished.
pub async fn alive(session: &Session, project_id: &str) -> Result<HashMap<String, (String, usize)>, DbErr> {
    let rows: Vec<(String, String, String)> = ticket::Entity::find()
        .select_only()
        .column(ticket::Column::Id)
        .column(ticket::Column::Title)
        .column(ticket::Column::Status)
        .filter(ticket::Column::ProjectId.eq(project_id))
        .order_by_asc(ticket::Column::CreatedAt)
        .order_by_asc(ticket::Column::Id)
        .into_tuple()
        .all(session)
        .await?;
    Ok(rows
        .into_iter()
        .filter(|(_, _, status)| !matches!(status.as_str(), "done" | "wont_do"))
        .enumerate()
        .map(|(age, (id, title, _))| (id, (title, age)))
        .collect())
}

/// Whether the row is shown: it names no ticket, or an open one.
pub fn shown(row: &ai_insight::Model, alive: &HashMap<String, (String, usize)>) -> bool {
    row.ticket_id.as_deref().filter(|t| !t.is_empty()).is_none_or(|t| alive.contains_key(t))
}
