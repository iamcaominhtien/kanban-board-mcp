//! What the screens read of a release.

use std::collections::HashMap;

use kb_board::tickets::goal;
use kb_db::entities::{
    ai_account_state, ai_question, ai_run, ai_run_agent, ai_team, member, release, release_ticket, ticket,
};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, PaginatorTrait, QueryFilter, QueryOrder};
use kb_db::{Session, database};
use serde_json::{Value, json};

use super::rows::{self, Works, note_of, why_of};
use super::states::{ReleaseState, TicketState};
use super::{ADD_FIRST, Error, NO_FOLDERS, NO_REPOSITORY, driving, last_look, may_change, release_row, repository};
use crate::checks;

/// What a row says while its next run waits for the AI service.
const AWAY: &str = "The AI service did not answer. It is tried again by itself in a few minutes; this is no try.";

/// How the runs of a ticket stand.
#[derive(Default)]
struct Standing {
    /// The run that has not ended.
    run_id: Option<String>,
    /// What the ticket waits for: `answer` or `limit`.
    waits: Option<&'static str>,
    /// When the usage limit is over, as far as that is known.
    limit_until: Option<String>,
    /// Why its queued run does not start yet.
    why: Option<String>,
}

/// The hold on the account a run spends, if there is one.
async fn held(session: &Session, run: &ai_run::Model) -> Result<Option<String>, DbErr> {
    let team = ai_team::Entity::find_by_id(run.member_id.as_str()).one(session).await?;
    let key = kb_ai::quota::key_for(team.as_ref(), Some(run));
    let account = ai_account_state::Entity::find_by_id(key.as_str()).one(session).await?;
    Ok(kb_ai::quota::held(account.as_ref(), None))
}

async fn standing(session: &Session, ticket_id: &str) -> Result<Standing, DbErr> {
    let active = rows::active_runs(session, ticket_id).await?;
    if let Some(run) = active.iter().find(|run| run.state == "needs_input").or(active.first()) {
        let run_id = Some(run.id.clone());
        if run.state == "needs_input" {
            return Ok(Standing { run_id, waits: Some("answer"), ..Standing::default() });
        }
        let until = if run.state == "queued" { held(session, run).await? } else { None };
        let why = run.waiting_reason.clone().filter(|why| run.state == "queued" && !why.is_empty());
        return Ok(Standing { run_id, waits: until.as_ref().map(|_| "limit"), limit_until: until, why });
    }
    let last = ai_run::Entity::find()
        .filter(ai_run::Column::TicketId.eq(ticket_id))
        .filter(ai_run::Column::EndedAt.is_not_null())
        .order_by_desc(ai_run::Column::EndedAt)
        .one(session)
        .await?;
    let Some(last) = last.filter(|run| run.stop_code.as_deref() == Some("rate_limited")) else {
        return Ok(Standing::default());
    };
    Ok(Standing { waits: Some("limit"), limit_until: held(session, &last).await?, ..Standing::default() })
}

/// Why Approve is off, as far as it is known before a click: `{code, text}`.
async fn blocked(session: &Session, release: &release::Model, tickets: usize) -> Result<Value, DbErr> {
    let settings = kb_ai::store::get_settings(session, &release.project_id).await?;
    let (code, text) = if tickets == 0 {
        ("no_tickets", ADD_FIRST)
    } else if repository(session, &release.project_id).await?.is_none() {
        ("no_repository", NO_REPOSITORY)
    } else if !checks::folders_on(&settings) {
        ("no_folder", NO_FOLDERS)
    } else {
        return Ok(Value::Null);
    };
    Ok(json!({"code": code, "text": text}))
}

/// The run that answers the last "Ask the PM": the one that was started, or the newest retry of such a run. A retry is
/// known by how its instruction begins: a restart, or a request that joined the queue, adds to the end of it.
///
/// # Errors
/// A database error.
pub async fn asked_run(session: &Session, points: &goal::Points) -> Result<Option<ai_run::Model>, DbErr> {
    let Some(asked) = points.asked.as_deref() else { return Ok(None) };
    let Some(run) = ai_run::Entity::find_by_id(asked).one(session).await? else { return Ok(None) };
    let retry = ai_run::Entity::find()
        .filter(ai_run::Column::TicketId.eq(run.ticket_id.clone()))
        .filter(ai_run::Column::Trigger.eq("retry"))
        .filter(ai_run::Column::Instruction.starts_with(goal::ASK_LEAD))
        .filter(ai_run::Column::Number.gt(run.number))
        .order_by_desc(ai_run::Column::Number)
        .one(session)
        .await?;
    Ok(Some(retry.unwrap_or(run)))
}

