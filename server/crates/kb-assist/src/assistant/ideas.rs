//! The AI helpers of the Idea Space on the assistant engine (AI v2): triage advice, Shape with AI, Ask and Prepare a
//! ticket (the weekly digest is in `idea_digest`). Each is one read-only turn with a skill: what the skill may know is put into its
//! prompt, and it has no board tool, so nothing is applied for the person: the results come back as suggestions
//! (`services/assistant/ideas.py`, lines 1 to 555).

use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::path::Path;
use std::sync::{LazyLock, Mutex, MutexGuard, PoisonError};

use chrono::Utc;
use kb_ai::store::loads;
use kb_base::{ctx, pyjson, pytext, time};
use kb_board::idea_access::{is_in_project, may_edit_idea};
use kb_db::Session;
use kb_db::entities::{
    ai_project_settings, ai_run, ai_usage, docs_page, docs_version, idea_advice, idea_ai_settings, idea_assumption,
    idea_comment, idea_evidence, idea_log_entry, idea_ticket, idea_vote, member, project, ticket,
};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::sea_query::{Expr, Func, SimpleExpr};
use kb_db::sea_orm::{
    ActiveModelTrait, ColumnTrait, DbErr, EntityTrait, ModelTrait, PaginatorTrait, QueryFilter, QueryOrder, QuerySelect,
};
use kb_doctext::docs_access::{has_access, members_of};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use tokio::task::AbortHandle;

use super::engine::{self, Access, Turn, TurnOpts};
use super::errors::{AssistError, Error as AssistFailure};
use super::sessions::{self, Seen};
use super::settings::{self as svc_settings, round_to};
use kb_base::kept::{page_markdown, page_words};
use kb_ideas::idea_similarity::{MIN_SCORE, find_similar};

/// The feature the turns of a project's ideas are metered as.
pub const FEATURE: &str = "ideas";
/// The feature the turns of ideas with no project are metered as: they have a total of their own.
pub const LOOSE_FEATURE: &str = "ideas-none";
/// The stages an idea has left (it is not open any more).
pub const OPEN_STAGES_OFF: [&str; 3] = ["archived", "shipped", "merged"];
/// The switches of a project's ideas.
pub const SETTING_KEYS: [&str; 7] =
    ["enabled", "triage_advice", "weekly_grooming", "ask", "read_docs", "read_repo", "daily_cap"];
/// What a request over the day's cap is told.
const CAP_MESSAGE: &str = "Today's AI budget for these ideas is used up. It resets at midnight UTC.";
/// The kinds of help Shape gives.
pub const SHAPE_KINDS: [&str; 6] = ["problem", "assumptions", "tests", "effort", "exists", "ask"];

/// `SHAPES`: the task of each shape request that can be stopped.
static SHAPES: LazyLock<Mutex<HashMap<String, AbortHandle>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

fn shapes() -> MutexGuard<'static, HashMap<String, AbortHandle>> {
    SHAPES.lock().unwrap_or_else(PoisonError::into_inner)
}

tokio::task_local! {
    /// The id of the shape request this task answers, so that its turn's run can be watched.
    static REQUEST: String;
}

/// The run of each shape request that is answering, and who asked for it, for its progress.
static WATCHED: LazyLock<Mutex<HashMap<String, Watched>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

struct Watched {
    run_id: String,
    person: String,
}

fn watched() -> MutexGuard<'static, HashMap<String, Watched>> {
    WATCHED.lock().unwrap_or_else(PoisonError::into_inner)
}

/// How many of a run's steps a progress answer reads.
const PROGRESS_STEPS: u64 = 20;

/// The Idea Space's AI cannot help now: `off`, `no_member`, `unavailable`, `cap`, `failed`, `bad_answer`, `stopped`,
/// `not_found`. (`IdeaAiError` is an `AssistError`: `to_assist` gives the one the API maps.)
#[derive(Debug, Clone, PartialEq, thiserror::Error)]
#[error("{message}")]
pub struct IdeaAiError {
    /// Why the AI cannot help.
    pub code: String,
    /// What the person reads.
    pub message: String,
}

impl IdeaAiError {
    /// `IdeaAiError(code, message)`.
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        Self { code: code.to_string(), message: message.into() }
    }

    /// The same error as an `AssistError` (what `except AssistError` catches).
    pub fn to_assist(&self) -> AssistError {
        AssistError::new(&self.code, self.message.clone())
    }
}

/// What a function of the Idea Space's AI fails with.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// `IdeaAiError`.
    #[error(transparent)]
    Idea(#[from] IdeaAiError),
    /// `AssistError` from the engine (Claude Code is not there, the project is gone).
    #[error(transparent)]
    Assist(#[from] AssistError),
    /// `ValueError` (the API answers 400 with the text).
    #[error("{0}")]
    Value(String),
    /// The database call failed.
    #[error(transparent)]
    Db(#[from] DbErr),
    /// Any other exception: a 500.
    #[error("{0}")]
    Other(String),
}

impl From<AssistFailure> for Error {
    fn from(err: AssistFailure) -> Self {
        match err {
            AssistFailure::Assist(err) => Error::Assist(err),
            AssistFailure::Db(err) => Error::Db(err),
            AssistFailure::Value(message) => Error::Value(message),
            AssistFailure::Other(message) => Error::Other(message),
        }
    }
}

/// What a running turn is counted as against the cap until its real cost is recorded: the dearest of the estimates.
const HELD_PER_TURN: f64 = 0.05;

/// How many turns running now hold a share of each cap, by project (empty: the ideas with no project).
static HELD: LazyLock<Mutex<HashMap<String, usize>>> = LazyLock::new(|| Mutex::new(HashMap::new()));
/// One request at a time looks at the cap and takes its share of it.
static CAP_GATE: LazyLock<tokio::sync::Mutex<()>> = LazyLock::new(|| tokio::sync::Mutex::new(()));

fn held() -> MutexGuard<'static, HashMap<String, usize>> {
    HELD.lock().unwrap_or_else(PoisonError::into_inner)
}

/// A turn's share of the day's cap, held until it is dropped.
pub(crate) struct Held(String);

impl Drop for Held {
    fn drop(&mut self) {
        if let Some(turns) = held().get_mut(&self.0) {
            *turns = turns.saturating_sub(1);
        }
    }
}

/// Takes a share of the cap for one turn of the ideas of `of`, so that requests made at once cannot all pass a cap
/// that only one of them fits in: the cost of a turn is known when it ends.
///
/// # Errors
/// `cap` when what was spent today and what running turns hold already reach the cap; the database call failed.
pub(crate) async fn hold(of: Option<&str>) -> Result<Held, Error> {
    let key = of.unwrap_or_default().to_string();
    let _gate = CAP_GATE.lock().await;
    let session = kb_db::session();
    let cap = get_settings(&session, of).await?.daily_cap;
    let spent = spent_today(&session, of).await?;
    let turns = held().get(&key).copied().unwrap_or(0);
    // a turn that ended since the caller looked at the cap may have used it up
    if spent >= cap || (turns > 0 && spent + turns as f64 * HELD_PER_TURN >= cap) {
        return Err(IdeaAiError::new("cap", CAP_MESSAGE).into());
    }
    held().insert(key.clone(), turns + 1);
    Ok(Held(key))
}

/// Refuses help on an idea that is closed: a turn costs money, and its answer could not be used.
///
/// # Errors
/// `idea_closed` for an archived, shipped or merged idea.
pub(crate) fn ensure_open(idea: &idea_ticket::Model) -> Result<(), IdeaAiError> {
    if OPEN_STAGES_OFF.contains(&idea.stage.as_str()) {
        return Err(IdeaAiError::new("idea_closed", "The idea is closed: reopen it to ask the AI about it."));
    }
    Ok(())
}

/// Refuses a person who may not change the idea, and a closed idea: asking the AI spends the project's money.
///
/// # Errors
/// `not_member` or `idea_closed`; the database call failed.
pub(crate) async fn ensure_may_ask(session: &Session, idea_id: &str, person: &str) -> Result<(), AssistFailure> {
    let Some(idea) = idea_ticket::Entity::find_by_id(idea_id).one(session).await? else {
        return Err(AssistError::new("not_found", "Idea not found.").into());
    };
    if !may_edit_idea(session, &idea, person).await? {
        let message = "Only members can ask the AI. You can still read what it suggested.";
        return Err(AssistError::new("not_member", message).into());
    }
    ensure_open(&idea).map_err(|e| AssistError::new(&e.code, e.message))?;
    Ok(())
}

/// The AI switches of a project's ideas (created with defaults on first use).
pub async fn get_settings(session: &Session, project_id: Option<&str>) -> Result<idea_ai_settings::Model, DbErr> {
    let key = project_id.unwrap_or("");
    if let Some(row) = idea_ai_settings::Entity::find_by_id(key).one(session).await? {
        return Ok(row);
    }
    let mut row = idea_ai_settings::new();
    row.project_id = Set(key.to_string());
    let row = row.insert(session).await?;
    session.commit().await?;
    Ok(row)
}

/// The switches as the API shows them.
pub fn settings_out(row: &idea_ai_settings::Model) -> Map<String, Value> {
    let mut out = Map::new();
    out.insert("enabled".into(), json!(row.enabled));
    out.insert("triage_advice".into(), json!(row.triage_advice));
    out.insert("weekly_grooming".into(), json!(row.weekly_grooming));
    out.insert("ask".into(), json!(row.ask));
    out.insert("read_docs".into(), json!(row.read_docs));
    out.insert("read_repo".into(), json!(row.read_repo));
    out.insert("daily_cap".into(), json!(row.daily_cap));
    out
}

/// Change the AI switches; values left out stay as they are.
pub async fn update_settings(
    session: &Session,
    project_id: Option<&str>,
    values: &Map<String, Value>,
) -> Result<idea_ai_settings::Model, DbErr> {
    let row = get_settings(session, project_id).await?;
    let ran = row.enabled && row.weekly_grooming;
    let (mut enabled, mut grooming) = (row.enabled, row.weekly_grooming);
    let mut changed = kb_db::edit(row);
    for (k, v) in values {
        if !SETTING_KEYS.contains(&k.as_str()) || v.is_null() {
            continue;
        }
        let on = pyjson::truthy(v);
        match k.as_str() {
            "enabled" => {
                enabled = on;
                changed.enabled = Set(on);
            }
            "triage_advice" => changed.triage_advice = Set(on),
            "weekly_grooming" => {
                grooming = on;
                changed.weekly_grooming = Set(on);
            }
            "ask" => changed.ask = Set(on),
            "read_docs" => changed.read_docs = Set(on),
            "read_repo" => changed.read_repo = Set(on),
            _ => {
                if let Some(cap) = v.as_f64() {
                    changed.daily_cap = Set(cap.into());
                }
            }
        }
    }
    if enabled && grooming && !ran {
        changed.weekly_grooming_at = Set(Some(time::now_iso()));
    }
    changed.updated_at = Set(time::now_iso());
    let row = changed.update(session).await?;
    session.commit().await?;
    Ok(row)
}

/// The feature a turn about ideas of `project_id` is metered as.
pub fn feature_of(project_id: Option<&str>) -> &'static str {
    if project_id.is_some_and(|p| !p.is_empty()) { FEATURE } else { LOOSE_FEATURE }
}

