//! The desk of Board AI (issue #540): what one page shows in the morning, built from the tables the rounds, the changes
//! and the check-ins already write. No AI is asked here.

pub mod note;
pub mod words;

use std::collections::HashMap;

use chrono::{DateTime, Duration, NaiveDate, Utc};
use kb_ai::store::parse_iso;
use kb_base::time;
use kb_db::Session;
use kb_db::entities::{board_action, board_checkin, board_seen, ticket};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::sea_query::OnConflict;
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect};
use serde_json::{Map, Value, json};

use super::round::{self, config};
use super::tidy::board::Board;
use super::tidy::{holds, state, view};
use super::{health, settings};

/// The newest check-ins that are read for "What the teams say".
const CHECKINS_READ: u64 = 50;
/// How old an answer of a team may be and still be shown, in hours.
const ANSWER_HOURS: i64 = 24;
/// How far "Done for you" goes back for somebody who never looked, in hours.
const FIRST_LOOK_HOURS: i64 = 24;

/// The number of stuck and late tickets, of Board AI's own changes and of what waits for a Yes.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Counts {
    /// Tickets found stuck, or whose run ended without them moving.
    pub stuck: usize,
    /// Tickets past their date.
    pub late: usize,
    /// What Board AI changed by itself in the last full round.
    pub tidied: usize,
    /// Suggestions that wait for an answer.
    pub yes: usize,
}

/// The counts of a project with what stands behind them.
#[derive(Debug, Default)]
pub struct Found {
    /// The numbers.
    pub counts: Counts,
    /// The findings and suggestions that were counted, so that the next note sees what is new.
    pub ids: Vec<String>,
    /// The last full round, whose changes `counts.tidied` are.
    pub round: Option<String>,
}

/// The counts of a project as they are now.
///
/// # Errors
/// A database error.
pub async fn counts(session: &Session, project_id: &str) -> Result<Found, DbErr> {
    let alive = round::alive(session, project_id).await?;
    let found = health::rows(session, project_id).await?;
    let open = || found.iter().filter(|i| i.state == "open" && round::shown(i, &alive));
    let mut ids: Vec<String> =
        open().filter(|i| matches!(i.kind.as_str(), "stuck" | "ended")).map(|i| i.id.clone()).collect();
    let stuck = ids.len();
    let at_risk: Vec<_> = open().filter(|i| i.kind == "at_risk").collect();
    let today = time::local_now().date_naive();
    let due: std::collections::HashSet<String> = ticket::Entity::find()
        .filter(ticket::Column::Id.is_in(at_risk.iter().filter_map(|i| i.ticket_id.as_deref())))
        .all(session)
        .await?
        .into_iter()
        .filter(|t| due_before(t.due_date.as_deref(), today))
        .map(|t| t.id)
        .collect();
    let past = at_risk.iter().filter(|i| i.ticket_id.as_ref().is_some_and(|t| due.contains(t)));
    ids.extend(past.map(|i| i.id.clone()));
    let late = ids.len() - stuck;
    let round = round::last_full(session, project_id).await?.map(|r| r.id);
    let rows = board_action::Entity::find()
        .filter(board_action::Column::ProjectId.eq(project_id))
        .filter(board_action::Column::State.is_in([state::DONE, state::SUGGESTED]))
        .all(session)
        .await?;
    let tidied = rows
        .iter()
        .filter(|r| r.state == state::DONE && r.decided_by.is_none() && round.is_some() && r.round_id == round)
        .count();
    let asked: Vec<_> = rows.into_iter().filter(|r| r.state == state::SUGGESTED).collect();
    if !asked.is_empty() {
        let board = Board::load(session, project_id).await?;
        let judged = holds::judge(session, &board, project_id, asked).await?;
        ids.extend(judged.into_iter().filter_map(|(_, today)| today).map(|r| r.id));
    }
    let yes = ids.len() - stuck - late;
    Ok(Found { counts: Counts { stuck, late, tidied, yes }, ids, round })
}

