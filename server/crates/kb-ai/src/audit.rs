//! Append-only AI audit log. Each entry carries the hash of the one before it, so an edit or a removed row is
//! detectable (E of the deleted v1 board ai-safety-cost). Entries are redacted before they are written.
//!
//! Two processes write it (the server and the runner). Each locks the row of `ai_audit_state` before it reads the end
//! of the chain, and `seq` is unique, so no number is taken twice. What looks after the log (the check, the emptying of
//! old texts) is in [`crate::audit_care`].

use std::collections::HashMap;
use std::time::Duration;

use kb_base::secrets::redact_obj;
use kb_base::{activity, pyjson, pytext, time};
use kb_db::Session;
use kb_db::database;
use kb_db::entities::{ai_audit, ai_audit_state, ai_run};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::sea_query::{Expr, ExprTrait};
use kb_db::sea_orm::{
    ActiveModelTrait, ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect, Select, SqlErr,
};
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};

/// One lock for every writer: the next `seq` and the hash of the entry before it are read and written under it.
/// (Python keeps one lock per event loop, because a lock binds to the first loop that waits on it and a loop that
/// closed holding it would block the next one; one `tokio` mutex does the same job here.)
static LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// The hash of an entry over the hash before it: SHA-256 of a JSON list of the entry's fields.
///
/// An entry with a `content_hash` is covered by that hash in place of its content (`detail`), so the content can be
/// emptied later. One without is in the form of the older app, which covers the content itself.
pub fn digest(prev: &str, entry: &ai_audit::Model) -> String {
    let body = match &entry.content_hash {
        Some(content) => json!([
            "2",
            prev,
            entry.id,
            entry.seq,
            entry.project_id,
            entry.member_id,
            entry.member_name,
            entry.on_behalf_of,
            entry.run_id,
            entry.action,
            entry.target,
            entry.result,
            content,
            entry.created_at,
        ]),
        // `json.dumps([...], sort_keys=True)`: a list of scalars (`audit._digest`)
        None => json!([
            prev,
            entry.id,
            entry.seq,
            entry.project_id,
            entry.member_id,
            entry.on_behalf_of,
            entry.run_id,
            entry.action,
            entry.target,
            entry.result,
            entry.detail,
            entry.created_at,
        ]),
    };
    sha256_hex(&pyjson::dumps(&body))
}

/// The hash of the content of an entry: its `detail`, the one field that holds free text.
pub fn content_digest(detail: &str) -> String {
    sha256_hex(detail)
}

fn sha256_hex(text: &str) -> String {
    format!("{:x}", Sha256::digest(text.as_bytes()))
}

/// The group of the "What" filter that holds the changes of tickets and Docs pages.
pub const GROUP_TICKETS: &str = "tickets";
/// The group of the "What" filter that holds what runs did.
pub const GROUP_RUNS: &str = "runs";
/// The group of the "What" filter that holds what was done to teams and to the project's AI.
pub const GROUP_TEAMS: &str = "teams";
/// The group of the "What" filter that holds what Board AI did.
pub const GROUP_BOARD_AI: &str = "board_ai";

/// The nightly job emptied old texts; its `detail` says up to which day, so that the check knows the stubs are right.
pub const LOG_EMPTIED: &str = "log_emptied";
/// An AI made a ticket through an MCP tool.
pub const TICKET_CREATED: &str = "ticket_created";
/// An AI changed a ticket through an MCP tool.
pub const TICKET_CHANGED: &str = "ticket_changed";
/// An AI deleted a ticket through an MCP tool.
pub const TICKET_DELETED: &str = "ticket_deleted";
/// An AI made a Docs page through an MCP tool.
pub const PAGE_CREATED: &str = "page_created";
/// An AI changed a Docs page through an MCP tool.
pub const PAGE_CHANGED: &str = "page_changed";
/// An AI deleted a Docs page through an MCP tool.
pub const PAGE_DELETED: &str = "page_deleted";
/// Claude Code's guard refused a tool call of a run.
pub const GUARD_REFUSED: &str = "guard_refused";

