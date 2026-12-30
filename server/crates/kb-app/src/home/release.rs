//! The release that goes on, what waits in the queue, and whether Board AI can answer.

use std::collections::{HashMap, HashSet};

use serde_json::{Value, json};

use kb_ai_work::releases::driving::{self, AtIt, Seen};
use kb_ai_work::releases::states::{ReleaseState, TicketState};
use kb_base::ApiResult;
use kb_db::Session;
use kb_db::entities::{ai_account, ai_account_state, release, release_ticket};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter, QueryOrder};

use super::board::{Board, Ticket, stamp_of, time};

/// The releases that have not ended, of the projects the person may see, the one changed last first. A release changes
/// when its own ticket, one of its tickets or its approval does: moving on by itself touches no time of the release.
async fn open_releases<'a>(session: &Session, board: &'a Board) -> ApiResult<Vec<(release::Model, &'a Ticket)>> {
    let tickets: HashMap<&str, &Ticket> = board.tickets.iter().map(|t| (t.id.as_str(), t)).collect();
    let rows = release::Entity::find()
        .filter(release::Column::State.is_not_in(kb_board::tickets::releases::ENDED))
        .all(session)
        .await?;
    let members = release_ticket::Entity::find()
        .filter(release_ticket::Column::ReleaseId.is_in(rows.iter().map(|r| r.ticket_id.as_str())))
        .all(session)
        .await?;
    let changed = |row: &release::Model, ticket: &Ticket| {
        let of_its_tickets = members
            .iter()
            .filter(|m| m.release_id == row.ticket_id)
            .filter_map(|m| tickets.get(m.ticket_id.as_str())?.changed);
        of_its_tickets.chain(ticket.changed).chain(row.approved_at.as_deref().and_then(time)).max()
    };
    let mut out: Vec<(release::Model, &Ticket)> =
        rows.into_iter().filter_map(|row| tickets.get(row.ticket_id.as_str()).map(|ticket| (row, *ticket))).collect();
    out.sort_by_cached_key(|(row, ticket)| (std::cmp::Reverse(changed(row, ticket)), row.ticket_id.clone()));
    Ok(out)
}

/// Where a ticket of a release stands, as a stone of the progress bar; `None` for one moved out.
fn stone(state: &str) -> Option<&'static str> {
    match state {
        "in" => Some("in"),
        "at_work" | "checking" => Some("at_work"),
        "waiting" => Some("waiting"),
        "set_aside" => Some("set_aside"),
        _ => None,
    }
}

/// The release that is not over and was changed last, with how far it is; `null` without one. With others that are not
/// over, `also` names them, the one changed last first.
pub async fn current(session: &Session, board: &Board) -> ApiResult<Value> {
    let mut open = open_releases(session, board).await?.into_iter();
    let Some((release, ticket)) = open.next() else {
        return Ok(Value::Null);
    };
    let also: Vec<String> = open.map(|(row, ticket)| format!("Release {}, {}", row.version, ticket.title)).collect();
    let stones: Vec<&str> = release_ticket::Entity::find()
        .filter(release_ticket::Column::ReleaseId.eq(&release.ticket_id))
        .order_by_asc(release_ticket::Column::Position)
        .all(session)
        .await?
        .iter()
        .filter_map(|row| stone(&row.state))
        .collect();
    let count = |wanted: &str| stones.iter().filter(|s| **s == wanted).count();
    let team = driving::see(session, &release).await?.into_iter().find_map(|seen| seen.team).map(|(member, _)| member);
    let mut out = json!({
        "key": release.ticket_id,
        "version": release.version,
        "name": ticket.title,
        "state": release.state,
        "in": count("in"),
        "at_work": count("at_work"),
        "set_aside": count("set_aside"),
        "waiting": count("waiting"),
        "total": stones.len(),
        "stones": stones,
        "team": team.as_ref().map(|m| &m.name),
        "team_color": team.as_ref().map(|m| &m.color),
    });
    // only with a second one, so that an answer without more to say keeps the keys of the sample
    if let Value::Object(fields) = &mut out
        && !also.is_empty()
    {
        fields.insert("also".into(), json!(also));
    }
    Ok(out)
}

/// Queued runs whose account is held until the usage limit opens again, the run waiting longest first.
async fn held_runs(session: &Session, board: &Board) -> ApiResult<Vec<(String, String)>> {
    let states = ai_account_state::Entity::find().all(session).await?;
    let held = board.runs.iter().filter(|r| r.state == "queued").filter_map(|run| {
        let key = board.window_of(run)?;
        let until = kb_ai::quota::held(states.iter().find(|s| s.key == key), None)?;
        Some((run.ticket_id.clone()?, until))
    });
    Ok(held.collect())
}

