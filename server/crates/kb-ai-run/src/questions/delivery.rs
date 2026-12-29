//! What time and answers do to questions: an answer goes out after its ten seconds, a suggestion is taken after the
//! waiting time, a waiting run is resumed once with all its answers, and after a stop nothing is lost.

use std::collections::{BTreeMap, HashMap};
use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, LazyLock, Mutex, PoisonError};

use chrono::{DateTime, Duration, Utc};
use kb_board::tickets as svc_tickets;
use kb_db::Session;
use kb_db::database;
use kb_db::entities::{ai_chat, ai_chat_message, ai_question, ai_run, project};
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{ActiveModelTrait, ActiveValue::Set, ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use serde_json::{Map, Value, json};

use super::{
    Answer, Ask, Level, UNDO_SECONDS, WAKE_GRACE_MINUTES, add_for_run, answer_of, at, choices, choices_of, clip, iso,
    object, publish, ticket_changed, ticket_of, wait_minutes, waiting, withdraw_for_run, withdraw_for_ticket,
};
use crate::runs::{self, ENDED, RunError};

/// What an answered question of the board makes it do (`action.kind`).
pub type ActionHandler =
    Arc<dyn Fn(ai_question::Model, Answer) -> Pin<Box<dyn Future<Output = Result<(), String>> + Send>> + Send + Sync>;

static HANDLERS: LazyLock<Mutex<HashMap<String, ActionHandler>>> = LazyLock::new(Mutex::default);

/// One resume at a time: two answers that arrive together must not start a waiting run twice.
pub(crate) static RESUME: LazyLock<tokio::sync::Mutex<()>> = LazyLock::new(tokio::sync::Mutex::default);

/// The last tick on the computer's own clock: a long gap means it slept (or the board was stopped).
static LAST_TICK: Mutex<Option<DateTime<Utc>>> = Mutex::new(None);

/// A gap between two ticks longer than this is a sleep; ticks come every two seconds.
const SLEEP_GAP_SECONDS: i64 = 60;

/// Register what answers to the board's questions of one `action.kind` do. Called once, at startup.
pub fn register_action(kind: &str, handler: ActionHandler) {
    HANDLERS.lock().unwrap_or_else(PoisonError::into_inner).insert(kind.to_string(), handler);
}

/// The registered handler; a debug build also knows `test`, which writes what it got on the ticket.
fn handler_of(kind: &str) -> Option<ActionHandler> {
    let registered = HANDLERS.lock().unwrap_or_else(PoisonError::into_inner).get(kind).cloned();
    if registered.is_some() || !cfg!(debug_assertions) || kind != "test" {
        return registered;
    }
    Some(Arc::new(|row: ai_question::Model, answer: Answer| {
        Box::pin(async move {
            let text = format!(
                "Test action: {} {}",
                answer.key.as_deref().unwrap_or(""),
                answer.text.as_deref().unwrap_or("")
            );
            comment(row.ticket_id.as_deref(), "board", &text, &row.id).await.map_err(|e| e.to_string())
        })
    }))
}

/// One pass, in the process that owns the runs. A step that fails is logged and does not hold the others back.
pub async fn tick() -> Result<(), RunError> {
    let slept = {
        let mut last = LAST_TICK.lock().unwrap_or_else(PoisonError::into_inner);
        let real = Utc::now(); // real time: how long the computer itself was away, which a test's clock does not say
        let slept = last.is_none_or(|l| (real - l).num_seconds() > SLEEP_GAP_SECONDS);
        *last = Some(real);
        slept
    };
    logged("send", send_answering(Some(kb_base::time::now() - Duration::seconds(UNDO_SECONDS))).await);
    logged("remind", remind().await);
    // before any suggestion is taken: one whose time passed while the computer was away waits
    if slept {
        after_wake().await?;
    }
    logged("suggestion", take_suggestions().await);
    logged("done tickets", close_done().await);
    logged("withdraw", withdraw_gone().await);
    deliver().await
}

fn logged<E: std::fmt::Display>(what: &str, result: Result<(), E>) {
    if let Err(err) = result {
        tracing::error!(target: "kanban.ai.runs", "The pass over the questions, step “{what}”, failed: {err}");
    }
}

/// The computer woke (or the board started): a suggestion whose time passed meanwhile waits five more minutes.
pub async fn after_wake() -> Result<(), DbErr> {
    let session = database::session();
    let now = kb_base::time::now();
    for row in open_rows(&session).await? {
        if row.default_at.as_deref().and_then(at).is_some_and(|t| t <= now) {
            postpone(&session, &row.id, now + Duration::minutes(WAKE_GRACE_MINUTES)).await?;
        }
    }
    Ok(())
}

/// At startup: an answer given just before the stop goes out, and a run that waits since before questions had rows
/// gets its rows.
pub async fn recover() -> Result<(), RunError> {
    send_answering(None).await?;
    let session = database::session();
    let waiting = ai_run::Entity::find().filter(ai_run::Column::State.eq("needs_input")).all(&session).await?;
    for run in waiting {
        let has = ai_question::Entity::find()
            .filter(ai_question::Column::RunId.eq(run.id.as_str()))
            .one(&session)
            .await?
            .is_some();
        if !has {
            backfill(&session, &run).await?;
        }
    }
    after_wake().await?;
    Ok(())
}

/// The rows of a question as `ai_run.question` holds it.
async fn backfill(session: &Session, run: &ai_run::Model) -> Result<(), DbErr> {
    let question = object(run.question.as_deref());
    let list = |key: &str| question.get(key).and_then(Value::as_array).cloned().unwrap_or_default();
    let mut details = list("option_details");
    if details.is_empty() {
        details = list("options");
    }
    let mut texts = vec![(question.get("text").cloned().unwrap_or(Value::Null), choices_of(&details))];
    texts.extend(list("more").into_iter().map(|t| (t, Vec::new())));
    let asks: Vec<Ask> = texts
        .into_iter()
        .filter_map(|(text, options)| {
            let text = text.as_str().filter(|t| !t.is_empty())?.to_string();
            Some(Ask { text, options, level: Level::Stops, reversible: false })
        })
        .collect();
    add_for_run(session, run, &asks).await
}

async fn open_rows(session: &Session) -> Result<Vec<ai_question::Model>, DbErr> {
    ai_question::Entity::find()
        .filter(ai_question::Column::State.eq("open"))
        .order_by_asc(ai_question::Column::AskedAt)
        .all(session)
        .await
}

/// `answering` rows answered at or before `until` (None: all of them) are `answered`.
async fn send_answering(until: Option<DateTime<Utc>>) -> Result<(), DbErr> {
    let session = database::session();
    let rows = ai_question::Entity::find().filter(ai_question::Column::State.eq("answering")).all(&session).await?;
    for row in rows {
        if until.is_some_and(|until| row.answered_at.as_deref().and_then(at).is_some_and(|t| t > until)) {
            continue;
        }
        // the same answer only: one taken back and given again keeps its own ten seconds
        let updated = ai_question::Entity::update_many()
            .col_expr(ai_question::Column::State, Expr::value("answered"))
            .filter(ai_question::Column::Id.eq(row.id.as_str()))
            .filter(ai_question::Column::State.eq("answering"))
            .filter(ai_question::Column::AnsweredAt.eq(row.answered_at.clone()))
            .exec(&session)
            .await?;
        session.commit().await?;
        if updated.rows_affected > 0 {
            publish(&row.id, "answered").await;
        }
    }
    Ok(())
}

/// Tell again about a question put off with "Later", once its time has come.
async fn remind() -> Result<(), DbErr> {
    let session = database::session();
    let now = kb_base::time::now();
    for row in open_rows(&session).await? {
        if row.remind_at.as_deref().and_then(at).is_none_or(|t| t > now) {
            continue;
        }
        ai_question::Entity::update_many()
            .col_expr(ai_question::Column::RemindAt, Expr::value(None::<String>))
            .filter(ai_question::Column::Id.eq(row.id.as_str()))
            .exec(&session)
            .await?;
        session.commit().await?;
        publish(&row.id, "open").await;
        if let Some(run_id) = row.run_id.as_deref() {
            kb_notify::on_question_reminder(run_id, &row.text).await;
        }
    }
    Ok(())
}

/// A question that stops the work, can be undone, has a suggestion and waited long enough takes the suggestion.
async fn take_suggestions() -> Result<(), DbErr> {
    let session = database::session();
    let now = kb_base::time::now();
    for row in open_rows(&session).await? {
        let due = row.default_at.as_deref().and_then(at).is_some_and(|t| t <= now);
        if !due || row.level != "stops" || !row.reversible {
            continue;
        }
        // the setting may have been turned to "never" since the question was asked
        if wait_minutes(&session, &row.project_id).await? == 0 {
            continue;
        }
        // nothing goes on by itself while a pause, a limit or a full team would keep the run queued
        if held(&session, row.run_id.as_deref()).await? {
            postpone(&session, &row.id, now + Duration::minutes(WAKE_GRACE_MINUTES)).await?;
            continue;
        }
        take_suggestion(&session, &row, false).await?;
    }
    Ok(())
}

/// Whether the run of a question would be kept from starting now.
async fn held(session: &Session, run_id: Option<&str>) -> Result<bool, DbErr> {
    let Some(run_id) = run_id else { return Ok(false) };
    let Some(run) = ai_run::Entity::find_by_id(run_id).one(session).await? else { return Ok(false) };
    Ok(runs::held(session, &run).await?.is_some())
}

/// Move the time an open question takes its suggestion.
async fn postpone(session: &Session, id: &str, to: DateTime<Utc>) -> Result<(), DbErr> {
    ai_question::Entity::update_many()
        .col_expr(ai_question::Column::DefaultAt, Expr::value(Some(iso(to))))
        .filter(ai_question::Column::Id.eq(id))
        .filter(ai_question::Column::State.eq("open"))
        .exec(session)
        .await?;
    session.commit().await?;
    publish(id, "open").await;
    Ok(())
}

/// Close a row with its suggestion. `delivered`: nobody has to be told.
async fn take_suggestion(session: &Session, row: &ai_question::Model, delivered: bool) -> Result<(), DbErr> {
    let suggestion = choices(row).into_iter().find(|c| c.suggested);
    let answer = suggestion.map(|c| Answer { key: Some(c.key), label: Some(c.label), ..Answer::default() });
    let now = kb_base::time::now_iso();
    let updated = ai_question::Entity::update_many()
        .col_expr(ai_question::Column::State, Expr::value("defaulted"))
        .col_expr(ai_question::Column::Answer, Expr::value(answer.and_then(|a| serde_json::to_string(&a).ok())))
        .col_expr(ai_question::Column::AnsweredAt, Expr::value(Some(now.clone())))
        .col_expr(ai_question::Column::DeliveredAt, Expr::value(delivered.then_some(now)))
        .filter(ai_question::Column::Id.eq(row.id.as_str()))
        .filter(ai_question::Column::State.eq("open"))
        .exec(session)
        .await?;
    session.commit().await?;
    if updated.rows_affected > 0 {
        publish(&row.id, "defaulted").await;
    }
    Ok(())
}

/// A question that could wait closes when its ticket is done.
async fn close_done() -> Result<(), DbErr> {
    let session = database::session();
    for row in open_rows(&session).await? {
        let Some(ticket_id) = row.ticket_id.as_deref().filter(|_| row.level == "can_wait") else { continue };
        let done =
            ticket_of(&session, ticket_id).await?.is_some_and(|t| matches!(t.status.as_str(), "done" | "wont_do"));
        if done {
            take_suggestion(&session, &row, true).await?;
        }
    }
    Ok(())
}

/// Questions whose ticket is gone or whose run was cancelled ask no more.
async fn withdraw_gone() -> Result<(), DbErr> {
    let rows = {
        let session = database::session();
        ai_question::Entity::find()
            .filter(ai_question::Column::State.is_in(["open", "answering"]))
            .all(&session)
            .await?
    };
    for row in rows {
        let session = database::session();
        if let Some(ticket_id) = row.ticket_id.as_deref()
            && ticket_of(&session, ticket_id).await?.is_none()
        {
            withdraw_for_ticket(ticket_id).await?;
        } else if let Some(run_id) = row.run_id.as_deref()
            && ai_run::Entity::find_by_id(run_id).one(&session).await?.is_some_and(|r| r.state == "cancelled")
        {
            withdraw_for_run(run_id).await?;
        }
    }
    Ok(())
}

/// Mark an answer as read by whoever asked it.
pub(crate) async fn claim_read(row: &ai_question::Model) -> Result<bool, DbErr> {
    claim(&database::session(), row).await
}

/// Mark a row as sent, unless someone else did or its answer changed since it was read. True: the caller sends it.
async fn claim(session: &Session, row: &ai_question::Model) -> Result<bool, DbErr> {
    let state = if row.state == "answering" { "answered" } else { row.state.as_str() };
    let updated = ai_question::Entity::update_many()
        .col_expr(ai_question::Column::State, Expr::value(state))
        .col_expr(ai_question::Column::DeliveredAt, Expr::value(Some(kb_base::time::now_iso())))
        .filter(ai_question::Column::Id.eq(row.id.as_str()))
        .filter(ai_question::Column::State.eq(row.state.as_str()))
        .filter(ai_question::Column::AnsweredAt.eq(row.answered_at.clone()))
        .filter(ai_question::Column::DeliveredAt.is_null())
        .exec(session)
        .await?;
    session.commit().await?;
    Ok(updated.rows_affected > 0)
}

async fn unclaim(row: &ai_question::Model) -> Result<(), DbErr> {
    let session = database::session();
    ai_question::Entity::update_many()
        .col_expr(ai_question::Column::DeliveredAt, Expr::value(None::<String>))
        .filter(ai_question::Column::Id.eq(row.id.as_str()))
        .exec(&session)
        .await?;
    session.commit().await
}

async fn unsent(run_id: Option<&str>) -> Result<Vec<ai_question::Model>, DbErr> {
    let session = database::session();
    let mut query = ai_question::Entity::find()
        .filter(ai_question::Column::State.is_in(["answered", "defaulted"]))
        .filter(ai_question::Column::DeliveredAt.is_null());
    if let Some(run_id) = run_id {
        query = query.filter(ai_question::Column::RunId.eq(run_id));
    }
    query.order_by_asc(ai_question::Column::AskedAt).all(&session).await
}

/// The answers a resume carries. It is written in the transaction that starts the run again, so a stop of the board
/// or an error between the two can neither lose them nor send them twice.
#[derive(Debug, Default)]
pub(crate) struct Outbox {
    /// rows whose answers are in the note
    pub send: Vec<ai_question::Model>,
    /// open rows that close with the person's own words
    pub close: Vec<ai_question::Model>,
    /// those words
    pub words: String,
}

impl Outbox {
    /// Write it in the caller's transaction, which commits. False: a row changed since it was read (an Undo, another
    /// click, another delivery), so what the caller composed is stale: it rolls back and reads again.
    pub(crate) async fn write(&self, session: &Session, by: &str) -> Result<bool, DbErr> {
        let mut as_read = true;
        for row in &self.send {
            let state = if row.state == "answering" { "answered" } else { row.state.as_str() };
            let written = ai_question::Entity::update_many()
                .col_expr(ai_question::Column::State, Expr::value(state))
                .col_expr(ai_question::Column::DeliveredAt, Expr::value(Some(kb_base::time::now_iso())))
                .filter(ai_question::Column::Id.eq(row.id.as_str()))
                .filter(ai_question::Column::State.eq(row.state.as_str()))
                .filter(ai_question::Column::AnsweredAt.eq(row.answered_at.clone()))
                .filter(ai_question::Column::DeliveredAt.is_null())
                .exec(session)
                .await?;
            as_read &= written.rows_affected > 0;
        }
        let answer = Answer { text: Some(self.words.clone()), ..Answer::default() };
        for row in &self.close {
            let now = kb_base::time::now_iso();
            let written = ai_question::Entity::update_many()
                .col_expr(ai_question::Column::State, Expr::value("answered"))
                .col_expr(ai_question::Column::Answer, Expr::value(serde_json::to_string(&answer).ok()))
                .col_expr(ai_question::Column::AnsweredAt, Expr::value(Some(now.clone())))
                .col_expr(ai_question::Column::AnsweredBy, Expr::value(Some(by.to_string())))
                .col_expr(ai_question::Column::DeliveredAt, Expr::value(Some(now)))
                .col_expr(ai_question::Column::RemindAt, Expr::value(None::<String>))
                .filter(ai_question::Column::Id.eq(row.id.as_str()))
                .filter(ai_question::Column::State.eq("open"))
                .exec(session)
                .await?;
            as_read &= written.rows_affected > 0;
        }
        Ok(as_read)
    }

    /// Undo [`Outbox::write`] in the caller's transaction: the rows are again as they were read, but for one that a
    /// person has changed since.
    pub(crate) async fn take_back(&self, session: &Session) -> Result<(), DbErr> {
        for row in self.send.iter().chain(&self.close) {
            let written = if row.state == "defaulted" { "defaulted" } else { "answered" };
            ai_question::Entity::update_many()
                .col_expr(ai_question::Column::State, Expr::value(row.state.clone()))
                .col_expr(ai_question::Column::Answer, Expr::value(row.answer.clone()))
                .col_expr(ai_question::Column::AnsweredAt, Expr::value(row.answered_at.clone()))
                .col_expr(ai_question::Column::AnsweredBy, Expr::value(row.answered_by.clone()))
                .col_expr(ai_question::Column::DeliveredAt, Expr::value(row.delivered_at.clone()))
                .col_expr(ai_question::Column::RemindAt, Expr::value(row.remind_at.clone()))
                .filter(ai_question::Column::Id.eq(row.id.as_str()))
                .filter(ai_question::Column::State.eq(written))
                .exec(session)
                .await?;
        }
        Ok(())
    }

    /// Tell the screens, after the commit.
    pub(crate) async fn publish(&self) {
        for row in self.send.iter().chain(&self.close) {
            let state = if row.state == "defaulted" { "defaulted" } else { "answered" };
            publish(&row.id, state).await;
        }
    }
}

/// What the words a person typed to a waiting run settle: the open questions that stop its work, and every answer it
/// has not been given, one still in its ten seconds included.
pub(crate) async fn outbox_for_words(run_id: &str, text: &str) -> Result<Outbox, DbErr> {
    let mut outbox = Outbox {
        send: unsent(Some(run_id)).await?,
        close: Vec::new(),
        words: clip(kb_base::pytext::strip(text), 8000),
    };
    let session = database::session();
    for row in waiting(&session, ai_question::Column::RunId, run_id).await? {
        match row.state.as_str() {
            _ if row.level != "stops" => {}
            "open" => outbox.close.push(row),
            _ => outbox.send.push(row),
        }
    }
    Ok(outbox)
}

/// The suggestion the work already goes on with, picked again: there is nothing to say.
fn says_nothing_new(row: &ai_question::Model) -> bool {
    let Some(answer) = answer_of(row) else { return false };
    (answer.change || row.level == "can_wait")
        && answer.text.is_none()
        && answer.key.is_some_and(|key| choices(row).iter().any(|c| c.suggested && c.key == key))
}

/// Send what has an answer and has not arrived. What fails for one run is logged and tried again on the next pass.
async fn deliver() -> Result<(), RunError> {
    let mut by_run: BTreeMap<String, Vec<ai_question::Model>> = BTreeMap::new();
    for row in unsent(None).await? {
        if let Some(client) = crate::outside::asker_client(&row) {
            logged("answer to an AI from outside", deliver_outside(row, &client).await);
            continue;
        }
        if row.state == "answered" && says_nothing_new(&row) {
            claim(&database::session(), &row).await?;
            continue;
        }
        match row.run_id.clone().filter(|_| row.action.is_none()) {
            Some(run_id) => by_run.entry(run_id).or_default().push(row),
            None => logged("answer of the board", deliver_alone(row).await),
        }
    }
    for (run_id, rows) in by_run {
        logged("answers of a run", deliver_run(&run_id, rows).await);
    }
    Ok(())
}

/// Whether the board stopped this run because it was closing: nobody decided that its answers should be dropped.
pub(crate) fn closed_with_board(run: Option<&ai_run::Model>) -> bool {
    run.is_some_and(|r| r.stop_code.as_deref() == Some(runs::BOARD_CLOSED))
}

async fn deliver_run(run_id: &str, rows: Vec<ai_question::Model>) -> Result<(), RunError> {
    let run = {
        let session = database::session();
        ai_run::Entity::find_by_id(run_id).one(&session).await?
    };
    match run.as_ref().map(|r| r.state.as_str()) {
        Some("needs_input") => resume_waiting(run_id).await?,
        // stopped by a person: nothing may start it again (one the board stopped as it closed is just over)
        Some("cancelled") if !closed_with_board(run.as_ref()) => withdraw_for_run(run_id).await?,
        // still going: a question that stops it waits until it parks; a changed one is said at once
        Some(state) if !ENDED.contains(&state) => {
            for row in &rows {
                if row.level == "can_wait" || answer_of(row).is_some_and(|a| a.change) {
                    tell_running(run_id, row).await?;
                }
            }
        }
        // over: a suggestion nobody waits for is not news, an answer goes to the ticket's team
        _ => {
            for row in &rows {
                tell_ticket(row).await?;
            }
        }
    }
    Ok(())
}

/// An answer to an AI from outside: it reads it with `ask_person(action='check')`. Once that connection has been silent
/// for longer than it counts as at work, the answer is written on its ticket instead. A suggestion the board took for
/// it is nobody's answer, so nothing is written.
async fn deliver_outside(row: ai_question::Model, client: &str) -> Result<(), RunError> {
    let session = database::session();
    // only a change back to what the asker already read says nothing: a first answer is news to an outside AI
    let change = answer_of(&row).is_some_and(|a| a.change);
    if row.state != "answered" || (change && says_nothing_new(&row)) {
        claim(&session, &row).await?;
        return Ok(());
    }
    // a changed suggestion was read already, as `defaulted`: nobody checks for it again, so it is written at once
    let caller = crate::outside::find(client).await?;
    let at_work = caller.is_some_and(|c| crate::outside::at_work(&c.last_seen, kb_base::time::now()));
    if at_work && !change {
        return Ok(());
    }
    let Some(mut answer) = answer_of(&row) else {
        claim(&session, &row).await?;
        return Ok(());
    };
    if !claim(&session, &row).await? {
        return Ok(());
    }
    if row.ticket_id.is_none() {
        return Ok(());
    }
    let before = serde_json::to_string(&answer).ok();
    answer.gone = !at_work;
    ai_question::Entity::update_many()
        .col_expr(ai_question::Column::Answer, Expr::value(serde_json::to_string(&answer).ok()))
        .filter(ai_question::Column::Id.eq(row.id.as_str()))
        .exec(&session)
        .await?;
    session.commit().await?;
    let label = object(Some(&row.asker)).get("label").and_then(Value::as_str).unwrap_or_default().to_string();
    let by = row.answered_by.clone().unwrap_or_else(|| "board".to_string());
    let text = format!("**Answer** to {label}, who asked “{}”:\n{}", row.text, answer.words());
    if let Err(err) = comment(row.ticket_id.as_deref(), &by, &text, &row.id).await {
        // not written: the card must not say that it is, and it is tried again. One write, so that a busy database
        // cannot keep half of it
        ai_question::Entity::update_many()
            .col_expr(ai_question::Column::Answer, Expr::value(before))
            .col_expr(ai_question::Column::DeliveredAt, Expr::value(None::<String>))
            .filter(ai_question::Column::Id.eq(row.id.as_str()))
            .exec(&session)
            .await?;
        session.commit().await?;
        return Err(err);
    }
    publish(&row.id, "answered").await;
    Ok(())
}

/// A question of the board, or one with no run.
async fn deliver_alone(row: ai_question::Model) -> Result<(), RunError> {
    let Some(action) = row.action.as_deref() else { return tell_ticket(&row).await };
    let session = database::session();
    if !claim(&session, &row).await? {
        return Ok(());
    }
    let kind = object(Some(action)).get("kind").and_then(Value::as_str).unwrap_or("").to_string();
    let (Some(handler), Some(answer)) = (handler_of(&kind), answer_of(&row)) else {
        tracing::warn!(target: "kanban.ai.runs", "No handler for the answer of question {}", row.id);
        return Ok(());
    };
    let (id, ticket_id, words) = (row.id.clone(), row.ticket_id.clone(), answer.words());
    if let Err(err) = handler(row, answer).await {
        tracing::error!(target: "kanban.ai.runs", "The answer of question {id} could not be carried out: {err}");
        // the card says "Sent": say on the ticket that nothing came of it
        let text = format!("The answer “{words}” could not be carried out: {err}");
        comment(ticket_id.as_deref(), "board", &text, &id).await?;
    }
    Ok(())
}

/// Resume a waiting run with all its answers, once every question that stops it has one.
async fn resume_waiting(run_id: &str) -> Result<(), RunError> {
    let _one = RESUME.lock().await;
    let rows = {
        let session = database::session();
        let run = ai_run::Entity::find_by_id(run_id).one(&session).await?;
        let Some(run) = run.filter(|r| r.state == "needs_input") else { return Ok(()) };
        let still_open =
            waiting(&session, ai_question::Column::RunId, run_id).await?.iter().any(|r| r.level == "stops");
        if still_open {
            return Ok(());
        }
        let rows = unsent(Some(run_id)).await?;
        if !rows.iter().any(|r| r.level == "stops") {
            return Ok(());
        }
        // only the clock answered: that does not go past a pause, a limit or a full team
        if rows.iter().all(|r| r.state == "defaulted") && runs::held(&session, &run).await?.is_some() {
            return Ok(());
        }
        rows
    };
    let by = rows.iter().filter_map(|r| r.answered_by.clone()).next_back().unwrap_or_else(|| "board".to_string());
    let said = compose(&rows);
    let outbox = Outbox { send: rows, ..Outbox::default() };
    match runs::resume_run(run_id, &by, &said.comment, &said.answer, said.note, outbox).await {
        // a check works in the ticket's folder: the answers stay as they are and go out on a later pass
        Err(err) if err.to_string() == kb_ai_work::checks::BUSY_FOLDER => Ok(()),
        other => other.map(drop),
    }
}

/// What a resumed run and the ticket's comments are told.
#[derive(Debug, PartialEq, Eq)]
pub(crate) struct Said {
    pub comment: String,
    pub answer: String,
    pub note: String,
}

/// Who answered one row, in words.
fn who(row: &ai_question::Model) -> String {
    match row.answered_by.as_deref().filter(|_| row.state != "defaulted") {
        Some(name) => name.to_string(),
        None => "nobody answered in time, your suggestion".to_string(),
    }
}

/// The note of a resume: one answer as the old answer route says it, several as a list.
pub(crate) fn compose(rows: &[ai_question::Model]) -> Said {
    let words = |row: &ai_question::Model| answer_of(row).map(|a| a.words()).unwrap_or_default();
    let end = "Continue the work with this answer and finish as instructed.";
    if let [row] = rows {
        let answer = words(row);
        let asked = &row.text;
        let (comment, note) = if row.state == "defaulted" {
            (
                format!("**Answer:** {answer} (nobody answered in time: the board took the suggestion)"),
                format!(
                    "Nobody answered your question “{asked}” in time, so the board took your suggestion:\n{answer}\n\n{end}"
                ),
            )
        } else {
            let by = who(row);
            (format!("**Answer:** {answer}"), format!("{by} answered your question “{asked}”:\n{answer}\n\n{end}"))
        };
        return Said { comment, answer, note };
    }
    let list: Vec<String> = rows.iter().map(|r| format!("- {}: {}", r.text, words(r))).collect();
    let parts: Vec<String> = rows.iter().map(|r| format!("“{}” ({}):\n{}", r.text, who(r), words(r))).collect();
    Said {
        comment: format!("**Answers:**\n{}", list.join("\n")),
        answer: rows.iter().map(|r| format!("{}: {}", r.text, words(r))).collect::<Vec<_>>().join("\n"),
        note: format!(
            "Your questions are answered.\n\n{}\n\nContinue the work with these answers and finish as instructed.",
            parts.join("\n\n")
        ),
    }
}

/// What the team is told about an answer that arrives outside a resume.
fn message_of(row: &ai_question::Model) -> Option<(String, String)> {
    let answer = answer_of(row)?;
    let by = row.answered_by.clone().unwrap_or_else(|| "board".to_string());
    let words = answer.words();
    let suggested = choices(row).into_iter().find(|c| c.suggested).map(|c| c.label).unwrap_or_default();
    let took = if answer.change || row.level == "can_wait" {
        format!(" (you went on with “{suggested}”)")
    } else {
        String::new()
    };
    Some((by, format!("Answer to your question “{}”{took}:\n{words}", row.text)))
}

/// A comment on a ticket about a question.
pub(crate) async fn comment(ticket_id: Option<&str>, by: &str, text: &str, question_id: &str) -> Result<(), RunError> {
    let Some(ticket_id) = ticket_id else { return Ok(()) };
    let session = database::session();
    let mut meta = Map::new();
    meta.insert("question_id".into(), json!(question_id));
    svc_tickets::add_comment(&session, ticket_id, text, by, Some(&meta)).await?;
    ticket_changed().await;
    Ok(())
}

/// The message in the person's chat about the ticket, as if they had written it there.
async fn write_in_chat(session: &Session, ticket_id: &str, by: &str, text: &str) -> Result<(), DbErr> {
    let Some(ticket) = ticket_of(session, ticket_id).await? else { return Ok(()) };
    let found = ai_chat::Entity::find()
        .filter(ai_chat::Column::Scope.eq("ticket"))
        .filter(ai_chat::Column::ScopeId.eq(ticket_id))
        .filter(ai_chat::Column::Owner.eq(by))
        .order_by_desc(ai_chat::Column::UpdatedAt)
        .one(session)
        .await?;
    let chat_id = match found {
        Some(chat) => chat.id,
        None => {
            if project::Entity::find_by_id(ticket.project_id.as_str()).one(session).await?.is_none() {
                return Ok(());
            }
            let mut chat = ai_chat::new();
            chat.project_id = Set(ticket.project_id.clone());
            chat.owner = Set(by.to_string());
            chat.title = Set(ticket.title.chars().take(80).collect());
            chat.scope = Set("ticket".to_string());
            chat.scope_id = Set(Some(ticket_id.to_string()));
            chat.ticket_id = Set(Some(ticket_id.to_string()));
            chat.insert(session).await?.id
        }
    };
    let mut message = ai_chat_message::new();
    message.chat_id = Set(chat_id);
    message.role = Set("user".to_string());
    message.text = Set(text.to_string());
    message.state = Set("done".to_string());
    message.finished_at = Set(Some(kb_base::time::now_iso()));
    message.insert(session).await?;
    session.commit().await
}

/// A changed answer while the run goes on: a message into the run.
async fn tell_running(run_id: &str, row: &ai_question::Model) -> Result<(), RunError> {
    let session = database::session();
    if !claim(&session, row).await? {
        return Ok(());
    }
    let Some((by, text)) = message_of(row).filter(|_| row.state == "answered") else { return Ok(()) };
    if let Err(err) = runs::send_message(run_id, &text, &by, None, false).await {
        // it asked something else meanwhile: this goes with that resume
        unclaim(row).await?;
        return if err.is_run_error() { Ok(()) } else { Err(err) };
    }
    if let Some(ticket_id) = row.ticket_id.as_deref() {
        write_in_chat(&session, ticket_id, &by, &text).await?;
    }
    comment(row.ticket_id.as_deref(), &by, &format!("**Answer:** {text}"), &row.id).await
}

/// An answer to a run that is over, or to nobody's run: it goes to the ticket's team as a chat message would.
async fn tell_ticket(row: &ai_question::Model) -> Result<(), RunError> {
    let session = database::session();
    let said = message_of(row).filter(|_| row.state == "answered");
    let (Some((by, text)), Some(ticket_id)) = (said, row.ticket_id.as_deref()) else {
        claim(&session, row).await?;
        return Ok(());
    };
    // another run of the ticket waits for its own answer: a message would be taken as that
    let waits =
        kb_ai::store::active_runs(&session, None, Some(ticket_id)).await?.iter().any(|r| r.state == "needs_input");
    if waits || !claim(&session, row).await? {
        return Ok(());
    }
    if let Err(err) = write_in_chat(&session, ticket_id, &by, &text).await {
        unclaim(row).await?;
        return Err(err.into());
    }
    match runs::deliver_to_ticket(ticket_id, &text, &by, "message", 0).await {
        // with no team the note is the comment already
        Ok(out) if out.get("delivered").and_then(Value::as_str) == Some("comment") => {
            ticket_changed().await;
            Ok(())
        }
        Ok(_) => comment(Some(ticket_id), &by, &format!("**Answer:** {text}"), &row.id).await,
        Err(err) => {
            tracing::warn!(target: "kanban.ai.runs", "The answer of question {} did not reach the team: {err}", row.id);
            comment(Some(ticket_id), &by, &format!("**Answer:** {text}"), &row.id).await
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn insert(run_id: &str, state: &str, answer: Option<&str>) -> ai_question::Model {
        let session = database::session();
        let mut row = ai_question::new();
        row.project_id = Set("p1".to_string());
        row.run_id = Set(Some(run_id.to_string()));
        row.asker = Set("{}".to_string());
        row.level = Set("stops".to_string());
        row.text = Set(format!("{state}?"));
        row.state = Set(state.to_string());
        row.answer = Set(answer.map(str::to_string));
        row.answered_at = Set(answer.map(|_| kb_base::time::now_iso()));
        let row = row.insert(&session).await.expect("insert");
        session.commit().await.expect("commit");
        row
    }

    async fn now(row: &ai_question::Model) -> ai_question::Model {
        let session = database::session();
        ai_question::Entity::find_by_id(row.id.as_str()).one(&session).await.expect("read").expect("row")
    }

    async fn set(row: &ai_question::Model, column: ai_question::Column, value: &str) {
        let session = database::session();
        ai_question::Entity::update_many()
            .col_expr(column, Expr::value(value))
            .filter(ai_question::Column::Id.eq(row.id.as_str()))
            .exec(&session)
            .await
            .expect("update");
        session.commit().await.expect("commit");
    }

    async fn writes(outbox: Outbox) -> bool {
        let session = database::session();
        let as_read = outbox.write(&session, "user").await.expect("write");
        session.rollback().await.expect("rollback");
        as_read
    }

    fn sending(row: &ai_question::Model) -> Outbox {
        Outbox { send: vec![row.clone()], ..Outbox::default() }
    }

    // one test: the database of a process is set once
    #[tokio::test]
    #[allow(unsafe_code)] // the folders are set before anything of this test reads them
    async fn answers_are_not_written_stale_and_outlive_a_closing_board() {
        let dir = std::env::temp_dir().join(format!("kb-outbox-{}", std::process::id()));
        // SAFETY: no other test of this binary reads these variables
        unsafe {
            std::env::set_var("KANBAN_CONFIG_DIR", dir.join("config"));
            std::env::set_var("KANBAN_DB_PATH", dir.join("data").join("kanban.db"));
            std::env::remove_var("KANBAN_DATABASE_URL");
        }
        database::setup().await.expect("setup");
        database::init_db().await.expect("schema");
        let click = r#"{"key":"1","label":"Yes"}"#;

        // as read: written
        let row = insert("r1", "answering", Some(click)).await;
        assert!(writes(sending(&row)).await);
        // Undo between the read and the write
        set(&row, ai_question::Column::State, "open").await;
        assert!(!writes(sending(&row)).await, "an answer taken back is not sent");
        // the tick sent it in between
        let row = insert("r1", "answered", Some(click)).await;
        set(&row, ai_question::Column::DeliveredAt, "2026-01-01T00:00:00+00:00").await;
        assert!(!writes(sending(&row)).await, "an answer is not sent twice");
        // typed words would close a question that was clicked meanwhile
        let row = insert("r1", "open", None).await;
        set(&row, ai_question::Column::State, "answering").await;
        let words = Outbox { close: vec![row], words: "No".to_string(), ..Outbox::default() };
        assert!(!writes(words).await);
        // a check held the folder: what was written is taken back, but not what a person changed since
        let (clicked, open) = (insert("r1", "answering", Some(click)).await, insert("r1", "open", None).await);
        let taken = insert("r1", "defaulted", Some(click)).await;
        let outbox =
            Outbox { send: vec![clicked.clone(), taken.clone()], close: vec![open.clone()], words: "No".to_string() };
        let session = database::session();
        assert!(outbox.write(&session, "user").await.expect("write"));
        session.commit().await.expect("commit");
        assert_eq!(now(&open).await.state, "answered");
        set(&taken, ai_question::Column::State, "answering").await;
        outbox.take_back(&session).await.expect("take back");
        session.commit().await.expect("commit");
        assert_eq!((now(&clicked).await, now(&open).await), (clicked, open));
        assert_eq!(now(&taken).await.state, "answering");

        // the board closed under a run: the open question goes, the answer given stays and is delivered
        let session = database::session();
        let mut run = ai_run::new();
        run.id = Set("r2".to_string());
        run.project_id = Set("p1".to_string());
        run.member_id = Set("m1".to_string());
        run.state = Set("cancelled".to_string());
        run.stop_code = Set(Some(runs::BOARD_CLOSED.to_string()));
        run.insert(&session).await.expect("run");
        session.commit().await.expect("commit");
        let asked = insert("r2", "open", None).await;
        let clicked = insert("r2", "answering", Some(click)).await;
        withdraw_for_run("r2").await.expect("withdraw");
        assert_eq!((now(&asked).await.state.as_str(), now(&clicked).await.state.as_str()), ("withdrawn", "answering"));
        set(&clicked, ai_question::Column::State, "answered").await;
        deliver_run("r2", vec![now(&clicked).await]).await.expect("deliver");
        let sent = now(&clicked).await;
        assert_eq!(sent.state, "answered");
        assert!(sent.delivered_at.is_some(), "it went to the ticket's team");

        // a run a person stopped takes its answers with it
        let session = database::session();
        let mut run = ai_run::new();
        run.id = Set("r3".to_string());
        run.project_id = Set("p1".to_string());
        run.member_id = Set("m1".to_string());
        run.state = Set("cancelled".to_string());
        run.insert(&session).await.expect("run");
        session.commit().await.expect("commit");
        let clicked = insert("r3", "answered", Some(click)).await;
        deliver_run("r3", vec![clicked.clone()]).await.expect("deliver");
        assert_eq!(now(&clicked).await.state, "withdrawn");
        std::fs::remove_dir_all(dir).ok();
    }
}
