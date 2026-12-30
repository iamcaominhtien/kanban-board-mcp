//! What needs the person now, in one answer: open questions, reviews, what waits for a Yes, the findings by score,
//! what is due, the runs that are going, what is stuck and what was done since yesterday evening.

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

use chrono::{DateTime, Days, Local, NaiveDate};
use kb_ai_run::health::ENDED;
use kb_db::Session;
use kb_db::entities::{ai_insight, ai_question, ai_run, ai_run_step, board_action, member, project, ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use serde_json::{Value, json};

use super::rows::{change, cut};
use super::{log, when};

use crate::assistant::round::rules::BOARD_AI;
use crate::assistant::round::{self, config, rules, store};
use crate::assistant::tidy::board::Board;
use crate::assistant::tidy::{holds, state};

/// How far ahead "due soon" looks, in days.
const DUE_DAYS: u64 = 3;
/// The most entries of the log that "done since yesterday" gives.
const DONE_MAX: usize = 30;

fn open(ticket: &ticket::Model) -> bool {
    !matches!(ticket.status.as_str(), "done" | "wont_do")
}

/// The ids in a column that holds a JSON list of ticket keys.
fn keys(column: &str) -> Vec<String> {
    serde_json::from_str::<Vec<String>>(column).unwrap_or_default()
}

/// Each open ticket that waits, with what it waits for, both ways a link may be written.
fn waiting(tickets: &[ticket::Model]) -> BTreeMap<String, Vec<String>> {
    let alive: HashSet<&str> = tickets.iter().filter(|t| open(t)).map(|t| t.id.as_str()).collect();
    let mut out: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for t in tickets.iter().filter(|t| open(t)) {
        let after = keys(&t.blocks).into_iter().map(|next| (t.id.clone(), next));
        let before = keys(&t.blocked_by).into_iter().map(|first| (first, t.id.clone()));
        for (first, next) in after.chain(before) {
            if first != next && alive.contains(first.as_str()) && alive.contains(next.as_str()) {
                let list = out.entry(next).or_default();
                if !list.contains(&first) {
                    list.push(first);
                }
            }
        }
    }
    out
}

/// Every ticket `start` waits for, directly or through others; `start` is one of them when it waits in a circle.
fn behind(start: &str, waiting: &BTreeMap<String, Vec<String>>) -> BTreeSet<String> {
    let mut found = BTreeSet::new();
    let mut next = vec![start];
    while let Some(at) = next.pop() {
        for first in waiting.get(at).into_iter().flatten() {
            if found.insert(first.clone()) {
                next.push(first);
            }
        }
    }
    found
}

/// The tickets that stand in a circle: each waits, through others, for itself.
fn in_circles(waiting: &BTreeMap<String, Vec<String>>) -> BTreeSet<String> {
    waiting.keys().filter(|id| behind(id, waiting).contains(*id)).cloned().collect()
}

/// The way down from `start`, one blocker at a time, until a ticket that waits for nothing or one that was passed.
/// From a ticket that stands in a circle it goes round that circle, whatever else it waits for.
fn way_down(start: &str, waiting: &BTreeMap<String, Vec<String>>, circles: &BTreeSet<String>) -> Vec<String> {
    let mut chain = vec![start.to_string()];
    let mut seen: HashSet<&str> = HashSet::from([start]);
    let mut at = start;
    let round = circles.contains(start);
    let next = |at: &str| {
        let blockers = waiting.get(at)?;
        let back = blockers.iter().find(|one| round && behind(one, waiting).contains(start));
        back.or_else(|| blockers.first())
    };
    while let Some(first) = next(at) {
        chain.push(first.clone());
        if !seen.insert(first.as_str()) {
            break;
        }
        at = first.as_str();
    }
    chain
}

/// What is stuck: from each ticket nothing waits for, down to the one that can be done now; and each circle once.
fn stuck(tickets: &[ticket::Model], names: &HashMap<String, String>) -> Vec<Value> {
    let waiting = waiting(tickets);
    let circles = in_circles(&waiting);
    let waited: HashSet<&String> = waiting.values().flatten().collect();
    let by_id: HashMap<&str, &ticket::Model> = tickets.iter().map(|t| (t.id.as_str(), t)).collect();
    let step = |id: &str| {
        let ticket = by_id.get(id);
        json!({
            "ticket": id,
            "title": ticket.map(|t| &t.title),
            "status": ticket.map(|t| &t.status),
            "priority": ticket.map(|t| &t.priority),
            "assignee": ticket.and_then(|t| t.assignee.as_ref()).and_then(|a| names.get(a)),
            "waits_for": waiting.get(id),
        })
    };
    let mut told: HashSet<String> = HashSet::new();
    let mut out = Vec::new();
    // the ends of the chains first, then what only stands in a circle
    let ends = waiting.keys().filter(|id| !waited.contains(id));
    let others = waiting.keys().filter(|id| waited.contains(id));
    for start in ends.chain(others) {
        if told.contains(start) {
            continue;
        }
        let chain = way_down(start, &waiting, &circles);
        let all = behind(start, &waiting);
        told.extend(chain.iter().cloned());
        let circle = circles.contains(start);
        if circle {
            // the whole circle is told once
            told.extend(all.iter().filter(|id| behind(id, &waiting).contains(start)).cloned());
        }
        // what can be done now: everything down there that waits for nothing
        let start_with: Vec<&String> = all.iter().filter(|id| !waiting.contains_key(*id)).collect();
        out.push(json!({
            "circle": circle,
            "leads_into_circle": !circle && all.iter().any(|id| circles.contains(id)),
            "start_with": start_with,
            "chain": chain.iter().map(|id| step(id)).collect::<Vec<_>>(),
        }));
    }
    out
}

/// The open tickets marked Pending, with what each waits on.
fn pending(tickets: &[ticket::Model], names: &HashMap<String, String>, now: DateTime<Local>) -> Vec<Value> {
    tickets
        .iter()
        .filter(|t| open(t) && t.pending)
        .map(|t| {
            let person = t.pending_member_id.as_ref().and_then(|id| names.get(id));
            json!({
                "ticket": t.id,
                "title": t.title,
                "waits_on": t.pending_ticket_id.as_ref().or(person).or(t.pending_party.as_ref()),
                "note": t.pending_note.as_deref().map(cut),
                "since": t.pending_since.as_deref().map(|at| when::stored(at, now)),
            })
        })
        .collect()
}

/// When the ticket last went to Review, by its activity log; None when the log does not say.
fn in_review_since(ticket: &ticket::Model, now: DateTime<Local>) -> Option<String> {
    let log: Vec<Value> = serde_json::from_str(&ticket.activity_log).unwrap_or_default();
    let went = log.iter().rev().find(|e| e["field"] == "status" && e["to"] == "review")?;
    went["at"].as_str().map(|at| when::stored(at, now))
}

/// The day of a due date, when it is one.
fn due_day(ticket: &ticket::Model) -> Option<NaiveDate> {
    ticket.due_date.as_deref().and_then(|d| d.get(..10)).and_then(|d| d.parse().ok())
}

/// The open tickets that are late or due within [`DUE_DAYS`] days, the earliest first.
fn due(tickets: &[ticket::Model], names: &HashMap<String, String>, today: NaiveDate) -> Vec<Value> {
    let last = today.checked_add_days(Days::new(DUE_DAYS)).unwrap_or(today);
    let waits = waiting(tickets);
    let mut found: Vec<(NaiveDate, &ticket::Model)> = tickets
        .iter()
        .filter(|t| open(t))
        .filter_map(|t| due_day(t).filter(|day| *day <= last).map(|day| (day, t)))
        .collect();
    found.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.id.cmp(&b.1.id)));
    found
        .into_iter()
        .map(|(day, t)| {
            json!({
                "ticket": t.id,
                "title": t.title,
                "due": rules::day_name(day, today),
                "date": day.to_string(),
                "overdue": day < today,
                "status": t.status,
                "priority": t.priority,
                "assignee": t.assignee.as_ref().and_then(|a| names.get(a)),
                "tickets_waiting_for_it": waits.values().filter(|blockers| blockers.contains(&t.id)).count(),
            })
        })
        .collect()
}