/// Whether something the ticket waits for is set aside, or what a waiting one before it waits for. `blockers` holds only
/// the waiting tickets: one already at work can still finish.
fn held_back(key: &str, blockers: &HashMap<&str, &[String]>, set_aside: &HashSet<String>) -> bool {
    let mut left = vec![key];
    let mut looked = HashSet::new();
    while let Some(key) = left.pop() {
        for blocker in blockers.get(key).copied().unwrap_or_default() {
            if set_aside.contains(blocker) {
                return true;
            }
            if looked.insert(blocker.as_str()) {
                left.push(blocker);
            }
        }
    }
    false
}

/// What a ticket of a running release waits for: its first open blocker, else the ticket that is being worked on.
fn waits_for<'a>(seen: &'a Seen, at_work: Option<&'a str>) -> Option<&'a str> {
    let candidate = &seen.candidate;
    if candidate.state != TicketState::Waiting || candidate.at_it != AtIt::Nobody {
        return None;
    }
    candidate.open_blockers.first().map(String::as_str).or(at_work)
}

/// The work that starts by itself later: after the usage limit, or after another ticket of its release.
pub async fn queue(session: &Session, board: &Board) -> ApiResult<Vec<Value>> {
    let titles: HashMap<&str, &str> = board.tickets.iter().map(|t| (t.id.as_str(), t.title.as_str())).collect();
    let mut out = Vec::new();
    let mut listed = HashSet::new();
    for (key, until) in held_runs(session, board).await? {
        let Some(title) = titles.get(key.as_str()) else { continue };
        if listed.insert(key.clone()) {
            out.push(json!({"key": key, "title": title, "reason": "limit", "after": null,
                            "at": stamp_of(Some(&until))}));
        }
    }
    for (release, _) in open_releases(session, board).await? {
        if release.state != ReleaseState::Running.name() {
            continue;
        }
        let seen = driving::see(session, &release).await?;
        let working = |s: &&Seen| matches!(s.candidate.state, TicketState::AtWork | TicketState::Checking);
        let at_work = seen.iter().find(working).map(|s| s.candidate.key.as_str());
        let blockers: HashMap<&str, &[String]> = seen
            .iter()
            .filter(|s| s.candidate.state == TicketState::Waiting)
            .map(|s| (s.candidate.key.as_str(), s.candidate.open_blockers.as_slice()))
            .collect();
        for one in &seen {
            let key = &one.candidate.key;
            let Some(title) = titles.get(key.as_str()) else { continue };
            // a ticket the usage limit stopped has no queued run: its release goes on with it later
            let row = if one.candidate.rests && one.outages == 0 {
                json!({"key": key, "title": title, "reason": "limit", "after": null,
                       "at": stamp_of(one.resume_at.as_deref())})
            } else if let Some(after) = waits_for(one, at_work).filter(|_| !held_back(key, &blockers, &board.set_aside))
            {
                json!({"key": key, "title": title, "reason": "after", "after": after, "at": null})
            } else {
                continue;
            };
            if listed.insert(key.clone()) {
                out.push(row);
            }
        }
    }
    Ok(out)
}

/// Whether Board AI can answer in the chosen project now, and on which account.
pub async fn board_ai(session: &Session, project_id: Option<&str>) -> ApiResult<Value> {
    let no = json!({"ready": false, "account": null});
    let Some(project_id) = project_id else { return Ok(no) };
    let state = kb_assist::assistant::engine::ready(project_id, "chat").await?;
    let switched_on = kb_assist::assistant::settings::feature_on(session, "chat").await?;
    if !switched_on || state.get("state").and_then(Value::as_str) != Some("ready") {
        return Ok(no);
    }
    let team = kb_assist::assistant::settings::answering_team(session, project_id, "chat").await;
    let account_id = team.ok().flatten().and_then(|(_, profile)| profile.account_id).filter(|id| !id.is_empty());
    let account = match account_id {
        Some(id) => ai_account::Entity::find_by_id(id).one(session).await?.map(|a| a.name),
        None => None,
    };
    Ok(json!({"ready": true, "account": account.unwrap_or_else(|| kb_ai::quota::LOCAL_NAME.to_string())}))
}