/// Every action an entry may have, with the groups of the "What" filter it stands in. The one list: the page has a
/// sentence for each (`ui/src/components/aiteam/logWords.ts`), and [`record`] refuses any other in debug builds and
/// tests.
pub const ACTIONS: &[(&str, &[&str])] = &[
    ("team_created", &[GROUP_TEAMS]),
    ("team_updated", &[GROUP_TEAMS]),
    ("team_paused", &[GROUP_TEAMS]),
    ("team_resumed", &[GROUP_TEAMS]),
    ("team_removed", &[GROUP_TEAMS]),
    ("team_health", &[GROUP_TEAMS]),
    ("project_paused", &[GROUP_TEAMS]),
    ("project_resumed", &[GROUP_TEAMS]),
    ("account_signin", &[GROUP_TEAMS]),
    (LOG_EMPTIED, &[GROUP_TEAMS]),
    ("ticket_edited_during_run", &[GROUP_TICKETS, GROUP_RUNS]),
    ("ask_person", &[GROUP_RUNS]),
    ("answer_question", &[GROUP_RUNS]),
    ("run_queued", &[GROUP_RUNS]),
    ("run_restarted", &[GROUP_RUNS]),
    ("run_stopped_memory", &[GROUP_RUNS]),
    ("run_finished", &[GROUP_RUNS]),
    ("run_failed", &[GROUP_RUNS]),
    ("run_cancelled", &[GROUP_RUNS]),
    ("board_ai_tag", &[GROUP_BOARD_AI, GROUP_TICKETS]),
    ("board_ai_link", &[GROUP_BOARD_AI, GROUP_TICKETS]),
    ("board_ai_comment", &[GROUP_BOARD_AI, GROUP_TICKETS]),
    ("board_ai_priority", &[GROUP_BOARD_AI, GROUP_TICKETS]),
    ("board_ai_due_date", &[GROUP_BOARD_AI, GROUP_TICKETS]),
    ("board_ai_assign", &[GROUP_BOARD_AI, GROUP_TICKETS]),
    ("board_ai_status", &[GROUP_BOARD_AI, GROUP_TICKETS]),
    ("board_ai_duplicate", &[GROUP_BOARD_AI, GROUP_TICKETS]),
    ("board_ai_criteria", &[GROUP_BOARD_AI, GROUP_TICKETS]),
    ("board_ai_start", &[GROUP_BOARD_AI, GROUP_RUNS]),
    ("board_ai_answer", &[GROUP_BOARD_AI, GROUP_TICKETS]),
    ("board_ai_restart", &[GROUP_BOARD_AI, GROUP_RUNS]),
    (TICKET_CREATED, &[GROUP_TICKETS]),
    (TICKET_CHANGED, &[GROUP_TICKETS]),
    (TICKET_DELETED, &[GROUP_TICKETS]),
    (PAGE_CREATED, &[GROUP_TICKETS]),
    (PAGE_CHANGED, &[GROUP_TICKETS]),
    (PAGE_DELETED, &[GROUP_TICKETS]),
    (GUARD_REFUSED, &[GROUP_RUNS]),
];

/// The actions a value of the "What" filter means: the group of that name, or else the value itself.
pub fn actions_of(value: &str) -> Vec<String> {
    let group: Vec<String> =
        ACTIONS.iter().filter(|(_, groups)| groups.contains(&value)).map(|(name, _)| (*name).to_string()).collect();
    if group.is_empty() { vec![value.to_string()] } else { group }
}

/// What `record` takes besides the project, the action and the result.
#[derive(Default, Clone)]
pub struct Entry {
    /// The AI member (team) it is about.
    pub member_id: Option<String>,
    /// The member's name as it was when the entry was written.
    pub member_name: String,
    /// The person the AI acted for.
    pub on_behalf_of: Option<String>,
    /// The run it belongs to.
    pub run_id: Option<String>,
    /// What the entry is about (a ticket id, a page).
    pub target: Option<String>,
    /// What the entry records, as a JSON object.
    pub detail: Map<String, Value>,
}

/// How often a writer tries again when the number it read is taken by another one.
const TRIES: u32 = 20;
/// A writer gives up after this long, so that the action it writes down is not held up for ever.
const GIVE_UP: Duration = Duration::from_secs(10);