/// The questions a team waits with an answer for.
async fn questions(session: &Session, project_id: &str, now: DateTime<Local>) -> Result<Vec<Value>, DbErr> {
    let rows = ai_question::Entity::find()
        .filter(ai_question::Column::ProjectId.eq(project_id))
        .filter(ai_question::Column::State.eq("open"))
        .order_by_asc(ai_question::Column::AskedAt)
        .all(session)
        .await?;
    Ok(rows
        .into_iter()
        .map(|q| {
            let asker: Value = serde_json::from_str(&q.asker).unwrap_or(Value::Null);
            json!({
                "ticket": q.ticket_id,
                "from": asker.get("name").cloned().unwrap_or(Value::Null),
                "question": cut(&q.text),
                "asked_at": when::stored(&q.asked_at, now),
                "work_stops_until_answered": q.level == "stops",
            })
        })
        .collect())
}

/// The runs of teams that are going, with their last step.
async fn running(session: &Session, project_id: &str) -> Result<Vec<ai_run::Model>, DbErr> {
    ai_run::Entity::find()
        .filter(ai_run::Column::ProjectId.eq(project_id))
        .filter(ai_run::Column::Kind.ne("assistant"))
        .filter(ai_run::Column::State.is_not_in(ENDED))
        .order_by_asc(ai_run::Column::QueuedAt)
        .all(session)
        .await
}

