//! `services/idea_space.py`, lines 786-953: evidence for assumptions, tickets that test them, and what a test showed.

use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use kb_base::pytext;
use kb_board::tickets::{NewTicket, insert_ticket};
use kb_db::Session;
use kb_db::entities::{idea_assumption, idea_evidence, idea_ticket, ticket};
use kb_db::requests::{self, Claim, RequestKey};
use kb_db::sea_orm::{ActiveModelTrait, ActiveValue::Set, EntityTrait, ModelTrait};
use serde_json::{Map, Value, json};

use super::{get_for_edit, get_or_raise, now, save};
use crate::error::{Error, rule_error, value_error};
use crate::idea_tickets::{add_trail, assumption_meta, find_assumption, update_assumption_status};
use crate::model::{EVIDENCE_KINDS, Idea};
use kb_db::save_model;

/// How the activity entry of the answer "Not sure yet" starts.
const UNSURE_LABEL: &str = "Not sure yet about ";

/// `text[:n]` by characters.
fn head(text: &str, n: usize) -> String {
    text.chars().take(n).collect()
}

/// What makes two pieces of evidence the same one: a drawing is told by its id (`sk_0123abcd`), however the line that
/// shows it was titled; anything else by its reference.
fn evidence_key<'a>(kind: &'a str, reference: &'a str) -> (&'a str, &'a str) {
    if kind != "sketch" && kind != "diagram" {
        return (kind, reference);
    }
    let id = ["sk_", "dg_", "cv_"].iter().find_map(|prefix| {
        reference.match_indices(prefix).find_map(|(at, _)| {
            let id = reference.get(at..at + 11)?;
            id[3..].bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')).then_some(id)
        })
    });
    (kind, id.unwrap_or(reference))
}

/// A piece removed a moment ago, for the Undo of it.
struct Removed {
    when: Instant,
    by: Option<String>,
    assumption: String,
    kind: String,
    key: String,
    title: String,
    created: (Option<String>, String),
}

static REMOVED: Mutex<Vec<Removed>> = Mutex::new(Vec::new());
/// Longer than the toast that offers Undo stays.
const UNDO_FOR: Duration = Duration::from_secs(60);

fn removed() -> MutexGuard<'static, Vec<Removed>> {
    let mut list = REMOVED.lock().unwrap_or_else(PoisonError::into_inner);
    list.retain(|r| r.when.elapsed() < UNDO_FOR);
    list
}