/// What the AI helpers cost today for the ideas of a project (None: the ideas with no project).
pub async fn spent_today(session: &Session, project_id: Option<&str>) -> Result<f64, DbErr> {
    let midnight = Utc::now().date_naive().and_hms_opt(0, 0, 0).map(|t| t.and_utc());
    let start = midnight.map_or_else(time::now_iso, |m| time::iso(&m));
    let sum: Expr = Func::sum(Expr::col(ai_usage::Column::Cost)).into();
    let total: SimpleExpr = Func::coalesce([sum, Expr::val(0.0)]).into();
    let mut stmt = ai_usage::Entity::find()
        .filter(ai_usage::Column::Feature.eq(feature_of(project_id)))
        .filter(ai_usage::Column::CreatedAt.gte(start));
    if let Some(id) = project_id.filter(|p| !p.is_empty()) {
        stmt = stmt.filter(ai_usage::Column::ProjectId.eq(id));
    }
    let value: Option<kb_db::Float> =
        stmt.select_only().expr_as(total, "total").into_tuple::<Option<kb_db::Float>>().one(session).await?.flatten();
    Ok(round_to(value.map_or(0.0, kb_db::Float::get), 4))
}

/// The project a turn is booked on: the idea's own, else the first project of the board.
async fn booking_project(session: &Session, project_id: Option<&str>) -> Result<Option<String>, DbErr> {
    if let Some(id) = project_id.filter(|id| !id.is_empty()) {
        return Ok(Some(id.to_string()));
    }
    let first = project::Entity::find().order_by_asc(project::Column::Name).limit(1).one(session).await?;
    Ok(first.map(|p| p.id))
}

/// What the screens are told: `availability`, plus `runner` (the team that answers, else "Claude Code"), and
/// `unavailable` with the reason while a pause or a team's limit would refuse a request, so that none is offered.
pub async fn status(session: &Session, project_id: Option<&str>) -> Result<Map<String, Value>, Error> {
    let mut out = availability(session, project_id).await?;
    let mut runner = None;
    if let Some(booking) = booking_project(session, project_id).await? {
        if out["state"] == "on" {
            match check_limits(session, &booking, "person").await {
                Ok(()) => {}
                Err(Error::Idea(exc)) => {
                    out.insert("state".into(), json!("unavailable"));
                    out.insert("message".into(), json!(exc.message));
                }
                Err(other) => return Err(other),
            }
        }
        // a paused team is no reason to fail the whole answer: it is just not the one named
        runner =
            svc_settings::answering_team(session, &booking, FEATURE).await.ok().flatten().map(|(team, _)| team.name);
    }
    if let Some(name) = runner {
        out.insert("runner".into(), json!(name));
    }
    Ok(out)
}

/// Whether the project's AI is set up to help (no look at a pause or a spent cap, and no team is named), and why not.
pub async fn availability(session: &Session, project_id: Option<&str>) -> Result<Map<String, Value>, Error> {
    let row = get_settings(session, project_id).await?;
    let spent = spent_today(session, project_id).await?;
    let booking = booking_project(session, project_id).await?;
    let info = match &booking {
        Some(booking) => engine::ready(booking, "chat").await?,
        None => {
            let mut map = Map::new();
            map.insert("state".into(), json!("not_configured"));
            map.insert("message".into(), json!("Create a project first."));
            map.insert("member".into(), Value::Null);
            map
        }
    };
    let (state, message) = if !row.enabled {
        ("off", "AI help is off for these ideas.".to_string())
    } else if info.get("state").and_then(Value::as_str) != Some("ready") {
        (
            "unavailable",
            info.get("message")
                .map(|m| m.as_str().map_or_else(|| pyjson::py_str(m), str::to_string))
                .unwrap_or_default(),
        )
    } else if spent >= row.daily_cap {
        ("cap", CAP_MESSAGE.to_string())
    } else {
        ("on", String::new())
    };
    let mut out = Map::new();
    out.insert("state".into(), json!(state));
    out.insert("message".into(), json!(message));
    out.insert("settings".into(), Value::Object(settings_out(&row)));
    out.insert("member".into(), json!("Idea AI"));
    out.insert("runner".into(), json!("Claude Code"));
    out.insert("spent_today".into(), json!(spent));
    out.insert("cap".into(), json!(row.daily_cap));
    out.insert("limited".into(), json!(project_id.is_none()));
    out.insert(
        "hints".into(),
        json!({"advice": 0.02, "shape": 0.03, "exists": 0.05, "grooming": 0.05, "ask": 0.03, "ticket": 0.04}),
    );
    Ok(out)
}

/// The project to book on, or the reason AI cannot help now: the ideas' switches and cap, then pause and budgets.
///
/// `switch` names the helper's own setting, when it has one.
pub(crate) async fn require(
    session: &Session,
    project_id: Option<&str>,
    switch: Option<&str>,
) -> Result<String, Error> {
    require_for(session, project_id, switch, "person").await
}

/// `require` for a turn started by `run_kind`: "person", or "schedule" for one nobody pressed a button for, which the
/// limits on scheduled work hold too.
pub(super) async fn require_for(
    session: &Session,
    project_id: Option<&str>,
    switch: Option<&str>,
    run_kind: &str,
) -> Result<String, Error> {
    let st = availability(session, project_id).await?;
    let state = st.get("state").and_then(Value::as_str).unwrap_or("");
    if state != "on" {
        let code = match state {
            "off" => "off",
            "cap" => "cap",
            _ => "unavailable",
        };
        let message = st.get("message").and_then(Value::as_str).unwrap_or("");
        return Err(IdeaAiError::new(code, message).into());
    }
    if let Some(switch) = switch {
        let on = st.get("settings").and_then(|s| s.get(switch)).is_none_or(pyjson::truthy);
        if !on {
            return Err(IdeaAiError::new("off", "This helper is off for these ideas.").into());
        }
    }
    let booking = booking_project(session, project_id).await?.unwrap_or_default();
    check_limits(session, &booking, run_kind).await?;
    Ok(booking)
}

/// The team's and the board's limits on AI work, which hold for ideas too. A project with no AI team has only the
/// Idea Space cap.
async fn check_limits(session: &Session, project_id: &str, run_kind: &str) -> Result<(), Error> {
    let settings = ai_project_settings::Entity::find_by_id(project_id).one(session).await?;
    if settings.as_ref().is_some_and(|s| s.paused_all) {
        let message = "All AI is paused for this project. Resume it in Members, then try again.";
        return Err(IdeaAiError::new("paused", message).into());
    }
    match svc_settings::answering_team(session, project_id, FEATURE).await? {
        Some((team, profile)) => {
            // no settings row yet: nothing is set on the board
            let Some(settings) = settings else { return Ok(()) };
            let hit = kb_ai::budget::blocked_detail(session, &profile, &settings, Some(run_kind)).await?;
            if let Some(hit) = hit {
                let reason = hit.get("reason").and_then(Value::as_str).unwrap_or("A limit was reached.");
                return Err(IdeaAiError::new("limit", format!("{}: {reason}", team.name)).into());
            }
        }
        None => {
            // `answering_team` passes over paused teams: with every team paused there is one, and it may not work
            let teams = member::Entity::find()
                .filter(member::Column::ProjectId.eq(project_id))
                .filter(member::Column::Kind.eq("ai"))
                .order_by_asc(member::Column::Name)
                .all(session)
                .await?;
            if let Some(team) = teams.first() {
                let message = format!("{} is paused. Resume it in Members, then try again.", team.name);
                return Err(IdeaAiError::new("paused", message).into());
            }
        }
    }
    Ok(())
}

/// `text[:n]`.
fn clip(text: &str, n: usize) -> String {
    text.chars().take(n).collect()
}

