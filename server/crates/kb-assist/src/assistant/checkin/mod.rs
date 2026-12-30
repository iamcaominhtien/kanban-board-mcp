//! Board AI asks a team how it is going (issue #537). At each look it takes the runs that are quiet, reads first what
//! the board knows ([`known`]), and only when that explains nothing puts one short question into the run's
//! conversation ([`kb_ai_run::runs::tell_if_live`]), which starts and costs no run. The team answers with
//! `ai_run(action='status')`. A team that cannot go on, or that does not answer, becomes a suggestion; nothing else
//! reaches the owner. Every look is one row of `board_checkin`.

use std::fmt;
use std::sync::{Arc, Mutex, PoisonError};

use chrono::{DateTime, Duration, Local, Utc};
use kb_ai::store::{get_settings, loads, now_iso, parse_iso};
use kb_ai_run::health::ENDED;
use kb_ai_run::runs;
use kb_base::ctx::BoxFuture;
use kb_base::{events, pyjson, time};
use kb_board::tickets as svc_tickets;
use kb_db::entities::{ai_run, ai_run_message, ai_team, board_action, board_checkin, member, ticket};
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{ActiveModelTrait, ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use kb_db::{Session, database};
use serde_json::{Map, Value, json};

use self::known::{Known, Reason};
use super::round::{ai, config, rules::BOARD_AI};
use super::tidy::{self, board, may::Choice, may::Kind};

pub mod known;
pub mod view;

/// A run is asked by Board AI at most once in so many hours.
pub const EVERY_HOURS: i64 = 2;
/// The most teams one look asks.
pub const PER_LOOK: usize = 3;
/// After so many minutes without an answer the owner is told.
pub const NO_ANSWER_MINUTES: i64 = 15;
/// A team that answers may still take a step or two: what it does within this is part of answering.
const ANSWERING_MINUTES: i64 = 1;
/// A team writes a status nobody asked for at most once in so many minutes.
pub const UNASKED_MINUTES: i64 = 10;
/// The most characters of an answer that are kept; a longer one ends in "…".
pub const ANSWER_MAX: usize = 400;
/// What is put into the run's conversation.
pub const QUESTION: &str = "Board AI asks: what is done, what is next, does anything stop you? Answer in at most three \
                            short lines with ai_run(action='status'), then go on with your work.";

/// The states of a check-in.
pub mod state {
    /// The team was asked and has not answered.
    pub const ASKED: &str = "asked";
    /// The team wrote its status.
    pub const ANSWERED: &str = "answered";
    /// It did not answer in time.
    pub const NO_ANSWER: &str = "no_answer";
    /// Nobody was asked, or the question did not get there.
    pub const NOT_NEEDED: &str = "not_needed";
}

/// Why a question was not asked or a status not taken.
#[derive(Debug)]
pub enum Error {
    /// The sentence says why.
    Refused(String),
    /// The database failed.
    Db(DbErr),
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Refused(why) => f.write_str(why),
            Self::Db(err) => write!(f, "{err}"),
        }
    }
}

impl From<DbErr> for Error {
    fn from(err: DbErr) -> Self {
        Self::Db(err)
    }
}

fn refused<T>(why: impl Into<String>) -> Result<T, Error> {
    Err(Error::Refused(why.into()))
}

/// What a test runs between the look and the delivery of a question.
pub type Pause = Arc<dyn Fn() -> BoxFuture<'static, ()> + Send + Sync>;

static BEFORE_DELIVERY: Mutex<Option<Pause>> = Mutex::new(None);

/// Sets what runs between the look and the delivery of every question (tests); None runs nothing.
pub fn set_before_delivery(pause: Option<Pause>) {
    *BEFORE_DELIVERY.lock().unwrap_or_else(PoisonError::into_inner) = pause;
}

/// One decision to ask, or to take an answer, at a time, so that a run is not asked twice.
static DECIDING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

fn at(stored: Option<&str>) -> Option<DateTime<Utc>> {
    parse_iso(stored).map(|at| at.to_utc())
}

fn after(stored: Option<&str>, moment: DateTime<Utc>) -> bool {
    at(stored).is_some_and(|at| at > moment)
}

fn ago(minutes: i64) -> DateTime<Utc> {
    (time::now() - Duration::minutes(minutes)).to_utc()
}

