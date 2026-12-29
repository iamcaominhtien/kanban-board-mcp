//! The look: plain code, no AI. [`load`] reads what a project's board holds and [`find`] says what needs a person,
//! one finding per kind and ticket (`wip`: per person or team).

use std::collections::{HashMap, HashSet};

use chrono::{DateTime, Datelike, Duration, NaiveDate, TimeZone, Utc};
use kb_ai::store::{loads, parse_iso};
use kb_db::Session;
use kb_db::entities::{ai_question, ai_run, ai_run_step, member, release, release_ticket, ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect};
use serde_json::{Map, Value, json};

use super::config::Config;

/// The actor whose own comments and changes are no activity on a ticket, or it would hide its own finding.
pub const BOARD_AI: &str = "Board AI";
/// The states of a run that still goes on.
const ACTIVE_RUNS: [&str; 4] = ["queued", "starting", "running", "needs_input"];

/// One thing the look found.
#[derive(Debug, Clone, PartialEq)]
pub struct Finding {
    /// One of `health::KINDS`.
    pub kind: &'static str,
    /// The ticket it names; None for `wip` and for a question that is about no ticket.
    pub ticket_id: Option<String>,
    /// What tells it apart from another finding of its kind: the ticket, the member or the question.
    pub subject: String,
    /// The ticket's title, or a sentence for a finding with no ticket.
    pub title: String,
    /// One sentence on what was seen.
    pub detail: String,
    /// 1 to 100, the higher the more urgent.
    pub score: f64,
    /// What else is kept with it (`by`, `why`, `member`, `question`).
    pub data: Map<String, Value>,
}

/// One run of a ticket, as far as the look reads it.
#[derive(Debug, Clone, Default)]
pub struct Run {
    /// The ticket it worked on.
    pub ticket_id: String,
    /// Its state.
    pub state: String,
    /// The newest moment the run is known to have done something.
    pub last: Option<DateTime<Utc>>,
    /// When it ended.
    pub ended: Option<DateTime<Utc>>,
}

/// What the look reads of a project.
#[derive(Debug, Default)]
pub struct Facts {
    /// Every ticket of the project, the oldest first.
    pub tickets: Vec<ticket::Model>,
    /// The members of the project by id.
    pub members: HashMap<String, member::Model>,
    /// The open questions of the project.
    pub questions: Vec<ai_question::Model>,
    /// The runs that worked on a ticket (not the assistant's turns).
    pub runs: Vec<Run>,
    /// The tickets a running release looks after.
    pub releasing: HashSet<String>,
}

fn utc(text: Option<&str>) -> Option<DateTime<Utc>> {
    parse_iso(text).map(|at| at.with_timezone(&Utc))
}

/// Reads what [`find`] needs.
pub async fn load(session: &Session, project_id: &str) -> Result<Facts, DbErr> {
    let tickets = ticket::Entity::find()
        .filter(ticket::Column::ProjectId.eq(project_id))
        .order_by_asc(ticket::Column::CreatedAt)
        .order_by_asc(ticket::Column::Id)
        .all(session)
        .await?;
    let members = member::Entity::find()
        .filter(member::Column::ProjectId.eq(project_id))
        .all(session)
        .await?
        .into_iter()
        .map(|m| (m.id.clone(), m))
        .collect();
    let questions = ai_question::Entity::find()
        .filter(ai_question::Column::ProjectId.eq(project_id))
        .filter(ai_question::Column::State.eq("open"))
        .order_by_asc(ai_question::Column::AskedAt)
        .all(session)
        .await?;
    type Row = (String, Option<String>, String, String, Option<String>, Option<String>, Option<String>);
    let rows: Vec<Row> = ai_run::Entity::find()
        .select_only()
        .column(ai_run::Column::Id)
        .column(ai_run::Column::TicketId)
        .column(ai_run::Column::State)
        .column(ai_run::Column::QueuedAt)
        .column(ai_run::Column::StartedAt)
        .column(ai_run::Column::EndedAt)
        .column(ai_run::Column::LastOutputAt)
        .filter(ai_run::Column::ProjectId.eq(project_id))
        .filter(ai_run::Column::Kind.ne("assistant"))
        .filter(ai_run::Column::TicketId.is_not_null())
        .into_tuple()
        .all(session)
        .await?;
    // a step is activity too: ask for the newest one of the runs of tickets in progress only
    let busy: HashSet<&str> = tickets.iter().filter(|t| t.status == "in-progress").map(|t| t.id.as_str()).collect();
    let of_busy: Vec<&str> = rows
        .iter()
        .filter(|row| row.1.as_deref().is_some_and(|t| busy.contains(t)))
        .map(|row| row.0.as_str())
        .collect();
    let mut stepped: HashMap<String, String> = HashMap::new();
    for chunk in of_busy.chunks(500) {
        let found: Vec<(String, Option<String>)> = ai_run_step::Entity::find()
            .select_only()
            .column(ai_run_step::Column::RunId)
            .column_as(ai_run_step::Column::At.max(), "at")
            .filter(ai_run_step::Column::RunId.is_in(chunk.iter().copied()))
            .group_by(ai_run_step::Column::RunId)
            .into_tuple()
            .all(session)
            .await?;
        stepped.extend(found.into_iter().filter_map(|(run, at)| Some((run, at?))));
    }
    let runs = rows
        .into_iter()
        .filter_map(|(id, ticket_id, state, queued, started, ended, output)| {
            let step = stepped.get(&id).map(String::as_str);
            let times = [Some(queued.as_str()), started.as_deref(), ended.as_deref(), output.as_deref(), step];
            Some(Run {
                ticket_id: ticket_id?,
                state,
                last: times.into_iter().filter_map(utc).max(),
                ended: utc(ended.as_deref()),
            })
        })
        .collect();
    let running: Vec<String> = release::Entity::find()
        .filter(release::Column::ProjectId.eq(project_id))
        .filter(release::Column::State.eq("running"))
        .all(session)
        .await?
        .into_iter()
        .map(|r| r.ticket_id)
        .collect();
    let releasing = if running.is_empty() {
        HashSet::new()
    } else {
        release_ticket::Entity::find()
            .filter(release_ticket::Column::ReleaseId.is_in(running))
            .filter(release_ticket::Column::State.ne("moved_out"))
            .all(session)
            .await?
            .into_iter()
            .map(|r| r.ticket_id)
            .collect()
    };
    Ok(Facts { tickets, members, questions, runs, releasing })
}

