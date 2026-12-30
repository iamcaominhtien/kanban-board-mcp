//! "Chosen for you" (issue #498): the choices the board took by default that a ticket is built on, and changing one
//! whose ticket has joined its release already, which makes a new ticket because a joined ticket never goes back.

use std::collections::{HashMap, HashSet, VecDeque};

use kb_ai_work::releases::{self, Asker};
use kb_base::pyjson;
use kb_board::tickets::{self, NewTicket, TicketUpdate};
use kb_db::Session;
use kb_db::database;
use kb_db::entities::{ai_question, release, release_ticket, ticket};
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter, QueryOrder};
use serde_json::{Value, json};

use super::{Answer, Choice, Error, answer_of, choices};

/// One change at a time: two clicks at once must not make two tickets.
static CHANGING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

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

/// The first of the ticket and its builders that has joined a release, with that release.
async fn joined_at(
    session: &Session,
    on: &str,
    builders: &[String],
) -> Result<Option<(String, release::Model)>, Error> {
    for key in std::iter::once(on).chain(builders.iter().map(String::as_str)) {
        if let Some((release, row)) = standing(session, key).await?
            && row.state == "in"
        {
            return Ok(Some((key.to_string(), release)));
        }
    }
    Ok(None)
}

/// The joined ticket that a choice taken by default is built into, if any.
pub(super) async fn joined_work(session: &Session, row: &ai_question::Model) -> Result<Option<String>, Error> {
    let Some(on) = row.ticket_id.as_deref().filter(|_| row.state == "defaulted" && row.action.is_none()) else {
        return Ok(None);
    };
    let after = builders(on, &blockers(session, &row.project_id).await?);
    Ok(joined_at(session, on, &after).await?.map(|(key, _)| key))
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
    let mut mine = itself_and_blockers(ticket_id, &blockers);
    // a release holds the choices of all its tickets
    let rows = release_ticket::Entity::find()
        .filter(release_ticket::Column::ReleaseId.eq(ticket_id))
        .filter(release_ticket::Column::State.ne("moved_out"))
        .all(&session)
        .await?;
    for row in rows {
        mine.extend(itself_and_blockers(&row.ticket_id, &blockers));
    }
    let mut out = Vec::new();
    for row in questions {
        let Some(on) = row.ticket_id.clone().filter(|on| mine.contains(on)) else { continue };
        let answer = answer_of(&row);
        let Some(choice) = chosen(&row, answer.as_ref()) else { continue };
        let after = builders(&on, &blockers);
        let joined_on = joined_at(&session, &on, &after).await?;
        let place = match &joined_on {
            Some((_, release)) => Some(release.clone()),
            None => standing(&session, &on).await?.map(|(release, _)| release),
        };
        let released = place.as_ref().is_some_and(|r| r.state == "released");
        let joined = joined_on.is_some();
        let done = ticket::Entity::find_by_id(&on).one(&session).await?.is_some_and(|t| t.status == "done");
        let options: Vec<Value> = choices(&row).iter().map(|c| json!({"key": c.key, "label": c.label})).collect();
        out.push(json!({
            "question_id": row.id,
            "question": row.text,
            "choice": choice.label,
            "chosen_key": choice.key,
            "options": options,
            "on": on,
            "builders": after,
            "joined_on": joined_on.as_ref().map(|(key, _)| key),
            "joined": joined,
            "final": released,
            // a ticket that is done outside a release has nothing left to change
            "can_change": !released && (joined || !done),
            "version": place.as_ref().map(|r| r.version.clone()),
            "pr_number": place.as_ref().filter(|r| r.state == "handed_over").and_then(|r| r.pr_number),
            "change_ticket": answer.and_then(|a| a.ticket),
        }));
    }
    Ok(out)
}

/// What became of the ticket an earlier change made.
enum Earlier {
    /// Nobody has started it: it takes the new words. `back` says that it has to join the release again.
    Open {
        ticket: Box<ticket::Model>,
        back: bool,
    },
    /// A team is at it: it keeps its words, and the new ticket waits for it.
    Started(String),
    Gone,
}