/// `a or b or c or ""` of texts.
fn first_text(values: &[&str]) -> String {
    values.iter().find(|v| !v.is_empty()).map_or_else(String::new, |v| (*v).to_string())
}

/// An idea as a skill is given it: a short line, or everything with `assumptions` (the idea's assumption rows, in
/// position order: Python's `brief(i, full=True)`).
pub fn brief(i: &idea_ticket::Model, assumptions: Option<&[idea_assumption::Model]>) -> Value {
    let mut out = Map::new();
    out.insert("id".into(), json!(i.id));
    out.insert("title".into(), json!(i.title));
    out.insert("stage".into(), json!(i.stage));
    let summary = first_text(&[&i.description, i.problem_statement.as_deref().unwrap_or(""), &page_markdown(&i.body)]);
    out.insert("summary".into(), json!(clip(&summary, 300)));
    out.insert(
        "last_touched_at".into(),
        json!(i.last_touched_at.clone().filter(|t| !t.is_empty()).unwrap_or_else(|| i.updated_at.clone())),
    );
    if let Some(assumptions) = assumptions {
        out.insert("body".into(), json!(clip(&page_markdown(&i.body), 12000)));
        out.insert("description".into(), json!(clip(&i.description, 4000)));
        out.insert("problem_statement".into(), json!(i.problem_statement));
        let tags = if i.tags.is_empty() { "[]" } else { i.tags.as_str() };
        out.insert("tags".into(), loads(Some(tags), json!([])));
        out.insert("effort_guess".into(), json!(i.effort_guess));
        out.insert(
            "assumptions".into(),
            Value::Array(
                assumptions
                    .iter()
                    .map(|a| json!({"id": a.id, "text": a.text, "impact": a.impact, "status": a.status}))
                    .collect(),
            ),
        );
    }
    Value::Object(out)
}

/// The longest page text given to a turn, in characters.
const PAGE_MAX: usize = 40_000;
/// The longest comment, log entry or evidence title given to a turn, in characters.
const NOTE_MAX: usize = 2_000;
/// How many comments and research log entries a turn is given (the newest).
const NOTES_MAX: usize = 40;
/// How many reasons a piece of triage advice keeps.
const REASONS_MAX: usize = 3;
/// How many open assumptions an Ask turn is given.
const ASSUMPTIONS_MAX: usize = 200;
/// How many sources an answer lists.
const SOURCES_MAX: usize = 8;
/// The longest excerpt of a related ticket or page, in characters.
const EXCERPT_MAX: usize = 800;
/// How many related tickets and pages a turn is given.
const RELATED_MAX: usize = 8;

/// `text`, cut to `n` characters with a line that says so.
pub(crate) fn cut(text: &str, n: usize) -> String {
    let rest = text.chars().count().saturating_sub(n);
    if rest == 0 {
        text.to_string()
    } else {
        format!("{}\n[cut: {rest} more characters are not included]", clip(text, n))
    }
}

/// The newest `NOTES_MAX` of `rows` (given oldest first), with a note of how many are left out.
fn newest(rows: Vec<Value>) -> Value {
    let left = rows.len().saturating_sub(NOTES_MAX);
    let mut kept: Vec<Value> = Vec::new();
    if left > 0 {
        kept.push(json!(format!("[{left} older ones are not included]")));
    }
    kept.extend(rows.into_iter().skip(left));
    Value::Array(kept)
}

