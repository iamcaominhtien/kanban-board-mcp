//! "Chosen for you" (issue #498): the choices the board took by default that a ticket is built on, and changing one
//! whose ticket has joined its release already, which makes a new ticket because a joined ticket never goes back.

use std::collections::{HashMap, HashSet, VecDeque};

use kb_ai_work::releases::{self, Asker};
use kb_base::pyjson;
use kb_board::tickets::{self, NewTicket};
use kb_db::Session;
use kb_db::database;
use kb_db::entities::{ai_question, release, release_ticket, ticket};
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter, QueryOrder};
use serde_json::{Value, json};

use super::{Answer, Choice, Error, answer_of, choices};

/// The most characters of a ticket's title.
const MAX_TITLE: usize = 300;

/// The blockers of every ticket of a project, by ticket.
async fn blockers(session: &Session, project_id: &str) -> Result<HashMap<String, Vec<String>>, Error> {
    let rows = ticket::Entity::find().filter(ticket::Column::ProjectId.eq(project_id)).all(session).await?;
    Ok(rows
        .into_iter()
        .map(|t| {
            let list = match serde_json::from_str::<Value>(&t.blocked_by) {
                Ok(Value::Array(raw)) => raw.iter().map(pyjson::py_str).collect(),
                _ => Vec::new(),
            };
            (t.id, list)
        })
        .collect())
}

/// Every ticket that waits for `of`, directly or through others, in the order of their keys.
pub fn builders(of: &str, blockers: &HashMap<String, Vec<String>>) -> Vec<String> {
    let mut found: HashSet<String> = HashSet::new();
    let mut queue = VecDeque::from([of.to_string()]);
    while let Some(next) = queue.pop_front() {
        for (ticket, waits) in blockers {
            if ticket != of && waits.contains(&next) && found.insert(ticket.clone()) {
                queue.push_back(ticket.clone());
            }
        }
    }
    let mut list: Vec<String> = found.into_iter().collect();
    list.sort_by_key(|key| kb_notify::ticket_order(key));
    list
}

/// The ticket itself and every ticket it waits for, directly or through others.
fn itself_and_blockers(of: &str, blockers: &HashMap<String, Vec<String>>) -> HashSet<String> {
    let mut found = HashSet::from([of.to_string()]);
    let mut queue = VecDeque::from([of.to_string()]);
    while let Some(next) = queue.pop_front() {
        for waits in blockers.get(&next).into_iter().flatten() {
            if found.insert(waits.clone()) {
                queue.push_back(waits.clone());
            }
        }
    }
    found
}

/// Where the ticket of a choice stands in a release: the release and its row there.
async fn standing(
    session: &Session,
    ticket_id: &str,
) -> Result<Option<(release::Model, release_ticket::Model)>, Error> {
    let rows = release_ticket::Entity::find()
        .filter(release_ticket::Column::TicketId.eq(ticket_id))
        .filter(release_ticket::Column::State.ne("moved_out"))
        .all(session)
        .await?;
    for row in rows {
        let found = release::Entity::find_by_id(&row.release_id).one(session).await?;
        if let Some(found) = found.filter(|r| r.state != "closed") {
            return Ok(Some((found, row)));
        }
    }
    Ok(None)
}

/// The questions of the AI (not of the board itself) that the board answered with their suggestion.
async fn defaulted(session: &Session, project_id: &str) -> Result<Vec<ai_question::Model>, Error> {
    Ok(ai_question::Entity::find()
        .filter(ai_question::Column::ProjectId.eq(project_id))
        .filter(ai_question::Column::State.eq("defaulted"))
        .filter(ai_question::Column::Action.is_null())
        .order_by_asc(ai_question::Column::AskedAt)
        .all(session)
        .await?)
}

/// The choice an answer names, the suggestion when it names none.
fn chosen(row: &ai_question::Model, answer: Option<&Answer>) -> Option<Choice> {
    let all = choices(row);
    let key = answer.and_then(|a| a.key.as_deref());
    all.iter().find(|c| Some(c.key.as_str()) == key).or_else(|| all.iter().find(|c| c.suggested)).cloned()
}