/// Where the last "Ask the PM" stands.
#[derive(Debug, Default)]
struct Asking {
    /// `idle`, `asking`, `waiting` or `failed`.
    state: &'static str,
    /// The team that was asked.
    team: Option<String>,
    /// Why the run waits, when it does.
    why: Option<String>,
}

/// What a person reads while the PM's run has stopped with a question.
const PM_ASKS: &str = "The PM asks you a question on the ticket. Answer it there.";

async fn asking(session: &Session, points: &goal::Points) -> Result<Asking, DbErr> {
    let Some(run) = asked_run(session, points).await? else {
        return Ok(Asking { state: "idle", ..Asking::default() });
    };
    let why = match run.state.as_str() {
        "needs_input" => Some(PM_ASKS.to_string()),
        "queued" => run.waiting_reason.clone().filter(|why| !why.is_empty()),
        _ => None,
    };
    let wrote = |id: &str| points.wrote.iter().any(|wrote| wrote == id);
    let state = match run.state.as_str() {
        _ if why.is_some() => "waiting",
        "queued" | "starting" | "running" => "asking",
        // stopped by a person: nothing went wrong
        "cancelled" => "idle",
        _ if wrote(&run.id) || points.asked.as_deref().is_some_and(wrote) => "idle",
        _ => "failed",
    };
    Ok(Asking { state, team: Some(run.member_id), why })
}

/// The AI teams of a project whose roles have a PM: the ones that can be asked about a goal.
///
/// # Errors
/// A database error.
pub async fn pm_teams(session: &Session, project_id: &str) -> Result<Vec<member::Model>, DbErr> {
    let members = member::Entity::find()
        .filter(member::Column::ProjectId.eq(project_id))
        .filter(member::Column::Kind.eq("ai"))
        .order_by_asc(member::Column::CreatedAt)
        .all(session)
        .await?;
    let mut out = Vec::new();
    for found in members {
        let Some(team) = ai_team::Entity::find_by_id(found.id.as_str()).one(session).await? else { continue };
        let config = serde_json::from_str::<serde_json::Map<String, Value>>(&team.config).unwrap_or_default();
        let roles = kb_ai_know::roles::roles_for(Some(session), project_id, team.pack_key.as_deref(), &config).await?;
        if roles.iter().any(|role| role.get("key").and_then(Value::as_str) == Some("pm")) {
            out.push(found);
        }
    }
    Ok(out)
}