/// Everything a read-only turn knows about one idea: its page, assumptions with their evidence, comments and
/// research log.
pub(crate) async fn content(session: &Session, i: &idea_ticket::Model) -> Result<Value, DbErr> {
    let rows = idea_assumption::Entity::find()
        .filter(idea_assumption::Column::IdeaId.eq(i.id.as_str()))
        .order_by_asc(idea_assumption::Column::Position)
        .all(session)
        .await?;
    let ids: Vec<&str> = rows.iter().map(|a| a.id.as_str()).collect();
    let evidence = idea_evidence::Entity::find()
        .filter(idea_evidence::Column::AssumptionId.is_in(ids))
        .order_by_asc(idea_evidence::Column::CreatedAt)
        .all(session)
        .await?;
    let assumptions: Vec<Value> = rows
        .iter()
        .map(|a| {
            let proof: Vec<Value> = evidence
                .iter()
                .filter(|e| e.assumption_id == a.id)
                .map(|e| json!({"kind": e.kind, "title": cut(&e.title, NOTE_MAX), "ref": cut(&e.r#ref, NOTE_MAX)}))
                .collect();
            json!({"id": a.id, "text": a.text, "impact": a.impact, "status": a.status, "evidence": proof})
        })
        .collect();
    let comments = idea_comment::Entity::find()
        .filter(idea_comment::Column::IdeaId.eq(i.id.as_str()))
        .order_by_asc(idea_comment::Column::CreatedAt)
        .all(session)
        .await?;
    let log = idea_log_entry::Entity::find()
        .filter(idea_log_entry::Column::IdeaId.eq(i.id.as_str()))
        .order_by_asc(idea_log_entry::Column::CreatedAt)
        .all(session)
        .await?;
    let tags = if i.tags.is_empty() { "[]" } else { i.tags.as_str() };
    Ok(json!({
        "id": i.id,
        "title": i.title,
        "stage": i.stage,
        "page": cut(&page_markdown(if i.body.trim().is_empty() { &i.description } else { &i.body }), PAGE_MAX),
        // an idea from before the page editor keeps a description of its own
        "description": cut(if i.body.trim().is_empty() || i.description == i.body { "" } else { &i.description }, PAGE_MAX),
        "problem_statement": i.problem_statement,
        "tags": loads(Some(tags), json!([])),
        "effort_guess": i.effort_guess,
        "assumptions": assumptions,
        "comments": newest(
            comments.iter().map(|c| json!({"author": c.author, "text": cut(&c.body, NOTE_MAX)})).collect(),
        ),
        "research_log": newest(
            log.iter().map(|e| json!({"kind": e.kind, "author": e.author, "text": cut(&e.body, NOTE_MAX)})).collect(),
        ),
    }))
}

/// Whether `person` may read the Docs of a project, by the rule of the Docs screens: Docs are on there, and the person
/// is the board's user, the agent or a member. `known` keeps the answers of this request.
async fn reads_docs_of(
    session: &Session,
    project_id: &str,
    person: &str,
    known: &mut HashMap<String, bool>,
) -> Result<bool, Error> {
    if let Some(answer) = known.get(project_id) {
        return Ok(*answer);
    }
    let answer = match project::Entity::find_by_id(project_id).one(session).await? {
        Some(found) => found.docs_enabled && has_access(&members_of(session, &found.id).await?, person),
        None => false,
    };
    known.insert(project_id.to_string(), answer);
    Ok(answer)
}

/// Whether `person` belongs to the project whose ticket the AI would be shown (everyone does where there is no member
/// list). `known` keeps the answers of this request.
async fn sees_tickets_of(
    session: &Session,
    project_id: &str,
    person: &str,
    known: &mut HashMap<String, bool>,
) -> Result<bool, DbErr> {
    if let Some(answer) = known.get(project_id) {
        return Ok(*answer);
    }
    let answer = is_in_project(session, project_id, person).await?;
    known.insert(project_id.to_string(), answer);
    Ok(answer)
}

/// The ids of the entries of `kind` ("ticket" or "doc") among the `related` of a turn's inputs.
fn related_given(inputs: &Map<String, Value>, kind: &str) -> Vec<String> {
    let related = inputs.get("related").and_then(Value::as_array).map_or(&[][..], Vec::as_slice);
    let of_kind = related.iter().filter(|r| r["kind"] == kind);
    of_kind.filter_map(|r| r["id"].as_str().map(str::to_string)).collect()
}

/// The text of a Docs page as it is now.
async fn page_text(session: &Session, page: &docs_page::Model) -> Result<String, Error> {
    let version = docs_version::Entity::find()
        .filter(docs_version::Column::PageId.eq(page.id.as_str()))
        .filter(docs_version::Column::Version.eq(page.version))
        .one(session)
        .await?;
    Ok(version.map(|v| v.markdown).unwrap_or_default())
}

/// The tickets and Docs pages that look like `text`, with the start of each: what "Read Docs and tickets" lets the
/// AI see. `project_id`: only that project's (None: every project's). A Docs page `person` may not read is left out.
async fn related(session: &Session, text: &str, project_id: Option<&str>, person: &str) -> Result<Value, Error> {
    let kinds = ["ticket", "doc"];
    let text = clip(text, 4000);
    // every match: the pages left out must not take the places of the ones the person may read
    let found = find_similar(session, &text, None, project_id, &kinds, usize::MAX, MIN_SCORE)
        .await
        .map_err(|e| Error::Other(e.to_string()))?;
    let mut out = Vec::new();
    let mut readable = HashMap::new();
    let mut inside = HashMap::new();
    for item in found {
        if out.len() == RELATED_MAX {
            break;
        }
        let id = item.get("id").and_then(Value::as_str).unwrap_or("");
        let kind = item.get("kind").and_then(Value::as_str).unwrap_or("");
        let mut status = None;
        let text = if kind == "ticket" {
            let Some(found) = ticket::Entity::find_by_id(id).one(session).await? else { continue };
            if !sees_tickets_of(session, &found.project_id, person, &mut inside).await? {
                continue;
            }
            status = Some(found.status);
            Some(found.description)
        } else {
            let Some(page) = docs_page::Entity::find_by_id(id).one(session).await? else { continue };
            if !reads_docs_of(session, &page.project_id, person, &mut readable).await? {
                continue;
            }
            Some(page_text(session, &page).await?)
        };
        let mut entry = json!({
            "kind": kind,
            "id": id,
            "title": item.get("title"),
            "excerpt": cut(&text.unwrap_or_default(), EXCERPT_MAX),
        });
        if let Some(status) = status {
            entry["status"] = json!(status);
        }
        out.push(entry);
    }
    Ok(Value::Array(out))
}

/// Puts `related` into the inputs, when the ideas of `project_id` let the AI read Docs and tickets.
async fn add_related(
    session: &Session,
    inputs: &mut Map<String, Value>,
    text: &str,
    project_id: Option<&str>,
    person: &str,
) -> Result<(), Error> {
    if get_settings(session, project_id).await?.read_docs {
        inputs.insert("related".into(), related(session, text, project_id, person).await?);
    }
    Ok(())
}

/// Adds to `related` the ideas of the same project that look like `idea`: "what already exists" is also asked of them.
/// Nothing is added when the ideas do not let the AI read related work.
async fn add_related_ideas(
    session: &Session,
    inputs: &mut Map<String, Value>,
    text: &str,
    idea: &idea_ticket::Model,
) -> Result<(), Error> {
    let Some(Value::Array(related)) = inputs.get_mut("related") else { return Ok(()) };
    let of = idea.project_id.as_deref();
    let found = find_similar(session, text, Some(&idea.id), of, &["idea"], usize::MAX, MIN_SCORE)
        .await
        .map_err(|e| Error::Other(e.to_string()))?;
    let same = found.into_iter().filter(|item| item.get("project_id").and_then(Value::as_str) == of);
    for item in same.take(RELATED_MAX) {
        let id = item.get("id").and_then(Value::as_str).unwrap_or("");
        let Some(found) = idea_ticket::Entity::find_by_id(id).one(session).await? else { continue };
        let page = if found.body.is_empty() { &found.description } else { &found.body };
        related.push(json!({
            "kind": "idea",
            "id": id,
            "title": found.title,
            "stage": found.stage,
            "excerpt": cut(&page_words(page), EXCERPT_MAX),
        }));
    }
    Ok(())
}

/// The kind and title the board knows `id` by, for what was not among the given entries: an idea of the same project,
/// or a ticket or Docs page `person` may see. A name in the idea's own text can be one of these.
async fn on_board(
    session: &Session,
    id: &str,
    project_id: Option<&str>,
    person: &str,
) -> Result<Option<(&'static str, String)>, Error> {
    if let Some(idea) = idea_ticket::Entity::find_by_id(id).one(session).await? {
        return Ok((idea.project_id.as_deref() == project_id).then_some(("idea", idea.title)));
    }
    if let Some(found) = ticket::Entity::find_by_id(id).one(session).await? {
        let seen = sees_tickets_of(session, &found.project_id, person, &mut HashMap::new()).await?;
        return Ok(seen.then_some(("ticket", found.title)));
    }
    if let Some(page) = docs_page::Entity::find_by_id(id).one(session).await? {
        let seen =
            page.deleted_at.is_none() && reads_docs_of(session, &page.project_id, person, &mut HashMap::new()).await?;
        return Ok(seen.then_some(("doc", page.title)));
    }
    Ok(None)
}

/// The items of a "what already exists" answer, each with the `kind` and title the board knows it as ("repo" for a file
/// name when the turn could list them, else "other"). The idea itself is left out, and no score is passed on: the
/// answer has none to give.
async fn typed(
    session: &Session,
    items: Vec<Value>,
    given: &[Value],
    idea: &idea_ticket::Model,
    person: &str,
    listed_files: bool,
) -> Result<Vec<Value>, Error> {
    let mut out = Vec::new();
    for item in items {
        let Value::Object(mut item) = item else { continue };
        let id = item.get("id").and_then(Value::as_str).unwrap_or("").to_string();
        if id == idea.id {
            continue;
        }
        let known = match given.iter().find(|g| g["id"] == id.as_str()) {
            Some(g) => Some((g["kind"].as_str().unwrap_or("other").to_string(), g["title"].clone())),
            None => on_board(session, &id, idea.project_id.as_deref(), person)
                .await?
                .map(|(kind, title)| (kind.to_string(), json!(title))),
        };
        let kind = match known {
            Some((kind, title)) => {
                item.insert("title".into(), title);
                kind
            }
            None if listed_files && (id.contains('/') || id.contains('.')) => "repo".to_string(),
            None => "other".to_string(),
        };
        item.insert("kind".into(), json!(kind));
        item.shift_remove("score");
        for key in ["title", "why"] {
            if item.get(key).is_some_and(|value| !value.is_string()) {
                item.shift_remove(key);
            }
        }
        out.push(Value::Object(item));
    }
    Ok(out)
}

/// Adds to `related` the Docs pages the ideas came from (those `person` may read), which the words of a question such
/// as "What should we test next?" would not find.
async fn add_source_docs(
    session: &Session,
    inputs: &mut Map<String, Value>,
    found: &[idea_ticket::Model],
    person: &str,
) -> Result<(), Error> {
    let Some(Value::Array(related)) = inputs.get_mut("related") else { return Ok(()) };
    let mut readable = HashMap::new();
    let mut added = 0;
    for idea in found.iter().filter(|i| i.source == "doc") {
        if added == RELATED_MAX {
            break;
        }
        let source = loads(Some(idea.source_ref.as_str()), json!({}));
        let Some(id) = source["id"].as_str().filter(|id| !related.iter().any(|r| r["id"] == *id)) else { continue };
        let Some(page) = docs_page::Entity::find_by_id(id).one(session).await? else { continue };
        if page.deleted_at.is_some() || !reads_docs_of(session, &page.project_id, person, &mut readable).await? {
            continue;
        }
        let text = page_text(session, &page).await?;
        related.push(json!({"kind": "doc", "id": page.id, "title": page.title, "excerpt": cut(&text, EXCERPT_MAX)}));
        added += 1;
    }
    Ok(())
}

/// The words of an idea that related work is looked up by.
fn words_of(i: &idea_ticket::Model) -> String {
    let page = if i.body.is_empty() { &i.description } else { &i.body };
    format!("{} {} {}", i.title, i.title, page_words(page))
}

/// `_ideas`: the ideas still open, newest change first.
async fn ideas(
    session: &Session,
    project_id: Option<&str>,
    scope: &str,
    limit: u64,
) -> Result<Vec<idea_ticket::Model>, DbErr> {
    let mut stmt = idea_ticket::Entity::find().filter(idea_ticket::Column::Stage.is_not_in(OPEN_STAGES_OFF));
    match project_id.filter(|id| !id.is_empty()) {
        Some(id) if scope == "project" => stmt = stmt.filter(idea_ticket::Column::ProjectId.eq(id)),
        _ if scope == "none" => stmt = stmt.filter(idea_ticket::Column::ProjectId.is_null()),
        _ => {}
    }
    stmt.order_by_desc(idea_ticket::Column::UpdatedAt).limit(limit).all(session).await
}

/// `_turn`: one read-only turn of the Idea AI, or why it failed. `project_id` is where it is booked, `of` the
/// project of the ideas it is about; `list_files` lets it list the file names of the team's folder.
pub(super) async fn turn(
    project_id: &str,
    of: Option<&str>,
    name: &str,
    skill: &str,
    inputs: Map<String, Value>,
    person: &str,
    list_files: bool,
) -> Result<Turn, Error> {
    let _held = hold(of).await?;
    let mut opts = TurnOpts::new(name, skill, inputs, person);
    opts.feature = feature_of(of);
    opts.access = Access::ReadOnly { list_files };
    // the request carries all it needs, so nothing of an earlier turn (read under other switches) comes along
    opts.fresh = true;
    opts.timeout_s = 300.0;
    if let Ok(request_id) = REQUEST.try_with(String::clone) {
        let person = person.to_string();
        opts.on_run = Some(Box::new(move |run_id: &str| {
            watched().insert(request_id, Watched { run_id: run_id.to_string(), person });
        }));
    }
    let out = engine::turn(project_id, opts).await?;
    if out.state == "cancelled" {
        return Err(IdeaAiError::new("stopped", "Stopped.").into());
    }
    if out.state != "finished" {
        let message = out
            .error
            .clone()
            .filter(|e| !e.is_empty())
            .unwrap_or_else(|| "The AI could not answer. Try again.".to_string());
        let code = match () {
            _ if message == engine::OLD_CLI => "old_cli",
            _ if message.starts_with(engine::SIGNED_OUT) => "signed_out",
            _ => "failed",
        };
        return Err(IdeaAiError::new(code, message).into());
    }
    Ok(out)
}

/// `str(value)`.
fn py_text(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        other => pyjson::py_str(other),
    }
}

/// `str(value or "")`.
fn text_or_empty(value: Option<&Value>) -> String {
    value.filter(|v| pyjson::truthy(v)).map(py_text).unwrap_or_default()
}

// --------------------------------------------------------------------------- triage advice

/// Read an idea and suggest Keep, Park, Merge or Archive. Returns None when the AI is not sure.
pub async fn advise(session: &Session, idea_id: &str, person: &str) -> Result<Option<idea_advice::Model>, Error> {
    let Some(idea) = idea_ticket::Entity::find_by_id(idea_id).one(session).await? else {
        return Err(IdeaAiError::new("not_found", "Idea not found.").into());
    };
    ensure_open(&idea)?;
    let project_id = require(session, idea.project_id.as_deref(), Some("triage_advice")).await?;
    let others: Vec<Value> = ideas(session, idea.project_id.as_deref(), "project", 80)
        .await?
        .into_iter()
        .filter(|o| o.id != idea.id)
        .map(|o| json!({"id": o.id, "title": o.title, "stage": o.stage}))
        .take(60)
        .collect();
    let stamp = idea.updated_at.clone();
    let mut card = content(session, &idea).await?;
    // where it came from and why it was set aside before, which a person reads when sorting it
    card["source"] = json!(idea.source);
    card["park_note"] = json!(idea.park_note);
    let mut inputs = Map::new();
    inputs.insert("idea".into(), card);
    inputs.insert("others".into(), Value::Array(others.clone()));
    add_related(session, &mut inputs, &words_of(&idea), idea.project_id.as_deref(), person).await?;
    let docs = related_given(&inputs, "doc");
    let tickets = related_given(&inputs, "ticket");
    let name = sessions::idea_name(&idea.id);
    let of = idea.project_id.as_deref();
    let out = turn(&project_id, of, &name, "idea-triage", inputs, person, false).await?;
    // the idea may have moved while the AI was reading it: advice made for the project it left is of no use
    if let Some(left) = of {
        let now = idea_ticket::Entity::find_by_id(idea_id).one(&kb_db::session()).await?;
        if now.is_none_or(|i| i.project_id.as_deref() != Some(left)) {
            return Err(IdeaAiError::new("moved", "The idea moved to another project. Ask for advice again.").into());
        }
    }
    let data = out.data();
    let mut action = data.get("action").and_then(Value::as_str).unwrap_or("").to_string();
    if !matches!(action.as_str(), "keep" | "park" | "merge" | "archive" | "none") {
        return Err(IdeaAiError::new("bad_answer", "The AI gave an answer that could not be used.").into());
    }
    let known: HashSet<&str> = others.iter().filter_map(|o| o["id"].as_str()).collect();
    if action == "merge" && !data.get("target_id").and_then(Value::as_str).is_some_and(|t| known.contains(t)) {
        action = "none".to_string();
    }
    let reasons: Vec<String> = list_of(&data, "reasons")
        .iter()
        .filter_map(Value::as_str)
        .map(str::trim)
        .filter(|r| !r.is_empty())
        .take(REASONS_MAX)
        .map(|r| if r.chars().count() > 200 { format!("{}…", clip(r, 199)) } else { r.to_string() })
        .collect();
    let target = if action == "merge" { data.get("target_id").and_then(Value::as_str) } else { None };
    let similarity = match target {
        Some(target) => similarity_to(session, &idea, target).await?,
        None => None,
    };
    // whose each ticket was, so that deleting one later does not hide the reasons from the people who could read it
    let mut ticket_projects = Map::new();
    for id in &tickets {
        if let Some(found) = ticket::Entity::find_by_id(id.as_str()).one(session).await? {
            ticket_projects.insert(id.clone(), json!(found.project_id));
        }
    }
    let facts = json!({
        "ticket_projects": ticket_projects,
        "reasons": reasons,
        "ideas_read": others.len() + 1,
        "docs": docs,
        "tickets": tickets,
        "similarity": similarity,
    });
    let open = idea_advice::Entity::find()
        .filter(idea_advice::Column::IdeaId.eq(idea.id.as_str()))
        .filter(idea_advice::Column::State.eq("open"))
        .all(session)
        .await?;
    for old in open {
        old.delete(session).await?;
    }
    let mut row = idea_advice::new();
    row.idea_id = Set(idea.id.clone());
    row.action = Set(action.clone());
    row.reason = Set(clip(&text_or_empty(data.get("reason")), 500));
    let confidence = data.get("confidence").and_then(Value::as_str).filter(|c| matches!(*c, "high" | "medium" | "low"));
    row.confidence = Set(confidence.unwrap_or("medium").to_string());
    row.target_id =
        Set(if action == "merge" { data.get("target_id").filter(|v| !v.is_null()).map(py_text) } else { None });
    row.archive_reason =
        Set(if action == "archive" { data.get("archive_reason").filter(|v| !v.is_null()).map(py_text) } else { None });
    let digits = text_or_empty(data.get("park_days"));
    row.park_days = Set(if action == "park" && !digits.is_empty() && digits.chars().all(|c| c.is_ascii_digit()) {
        digits.parse::<i32>().ok()
    } else {
        None
    });
    row.idea_stamp = Set(stamp);
    row.cost = Set(out.cost.into());
    row.facts = Set(Some(facts.to_string()));
    let row = row.insert(session).await?;
    session.commit().await?;
    Ok(if action == "none" { None } else { Some(row) })
}

/// How alike an idea and the one it should merge into are, 0 to 1, scored like the duplicate box of Triage; None
/// below the score at which that box shows anything.
async fn similarity_to(session: &Session, idea: &idea_ticket::Model, target: &str) -> Result<Option<f64>, Error> {
    let body = if idea.body.is_empty() { &idea.description } else { &idea.body };
    let text = format!("{} {body}", idea.title);
    let of = idea.project_id.as_deref();
    let found = find_similar(session, &text, Some(&idea.id), of, &["idea"], usize::MAX, MIN_SCORE)
        .await
        .map_err(|e| Error::Other(e.to_string()))?;
    let hit = found.iter().find(|i| i.get("id").and_then(Value::as_str) == Some(target));
    Ok(hit.and_then(|i| i.get("score")).and_then(Value::as_f64))
}

/// Whether `person` may read every one of these Docs pages.
async fn reads_all(
    session: &Session,
    pages: &[Value],
    person: &str,
    known: &mut HashMap<String, bool>,
) -> Result<bool, Error> {
    for id in pages.iter().filter_map(Value::as_str) {
        let Some(page) = docs_page::Entity::find_by_id(id).one(session).await? else { return Ok(false) };
        if !reads_docs_of(session, &page.project_id, person, known).await? {
            return Ok(false);
        }
    }
    Ok(true)
}

/// Whether `person` belongs to the project of every one of these tickets.
async fn sees_all_tickets(
    session: &Session,
    tickets: &[Value],
    was_in: &Value,
    person: &str,
    known: &mut HashMap<String, bool>,
) -> Result<bool, DbErr> {
    for id in tickets.iter().filter_map(Value::as_str) {
        let now = ticket::Entity::find_by_id(id).one(session).await?.map(|t| t.project_id);
        // a ticket that is gone is judged by the project it was in; with none on record its reasons stay hidden
        let Some(project) = now.or_else(|| was_in[id].as_str().map(str::to_string)) else { return Ok(false) };
        if !sees_tickets_of(session, &project, person, known).await? {
            return Ok(false);
        }
    }
    Ok(true)
}

/// Open advice for the ideas as `person` may see it, each marked `stale` when the idea changed after the AI read it
/// or the idea to merge into has left the open stages (then also `target_gone`). The reasons of advice made from a
/// Docs page the person may not read, or from a ticket of a project they are not in, are left out (`hidden`).
pub async fn advice_for(
    session: &Session,
    idea_ids: &[String],
    include_none: bool,
    person: &str,
) -> Result<Vec<Value>, Error> {
    if idea_ids.is_empty() {
        return Ok(Vec::new());
    }
    let rows = idea_advice::Entity::find()
        .filter(idea_advice::Column::IdeaId.is_in(idea_ids.to_vec()))
        .filter(idea_advice::Column::State.eq("open"))
        .order_by_asc(idea_advice::Column::CreatedAt)
        .all(session)
        .await?;
    let mut out = Vec::new();
    let mut readable = HashMap::new();
    let mut inside = HashMap::new();
    for a in rows {
        if a.action == "none" && !include_none {
            continue;
        }
        let idea = idea_ticket::Entity::find_by_id(a.idea_id.as_str()).one(session).await?;
        let target = match a.target_id.as_deref().filter(|t| !t.is_empty()) {
            Some(id) => idea_ticket::Entity::find_by_id(id).one(session).await?,
            None => None,
        };
        let gone = a.action == "merge" && target.as_ref().is_none_or(|t| OPEN_STAGES_OFF.contains(&t.stage.as_str()));
        let stale = gone || idea.as_ref().is_some_and(|i| !a.idea_stamp.is_empty() && i.updated_at != a.idea_stamp);
        let votes = match &target {
            Some(t) => {
                idea_vote::Entity::find().filter(idea_vote::Column::IdeaId.eq(t.id.as_str())).count(session).await?
            }
            None => 0,
        };
        let facts = a.facts.as_deref().and_then(|f| serde_json::from_str::<Value>(f).ok()).unwrap_or(Value::Null);
        let docs = facts["docs"].as_array().map_or(&[][..], Vec::as_slice);
        let tickets = facts["tickets"].as_array().map_or(&[][..], Vec::as_slice);
        let shown = reads_all(session, docs, person, &mut readable).await?
            && sees_all_tickets(session, tickets, &facts["ticket_projects"], person, &mut inside).await?;
        let reasons = if shown { facts["reasons"].as_array().cloned().unwrap_or_default() } else { Vec::new() };
        let mut entry = json!({
            "id": a.id,
            "idea_id": a.idea_id,
            "action": a.action,
            "reason": if shown { a.reason.as_str() } else { "" },
            "reasons": reasons,
            "ideas_read": facts["ideas_read"],
            "docs_read": if shown { docs.len() } else { 0 },
            "similarity": facts["similarity"],
            "confidence": a.confidence,
            "target_id": a.target_id,
            "target_stage": target.as_ref().map(|t| t.stage.clone()),
            "target_votes": votes,
            "target_title": target.map(|t| t.title),
            "archive_reason": a.archive_reason,
            "park_days": a.park_days,
            "cost": a.cost,
            "created_at": a.created_at,
            "stale": stale,
        });
        if gone {
            entry["target_gone"] = json!(true);
        }
        if !shown {
            entry["hidden"] = json!(true);
        }
        out.push(entry);
    }
    Ok(out)
}

/// Mark a piece of advice accepted or ignored.
pub async fn set_advice_state(session: &Session, advice_id: &str, state: &str) -> Result<idea_advice::Model, Error> {
    let Some(a) = idea_advice::Entity::find_by_id(advice_id).one(session).await? else {
        return Err(Error::Value("Advice not found".to_string()));
    };
    let mut row = kb_db::edit(a);
    row.state = Set(state.to_string());
    let row = row.update(session).await?;
    session.commit().await?;
    Ok(row)
}

// --------------------------------------------------------------------------- ask, shape, prepare a ticket

/// `data.get(key) or []` as a list.
fn list_of(data: &Map<String, Value>, key: &str) -> Vec<Value> {
    match data.get(key) {
        Some(Value::Array(items)) => items.clone(),
        _ => Vec::new(),
    }
}

/// An assumption the model was given, and whether a test ticket already tests it.
struct Given {
    idea_id: String,
    text: String,
    tested: bool,
}

/// The open assumptions of `found`, as the model is given them (per idea id), and each by its id. Those of high impact
/// come first when there are more than `ASSUMPTIONS_MAX`. `tickets` gets the test tickets the person may see, when the
/// AI may read tickets.
async fn open_assumptions(
    session: &Session,
    found: &[idea_ticket::Model],
    read_tickets: bool,
    person: &str,
    tickets: &mut HashMap<String, (String, String)>,
) -> Result<(HashMap<String, Vec<Value>>, HashMap<String, Given>), Error> {
    let ids: Vec<&str> = found.iter().map(|i| i.id.as_str()).collect();
    let mut rows = idea_assumption::Entity::find()
        .filter(idea_assumption::Column::IdeaId.is_in(ids.clone()))
        .filter(idea_assumption::Column::Status.is_not_in(["validated", "disproved"]))
        .order_by_asc(idea_assumption::Column::Position)
        .all(session)
        .await?;
    let rank = |impact: &str| match impact {
        "high" => 0,
        "medium" => 1,
        _ => 2,
    };
    let at: HashMap<&str, usize> = ids.iter().enumerate().map(|(n, id)| (*id, n)).collect();
    rows.sort_by_key(|a| (rank(&a.impact), at.get(a.idea_id.as_str()).copied(), a.position));
    rows.truncate(ASSUMPTIONS_MAX);
    let mut by_idea: HashMap<String, Vec<Value>> = HashMap::new();
    let mut given = HashMap::new();
    let mut inside = HashMap::new();
    for a in rows {
        let evidence = idea_evidence::Entity::find()
            .filter(idea_evidence::Column::AssumptionId.eq(a.id.as_str()))
            .count(session)
            .await?;
        let test = match a.test_ticket_id.as_deref().filter(|t| !t.is_empty()) {
            Some(id) => ticket::Entity::find_by_id(id).one(session).await?,
            None => None,
        };
        let tested = test.is_some();
        let test = match test {
            None => Value::Null,
            Some(t) if read_tickets && sees_tickets_of(session, &t.project_id, person, &mut inside).await? => {
                let shown = json!({"id": t.id, "title": t.title, "status": t.status, "due": t.due_date});
                tickets.insert(t.id, (t.title, t.status));
                shown
            }
            Some(_) => json!("exists"),
        };
        by_idea.entry(a.idea_id.clone()).or_default().push(json!({
            "id": a.id,
            "text": clip(&a.text, 300),
            "impact": a.impact,
            "status": a.status,
            "evidence": evidence,
            "test_ticket": test,
        }));
        given.insert(a.id, Given { idea_id: a.idea_id, text: a.text, tested });
    }
    Ok((by_idea, given))
}

/// The next steps of an answer that a button can do: "Create test ticket" for an open assumption with no test, of an
/// idea that has a project and that the person may change, and "Open the idea". Nothing else gets a button.
async fn ask_actions(
    session: &Session,
    data: &Map<String, Value>,
    found: &HashMap<&str, &idea_ticket::Model>,
    given: &HashMap<String, Given>,
    person: &str,
) -> Result<Vec<Value>, Error> {
    let mut create = Vec::new();
    let mut open: Vec<(&str, Value)> = Vec::new();
    for a in list_of(data, "actions") {
        let Some(a) = a.as_object() else { continue };
        let label = a.get("title").or_else(|| a.get("label")).and_then(Value::as_str).map(|t| clip(t, 200));
        let id = a
            .get("idea_id")
            .and_then(Value::as_str)
            .into_iter()
            .chain(a.get("idea_ids").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str))
            .find_map(|id| found.get(id).map(|i| i.id.as_str()));
        match a.get("kind").and_then(Value::as_str) {
            Some("create_test_ticket") => {
                let Some(assumption_id) = a.get("assumption_id").and_then(Value::as_str) else { continue };
                let Some(g) = given.get(assumption_id) else { continue };
                let Some(idea) = found.get(g.idea_id.as_str()) else { continue };
                // the idea can be opened whether or not its test ticket may be created
                open.push((idea.id.as_str(), Value::Null));
                if g.tested || idea.project_id.is_none() || !may_edit_idea(session, idea, person).await? {
                    continue;
                }
                let mut action = json!({
                    "kind": "create_test_ticket",
                    "idea_id": idea.id,
                    "idea_title": idea.title,
                    "assumption_id": assumption_id,
                    "assumption_text": g.text,
                });
                if let Some(title) = a.get("title").and_then(Value::as_str).filter(|t| !t.trim().is_empty()) {
                    action["title"] = json!(clip(title, 200));
                }
                if create.is_empty() {
                    create.push(action);
                }
            }
            Some("open_idea") => {
                if let Some(id) = id {
                    open.push((id, label.map_or(Value::Null, Value::String)));
                }
            }
            _ => {}
        }
    }
    // the idea of the offered test ticket is the first one to open
    if let Some(offered) = create.first().and_then(|c: &Value| c["idea_id"].as_str()) {
        open.sort_by_key(|(id, _)| *id != offered);
    }
    let mut seen = HashSet::new();
    let open = open.into_iter().filter(|(id, _)| seen.insert(*id)).filter_map(|(id, label)| {
        let idea = found.get(id)?;
        Some(json!({"kind": "open_idea", "idea_id": id, "idea_title": idea.title, "title": label}))
    });
    create.extend(open);
    create.truncate(3);
    Ok(create)
}

/// Answer a question about the ideas in view, naming the ideas, tickets and Docs it used.
///
/// # Errors
///
/// `bad_answer` when the model's answer is not the JSON asked for: its text is never passed on.
pub async fn ask(
    session: &Session,
    question: &str,
    project_id: Option<&str>,
    scope: &str,
    person: &str,
) -> Result<Map<String, Value>, Error> {
    let booking = require(session, project_id, Some("ask")).await?;
    let found = ideas(session, project_id, scope, 80).await?;
    let read_docs = get_settings(session, project_id).await?.read_docs;
    // ticket id to title and status: the only tickets a source may name
    let mut tickets = HashMap::new();
    let (mut assumptions, given) = open_assumptions(session, &found, read_docs, person, &mut tickets).await?;
    let listed = found.iter().map(|i| {
        let mut idea = brief(i, None);
        if let Some(open) = assumptions.remove(&i.id) {
            idea["open_assumptions"] = Value::Array(open);
        }
        idea
    });
    let mut inputs = Map::new();
    inputs.insert("question".into(), json!(question));
    inputs.insert("scope".into(), json!(scope));
    inputs.insert("ideas".into(), Value::Array(listed.collect()));
    add_related(session, &mut inputs, question, project_id, person).await?;
    if read_docs {
        add_source_docs(session, &mut inputs, &found, person).await?;
    }
    let mut docs = HashMap::new();
    for r in inputs.get("related").and_then(Value::as_array).map_or(&[][..], Vec::as_slice) {
        let (Some(id), Some(title)) = (r["id"].as_str(), r["title"].as_str()) else { continue };
        if r["kind"] == "doc" {
            docs.insert(id.to_string(), title.to_string());
        } else {
            let status = r["status"].as_str().unwrap_or("").to_string();
            tickets.insert(id.to_string(), (title.to_string(), status));
        }
    }
    let name = format!("idea-ask:{}", project_id.filter(|p| !p.is_empty()).unwrap_or("all"));
    let out = turn(&booking, project_id, &name, "idea-ask", inputs, person, false).await?;
    let data = out.data();
    let Some(answer) = data.get("answer").and_then(Value::as_str).filter(|a| !a.trim().is_empty()) else {
        return Err(IdeaAiError::new("bad_answer", "The AI gave an answer that could not be used.").into());
    };
    let known: HashMap<&str, &idea_ticket::Model> = found.iter().map(|i| (i.id.as_str(), i)).collect();
    // the titles are the board's own, never the model's
    let mut seen = HashSet::new();
    let mut sources = Vec::new();
    for s in list_of(&data, "sources") {
        let Some(id) = s.get("id").and_then(Value::as_str) else { continue };
        let source = if let Some(idea) = known.get(id) {
            json!({"kind": "idea", "id": id, "title": idea.title, "stage": idea.stage})
        } else if let Some((title, status)) = tickets.get(id) {
            json!({"kind": "ticket", "id": id, "title": title, "status": status})
        } else if let Some(title) = docs.get(id) {
            json!({"kind": "doc", "id": id, "title": title})
        } else {
            continue;
        };
        if seen.insert(id.to_string()) && sources.len() < SOURCES_MAX {
            sources.push(source);
        }
    }
    let actions = ask_actions(session, &data, &known, &given, person).await?;
    let mut result = Map::new();
    result.insert("answer".into(), json!(answer));
    result.insert("sources".into(), Value::Array(sources));
    result.insert("actions".into(), Value::Array(actions));
    result.insert("ideas_read".into(), json!(found.len()));
    result.insert("assumptions_read".into(), json!(given.len()));
    result.insert("member".into(), json!(out.member));
    result.insert("cost".into(), json!(out.cost));
    Ok(result)
}

/// The keys of what a kind of help keeps.
fn kept_keys(kind: &str) -> &'static [&'static str] {
    match kind {
        "problem" => &["problem", "idea"],
        "assumptions" => &["assumptions"],
        "tests" => &["tests"],
        "effort" => &["effort", "why", "files"],
        "exists" => &["summary", "items", "found"],
        _ => &["answer"],
    }
}

/// The text of `value` when it is a string with something in it.
fn some_words(value: Option<&Value>) -> Option<&str> {
    value.and_then(Value::as_str).filter(|s| !pytext::strip(s).is_empty())
}

/// Keeps the entries of the list `key` that `keep` accepts (it may repair them). False when `key` is no list, or when
/// none of its entries could be kept; an empty list is an answer.
fn keep_entries(result: &mut Map<String, Value>, key: &str, keep: impl Fn(&mut Map<String, Value>) -> bool) -> bool {
    let Some(Value::Array(entries)) = result.get_mut(key) else { return false };
    let had_none = entries.is_empty();
    entries.retain_mut(|entry| entry.as_object_mut().is_some_and(&keep));
    had_none || !entries.is_empty()
}

/// Leaves of a drafted answer only what the panel can show and save: the model writes it, so any value may be missing
/// or of the wrong type. False when nothing usable is left.
fn usable(kind: &str, result: &mut Map<String, Value>) -> bool {
    for key in ["problem", "idea", "effort", "why", "summary", "answer"] {
        if result.get(key).is_some_and(|value| !value.is_string()) {
            result.shift_remove(key);
        }
    }
    // a model writes "m" or "High" as often as "M" or "high": the same answer
    if let Some(size) = result.get("effort").and_then(Value::as_str).map(str::to_uppercase) {
        result.insert("effort".into(), json!(size));
    }
    // a found item is shown and opened by its id, which is text or nothing
    for key in ["found", "items"] {
        if let Some(Value::Array(found)) = result.get_mut(key) {
            found.retain(|item| item.get("id").is_none_or(|id| id.is_string() || id.is_null()));
        }
    }
    match kind {
        "problem" => some_words(result.get("problem")).is_some() || some_words(result.get("idea")).is_some(),
        "assumptions" => keep_entries(result, "assumptions", |entry| {
            let impact = entry.get("impact").and_then(Value::as_str).map(str::to_lowercase);
            let impact = impact.filter(|i| matches!(i.as_str(), "high" | "medium" | "low"));
            entry.insert("impact".into(), json!(impact.as_deref().unwrap_or("medium")));
            if entry.get("cheapest_test").is_some_and(|value| !value.is_string()) {
                entry.shift_remove("cheapest_test");
            }
            some_words(entry.get("text")).is_some()
        }),
        "tests" => keep_entries(result, "tests", |entry| {
            some_words(entry.get("assumption_id")).is_some() && some_words(entry.get("test")).is_some()
        }),
        "effort" => {
            if let Some(files) = result.get_mut("files") {
                match files {
                    Value::Array(names) => names.retain(Value::is_string),
                    _ => *files = json!([]),
                }
            }
            matches!(result.get("effort").and_then(Value::as_str), Some("XS" | "S" | "M" | "L" | "XL"))
        }
        "ask" => some_words(result.get("answer")).is_some(),
        // "exists": a summary, or a list of what was found
        _ => {
            some_words(result.get("summary")).is_some()
                || ["found", "items"].iter().any(|key| result.get(*key).is_some_and(Value::is_array))
        }
    }
}

/// An effort guess rests on the repository: it is refused, with what to change, when there is none to look at.
async fn check_repo(session: &Session, project_id: Option<&str>) -> Result<(), Error> {
    let why = match project_id.filter(|p| !p.is_empty()) {
        None => "This idea has no project, so there is no repository to look at. Choose a project for it first.",
        Some(id) if !get_settings(session, Some(id)).await?.read_repo => {
            "\"Read the linked repository\" is off, so there is no effort guess. Turn it on in Settings › Idea Space."
        }
        Some(id) if engine::linked_folder(session, id, FEATURE).await?.is_none() => {
            "There is no repository folder to look at: the AI team has none, or it was not found. Set the team's \
             folder in Members."
        }
        Some(_) => return Ok(()),
    };
    Err(IdeaAiError::new("no_repo", why).into())
}

/// One question this person asked on the idea before, and the answer given: a follow-up is read with them.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Earlier {
    /// What was asked.
    pub question: String,
    /// What was answered.
    pub answer: String,
}