/// "14:05", on the clock of the computer the board runs on.
fn clock(stored: Option<&str>) -> String {
    at(stored).map_or_else(String::new, |at| at.with_timezone(&Local).format("%H:%M").to_string())
}

/// The answer as it is kept: at most [`ANSWER_MAX`] characters.
fn cut(text: &str) -> String {
    match text.char_indices().nth(ANSWER_MAX) {
        Some((end, _)) => format!("{}…", text[..end].trim_end()),
        None => text.to_string(),
    }
}

async fn run_of(session: &Session, run_id: &str) -> Result<Option<ai_run::Model>, DbErr> {
    ai_run::Entity::find_by_id(run_id).one(session).await
}

async fn ticket_of(session: &Session, ticket_id: &str) -> Result<Option<ticket::Model>, DbErr> {
    ticket::Entity::find_by_id(ticket_id).one(session).await
}

async fn team_name(session: &Session, member_id: &str) -> Result<String, DbErr> {
    let found = member::Entity::find_by_id(member_id).one(session).await?;
    Ok(found.map_or_else(|| "AI".to_string(), |m| m.name))
}

/// The check-ins of one run, the newest first.
async fn of_run(session: &Session, run_id: &str) -> Result<Vec<board_checkin::Model>, DbErr> {
    board_checkin::Entity::find()
        .filter(board_checkin::Column::RunId.eq(run_id))
        .order_by_desc(board_checkin::Column::AskedAt)
        .order_by_desc(board_checkin::Column::Id)
        .all(session)
        .await
}

/// Until when the limit of the account the run works on holds questions back: None when it does not.
async fn limit_of_run(session: &Session, run: &ai_run::Model) -> Result<Option<Option<String>>, DbErr> {
    let team = ai_team::Entity::find_by_id(run.member_id.as_str()).one(session).await?;
    ai::limit_of(session, team.as_ref(), Some(run)).await
}

/// Tells open windows that a check-in changed.
async fn tell(row: &board_checkin::Model) {
    let mut event = Map::new();
    event.insert("project_id".into(), json!(row.project_id));
    event.insert("ticket_id".into(), json!(row.ticket_id));
    event.insert("id".into(), json!(row.id));
    events::publish_typed("board_ai.checkin", &event).await;
    events::publish(events::INVALIDATE, &[]).await;
}

/// Writes one line of the check-in into the Activity of its ticket. A line that cannot be written is only logged: the
/// check-in itself stands.
async fn line(row: &board_checkin::Model, what: &str, actor: &str) {
    let session = database::session();
    let wrote = svc_tickets::activities::add_line(
        &session,
        &row.ticket_id,
        "checkin",
        json!(row.team),
        json!(what),
        &row.id,
        actor,
    )
    .await;
    if let Err(err) = wrote {
        tracing::warn!(target: "kanban.ai.checkin", "No line on {} about check-in {}: {err}", row.ticket_id, row.id);
    }
}

/// Writes into the Activity of the ticket that `by` said Yes to stopping the team of a check-in.
pub(super) async fn restarted(ticket_id: &str, change: &Value, by: &str) {
    let text = |key: &str| change.get(key).and_then(Value::as_str).unwrap_or_default();
    let session = database::session();
    let team = json!(text("team"));
    let what = json!("restarted");
    let wrote =
        svc_tickets::activities::add_line(&session, ticket_id, "checkin", team, what, text("checkin_id"), by).await;
    if let Err(err) = wrote {
        tracing::warn!(target: "kanban.ai.checkin", "No line on {ticket_id} about its restart: {err}");
    }
}

/// A new row for a look at `run`. `asked_by`: the person who pressed the button.
fn row_of(run: &ai_run::Model, team: &str, known: &Known, asked_by: Option<&str>) -> board_checkin::Model {
    board_checkin::Model {
        id: time::prefixed_id("bc", 10),
        project_id: run.project_id.clone(),
        run_id: run.id.clone(),
        ticket_id: run.ticket_id.clone().unwrap_or_default(),
        team: team.to_string(),
        asked_by: asked_by.map(str::to_string),
        asked_at: now_iso(),
        known: pyjson::dumps(&known.value()),
        question: String::new(),
        answer: None,
        blocked: None,
        reason: None,
        state: state::ASKED.to_string(),
        answered_at: None,
    }
}