/// The newest moment somebody other than Board AI wrote on the ticket: a change, a comment or a work note.
pub fn written_at(t: &ticket::Model) -> Option<DateTime<Utc>> {
    let mut newest = utc(Some(&t.created_at));
    let mut own: Vec<DateTime<Utc>> = Vec::new();
    for (log, who) in [(&t.activity_log, "actor"), (&t.comments, "author"), (&t.work_log, "author")] {
        let Value::Array(entries) = loads(Some(log), json!([])) else { continue };
        for entry in entries {
            let Some(at) = utc(entry.get("at").and_then(Value::as_str)) else { continue };
            if entry.get(who).and_then(Value::as_str) == Some(BOARD_AI) {
                own.push(at);
            } else {
                newest = newest.max(Some(at));
            }
        }
    }
    // a change that leaves no entry still moves `updated_at`, unless it was Board AI's own
    let updated = utc(Some(&t.updated_at));
    let of_board_ai = |at: DateTime<Utc>| own.iter().any(|mine| (at - *mine).num_seconds().abs() <= 5);
    newest.max(updated.filter(|at| !of_board_ai(*at)))
}

fn is_open(t: &ticket::Model) -> bool {
    !matches!(t.status.as_str(), "done" | "wont_do")
}

fn rank(priority: &str) -> u8 {
    match priority {
        "low" => 0,
        "high" => 2,
        "critical" => 3,
        _ => 1,
    }
}

fn title_case(word: &str) -> String {
    let mut chars = word.chars();
    chars.next().map(|c| c.to_uppercase().chain(chars).collect()).unwrap_or_default()
}

/// The ids of a JSON list of ticket ids.
fn ids(text: &str) -> Vec<String> {
    match loads(Some(text), json!([])) {
        Value::Array(list) => list.iter().filter_map(|v| v.as_str().map(str::to_string)).collect(),
        _ => Vec::new(),
    }
}

/// "the Docs team", for a team called "Docs" or "Docs team".
fn team_phrase(name: &str) -> String {
    if name.to_lowercase().ends_with("team") { format!("the {name}") } else { format!("the {name} team") }
}

fn days_word(n: i64) -> String {
    if n == 1 { "1 day".to_string() } else { format!("{n} days") }
}

/// "today", "tomorrow" or the weekday of a date at most a week away.
fn day_name(date: NaiveDate, today: NaiveDate) -> String {
    match (date - today).num_days() {
        0 => "today".to_string(),
        1 => "tomorrow".to_string(),
        -1 => "yesterday".to_string(),
        -7..=7 => format!("on {}", date.format("%A")),
        _ => format!("on {} {}", date.day(), date.format("%B")),
    }
}

fn finding(kind: &'static str, t: &ticket::Model, detail: String, score: f64) -> Finding {
    let mut data = Map::new();
    data.insert("by".into(), json!("rules"));
    data.insert("why".into(), json!(detail));
    Finding {
        kind,
        ticket_id: Some(t.id.clone()),
        subject: t.id.clone(),
        title: t.title.chars().take(200).collect(),
        detail,
        score,
        data,
    }
}

