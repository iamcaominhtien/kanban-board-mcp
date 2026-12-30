//! Check-ins as the API shows them: one row, the rows of a project, and the "How it goes" line of a ticket.

use chrono::Duration;
use kb_ai::store::{loads, parse_iso};
use kb_ai_run::health::ENDED;
use kb_base::time;
use kb_db::Session;
use kb_db::entities::{ai_run, board_action, board_checkin, mcp_client, member, ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect};
use serde_json::{Value, json};

use super::{known, limit_of_run, state};
use crate::assistant::tidy::{self, may::Kind};

/// The most rows one list gives.
const LIST_MAX: u64 = 200;
/// An AI from outside is shown while its last call is no older than this, in minutes.
const OUTSIDE_MINUTES: i64 = 30;

/// One check-in as the API gives it.
pub fn row(row: &board_checkin::Model) -> Value {
    json!({
        "id": row.id,
        "project_id": row.project_id,
        "run_id": row.run_id,
        "ticket_id": row.ticket_id,
        "team": row.team,
        "asked_by": row.asked_by,
        "asked_at": row.asked_at,
        "known": loads(Some(&row.known), json!({})),
        "question": row.question,
        "answer": row.answer,
        "blocked": row.blocked,
        "reason": row.reason,
        "state": row.state,
        "answered_at": row.answered_at,
    })
}

/// The newest check-ins of a project, the oldest first; `ticket_id`: only that ticket's, `since`: only those asked at
/// or after this moment (ISO 8601).
///
/// # Errors
///
/// When the database fails.
pub async fn list(
    session: &Session,
    project_id: &str,
    ticket_id: Option<&str>,
    since: Option<&str>,
) -> Result<Vec<Value>, DbErr> {
    let mut query = board_checkin::Entity::find().filter(board_checkin::Column::ProjectId.eq(project_id));
    if let Some(ticket_id) = ticket_id {
        query = query.filter(board_checkin::Column::TicketId.eq(ticket_id));
    }
    let mut rows = query
        .order_by_desc(board_checkin::Column::AskedAt)
        .order_by_desc(board_checkin::Column::Id)
        .limit(LIST_MAX)
        .all(session)
        .await?;
    rows.reverse();
    let since = parse_iso(since).map(|at| at.to_utc());
    let wanted = |r: &board_checkin::Model| {
        since.is_none_or(|since| parse_iso(Some(&r.asked_at)).is_some_and(|at| at.to_utc() >= since))
    };
    Ok(rows.iter().filter(|r| wanted(r)).map(row).collect())
}

/// The run of a team on the ticket: the one that goes on, else the last that ran.
async fn run_on(session: &Session, ticket_id: &str) -> Result<Option<ai_run::Model>, DbErr> {
    if let Some(run) = super::going_on(session, ticket_id).await? {
        return Ok(Some(run));
    }
    ai_run::Entity::find()
        .filter(ai_run::Column::TicketId.eq(ticket_id))
        .filter(ai_run::Column::Kind.ne("assistant"))
        .order_by_desc(ai_run::Column::QueuedAt)
        .one(session)
        .await
}

/// The AI from outside that wrote on the ticket a moment ago.
async fn outside_on(session: &Session, ticket_id: &str) -> Result<Option<mcp_client::Model>, DbErr> {
    let since = (time::now() - Duration::minutes(OUTSIDE_MINUTES)).to_utc();
    let latest = mcp_client::Entity::find()
        .filter(mcp_client::Column::TicketId.eq(ticket_id))
        .order_by_desc(mcp_client::Column::LastSeen)
        .one(session)
        .await?;
    Ok(latest.filter(|c| parse_iso(Some(&c.last_seen)).is_some_and(|at| at.to_utc() > since)))
}

/// The name of the team the ticket is given to, if it is given to one.
async fn team_of(session: &Session, ticket: &ticket::Model) -> Result<Option<String>, DbErr> {
    let Some(id) = ticket.assignee.as_deref() else { return Ok(None) };
    let found = member::Entity::find_by_id(id).one(session).await?;
    Ok(found.filter(|m| m.kind == "ai").map(|m| m.name))
}