/// Append an entry in its own session, so it is kept even when the action itself fails.
///
/// The action the entry is about never stops for it: an entry that cannot be written after 20 tries is `None`, and the
/// reason is in the server's log.
pub async fn record(project_id: &str, action: &str, result: &str, entry: Entry) -> Option<ai_audit::Model> {
    if cfg!(debug_assertions) && !ACTIONS.iter().any(|(name, _)| *name == action) {
        tracing::error!("The log entry was not written: '{action}' is not in kb_ai::audit::ACTIONS");
        return None;
    }
    let draft = draft_of(project_id, action, result, entry);
    let run = draft.run_id.clone().unwrap_or_else(|| "none".to_string());
    // one limit for the wait for the other writers of this process and for the tries
    let why = match tokio::time::timeout(GIVE_UP, write_after_the_others(draft)).await {
        Ok(Ok(stored)) => return Some(stored),
        Ok(Err(why)) => why.to_string(),
        Err(_) => format!("the log was busy for {} seconds", GIVE_UP.as_secs()),
    };
    tracing::error!("The log entry '{action}' of run {run} was not written: {why}");
    None
}

async fn write_after_the_others(draft: ai_audit::Model) -> Result<ai_audit::Model, DbErr> {
    let _guard = LOCK.lock().await;
    let mut attempt = 1;
    loop {
        match append(draft.clone()).await {
            Err(why) if attempt < TRIES && passes(&why) => {
                tokio::time::sleep(Duration::from_millis(u64::from(attempt) * 5)).await;
                attempt += 1;
            }
            done => return done,
        }
    }
}

/// Whether another try may work: the number was taken, or the database was busy with another writer.
fn passes(why: &DbErr) -> bool {
    let said = why.to_string().to_lowercase();
    matches!(why.sql_err(), Some(SqlErr::UniqueConstraintViolation(_)))
        || ["locked", "busy", "deadlock", "could not serialize", "lock wait timeout"].iter().any(|s| said.contains(s))
}

fn draft_of(project_id: &str, action: &str, result: &str, entry: Entry) -> ai_audit::Model {
    let mut detail = entry.detail;
    if let Some(via) = activity::current_origin().filter(|v| !v.is_empty()) {
        if !detail.contains_key("via") {
            detail.insert("via".into(), json!(via));
        }
    }
    let detail = pyjson::dumps(&redact_obj(&Value::Object(detail)));
    ai_audit::Model {
        id: time::prefixed_id("aud_", 10),
        seq: 0,
        project_id: project_id.to_string(),
        member_id: entry.member_id,
        member_name: entry.member_name,
        on_behalf_of: entry.on_behalf_of,
        run_id: entry.run_id,
        action: action.to_string(),
        target: entry.target,
        result: result.to_string(),
        content_hash: Some(content_digest(&detail)),
        detail,
        created_at: time::now_iso(),
        reverted_at: None,
        reverted_by: None,
        prev_hash: String::new(),
        hash: String::new(),
        emptied_at: None,
    }
}

/// One try: lock the state row, read the end of the chain, write the entry after it.
async fn append(mut draft: ai_audit::Model) -> Result<ai_audit::Model, DbErr> {
    let session = database::session();
    let state = lock_state(&session).await?;
    let last = ai_audit::Entity::find().order_by_desc(ai_audit::Column::Seq).limit(1).one(&session).await?;
    // the stored end counts when it is further on: a deleted last entry then stays a gap the check sees
    let (seq, prev_hash) = match last {
        Some(last) if last.seq > state.last_seq => (last.seq, last.hash),
        _ => (state.last_seq, state.last_hash.clone()),
    };
    draft.seq = seq + 1;
    draft.prev_hash = prev_hash;
    draft.hash = digest(&draft.prev_hash, &draft);
    let stored = ai_audit::ActiveModel::from(draft).reset_all().insert(&session).await?;
    let mut row = kb_db::edit(state);
    row.last_seq = Set(stored.seq);
    row.last_hash = Set(stored.hash.clone());
    row.update(&session).await?;
    session.commit().await?;
    Ok(stored)
}

