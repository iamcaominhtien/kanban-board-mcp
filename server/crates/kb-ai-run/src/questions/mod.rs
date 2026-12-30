//! The questions an AI (or the board) asks a person, one row each in `ai_question`: asking, listing, answering with
//! ten seconds to take it back, "later", and what the answer does (`delivery`).
//!
//! A question that stops the work parks its run until every one of them has an answer; one that can wait does not.
//! The clock that takes a suggestion, and the delivery of answers, run in [`tick`], in the process that owns the runs.

pub mod chosen;
mod delivery;
mod outside;
mod view;

use std::collections::HashSet;

use chrono::{DateTime, Duration, Utc};
use kb_ai::store::{get_settings, loads, parse_iso};
use kb_ai::{audit, ops};
use kb_base::{events, pytext};
use kb_db::Session;
use kb_db::database;
use kb_db::entities::{ai_question, ai_run, member, ticket};
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{
    ActiveModelTrait, ActiveValue::Set, ColumnTrait, Condition, DbErr, EntityTrait, QueryFilter, QueryOrder,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

pub(crate) use delivery::{Outbox, RESUME, claim_read, comment, outbox_for_words};
pub use delivery::{after_wake, recover, register_action, tick};
pub use outside::{Check, MAX_OPEN_PER_CLIENT, MAX_WAIT_SECONDS, OutsideAsk, ask_outside, check};
pub use view::{list, view_of};

use crate::runs::{self, RunError};

/// How long an answer can be taken back.
pub const UNDO_SECONDS: i64 = 10;
/// "Later, remind me in 10 min".
pub const LATER_MINUTES: i64 = 10;
/// How long a question waits after the computer woke before its suggestion is taken.
pub const WAKE_GRACE_MINUTES: i64 = 5;
/// The most options a question can have.
pub const MAX_OPTIONS: usize = 6;

/// Whether the work stops until the question is answered.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Level {
    #[default]
    Stops,
    CanWait,
}

impl Level {
    /// The word the database and the API use.
    pub fn as_str(self) -> &'static str {
        match self {
            Level::Stops => "stops",
            Level::CanWait => "can_wait",
        }
    }
}

/// One choice of a question.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct Choice {
    pub key: String,
    pub label: String,
    #[serde(default)]
    pub cost: String,
    #[serde(default)]
    pub suggested: bool,
    /// only the board's questions: the person has to say why
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub needs_reason: bool,
}

/// What an AI asks: a text, its choices (none: a text field only), and how much it matters.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Ask {
    pub text: String,
    pub options: Vec<Choice>,
    pub level: Level,
    pub reversible: bool,
}

/// An answer as stored in the row's `answer` column.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct Answer {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub key: Option<String>,
    /// the chosen option's words
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    /// own words, or the reason of an option that needs one
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    /// replaces the suggestion the board had taken
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub change: bool,
    /// the AI from outside that asked was gone, so the answer is a comment on its ticket
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub gone: bool,
    /// the ticket that builds this choice, made when it was changed after its ticket had joined its release
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ticket: Option<String>,
    /// for "Accept anyway": the mark of the held files the person was shown, stored with their click so that nothing
    /// written later can change what their word is about
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub held_mark: Option<String>,
}

impl Answer {
    /// The answer in words: the option, the own words, or both.
    pub fn words(&self) -> String {
        match (self.label.as_deref(), self.text.as_deref()) {
            (Some(label), Some(text)) => format!("{label}: {text}"),
            (Some(label), None) => label.to_string(),
            (None, Some(text)) => text.to_string(),
            (None, None) => self.key.clone().unwrap_or_default(),
        }
    }
}

/// Why a question could not be answered, taken back or put off.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("Question not found")]
    NotFound,
    /// the row is in another state (409)
    #[error("{0}")]
    Conflict(String),
    /// the request says something the question does not allow (422)
    #[error("{0}")]
    Invalid(String),
    #[error(transparent)]
    Db(#[from] DbErr),
}

fn text_of(value: Option<&Value>) -> String {
    match value {
        Some(Value::String(s)) => pytext::strip(s).to_string(),
        Some(Value::Null) | None => String::new(),
        Some(other) => kb_base::pyjson::py_str(other),
    }
}

