//! Keeps what a round found in `ai_insight`: found again is updated, gone is resolved, snoozed and dismissed stay.
//! A finding is the same one when its kind and its subject (ticket, member or question) are, whatever its title says.

use std::collections::{HashMap, HashSet};

use kb_ai::store::{loads, now_iso};
use kb_base::pyjson;
use kb_db::Session;
use kb_db::entities::ai_insight;
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ActiveModelTrait, ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use serde_json::{Map, Value, json};
use sha1::{Digest, Sha1};

use super::rules::Finding;

/// How much higher a dismissed finding has to score before it comes back.
const WORSE_BY: f64 = 10.0;
/// What a later step keeps on a row and a look must not take away.
const KEPT: [&str; 3] = ["group", "order", "dismissed_score"];

/// What a round changed.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Changes {
    /// Findings that were not open before.
    pub new: i32,
    /// Findings that are gone.
    pub resolved: i32,
}

/// The tickets of the project, as far as keeping findings needs them.
#[derive(Debug, Default)]
pub struct Tickets {
    /// Every ticket there is.
    pub all: HashSet<String>,
    /// Those that are neither done nor dropped.
    pub open: HashSet<String>,
}

fn data_of(row: &ai_insight::Model) -> Map<String, Value> {
    match loads(Some(&row.data), json!({})) {
        Value::Object(data) => data,
        _ => Map::new(),
    }
}

/// What a stored row is about: its ticket, or the member or question it names.
fn subject_of(row: &ai_insight::Model) -> String {
    if let Some(ticket) = row.ticket_id.as_deref().filter(|t| !t.is_empty()) {
        return ticket.to_string();
    }
    let data = data_of(row);
    let named = data.get("member").or_else(|| data.get("question")).and_then(Value::as_str);
    named.map_or_else(|| row.id.clone(), str::to_string)
}

fn key_of(kind: &str, subject: &str) -> String {
    let digest = Sha1::digest(format!("{kind}\0{subject}").as_bytes());
    digest.iter().take(8).map(|b| format!("{b:02x}")).collect()
}

/// Whether the AI added the row: a look leaves it alone.
pub fn by_ai(row: &ai_insight::Model) -> bool {
    data_of(row).get("by").and_then(Value::as_str) == Some("ai")
}

async fn resolve(session: &Session, row: ai_insight::Model) -> Result<(), DbErr> {
    let mut changed = kb_db::edit(row);
    changed.state = Set("resolved".to_string());
    changed.updated_at = Set(now_iso());
    changed.update(session).await?;
    Ok(())
}

async fn insert(session: &Session, project_id: &str, found: &Finding) -> Result<(), DbErr> {
    let mut row = ai_insight::new();
    row.project_id = Set(project_id.to_string());
    row.kind = Set(found.kind.to_string());
    row.key = Set(key_of(found.kind, &found.subject));
    row.ticket_id = Set(found.ticket_id.clone());
    row.title = Set(found.title.clone());
    row.detail = Set(found.detail.clone());
    row.data = Set(pyjson::dumps(&Value::Object(found.data.clone())));
    row.score = Set(found.score.into());
    row.insert(session).await?;
    Ok(())
}

/// Brings a stored row up to date with what was found again. Returns whether it came back (resolved before, or
/// dismissed and now worse).
async fn refresh(
    session: &Session,
    row: ai_insight::Model,
    found: &Finding,
    return_if_worse: bool,
) -> Result<bool, DbErr> {
    let before = data_of(&row);
    let score: f64 = row.score.into();
    let mut data = found.data.clone();
    for key in KEPT {
        if let Some(value) = before.get(key) {
            data.insert(key.into(), value.clone());
        }
    }
    let baseline = before.get("dismissed_score").and_then(Value::as_f64).unwrap_or(score);
    let worse = row.state == "dismissed" && return_if_worse && found.score >= baseline + WORSE_BY;
    let back = worse || row.state == "resolved";
    if row.state == "dismissed" {
        // a row dismissed before the score was noted is measured from the score it had then
        data.insert("dismissed_score".into(), json!(baseline));
    }
    if back {
        data.remove("dismissed_score");
    }
    let data = Value::Object(data);
    let same = !back
        && row.title == found.title
        && row.detail == found.detail
        && score == found.score
        && loads(Some(&row.data), json!({})) == data;
    if same {
        return Ok(false);
    }
    let mut changed = kb_db::edit(row);
    changed.title = Set(found.title.clone());
    changed.detail = Set(found.detail.clone());
    changed.data = Set(pyjson::dumps(&data));
    changed.score = Set(found.score.into());
    changed.updated_at = Set(now_iso());
    if back {
        changed.state = Set("open".to_string());
        changed.seen = Set(false);
        changed.snoozed_until = Set(None);
    }
    changed.update(session).await?;
    Ok(back)
}