/// The state row, locked until `session` commits; made when it is not there yet.
///
/// # Errors
///
/// When the database fails.
pub async fn lock_state(session: &Session) -> Result<ai_audit_state::Model, DbErr> {
    if let Some(state) = session.read_for_edit::<ai_audit_state::Entity, _>(ai_audit_state::ROW_ID).await? {
        return Ok(state);
    }
    ai_audit_state::new().insert(session).await?;
    session.commit().await?;
    session
        .read_for_edit::<ai_audit_state::Entity, _>(ai_audit_state::ROW_ID)
        .await?
        .ok_or_else(|| DbErr::RecordNotFound("ai_audit_state".to_string()))
}

/// Marks the entry that wrote down a change of Board AI as taken back. `reverted_at` is not part of the chain's
/// hash, so this leaves the chain whole.
///
/// # Errors
///
/// When the database fails.
pub async fn mark_reverted(
    project_id: &str,
    action: &str,
    target: &str,
    action_id: &str,
    by: &str,
) -> Result<(), DbErr> {
    let session = database::session();
    let entry = ai_audit::Entity::find()
        .filter(ai_audit::Column::ProjectId.eq(project_id))
        .filter(ai_audit::Column::Action.eq(action))
        .filter(ai_audit::Column::Target.eq(target))
        .filter(ai_audit::Column::Result.is_in(["done", "approved"]))
        .filter(ai_audit::Column::RevertedAt.is_null())
        .filter(ai_audit::Column::Detail.contains(format!("\"{action_id}\"")))
        .one(&session)
        .await?;
    let Some(entry) = entry else { return Ok(()) };
    let mut row = kb_db::edit(entry);
    row.reverted_at = Set(Some(time::now_iso()));
    row.reverted_by = Set(Some(by.to_string()));
    row.update(&session).await?;
    session.commit().await
}

/// An audit entry for the API.
pub fn to_dict(entry: &ai_audit::Model) -> Map<String, Value> {
    let detail = serde_json::from_str::<Value>(if entry.detail.is_empty() { "{}" } else { &entry.detail })
        .unwrap_or_else(|_| Value::Object(Map::new()));
    let mut out = Map::new();
    out.insert("id".into(), json!(entry.id));
    out.insert("seq".into(), json!(entry.seq));
    out.insert("project_id".into(), json!(entry.project_id));
    out.insert("member_id".into(), json!(entry.member_id));
    out.insert("member_name".into(), json!(entry.member_name));
    out.insert("on_behalf_of".into(), json!(entry.on_behalf_of));
    out.insert("run_id".into(), json!(entry.run_id));
    out.insert("action".into(), json!(entry.action));
    out.insert("target".into(), json!(entry.target));
    out.insert("result".into(), json!(entry.result));
    out.insert("detail".into(), detail);
    out.insert("created_at".into(), json!(entry.created_at));
    out.insert("reverted_at".into(), json!(entry.reverted_at));
    out.insert("reverted_by".into(), json!(entry.reverted_by));
    // only of an entry whose text is gone, so every other entry keeps the shape it had
    if let Some(at) = &entry.emptied_at {
        out.insert("emptied_at".into(), json!(at));
    }
    out
}

/// The filters of `list_entries` and `count_results`.
#[derive(Default, Clone)]
pub struct Filters {
    /// The AI member (team) it is about.
    pub member_id: Option<String>,
    /// How it ended (`allowed`, `blocked`, `denied`...).
    pub result: Option<String>,
    /// The run it belongs to.
    pub run_id: Option<String>,
    /// The exact target (a ticket key), as it is stored.
    pub target: Option<String>,
    /// Only what Board AI did.
    pub board_ai: bool,
    /// Text a target contains (upper-cased, no escaping of `%` and `_`).
    pub q: Option<String>,
    /// Only these actions.
    pub actions: Vec<String>,
    /// UTC ISO time
    pub since: Option<String>,
    /// UTC ISO time, exclusive
    pub until: Option<String>,
    /// The person the AI acted for.
    pub on_behalf_of: Option<String>,
}