fn clip(text: &str, n: usize) -> String {
    text.chars().take(n).collect()
}

/// The options of a question as an AI gives them: texts, or objects with `label`, `cost` (or the older
/// `description`) and `suggested` (or `recommended`). Only the first suggested one stays so.
pub fn choices_of(list: &[Value]) -> Vec<Choice> {
    let mut out: Vec<Choice> = Vec::new();
    let mut keys: HashSet<String> = HashSet::new();
    let mut suggested = false;
    for item in list {
        let mut choice = match item {
            Value::Object(map) => {
                let label = Some(text_of(map.get("label"))).filter(|l| !l.is_empty());
                let cost = Some(text_of(map.get("cost"))).filter(|c| !c.is_empty());
                let flag = |key: &str| map.get(key).is_some_and(kb_base::pyjson::truthy);
                Choice {
                    key: text_of(map.get("key")),
                    label: label.unwrap_or_else(|| text_of(map.get("text"))),
                    cost: cost.unwrap_or_else(|| text_of(map.get("description"))),
                    suggested: flag("suggested") || flag("recommended"),
                    needs_reason: false,
                }
            }
            other => Choice { label: text_of(Some(other)), ..Choice::default() },
        };
        if choice.label.is_empty() {
            continue;
        }
        choice.label = clip(&choice.label, 200);
        choice.cost = clip(&choice.cost, 300);
        if choice.key.is_empty() || !keys.insert(choice.key.clone()) {
            let mut n = out.len() + 1;
            while !keys.insert(n.to_string()) {
                n += 1;
            }
            choice.key = n.to_string();
        }
        choice.suggested = choice.suggested && !suggested;
        suggested |= choice.suggested;
        out.push(choice);
    }
    out
}

/// One entry of a final report's `asks`: a text, or an object with the fields of `ai_run(action='ask')`. A question
/// that can wait but suggests nothing has nothing to go on with, so it stops the work. More than
/// [`MAX_OPTIONS`] options are cut (the suggested one is kept).
pub fn ask_of(value: &Value) -> Option<Ask> {
    let mut ask = match value {
        Value::Object(map) => {
            let text = Some(text_of(map.get("text"))).filter(|t| !t.is_empty());
            let mut options = choices_of(map.get("options").and_then(Value::as_array).map_or(&[][..], Vec::as_slice));
            if options.len() > MAX_OPTIONS {
                if let Some(at) = options.iter().position(|o| o.suggested).filter(|at| *at >= MAX_OPTIONS) {
                    options.swap(MAX_OPTIONS - 1, at);
                }
                options.truncate(MAX_OPTIONS);
            }
            Ask {
                text: text.unwrap_or_else(|| text_of(map.get("question"))),
                options,
                level: if text_of(map.get("level")) == "can_wait" { Level::CanWait } else { Level::Stops },
                reversible: map.get("reversible").is_some_and(kb_base::pyjson::truthy),
            }
        }
        Value::String(s) => Ask { text: pytext::strip(s).to_string(), ..Ask::default() },
        _ => return None,
    };
    if ask.text.is_empty() {
        return None;
    }
    ask.text = clip(&ask.text, 1000);
    if ask.level == Level::CanWait && !ask.options.iter().any(|o| o.suggested) {
        ask.level = Level::Stops;
    }
    Some(ask)
}

/// The project's `ops.question_wait_minutes`: after how long a suggestion is taken. 0: never.
pub async fn wait_minutes(session: &Session, project_id: &str) -> Result<i64, DbErr> {
    let settings = get_settings(session, project_id).await?;
    let raw = ops::get(Some(&settings)).get("question_wait_minutes").cloned().unwrap_or(Value::Null);
    // at most ten years: a larger number would leave the range of a date
    Ok(raw.as_i64().unwrap_or(10).clamp(0, 5_256_000))
}

fn at(text: &str) -> Option<DateTime<Utc>> {
    parse_iso(Some(text)).map(|t| t.with_timezone(&Utc))
}

fn iso(time: DateTime<Utc>) -> String {
    kb_base::time::iso(&time)
}

/// A row to add.
pub struct NewQuestion<'a> {
    pub project_id: &'a str,
    pub ticket_id: Option<&'a str>,
    pub run_id: Option<&'a str>,
    pub asker: Value,
    pub action: Option<Value>,
    pub ask: &'a Ask,
}