/// How many earlier questions a follow-up carries, and how much of each text.
const EARLIER_MAX: usize = 6;
const EARLIER_TEXT_MAX: usize = 4000;

/// Whether the run of the shape request `request_id` is being watched for progress.
pub fn watching(request_id: &str) -> bool {
    watched().contains_key(request_id)
}

/// What a Shape request on an idea would be given to read, for the panel's "Reading" chips: {docs, tickets, repo}.
/// `docs` and `tickets` count the related entries `person` may see; `repo` is the name of the folder whose file names
/// are listed, null when none would be.
///
/// # Errors
/// `not_found` for an unknown idea.
pub async fn reading(session: &Session, idea_id: &str, person: &str) -> Result<Map<String, Value>, Error> {
    let Some(idea) = idea_ticket::Entity::find_by_id(idea_id).one(session).await? else {
        return Err(IdeaAiError::new("not_found", "Idea not found.").into());
    };
    let of = idea.project_id.as_deref();
    let mut inputs = Map::new();
    add_related(session, &mut inputs, &words_of(&idea), of, person).await?;
    let repo = match of {
        Some(project) if get_settings(session, of).await?.read_repo => {
            // a paused team is no reason to fail the chips: there is simply no folder to name
            let folder = engine::linked_folder(session, project, FEATURE).await.ok().flatten();
            folder.and_then(|dir| Path::new(&dir).file_name().map(|name| name.to_string_lossy().into_owned()))
        }
        _ => None,
    };
    let mut out = Map::new();
    out.insert("docs".into(), json!(related_given(&inputs, "doc").len()));
    out.insert("tickets".into(), json!(related_given(&inputs, "ticket").len()));
    out.insert("repo".into(), json!(repo));
    Ok(out)
}

