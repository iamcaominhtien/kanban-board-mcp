//! The look: plain code, no AI. [`load`] reads what a project's board holds and [`find`] says what needs a person,
//! one finding per kind and ticket (`wip`: per person or team).

use std::collections::{HashMap, HashSet};

use chrono::{DateTime, Datelike, Duration, NaiveDate, TimeZone, Utc};
use kb_ai::store::{loads, parse_iso};
use kb_db::Session;
use kb_db::entities::{ai_question, ai_run, ai_run_step, member, release, release_ticket, ticket};
use kb_db::sea_orm::{ColumnTrait, Condition, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect};
use serde_json::{Map, Value, json};

use super::config::Config;

/// The actor whose own comments and changes are no activity on a ticket, or it would hide its own finding.
pub const BOARD_AI: &str = kb_base::activity::BOARD_AI;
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
    // a step is activity too: ask for the newest one of the runs of tickets in progress only. A line Board AI put into
    // a run is not: asking a team that hangs does not make it any less stuck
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
            .filter(
                Condition::any()
                    .add(ai_run_step::Column::Kind.ne("message"))
                    .add(ai_run_step::Column::Title.not_like(format!("From {BOARD_AI}:%"))),
            )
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

/// Whether the entry only says that a team was asked, by whomever, or did not answer: nothing happened by it.
fn only_asks(entry: &Value) -> bool {
    entry.get("field").and_then(Value::as_str) == Some("checkin")
        && matches!(entry.get("to").and_then(Value::as_str), Some("asked" | "no_answer"))
}