/// What `GET /api/releases/{key}` answers.
///
/// # Errors
/// An unknown release, or a database error.
pub async fn view(key: &str) -> Result<Value, Error> {
    let session = database::session();
    let release = release_row(&session, key).await?;
    let rows = rows::tickets_of(&session, key).await?;
    let ids = rows.iter().map(|row| row.ticket_id.as_str()).chain([key]);
    let known: HashMap<String, ticket::Model> = ticket::Entity::find()
        .filter(ticket::Column::Id.is_in(ids))
        .all(&session)
        .await?
        .into_iter()
        .map(|ticket| (ticket.id.clone(), ticket))
        .collect();
    let at_work = matches!(rows::release_state(&release)?, ReleaseState::Running | ReleaseState::Paused);
    let seen = if at_work { driving::see(&session, &release).await? } else { Vec::new() };
    let shown = last_look::of(&release).shown;
    let budget = if release.state == ReleaseState::Running.name() {
        driving::budget(&session, &seen).await?
    } else {
        driving::Budget::default()
    };
    let mut tickets = Vec::new();
    for row in &rows {
        let seen = seen.iter().find(|seen| seen.candidate.key == row.ticket_id);
        let mut ticket = ticket_view(&session, row, known.get(&row.ticket_id), seen).await?;
        ticket["shown_at"] = json!(shown.get(&row.ticket_id));
        tickets.push(ticket);
    }
    // also while it is ready: the last pass may ask
    let asks = at_work || rows::release_state(&release)? == ReleaseState::Ready;
    let questions = if asks { open_questions(&session, &rows, key).await? } else { 0 };
    let left = rows.iter().filter(|row| row.state != TicketState::MovedOut.name()).count();
    let approves = matches!(rows::release_state(&release)?, ReleaseState::Draft | ReleaseState::Paused);
    let settings = kb_ai::store::get_settings(&session, &release.project_id).await?;
    let (page, points) = goal::page_of(&release);
    let asking = asking(&session, &points).await?;
    // only a draft is asked about, and finding the teams takes a look at each
    let found = match release.state.as_str() {
        "draft" => pm_teams(&session, &release.project_id).await?,
        _ => Vec::new(),
    };
    let teams: Vec<Value> = found.into_iter().map(|team| json!({"id": team.id, "name": team.name})).collect();
    // not `approved_at`: a release that is approved again after a changed goal keeps what was asked before
    let (mut asked, chose) = answered_questions(&session, &rows, key, &release.created_at).await?;
    // the PM's questions and the one about the bugs of two last runs are no rows of their own
    let look = last_look::of(&release);
    asked.splice(0..0, answered_points(&points));
    asked.extend(look.answered_bugs());
    Ok(json!({
        "key": release.ticket_id,
        "goal": page.fields(),
        "lines": page.lines(),
        "said": points.said,
        "points": points.points,
        "asking": asking.state,
        "asking_why": asking.why,
        "asked_team": asking.team,
        "pm_teams": teams,
        "title": known.get(key).map(|ticket| ticket.title.as_str()).unwrap_or_default(),
        "project_id": release.project_id,
        "version": release.version,
        "branch": release.branch,
        "base_branch": release.base_branch,
        "state": release.state,
        "pause_reason": why_of(&release),
        "approved_by": release.approved_by,
        "approved_at": release.approved_at,
        "pr_number": release.pr_number,
        "pr_url": release.pr_url,
        "tickets": tickets,
        // how the usage of the Claude accounts holds the next start up
        "rest": budget.rest,
        "no_reading": budget.no_reading,
        // the questions that stop something and wait for a person
        "questions": questions,
        // how often the team asked a person, and how often the board answered for them
        "asked": asked,
        "chose": chose,
        // the last pass over the whole app is not over: a ready release is not ready for Go yet
        "looking": look.looking(),
        // what the buttons need to know before they are pressed
        "blocked": if approves { blocked(&session, &release, left).await? } else { Value::Null },
        "no_checks": checks::nothing_to_run(&settings),
        "can_change": may_change(&session, &release.project_id).await.is_ok(),
    }))
}

/// How many questions about the release or its tickets stop something and wait for an answer.
async fn open_questions(session: &Session, rows: &[release_ticket::Model], key: &str) -> Result<u64, DbErr> {
    let keys = rows.iter().map(|row| row.ticket_id.as_str()).chain([key]);
    ai_question::Entity::find()
        .filter(ai_question::Column::TicketId.is_in(keys))
        .filter(ai_question::Column::State.eq("open"))
        .filter(ai_question::Column::Level.eq("stops"))
        .count(session)
        .await
}

/// The questions about the release or its tickets, asked since it was made, that a person answered, and those for
/// which the board took a choice because nobody did: each `{id, question, answer, ticket}`. An open one is in neither.
async fn answered_questions(
    session: &Session,
    rows: &[release_ticket::Model],
    key: &str,
    since: &str,
) -> Result<(Vec<Value>, Vec<Value>), DbErr> {
    let keys = rows.iter().map(|row| row.ticket_id.as_str()).chain([key]);
    let found = ai_question::Entity::find()
        .filter(ai_question::Column::TicketId.is_in(keys))
        .filter(ai_question::Column::State.is_in(["answered", "defaulted"]))
        .filter(ai_question::Column::AskedAt.gte(since))
        .order_by_asc(ai_question::Column::AskedAt)
        .all(session)
        .await?;
    let (mut asked, mut chose) = (Vec::new(), Vec::new());
    for question in found {
        let answer: Value = question.answer.as_deref().and_then(|a| serde_json::from_str(a).ok()).unwrap_or_default();
        let words = ["label", "text"].iter().find_map(|field| answer[*field].as_str().filter(|w| !w.is_empty()));
        let words = words.unwrap_or_default().to_string();
        let one = json!({"id": question.id, "question": question.text, "answer": words, "ticket": question.ticket_id});
        if question.state == "answered" {
            asked.push(one);
        } else {
            chose.push(one);
        }
    }
    Ok((asked, chose))
}

