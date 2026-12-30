//! The Board health panel: the findings Board AI's rounds keep as `ai_insight` rows, the latest digest and the
//! rounds. "Check the board now" is a full round (`round`). Snooze, dismiss and restore are plain code. Acting on
//! an insight used to prepare a draft to apply; now the person asks the Board AI in the chat
//! (`services/assistant/health.py`, lines 1 to 272).

use std::collections::{HashMap, HashSet};

use chrono::Duration;
use kb_ai::store::{loads, now_iso, parse_iso};
use kb_base::{events, pyjson, time};
use kb_db::Session;
use kb_db::database;
use kb_db::entities::{ai_digest, ai_insight, ai_project_settings};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use serde_json::{Map, Value, json};

use super::errors::{AssistError, Error};
use super::round::{self, config};
use super::settings as svc_settings;

/// The kinds of finding the board keeps.
pub const KINDS: [&str; 9] =
    ["stuck", "wip", "chain", "unassigned", "at_risk", "priority", "ended", "question", "no_criteria"];
/// How many rounds the panel carries.
const ROUNDS: u64 = 20;

/// An insight as the API shows it.
pub fn insight_out(i: &ai_insight::Model) -> Value {
    json!({
        "id": i.id,
        "project_id": i.project_id,
        "kind": i.kind,
        "ticket_id": i.ticket_id,
        "title": i.title,
        "detail": i.detail,
        "data": loads(Some(&i.data), json!({})),
        "score": i.score,
        "state": i.state,
        "snoozed_until": i.snoozed_until,
        "seen": i.seen,
        "draft_id": null,
        "created_at": i.created_at,
        "updated_at": i.updated_at,
    })
}

/// `_when`: a stored time, or None when there is none or it cannot be read.
fn when(iso: Option<&str>) -> Option<chrono::DateTime<chrono::FixedOffset>> {
    parse_iso(iso)
}

/// `_rows`: the project's insights; a snooze that is over wakes its insight (open, unseen) on the way.
pub(crate) async fn rows(session: &Session, project_id: &str) -> Result<Vec<ai_insight::Model>, DbErr> {
    let stored = ai_insight::Entity::find().filter(ai_insight::Column::ProjectId.eq(project_id)).all(session).await?;
    let now = kb_base::time::now();
    let mut woke = false;
    let mut out = Vec::with_capacity(stored.len());
    for i in stored {
        // `(_when(i.snoozed_until) or now) <= now`: a time that cannot be read is over
        let over = when(i.snoozed_until.as_deref()).is_none_or(|until| until <= now);
        if i.state == "snoozed" && over {
            // one that slept past its reason does not wake
            let state = if round::store::is_gone(&i) { "resolved" } else { "open" };
            let mut row = kb_db::edit(i);
            row.state = Set(state.to_string());
            row.seen = Set(false);
            out.push(row.update(session).await?);
            woke = true;
        } else {
            out.push(i);
        }
    }
    if woke {
        session.commit().await?;
    }
    Ok(out)
}

/// `sorted(rows, key=lambda i: i.score, reverse=True)`: the strongest first, equal ones in the order they came.
fn strongest_first(mut rows: Vec<ai_insight::Model>) -> Vec<ai_insight::Model> {
    rows.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));
    rows
}

/// The open findings, the most urgent first: the strongest, of equal ones the older ticket. With `ai_order`, the
/// ones the AI read keep its order, and one it has not read goes before the first it outscores.
fn most_urgent(
    mut open: Vec<ai_insight::Model>,
    alive: &HashMap<String, (String, usize)>,
    ai_order: bool,
) -> Vec<ai_insight::Model> {
    let age = |i: &ai_insight::Model| i.ticket_id.as_deref().and_then(|t| alive.get(t)).map_or(usize::MAX, |t| t.1);
    open.sort_by(|a, b| f64::from(b.score).total_cmp(&f64::from(a.score)).then(age(a).cmp(&age(b))));
    if !ai_order {
        return open;
    }
    let place = |i: &ai_insight::Model| loads(Some(&i.data), json!({})).get("order").and_then(Value::as_u64);
    let (mut read, unread): (Vec<_>, Vec<_>) = open.into_iter().partition(|i| place(i).is_some());
    read.sort_by_key(|i| place(i));
    let mut out = Vec::with_capacity(read.len() + unread.len());
    let mut unread = unread.into_iter().peekable();
    for next in read {
        while let Some(urgent) = unread.next_if(|i| f64::from(i.score) > f64::from(next.score)) {
            out.push(urgent);
        }
        out.push(next);
    }
    out.extend(unread);
    out
}