/// The newest moment somebody other than Board AI wrote on the ticket: a change, a comment or a work note. A line
/// that a team was asked how it goes does not count, whoever asked.
pub fn written_at(t: &ticket::Model) -> Option<DateTime<Utc>> {
    let mut newest = utc(Some(&t.created_at));
    let mut own: Vec<DateTime<Utc>> = Vec::new();
    for (log, who) in [(&t.activity_log, "actor"), (&t.comments, "author"), (&t.work_log, "author")] {
        let Value::Array(entries) = loads(Some(log), json!([])) else { continue };
        for entry in entries {
            let Some(at) = utc(entry.get("at").and_then(Value::as_str)) else { continue };
            if only_asks(&entry) || entry.get(who).and_then(Value::as_str) == Some(BOARD_AI) {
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

/// Low is 0, Urgent 3.
pub(crate) fn rank(priority: &str) -> u8 {
    match priority {
        "low" => 0,
        "high" => 2,
        "critical" => 3,
        _ => 1,
    }
}

pub(crate) fn title_case(word: &str) -> String {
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

fn hours_word(n: i64) -> String {
    if n == 1 { "1 hour".to_string() } else { format!("{n} hours") }
}

/// "today", "tomorrow" or the weekday of a date at most a week away.
pub(crate) fn day_name(date: NaiveDate, today: NaiveDate) -> String {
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

/// The open tickets that wait for each other: blocker to those behind it, and each one to what it waits for.
#[derive(Default)]
pub(crate) struct Waits {
    pub(crate) behind: HashMap<String, Vec<String>>,
    pub(crate) blockers: HashMap<String, Vec<String>>,
}

pub(crate) fn waits(facts: &Facts, by_id: &HashMap<&str, &ticket::Model>) -> Waits {
    let mut out = Waits::default();
    let open = |id: &str| by_id.get(id).is_some_and(|t| is_open(t));
    for t in facts.tickets.iter().filter(|t| is_open(t)) {
        let after = ids(&t.blocks).into_iter().map(|next| (t.id.clone(), next));
        let before = ids(&t.blocked_by).into_iter().map(|first| (first, t.id.clone()));
        for (first, next) in after.chain(before) {
            if first != next && open(&first) && open(&next) {
                let list = out.behind.entry(first.clone()).or_default();
                if !list.contains(&next) {
                    list.push(next.clone());
                    out.blockers.entry(next).or_default().push(first);
                }
            }
        }
    }
    out
}

/// What the look knows while it goes through the tickets.
struct Look<'a> {
    facts: &'a Facts,
    cfg: &'a Config,
    moment: DateTime<Utc>,
    today: NaiveDate,
    by_id: HashMap<&'a str, &'a ticket::Model>,
    runs: HashMap<&'a str, Vec<&'a Run>>,
    asked: HashSet<&'a str>,
    waits: &'a Waits,
}

impl Look<'_> {
    fn runs_of(&self, t: &ticket::Model) -> &[&Run] {
        self.runs.get(t.id.as_str()).map(Vec::as_slice).unwrap_or_default()
    }

    fn assignee(&self, t: &ticket::Model) -> Option<&member::Model> {
        t.assignee.as_deref().and_then(|id| self.facts.members.get(id))
    }

    fn team(&self, t: &ticket::Model) -> Option<&member::Model> {
        self.assignee(t).filter(|m| m.kind == "ai")
    }

    fn stuck(&self, t: &ticket::Model) -> Option<Finding> {
        if t.status != "in-progress" {
            return None;
        }
        let last = written_at(t).max(self.runs_of(t).iter().filter_map(|r| r.last).max());
        let idle = last.map_or(0, |last| (self.moment - last).num_days());
        if idle < self.cfg.stuck_days {
            return None;
        }
        let who = self.assignee(t).map_or_else(|| "Nobody has it.".to_string(), |m| format!("{} has it.", m.name));
        let detail = format!("{who} Nothing happened for {}.", days_word(idle));
        let score = (50 + 5 * (idle - self.cfg.stuck_days)).min(90);
        Some(finding("stuck", t, detail, score as f64))
    }

    fn ended(&self, t: &ticket::Model) -> Option<Finding> {
        if t.status != "in-progress" || self.runs_of(t).iter().any(|r| ACTIVE_RUNS.contains(&r.state.as_str())) {
            return None;
        }
        let member = self.team(t)?;
        let ended = self.runs_of(t).iter().filter_map(|r| r.ended).max()?;
        // what the run wrote as it ended is its own; anything later means somebody looked
        let silent = written_at(t).is_none_or(|at| at <= ended + Duration::seconds(60));
        let ago = self.moment - ended;
        let waited = ago > Duration::hours(1);
        (silent && waited && !self.asked.contains(t.id.as_str())).then(|| {
            let team = team_phrase(&member.name).replacen("the ", "The ", 1);
            let ago = hours_word(ago.num_hours());
            let detail = format!("{team}’s last run ended {ago} ago, and it is still in progress.");
            finding("ended", t, detail, 65.0)
        })
    }

    fn unassigned(&self, t: &ticket::Model) -> Option<Finding> {
        let urgent = matches!(t.priority.as_str(), "critical" | "high");
        let waiting = matches!(t.status.as_str(), "todo" | "in-progress");
        (self.assignee(t).is_none() && urgent && waiting).then(|| {
            let detail = format!("{} priority, and nobody has it.", title_case(&t.priority));
            finding("unassigned", t, detail, 55.0)
        })
    }

    fn at_risk(&self, t: &ticket::Model) -> Option<Finding> {
        let due = t.due_date.as_deref()?.get(..10)?.parse::<NaiveDate>().ok()?;
        let started = matches!(t.status.as_str(), "in-progress" | "review" | "testing");
        let late = due < self.today;
        if !late && (started || (due - self.today).num_days() > 2) {
            return None;
        }
        let not = if started { "not done" } else { "not started" };
        let was = if late { "Was due" } else { "Due" };
        let detail = format!("{was} {}, {not}.", day_name(due, self.today));
        Some(finding("at_risk", t, detail, if late { 85.0 } else { 70.0 }))
    }

    fn priority(&self, t: &ticket::Model) -> Option<Finding> {
        let before = self.waits.blockers.get(&t.id).into_iter().flatten();
        let first = before
            .filter_map(|id| self.by_id.get(id.as_str()).copied())
            .find(|first| rank(&first.priority) < rank(&t.priority))?;
        let detail = format!(
            "It is {} and waits for {}, which is {}.",
            title_case(&t.priority),
            first.id,
            title_case(&first.priority)
        );
        Some(finding("priority", t, detail, 45.0))
    }

    fn no_criteria(&self, t: &ticket::Model) -> Option<Finding> {
        let member = self.team(t).filter(|_| t.status == "todo")?;
        if let Value::Array(list) = loads(Some(&t.acceptance_criteria), json!([]))
            && !list.is_empty()
        {
            return None;
        }
        let mut phrase = team_phrase(&member.name);
        phrase.replace_range(..1, "T");
        let detail = format!("{phrase} has it, and it has no criteria.");
        Some(finding("no_criteria", t, detail, 35.0))
    }
}

fn chain_score(len: usize) -> f64 {
    (60 + 5 * len).min(100) as f64
}

/// The `chain` findings: three or more waiting in a row, named at the first ticket, the one that waits for nothing;
/// and three or more that wait in a circle, so that no ticket is first, named at the oldest of them.
fn chains(look: &Look<'_>, out: &mut Vec<Finding>) {
    let waiting = &look.waits.behind;
    let mut walked = HashMap::new();
    let mut reached: HashSet<&str> = HashSet::new();
    let spoken_for = |t: &ticket::Model| t.r#type == "release" || look.facts.releasing.contains(&t.id);
    let open = || look.facts.tickets.iter().filter(|t| is_open(t) && !spoken_for(t));
    for t in open().filter(|t| !look.waits.blockers.contains_key(&t.id)) {
        reach(&t.id, waiting, &mut reached);
        let chain = longest(t.id.as_str(), waiting, &mut walked, &mut HashSet::new());
        if chain.len() >= 3 {
            let (second, third) = (chain[1], chain[2]);
            let detail = if chain.len() == 3 {
                format!("{second} waits for it, and {third} waits for that one.")
            } else {
                format!("{second} waits for it, {third} for that one, and so on: {} in a row.", chain.len())
            };
            out.push(finding("chain", t, detail, chain_score(chain.len())));
        }
    }
    for t in open() {
        if reached.contains(t.id.as_str()) {
            continue;
        }
        let around = circle(&t.id, waiting);
        if around >= 3 {
            reach(&t.id, waiting, &mut reached);
            let detail = format!("{around} tickets wait for each other in a circle, so none of them can start.");
            out.push(finding("chain", t, detail, chain_score(around)));
        }
    }
}

/// Puts `id` and everything that waits behind it into `reached`.
fn reach<'a>(id: &'a str, waiting: &'a HashMap<String, Vec<String>>, reached: &mut HashSet<&'a str>) {
    let mut next = vec![id];
    while let Some(id) = next.pop() {
        if reached.insert(id) {
            next.extend(waiting.get(id).into_iter().flatten().map(String::as_str));
        }
    }
}

/// How many tickets the shortest way from `id` back to itself holds; 0 when there is none.
fn circle(id: &str, waiting: &HashMap<String, Vec<String>>) -> usize {
    let mut seen: HashSet<&str> = HashSet::new();
    let mut front = vec![id];
    let mut steps = 0;
    while !front.is_empty() {
        steps += 1;
        let mut after = Vec::new();
        for next in front.iter().flat_map(|at| waiting.get(*at).into_iter().flatten()) {
            if next == id {
                return steps;
            }
            if seen.insert(next) {
                after.push(next.as_str());
            }
        }
        front = after;
    }
    0
}

/// The `wip` findings: a person or a team with more in progress than the limit.
fn over_limit(look: &Look<'_>, in_progress: HashMap<&str, i64>, out: &mut Vec<Finding>) {
    let limit = look.cfg.wip_limit;
    let mut over: Vec<(&str, i64)> = in_progress.into_iter().filter(|(_, n)| *n > limit).collect();
    over.sort_by_key(|(member, _)| *member);
    for (id, n) in over {
        let Some(member) = look.facts.members.get(id) else { continue };
        let detail = format!("More than {limit} at once.");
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
            score: (40 + 10 * (n - limit - 1)).min(100) as f64,
            data,
        });
    }
}

/// What needs a person on this board at `now` (its zone says what day it is), the oldest ticket first in each kind.
pub fn find<Tz: TimeZone>(facts: &Facts, cfg: &Config, now: &DateTime<Tz>) -> Vec<Finding> {
    let by_id: HashMap<&str, &ticket::Model> = facts.tickets.iter().map(|t| (t.id.as_str(), t)).collect();
    let mut runs: HashMap<&str, Vec<&Run>> = HashMap::new();
    for run in &facts.runs {
        runs.entry(run.ticket_id.as_str()).or_default().push(run);
    }
    let waits = waits(facts, &by_id);
    let look = Look {
        facts,
        cfg,
        moment: now.with_timezone(&Utc),
        today: now.date_naive(),
        asked: facts.questions.iter().filter_map(|q| q.ticket_id.as_deref()).collect(),
        by_id,
        runs,
        waits: &waits,
    };
    let mut out = Vec::new();
    let mut in_progress: HashMap<&str, i64> = HashMap::new();
    for t in &facts.tickets {
        // a release and the tickets of a running release are the driver's business
        if t.r#type == "release" || facts.releasing.contains(&t.id) || !is_open(t) {
            continue;
        }
        if t.status == "in-progress"
            && let Some(member) = look.assignee(t)
        {
            *in_progress.entry(member.id.as_str()).or_default() += 1;
        }
        let found =
            [look.stuck(t), look.ended(t), look.unassigned(t), look.at_risk(t), look.priority(t), look.no_criteria(t)];
        out.extend(found.into_iter().flatten());
    }
    chains(&look, &mut out);
    over_limit(&look, in_progress, &mut out);
    questions(facts, &look.by_id, look.moment, &mut out);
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
