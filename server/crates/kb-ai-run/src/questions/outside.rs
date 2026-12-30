//! The questions of an AI from outside (`ask_person`): it has no run to park, so it asks, and checks for the answer.

use std::time::Duration;

use kb_db::database;
use kb_db::entities::{ai_question, mcp_client, ticket};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter};
use serde_json::{Map, Value, json};

use super::{Ask, Error, NewQuestion, add, answer_of, claim_read};
use crate::outside::{Caller, asker_client};

/// The most questions of one connection that can wait for an answer.
pub const MAX_OPEN_PER_CLIENT: usize = 5;
/// The longest one `check` waits, in seconds.
pub const MAX_WAIT_SECONDS: u64 = 50;
/// How often a waiting `check` reads the question again.
const LOOK_EVERY: Duration = Duration::from_millis(500);

/// One connection asks at a time, so that two calls together cannot both take the last free place.
static ASKING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// A question of an AI from outside.
pub struct OutsideAsk<'a> {
    pub caller: &'a Caller,
    /// The ticket it is about; `None` takes the project of the caller's last ticket, or the only project.
    pub ticket_id: Option<&'a str>,
    pub ask: &'a Ask,
}

/// The project a question without a ticket belongs to.
async fn project_without_ticket(caller: &Caller) -> Result<String, Error> {
    let session = database::session();
    let last = mcp_client::Entity::find_by_id(caller.id.as_str()).one(&session).await?.and_then(|c| c.project_id);
    if let Some(project_id) = last {
        if kb_db::entities::project::Entity::find_by_id(project_id.as_str()).one(&session).await?.is_some() {
            return Ok(project_id);
        }
    }
    let projects = kb_db::entities::project::Entity::find().all(&session).await?;
    match projects.as_slice() {
        [only] => Ok(only.id.clone()),
        _ => Err(Error::Invalid(
            "Say which work the question is about: give `ticket_id` (the board has more than one project).".to_string(),
        )),
    }
}

/// Add the question of an AI from outside, and give back its row. The same text asked again while it is still open
/// gets the same row.
///
/// # Errors
/// `Invalid` for a ticket that does not exist, no project to put it in, or [`MAX_OPEN_PER_CLIENT`] open already.
pub async fn ask_outside(new: OutsideAsk<'_>) -> Result<ai_question::Model, Error> {
    let OutsideAsk { caller, ticket_id, ask } = new;
    let _one = ASKING.lock().await;
    let session = database::session();
    let (project_id, ticket_id) = match ticket_id {
        Some(id) => {
            let Some(found) = ticket::Entity::find_by_id(id).one(&session).await? else {
                return Err(Error::Invalid(format!("Ticket {id} not found.")));
            };
            (found.project_id, Some(found.id))
        }
        None => (project_without_ticket(caller).await?, None),
    };
    let open: Vec<ai_question::Model> = ai_question::Entity::find()
        .filter(ai_question::Column::State.is_in(["open", "answering"]))
        .filter(ai_question::Column::RunId.is_null())
        .all(&session)
        .await?
        .into_iter()
        .filter(|q| asker_client(q).as_deref() == Some(caller.id.as_str()))
        .collect();
    if let Some(same) = open.iter().find(|q| q.text == ask.text && q.ticket_id == ticket_id) {
        return Ok(same.clone());
    }
    if open.len() >= MAX_OPEN_PER_CLIENT {
        return Err(Error::Invalid(format!(
            "You already have {MAX_OPEN_PER_CLIENT} questions waiting for an answer. Check them with \
             ask_person(action='check'), or go on without asking until one is answered."
        )));
    }
    let asker = json!({"kind": "outside", "label": caller.label, "client": caller.id});
    let row = add(
        &session,
        NewQuestion {
            project_id: &project_id,
            ticket_id: ticket_id.as_deref(),
            run_id: None,
            asker,
            action: None,
            ask,
        },
    )
    .await?;
    Ok(row)
}

/// What a `check` finds.
#[derive(Debug, Clone, PartialEq)]
pub struct Check {
    /// open | answered | defaulted | withdrawn
    pub state: String,
    /// `{key, label, text}` once it is sent or taken.
    pub answer: Value,
}

fn settled(row: &ai_question::Model) -> bool {
    !matches!(row.state.as_str(), "open" | "answering")
}

fn answer_json(row: &ai_question::Model) -> Value {
    let Some(answer) = answer_of(row).filter(|_| matches!(row.state.as_str(), "answered" | "defaulted")) else {
        return Value::Null;
    };
    let mut out = Map::new();
    for (name, value) in [("key", answer.key), ("label", answer.label), ("text", answer.text)] {
        if let Some(value) = value {
            out.insert(name.to_string(), Value::String(value));
        }
    }
    Value::Object(out)
}

/// The answer of a question an AI from outside asked, waiting up to `wait_seconds` (at most [`MAX_WAIT_SECONDS`]) for
/// one. An answer read here has arrived, so no comment is written for it. An answer that can still be taken back
/// counts as open.
///
/// # Errors
/// `NotFound` for an unknown id, or a question of a team or of the board.
pub async fn check(id: &str, wait_seconds: u64) -> Result<Check, Error> {
    let until = tokio::time::Instant::now() + Duration::from_secs(wait_seconds.min(MAX_WAIT_SECONDS));
    loop {
        // a new session on each look, so that it sees what was committed meanwhile
        let session = database::session();
        let row = ai_question::Entity::find_by_id(id).one(&session).await?.filter(|q| asker_client(q).is_some());
        let Some(row) = row else { return Err(Error::NotFound) };
        if settled(&row) || tokio::time::Instant::now() >= until {
            if matches!(row.state.as_str(), "answered" | "defaulted") && row.delivered_at.is_none() {
                claim_read(&row).await?;
            }
            let state = if row.state == "answering" { "open" } else { row.state.as_str() };
            return Ok(Check { state: state.to_string(), answer: answer_json(&row) });
        }
        tokio::time::sleep_until(until.min(tokio::time::Instant::now() + LOOK_EVERY)).await;
    }
}