/// The phrase the panel shows for one step row of a run; None for a row that is no news to the person.
pub fn step_phrase(row: &Value) -> Option<String> {
    match row["kind"].as_str()? {
        "search" | "read" => Some(cut(row["title"].as_str().filter(|t| !t.is_empty())?, 80)),
        "report" | "text" => Some("Writing the answer".to_string()),
        "thinking" => Some("Thinking about it".to_string()),
        _ => None,
    }
}

/// What the running Shape request `request_id` of `person` has done so far: {steps, cost}. `steps` are short phrases,
/// oldest first; `cost` is null until the run reports one. Both are empty and null for a request that is not running,
/// or that somebody else made.
pub async fn progress(session: &Session, request_id: &str, person: &str) -> Result<Map<String, Value>, Error> {
    let run_id = watched().get(request_id).filter(|w| w.person == person).map(|w| w.run_id.clone());
    let mut steps: Vec<String> = Vec::new();
    let mut cost = None;
    if let Some(run_id) = run_id {
        for row in kb_ai::steps::read(session, &run_id, 0, PROGRESS_STEPS, Some("lead"), true).await? {
            let Some(step) = step_phrase(&row) else { continue };
            if steps.last() != Some(&step) {
                steps.push(step);
            }
        }
        let run = ai_run::Entity::find_by_id(run_id.as_str()).one(session).await?;
        cost = run.map(|r| r.cost_usd.0).filter(|c| *c > 0.0);
    }
    let mut out = Map::new();
    out.insert("steps".into(), json!(steps));
    out.insert("cost".into(), json!(cost));
    Ok(out)
}