/// The PM's questions a person answered, each `{id, question, answer, ticket}` as [`answered_questions`] gives them.
fn answered_points(points: &goal::Points) -> Vec<Value> {
    let answered = points.points.iter().filter_map(|point| Some((point, point.answer.as_ref()?)));
    answered
        .map(|(point, answer)| {
            json!({"id": format!("point:{}", point.id), "question": point.text, "answer": answer.text, "ticket": null})
        })
        .collect()
}

/// What the run at work on a ticket is doing: the role of the subagent that has not ended, how often a reviewer has
/// looked, and how many sub-tasks are ticked.
async fn work_of(session: &Session, run_id: Option<&str>, ticket: Option<&ticket::Model>) -> Result<Value, DbErr> {
    let subtasks = ticket.and_then(|t| serde_json::from_str::<Vec<Value>>(&t.sub_tasks).ok()).unwrap_or_default();
    let done = subtasks.iter().filter(|s| s["done"].as_bool() == Some(true)).count();
    let mut out =
        json!({"role": null, "glyph": null, "review_round": 0, "subtasks_done": done, "subtasks": subtasks.len()});
    let Some(run_id) = run_id else { return Ok(out) };
    let agents = ai_run_agent::Entity::find()
        .filter(ai_run_agent::Column::RunId.eq(run_id))
        .order_by_asc(ai_run_agent::Column::StartedAt)
        .all(session)
        .await?;
    let Some(now) = agents.iter().rev().find(|agent| agent.ended_at.is_none()) else { return Ok(out) };
    // a subagent of no role of the team ("Explore", "general-purpose") says nothing about the step
    let Some(pack) = kb_ai_know::packs::builtin(&now.agent_type) else { return Ok(out) };
    out["role"] = json!(pack.get("name").and_then(Value::as_str).unwrap_or(&now.agent_type));
    out["glyph"] = pack.get("glyph").cloned().unwrap_or(Value::Null);
    if now.agent_type == "reviewer" {
        out["review_round"] = json!(agents.iter().filter(|agent| agent.agent_type == "reviewer").count());
    }
    Ok(out)
}

async fn ticket_view(
    session: &Session,
    row: &release_ticket::Model,
    ticket: Option<&ticket::Model>,
    seen: Option<&driving::Seen>,
) -> Result<Value, DbErr> {
    let note = note_of(row);
    let held = super::joining::shown_and_held(&note).and_then(super::joining::HeldShown::of).unwrap_or_default();
    let over = [TicketState::In.name(), TicketState::MovedOut.name()].contains(&row.state.as_str());
    let mut now = if over { Standing::default() } else { standing(session, &row.ticket_id).await? };
    if now.run_id.is_none()
        && now.waits.is_none()
        && seen.is_some_and(|seen| seen.outages > 0 && seen.resume_at.is_some())
    {
        now.why = Some(AWAY.to_string());
    }
    let reason = (!note.code.is_empty()).then(|| json!({"code": note.code, "by": note.by, "text": note.text}));
    Ok(json!({
        "key": row.ticket_id,
        "title": ticket.map(|ticket| ticket.title.as_str()).unwrap_or_default(),
        "status": ticket.map(|ticket| ticket.status.as_str()),
        "deleted": ticket.is_none(),
        "position": row.position,
        "state": row.state,
        "attempts": row.attempts,
        "reason": reason,
        "missing": note.missing,
        // every file the row names as holding the ticket back, also those its sentence only counts
        "held_files": held.files,
        "held_mark": held.mark,
        "files": note.files,
        // the word of a person that waits until the ticket can join
        "accepted": note.accept.map(|accept| json!({"by": accept.by, "text": accept.reason})),
        "waits": now.waits,
        "limit_until": now.limit_until,
        // after the limit it goes on by itself at this time
        "resume_at": seen.and_then(|seen| seen.resume_at.as_deref()).filter(|_| now.waits == Some("limit")),
        "waits_for": seen.filter(|_| !over).map_or(&[][..], |seen| &seen.candidate.open_blockers),
        // why its run stands in the queue, as the AI panel says it
        "queued_why": now.why,
        "working": now.run_id.is_some(),
        "run_id": now.run_id,
        "work": work_of(session, now.run_id.as_deref(), ticket).await?,
        "picture": ticket.and_then(last_look::picture_of),
        "joining": note.works == Some(Works::Release),
        "joined_commit": row.joined_commit,
        "joined_at": row.joined_at,
    }))
}