/// The longest chain of open tickets that wait one behind the other, from `id` on, `id` included.
fn longest<'a>(
    id: &'a str,
    waiting: &'a HashMap<String, Vec<String>>,
    seen: &mut HashMap<&'a str, Vec<&'a str>>,
    path: &mut HashSet<&'a str>,
) -> Vec<&'a str> {
    if let Some(known) = seen.get(id) {
        return known.clone();
    }
    // tickets that wait for each other: the chain ends where it comes round
    if !path.insert(id) {
        return Vec::new();
    }
    let mut best: Vec<&str> = Vec::new();
    for next in waiting.get(id).into_iter().flatten() {
        let tail = longest(next, waiting, seen, path);
        if tail.len() > best.len() {
            best = tail;
        }
    }
    path.remove(id);
    best.insert(0, id);
    seen.insert(id, best.clone());
    best
}

/// What needs a person on this board at `now` (its zone says what day it is), the oldest ticket first in each kind.
pub fn find<Tz: TimeZone>(facts: &Facts, cfg: &Config, now: &DateTime<Tz>) -> Vec<Finding> {
    let moment = now.with_timezone(&Utc);
    let today = now.date_naive();
    let by_id: HashMap<&str, &ticket::Model> = facts.tickets.iter().map(|t| (t.id.as_str(), t)).collect();
    let mut runs: HashMap<&str, Vec<&Run>> = HashMap::new();
    for run in &facts.runs {
        runs.entry(run.ticket_id.as_str()).or_default().push(run);
    }
    let asked: HashSet<&str> = facts.questions.iter().filter_map(|q| q.ticket_id.as_deref()).collect();
    // blocker -> the open tickets that wait for it, and the other way round
    let mut waiting: HashMap<String, Vec<String>> = HashMap::new();
    let mut blockers: HashMap<String, Vec<String>> = HashMap::new();
    let open = |id: &str| by_id.get(id).is_some_and(|t| is_open(t));
    for t in facts.tickets.iter().filter(|t| is_open(t)) {
        let behind = ids(&t.blocks).into_iter().map(|next| (t.id.clone(), next));
        let before = ids(&t.blocked_by).into_iter().map(|first| (first, t.id.clone()));
        for (first, next) in behind.chain(before) {
            if first != next && open(&first) && open(&next) {
                let list = waiting.entry(first.clone()).or_default();
                if !list.contains(&next) {
                    list.push(next.clone());
                    blockers.entry(next).or_default().push(first);
                }
            }
        }
    }

    let mut out = Vec::new();
    let mut in_progress: HashMap<&str, i64> = HashMap::new();
    let mut walked = HashMap::new();
    for t in &facts.tickets {
        // a release and the tickets of a running release are the driver's business
        if t.r#type == "release" || facts.releasing.contains(&t.id) || !is_open(t) {
            continue;
        }
        let assignee = t.assignee.as_deref().and_then(|id| facts.members.get(id));
        let team = assignee.filter(|m| m.kind == "ai");
        let of_ticket = runs.get(t.id.as_str()).map(Vec::as_slice).unwrap_or_default();
        if t.status == "in-progress" {
            if let Some(member) = assignee {
                *in_progress.entry(member.id.as_str()).or_default() += 1;
            }
            let last = written_at(t).max(of_ticket.iter().filter_map(|r| r.last).max());
            let idle = last.map_or(0, |last| (moment - last).num_days());
            if idle >= cfg.stuck_days {
                let who = assignee.map_or_else(|| "Nobody has it.".to_string(), |m| format!("{} has it.", m.name));
                let detail = format!("{who} Nothing happened for {}.", days_word(idle));
                let score = (50 + 5 * (idle - cfg.stuck_days)).min(90);
                out.push(finding("stuck", t, detail, score as f64));
            }
            let ended = of_ticket.iter().filter_map(|r| r.ended).max();
            let active = of_ticket.iter().any(|r| ACTIVE_RUNS.contains(&r.state.as_str()));
            if let (Some(member), Some(ended), false) = (team, ended, active) {
                // what the run wrote as it ended is its own; anything later means somebody looked
                let silent = written_at(t).is_none_or(|at| at <= ended + Duration::seconds(60));
                if silent && !asked.contains(t.id.as_str()) && moment - ended > Duration::hours(1) {
                    let detail = format!("The last run of {} ended and nothing followed.", team_phrase(&member.name));
                    out.push(finding("ended", t, detail, 65.0));
                }
            }
        }
        // a chain is named at its first ticket, the one that waits for nothing
        if !blockers.contains_key(&t.id) {
            let chain = longest(t.id.as_str(), &waiting, &mut walked, &mut HashSet::new());
            if chain.len() >= 3 {
                let (second, third) = (chain[1], chain[2]);
                let detail = if chain.len() == 3 {
                    format!("{second} waits for it, and {third} waits for that one.")
                } else {
                    format!("{second} waits for it, {third} for that one, and so on: {} in a row.", chain.len())
                };
                let score = (60 + 5 * chain.len()).min(100);
                out.push(finding("chain", t, detail, score as f64));
            }
        }
        let started = matches!(t.status.as_str(), "in-progress" | "review" | "testing");
        let urgent = matches!(t.priority.as_str(), "critical" | "high");
        if assignee.is_none() && urgent && matches!(t.status.as_str(), "todo" | "in-progress") {
            let detail = format!("It is {} and nobody has it.", title_case(&t.priority));
            out.push(finding("unassigned", t, detail, 55.0));
        }
        if let Some(due) = t.due_date.as_deref().and_then(|d| d.get(..10)).and_then(|d| d.parse::<NaiveDate>().ok()) {
            let late = due < today;
            if late || (!started && (due - today).num_days() <= 2) {
                let not = if started { "not done" } else { "not started" };
                let was = if late { "Was due" } else { "Due" };
                let detail = format!("{was} {}, {not}.", day_name(due, today));
                out.push(finding("at_risk", t, detail, if late { 85.0 } else { 70.0 }));
            }
        }
        let lower = blockers
            .get(&t.id)
            .into_iter()
            .flatten()
            .filter_map(|id| by_id.get(id.as_str()).copied())
            .find(|first| rank(&first.priority) < rank(&t.priority));
        if let Some(first) = lower {
            let detail = format!(
                "It is {} and waits for {}, which is {}.",
                title_case(&t.priority),
                first.id,
                title_case(&first.priority)
            );
            out.push(finding("priority", t, detail, 45.0));
        }
        if let Some(member) = team.filter(|_| t.status == "todo") {
            let none = match loads(Some(&t.acceptance_criteria), json!([])) {
                Value::Array(list) => list.is_empty(),
                _ => true,
            };
            if none {
                let mut phrase = team_phrase(&member.name);
                phrase.replace_range(..1, "T");
                let detail = format!("{phrase} has it, and it has no criteria.");
                out.push(finding("no_criteria", t, detail, 35.0));
            }
        }
    }

    let mut over: Vec<(&str, i64)> = in_progress.into_iter().filter(|(_, n)| *n > cfg.wip_limit).collect();
    over.sort_by_key(|(member, _)| *member);
    for (id, n) in over {
        let Some(member) = facts.members.get(id) else { continue };
        let detail = format!("More than {} at once.", cfg.wip_limit);
        let mut data = Map::new();
        data.insert("by".into(), json!("rules"));
        data.insert("why".into(), json!(detail));
        data.insert("member".into(), json!(id));
        out.push(Finding {
            kind: "wip",
            ticket_id: None,
            subject: id.to_string(),
            title: format!("{} has {n} tickets in progress", member.name),
            detail,
            score: (40 + 10 * (n - cfg.wip_limit - 1)).min(100) as f64,
            data,
        });
    }
    questions(facts, &by_id, moment, &mut out);
    out
}