/// Whether a round of this project would ask the AI now: not paused, not held back, and somebody to ask.
async fn asks_now(session: &Session, project_id: &str) -> Result<bool, DbErr> {
    let settings = ai_project_settings::Entity::find_by_id(project_id).one(session).await?;
    if settings.is_some_and(|s| s.paused_all) || round::ai::limited(project_id).await? {
        return Ok(false);
    }
    Ok(round::ai::nobody(project_id).await?.is_none())
}

/// The Board health panel: the latest digest, insights by state, the schedule, the unseen count.
pub async fn panel(session: &Session, project_id: &str) -> Result<Map<String, Value>, DbErr> {
    let row = svc_settings::get(session).await?;
    let stored = config::stored(session, project_id).await?;
    let cfg = config::Config::from_map(&stored);
    let member = svc_settings::first_team(session, project_id).await?.map(|(member, _profile)| member);
    let team_name = member.map_or_else(|| "Board AI".to_string(), |m| m.name);
    let alive = round::alive(session, project_id).await?;
    let mut rows = rows(session, project_id).await?;
    rows.retain(|i| round::shown(i, &alive));
    let open = rows.iter().filter(|i| i.state == "open").cloned().collect();
    let mut needs = most_urgent(open, &alive, cfg.ai);
    let found_total = needs.len();
    needs.truncate(usize::try_from(cfg.max_insights).unwrap_or(0));
    let dg = ai_digest::Entity::find()
        .filter(ai_digest::Column::ProjectId.eq(project_id))
        .order_by_desc(ai_digest::Column::CreatedAt)
        .one(session)
        .await?;
    let digest = match dg {
        Some(dg) => {
            let mut digest = Map::new();
            digest.insert("id".into(), json!(dg.id));
            digest.insert("day".into(), json!(dg.day));
            digest.insert("created_at".into(), json!(dg.created_at));
            digest.insert("cost".into(), json!(dg.cost));
            digest.insert("tokens".into(), json!(dg.tokens));
            if let Value::Object(summary) = loads(Some(&dg.summary), json!({})) {
                digest.extend(summary);
            }
            Value::Object(digest)
        }
        None => Value::Null,
    };
    let of_state = |state: &str| -> Vec<Value> { rows.iter().filter(|i| i.state == state).map(insight_out).collect() };
    let mut listed = round::list(session, project_id, ROUNDS).await?;
    // a weekend of looks pushes the last full round out of the newest ones, and the panel speaks of it
    if listed.iter().all(|r| r.kind != "full")
        && let Some(full) = round::last_full(session, project_id).await?
    {
        listed.push(full);
    }
    // why nobody could be asked, in words, for the note on the panel
    let last_full = listed.iter().find(|r| r.kind == "full" && r.ended_at.is_some());
    let not_ready = last_full.is_some_and(|r| r.ai == "not_ready");
    let nobody = if not_ready { round::ai::nobody(project_id).await? } else { None };
    // the panel says before a press that it costs something whenever it would, also when the last round found
    // nobody to ask and somebody has signed in since
    let uses_plan = cfg.on && cfg.ai && asks_now(session, project_id).await?;
    let paused = ai_project_settings::Entity::find_by_id(project_id).one(session).await?.is_some_and(|s| s.paused_all);
    let rounds: Vec<Value> = listed.iter().map(round::round_out).collect();
    let (next_look, next_full) = round::next_times(session, project_id).await?;
    let mut out = Map::new();
    out.insert("digest".into(), digest);
    out.insert("needs_action".into(), Value::Array(needs.iter().map(insight_out).collect()));
    out.insert("snoozed".into(), Value::Array(of_state("snoozed")));
    out.insert("dismissed".into(), Value::Array(of_state("dismissed")));
    out.insert("unseen".into(), json!(needs.iter().filter(|i| !i.seen).count()));
    out.insert("drafts".into(), json!([]));
    out.insert("schedule".into(), Value::Object(config::shown(&stored)));
    out.insert("rounds".into(), Value::Array(rounds));
    out.insert("next_look".into(), next_look);
    out.insert("next_full".into(), next_full);
    out.insert("board_ai".into(), json!(team_name));
    out.insert("enabled".into(), svc_settings::features(&row).get("health").cloned().unwrap_or(json!(true)));
    if found_total > needs.len() {
        out.insert("found_total".into(), json!(found_total));
    }
    if uses_plan {
        out.insert("uses_plan".into(), json!(true));
    }
    if paused {
        out.insert("paused".into(), json!(true));
    }
    if let Some(nobody) = nobody {
        out.insert("not_ready".into(), json!({"why": nobody.why, "account": nobody.account}));
    }
    Ok(out)
}

/// `text.capitalize()`.
fn capitalize(text: &str) -> String {
    let mut chars = text.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars.flat_map(char::to_lowercase)).collect(),
        None => String::new(),
    }
}