/// Draft the problem, assumptions, cheapest tests, an effort guess, what already exists, or an answer. `earlier`: what
/// the person asked in the same panel before, oldest first (read for `ask`; only the newest few are kept).
pub async fn shape(
    session: &Session,
    idea_id: &str,
    kind: &str,
    question: Option<&str>,
    earlier: &[Earlier],
    person: &str,
) -> Result<Map<String, Value>, Error> {
    if !SHAPE_KINDS.contains(&kind) {
        return Err(Error::Value("Unknown kind of help".to_string()));
    }
    if kind == "ask" && pytext::strip(question.unwrap_or("")).is_empty() {
        return Err(Error::Value("Write a question first".to_string()));
    }
    let Some(idea) = idea_ticket::Entity::find_by_id(idea_id).one(session).await? else {
        return Err(IdeaAiError::new("not_found", "Idea not found.").into());
    };
    ensure_open(&idea)?;
    let of = idea.project_id.as_deref();
    // pause and caps first: with every team paused, "no repository folder" would send the person the wrong way
    let project_id = require(session, of, None).await?;
    if kind == "effort" {
        check_repo(session, of).await?;
    }
    let list_files = matches!(kind, "effort" | "exists") && of.is_some() && get_settings(session, of).await?.read_repo;
    let mut inputs = Map::new();
    inputs.insert("kind".into(), json!(kind));
    inputs.insert("question".into(), json!(question));
    inputs.insert("idea".into(), content(session, &idea).await?);
    if kind == "ask" && !earlier.is_empty() {
        let newest = &earlier[earlier.len().saturating_sub(EARLIER_MAX)..];
        let kept = newest.iter().map(
            |e| json!({"question": cut(&e.question, EARLIER_TEXT_MAX), "answer": cut(&e.answer, EARLIER_TEXT_MAX)}),
        );
        inputs.insert("earlier".into(), Value::Array(kept.collect()));
    }
    let text = match question {
        Some(question) if kind == "ask" => format!("{question} {}", words_of(&idea)),
        _ => words_of(&idea),
    };
    add_related(session, &mut inputs, &text, of, person).await?;
    if kind == "exists" {
        add_related_ideas(session, &mut inputs, &text, &idea).await?;
    }
    let given = inputs.get("related").and_then(Value::as_array).cloned().unwrap_or_default();
    let name = sessions::idea_name(&idea.id);
    let out = turn(&project_id, of, &name, "idea-shape", inputs, person, list_files).await?;
    let mut data = out.data();
    if data.is_empty() {
        if kind != "ask" || out.text.is_empty() {
            return Err(IdeaAiError::new("bad_answer", "The AI gave an answer that could not be used.").into());
        }
        data.insert("answer".into(), json!(out.text));
    }
    let mut result = Map::new();
    for key in kept_keys(kind) {
        if let Some(value) = data.get(*key) {
            result.insert((*key).to_string(), value.clone());
        }
    }
    if !usable(kind, &mut result) {
        return Err(IdeaAiError::new("bad_answer", "The AI gave an answer that could not be used.").into());
    }
    if kind == "exists" {
        let found = result.shift_remove("found").filter(pyjson::truthy);
        let source = match found {
            Some(Value::Array(items)) => items,
            Some(_) => Vec::new(),
            None => match result.get("items") {
                Some(Value::Array(items)) => items.clone(),
                _ => Vec::new(),
            },
        };
        let items = typed(session, source, &given, &idea, person, list_files).await?;
        result.insert("items".into(), Value::Array(items));
    }
    let mut out_map = Map::new();
    out_map.insert("kind".into(), json!(kind));
    out_map.insert("ai".into(), json!(true));
    out_map.insert("member".into(), json!(out.member));
    out_map.insert("member_id".into(), json!(""));
    out_map.insert("cost".into(), json!(out.cost));
    out_map.insert("model".into(), json!(out.model));
    out_map.extend(result);
    Ok(out_map)
}

