//! The lists beside the columns: what waits for the person, who they wait on, and what happened.

use std::collections::{HashMap, HashSet};

use chrono::{DateTime, Duration, Local, Utc};
use serde_json::{Value, json};

use kb_base::ApiResult;
use kb_db::Session;
use kb_db::entities::{ai_watched_pr, ticket_check};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter, QueryOrder};

use super::board::{Board, Ticket, local_hour, stamp, time};
use super::cards::{COLUMNS, initials, newest_steps, ticks};

/// How many of the tickets others have are listed as waited on.
const MOST_WAITED_ON: usize = 5;
/// How long a ticket of somebody else has not changed before the person is said to wait on it.
const WAITED_ON_AFTER_HOURS: i64 = 24;
/// How many things that happened are listed.
const MOST_RECENT: usize = 10;

/// Every project the person may see, with how much is open and how much waits for them.
pub fn projects(board: &Board) -> Vec<Value> {
    board
        .projects
        .iter()
        .map(|project| {
            let own = || board.tickets.iter().filter(|t| t.project_id == project.id);
            let with_no_ticket = board
                .questions
                .iter()
                .filter(|q| q["project_id"] == project.id.as_str())
                .filter(|q| q["level"] == "stops" && q["ticket_id"].is_null())
                .count();
            json!({
                "id": project.id,
                "name": project.name,
                "prefix": project.prefix,
                "open": own().filter(|t| t.is_open()).count(),
                "waits": own().filter(|t| board.waits.contains(&t.id)).count() + with_no_ticket,
            })
        })
        .collect()
}

/// The tickets that wait for the person's review, the newest request first.
pub fn reviews(board: &Board) -> Vec<Value> {
    let mut out: Vec<(Option<DateTime<Utc>>, Value)> = board
        .tickets
        .iter()
        .filter(|t| board.review_is_asked(t))
        .map(|ticket| {
            let (by, since) = asked_by(board, ticket);
            let row = json!({"key": ticket.id, "title": ticket.title, "by": by, "since": since.map(stamp)});
            (since, row)
        })
        .collect();
    out.sort_by_cached_key(|(at, row)| (std::cmp::Reverse(*at), row["key"].to_string()));
    out.into_iter().map(|(_, row)| row).collect()
}

/// Who moved a ticket to Review and when; without a log, or when the board may have moved it, its assignee, else the
/// team that ran on it last.
fn asked_by(board: &Board, ticket: &Ticket) -> (String, Option<DateTime<Utc>>) {
    let moved = board.moved_into(&ticket.id, "review");
    if let Some(moved) = moved.filter(|m| !board.may_be_the_board(&ticket.id, &m.actor)) {
        return (board.person.read_actor(&moved.actor), Some(moved.at));
    }
    let last_team = || board.runs.iter().rfind(|r| r.ticket_id.as_deref() == Some(ticket.id.as_str()));
    let by =
        board.member(ticket.assignee.as_deref()).or_else(|| board.member(last_team().map(|r| r.member_id.as_str())));
    let by = by.map_or_else(String::new, |m| m.name.clone());
    (by, moved.map(|m| m.at).or(ticket.changed))
}

/// The person's open tickets whose due date has passed, the oldest date first.
pub fn overdue(board: &Board) -> Vec<Value> {
    let today = board.now.with_timezone(&Local).format("%Y-%m-%d").to_string();
    let mut late: Vec<(&str, &Ticket)> = board
        .tickets
        .iter()
        .filter(|t| t.is_open() && board.person.owns(board.named_on(t.assignee.as_deref())))
        .filter_map(|t| Some((t.due_date.as_deref()?.get(..10)?, t)))
        .filter(|(due, _)| *due < today.as_str())
        .collect();
    late.sort_by(|a, b| (a.0, &a.1.id).cmp(&(b.0, &b.1.id)));
    late.into_iter().map(|(due, t)| json!({"key": t.id, "title": t.title, "due": due})).collect()
}

fn urgency(priority: &str) -> u8 {
    match priority {
        "critical" => 0,
        "high" => 1,
        "medium" => 2,
        _ => 3,
    }
}