/// The asker of a question of a team of the board.
pub async fn team_asker(session: &Session, member_id: &str) -> Result<Value, DbErr> {
    let name = member::Entity::find_by_id(member_id).one(session).await?.map_or_else(|| "AI".to_string(), |m| m.name);
    Ok(json!({"kind": "team", "team": name, "role": "lead", "member_id": member_id}))
}

/// Add one question. A run that asks the same text while it is still open gets that row back.
pub async fn add(session: &Session, new: NewQuestion<'_>) -> Result<ai_question::Model, DbErr> {
    let NewQuestion { project_id, ticket_id, run_id, asker, action, ask } = new;
    if let Some(run_id) = run_id {
        let same = ai_question::Entity::find()
            .filter(ai_question::Column::RunId.eq(run_id))
            .filter(ai_question::Column::State.eq("open"))
            .all(session)
            .await?
            .into_iter()
            .find(|q| q.text == ask.text);
        if let Some(row) = same {
            return Ok(row);
        }
    }
    let wait = wait_minutes(session, project_id).await?;
    let suggested = ask.options.iter().any(|o| o.suggested);
    let mut row = ai_question::new();
    row.project_id = Set(project_id.to_string());
    row.ticket_id = Set(ticket_id.filter(|t| !t.is_empty()).map(str::to_string));
    row.run_id = Set(run_id.map(str::to_string));
    row.asker = Set(kb_base::pyjson::dumps(&asker));
    row.action = Set(action.as_ref().map(kb_base::pyjson::dumps));
    row.level = Set(ask.level.as_str().to_string());
    row.text = Set(ask.text.clone());
    row.options = Set(serde_json::to_string(&ask.options).unwrap_or_else(|_| "[]".to_string()));
    row.reversible = Set(ask.reversible);
    let now = kb_base::time::now();
    row.asked_at = Set(iso(now));
    if ask.level == Level::Stops && ask.reversible && suggested && wait > 0 {
        row.default_at = Set(Some(iso(now + Duration::minutes(wait))));
    }
    let row = row.insert(session).await?;
    session.commit().await?;
    publish(&row.id, &row.state).await;
    Ok(row)
}

/// Add the questions a run asks, under the team it works for.
pub(crate) async fn add_for_run(session: &Session, run: &ai_run::Model, asks: &[Ask]) -> Result<(), DbErr> {
    let asker = team_asker(session, &run.member_id).await?;
    for ask in asks {
        let new = NewQuestion {
            project_id: &run.project_id,
            ticket_id: run.ticket_id.as_deref(),
            run_id: Some(&run.id),
            asker: asker.clone(),
            action: None,
            ask,
        };
        add(session, new).await?;
    }
    Ok(())
}

/// Tell open windows to refetch tickets. An answer goes out without a request, so nothing else says that a comment
/// was written or that the ticket no longer waits.
pub(crate) async fn ticket_changed() {
    events::publish(events::INVALIDATE, &["tickets"]).await;
}

/// `{"type": "ai.question", "id", "state"}` on `/events`.
pub(crate) async fn publish(id: &str, state: &str) {
    let mut payload = Map::new();
    payload.insert("id".into(), json!(id));
    payload.insert("state".into(), json!(state));
    events::publish_typed("ai.question", &payload).await;
    events::mark_own_change();
}

/// The choices of a row.
pub fn choices(row: &ai_question::Model) -> Vec<Choice> {
    serde_json::from_str(&row.options).unwrap_or_default()
}

/// The answer of a row, when it has one.
pub fn answer_of(row: &ai_question::Model) -> Option<Answer> {
    row.answer.as_deref().and_then(|a| serde_json::from_str(a).ok())
}

async fn find(session: &Session, id: &str) -> Result<ai_question::Model, Error> {
    ai_question::Entity::find_by_id(id).one(session).await?.ok_or(Error::NotFound)
}

/// The name a person reads: the board's own user, stored as `user`, is called like the member every project starts with.
pub(crate) fn person(stored: &str) -> &str {
    if stored == "user" { "Admin" } else { stored }
}

fn answered_by_text(row: &ai_question::Model) -> String {
    match row.answered_by.as_deref() {
        Some(name) if !name.is_empty() => format!("Answered by {}", person(name)),
        _ => "Answered by the board".to_string(),
    }
}