pub(crate) fn filtered(mut stmt: Select<ai_audit::Entity>, f: &Filters) -> Select<ai_audit::Entity> {
    let some = |v: &Option<String>| v.clone().filter(|s| !s.is_empty());
    if let Some(v) = some(&f.member_id) {
        stmt = stmt.filter(ai_audit::Column::MemberId.eq(v));
    }
    if let Some(v) = some(&f.on_behalf_of) {
        stmt = stmt.filter(ai_audit::Column::OnBehalfOf.eq(v));
    }
    if let Some(v) = some(&f.result) {
        stmt = stmt.filter(ai_audit::Column::Result.eq(v));
    }
    if let Some(v) = some(&f.run_id) {
        stmt = stmt.filter(ai_audit::Column::RunId.eq(v));
    }
    if let Some(v) = some(&f.target) {
        stmt = stmt.filter(ai_audit::Column::Target.eq(v));
    }
    if f.board_ai {
        stmt = stmt.filter(ai_audit::Column::MemberName.eq("Board AI")).filter(ai_audit::Column::MemberId.is_null());
    }
    if let Some(q) = some(&f.q) {
        // `contains` of SQLAlchemy: LIKE '%' || q || '%', with no escaping of % and _
        let pattern = format!("%{}%", pytext::strip(&q).to_uppercase());
        stmt = stmt.filter(Expr::col(ai_audit::Column::Target).like(pattern));
    }
    if !f.actions.is_empty() {
        stmt = stmt.filter(ai_audit::Column::Action.is_in(f.actions.clone()));
    }
    if let Some(v) = some(&f.since) {
        stmt = stmt.filter(ai_audit::Column::CreatedAt.gte(v));
    }
    if let Some(v) = some(&f.until) {
        stmt = stmt.filter(ai_audit::Column::CreatedAt.lt(v));
    }
    stmt
}

/// Newest first, with optional filters (`since` / `until` are UTC ISO times; `until` is exclusive).
pub async fn list_entries(
    session: &Session,
    project_id: &str,
    filters: &Filters,
    limit: i64,
    before_seq: Option<i64>,
) -> Result<Vec<ai_audit::Model>, DbErr> {
    let mut stmt = filtered(ai_audit::Entity::find().filter(ai_audit::Column::ProjectId.eq(project_id)), filters);
    if let Some(before) = before_seq.filter(|b| *b != 0) {
        stmt = stmt.filter(ai_audit::Column::Seq.lt(before));
    }
    stmt.order_by_desc(ai_audit::Column::Seq).limit(limit.clamp(1, 500) as u64).all(session).await
}

/// Entries per result under every filter but the result itself (the counters beside the filter chips).
pub async fn count_results(
    session: &Session,
    project_id: &str,
    filters: &Filters,
) -> Result<Map<String, Value>, DbErr> {
    let mut f = filters.clone();
    f.result = None;
    let stmt = filtered(ai_audit::Entity::find().filter(ai_audit::Column::ProjectId.eq(project_id)), &f);
    let rows: Vec<(String, i64)> = stmt
        .select_only()
        .column(ai_audit::Column::Result)
        .column_as(Expr::col(ai_audit::Column::Id).count(), "n")
        .group_by(ai_audit::Column::Result)
        .order_by_asc(ai_audit::Column::Result)
        .into_tuple()
        .all(session)
        .await?;
    Ok(rows.into_iter().map(|(r, n)| (r, json!(n))).collect())
}

/// How many secrets were masked in the entry before it was saved (the ••••• placeholders).
pub fn redaction_count(entry: &ai_audit::Model) -> usize {
    entry.detail.matches("••••").count()
}

/// `round(x, 4)` as Python rounds a float: the nearest value of the exact number, ties to even.
pub fn round4(x: f64) -> f64 {
    format!("{x:.4}").parse().unwrap_or(x)
}

/// Entries with the run number and cost columns (E1) and the chips the drawer needs.
pub async fn enrich(session: &Session, rows: &[ai_audit::Model]) -> Result<Vec<Map<String, Value>>, DbErr> {
    let mut ids: Vec<String> = Vec::new();
    for e in rows {
        if let Some(id) = e.run_id.as_ref().filter(|r| !r.is_empty()) {
            if !ids.contains(id) {
                ids.push(id.clone());
            }
        }
    }
    let runs: HashMap<String, ai_run::Model> = if ids.is_empty() {
        HashMap::new()
    } else {
        ai_run::Entity::find()
            .filter(ai_run::Column::Id.is_in(ids))
            .all(session)
            .await?
            .into_iter()
            .map(|r| (r.id.clone(), r))
            .collect()
    };
    let mut out = Vec::new();
    for e in rows {
        let mut d = to_dict(e);
        let run = runs.get(e.run_id.as_deref().unwrap_or(""));
        d.insert("run_number".into(), json!(run.map(|r| r.number)));
        d.insert("run_cost".into(), run.filter(|r| r.metered).map_or(Value::Null, |r| json!(round4(r.cost_usd.get()))));
        d.insert("redactions".into(), json!(redaction_count(e)));
        out.push(d);
    }
    Ok(out)
}