/// Stores what was found. `keep_ai`: leave the findings the AI added open (a look, or a full round whose AI part
/// will speak for them); they still go when their ticket does. The caller commits.
pub async fn apply(
    session: &Session,
    project_id: &str,
    findings: &[Finding],
    tickets: &Tickets,
    return_if_worse: bool,
    keep_ai: bool,
) -> Result<Changes, DbErr> {
    let rows = ai_insight::Entity::find()
        .filter(ai_insight::Column::ProjectId.eq(project_id))
        .order_by_desc(ai_insight::Column::UpdatedAt)
        .all(session)
        .await?;
    // the newest row of each kind and subject stands for it
    let mut known: HashMap<(String, String), ai_insight::Model> = HashMap::new();
    let mut others: Vec<ai_insight::Model> = Vec::new();
    for row in rows {
        match known.entry((row.kind.clone(), subject_of(&row))) {
            std::collections::hash_map::Entry::Vacant(slot) => {
                slot.insert(row);
            }
            std::collections::hash_map::Entry::Occupied(_) => others.push(row),
        }
    }
    let mut changes = Changes::default();
    for found in findings {
        match known.remove(&(found.kind.to_string(), found.subject.clone())) {
            None => {
                insert(session, project_id, found).await?;
                changes.new += 1;
            }
            Some(row) => changes.new += i32::from(refresh(session, row, found, return_if_worse).await?),
        }
    }
    for row in known.into_values().chain(others) {
        let ticket = row.ticket_id.as_deref().filter(|t| !t.is_empty());
        let deleted = ticket.is_some_and(|t| !tickets.all.contains(t));
        let closed = ticket.is_some_and(|t| !tickets.open.contains(t));
        let gone = match row.state.as_str() {
            "open" => closed || !(keep_ai && by_ai(&row)),
            "resolved" => false,
            // snoozed and dismissed stay, but not for a ticket that is not there
            _ => deleted,
        };
        if gone {
            changes.resolved += i32::from(row.state == "open");
            resolve(session, row).await?;
        }
    }
    Ok(changes)
}

/// Adds what the AI saw beyond the rules (`data.by` = `ai`) and resolves what it added before and no longer says.
/// The caller commits.
pub async fn apply_ai(session: &Session, project_id: &str, added: &[Finding]) -> Result<Changes, DbErr> {
    let rows = ai_insight::Entity::find().filter(ai_insight::Column::ProjectId.eq(project_id)).all(session).await?;
    let mut known: HashMap<(String, String), ai_insight::Model> = HashMap::new();
    for row in rows {
        known.insert((row.kind.clone(), subject_of(&row)), row);
    }
    let mut changes = Changes::default();
    for found in added {
        match known.remove(&(found.kind.to_string(), found.subject.clone())) {
            None => {
                insert(session, project_id, found).await?;
                changes.new += 1;
            }
            // what the rules found is theirs
            Some(row) if row.state != "resolved" && !by_ai(&row) => {}
            Some(row) => changes.new += i32::from(refresh(session, row, found, true).await?),
        }
    }
    for row in known.into_values() {
        if row.state == "open" && by_ai(&row) {
            changes.resolved += 1;
            resolve(session, row).await?;
        }
    }
    Ok(changes)
}

/// Keeps the order and the groups the AI gave, by finding id, and takes them from the findings it did not name. The
/// caller commits.
pub async fn arrange(
    session: &Session,
    project_id: &str,
    order: &[String],
    groups: &[Vec<String>],
) -> Result<(), DbErr> {
    let rows = ai_insight::Entity::find()
        .filter(ai_insight::Column::ProjectId.eq(project_id))
        .filter(ai_insight::Column::State.ne("resolved"))
        .all(session)
        .await?;
    for row in rows {
        let mut data = data_of(&row);
        let place = order.iter().position(|id| *id == row.id);
        let group = groups.iter().position(|members| members.len() > 1 && members.contains(&row.id));
        let before = data.clone();
        for (key, value) in [("order", place), ("group", group)] {
            match value {
                Some(value) => data.insert(key.into(), json!(value)),
                None => data.remove(key),
            };
        }
        if data != before {
            let mut changed = kb_db::edit(row);
            changed.data = Set(pyjson::dumps(&Value::Object(data)));
            changed.update(session).await?;
        }
    }
    Ok(())
}