/// What a row can no longer take.
fn refusal(row: &ai_question::Model) -> Error {
    match row.state.as_str() {
        "withdrawn" => Error::Conflict("No longer needed.".to_string()),
        "defaulted" if is_over(row) => {
            Error::Conflict("The release is ready, so this answer cannot be changed.".to_string())
        }
        "defaulted" => Error::Conflict("The ticket is done, so this answer cannot be changed.".to_string()),
        _ => Error::Conflict(answered_by_text(row)),
    }
}

/// Whether the board wrote beside its question that the answer cannot be changed any more.
fn is_over(row: &ai_question::Model) -> bool {
    object(row.action.as_deref()).get("closed").is_some_and(kb_base::pyjson::truthy)
}

/// Whether a row takes an answer: open, or a suggestion the board took for a question that stops the work.
pub(crate) fn takes_answer(row: &ai_question::Model) -> bool {
    row.state == "open" || (row.state == "defaulted" && row.level == "stops" && !is_over(row))
}

/// The answer a request gives, checked against the row.
fn read_answer(row: &ai_question::Model, key: Option<&str>, text: Option<&str>) -> Result<Answer, Error> {
    let key = key.map(pytext::strip).filter(|k| !k.is_empty());
    let text = text.map(pytext::strip).filter(|t| !t.is_empty()).map(|t| clip(t, 8000));
    let options = choices(row);
    let Some(key) = key else {
        let Some(text) = text else {
            return Err(Error::Invalid("Send `key` (one of the options) or `text`.".to_string()));
        };
        if row.action.is_some() {
            return Err(Error::Invalid("Send `key`: this question of the board takes one of its options.".to_string()));
        }
        return Ok(Answer { text: Some(text), ..Answer::default() });
    };
    let Some(choice) = options.into_iter().find(|o| o.key == key) else {
        return Err(Error::Invalid("Unknown `key`: send one of the options' keys.".to_string()));
    };
    match (choice.needs_reason, &text) {
        (true, None) => Err(Error::Invalid("This option needs a reason: send it as `text`.".to_string())),
        (false, Some(_)) => Err(Error::Invalid("Send `key` or `text`, not both.".to_string())),
        _ => Ok(Answer { key: Some(choice.key), label: Some(choice.label), text, ..Answer::default() }),
    }
}

/// Write one click on the row as it was read. False: the row changed meanwhile and nothing was written.
async fn write_answer(
    session: &Session,
    row: &ai_question::Model,
    by: &str,
    key: Option<&str>,
    text: Option<&str>,
    seen: Option<&str>,
) -> Result<(bool, Answer), Error> {
    let mut answer = read_answer(row, key, text)?;
    answer.held_mark = seen.filter(|_| answer.key.as_deref() == Some("accept")).map(str::to_string);
    // A change is of a suggestion the work has really gone on with: one still waiting to be sent is simply replaced.
    // An open row keeps an answer only to say that the work had already gone on (see `undo`).
    let went_on = row.state == "defaulted" && row.delivered_at.is_some();
    answer.change = went_on || answer_of(row).is_some_and(|a| a.change);
    let delivered = match row.delivered_at.as_deref() {
        Some(at) => ai_question::Column::DeliveredAt.eq(at),
        None => ai_question::Column::DeliveredAt.is_null(),
    };
    // only the row as it was read: of two answers at once one wins
    let updated = ai_question::Entity::update_many()
        .col_expr(ai_question::Column::State, Expr::value("answering"))
        .col_expr(ai_question::Column::Answer, Expr::value(serde_json::to_string(&answer).ok()))
        .col_expr(ai_question::Column::AnsweredAt, Expr::value(Some(kb_base::time::now_iso())))
        .col_expr(ai_question::Column::AnsweredBy, Expr::value(Some(by.to_string())))
        .col_expr(ai_question::Column::DeliveredAt, Expr::value(None::<String>))
        .col_expr(ai_question::Column::RemindAt, Expr::value(None::<String>))
        .filter(ai_question::Column::Id.eq(row.id.as_str()))
        .filter(ai_question::Column::State.eq(row.state.as_str()))
        .filter(delivered)
        .exec(session)
        .await?;
    session.commit().await?;
    Ok((updated.rows_affected > 0, answer))
}