async fn run_line(
    session: &Session,
    run: &ai_run::Model,
    board: &Board,
    names: &HashMap<String, String>,
    now: DateTime<Local>,
) -> Result<Value, DbErr> {
    // the question Board AI put to the team is not what the team did last
    let step = ai_run_step::Entity::find()
        .filter(ai_run_step::Column::RunId.eq(run.id.as_str()))
        .filter(ai_run_step::Column::Title.not_like(format!("From {BOARD_AI}:%")))
        .order_by_desc(ai_run_step::Column::Seq)
        .one(session)
        .await?;
    let title = run.ticket_id.as_deref().and_then(|id| board.ticket(id)).map(|t| &t.title);
    Ok(json!({
        "ticket": run.ticket_id,
        "title": title,
        "team": names.get(&run.member_id),
        "state": run.state,
        "since": run.started_at.as_deref().or(Some(&run.queued_at)).map(|at| when::stored(at, now)),
        "last_step": step.map(|s| json!({"text": cut(&s.title), "at": when::stored(&s.at, now)})),
    }))
}

/// The rows of the last look that still hold, with the words and the score a look made now would give them. A rule's
/// row goes when the rule no longer finds it. What the AI added keeps its words, which nothing here can check.
async fn still_holding(
    session: &Session,
    project_id: &str,
    rows: Vec<ai_insight::Model>,
) -> Result<Vec<ai_insight::Model>, DbErr> {
    let cfg = config::load(session, project_id).await?;
    let facts = rules::load(session, project_id).await?;
    let (facts, _, found) = round::find_now(facts, cfg).await?;
    let now: HashMap<(&str, &str), &rules::Finding> = found.iter().map(|f| ((f.kind, f.subject.as_str()), f)).collect();
    let taken: HashSet<&str> = facts
        .tickets
        .iter()
        .filter(|t| t.assignee.as_ref().is_some_and(|who| facts.members.contains_key(who)))
        .map(|t| t.id.as_str())
        .collect();
    Ok(rows
        .into_iter()
        .filter_map(|mut row| {
            if store::by_ai(&row) {
                let had_nobody = row.kind == "unassigned";
                return (!(had_nobody && row.ticket_id.as_deref().is_some_and(|t| taken.contains(t)))).then_some(row);
            }
            let subject = store::subject_of(&row);
            let fresh = now.get(&(row.kind.as_str(), subject.as_str()))?;
            row.title.clone_from(&fresh.title);
            row.detail.clone_from(&fresh.detail);
            row.score = fresh.score.into();
            Some(row)
        })
        .collect())
}

/// The open findings of the last look that still hold, the highest score first.
async fn findings(session: &Session, project_id: &str) -> Result<Vec<Value>, DbErr> {
    let alive = round::alive(session, project_id).await?;
    let mut rows = ai_insight::Entity::find()
        .filter(ai_insight::Column::ProjectId.eq(project_id))
        .filter(ai_insight::Column::State.eq("open"))
        .all(session)
        .await?;
    rows.retain(|row| round::shown(row, &alive));
    // reading the settings of a round can write them, so a project with no finding is left alone
    if !rows.is_empty() {
        rows = still_holding(session, project_id, rows).await?;
    }
    rows.sort_by(|a, b| b.score.get().total_cmp(&a.score.get()).then_with(|| a.key.cmp(&b.key)));
    Ok(rows
        .into_iter()
        .map(|f| {
            let title = f.ticket_id.as_ref().and_then(|id| alive.get(id)).map(|(title, _)| title.clone());
            json!({"ticket": f.ticket_id, "title": title, "kind": f.kind, "what": cut(&f.detail), "about": cut(&f.title),
                   "score": f.score.get()})
        })
        .collect())
}