/// Insight chips for board cards: the strongest open insight of each ticket.
pub async fn chips(session: &Session, project_id: &str) -> Result<Vec<Value>, DbErr> {
    let mut seen: HashSet<String> = HashSet::new();
    let mut out: Vec<Value> = Vec::new();
    let alive = round::alive(session, project_id).await?;
    for i in strongest_first(rows(session, project_id).await?) {
        let Some(ticket_id) = i.ticket_id.clone().filter(|t| !t.is_empty()) else { continue };
        if i.state != "open" || seen.contains(&ticket_id) || !alive.contains_key(&ticket_id) {
            continue;
        }
        let data = loads(Some(&i.data), json!({}));
        let chip = data.get("chip").filter(|c| pyjson::truthy(c)).cloned();
        let why = data.get("why").filter(|w| pyjson::truthy(w)).cloned().unwrap_or_else(|| json!(i.title));
        out.push(json!({
            "ticket_id": ticket_id,
            "label": chip.unwrap_or_else(|| json!(capitalize(&i.kind.replace('_', " ")))),
            "why": why,
            "insight_id": i.id,
            "kind": i.kind,
        }));
        seen.insert(ticket_id);
    }
    Ok(out)
}

/// "Check the board now": a full round, then the panel.
pub async fn check(project_id: &str, by: &str) -> Result<Map<String, Value>, Error> {
    {
        let session = database::session();
        if !svc_settings::feature_on(&session, "health").await? {
            return Err(AssistError::new("feature_off", "Board health is off in Settings › AI.").into());
        }
    }
    round::check_now(project_id, by).await?;
    Ok(panel(&database::session(), project_id).await?)
}

/// Snooze, dismiss or restore an insight (`hours`: how long a snooze lasts; Python's default is 24).
pub async fn set_state(session: &Session, insight_id: &str, action: &str, hours: i64) -> Result<Value, Error> {
    let Some(i) = ai_insight::Entity::find_by_id(insight_id).one(session).await? else {
        return Err(AssistError::new("not_found", "Insight not found.").into());
    };
    let mut row = kb_db::edit(i);
    match action {
        "snooze" => {
            row.state = Set("snoozed".to_string());
            row.snoozed_until = Set(Some(time::iso(&(kb_base::time::now() + Duration::hours(hours.max(1))))));
        }
        "dismiss" => {
            // the score it had: it comes back only when it is worse than this
            let mut data = loads(Some(row.data.as_ref()), json!({}));
            if let Value::Object(data) = &mut data {
                data.insert("dismissed_score".into(), json!(f64::from(*row.score.as_ref())));
            }
            row.data = Set(pyjson::dumps(&data));
            row.state = Set("dismissed".to_string());
        }
        "restore" => {
            let mut data = loads(Some(row.data.as_ref()), json!({}));
            if let Value::Object(data) = &mut data {
                data.remove(round::store::GONE);
            }
            row.data = Set(pyjson::dumps(&data));
            row.state = Set("open".to_string());
            row.snoozed_until = Set(None);
        }
        "act" => {
            return Err(
                AssistError::new("gone", "Drafts are gone in AI v2: ask the Board AI in the chat to do this.").into()
            );
        }
        _ => return Err(AssistError::new("invalid", "Unknown action.").into()),
    }
    row.updated_at = Set(now_iso());
    let i = row.update(session).await?;
    session.commit().await?;
    events::publish(events::INVALIDATE, &[]).await;
    Ok(insight_out(&i))
}

/// Snooze every open insight. Returns how many.
pub async fn snooze_all(session: &Session, project_id: &str, hours: i64) -> Result<usize, DbErr> {
    let rows = ai_insight::Entity::find()
        .filter(ai_insight::Column::ProjectId.eq(project_id))
        .filter(ai_insight::Column::State.eq("open"))
        .all(session)
        .await?;
    let until = time::iso(&(kb_base::time::now() + Duration::hours(hours)));
    let count = rows.len();
    for i in rows {
        let mut row = kb_db::edit(i);
        row.state = Set("snoozed".to_string());
        row.snoozed_until = Set(Some(until.clone()));
        row.update(session).await?;
    }
    session.commit().await?;
    events::publish(events::INVALIDATE, &[]).await;
    Ok(count)
}

/// The panel was opened: nothing is unseen any more.
pub async fn mark_seen(session: &Session, project_id: &str) -> Result<(), DbErr> {
    let rows = ai_insight::Entity::find()
        .filter(ai_insight::Column::ProjectId.eq(project_id))
        .filter(ai_insight::Column::Seen.eq(false))
        .all(session)
        .await?;
    for i in rows {
        let mut row = kb_db::edit(i);
        row.seen = Set(true);
        row.update(session).await?;
    }
    session.commit().await
}