async fn earlier(session: &Session, key: Option<&str>, release_id: &str) -> Result<Earlier, Error> {
    let Some(key) = key else { return Ok(Earlier::Gone) };
    let Some(found) = ticket::Entity::find_by_id(key).one(session).await? else { return Ok(Earlier::Gone) };
    if ["done", "wont_do"].contains(&found.status.as_str()) {
        return Ok(Earlier::Gone);
    }
    let row = standing(session, key).await?.filter(|(release, _)| release.ticket_id == release_id).map(|(_, row)| row);
    let state = row.as_ref().map(|r| r.state.as_str());
    Ok(match state {
        Some("waiting") => Earlier::Open { ticket: Box::new(found), back: false },
        // set aside, or moved out of the release: it goes back to the queue
        Some("set_aside") | None => Earlier::Open { ticket: Box::new(found), back: true },
        Some(_) => Earlier::Started(found.id),
    })
}

/// Puts the new choice in an earlier change ticket: its title, its description and what it is checked against.
async fn rewrite(
    session: &Session,
    ticket: &ticket::Model,
    title: &str,
    description: &str,
    criterion: &str,
) -> Result<(), Error> {
    for (field, value) in [("title", title), ("description", description)] {
        let change = TicketUpdate::of(field, json!(value));
        tickets::update_ticket(session, &ticket.id, &change).await.map_err(refused)?;
    }
    let criteria: Value = serde_json::from_str(&ticket.acceptance_criteria).unwrap_or_default();
    if let Some(first) = criteria[0]["id"].as_str() {
        tickets::update_acceptance_criterion(session, &ticket.id, first, Some(criterion), None, None)
            .await
            .map_err(refused)?;
    }
    session.commit().await?;
    Ok(())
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

/// Changes a choice whose ticket, or a ticket built on it, has joined: the release gets a ticket for the change (one for each question, renamed
/// when the choice changes again), and the question keeps the new choice. Returns the key of that ticket and the
/// version of the release.
///
/// # Errors
/// `NotFound`; `Invalid` for an unknown key; `Conflict` when the question was not decided by default, its ticket has
/// not joined, or its release is released.
pub async fn change_joined(id: &str, by: &str, key: &str) -> Result<Value, Error> {
    let _one = CHANGING.lock().await;
    let session = database::session();
    let Some(row) = ai_question::Entity::find_by_id(id).one(&session).await? else { return Err(Error::NotFound) };
    if row.state != "defaulted" || row.action.is_some() {
        return Err(Error::Conflict("This choice was not taken by default.".to_string()));
    }
    let Some(choice) = choices(&row).into_iter().find(|c| c.key == key) else {
        return Err(Error::Invalid("Unknown `key`: send one of the options' keys.".to_string()));
    };
    let on = row.ticket_id.clone().unwrap_or_default();
    let after = builders(&on, &blockers(&session, &row.project_id).await?);
    let Some((_, release)) = joined_at(&session, &on, &after).await? else {
        return Err(Error::Conflict(format!("{on} has not joined a release: answer the question instead.")));
    };
    if release.state == "released" {
        return Err(Error::Conflict(format!("{} is released, so this choice does not change.", release.version)));
    }
    let before = answer_of(&row);
    let title = title_of(&row.text, &choice.label);
    let description = format!("Question of {on}: {}\nThe new choice: {}", row.text, choice.label);
    let criterion = format!("“{}” is built in place of what was chosen before.", choice.label);
    let previous = before.as_ref().and_then(|a| a.ticket.as_deref());
    let made = match earlier(&session, previous, &release.ticket_id).await? {
        Earlier::Open { ticket, back } => {
            if back {
                releases::add(&release.ticket_id, &ticket.id, Asker::Person).await.map_err(refused)?;
            }
            rewrite(&session, &ticket, &title, &description, &criterion).await?;
            ticket.id
        }
        found => {
            let criteria = vec![criterion];
            let new = NewTicket {
                description: &description,
                acceptance_criteria: Some(&criteria),
                created_by: Some(by),
                ..NewTicket::new(&title)
            };
            let ticket = tickets::create_ticket(&session, &row.project_id, new).await.map_err(refused)?;
            // the two must not be built side by side: the last choice comes last
            if let Earlier::Started(first) = found {
                tickets::link_block(&session, &first, &ticket.id).await.map_err(refused)?;
            }
            if let Err(err) = releases::add(&release.ticket_id, &ticket.id, Asker::Person).await {
                tickets::delete_ticket(&session, &ticket.id).await.map_err(refused)?;
                session.commit().await?;
                return Err(refused(err));
            }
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