/// Answer a question: it is `answering` for ten seconds, then delivered.
///
/// # Errors
/// `NotFound`; `Conflict` when someone else answered first or it is withdrawn; `Invalid` for an unknown key, no
/// answer at all, or a key with text where no reason is asked.
pub async fn answer(id: &str, by: &str, key: Option<&str>, text: Option<&str>) -> Result<ai_question::Model, Error> {
    answer_seeing(id, by, key, text, None).await
}

/// As [`answer`], for a person who was shown held files: `seen` is the mark of that list, kept with the answer.
///
/// # Errors
/// As [`answer`].
pub async fn answer_seeing(
    id: &str,
    by: &str,
    key: Option<&str>,
    text: Option<&str>,
    seen: Option<&str>,
) -> Result<ai_question::Model, Error> {
    let session = database::session();
    let mut row = find(&session, id).await?;
    // joined work does not move by answering again: the change needs a ticket of its own
    if let Some(on) = chosen::joined_work(&session, &row).await? {
        return Err(Error::Conflict(format!(
            "{on} has joined already: change this from “Chosen for you” on the ticket."
        )));
    }
    let (row, answer) = loop {
        if !takes_answer(&row) {
            return Err(refusal(&row));
        }
        let (written, answer) = write_answer(&session, &row, by, key, text, seen).await?;
        let now = find(&session, id).await?;
        if written {
            break (now, answer);
        }
        // the suggestion was sent while the person clicked: the same click is now a change of it
        if now.state != row.state || now.delivered_at == row.delivered_at {
            return Err(refusal(&now));
        }
        row = now;
    };
    publish(&row.id, &row.state).await;
    let mut detail = Map::new();
    detail.insert("question".into(), json!(row.text));
    detail.insert("answer".into(), json!(answer.words()));
    audit::record(
        &row.project_id,
        "answer_question",
        "info",
        audit::Entry {
            member_name: by.to_string(),
            run_id: row.run_id.clone(),
            target: row.ticket_id.clone(),
            detail,
            ..audit::Entry::default()
        },
    )
    .await?;
    Ok(row)
}

/// Until when the answer of a row can be taken back (`answering` only).
pub fn undo_until(row: &ai_question::Model) -> Option<DateTime<Utc>> {
    (row.state == "answering")
        .then(|| row.answered_at.as_deref().and_then(at))
        .flatten()
        .map(|t| t + Duration::seconds(UNDO_SECONDS))
}

/// The answer a question of the board had before it was changed: its suggestion, and when that was carried out. `None`:
/// the question is of a team, or nothing was carried out yet.
fn gone_on_with(row: &ai_question::Model) -> Option<(Answer, String)> {
    answer_of(row).filter(|answer| answer.change)?;
    let action: Value = serde_json::from_str(row.action.as_deref()?).ok()?;
    let done = action["done"].as_str().filter(|done| !done.is_empty())?.to_string();
    let choice = choices(row).into_iter().find(|choice| choice.suggested)?;
    Some((Answer { key: Some(choice.key), label: Some(choice.label), ..Answer::default() }, done))
}

