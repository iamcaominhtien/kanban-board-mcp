//! What time and answers do to questions: an answer goes out after its ten seconds, a suggestion is taken after the
//! waiting time, a waiting run is resumed once with all its answers, and after a stop nothing is lost.

use std::collections::{BTreeMap, HashMap};
use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, LazyLock, Mutex};

use chrono::{DateTime, Duration, Utc};
use kb_board::tickets as svc_tickets;
use kb_db::Session;
use kb_db::database;
use kb_db::entities::{ai_chat, ai_chat_message, ai_question, ai_run, project};
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{ActiveModelTrait, ActiveValue::Set, ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use serde_json::{Map, Value, json};

use super::{
    Answer, Ask, Level, UNDO_SECONDS, WAKE_GRACE_MINUTES, add_for_run, answer_of, at, choices, choices_of, iso, object,
    publish, ticket_of, wait_minutes, withdraw_for_run, withdraw_for_ticket,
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
    HANDLERS.lock().unwrap_or_else(|e| e.into_inner()).insert(kind.to_string(), handler);
}

/// The registered handler; a debug build also knows `test`, which writes what it got on the ticket.
fn handler_of(kind: &str) -> Option<ActionHandler> {
    let registered = HANDLERS.lock().unwrap_or_else(|e| e.into_inner()).get(kind).cloned();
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

/// One pass, in the process that owns the runs.
pub async fn tick() -> Result<(), RunError> {
    let slept = {
        let mut last = LAST_TICK.lock().unwrap_or_else(|e| e.into_inner());
        let real = Utc::now(); // real time: how long the computer itself was away, which a test's clock does not say
        let slept = last.is_none_or(|l| (real - l).num_seconds() > SLEEP_GAP_SECONDS);
        *last = Some(real);
        slept
    };
    if slept {
        after_wake().await?;
    }
    send_answering(Some(kb_base::time::now() - Duration::seconds(UNDO_SECONDS))).await?;
    remind().await?;
    take_suggestions().await?;
    close_done().await?;
    withdraw_gone().await?;
    deliver().await
}

/// The computer woke (or the board started): a suggestion whose time passed meanwhile waits five more minutes.
pub async fn after_wake() -> Result<(), DbErr> {
    let session = database::session();
    let now = kb_base::time::now();
    for row in open_rows(&session).await? {
        if row.default_at.as_deref().and_then(at).is_some_and(|t| t <= now) {
            let later = iso(now + Duration::minutes(WAKE_GRACE_MINUTES));
            ai_question::Entity::update_many()
                .col_expr(ai_question::Column::DefaultAt, Expr::value(Some(later)))
                .filter(ai_question::Column::Id.eq(row.id.as_str()))
                .filter(ai_question::Column::State.eq("open"))
                .exec(&session)
                .await?;
            session.commit().await?;
            publish(&row.id, "open").await;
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
        if !row.remind_at.as_deref().and_then(at).is_some_and(|t| t <= now) {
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
            kb_notify::on_run_question(run_id, true, None, None).await;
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
        take_suggestion(&session, &row, false).await?;
    }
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

/// Mark a row as sent, unless someone else did. True: the caller sends it.
async fn claim(session: &Session, id: &str) -> Result<bool, DbErr> {
    let updated = ai_question::Entity::update_many()
        .col_expr(ai_question::Column::DeliveredAt, Expr::value(Some(kb_base::time::now_iso())))
        .filter(ai_question::Column::Id.eq(id))
        .filter(ai_question::Column::DeliveredAt.is_null())
        .exec(session)
        .await?;
    session.commit().await?;
    Ok(updated.rows_affected > 0)
}

async fn unclaim(rows: &[ai_question::Model]) -> Result<(), DbErr> {
    let session = database::session();
    for row in rows {
        ai_question::Entity::update_many()
            .col_expr(ai_question::Column::DeliveredAt, Expr::value(None::<String>))
            .filter(ai_question::Column::Id.eq(row.id.as_str()))
            .exec(&session)
            .await?;
    }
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

/// The unsent answers of a run, now the caller's to send.
pub(crate) async fn take_answers(run_id: &str) -> Result<Vec<ai_question::Model>, DbErr> {
    let session = database::session();
    let mut taken = Vec::new();
    for row in unsent(Some(run_id)).await? {
        if claim(&session, &row.id).await? {
            taken.push(row);
        }
    }
    Ok(taken)
}

/// Send what has an answer and has not arrived.
async fn deliver() -> Result<(), RunError> {
    let mut by_run: BTreeMap<String, Vec<ai_question::Model>> = BTreeMap::new();
    for row in unsent(None).await? {
        match row.run_id.clone().filter(|_| row.action.is_none()) {
            Some(run_id) => by_run.entry(run_id).or_default().push(row),
            None => deliver_alone(row).await?,
        }
    }
    for (run_id, rows) in by_run {
        let run = {
            let session = database::session();
            ai_run::Entity::find_by_id(run_id.as_str()).one(&session).await?
        };
        match run.as_ref().map(|r| r.state.as_str()) {
            Some("needs_input") => resume_waiting(&run_id).await?,
            // still going: a question that stops it waits until it parks; a changed one is said at once
            Some(state) if !ENDED.contains(&state) => {
                for row in rows.iter().filter(|r| r.level == "can_wait") {
                    tell_running(&run_id, row).await?;
                }
            }
            // over: a suggestion nobody waits for is not news, an answer goes to the ticket's team
            _ => {
                for row in &rows {
                    tell_ticket(row).await?;
                }
            }
        }
    }
    Ok(())
}

/// A question of the board, or one with no run.
async fn deliver_alone(row: ai_question::Model) -> Result<(), RunError> {
    let Some(action) = row.action.as_deref() else { return tell_ticket(&row).await };
    let session = database::session();
    if !claim(&session, &row.id).await? {
        return Ok(());
    }
    let kind = object(Some(action)).get("kind").and_then(Value::as_str).unwrap_or("").to_string();
    let (Some(handler), Some(answer)) = (handler_of(&kind), answer_of(&row)) else {
        tracing::warn!(target: "kanban.ai.runs", "No handler for the answer of question {}", row.id);
        return Ok(());
    };
    let id = row.id.clone();
    if let Err(err) = handler(row, answer).await {
        tracing::error!(target: "kanban.ai.runs", "The answer of question {id} could not be carried out: {err}");
    }
    Ok(())
}

/// Resume a waiting run with all its answers, once every question that stops it has one.
async fn resume_waiting(run_id: &str) -> Result<(), RunError> {
    let _one = RESUME.lock().await;
    let still_open = {
        let session = database::session();
        let waits = ai_run::Entity::find_by_id(run_id).one(&session).await?.is_some_and(|r| r.state == "needs_input");
        if !waits {
            return Ok(());
        }
        ai_question::Entity::find()
            .filter(ai_question::Column::RunId.eq(run_id))
            .filter(ai_question::Column::Level.eq("stops"))
            .filter(ai_question::Column::State.is_in(["open", "answering"]))
            .one(&session)
            .await?
            .is_some()
    };
    if still_open {
        return Ok(());
    }
    let rows = take_answers(run_id).await?;
    if !rows.iter().any(|r| r.level == "stops") {
        return Ok(unclaim(&rows).await?);
    }
    let by = rows.iter().filter_map(|r| r.answered_by.clone()).next_back().unwrap_or_else(|| "board".to_string());
    let said = compose(&rows);
    if let Err(err) = runs::resume_run(run_id, &by, &said.comment, &said.answer, said.note).await {
        unclaim(&rows).await?;
        return Err(err);
    }
    Ok(())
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
async fn comment(ticket_id: Option<&str>, by: &str, text: &str, question_id: &str) -> Result<(), RunError> {
    let Some(ticket_id) = ticket_id else { return Ok(()) };
    let session = database::session();
    let mut meta = Map::new();
    meta.insert("question_id".into(), json!(question_id));
    svc_tickets::add_comment(&session, ticket_id, text, by, Some(&meta)).await?;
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
    if !claim(&session, &row.id).await? {
        return Ok(());
    }
    let Some((by, text)) = message_of(row).filter(|_| row.state == "answered") else { return Ok(()) };
    if let Err(err) = runs::send_message(run_id, &text, &by, None, false).await {
        // it asked something else meanwhile: this goes with that resume
        unclaim(std::slice::from_ref(row)).await?;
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
    let Some((by, text)) = message_of(row).filter(|_| row.state == "answered") else {
        claim(&session, &row.id).await?;
        return Ok(());
    };
    let Some(ticket_id) = row.ticket_id.as_deref() else {
        claim(&session, &row.id).await?;
        return Ok(());
    };
    // another run of the ticket waits for its own answer: a message would be taken as that
    let waits =
        kb_ai::store::active_runs(&session, None, Some(ticket_id)).await?.iter().any(|r| r.state == "needs_input");
    if waits || !claim(&session, &row.id).await? {
        return Ok(());
    }
    write_in_chat(&session, ticket_id, &by, &text).await?;
    match runs::deliver_to_ticket(ticket_id, &text, &by, "message", 0).await {
        // with no team the note is the comment already
        Ok(out) if out.get("delivered").and_then(Value::as_str) == Some("comment") => Ok(()),
        Ok(_) => comment(Some(ticket_id), &by, &format!("**Answer:** {text}"), &row.id).await,
        Err(err) => {
            tracing::warn!(target: "kanban.ai.runs", "The answer of question {} did not reach the team: {err}", row.id);
            comment(Some(ticket_id), &by, &format!("**Answer:** {text}"), &row.id).await
        }
    }
}