fn remember_removed(assumption: &str, found: &idea_evidence::Model, by: Option<&str>) {
    let (kind, key) = evidence_key(&found.kind, &found.r#ref);
    removed().push(Removed {
        when: Instant::now(),
        by: by.map(str::to_string),
        assumption: assumption.to_string(),
        kind: kind.to_string(),
        key: key.to_string(),
        title: found.title.clone(),
        created: (found.created_by.clone(), found.created_at.clone()),
    });
}

/// Who added the piece and when, if `by` removed it from this assumption a moment ago.
fn take_removed(
    assumption: &str,
    (kind, key): (&str, &str),
    title: &str,
    by: Option<&str>,
) -> Option<(Option<String>, String)> {
    let mut list = removed();
    let at = list.iter().rposition(|r| {
        // with another title it is another piece, added now by who adds it
        r.assumption == assumption && r.kind == kind && r.key == key && r.title == title && r.by.as_deref() == by
    })?;
    Some(list.remove(at).created)
}

/// Attach a piece of evidence (comment, file, link, ticket, sketch, diagram or note) to assumptions.
///
/// One piece of evidence can support many assumptions: pass several ids. An assumption that already has the piece (the
/// same kind and `reference`, or the same drawing) keeps the one it has; when all of them have it, nothing is written.
pub async fn add_evidence(
    session: &Session,
    idea_id: &str,
    assumption_ids: &[String],
    kind: &str,
    reference: &str,
    title: &str,
    author: Option<&str>,
) -> Result<Idea, Error> {
    if !EVIDENCE_KINDS.contains(&kind) {
        return value_error(format!("kind must be one of: {}", EVIDENCE_KINDS.join(", ")));
    }
    if assumption_ids.is_empty() {
        return value_error("Choose at least one assumption");
    }
    if pytext::strip(reference).is_empty() {
        return value_error("ref cannot be empty");
    }
    let mut idea = get_for_edit(session, idea_id).await?;
    let now = now();
    let reference = pytext::strip(reference);
    let key = evidence_key(kind, reference);
    let mut added: Vec<&String> = Vec::new();
    for aid in assumption_ids {
        let a = find_assumption(&idea, aid)?;
        if added.contains(&aid) || a.evidence.iter().any(|e| evidence_key(&e.kind, &e.r#ref) == key) {
            continue;
        }
        added.push(aid);
        // the same piece put back by who just removed it keeps who added it, and when
        let back = take_removed(&a.row.id, (key.0, key.1), pytext::strip(title), author);
        let (by, at) = back.unwrap_or_else(|| (author.map(str::to_string), now.clone()));
        let mut row = idea_evidence::new();
        row.assumption_id = Set(a.row.id.clone());
        row.kind = Set(kind.to_string());
        row.title = Set(pytext::strip(title).to_string());
        row.r#ref = Set(reference.to_string());
        row.created_by = Set(by);
        row.created_at = Set(at);
        row.insert(session).await?;
    }
    if added.is_empty() {
        return Ok(idea);
    }
    let shown = if pytext::strip(title).is_empty() { head(reference, 60) } else { pytext::strip(title).to_string() };
    let mut meta = Map::new();
    meta.insert("assumptions".into(), json!(added));
    add_trail(
        &mut idea.row,
        &format!("Evidence added ({kind}): {shown}"),
        &now,
        author,
        Some("evidence"),
        Some(meta),
        false,
    );
    save(session, &mut idea).await
}

/// Remove one piece of evidence from its assumption.
pub async fn delete_evidence(
    session: &Session,
    idea_id: &str,
    evidence_id: &str,
    author: Option<&str>,
) -> Result<Idea, Error> {
    let mut idea = get_for_edit(session, idea_id).await?;
    for a in &idea.assumption_records {
        if let Some(found) = a.evidence.iter().find(|e| e.id == evidence_id) {
            found.clone().delete(session).await?;
            remember_removed(&a.row.id, found, author);
            let now = now();
            add_trail(&mut idea.row, "Evidence removed", &now, author, Some("evidence"), None, false);
            return save(session, &mut idea).await;
        }
    }
    value_error(format!("Evidence '{evidence_id}' not found"))
}

/// The Evidence tab: each distinct piece once, with the assumptions it supports.
pub fn list_evidence(idea: &Idea) -> Vec<Map<String, Value>> {
    let mut grouped: Vec<((&str, &str), Map<String, Value>)> = Vec::new();
    for a in &idea.assumption_records {
        for e in &a.evidence {
            let key = evidence_key(&e.kind, &e.r#ref);
            let at = match grouped.iter().position(|(k, _)| *k == key) {
                Some(at) => at,
                None => {
                    let mut item = Map::new();
                    item.insert("kind".into(), json!(e.kind));
                    item.insert("ref".into(), json!(e.r#ref));
                    item.insert("title".into(), json!(e.title));
                    item.insert("created_by".into(), json!(e.created_by));
                    item.insert("created_at".into(), json!(e.created_at));
                    item.insert("ids".into(), json!([]));
                    item.insert("assumptions".into(), json!([]));
                    grouped.push((key, item));
                    grouped.len() - 1
                }
            };
            let item = &mut grouped[at].1;
            if let Some(Value::Array(ids)) = item.get_mut("ids") {
                ids.push(json!(e.id));
            }
            if let Some(Value::Array(assumptions)) = item.get_mut("assumptions") {
                assumptions.push(json!({"id": a.row.id, "text": a.row.text}));
            }
        }
    }
    let mut items: Vec<Map<String, Value>> = grouped.into_iter().map(|(_, item)| item).collect();
    // `sorted(..., key=created_at, reverse=True)`: newest first, equal times keep their order
    items.sort_by(|a, b| b["created_at"].as_str().unwrap_or("").cmp(a["created_at"].as_str().unwrap_or("")));
    items
}

/// What [`create_test_ticket`] makes the ticket from; everything left out is filled in from the assumption.
#[derive(Debug, Clone, Copy, Default)]
pub struct TestTicketRequest<'a> {
    /// The ticket's title ("Test: <assumption>" when left out).
    pub title: Option<&'a str>,
    /// Member id the ticket is assigned to.
    pub assignee: Option<&'a str>,
    /// How to test, written into the description.
    pub test: Option<&'a str>,
    /// Who asked, for the idea's activity.
    pub author: Option<&'a str>,
    /// Names this create: sent again with it, the call answers with the ticket the first one made.
    pub request_key: Option<&'a str>,
}

/// Create an ordinary ticket that tests an assumption, linked both ways; the assumption becomes Testing. The ticket
/// and the link are written in one transaction.
///
/// Fails with `IdeaRuleError`: `needs_project` when the idea has no project, `already_has_test`, and
/// `request_key_used` when the key made the assumption's test ticket from other words.
pub async fn create_test_ticket(
    session: &Session,
    idea_id: &str,
    assumption_id: &str,
    asked: TestTicketRequest<'_>,
) -> Result<(Idea, ticket::Model), Error> {
    let made = Box::pin(test_ticket_in_one_transaction(session, idea_id, assumption_id, asked)).await;
    if made.is_err() {
        session.rollback().await?;
    }
    made
}

async fn test_ticket_in_one_transaction(
    session: &Session,
    idea_id: &str,
    assumption_id: &str,
    asked: TestTicketRequest<'_>,
) -> Result<(Idea, ticket::Model), Error> {
    let TestTicketRequest { title, assignee, test, author, request_key } = asked;
    // the key first: a second call with it waits here until the first one has committed
    let content = json!([title, assignee, test]);
    let key = RequestKey::new(&format!("test-ticket:{idea_id}:{assumption_id}"), request_key, &content);
    let claim = match &key {
        Some(key) => Some(requests::claim(session, key).await?),
        None => None,
    };
    session.read_for_edit::<idea_ticket::Entity, _>(idea_id).await?;
    let idea = get_or_raise(session, idea_id).await?;
    let a = find_assumption(&idea, assumption_id)?;
    let Some(project_id) = idea.row.project_id.clone() else {
        return rule_error("needs_project", "Choose a project for the idea to create a test ticket");
    };
    if let Some(existing) = a.row.test_ticket_id.as_deref().filter(|t| !t.is_empty()) {
        if let Some(existing) = ticket::Entity::find_by_id(existing).one(session).await? {
            let by_key = |made: &Value| made.as_str() == Some(existing.id.as_str());
            return match claim {
                // the answer to the first call was lost: it gets the ticket back, and nothing is written
                Some(Claim::Same(made)) if by_key(&made) => {
                    session.rollback().await?;
                    let idea = get_or_raise(session, idea_id).await?;
                    Ok((idea, existing))
                }
                Some(Claim::Other(made)) if by_key(&made) => rule_error(
                    "request_key_used",
                    format!("{} already tests this assumption: it was made before your last change.", existing.id),
                ),
                _ => rule_error("already_has_test", format!("{} already tests this assumption", existing.id)),
            };
        }
    }
    let title = match title.filter(|t| !t.is_empty()) {
        Some(title) => head(title, 200),
        None => head(&format!("Test: {}", a.row.text), 200),
    };
    let description = format!(
        "Tests an assumption of idea `{}` “{}”:\n\n> {}\n\nWhen this ticket is Done, say whether the assumption is validated or disproved.",
        idea.row.id, idea.row.title, a.row.text
    );
    let description = match test.map(str::trim).filter(|t| !t.is_empty()) {
        Some(test) => format!("{description}\n\nThe test: {test}"),
        None => description,
    };
    let tags = [json!("idea-test")];
    let new = NewTicket { description: &description, tags: Some(&tags), assignee, ..NewTicket::new(&title) };
    let created = insert_ticket(session, &project_id, new).await?;
    if let Some(key) = &key {
        requests::keep(session, key, &json!(created.id)).await?;
    }
    let Some(stored) = ticket::Entity::find_by_id(created.id.as_str()).one(session).await? else {
        return Err(Error::Other("the ticket just created is missing".to_string()));
    };
    let mut linked = kb_db::edit(stored.clone());
    linked.tests_assumption_id = Set(Some(assumption_id.to_string()));
    let ticket_row = linked.update(session).await?;
    let mut idea = get_for_edit(session, idea_id).await?;
    let found = find_assumption(&idea, assumption_id)?;
    let mut a = found.row.clone();
    a.test_ticket_id = Some(ticket_row.id.clone());
    let before = a.status.clone();
    if a.status == "untested" {
        a.status = "testing".to_string();
    }
    a.updated_at = now();
    let a = save_model(session, &found.row, a).await?;
    let label = format!("Test ticket {} created for “{}”", ticket_row.id, head(&a.text, 60));
    let mut meta = assumption_meta(&a, &[("ticket", ticket_row.id.as_str())]);
    if before != a.status {
        meta.insert("from".into(), json!(before));
        meta.insert("to".into(), json!(a.status));
    }
    add_trail(&mut idea.row, &label, &now(), author, Some("assumption"), Some(meta), false);
    let saved = save(session, &mut idea).await?;
    Ok((saved, ticket_row))
}

/// Answer "what did the test show?": validated, disproved, or unsure (nothing changes, it is noted).
pub async fn resolve_assumption(
    session: &Session,
    idea_id: &str,
    assumption_id: &str,
    outcome: &str,
    author: Option<&str>,
) -> Result<Idea, Error> {
    if !["validated", "disproved", "unsure"].contains(&outcome) {
        return value_error("outcome must be validated, disproved or unsure");
    }
    if outcome == "unsure" {
        let mut idea = get_for_edit(session, idea_id).await?;
        let a = find_assumption(&idea, assumption_id)?.row.clone();
        let label = format!("{UNSURE_LABEL}“{}”", head(&a.text, 60));
        add_trail(&mut idea.row, &label, &now(), author, Some("assumption"), Some(assumption_meta(&a, &[])), false);
        return save(session, &mut idea).await;
    }
    update_assumption_status(session, idea_id, assumption_id, outcome, author).await
}

/// Whether the page still has to ask what the test of `a` showed, once its ticket is closed: nobody has said
/// validated or disproved, and "Not sure yet" was not answered since the ticket was closed.
///
/// `ticket_closed` says that the test ticket is Done or Won't do now.
pub fn asks_what_the_test_showed(trail: &[Value], a: &idea_assumption::Model, ticket_closed: bool) -> bool {
    if !ticket_closed || (a.status != "untested" && a.status != "testing") {
        return false;
    }
    let last = trail.iter().rev().find(|e| {
        e["meta"]["assumption"] == a.id.as_str()
            && (e["meta"]["asks"] == true || e["label"].as_str().is_some_and(|l| l.starts_with(UNSURE_LABEL)))
    });
    last.is_none_or(|e| e["meta"]["asks"] == true)
}