/// Take an answer back within its ten seconds: the question is open again and its default moves on. One of the board that
/// had gone on with its suggestion is as it was before the change.
///
/// # Errors
/// `NotFound`; `Conflict` "Answered by …" for someone else's answer, "Already sent" after the ten seconds.
pub async fn undo(id: &str, by: &str) -> Result<ai_question::Model, Error> {
    let session = database::session();
    let row = find(&session, id).await?;
    let as_before = row.state == "defaulted" && row.action.is_some();
    if row.state == "open" || as_before {
        return Ok(row);
    }
    let now = kb_base::time::now();
    if row.state == "withdrawn" || row.answered_by.as_deref().is_some_and(|name| person(name) != person(by)) {
        return Err(refusal(&row));
    }
    if undo_until(&row).is_none_or(|until| now > until) {
        return Err(Error::Conflict("Already sent".to_string()));
    }
    let wait = wait_minutes(&session, &row.project_id).await?;
    let default_at = row.default_at.as_deref().and_then(at).filter(|_| wait > 0);
    let default_at = default_at.map(|old| iso(old.max(now + Duration::minutes(wait))));
    // a change taken back: the work went on with the suggestion all the same, so the next answer is a change too
    let went_on = answer_of(&row).filter(|a| a.change).map(|_| Answer { change: true, ..Answer::default() });
    let (state, answer, done) = match gone_on_with(&row) {
        // when it was carried out stays, or the driver would do it a second time
        Some((answer, done)) => ("defaulted", Some(answer), Some(done)),
        None => ("open", went_on, None),
    };
    let updated = ai_question::Entity::update_many()
        .col_expr(ai_question::Column::State, Expr::value(state))
        .col_expr(ai_question::Column::Answer, Expr::value(answer.and_then(|a| serde_json::to_string(&a).ok())))
        .col_expr(ai_question::Column::AnsweredAt, Expr::value(done.clone()))
        .col_expr(ai_question::Column::DeliveredAt, Expr::value(done))
        .col_expr(ai_question::Column::AnsweredBy, Expr::value(None::<String>))
        .col_expr(ai_question::Column::DefaultAt, Expr::value(default_at))
        .filter(ai_question::Column::Id.eq(id))
        .filter(ai_question::Column::State.eq("answering"))
        .filter(ai_question::Column::AnsweredAt.eq(row.answered_at.clone()))
        .exec(&session)
        .await?;
    session.commit().await?;
    if updated.rows_affected == 0 {
        return Err(Error::Conflict("Already sent".to_string()));
    }
    let row = find(&session, id).await?;
    publish(&row.id, &row.state).await;
    Ok(row)
}

/// "Later": remind in ten minutes, and do not take the suggestion before then plus the waiting time.
///
/// # Errors
/// `NotFound`; `Conflict` when the question is no longer open.
pub async fn later(id: &str) -> Result<ai_question::Model, Error> {
    let session = database::session();
    let row = find(&session, id).await?;
    if row.state != "open" {
        return Err(refusal(&row));
    }
    let remind = kb_base::time::now() + Duration::minutes(LATER_MINUTES);
    let wait = wait_minutes(&session, &row.project_id).await?;
    let default_at = row.default_at.as_deref().and_then(at).filter(|_| wait > 0);
    let default_at = default_at.map(|old| iso(old.max(remind + Duration::minutes(wait))));
    let updated = ai_question::Entity::update_many()
        .col_expr(ai_question::Column::RemindAt, Expr::value(Some(iso(remind))))
        .col_expr(ai_question::Column::DefaultAt, Expr::value(default_at))
        .filter(ai_question::Column::Id.eq(id))
        .filter(ai_question::Column::State.eq("open"))
        .exec(&session)
        .await?;
    session.commit().await?;
    let row = find(&session, id).await?;
    if updated.rows_affected == 0 {
        return Err(refusal(&row));
    }
    publish(&row.id, &row.state).await;
    Ok(row)
}

/// Withdraws questions of the board that are not needed any more, as they were read.
pub(crate) async fn withdraw(session: &Session, rows: Vec<ai_question::Model>) -> Result<(), DbErr> {
    set_withdrawn(session, rows).await
}

/// Writes what an open question of the board says now. Nothing happens when it says so already, or was answered
/// meanwhile.
pub(crate) async fn rewrite(
    session: &Session,
    row: &ai_question::Model,
    ask: &Ask,
    action: &Value,
) -> Result<(), DbErr> {
    let options = serde_json::to_string(&ask.options).unwrap_or_else(|_| "[]".to_string());
    let action = kb_base::pyjson::dumps(action);
    if row.text == ask.text && row.options == options && row.action.as_deref() == Some(action.as_str()) {
        return Ok(());
    }
    let updated = ai_question::Entity::update_many()
        .col_expr(ai_question::Column::Text, Expr::value(ask.text.clone()))
        .col_expr(ai_question::Column::Options, Expr::value(options))
        .col_expr(ai_question::Column::Action, Expr::value(action))
        .filter(ai_question::Column::Id.eq(row.id.as_str()))
        .filter(ai_question::Column::State.eq("open"))
        .exec(session)
        .await?;
    session.commit().await?;
    if updated.rows_affected > 0 {
        publish(&row.id, "open").await;
    }
    Ok(())
}