/// Whether the team of `run` still waits for words on the ticket: asked, it said that it cannot go on, no person has
/// written since, and the owner did not say No to the suggestion. Also on a ticket a release holds, which gets no
/// suggestion, and after the release let go of it. `answered`: the newest check-in of the run that has words.
async fn waits(
    session: &Session,
    run: &ai_run::Model,
    ticket_id: &str,
    answered: Option<&board_checkin::Model>,
) -> Result<bool, DbErr> {
    let Some(row) = answered.filter(|r| !r.question.is_empty() && r.blocked == Some(true)) else { return Ok(false) };
    let Some(since) = super::at(row.answered_at.as_deref()) else { return Ok(false) };
    if super::heard_since(session, run, since).await? {
        return Ok(false);
    }
    let refused = board_action::Entity::find()
        .filter(board_action::Column::ProjectId.eq(run.project_id.as_str()))
        .filter(board_action::Column::TicketId.eq(ticket_id))
        .filter(board_action::Column::Kind.eq(Kind::Answer.word()))
        .filter(board_action::Column::State.eq(tidy::state::REFUSED))
        .all(session)
        .await?;
    Ok(!refused.iter().any(|a| tidy::change_of(a).get("checkin_id") == Some(&json!(row.id))))
}

/// What a ticket's "How it goes" shows; None for a ticket that is gone. `off` says why "Ask the team" cannot be
/// pressed: `outside`, `no_run`,
/// `not_started`, `waits` or `limit`.
///
/// # Errors
///
/// When the database fails.
pub async fn line(session: &Session, ticket_id: &str) -> Result<Option<Value>, DbErr> {
    let Some(ticket) = ticket::Entity::find_by_id(ticket_id).one(session).await? else { return Ok(None) };
    let run = run_on(session, ticket_id).await?;
    let going = run.as_ref().filter(|r| !ENDED.contains(&r.state.as_str()));
    let rows = board_checkin::Entity::find()
        .filter(board_checkin::Column::TicketId.eq(ticket_id))
        .order_by_desc(board_checkin::Column::AskedAt)
        .order_by_desc(board_checkin::Column::Id)
        .limit(LIST_MAX)
        .all(session)
        .await?;
    // only what this run said is how it goes now
    let of_this_run = |r: &&board_checkin::Model| run.as_ref().is_none_or(|run| run.id == r.run_id);
    let latest = rows.iter().find(of_this_run);
    let answered = rows.iter().filter(of_this_run).find(|r| r.state == state::ANSWERED);
    let known = match &run {
        Some(run) => Some(known::gather(session, run, &ticket).await?),
        None => None,
    };
    let outside = match going {
        Some(_) => None,
        None => outside_on(session, ticket_id).await?,
    };
    let limit = match going {
        Some(run) => limit_of_run(session, run).await?,
        None => None,
    };
    let team = match &run {
        Some(run) => member::Entity::find_by_id(run.member_id.as_str()).one(session).await?.map(|m| m.name),
        None => team_of(session, &ticket).await?,
    };
    let closed = matches!(ticket.status.as_str(), "done" | "wont_do");
    let waits = match going.filter(|_| !closed) {
        Some(run) => waits(session, run, ticket_id, answered).await?,
        None => false,
    };
    let off = if outside.is_some() {
        Some("outside")
    } else if going.is_none() {
        Some("no_run")
    } else if going.is_some_and(|run| matches!(run.state.as_str(), "queued" | "starting")) {
        Some("not_started")
    } else if waits {
        Some("waits")
    } else {
        limit.is_some().then_some("limit")
    };
    let moved = latest
        .zip(run.as_ref())
        .zip(known.as_ref())
        .is_some_and(|((row, run), known)| super::moved_since(run, known, &row.asked_at));
    let ticked = known::ticked(&ticket);
    let last_step = known.as_ref().and_then(|k| k.last_step.as_ref());
    Ok(Some(json!({
        "ticket_id": ticket.id,
        "project_id": ticket.project_id,
        "team": team,
        "checkin": latest.map(row),
        "answered": answered.map(row),
        "run": run.as_ref().map(|r| json!({"id": r.id, "state": r.state, "ended_at": r.ended_at})),
        "last_step": last_step.map(|(text, at)| json!({"text": text, "at": at})),
        "tasks": ticked.map(|t| format!("{} of {}", t.done, t.total)),
        "tasks_of": ticked.map(|t| t.of),
        "outside": outside.map(|c| json!({"label": c.label, "last_seen": c.last_seen})),
        "limit_until": limit.flatten(),
        "off": off,
        // what explains a quiet now, so that an old "not needed" is not told as if it still held
        "explains": known.as_ref().and_then(known::Known::explains).map(known::Reason::word),
        "command_since": known.as_ref().and_then(|k| k.command.as_ref()).map(|(_, since)| since),
        // whether the run did something since the newest question: an old silence is then not how it goes
        "moved": moved,
    })))
}