/// Run a shape request so `stop_shape(request_id)` can end it.
pub async fn run_stoppable<T, F>(request_id: Option<&str>, fut: F) -> Result<T, Error>
where
    T: Send + 'static,
    F: Future<Output = Result<T, Error>> + Send + 'static,
{
    let Some(request_id) = request_id.filter(|r| !r.is_empty()) else { return fut.await };
    let task = ctx::spawn(REQUEST.scope(request_id.to_string(), fut));
    shapes().insert(request_id.to_string(), task.abort_handle());
    let joined = task.await;
    shapes().remove(request_id);
    watched().remove(request_id);
    match joined {
        Ok(result) => result,
        Err(err) if err.is_cancelled() => Err(IdeaAiError::new("stopped", "Stopped.").into()),
        Err(err) => Err(Error::Other(format!("RuntimeError: {err}"))),
    }
}

/// Stop a running shape request. False when it had already ended.
pub fn stop_shape(request_id: &str) -> bool {
    let handle = shapes().get(request_id).cloned();
    match handle {
        Some(handle) if !handle.is_finished() => {
            handle.abort();
            true
        }
        _ => false,
    }
}

/// Draft the ticket text, acceptance criteria and a split for the Promote dialog.
pub async fn prepare_ticket(session: &Session, idea_id: &str, person: &str) -> Result<Map<String, Value>, Error> {
    let Some(idea) = idea_ticket::Entity::find_by_id(idea_id).one(session).await? else {
        return Err(IdeaAiError::new("not_found", "Idea not found.").into());
    };
    ensure_open(&idea)?;
    let of = idea.project_id.as_deref();
    let project_id = require(session, of, None).await?;
    let mut inputs = Map::new();
    inputs.insert("idea".into(), content(session, &idea).await?);
    add_related(session, &mut inputs, &words_of(&idea), of, person).await?;
    let name = sessions::idea_name(&idea.id);
    let out = turn(&project_id, of, &name, "idea-prepare-ticket", inputs, person, false).await?;
    let data = out.data();
    if !data.get("title").is_some_and(pyjson::truthy) {
        return Err(IdeaAiError::new("bad_answer", "The AI gave an answer that could not be used.").into());
    }
    let texts = |key: &str| -> Value { Value::Array(list_of(&data, key).iter().map(|x| json!(py_text(x))).collect()) };
    let mut result = Map::new();
    result.insert("title".into(), json!(clip(&py_text(&data["title"]), 200)));
    result.insert(
        "description".into(),
        data.get("description").filter(|v| pyjson::truthy(v)).cloned().unwrap_or_else(|| json!("")),
    );
    result.insert("acceptance_criteria".into(), texts("acceptance_criteria"));
    result.insert("sub_tickets".into(), texts("sub_tickets"));
    result.insert("member".into(), json!(out.member));
    result.insert("cost".into(), json!(out.cost));
    Ok(result)
}

// --------------------------------------------------------------------------- the chat of one idea

/// What an answer in the chat of one idea is run with.
pub(crate) struct ChatTurn {
    /// The project the answer is booked on: the idea's own, else the first project of the board.
    pub project_id: String,
    /// The feature it is metered as.
    pub feature: &'static str,
    /// What the skill is given.
    pub inputs: Map<String, Value>,
    /// Which of the chat's conversations the answer goes on in.
    pub seen: Seen,
    /// Its share of the cap, to be kept until the answer is written.
    pub held: Held,
}

/// The inputs of one answer in the chat of an idea, after the same switches, cap and limits as the other helpers.
/// `pages`: ids of the Docs pages added to the chat (read only when the project lets the AI read Docs, and `person`
/// may read them); `files`: what was attached to the message, of which only text can be read.
pub(crate) async fn chat_turn(
    session: &Session,
    idea_id: &str,
    question: &str,
    pages: &[Value],
    files: &[(String, Vec<u8>)],
    person: &str,
) -> Result<ChatTurn, Error> {
    let Some(idea) = idea_ticket::Entity::find_by_id(idea_id).one(session).await? else {
        return Err(IdeaAiError::new("not_found", "Idea not found.").into());
    };
    ensure_open(&idea)?;
    let of = idea.project_id.as_deref();
    let project_id = require(session, of, None).await?;
    let mut inputs = Map::new();
    inputs.insert("question".into(), json!(question));
    inputs.insert("idea".into(), content(session, &idea).await?);
    let near = find_similar(session, &words_of(&idea), Some(idea.id.as_str()), None, &["idea"], 5, MIN_SCORE)
        .await
        .map_err(|e| Error::Other(e.to_string()))?;
    if !near.is_empty() {
        let near = near.iter().map(|i| json!({"id": i.get("id"), "title": i.get("title"), "stage": i.get("stage")}));
        inputs.insert("related_ideas".into(), Value::Array(near.collect()));
    }
    let read_docs = get_settings(session, of).await?.read_docs;
    add_related(session, &mut inputs, &format!("{question} {}", words_of(&idea)), of, person).await?;
    let pages: Vec<&str> = pages.iter().filter_map(Value::as_str).collect();
    let mut added = Vec::new();
    let mut readable = HashMap::new();
    let mut refused = 0;
    for id in pages.iter().filter(|_| read_docs) {
        let Some(page) = docs_page::Entity::find_by_id(*id).one(session).await? else { continue };
        if page.deleted_at.is_some() {
            continue;
        }
        if !reads_docs_of(session, &page.project_id, person, &mut readable).await? {
            refused += 1;
            continue;
        }
        let text = page_text(session, &page).await?;
        added.push(json!({"id": page.id, "title": page.title, "text": cut(&text, PAGE_MAX)}));
    }
    if !added.is_empty() {
        inputs.insert("also_read".into(), Value::Array(added));
    }
    // said, so that the answer does not read as if no page had been added
    let not_read = match (read_docs, pages.len(), refused) {
        (false, n @ 1.., _) => Some(format!("{n} added page(s): reading Docs is off in Settings › Idea Space.")),
        (true, _, n @ 1..) => Some(format!("{n} added page(s): the person may not read them.")),
        _ => None,
    };
    if let Some(why) = not_read {
        inputs.insert("pages_not_read".into(), json!(why));
    }
    let attached: Vec<Value> = files
        .iter()
        .map(|(name, data)| match std::str::from_utf8(data) {
            Ok(text) => json!({"name": name, "text": cut(text, PAGE_MAX)}),
            Err(_) => json!({"name": name, "text": "[not a text file: it cannot be opened here]"}),
        })
        .collect();
    if !attached.is_empty() {
        inputs.insert("files".into(), Value::Array(attached));
    }
    let seen = if read_docs { Seen::Docs } else { Seen::NoDocs };
    Ok(ChatTurn { project_id, feature: feature_of(of), inputs, seen, held: hold(of).await? })
}