/// The ticket to start next: in To do, waiting for nothing, nobody on it, and one somebody can work on.
/// By priority, then due date, then age.
///
/// `team` is the team a run of it would go to, as `POST /tickets/{id}/ai/run` picks it: the assigned one, else the
/// project's only team. It is `null` when there is none to pick; `teams` then says how many the project has.
/// `assignee` names another person the ticket is on: a run takes it off them.
pub fn next_up(board: &Board) -> Value {
    let open: HashSet<&str> = board.tickets.iter().filter(|t| t.is_open()).map(|t| t.id.as_str()).collect();
    let parents: HashSet<&str> =
        board.tickets.iter().filter(|t| t.is_open()).filter_map(|t| t.parent_id.as_deref()).collect();
    // a run waiting its turn leaves its ticket in To do, and so does a session from outside until it moves it
    let runs = board.runs.iter().filter(|r| kb_ai_run::runs::ACTIVE.contains(&r.state.as_str()));
    let busy: HashSet<&str> = runs
        .filter_map(|r| r.ticket_id.as_deref())
        .chain(board.outside.iter().filter_map(|r| r.ticket_id.as_deref()))
        .collect();
    let free = |t: &&Ticket| {
        // a release is not worked on by hand, and a story with open parts is started through them
        if t.kind == "release" || (t.kind == "story" && parents.contains(t.id.as_str())) {
            return false;
        }
        let blockers: Vec<String> = serde_json::from_str(&t.blocked_by).unwrap_or_default();
        t.status == "todo"
            && !t.pending
            && !busy.contains(t.id.as_str())
            && !blockers.iter().any(|key| *key != t.id && open.contains(key.as_str()))
    };
    let due = |t: &Ticket| t.due_date.clone().filter(|d| !d.is_empty());
    let next = board.tickets.iter().filter(free).min_by_key(|t| {
        let due = due(t);
        (urgency(&t.priority), due.is_none(), due, time(&t.created_at), t.id.clone())
    });
    next.map_or(Value::Null, |t| {
        let teams: Vec<_> = board.members.values().filter(|m| m.kind == "ai" && m.project_id == t.project_id).collect();
        let only = (teams.len() == 1).then(|| teams[0]);
        let team = board.member(t.assignee.as_deref()).filter(|m| m.kind == "ai").or(only);
        let assignee = board.named_on(t.assignee.as_deref()).filter(|m| m.kind == "human" && !board.person.is(&m.name));
        json!({"key": t.id, "title": t.title, "priority": t.priority, "due": due(t), "project_id": t.project_id,
               "assignee": assignee.map(|m| &m.name),
               "team": team.map(|m| {
                   // a run of it would wait in the queue until somebody resumes it
                   let paused = board.paused_all.contains(&t.project_id) || board.teams.get(&m.id).is_some_and(|p| p.paused);
                   json!({"id": m.id, "name": m.name, "paused": paused})
               }), "teams": teams.len()})
    })
}

/// Open tickets whose criteria are all ticked and whose last check did not fail.
pub async fn ready_to_close(session: &Session, board: &Board) -> ApiResult<Vec<Value>> {
    let mut ticked: Vec<(&Ticket, usize)> = board
        .tickets
        .iter()
        .filter(|t| t.is_open() && t.kind != "release")
        .filter_map(|t| {
            let (done, total) = ticks(&t.acceptance_criteria);
            (total > 0 && done == total).then_some((t, total))
        })
        .collect();
    ticked.sort_by(|a, b| a.0.id.cmp(&b.0.id));
    let mut checks: HashMap<String, Vec<ticket_check::Model>> = HashMap::new();
    for part in ticked.chunks(500) {
        let rows = ticket_check::Entity::find()
            .filter(ticket_check::Column::TicketId.is_in(part.iter().map(|(t, _)| t.id.as_str())))
            .order_by_desc(ticket_check::Column::CreatedAt)
            .order_by_desc(ticket_check::Column::Batch)
            .all(session)
            .await?;
        for row in rows {
            let newest = checks.entry(row.ticket_id.clone()).or_default();
            if newest.first().is_none_or(|first| first.batch == row.batch) {
                newest.push(row);
            }
        }
    }
    let out = ticked.into_iter().filter_map(|(ticket, total)| {
        let last = checks.get(&ticket.id).map_or(&[][..], Vec::as_slice);
        if last.iter().any(|row| row.state == "failed") {
            return None;
        }
        let pass = last.iter().any(|row| row.state == "passed")
            && last.iter().all(|row| matches!(row.state.as_str(), "passed" | "skipped"));
        Some(json!({"key": ticket.id, "title": ticket.title, "criteria_done": total, "criteria_total": total,
                    "tests_pass": pass}))
    });
    Ok(out.collect())
}