/// `_TRIGGER_TEXT`
pub fn trigger_text(trigger: &str) -> &'static str {
    match trigger {
        "assign" => "{by} assigned {ticket}",
        "run_button" => "{by} started a run on {ticket}",
        "message" => "{by} sent a message to the team on {ticket}",
        "docs_threads" => "{by} sent Docs comment threads to the team on {ticket}",
        "ai_message" => "{by} sent a note to the team on {ticket}",
        "ci_red" => "The board sent the red CI of {ticket} to its team",
        "review_comments" => "The board sent the review comments of {ticket} to its team",
        "ask" => "{by} asked a question on {ticket}",
        "retry" => "{by} retried the run on {ticket}",
        "request_changes" => "{by} requested changes on {ticket}",
        "answer" => "{by} answered the AI on {ticket}",
        "schedule" => "A schedule started a run on {ticket}",
        "release" => "The board started the next ticket of the release, {ticket}",
        "release_ask" => "The board asked what the next try on {ticket} does differently",
        _ => "{by} started run #{n} on {ticket}",
    }
}

/// Why it did this: the prompt-source trace of an entry (E1). Each step has a trust label.
pub async fn trace(session: &Session, entry: &ai_audit::Model) -> Result<Vec<Value>, DbErr> {
    let detail = match loads_json(Some(&entry.detail), None) {
        Value::Object(map) => map,
        _ => Map::new(),
    };
    let mut steps: Vec<Value> = Vec::new();
    let run = match entry.run_id.as_deref().filter(|r| !r.is_empty()) {
        Some(id) => ai_run::Entity::find_by_id(id).one(session).await?,
        None => None,
    };
    if let Some(run) = run {
        let ticket = run.ticket_id.clone().unwrap_or_else(|| "None".to_string());
        let text = trigger_text(&run.trigger)
            .replace("{by}", &run.started_by)
            .replace("{ticket}", &ticket)
            .replace("{n}", &run.number.to_string());
        steps.push(json!({"text": text, "trust": "trusted"}));
        steps.push(json!({"text": format!("Run #{} read the {} description", run.number, ticket), "trust": "trusted"}));
    }
    if let Some(Value::Object(source)) = detail.get("source") {
        if source.get("comment_id").is_some_and(pyjson::truthy) {
            let author =
                source.get("author").filter(|a| pyjson::truthy(a)).map_or("unknown author".to_string(), pyjson::py_str);
            steps.push(json!({"text": format!("It also read a flagged comment ({author})"), "trust": "untrusted"}));
        }
    }
    let tool = detail.get("tool").filter(|t| pyjson::truthy(t));
    let called = match tool {
        Some(tool) => {
            format!("Called {}.{}", pyjson::py_str(tool), detail.get("op").map_or("None".to_string(), pyjson::py_str))
        }
        None => entry.action.clone(),
    };
    let label = match entry.result.as_str() {
        "approved" | "needs_approval" => "Approval",
        "blocked" => "Blocked",
        "denied" => "Denied",
        _ => "Allowed",
    };
    steps.push(json!({"text": called, "trust": null, "chip": label}));
    Ok(steps)
}

/// `json.loads` that falls back to `default` (an empty dict unless given): text that is not JSON, empty text and
/// `null` all give the default.
pub fn loads_json(value: Option<&str>, default: Option<Value>) -> Value {
    let parsed = value.filter(|v| !v.is_empty()).and_then(|v| serde_json::from_str::<Value>(v).ok());
    match parsed {
        Some(v) if !Value::is_null(&v) => v,
        _ => default.unwrap_or_else(|| Value::Object(Map::new())),
    }
}