async fn insert(session: &Session, row: board_checkin::Model) -> Result<board_checkin::Model, DbErr> {
    let active: board_checkin::ActiveModel = row.clone().into();
    active.insert(session).await?;
    session.commit().await?;
    Ok(row)
}

/// Stores `row` over the one with its id, only while that is still in state `from`; whether it did.
async fn replace(row: &board_checkin::Model, from: &str) -> Result<bool, DbErr> {
    use board_checkin::Column;
    let session = database::session();
    let done = board_checkin::Entity::update_many()
        .col_expr(Column::State, Expr::value(row.state.as_str()))
        .col_expr(Column::Answer, Expr::value(row.answer.clone()))
        .col_expr(Column::Blocked, Expr::value(row.blocked))
        .col_expr(Column::Reason, Expr::value(row.reason.clone()))
        .col_expr(Column::AnsweredAt, Expr::value(row.answered_at.clone()))
        .filter(Column::Id.eq(row.id.as_str()))
        .filter(Column::State.eq(from))
        .exec(&session)
        .await?;
    session.commit().await?;
    Ok(done.rows_affected == 1)
}

/// Ends a check-in that waits for an answer because nobody has to be asked any more.
async fn drop_question(row: &board_checkin::Model, reason: Reason) -> Result<board_checkin::Model, DbErr> {
    let mut ended = row.clone();
    ended.state = state::NOT_NEEDED.to_string();
    ended.reason = Some(reason.word().to_string());
    if replace(&ended, state::ASKED).await? {
        tell(&ended).await;
        return Ok(ended);
    }
    let session = database::session();
    Ok(board_checkin::Entity::find_by_id(row.id.as_str()).one(&session).await?.unwrap_or(ended))
}

// --------------------------------------------------------------------------- asking

/// [`deliver`] as a task of its own: a request that is dropped, as when its window is closed, does not leave a
/// question that was never sent looking as if it were.
async fn delivered(row: board_checkin::Model, actor: &str) -> Result<board_checkin::Model, DbErr> {
    let actor = actor.to_string();
    let task = tokio::spawn(async move { deliver(row, &actor).await });
    task.await.map_err(|err| DbErr::Custom(format!("The question was not delivered: {err}")))?
}

/// Puts the question of the inserted row into its run, and says what came of it.
async fn deliver(row: board_checkin::Model, actor: &str) -> Result<board_checkin::Model, DbErr> {
    let pause = BEFORE_DELIVERY.lock().unwrap_or_else(PoisonError::into_inner).clone();
    if let Some(pause) = pause {
        pause().await;
    }
    let told = runs::tell_if_live(&row.run_id, QUESTION, BOARD_AI, runs::Heading::AsIs).await;
    if let Err(err) = &told {
        tracing::warn!(target: "kanban.ai.checkin", "The question of {} did not reach its run: {err}", row.ticket_id);
    }
    if matches!(told, Ok(runs::Told::Live)) {
        line(&row, "asked", actor).await;
        tell(&row).await;
        return Ok(row);
    }
    // what happened meanwhile says why
    let session = database::session();
    let reason = match (run_of(&session, &row.run_id).await?, ticket_of(&session, &row.ticket_id).await?) {
        (Some(run), Some(ticket)) => known::gather(&session, &run, &ticket).await?.explains(),
        _ => Some(Reason::Ended),
    };
    drop(session);
    drop_question(&row, reason.unwrap_or(Reason::NotLive)).await
}