/// The choices a ticket is built on: those of its own questions and of the tickets it waits for.
///
/// # Errors
/// `NotFound` for an unknown ticket, or a database error.
pub async fn of_ticket(ticket_id: &str) -> Result<Vec<Value>, Error> {
    let session = database::session();
    let Some(ticket) = ticket::Entity::find_by_id(ticket_id).one(&session).await? else {
        return Err(Error::NotFound);
    };
    let questions = defaulted(&session, &ticket.project_id).await?;
    if questions.is_empty() {
        return Ok(Vec::new());
    }
    let blockers = blockers(&session, &ticket.project_id).await?;
    let mine = itself_and_blockers(ticket_id, &blockers);
    let mut out = Vec::new();
    for row in questions {
        let Some(on) = row.ticket_id.clone().filter(|on| mine.contains(on)) else { continue };
        let answer = answer_of(&row);
        let Some(choice) = chosen(&row, answer.as_ref()) else { continue };
        let place = standing(&session, &on).await?;
        let released = place.as_ref().is_some_and(|(r, _)| r.state == "released");
        let joined = place.as_ref().is_some_and(|(_, row)| row.state == "in");
        let done = ticket::Entity::find_by_id(&on).one(&session).await?.is_some_and(|t| t.status == "done");
        let options: Vec<Value> = choices(&row).iter().map(|c| json!({"key": c.key, "label": c.label})).collect();
        out.push(json!({
            "question_id": row.id,
            "question": row.text,
            "choice": choice.label,
            "chosen_key": choice.key,
            "options": options,
            "on": on,
            "builders": builders(&on, &blockers),
            "joined": joined,
            "final": released,
            // a ticket that is done outside a release has nothing left to change
            "can_change": !released && (joined || !done),
            "version": place.as_ref().map(|(r, _)| r.version.clone()),
            "pr_number": place.as_ref().filter(|(r, _)| r.state == "handed_over").and_then(|(r, _)| r.pr_number),
            "change_ticket": answer.and_then(|a| a.ticket),
        }));
    }
    Ok(out)
}

/// A title of at most `MAX_TITLE` characters.
fn title_of(question: &str, label: &str) -> String {
    let title = format!("Change: {question} → {label}");
    if title.chars().count() <= MAX_TITLE {
        return title;
    }
    let short: String = question.chars().take(MAX_TITLE.saturating_sub(label.chars().count() + 12)).collect();
    format!("Change: {short}… → {label}").chars().take(MAX_TITLE).collect()
}

fn refused(err: impl std::fmt::Display) -> Error {
    Error::Conflict(err.to_string())
}

/// Changes a choice whose ticket has joined: the release gets a ticket for the change (one for each question, renamed
/// when the choice changes again), and the question keeps the new choice. Returns the key of that ticket and the
/// version of the release.
///
/// # Errors
/// `NotFound`; `Invalid` for an unknown key; `Conflict` when the question was not decided by default, its ticket has
/// not joined, or its release is released.
pub async fn change_joined(id: &str, by: &str, key: &str) -> Result<Value, Error> {
    let session = database::session();
    let Some(row) = ai_question::Entity::find_by_id(id).one(&session).await? else { return Err(Error::NotFound) };
    if row.state != "defaulted" || row.action.is_some() {
        return Err(Error::Conflict("This choice was not taken by default.".to_string()));
    }
    let Some(choice) = choices(&row).into_iter().find(|c| c.key == key) else {
        return Err(Error::Invalid("Unknown `key`: send one of the options' keys.".to_string()));
    };
    let on = row.ticket_id.clone().unwrap_or_default();
    let place = standing(&session, &on).await?;
    let Some((release, _)) = place.filter(|(_, row)| row.state == "in") else {
        return Err(Error::Conflict(format!("{on} has not joined a release: answer the question instead.")));
    };
    if release.state == "released" {
        return Err(Error::Conflict(format!("{} is released, so this choice does not change.", release.version)));
    }
    let before = answer_of(&row);
    let title = title_of(&row.text, &choice.label);
    let criterion = vec![format!("“{}” is built in place of what was chosen before.", choice.label)];
    let open = match before.as_ref().and_then(|a| a.ticket.as_deref()) {
        Some(key) => {
            let found = ticket::Entity::find_by_id(key).one(&session).await?;
            found.filter(|t| !["done", "wont_do"].contains(&t.status.as_str())).map(|t| t.id)
        }
        None => None,
    };
    let made = match open {
        Some(ticket_id) => {
            ticket::Entity::update_many()
                .col_expr(ticket::Column::Title, Expr::value(title))
                .col_expr(ticket::Column::UpdatedAt, Expr::value(kb_base::time::now_iso()))
                .filter(ticket::Column::Id.eq(ticket_id.as_str()))
                .exec(&session)
                .await?;
            session.commit().await?;
            ticket_id
        }
        None => {
            let description = format!("Question of {on}: {}\nThe new choice: {}", row.text, choice.label);
            let new = NewTicket {
                description: &description,
                acceptance_criteria: Some(&criterion),
                created_by: Some(by),
                ..NewTicket::new(&title)
            };
            let ticket = tickets::create_ticket(&session, &row.project_id, new).await.map_err(refused)?;
            releases::add(&release.ticket_id, &ticket.id, Asker::Person).await.map_err(refused)?;
            ticket.id
        }
    };
    let answer = Answer {
        key: Some(choice.key),
        label: Some(choice.label),
        change: true,
        ticket: Some(made.clone()),
        ..Answer::default()
    };
    ai_question::Entity::update_many()
        .col_expr(ai_question::Column::Answer, Expr::value(serde_json::to_string(&answer).ok()))
        .filter(ai_question::Column::Id.eq(id))
        .exec(&session)
        .await?;
    session.commit().await?;
    super::publish(id, "defaulted").await;
    Ok(json!({"change_ticket": made, "version": release.version}))
}