/// Writes beside a question of the board what came of its answer. False: it was answered again since `row` was read, and
/// nothing was written.
pub(crate) async fn set_action(session: &Session, row: &ai_question::Model, action: &Value) -> Result<bool, DbErr> {
    let updated = ai_question::Entity::update_many()
        .col_expr(ai_question::Column::Action, Expr::value(kb_base::pyjson::dumps(action)))
        .filter(ai_question::Column::Id.eq(row.id.as_str()))
        .filter(ai_question::Column::State.eq(row.state.as_str()))
        .filter(ai_question::Column::DeliveredAt.eq(row.delivered_at.clone()))
        .exec(session)
        .await?;
    session.commit().await?;
    if updated.rows_affected > 0 {
        publish(&row.id, &row.state).await;
    }
    Ok(updated.rows_affected > 0)
}

async fn set_withdrawn(session: &Session, rows: Vec<ai_question::Model>) -> Result<(), DbErr> {
    for row in rows {
        let updated = ai_question::Entity::update_many()
            .col_expr(ai_question::Column::State, Expr::value("withdrawn"))
            .filter(ai_question::Column::Id.eq(row.id.as_str()))
            .filter(ai_question::Column::State.eq(row.state.as_str()))
            .exec(session)
            .await?;
        session.commit().await?;
        if updated.rows_affected > 0 {
            publish(&row.id, "withdrawn").await;
        }
    }
    Ok(())
}

async fn waiting(
    session: &Session,
    column: ai_question::Column,
    value: &str,
) -> Result<Vec<ai_question::Model>, DbErr> {
    ai_question::Entity::find()
        .filter(column.eq(value))
        .filter(ai_question::Column::State.is_in(["open", "answering"]))
        .order_by_asc(ai_question::Column::AskedAt)
        .all(session)
        .await
}

/// The run was cancelled: its open questions are withdrawn, and so are the answers it has not been given. A stopped
/// run must not be started again by them.
pub async fn withdraw_for_run(run_id: &str) -> Result<(), DbErr> {
    let session = database::session();
    let run = ai_run::Entity::find_by_id(run_id).one(&session).await?;
    // the board closed under the run: an answer the person gave stays, and reaches the ticket's team later
    if delivery::closed_with_board(run.as_ref()) {
        let open = ai_question::Entity::find()
            .filter(ai_question::Column::RunId.eq(run_id))
            .filter(ai_question::Column::State.eq("open"))
            .all(&session)
            .await?;
        return set_withdrawn(&session, open).await;
    }
    let not_sent = Condition::all()
        .add(ai_question::Column::State.is_in(["answered", "defaulted"]))
        .add(ai_question::Column::DeliveredAt.is_null());
    let rows = ai_question::Entity::find()
        .filter(ai_question::Column::RunId.eq(run_id))
        .filter(Condition::any().add(ai_question::Column::State.is_in(["open", "answering"])).add(not_sent))
        .all(&session)
        .await?;
    set_withdrawn(&session, rows).await
}

/// The ticket is being deleted: its open questions are withdrawn.
pub async fn withdraw_for_ticket(ticket_id: &str) -> Result<(), DbErr> {
    let session = database::session();
    let rows = waiting(&session, ai_question::Column::TicketId, ticket_id).await?;
    set_withdrawn(&session, rows).await
}

/// A person wrote the answer in words in the ticket chat: every open question of the run that stops its work closes
/// with those words, without the ten seconds. A question already answered by a click keeps that answer, which goes
/// with the resume. Returns what was written, to take it back when the words are refused.
async fn close_for_run(run_id: &str, by: &str, text: &str) -> Result<Outbox, DbErr> {
    let outbox = outbox_for_words(run_id, text).await?;
    let session = database::session();
    let mut closed = Outbox { send: Vec::new(), ..outbox };
    closed.write(&session, by).await?;
    for row in waiting(&session, ai_question::Column::RunId, run_id).await? {
        if row.level != "stops" || row.state != "answering" {
            continue;
        }
        ai_question::Entity::update_many()
            .col_expr(ai_question::Column::State, Expr::value("answered"))
            .filter(ai_question::Column::Id.eq(row.id.as_str()))
            .filter(ai_question::Column::State.eq("answering"))
            .exec(&session)
            .await?;
        closed.send.push(row);
    }
    session.commit().await?;
    publish_run_rows(run_id).await?;
    Ok(closed)
}