fn due_before(due: Option<&str>, today: NaiveDate) -> bool {
    let date = due.and_then(|d| d.get(..10)).and_then(|d| d.parse::<NaiveDate>().ok());
    date.is_some_and(|date| date < today)
}

/// When a row was last done, decided or undone.
fn moved_at(row: &Value) -> Option<DateTime<Utc>> {
    let text = |key: &str| row.get(key).and_then(Value::as_str);
    parse_iso(text("undone_at").or_else(|| text("decided_at")).or_else(|| text("created_at"))).map(|at| at.to_utc())
}

/// The last visit of the member; `None` when there was none.
///
/// # Errors
/// A database error.
pub async fn seen_at(session: &Session, project_id: &str, member_id: &str) -> Result<Option<String>, DbErr> {
    let key = (project_id.to_string(), member_id.to_string());
    Ok(board_seen::Entity::find_by_id(key).one(session).await?.map(|row| row.seen_at))
}

/// Notes that the member looks at the desk now and returns when they did before. Only `board_seen` is written: a visit
/// can never undo a setting.
///
/// # Errors
/// A database error.
pub async fn visit(session: &Session, project_id: &str, member_id: &str) -> Result<Option<String>, DbErr> {
    let before = seen_at(session, project_id, member_id).await?;
    let row = board_seen::ActiveModel {
        project_id: Set(project_id.to_string()),
        member_id: Set(member_id.to_string()),
        seen_at: Set(time::now_iso()),
    };
    let keys = [board_seen::Column::ProjectId, board_seen::Column::MemberId];
    board_seen::Entity::insert(row)
        .on_conflict(OnConflict::columns(keys).update_column(board_seen::Column::SeenAt).to_owned())
        .exec_without_returning(session)
        .await?;
    session.commit().await?;
    Ok(before)
}

/// What the teams said in the last day, the newest answer of each ticket.
async fn teams(session: &Session, project_id: &str) -> Result<Vec<Value>, DbErr> {
    let rows = board_checkin::Entity::find()
        .filter(board_checkin::Column::ProjectId.eq(project_id))
        .filter(board_checkin::Column::Answer.is_not_null())
        .order_by_desc(board_checkin::Column::AskedAt)
        .limit(CHECKINS_READ)
        .all(session)
        .await?;
    let oldest = time::now() - Duration::hours(ANSWER_HOURS);
    let mut told = std::collections::HashSet::new();
    let fresh = rows.into_iter().filter(|r| {
        let at = r.answered_at.as_deref().unwrap_or(&r.asked_at);
        parse_iso(Some(at)).is_some_and(|at| at.to_utc() >= oldest) && told.insert(r.ticket_id.clone())
    });
    Ok(fresh
        .map(|r| {
            json!({
                "id": r.id,
                "ticket_id": r.ticket_id,
                "team": r.team,
                "at": r.answered_at.as_deref().unwrap_or(&r.asked_at),
                "answer": r.answer,
                "blocked": r.blocked.unwrap_or(false),
                "question": r.question,
            })
        })
        .collect())
}

/// What the findings part shows: the open ones as the board health panel orders them, with the suggestion about each.
fn findings(panel: &Map<String, Value>, suggestions: &HashMap<&str, &str>) -> Value {
    let list = |key: &str| panel.get(key).and_then(Value::as_array).cloned().unwrap_or_default();
    let mut items = list("needs_action");
    let total = panel.get("found_total").and_then(Value::as_u64).unwrap_or(items.len() as u64);
    for item in &mut items {
        let found = item.get("id").and_then(Value::as_str).and_then(|id| suggestions.get(id));
        if let (Some(action), Some(map)) = (found.copied(), item.as_object_mut()) {
            map.insert("action_id".into(), json!(action));
        }
    }
    json!({"total": total, "items": items, "snoozed": list("snoozed"), "dismissed": list("dismissed")})
}