/// Tickets of other people, in progress or in review, unchanged for a day: the longest wait first. The second value is
/// how many there are in all; only the first [`MOST_WAITED_ON`] are listed.
pub fn waiting_on(board: &Board) -> (Vec<Value>, usize) {
    let before = board.now - Duration::hours(WAITED_ON_AFTER_HOURS);
    let mut out: Vec<(DateTime<Utc>, &Ticket, &str)> = board
        .tickets
        .iter()
        .filter(|t| matches!(t.status.as_str(), "in-progress" | "review") && !board.review_is_asked(t))
        .filter_map(|t| {
            let other = board.named_on(t.assignee.as_deref())?;
            (other.kind == "human" && !board.person.is(&other.name)).then_some((t.changed?, t, other))
        })
        .filter(|(at, ..)| *at <= before)
        .map(|(at, t, other)| (at, t, other.name.as_str()))
        .collect();
    out.sort_by(|a, b| (a.0, &a.1.id).cmp(&(b.0, &b.1.id)));
    let total = out.len();
    let listed = out
        .into_iter()
        .take(MOST_WAITED_ON)
        .map(|(at, t, person)| json!({"key": t.id, "title": t.title, "person": person, "since": stamp(at)}))
        .collect();
    (listed, total)
}

/// The other people and the ticket each is at: the one in progress changed last, else the open one changed last.
pub fn people(board: &Board) -> Vec<Value> {
    // by name in any case, keeping the name as written on the ticket they are at
    let mut at: HashMap<String, ((bool, DateTime<Utc>, &str), &str)> = HashMap::new();
    for ticket in board.tickets.iter().filter(|t| t.is_open()) {
        let Some(member) = board.named_on(ticket.assignee.as_deref()) else { continue };
        if member.kind != "human" || board.person.is(&member.name) {
            continue;
        }
        let Some(changed) = ticket.changed else { continue };
        let here = (ticket.status == "in-progress", changed, ticket.id.as_str());
        let name = member.name.as_str();
        let kept = at.entry(name.to_lowercase()).or_insert((here, name));
        if here > kept.0 {
            *kept = (here, name);
        }
    }
    let mut out: Vec<((bool, DateTime<Utc>, &str), &str)> = at.into_values().collect();
    out.sort_by(|a, b| (b.0.1, a.1).cmp(&(a.0.1, b.1)));
    out.into_iter()
        .map(|((_, since, key), name)| {
            json!({"name": name, "initials": initials(name), "key": key, "since": stamp(since)})
        })
        .collect()
}

/// How many tickets moved to Done today and are still there.
pub fn done_today(board: &Board) -> usize {
    let midnight = local_hour(board.now, 0);
    board
        .tickets
        .iter()
        .filter(|t| t.status == "done")
        .filter(|t| board.moved_into(&t.id, "done").is_some_and(|m| m.at >= midnight))
        .count()
}

/// The pull requests the board watches, with what CI says of each; one that runs no checks is left out.
pub async fn pulls(session: &Session, board: &Board) -> ApiResult<Vec<Value>> {
    let keys: HashSet<&str> = board.tickets.iter().map(|t| t.id.as_str()).collect();
    let rows = ai_watched_pr::Entity::find()
        .filter(ai_watched_pr::Column::State.eq("open"))
        .order_by_desc(ai_watched_pr::Column::Number)
        .order_by_asc(ai_watched_pr::Column::TicketId)
        .all(session)
        .await?;
    let out = rows.into_iter().filter(|row| keys.contains(row.ticket_id.as_str())).filter_map(|row| {
        let state = match row.ci.as_deref() {
            Some("green") => "passed",
            Some("red") => "failed",
            Some("pending") | None => "running",
            _ => return None,
        };
        Some(json!({"number": row.number, "key": row.ticket_id, "state": state, "url": row.url}))
    });
    Ok(out.collect())
}