/// Everything about one project that needs the person, or that they should know this morning.
pub(super) async fn read(session: &Session, project: &project::Model, now: DateTime<Local>) -> Result<Value, DbErr> {
    let project_id = project.id.as_str();
    let tickets = ticket::Entity::find()
        .filter(ticket::Column::ProjectId.eq(project_id))
        .order_by_asc(ticket::Column::CreatedAt)
        .order_by_asc(ticket::Column::Id)
        .all(session)
        .await?;
    let names: HashMap<String, String> =
        member::Entity::find().all(session).await?.into_iter().map(|m| (m.id, m.name)).collect();
    let board = Board::load(session, project_id).await?;
    let going = running(session, project_id).await?;
    let mut runs = Vec::new();
    for run in &going {
        runs.push(run_line(session, run, &board, &names, now).await?);
    }
    let worked: HashSet<&str> = going.iter().filter_map(|run| run.ticket_id.as_deref()).collect();
    let reviews: Vec<Value> = tickets
        .iter()
        .filter(|t| t.status == "review" && !worked.contains(t.id.as_str()))
        .map(|t| {
            json!({"ticket": t.id, "title": t.title, "priority": t.priority,
                   "since": in_review_since(t, now)})
        })
        .collect();
    let mut suggestions: Vec<Value> = Vec::new();
    let asked = board_action::Entity::find()
        .filter(board_action::Column::ProjectId.eq(project_id))
        .filter(board_action::Column::State.eq(state::SUGGESTED))
        .filter(board_action::Column::DecidedAt.is_null())
        .order_by_asc(board_action::Column::CreatedAt)
        .all(session)
        .await?;
    // one the person has made by hand is not asked for again; only reading it marks nothing
    for row in holds::judge(session, &board, project_id, asked).await?.into_iter().filter_map(|(_, read)| read) {
        suggestions.push(change(&row, &board, now));
    }
    let last_look = round::list(session, project_id, 1).await?.pop();
    let range = log::Range { since: None, until: None, limit: Some(DONE_MAX) };
    let done = log::read(session, project_id, None, range, now).await?;
    let newest = tickets.last().map(|t| t.id.clone());
    Ok(json!({
        "looked_at": last_look.map(|r| r.started_at),
        "questions": questions(session, project_id, now).await?,
        "reviews": reviews,
        "waits_for_your_yes": suggestions,
        "findings": findings(session, project_id).await?,
        "due": due(&tickets, &names, now.date_naive()),
        "stuck": stuck(&tickets, &names),
        "pending": pending(&tickets, &names, now),
        "running": runs,
        "done_since_yesterday": done,
        "newest_ticket": newest,
    }))
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::{behind, in_circles, way_down};

    fn waits(pairs: &[(&str, &str)]) -> BTreeMap<String, Vec<String>> {
        let mut out: BTreeMap<String, Vec<String>> = BTreeMap::new();
        for (ticket, first) in pairs {
            out.entry((*ticket).to_string()).or_default().push((*first).to_string());
        }
        out
    }

    #[test]
    fn a_chain_ends_at_the_ticket_that_can_start() {
        let waiting = waits(&[("A-3", "A-2"), ("A-2", "A-1")]);
        assert_eq!(way_down("A-3", &waiting, &in_circles(&waiting)), ["A-3", "A-2", "A-1"]);
        assert!(!behind("A-3", &waiting).contains("A-3"));
    }

    #[test]
    fn everything_that_holds_a_ticket_is_behind_it() {
        let waiting = waits(&[("A-4", "A-3"), ("A-4", "A-2"), ("A-2", "A-1")]);
        let all: Vec<String> = behind("A-4", &waiting).into_iter().collect();
        assert_eq!(all, ["A-1", "A-2", "A-3"]);
    }

    #[test]
    fn a_circle_ends_where_it_began() {
        let waiting = waits(&[("A-1", "A-2"), ("A-2", "A-1")]);
        assert_eq!(way_down("A-1", &waiting, &in_circles(&waiting)), ["A-1", "A-2", "A-1"]);
        assert!(behind("A-1", &waiting).contains("A-1"));
    }

    #[test]
    fn a_ticket_before_a_circle_is_not_part_of_it() {
        let waiting = waits(&[("A-3", "A-1"), ("A-1", "A-2"), ("A-2", "A-1")]);
        assert!(!behind("A-3", &waiting).contains("A-3"));
        assert!(behind("A-3", &waiting).contains("A-1"));
    }

    #[test]
    fn a_circle_through_a_second_blocker_is_the_way_that_is_told() {
        let waiting = waits(&[("A-1", "A-2"), ("A-1", "A-3"), ("A-3", "A-1")]);
        assert_eq!(way_down("A-1", &waiting, &in_circles(&waiting)), ["A-1", "A-3", "A-1"]);
    }
}