async fn publish_run_rows(run_id: &str) -> Result<(), DbErr> {
    let session = database::session();
    for row in ai_question::Entity::find().filter(ai_question::Column::RunId.eq(run_id)).all(&session).await? {
        publish(&row.id, &row.state).await;
    }
    Ok(())
}

/// Give a ticket's team the chat's `note`. When its run waits for an answer, the person's own words `text` close its
/// questions, and the note answers it.
///
/// # Errors
/// What [`runs::deliver_to_ticket`] refuses (a check works in the folder, for one): a run that still waits then has
/// its questions as they were, so the same words can be sent again.
pub async fn deliver_from_chat(
    ticket_id: &str,
    by: &str,
    text: &str,
    note: &str,
) -> Result<Map<String, Value>, RunError> {
    let asking = kb_ai::store::active_runs(&database::session(), None, Some(ticket_id)).await?;
    let closed = match asking.into_iter().next().filter(|run| run.state == "needs_input") {
        Some(run) => Some((close_for_run(&run.id, by, text).await?, run.id)),
        None => None,
    };
    let delivered = runs::deliver_to_ticket(ticket_id, note, by, "message", 0).await;
    if let (Err(_), Some((closed, run_id))) = (&delivered, closed) {
        // no resume may read the rows while they go back
        let _one = RESUME.lock().await;
        let session = database::session();
        let run = ai_run::Entity::find_by_id(run_id.as_str()).one(&session).await?;
        if run.is_some_and(|run| run.state == "needs_input") {
            closed.take_back(&session).await?;
            session.commit().await?;
            publish_run_rows(&run_id).await?;
        }
    }
    delivered
}

/// The ticket's row, for the comment of an answer.
pub(crate) async fn ticket_of(session: &Session, id: &str) -> Result<Option<ticket::Model>, DbErr> {
    ticket::Entity::find_by_id(id).one(session).await
}

/// `answer_of`, or the parsed JSON of a column that holds one.
pub(crate) fn object(text: Option<&str>) -> Map<String, Value> {
    match loads(text, json!({})) {
        Value::Object(map) => map,
        _ => Map::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn option(label: &str) -> Value {
        json!({"label": label})
    }

    #[test]
    fn the_older_option_fields_still_work_and_one_option_is_suggested() {
        let list = [
            json!({"label": "Leave it", "description": "Ships now", "recommended": true}),
            json!({"key": "1", "label": "Retry", "cost": "Two hours", "suggested": true}),
            json!("Ask Bo"),
            json!({"label": "  "}),
        ];
        let got = choices_of(&list);
        assert_eq!(got.len(), 3);
        assert_eq!((got[0].key.as_str(), got[0].cost.as_str(), got[0].suggested), ("1", "Ships now", true));
        assert_eq!((got[1].key.as_str(), got[1].cost.as_str(), got[1].suggested), ("2", "Two hours", false));
        assert_eq!((got[2].key.as_str(), got[2].label.as_str()), ("3", "Ask Bo"));
    }

    #[test]
    fn an_ask_of_a_report_is_a_text_or_an_object() {
        assert_eq!(ask_of(&json!("  Which? ")).map(|a| a.text), Some("Which?".to_string()));
        assert_eq!(ask_of(&json!("   ")), None);
        assert_eq!(ask_of(&json!(3)), None);
        let ask = ask_of(&json!({"question": "Which?", "level": "can_wait", "options": [option("A")]})).unwrap();
        // nothing suggested: nothing to go on with
        assert_eq!(ask.level, Level::Stops);
        let ask = ask_of(&json!({"text": "Which?", "level": "can_wait", "reversible": true,
                                 "options": [{"label": "A", "suggested": true}]}))
        .unwrap();
        assert_eq!((ask.level, ask.reversible), (Level::CanWait, true));
        let many: Vec<Value> = (0..8).map(|n| json!({"label": n.to_string(), "suggested": n == 7})).collect();
        let ask = ask_of(&json!({"text": "Which?", "options": many})).unwrap();
        assert_eq!(ask.options.len(), MAX_OPTIONS);
        assert!(ask.options.iter().any(|o| o.suggested));
    }
}