/// What happened last: moves, reviews asked of the person, and what the running teams are doing.
pub async fn recent(session: &Session, board: &Board) -> ApiResult<Vec<Value>> {
    let asked: HashMap<&str, &Ticket> =
        board.tickets.iter().filter(|t| board.review_is_asked(t)).map(|t| (t.id.as_str(), t)).collect();
    let mut out: Vec<(DateTime<Utc>, Value)> = Vec::new();
    for (key, moved) in board.moves.iter().flat_map(|(key, moves)| moves.iter().map(move |m| (key, m))) {
        let Some((_, column)) = COLUMNS.iter().find(|(status, _)| *status == moved.to) else { continue };
        let unsure = board.may_be_the_board(key, &moved.actor);
        let actor = board.person.read_actor(&moved.actor);
        // nobody asks themself for a review
        let review = asked.get(key.as_str()).filter(|_| {
            moved.to == "review"
                && (unsure || !board.person.did(&moved.actor))
                && board.moved_into(key, "review").is_some_and(|m| m.at == moved.at)
        });
        let (kind, text) = if let Some(ticket) = review {
            // who the review comes from, as in the list of reviews
            let by = asked_by(board, ticket).0;
            let text = if by.is_empty() {
                format!("{key} is ready for your review")
            } else {
                format!("{by} asks for your review")
            };
            ("ready_to_read", text)
        } else if unsure {
            ("moved", format!("{key} moved to {column}"))
        } else {
            ("moved", format!("{actor} moved {key} to {column}"))
        };
        out.push((moved.at, json!({"at": stamp(moved.at), "kind": kind, "text": text, "key": key})));
    }
    let running: Vec<&str> = board.runs.iter().filter(|r| r.state == "running").map(|r| r.id.as_str()).collect();
    let steps = newest_steps(session, &running).await?;
    for run in board.runs.iter().filter(|r| r.state == "running") {
        let Some(key) = run.ticket_id.as_deref() else { continue };
        let Some(team) = board.member(Some(&run.member_id)) else { continue };
        let Some(step) = steps.get(&run.id) else { continue };
        let Some(at) = time(&step.at) else { continue };
        let text = format!("{}: {}", team.name, step.title);
        out.push((at, json!({"at": stamp(at), "kind": "step", "text": text, "key": key})));
    }
    // moves of the same moment in the order of their tickets, so that the same board gives the same answer
    out.sort_by_cached_key(|(at, row)| (std::cmp::Reverse(*at), row["key"].to_string()));
    Ok(out.into_iter().take(MOST_RECENT).map(|(_, row)| row).collect())
}

/// The teams of `project` with no run waiting or going, by name: their leads rest on Home's shelf.
pub fn resting_teams(board: &Board, project: &str) -> Vec<Value> {
    let busy: HashSet<&str> = board
        .runs
        .iter()
        .filter(|r| kb_ai_run::runs::ACTIVE.contains(&r.state.as_str()))
        .map(|r| r.member_id.as_str())
        .collect();
    let mut resting: Vec<_> = board
        .members
        .values()
        .filter(|m| m.kind == "ai" && m.project_id == project && !busy.contains(m.id.as_str()))
        .collect();
    resting.sort_by_cached_key(|m| (m.name.to_lowercase(), m.id.clone()));
    resting.into_iter().map(|m| json!({"id": m.id, "name": m.name, "color": m.color})).collect()
}

/// How full each running team's context is.
pub fn context(board: &Board) -> Vec<Value> {
    board
        .runs
        .iter()
        .filter(|r| r.state == "running")
        .filter_map(|run| {
            let used = i64::from(run.context_used?);
            let window = i64::from(run.context_window.filter(|w| *w > 0)?);
            let percent = ((used * 100 + window / 2) / window).clamp(0, 100);
            Some(json!({"key": run.ticket_id.as_deref()?, "percent": percent}))
        })
        .collect()
}

/// What changed since `since`, the time the person was last here.
pub fn away(board: &Board, since: DateTime<Utc>) -> Value {
    let later = |text: Option<&str>| text.and_then(time).is_some_and(|at| at > since);
    json!({
        "since": stamp(since),
        "moved": board.moves.values().flatten().filter(|m| m.at > since).count(),
        "questions": board.questions.iter().filter(|q| later(q["asked_at"].as_str())).count(),
        "failed_runs": board.runs.iter().filter(|r| board.has_failed(r) && later(r.ended_at.as_deref())).count(),
    })
}