/// Everything the desk shows. `since`: where "Done for you" starts; `None` reads the member's last visit.
///
/// # Errors
/// A database error.
pub async fn view(
    session: &Session,
    project_id: &str,
    member_id: &str,
    since: Option<&str>,
    can_change: bool,
) -> Result<Value, DbErr> {
    let stored = config::stored(session, project_id).await?;
    let panel = health::panel(session, project_id).await?;
    let (_, actions) = view::list(session, project_id, None).await?;
    let wanted = |row: &&Value, s: &str| row.get("state").and_then(Value::as_str) == Some(s);
    let waiting: Vec<Value> = actions.iter().filter(|r| wanted(r, state::SUGGESTED)).cloned().collect();
    let since = match since.filter(|s| !s.is_empty()) {
        Some(since) => since.to_string(),
        None => seen_at(session, project_id, member_id)
            .await?
            .unwrap_or_else(|| time::iso(&(time::now() - Duration::hours(FIRST_LOOK_HOURS)))),
    };
    let start = parse_iso(Some(&since)).map(|at| at.to_utc());
    let mut done: Vec<Value> = actions
        .iter()
        .filter(|r| wanted(r, state::DONE) || wanted(r, state::UNDONE))
        .filter(|r| start.is_none_or(|start| moved_at(r).is_some_and(|at| at >= start)))
        .cloned()
        .collect();
    done.sort_by_key(|r| std::cmp::Reverse(moved_at(r)));
    let done_total = done.iter().filter(|r| wanted(r, state::DONE)).count();
    let by_finding: HashMap<&str, &str> =
        waiting.iter().filter_map(|r| Some((r.get("finding_id")?.as_str()?, r.get("id")?.as_str()?))).collect();
    let counts = counts(session, project_id).await?.counts;
    let mode = stored.get("mode").cloned().unwrap_or(Value::Null);
    let rounds = panel.get("rounds").cloned().unwrap_or_else(|| json!([]));
    let last = round::last_full(session, project_id).await?;
    let next_look = panel.get("next_look").cloned().unwrap_or(Value::Null);
    let digest = panel.get("digest").cloned().unwrap_or(Value::Null);
    let chosen = stored.get("chosen").is_some_and(|v| !v.is_null());
    let next_full = panel.get("next_full").cloned().unwrap_or(Value::Null);
    let (text, greet) = if chosen && mode == "off" {
        (words::off_lines(), false)
    } else if chosen && last.is_none() {
        (words::first_lines(next_full.as_str()), false)
    } else {
        let text = words::day_lines(counts, last.as_ref().map(|r| r.started_at.as_str()), next_look.as_str());
        // "All quiet" is one line and takes no greeting
        let greet = text.len() > 1;
        (text, greet)
    };
    let day = json!({
        "text": text,
        "greet": greet,
        "by_ai": digest.get("by_ai").and_then(Value::as_bool).unwrap_or(false),
        "at": last.as_ref().and_then(|r| r.ended_at.clone()),
        "next_look": next_look,
        "next_full": next_full,
        "numbers": words::numbers(&digest),
    });
    let mut out = json!({
        "day": day,
        "needs_yes": {"total": waiting.len(), "items": waiting},
        "done": {"total": done_total, "since": since, "items": done},
        "teams": teams(session, project_id).await?,
        "findings": findings(&panel, &by_finding),
        "ai": last.as_ref().map(|r| r.ai.clone()),
        "mode": mode,
        "chosen": stored.get("chosen").cloned().unwrap_or(Value::Null),
        "chosen_by": stored.get("chosen_by").cloned().unwrap_or(Value::Null),
        "ai_on": stored.get("ai").and_then(Value::as_bool).unwrap_or(false),
        "rounds": rounds,
        "can_change": can_change,
        "no_team": settings::first_team(session, project_id).await?.is_none(),
        "log_broken": Value::Null,
        "line": words::note_line(counts),
    });
    for key in ["paused", "uses_plan", "not_ready", "board_ai"] {
        if let Some(value) = panel.get(key) {
            out[key] = value.clone();
        }
    }
    Ok(out)
}
