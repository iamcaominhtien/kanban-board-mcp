//! The AI helpers of the Idea Space on the assistant engine (AI v2): triage advice, Shape with AI, Ask, Prepare a
//! ticket and the grooming digest. Each is one read-only turn with a skill: what the skill may know is put into its
//! prompt, and it has no board tool, so nothing is applied for the person: the results come back as suggestions
//! (`services/assistant/ideas.py`, lines 1 to 555).

use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::sync::{LazyLock, Mutex, MutexGuard};

use chrono::Utc;
use kb_ai::store::loads;
use kb_base::{ctx, pyjson, pytext, time};
use kb_db::Session;
use kb_db::entities::{
    ai_project_settings, ai_usage, docs_page, docs_version, idea_advice, idea_ai_settings, idea_assumption,
    idea_comment, idea_digest, idea_evidence, idea_log_entry, idea_ticket, idea_vote, member, project, ticket,
};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::sea_query::{Expr, Func, SimpleExpr};
use kb_db::sea_orm::{
    ActiveModelTrait, ColumnTrait, DbErr, EntityTrait, ModelTrait, QueryFilter, QueryOrder, QuerySelect,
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
/// The kinds of help Shape gives.
pub const SHAPE_KINDS: [&str; 6] = ["problem", "assumptions", "tests", "effort", "exists", "ask"];

/// `SHAPES`: the task of each shape request that can be stopped.
static SHAPES: LazyLock<Mutex<HashMap<String, AbortHandle>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

fn shapes() -> MutexGuard<'static, HashMap<String, AbortHandle>> {
    SHAPES.lock().unwrap_or_else(|e| e.into_inner())
}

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
    let mut changed = kb_db::edit(row);
    for (k, v) in values {
        if !SETTING_KEYS.contains(&k.as_str()) || v.is_null() {
            continue;
        }
        let on = pyjson::truthy(v);
        match k.as_str() {
            "enabled" => changed.enabled = Set(on),
            "triage_advice" => changed.triage_advice = Set(on),
            "weekly_grooming" => changed.weekly_grooming = Set(on),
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

/// Whether AI help is available for the project (or for ideas with no project), and why not.
pub async fn status(session: &Session, project_id: Option<&str>) -> Result<Map<String, Value>, Error> {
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
        ("cap", "Today's AI budget for ideas is used up. It resets tomorrow.".to_string())
    } else {
        ("on", String::new())
    };
    let mut out = Map::new();
    out.insert("state".into(), json!(state));
    out.insert("message".into(), json!(message));
    out.insert("settings".into(), Value::Object(settings_out(&row)));
    out.insert("member".into(), json!("Idea AI"));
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
    let st = status(session, project_id).await?;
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
    check_limits(session, &booking).await?;
    Ok(booking)
}

/// The team's and the board's limits on AI work, which hold for ideas too. A project with no AI team has only the
/// Idea Space cap.
async fn check_limits(session: &Session, project_id: &str) -> Result<(), Error> {
    let settings = ai_project_settings::Entity::find_by_id(project_id).one(session).await?;
    if settings.as_ref().is_some_and(|s| s.paused_all) {
        let message = "All AI is paused for this project. Resume it in Members, then try again.";
        return Err(IdeaAiError::new("paused", message).into());
    }
    match svc_settings::answering_team(session, project_id, FEATURE).await? {
        Some((team, profile)) => {
            // no settings row yet: nothing is set on the board
            let Some(settings) = settings else { return Ok(()) };
            let hit = kb_ai::budget::blocked_detail(session, &profile, &settings, Some("person")).await?;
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
    for item in found {
        if out.len() == RELATED_MAX {
            break;
        }
        let id = item.get("id").and_then(Value::as_str).unwrap_or("");
        let kind = item.get("kind").and_then(Value::as_str).unwrap_or("");
        let text = if kind == "ticket" {
            ticket::Entity::find_by_id(id).one(session).await?.map(|t| t.description)
        } else {
            let Some(page) = docs_page::Entity::find_by_id(id).one(session).await? else { continue };
            if !reads_docs_of(session, &page.project_id, person, &mut readable).await? {
                continue;
            }
            Some(page_text(session, &page).await?)
        };
        out.push(json!({
            "kind": kind,
            "id": id,
            "title": item.get("title"),
            "excerpt": cut(&text.unwrap_or_default(), EXCERPT_MAX),
        }));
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
async fn turn(
    project_id: &str,
    of: Option<&str>,
    name: &str,
    skill: &str,
    inputs: Map<String, Value>,
    person: &str,
    list_files: bool,
) -> Result<Turn, Error> {
    let mut opts = TurnOpts::new(name, skill, inputs, person);
    opts.feature = feature_of(of);
    opts.access = Access::ReadOnly { list_files };
    // the request carries all it needs, so nothing of an earlier turn (read under other switches) comes along
    opts.fresh = true;
    opts.timeout_s = 300.0;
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
        let code = if message == engine::OLD_CLI { "old_cli" } else { "failed" };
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
    let project_id = require(session, idea.project_id.as_deref(), Some("triage_advice")).await?;
    let others: Vec<Value> = ideas(session, idea.project_id.as_deref(), "project", 80)
        .await?
        .into_iter()
        .filter(|o| o.id != idea.id)
        .map(|o| json!({"id": o.id, "title": o.title}))
        .take(60)
        .collect();
    let stamp = idea.updated_at.clone();
    let mut inputs = Map::new();
    inputs.insert("idea".into(), content(session, &idea).await?);
    inputs.insert("others".into(), Value::Array(others.clone()));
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
    let row = row.insert(session).await?;
    session.commit().await?;
    Ok(if action == "none" { None } else { Some(row) })
}

/// Open advice for the ideas, each marked `stale` when the idea changed after the AI read it.
pub async fn advice_for(session: &Session, idea_ids: &[String], include_none: bool) -> Result<Vec<Value>, DbErr> {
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
    for a in rows {
        if a.action == "none" && !include_none {
            continue;
        }
        let idea = idea_ticket::Entity::find_by_id(a.idea_id.as_str()).one(session).await?;
        let target = match a.target_id.as_deref().filter(|t| !t.is_empty()) {
            Some(id) => idea_ticket::Entity::find_by_id(id).one(session).await?,
            None => None,
        };
        let stale = idea.as_ref().is_some_and(|i| !a.idea_stamp.is_empty() && i.updated_at != a.idea_stamp);
        out.push(json!({
            "id": a.id,
            "idea_id": a.idea_id,
            "action": a.action,
            "reason": a.reason,
            "confidence": a.confidence,
            "target_id": a.target_id,
            "target_title": target.map(|t| t.title),
            "archive_reason": a.archive_reason,
            "park_days": a.park_days,
            "cost": a.cost,
            "created_at": a.created_at,
            "stale": stale,
        }));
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

/// Answer a question about the ideas in view, naming the ideas it used.
pub async fn ask(
    session: &Session,
    question: &str,
    project_id: Option<&str>,
    scope: &str,
    person: &str,
) -> Result<Map<String, Value>, Error> {
    let booking = require(session, project_id, Some("ask")).await?;
    let found = ideas(session, project_id, scope, 80).await?;
    let mut inputs = Map::new();
    inputs.insert("question".into(), json!(question));
    inputs.insert("scope".into(), json!(scope));
    inputs.insert("ideas".into(), Value::Array(found.iter().map(|i| brief(i, None)).collect()));
    add_related(session, &mut inputs, question, project_id, person).await?;
    let name = format!("idea-ask:{}", project_id.filter(|p| !p.is_empty()).unwrap_or("all"));
    let out = turn(&booking, project_id, &name, "idea-ask", inputs, person, false).await?;
    let data = out.data();
    let known: HashMap<&str, &str> = found.iter().map(|i| (i.id.as_str(), i.title.as_str())).collect();
    let mut actions = Vec::new();
    for a in list_of(&data, "actions") {
        let ids: Vec<&str> = match a.as_object() {
            Some(map) => match map.get("idea_ids") {
                Some(Value::Array(items)) => {
                    items.iter().filter_map(Value::as_str).filter(|x| known.contains_key(x)).collect()
                }
                _ => Vec::new(),
            },
            None => Vec::new(),
        };
        if let Some(first) = ids.first() {
            actions.push(json!({
                "kind": "open_idea",
                "idea_id": first,
                "idea_title": known[first],
                "title": a.get("label").cloned().unwrap_or(Value::Null),
            }));
        }
    }
    let mut sources = Vec::new();
    for s in list_of(&data, "sources") {
        let Some(id) = s.get("id").and_then(Value::as_str).filter(|id| known.contains_key(id)) else { continue };
        let title = s.get("title").filter(|t| pyjson::truthy(t)).cloned().unwrap_or_else(|| json!(known[id]));
        sources.push(json!({"id": id, "title": title}));
    }
    actions.truncate(3);
    let mut result = Map::new();
    result.insert(
        "answer".into(),
        data.get("answer").filter(|v| pyjson::truthy(v)).cloned().unwrap_or_else(|| json!(out.text)),
    );
    result.insert("sources".into(), Value::Array(sources));
    result.insert("actions".into(), Value::Array(actions));
    result.insert("ideas_read".into(), json!(found.len()));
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
        let kept: Vec<Value> = source.into_iter().filter(Value::is_object).collect();
        result.insert("items".into(), Value::Array(kept));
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
    let task = ctx::spawn(fut);
    shapes().insert(request_id.to_string(), task.abort_handle());
    let joined = task.await;
    shapes().remove(request_id);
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
    Ok(ChatTurn { project_id, feature: feature_of(of), inputs, seen })
}

// --------------------------------------------------------------------------- the grooming digest

/// A digest as the API shows it.
pub fn digest_out(d: &idea_digest::Model) -> Map<String, Value> {
    let mut out = Map::new();
    out.insert("id".into(), json!(d.id));
    out.insert("project_id".into(), if d.project_id.is_empty() { Value::Null } else { json!(d.project_id) });
    out.insert("text".into(), json!(d.text));
    out.insert("items".into(), loads(Some(if d.items.is_empty() { "[]" } else { d.items.as_str() }), json!([])));
    out.insert("ai".into(), json!(d.ai));
    out.insert("cost".into(), json!(d.cost));
    out.insert("ideas_read".into(), json!(d.ideas_read));
    out.insert("created_at".into(), json!(d.created_at));
    out
}

/// The newest grooming digest of a project (or of the ideas with no project).
pub async fn latest_digest(session: &Session, project_id: Option<&str>) -> Result<Option<idea_digest::Model>, DbErr> {
    idea_digest::Entity::find()
        .filter(idea_digest::Column::ProjectId.eq(project_id.unwrap_or("")))
        .order_by_desc(idea_digest::Column::CreatedAt)
        .limit(1)
        .one(session)
        .await
}

/// The ideas of a digest, each with its votes and what is new in the last seven days: the turn cannot look it up.
async fn with_news(session: &Session, found: &[idea_ticket::Model]) -> Result<Vec<Value>, DbErr> {
    let ids: Vec<&str> = found.iter().map(|i| i.id.as_str()).collect();
    let since = time::iso(&(Utc::now() - chrono::Duration::days(7)));
    let votes = idea_vote::Entity::find().filter(idea_vote::Column::IdeaId.is_in(ids.clone())).all(session).await?;
    let comments = idea_comment::Entity::find()
        .filter(idea_comment::Column::IdeaId.is_in(ids))
        .filter(idea_comment::Column::CreatedAt.gte(since.as_str()))
        .all(session)
        .await?;
    Ok(found
        .iter()
        .map(|i| {
            let mut out = brief(i, None);
            let mine = || votes.iter().filter(|v| v.idea_id == i.id);
            out["votes"] = json!(mine().count());
            out["new_votes"] = json!(mine().filter(|v| v.created_at >= since).count());
            out["new_comments"] = json!(comments.iter().filter(|c| c.idea_id == i.id).count());
            out
        })
        .collect())
}

/// Write the digest now.
pub async fn groom(session: &Session, project_id: Option<&str>, person: &str) -> Result<idea_digest::Model, Error> {
    let booking = require(session, project_id, Some("weekly_grooming")).await?;
    let project = project_id.filter(|p| !p.is_empty());
    let found = ideas(session, project_id, if project.is_some() { "project" } else { "none" }, 80).await?;
    let mut inputs = Map::new();
    inputs.insert("project_id".into(), json!(project_id));
    inputs.insert("ideas".into(), Value::Array(with_news(session, &found).await?));
    let name = format!("idea-digest:{}", project.unwrap_or("all"));
    let out = turn(&booking, project, &name, "idea-digest", inputs, person, false).await?;
    let data = out.data();
    let known: HashSet<&str> = found.iter().map(|i| i.id.as_str()).collect();
    let mut digest_items = Vec::new();
    for x in list_of(&data, "items") {
        let Some(x) = x.as_object() else { continue };
        let kind = x.get("kind").filter(|v| pyjson::truthy(v)).map_or_else(|| "note".to_string(), py_text);
        let idea_ids: Vec<Value> = match x.get("idea_ids") {
            Some(Value::Array(ids)) => {
                ids.iter().filter(|i| i.as_str().is_some_and(|i| known.contains(i))).cloned().collect()
            }
            _ => Vec::new(),
        };
        digest_items.push(json!({"kind": kind, "idea_ids": idea_ids, "text": text_or_empty(x.get("text"))}));
    }
    let mut row = idea_digest::new();
    row.project_id = Set(project_id.unwrap_or("").to_string());
    row.text = Set(data.get("text").filter(|v| pyjson::truthy(v)).map_or_else(|| out.text.clone(), py_text));
    row.items = Set(pyjson::dumps(&digest_items));
    row.ai = Set(true);
    row.cost = Set(out.cost.into());
    row.ideas_read = Set(i32::try_from(found.len()).unwrap_or(i32::MAX));
    let row = row.insert(session).await?;
    session.commit().await?;
    Ok(row)
}