/// The `question` findings: a team (or an AI from outside) has waited more than four hours for an answer.
fn questions(facts: &Facts, by_id: &HashMap<&str, &ticket::Model>, now: DateTime<Utc>, out: &mut Vec<Finding>) {
    let mut told: HashSet<&str> = HashSet::new();
    for q in &facts.questions {
        let asker = loads(Some(&q.asker), json!({}));
        let who = match asker.get("kind").and_then(Value::as_str) {
            Some("team") => {
                let name = asker.get("team").and_then(Value::as_str).unwrap_or("AI");
                team_phrase(name)
            }
            Some("outside") => "an AI from outside".to_string(),
            // the board's own questions wait on the desk, not in the findings
            _ => continue,
        };
        let Some(waited) = utc(Some(&q.asked_at)).map(|at| now - at) else { continue };
        if waited <= Duration::hours(4) || !told.insert(q.ticket_id.as_deref().unwrap_or(&q.id)) {
            continue;
        }
        let detail = format!("A question of {who} is open for {} hours.", waited.num_hours());
        let ticket = q.ticket_id.as_deref().and_then(|id| by_id.get(id));
        match ticket {
            Some(t) if is_open(t) => out.push(finding("question", t, detail, 75.0)),
            Some(_) => {}
            None => {
                let mut data = Map::new();
                data.insert("by".into(), json!("rules"));
                data.insert("why".into(), json!(detail));
                data.insert("question".into(), json!(q.id));
                out.push(Finding {
                    kind: "question",
                    ticket_id: None,
                    subject: q.id.clone(),
                    title: q.text.chars().take(80).collect(),
                    detail,
                    score: 75.0,
                    data,
                });
            }
        }
    }
}

#[cfg(test)]
#[path = "rules_tests.rs"]
mod tests;