/// The open releases of a project with the keys of their tickets, for the window that adds one.
///
/// # Errors
/// A database error.
pub async fn open_ones(project_id: &str) -> Result<Vec<Value>, Error> {
    let session = database::session();
    let open = release::Entity::find()
        .filter(release::Column::ProjectId.eq(project_id))
        .filter(release::Column::State.is_not_in(kb_board::tickets::releases::ENDED))
        .order_by_asc(release::Column::TicketId)
        .all(&session)
        .await?;
    let mut out = Vec::new();
    for release in open {
        let tickets: Vec<String> = rows::tickets_of(&session, &release.ticket_id)
            .await?
            .into_iter()
            .filter(|row| row.state != TicketState::MovedOut.name())
            .map(|row| row.ticket_id)
            .collect();
        out.push(json!({
            "key": release.ticket_id,
            "version": release.version,
            "state": release.state,
            "tickets": tickets,
        }));
    }
    Ok(out)
}

/// The open release the ticket was moved out of, with its row there.
async fn moved_out_of(
    session: &Session,
    ticket_id: &str,
) -> Result<Option<(release::Model, release_ticket::Model)>, DbErr> {
    let rows = release_ticket::Entity::find()
        .filter(release_ticket::Column::TicketId.eq(ticket_id))
        .filter(release_ticket::Column::State.eq(TicketState::MovedOut.name()))
        .all(session)
        .await?;
    for row in rows {
        let found = kb_board::tickets::releases::release_of(session, &row.release_id).await?;
        if let Some(release) = found.filter(|r| kb_board::tickets::releases::is_open(&r.state)) {
            return Ok(Some((release, row)));
        }
    }
    Ok(None)
}

/// The open release the ticket is in, `null` when it is in none. A ticket that was moved out of one and is in no other
/// is answered with that release and `ticket_state` `moved_out`: its own window offers to try it once more.
///
/// # Errors
/// An unknown ticket, or a database error.
pub async fn of_ticket(ticket_id: &str) -> Result<Value, Error> {
    let session = database::session();
    if ticket::Entity::find_by_id(ticket_id).one(&session).await?.is_none() {
        return Err(Error::NotFound(format!("Ticket {ticket_id} not found")));
    }
    let found = match kb_board::tickets::releases::open_release_with(&session, ticket_id).await? {
        Some(found) => Some(found),
        None => moved_out_of(&session, ticket_id).await?,
    };
    let Some((release, row)) = found else { return Ok(Value::Null) };
    let at_work = matches!(rows::release_state(&release)?, ReleaseState::Running | ReleaseState::Paused);
    let seen = if at_work { driving::see(&session, &release).await? } else { Vec::new() };
    Ok(json!({
        "key": release.ticket_id,
        "version": release.version,
        "state": release.state,
        "ticket_state": row.state,
        "waits_for": at_work.then(|| blockers_of(&seen, ticket_id)),
    }))
}

/// What a ticket of a release at work waits for: `[{key, here}]`, `here` for a ticket of the same release, which has to
/// join it.
fn blockers_of(seen: &[driving::Seen], ticket_id: &str) -> Vec<Value> {
    let over = [TicketState::In, TicketState::MovedOut];
    let Some(own) =
        seen.iter().map(|seen| &seen.candidate).find(|own| own.key == ticket_id && !over.contains(&own.state))
    else {
        return Vec::new();
    };
    let here =
        |key: &String| seen.iter().any(|seen| seen.candidate.key == *key && !over.contains(&seen.candidate.state));
    own.open_blockers.iter().map(|key| json!({"key": key, "here": here(key)})).collect()
}