/// Whether a suggestion to stop `run` still waits for its Yes or No.
async fn restart_waits(run: &ai_run::Model) -> Result<bool, DbErr> {
    let open = board_action::Entity::find()
        .filter(board_action::Column::ProjectId.eq(run.project_id.as_str()))
        .filter(board_action::Column::Kind.eq(Kind::Restart.word()))
        .filter(board_action::Column::State.eq(tidy::state::SUGGESTED))
        .all(&database::session())
        .await?;
    for action in open.iter().filter(|a| tidy::change_of(a).get("run_id") == Some(&json!(run.id))) {
        // one that no longer fits is about to go and holds nothing back
        if still_fits(action).await? {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Whether Board AI asked, or was told to leave alone, this run in the last [`EVERY_HOURS`].
async fn asked_lately(session: &Session, run: &ai_run::Model, rows: &[board_checkin::Model]) -> Result<bool, DbErr> {
    let since = ago(EVERY_HOURS * 60);
    // a question that did not get there, or was never asked, does not count
    if rows.iter().any(|r| r.state != state::NOT_NEEDED && !r.question.is_empty() && after(Some(&r.asked_at), since)) {
        return Ok(true);
    }
    let left_alone = board_action::Entity::find()
        .filter(board_action::Column::ProjectId.eq(run.project_id.as_str()))
        .filter(board_action::Column::Kind.eq(Kind::Restart.word()))
        .filter(board_action::Column::State.eq(tidy::state::REFUSED))
        .all(session)
        .await?;
    Ok(left_alone
        .iter()
        .any(|a| after(a.decided_at.as_deref(), since) && tidy::change_of(a).get("run_id") == Some(&json!(run.id))))
}

/// Whether the team said it waits for words and has done nothing since: asked, it would only say the same again. So it
/// is when Board AI's last question was answered with "blocked", no later status says otherwise, no person has written,
/// and no step or restart is newer than the minute in which the team was still answering.
async fn said_it_waits(
    session: &Session,
    run: &ai_run::Model,
    known: &Known,
    rows: &[board_checkin::Model],
) -> Result<bool, DbErr> {
    let answered = || rows.iter().filter(|r| r.state == state::ANSWERED);
    let blocked = |row: &&board_checkin::Model| row.blocked == Some(true);
    let (Some(latest), Some(asked)) = (answered().next(), answered().find(|r| !r.question.is_empty())) else {
        return Ok(false);
    };
    if !blocked(&latest) || !blocked(&asked) {
        return Ok(false);
    }
    let Some(since) = at(latest.answered_at.as_deref()) else { return Ok(false) };
    let done_answering = (since + Duration::minutes(ANSWERING_MINUTES)).to_rfc3339();
    Ok(!moved_since(run, known, &done_answering) && !heard_since(session, run, since).await?)
}

/// Looks at one running run and asks it when it is quiet and nothing explains that; whether a question went out.
async fn look_at(run_id: &str, may_ask: bool) -> Result<bool, DbErr> {
    let deciding = DECIDING.lock().await;
    let session = database::session();
    // read again: the looks before this one may have taken seconds
    let Some(run) = run_of(&session, run_id).await?.filter(|run| run.state == "running") else { return Ok(false) };
    let run = &run;
    let Some(ticket) = ticket_of(&session, run.ticket_id.as_deref().unwrap_or_default()).await? else {
        return Ok(false);
    };
    let rows = of_run(&session, &run.id).await?;
    if !known::is_quiet(run, &ticket) || asked_lately(&session, run, &rows).await? || restart_waits(run).await? {
        return Ok(false);
    }
    let known = known::gather(&session, run, &ticket).await?;
    let team = team_name(&session, &run.member_id).await?;
    let mut row = row_of(run, &team, &known, None);
    if let Some(reason) = known.explains() {
        // said once, not again at every look
        let word = Some(reason.word().to_string());
        let since = ago(EVERY_HOURS * 60);
        if !rows.iter().any(|r| r.reason == word && after(Some(&r.asked_at), since)) {
            row.state = state::NOT_NEEDED.to_string();
            row.reason = word;
            let row = insert(&session, row).await?;
            tell(&row).await;
        }
        return Ok(false);
    }
    if !may_ask || said_it_waits(&session, run, &known, &rows).await? || limit_of_run(&session, run).await?.is_some() {
        return Ok(false);
    }
    row.question = QUESTION.to_string();
    let row = insert(&session, row).await?;
    drop(session);
    drop(deciding);
    let row = delivered(row, BOARD_AI).await?;
    Ok(row.state != state::NOT_NEEDED)
}

/// The look's part of a project: asks at most [`PER_LOOK`] quiet teams, the quietest first. Nothing while "Ask teams
/// that are quiet" is off or everything AI is paused.
///
/// # Errors
///
/// When the database fails.
pub async fn look(project_id: &str) -> Result<(), DbErr> {
    let session = database::session();
    if !config::load(&session, project_id).await?.ask_teams || get_settings(&session, project_id).await?.paused_all {
        return Ok(());
    }
    let mut running = ai_run::Entity::find()
        .filter(ai_run::Column::ProjectId.eq(project_id))
        .filter(ai_run::Column::Kind.ne("assistant"))
        .filter(ai_run::Column::State.eq("running"))
        .filter(ai_run::Column::TicketId.is_not_null())
        .all(&session)
        .await?;
    drop(session);
    running.sort_by_key(|run| at(run.last_output_at.as_deref().or(run.started_at.as_deref())));
    let mut asked = 0;
    for run in &running {
        if look_at(&run.id, asked < PER_LOOK).await? {
            asked += 1;
        }
    }
    Ok(())
}

/// The run that works on the ticket now, or waits to.
async fn going_on(session: &Session, ticket_id: &str) -> Result<Option<ai_run::Model>, DbErr> {
    ai_run::Entity::find()
        .filter(ai_run::Column::TicketId.eq(ticket_id))
        .filter(ai_run::Column::Kind.ne("assistant"))
        .filter(ai_run::Column::State.is_not_in(ENDED))
        .order_by_desc(ai_run::Column::StartedAt)
        .order_by_desc(ai_run::Column::QueuedAt)
        .one(session)
        .await
}

/// "Ask the team": looks and asks at once, for the person `by`, also within the two hours and with the switch off. A
/// question that still waits for its answer is returned as it is.
///
/// # Errors
///
/// [`Error::Refused`] when no team works on the ticket or the limit holds; [`Error::Db`] when the database fails.
pub async fn ask_team(ticket_id: &str, by: &str) -> Result<board_checkin::Model, Error> {
    let deciding = DECIDING.lock().await;
    let session = database::session();
    let ticket = ticket_of(&session, ticket_id).await?;
    let run = going_on(&session, ticket_id).await?;
    let (Some(ticket), Some(run)) = (ticket, run) else { return refused("No team works on this ticket now.") };
    if let Some(open) = of_run(&session, &run.id).await?.into_iter().find(|r| r.state == state::ASKED) {
        return Ok(open);
    }
    if matches!(run.state.as_str(), "queued" | "starting") {
        return refused("The team has not started yet.");
    }
    if let Some(until) = limit_of_run(&session, &run).await? {
        let until = until.as_deref().map(|at| format!(" until {}", clock(Some(at)))).unwrap_or_default();
        return refused(format!("Held back by your limit{until}."));
    }
    let known = known::gather(&session, &run, &ticket).await?;
    let team = team_name(&session, &run.member_id).await?;
    let mut row = row_of(&run, &team, &known, Some(by));
    let explains = known.explains();
    if let Some(reason) = explains {
        row.state = state::NOT_NEEDED.to_string();
        row.reason = Some(reason.word().to_string());
    } else {
        row.question = QUESTION.to_string();
    }
    let row = insert(&session, row).await?;
    drop(session);
    drop(deciding);
    if explains.is_some() {
        tell(&row).await;
        return Ok(row);
    }
    Ok(delivered(row, by).await?)
}

// --------------------------------------------------------------------------- what came of it

/// Whether the run did something, or was started anew, since `asked_at`: then it is not one that hangs.
fn moved_since(run: &ai_run::Model, known: &Known, asked_at: &str) -> bool {
    let Some(asked) = at(Some(asked_at)) else { return false };
    after(run.started_at.as_deref(), asked)
        || known.last_step.as_ref().is_some_and(|(_, at)| after(Some(at), asked))
        || kb_ai_run::resources::restarts_of(run).iter().any(|r| after(r.get("at").and_then(Value::as_str), asked))
}

/// Whether a line from Board AI is on the record of the run since `asked_at`.
async fn question_sent(session: &Session, run_id: &str, asked_at: &str) -> Result<bool, DbErr> {
    let Some(asked) = at(Some(asked_at)) else { return Ok(true) };
    Ok(messages_of(session, run_id).await?.iter().any(|m| m.peer == BOARD_AI && after(Some(&m.at), asked)))
}

/// Whether a person's words reached the run, by any way, since `since`.
async fn heard_since(session: &Session, run: &ai_run::Model, since: DateTime<Utc>) -> Result<bool, DbErr> {
    let teams = member::Entity::find()
        .filter(member::Column::ProjectId.eq(run.project_id.as_str()))
        .filter(member::Column::Kind.eq("ai"))
        .all(session)
        .await?;
    let of_an_ai = |peer: &str| peer == BOARD_AI || teams.iter().any(|team| team.name == peer);
    let messages = messages_of(session, &run.id).await?;
    Ok(messages.iter().any(|m| m.direction == "in" && !of_an_ai(&m.peer) && after(Some(&m.at), since)))
}

async fn messages_of(session: &Session, run_id: &str) -> Result<Vec<ai_run_message::Model>, DbErr> {
    ai_run_message::Entity::find().filter(ai_run_message::Column::RunId.eq(run_id)).all(session).await
}

/// A person wrote `text` on the ticket, signed `by`: the first words after its team said it cannot go on go into the
/// run that waits. A run that cannot take them keeps the suggestion, so nothing looks answered that is not.
///
/// # Errors
///
/// When the database fails or the runner cannot be asked.
pub async fn hear(ticket_id: &str, text: &str, by: &str) -> Result<(), Error> {
    let deciding = DECIDING.lock().await;
    let session = database::session();
    let Some(run) = going_on(&session, ticket_id).await? else { return Ok(()) };
    let rows = of_run(&session, &run.id).await?;
    let latest = rows.iter().find(|r| r.state == state::ANSWERED);
    let Some(row) = latest.filter(|r| !r.question.is_empty() && r.blocked == Some(true)) else { return Ok(()) };
    let Some(since) = at(row.answered_at.as_deref()) else { return Ok(()) };
    if by == BOARD_AI || by == row.team || heard_since(&session, &run, since).await? {
        return Ok(());
    }
    drop(session);
    let told = runs::tell_if_live(&run.id, text, by, runs::Heading::Answers).await;
    drop(deciding);
    match told {
        Ok(runs::Told::Live) => {
            drop_suggestions().await?;
            tell(row).await;
        }
        Ok(runs::Told::NotLive) => {}
        Err(err) => return Err(Error::Refused(err.to_string())),
    }
    Ok(())
}

/// Suggests to stop a run that did not answer and let it go on, unless the owner leaves that, the ticket is held by a
/// release, or the quiet has an explanation by now.
async fn suggest_restart(row: &board_checkin::Model) -> Result<(), DbErr> {
    let session = database::session();
    let (Some(run), Some(ticket)) = (run_of(&session, &row.run_id).await?, ticket_of(&session, &row.ticket_id).await?)
    else {
        return Ok(());
    };
    let known = known::gather(&session, &run, &ticket).await?;
    let stored = config::stored(&session, &row.project_id).await?;
    let leaves = config::may_of(&stored).get(&Kind::Restart) == Some(&Choice::Leaves);
    let held = board::Board::load(&session, &row.project_id).await?.held(&row.ticket_id).release.is_some();
    if run.state != "running"
        || known.explains().is_some()
        || leaves
        || held
        || moved_since(&run, &known, &row.asked_at)
        || restart_waits(&run).await?
    {
        return Ok(());
    }
    drop(session);
    let change = json!({
        "run_id": run.id,
        "checkin_id": row.id,
        "team": row.team,
        "asked_at": row.asked_at,
        "last_step_at": known.last_step.as_ref().map(|(_, at)| at),
        "done": known.ticked.map(|t| t.done),
        "total": known.ticked.map(|t| t.total),
        "of": known.ticked.map(|t| t.of),
    });
    let why =
        format!("I asked at {}, and there was no answer for {NO_ANSWER_MINUTES} minutes.", clock(Some(&row.asked_at)));
    tidy::suggest(&row.project_id, Kind::Restart, &row.ticket_id, &change, &why).await
}

/// What happens to check-ins as time passes: a question to a run that ended, was paused or asks a person is dropped,
/// one without an answer for [`NO_ANSWER_MINUTES`] is told to the owner, and suggestions that no longer fit go.
///
/// # Errors
///
/// When the database fails.
pub async fn sweep() -> Result<(), DbErr> {
    let session = database::session();
    let waiting =
        board_checkin::Entity::find().filter(board_checkin::Column::State.eq(state::ASKED)).all(&session).await?;
    drop(session);
    for row in waiting {
        let run = run_of(&database::session(), &row.run_id).await?;
        let gone = match &run {
            None => Some(Reason::Ended),
            Some(run) if ENDED.contains(&run.state.as_str()) => Some(Reason::Ended),
            Some(run) if run.paused => Some(Reason::Paused),
            Some(run) if run.state == "needs_input" => Some(Reason::Question),
            Some(_) => None,
        };
        if let Some(reason) = gone {
            drop_question(&row, reason).await?;
        } else if !after(Some(&row.asked_at), ago(NO_ANSWER_MINUTES))
            && !question_sent(&database::session(), &row.run_id, &row.asked_at).await?
        {
            // the board stopped before the question was sent: nobody was asked
            drop_question(&row, Reason::NotLive).await?;
        } else if !after(Some(&row.asked_at), ago(NO_ANSWER_MINUTES)) {
            let mut late = row.clone();
            late.state = state::NO_ANSWER.to_string();
            if replace(&late, state::ASKED).await? {
                line(&late, "no_answer", BOARD_AI).await;
                suggest_restart(&late).await?;
                tell(&late).await;
            }
        }
    }
    drop_suggestions().await
}

/// Marks `gone` what a check-in suggested and no longer fits.
async fn drop_suggestions() -> Result<(), DbErr> {
    let session = database::session();
    let open = board_action::Entity::find()
        .filter(board_action::Column::State.eq(tidy::state::SUGGESTED))
        .filter(board_action::Column::Kind.is_in([Kind::Answer.word(), Kind::Restart.word()]))
        .filter(board_action::Column::DecidedAt.is_null())
        .all(&session)
        .await?;
    drop(session);
    for row in open {
        if !still_fits(&row).await? {
            tidy::gone(&row).await?;
        }
    }
    Ok(())
}

/// Whether the suggestion of a check-in (kind `answer` or `restart`) still stands: an answer until a person's words
/// reach the run, the team writes again or the run ends; a restart while the run has shown nothing since the question.
///
/// # Errors
///
/// When the database fails.
pub async fn still_fits(row: &board_action::Model) -> Result<bool, DbErr> {
    let change = loads(Some(&row.change), json!({}));
    let id = |key: &str| change.get(key).and_then(Value::as_str).unwrap_or_default().to_string();
    let session = database::session();
    let (Some(run), Some(ticket)) =
        (run_of(&session, &id("run_id")).await?, ticket_of(&session, &row.ticket_id).await?)
    else {
        return Ok(false);
    };
    let rows = of_run(&session, &run.id).await?;
    let Some(mine) = rows.iter().find(|r| r.id == id("checkin_id")) else { return Ok(false) };
    if matches!(ticket.status.as_str(), "done" | "wont_do") || ENDED.contains(&run.state.as_str()) {
        return Ok(false);
    }
    let newer = rows.iter().any(|r| r.state == state::ANSWERED && r.id != mine.id && r.asked_at > mine.asked_at);
    if newer {
        return Ok(false);
    }
    if row.kind == Kind::Restart.word() {
        let held = board::Board::load(&session, &row.project_id).await?.held(&row.ticket_id).release.is_some();
        let known = known::gather(&session, &run, &ticket).await?;
        let hangs = known.explains().is_none() && !moved_since(&run, &known, &mine.asked_at);
        return Ok(mine.state == state::NO_ANSWER && run.state == "running" && hangs && !held);
    }
    let Some(since) = at(mine.answered_at.as_deref()) else { return Ok(false) };
    Ok(!heard_since(&session, &run, since).await?)
}

/// The team's words as a comment on its ticket, so that a question of a team that cannot go on stays there.
async fn comment(row: &board_checkin::Model, text: &str) {
    let session = database::session();
    let member = run_of(&session, &row.run_id).await.ok().flatten().map(|run| run.member_id);
    // with the member a reply under this comment asks the team again, as under its other comments
    let ai = json!({"run_id": row.run_id, "checkin_id": row.id, "member_id": member});
    let meta = Map::from_iter([("ai".to_string(), ai)]);
    let wrote = svc_tickets::add_comment(&session, &row.ticket_id, text, &row.team, Some(&meta)).await;
    if let Err(err) = wrote {
        tracing::warn!(target: "kanban.ai.checkin", "No comment on {} from check-in {}: {err}", row.ticket_id, row.id);
    }
}

/// Puts `text` on the ticket when the check-in keeps only its start.
async fn keep_whole(row: &board_checkin::Model, text: &str) {
    if cut(text) != text {
        comment(row, text).await;
    }
}

/// `ai_run(action='status')`: the answer to Board AI's question, or a line nobody asked for.
///
/// # Errors
///
/// [`Error::Refused`] for a run without a ticket, an empty text, or a second unasked line within
/// [`UNASKED_MINUTES`]; [`Error::Db`] when the database fails.
pub async fn status(run_id: &str, text: &str, blocked: bool) -> Result<(), Error> {
    let text = kb_base::pytext::strip(text);
    if text.is_empty() {
        return refused("ai_run(action='status') needs `text`.");
    }
    let _deciding = DECIDING.lock().await;
    let session = database::session();
    let run = run_of(&session, run_id).await?;
    let Some(run) = run.filter(|r| r.ticket_id.as_deref().is_some_and(|t| !t.is_empty())) else {
        return refused("Only a run on a ticket has a status to write.");
    };
    let ticket_id = run.ticket_id.clone().unwrap_or_default();
    let rows = of_run(&session, run_id).await?;
    // the newest question, even when a look or a press that asked nothing came after it; an answer that comes late is
    // still the answer
    let asked = rows
        .iter()
        .find(|r| !r.question.is_empty())
        .filter(|r| [state::ASKED, state::NO_ANSWER].contains(&r.state.as_str()));
    if let Some(asked) = asked {
        let mut row = asked.clone();
        row.state = state::ANSWERED.to_string();
        row.answer = Some(cut(text));
        row.blocked = Some(blocked);
        row.answered_at = Some(now_iso());
        drop(session);
        if replace(&row, &asked.state).await? {
            line(&row, if row.asked_by.is_some() { "answered_person" } else { "answered" }, &row.team).await;
            if blocked {
                suggest_answer(&row, text).await?;
            } else {
                keep_whole(&row, text).await;
            }
            drop_suggestions().await?;
            tell(&row).await;
        }
        return Ok(());
    }
    let recent = board_checkin::Entity::find()
        .filter(board_checkin::Column::TicketId.eq(ticket_id.as_str()))
        .filter(board_checkin::Column::Question.eq(""))
        .filter(board_checkin::Column::State.eq(state::ANSWERED))
        .all(&session)
        .await?;
    if recent.iter().any(|r| after(Some(&r.asked_at), ago(UNASKED_MINUTES))) {
        return refused(format!("You wrote your status a moment ago. Write it again in {UNASKED_MINUTES} minutes."));
    }
    let Some(ticket) = ticket_of(&session, &ticket_id).await? else { return refused("Ticket not found.") };
    let known = known::gather(&session, &run, &ticket).await?;
    let mut row = row_of(&run, &team_name(&session, &run.member_id).await?, &known, None);
    row.state = state::ANSWERED.to_string();
    row.answer = Some(cut(text));
    row.blocked = Some(blocked);
    row.answered_at = Some(now_iso());
    let row = insert(&session, row).await?;
    drop(session);
    line(&row, "status", &row.team).await;
    keep_whole(&row, text).await;
    drop_suggestions().await?;
    tell(&row).await;
    Ok(())
}

/// A team that was asked and cannot go on: its words go on the ticket and wait under "Needs your yes".
async fn suggest_answer(row: &board_checkin::Model, text: &str) -> Result<(), DbErr> {
    comment(row, text).await;
    let session = database::session();
    // a running release only gets asked and told: the driver decides what happens to its tickets
    if board::Board::load(&session, &row.project_id).await?.held(&row.ticket_id).release.is_some() {
        return Ok(());
    }
    drop(session);
    let change = json!({
        "run_id": row.run_id,
        "checkin_id": row.id,
        "team": row.team,
        "answer": row.answer,
        "asked_at": row.asked_at,
        "answered_at": row.answered_at,
        "asked_by": row.asked_by,
    });
    let why =
        format!("I asked at {}. It answered at {}:", clock(Some(&row.asked_at)), clock(row.answered_at.as_deref()));
    tidy::suggest(&row.project_id, Kind::Answer, &row.ticket_id, &change, &why).await
}

#[cfg(test)]
mod tests {
    use super::{ANSWER_MAX, cut};

    #[test]
    fn an_answer_is_cut_after_400_characters_not_bytes() {
        let exact = "ă".repeat(ANSWER_MAX);
        assert_eq!(cut(&exact), exact);
        assert_eq!(cut(&format!("{exact}b")), format!("{exact}…"));
        assert_eq!(cut("done"), "done");
    }
}
