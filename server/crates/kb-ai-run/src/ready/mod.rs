//! The plan of a release (issue #496): "Plan it" queues a run of an AI team that writes the tickets, the board checks
//! each one by code ([`rules`]), one run that only reads asks its questions, and the BA answers them in the tickets
//! while the release is a draft. A person then approves once.
//!
//! All three runs are runs on the release ticket, told apart by how their instruction begins ([`Step`]). What the
//! reader said is kept beside each ticket ([`kb_ai_work::releases::plan`]); everything else is worked out on each read.

pub mod rules;

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{LazyLock, PoisonError};

use kb_ai_work::releases::last_look::STARTS_PASS;
use kb_ai_work::releases::plan::{self, Anyway, PlanTicket, Reading};
use kb_ai_work::releases::{self, Asker, Error};
use kb_base::events;
use kb_board::tickets::{self as svc_tickets, NewTicket, goal};
use kb_db::entities::{ai_run, member, release, release_ticket, ticket};
#[cfg(test)]
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter, QueryOrder};
use kb_db::{Session, database};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::runs::{self, NewRun, RunError};

/// What started the runs of this module.
const TRIGGER: &str = "plan";

/// One of the three runs of a plan.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Step {
    /// The PM and the BA write the tickets.
    Plan,
    /// The reader reads them and changes nothing.
    Read,
    /// The BA answers the reader's questions in the tickets.
    Answer,
}

impl Step {
    /// How the instruction of its run begins: a retry, or a request that joined the queue, adds to the end of it.
    fn lead(self) -> &'static str {
        match self {
            Step::Plan => "Plan release",
            Step::Read => "Read the plan of release",
            Step::Answer => "Answer the reader's questions about release",
        }
    }
}

/// The step a run is, `None` for every other run.
pub fn step_of(run: &ai_run::Model) -> Option<Step> {
    if !matches!(run.trigger.as_str(), TRIGGER | "retry") {
        return None;
    }
    [Step::Plan, Step::Read, Step::Answer].into_iter().find(|step| run.instruction.starts_with(step.lead()))
}

/// What the reader's run has to answer with, as a JSON Schema (`--json-schema`).
pub static READ_SCHEMA: LazyLock<Value> = LazyLock::new(|| {
    json!({
        "type": "object",
        "properties": {
            "status": {"type": "string", "enum": ["done", "blocked"], "description": "blocked: you could not read them"},
            "summary": {"type": "string", "description": "What you found, for a person, 1 to 3 lines"},
            "ready": {
                "type": "array",
                "description": "One entry for each ticket you were asked to read",
                "items": {
                    "type": "object",
                    "properties": {
                        "ticket": {"type": "string", "description": "Its key"},
                        "questions": {
                            "type": "array",
                            "items": {"type": "string"},
                            "description": "What you would have to ask before you could build it; empty when nothing"
                        }
                    },
                    "required": ["ticket", "questions"]
                }
            }
        },
        "required": ["status", "summary", "ready"]
    })
});

/// A run of a plan that has ended and whose next step is not queued or written down yet.
#[derive(Debug, Clone)]
struct Handed {
    release: String,
    step: Step,
    /// How often the release's plan had been stopped when the run ended: a later stop means nothing follows it.
    stops: u64,
}

/// The [`Handed`] runs, by run id. Without them the page would say for a moment that nothing goes on.
static HANDING_OVER: std::sync::Mutex<BTreeMap<String, Handed>> = std::sync::Mutex::new(BTreeMap::new());
/// How many hand-overs began since the board started.
static HAND_OVERS_BEGUN: AtomicU64 = AtomicU64::new(0);
/// How often the plan of each release was stopped, since the board started.
static STOPS: std::sync::Mutex<BTreeMap<String, u64>> = std::sync::Mutex::new(BTreeMap::new());

fn handing_over() -> std::sync::MutexGuard<'static, BTreeMap<String, Handed>> {
    HANDING_OVER.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The runs of the release `key` that are between two steps.
fn handed_of(key: &str) -> Vec<(String, Step)> {
    let all = handing_over();
    all.iter().filter(|(_, one)| one.release == key).map(|(run, one)| (run.clone(), one.step)).collect()
}

/// The hand-overs of the release `key` together with what `read` says of its runs, neither older than the other: a run
/// whose end `read` sees is in the hand-overs, or what follows it is written down. `read` is asked again when a
/// hand-over began while it read, so it must change nothing.
async fn with_handed<T, F>(key: &str, read: impl Fn() -> F) -> Result<(Vec<(String, Step)>, T), Error>
where
    F: Future<Output = Result<T, Error>>,
{
    loop {
        let begun = HAND_OVERS_BEGUN.load(Ordering::SeqCst);
        // before the runs are read: a hand over that ends in between has its next run written down
        let handed = handed_of(key);
        let found = read().await?;
        if HAND_OVERS_BEGUN.load(Ordering::SeqCst) == begun {
            return Ok((handed, found));
        }
    }
}

fn begin_hand_over(run_id: &str, handed: Handed) {
    handing_over().insert(run_id.to_string(), handed);
    HAND_OVERS_BEGUN.fetch_add(1, Ordering::SeqCst);
}

fn stops_of(key: &str) -> u64 {
    STOPS.lock().unwrap_or_else(PoisonError::into_inner).get(key).copied().unwrap_or_default()
}

fn note_stop(key: &str) {
    *STOPS.lock().unwrap_or_else(PoisonError::into_inner).entry(key.to_string()).or_default() += 1;
}

/// Whether the plan was stopped after the run `run_id` began to end.
fn stopped_since(run_id: &str) -> bool {
    let handed = handing_over().get(run_id).cloned();
    handed.is_some_and(|one| one.stops != stops_of(&one.release))
}

/// Keeps a run of a plan counted as going on, from before its end is written down until what follows it is.
#[derive(Debug)]
pub struct HandOver(String);

impl Drop for HandOver {
    fn drop(&mut self) {
        handing_over().remove(&self.0);
    }
}

/// To be called before the end of `run` with the state `state` is written; `None` for a run that is followed by
/// nothing. [`run_ended`] takes what it returns.
pub fn hand_over(run: &ai_run::Model, state: &str) -> Option<HandOver> {
    let step = step_of(run).filter(|_| state == "finished")?;
    let release = run.ticket_id.clone()?;
    let stops = stops_of(&release);
    begin_hand_over(&run.id, Handed { release, step, stops });
    Some(HandOver(run.id.clone()))
}

/// One plan, read or stop at a time, from the look at what runs to the run being written down.
static TURN: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Who changed the list of tickets of each release last, and when, since the board started.
static CHANGED: std::sync::Mutex<BTreeMap<String, (String, String)>> = std::sync::Mutex::new(BTreeMap::new());

/// A person added, moved out or accepted a ticket of the release `key`: its pages say who, when it was somebody else.
pub fn changed(key: &str, by: &str) {
    let when = kb_base::time::now().to_rfc3339();
    CHANGED.lock().unwrap_or_else(PoisonError::into_inner).insert(key.to_string(), (by.to_string(), when));
}

const PLANNING_ALREADY: &str = "The team is planning already.";
const OTHER_RUN: &str = "The team has another run on this release. Wait for it to end.";
const STILL_PLANNING: &str = "The team is still planning. Wait for it, or approve anyway.";
/// How the reason a run that could not start was cancelled begins; the page shows what follows.
const COULD_NOT_START: &str = "It could not start: ";
/// What of a ticket the BA writes: one of these in its history says that a run changed it.
const WRITTEN: [&str; 5] = ["title", "description", "acceptance_criterion", "criterion_check", "blocked_by"];
const NOT_ANY_MORE: &str = "A release is planned before it is approved.";
const NO_TEAM: &str = "Add an AI team with a PM first.";

fn refuse<T>(text: impl Into<String>) -> Result<T, Error> {
    Err(Error::Refused(text.into()))
}

fn run_error(err: RunError) -> Error {
    match err {
        RunError::Db(err) => Error::Db(err),
        RunError::Other(text) => Error::Other(text),
        other => Error::Refused(other.to_string()),
    }
}

/// The release `key`, after a look whether the person may change it.
async fn for_change(session: &Session, key: &str) -> Result<release::Model, Error> {
    let release = svc_tickets::releases::release_of(session, key).await?;
    let release = release.ok_or_else(|| Error::NotFound(format!("Release {key} not found")))?;
    releases::may_change(session, &release.project_id).await?;
    Ok(release)
}

/// Whether the release can still be planned and read: it has not started, or it waits for its goal to be approved again.
fn open_for_plan(release: &release::Model) -> bool {
    let goal_changed = || {
        let why: Value = serde_json::from_str(&release.pause_reason).unwrap_or_default();
        why["code"] == "goal"
    };
    release.state == "draft" || (release.state == "paused" && goal_changed())
}

/// The runs of the plan of the release `key`, the newest first.
async fn runs_of(session: &Session, key: &str) -> Result<Vec<(Step, ai_run::Model)>, Error> {
    let rows = ai_run::Entity::find()
        .filter(ai_run::Column::TicketId.eq(key))
        .filter(ai_run::Column::Trigger.is_in([TRIGGER, "retry"]))
        .order_by_desc(ai_run::Column::Number)
        .all(session)
        .await?;
    Ok(rows.into_iter().filter_map(|run| step_of(&run).map(|step| (step, run))).collect())
}

fn is_active(run: &ai_run::Model) -> bool {
    !runs::ENDED.contains(&run.state.as_str())
}

/// Whether a run ended well: finished, and it did not say that it is blocked.
fn ended_well(run: &ai_run::Model) -> bool {
    let report: Value = serde_json::from_str(&run.report).unwrap_or_default();
    run.state == "finished" && report["status"] != "blocked"
}

/// The team that plans: the one that planned before, the one that was asked about the goal, or the first with a PM.
async fn team_of(session: &Session, release: &release::Model) -> Result<String, Error> {
    let teams = releases::pm_teams(session, &release.project_id).await?;
    let planned = runs_of(session, &release.ticket_id).await?.first().map(|(_, run)| run.member_id.clone());
    let asked = releases::asked_run(session, &goal::page_of(release).1).await?.map(|run| run.member_id);
    let known = |id: &String| teams.iter().any(|team| &team.id == id);
    let team = planned.filter(known).or_else(|| asked.filter(known));
    match team.or_else(|| teams.first().map(|team| team.id.clone())) {
        Some(team) => Ok(team),
        None => refuse(NO_TEAM),
    }
}

async fn queue(
    session: &Session,
    release: &release::Model,
    step: Step,
    by: &str,
    instruction: &str,
) -> Result<ai_run::Model, Error> {
    let team = team_of(session, release).await?;
    let new = NewRun {
        ticket_id: Some(&release.ticket_id),
        member_id: &team,
        mode: if step == Step::Read { "ask" } else { "work" },
        trigger: TRIGGER,
        started_by: by,
        instruction,
        ..NewRun::default()
    };
    let run = runs::create_run(session, new).await.map_err(run_error)?;
    if step != Step::Plan {
        cancel_if_held(session, &run).await?;
    }
    Ok(run)
}

/// The team of the newest run on a ticket of the release.
async fn last_at_work(session: &Session, release: &release::Model) -> Result<Option<String>, Error> {
    let rows = release_ticket::Entity::find()
        .filter(release_ticket::Column::ReleaseId.eq(release.ticket_id.as_str()))
        .all(session)
        .await?;
    let newest = ai_run::Entity::find()
        .filter(ai_run::Column::TicketId.is_in(rows.iter().map(|row| row.ticket_id.as_str())))
        .order_by_desc(ai_run::Column::QueuedAt)
        .one(session)
        .await?;
    Ok(newest.map(|run| run.member_id))
}

/// Queues the run of the last look at the release `key` (issue #499) for the team that planned it; returns its id.
///
/// # Errors
/// An unknown release, no team that can take it, or a run that cannot be queued.
pub(crate) async fn queue_pass(key: &str, instruction: &str) -> Result<String, Error> {
    let session = database::session();
    let release = release::Entity::find_by_id(key).one(&session).await?;
    let release = release.ok_or_else(|| Error::NotFound(format!("Release {key} not found")))?;
    // a release that no PM team planned is tried by the team that worked on it last
    let team = match team_of(&session, &release).await {
        Ok(team) => team,
        Err(Error::Refused(why)) => last_at_work(&session, &release).await?.ok_or(Error::Refused(why))?,
        Err(err) => return Err(err),
    };
    let new = NewRun {
        ticket_id: Some(&release.ticket_id),
        member_id: &team,
        mode: "work",
        trigger: STARTS_PASS,
        started_by: "Kanban Board",
        instruction,
        ..NewRun::default()
    };
    Ok(runs::create_run(&session, new).await.map_err(run_error)?.id)
}

/// A reader or a BA that a pause, a limit or a signed-out account keeps from starting does not wait for it: the
/// tickets stay unread, the page says why, and Approve asks. A short wait (a free slot, another run) is waited out.
async fn cancel_if_held(session: &Session, run: &ai_run::Model) -> Result<(), Error> {
    let why = runs::held(session, run).await?.filter(|why| {
        why.starts_with("Waiting for the next window") || !(why.starts_with("Waiting") || why.starts_with("Retrying"))
    });
    let Some(why) = why else { return Ok(()) };
    let reason = format!("{COULD_NOT_START}{why}");
    if let Err(err) = runs::cancel(&run.id, &run.started_by, Some(&reason), None, false).await {
        tracing::warn!(target: "kanban.ai.releases", "The run {} that cannot start is left queued: {err}", run.id);
    }
    Ok(())
}

/// Why nothing new may be queued on the release ticket: a run of the plan goes on or is between two steps, or another
/// run is there, which a new request would join.
async fn busy(session: &Session, key: &str) -> Result<Option<&'static str>, Error> {
    let (handed, other) = with_handed(key, || on_ticket(session, key, None)).await?;
    Ok(if handed.is_empty() { other } else { Some(PLANNING_ALREADY) })
}

/// Holds the planning's turn for a question about the goal of the release `key`, so that no run of the plan starts
/// between this look and the question's run being queued. Drop it once that run is written.
///
/// # Errors
/// A run of the plan or another run is on the release, or a database error.
pub async fn turn_to_ask(key: &str) -> Result<tokio::sync::MutexGuard<'static, ()>, Error> {
    let turn = TURN.lock().await;
    match busy(&database::session(), key).await? {
        Some(why) => refuse(why),
        None => Ok(turn),
    }
}

/// Whether the release `key` has a plan to show, told from the same view as its page.
///
/// # Errors
/// A database error.
pub async fn has_plan(key: &str) -> Result<bool, Error> {
    let shown = view(key).await?;
    let planning = &shown["planning"];
    let read = shown["tickets"]
        .as_array()
        .is_some_and(|tickets| tickets.iter().any(|t| t["ready"]["read"] == true || t["ready"]["reading"] == true));
    Ok(read || planning["planned"] == true || planning["state"].as_str().is_some_and(|state| state != "idle"))
}

/// [`busy`] without the hand-over: the runs on the release ticket other than `but`.
async fn on_ticket(session: &Session, key: &str, but: Option<&str>) -> Result<Option<&'static str>, Error> {
    let rows = ai_run::Entity::find().filter(ai_run::Column::TicketId.eq(key)).all(session).await?;
    let mut active = rows.iter().filter(|run| is_active(run) && Some(run.id.as_str()) != but).peekable();
    if active.peek().is_none() {
        return Ok(None);
    }
    Ok(Some(if active.any(|run| step_of(run).is_some()) { PLANNING_ALREADY } else { OTHER_RUN }))
}

fn hex(text: &str) -> String {
    format!("{:x}", Sha256::digest(text.as_bytes()))
}

fn stored_list(text: &str) -> Vec<Value> {
    serde_json::from_str(text).unwrap_or_default()
}

fn stored_keys(text: &str) -> Vec<String> {
    stored_list(text).iter().filter_map(Value::as_str).map(str::to_string).collect()
}

/// What of a ticket the reader and a person who accepts it look at. A change of anything else (its status, a comment)
/// leaves their word standing.
fn ticket_mark(ticket: &ticket::Model) -> String {
    let criteria: Vec<Value> = stored_list(&ticket.acceptance_criteria)
        .iter()
        .map(|criterion| json!([criterion["text"], criterion["check"]]))
        .collect();
    let blocked_by = stored_keys(&ticket.blocked_by);
    hex(&json!([ticket.title, ticket.description, criteria, blocked_by]).to_string())
}

fn goal_mark(release: &release::Model) -> String {
    hex(&goal::page_of(release).0.fields().to_string())
}

/// One ticket of the plan with what the board knows of it.
struct Looked {
    ticket: ticket::Model,
    mark: String,
    missing: Vec<String>,
    reading: Option<Reading>,
    accepted: Option<Anyway>,
}

impl Looked {
    /// Whether the reader has to read it (again): it never finished reading it, the goal is another one, or it had
    /// questions and the text is another one. An answer it had no question about stands when the ticket is edited: the
    /// board's own check is redone, and no run is started for an edit.
    fn unread(&self, goal: &str) -> bool {
        self.reading.as_ref().is_none_or(|reading| {
            !reading.done || reading.goal != goal || (!reading.questions.is_empty() && reading.ticket != self.mark)
        })
    }

    /// The questions nobody answered.
    fn open_questions(&self) -> &[String] {
        match &self.reading {
            Some(reading) if reading.done && !reading.answered => &reading.questions,
            _ => &[],
        }
    }

    fn is_accepted(&self) -> bool {
        self.accepted.as_ref().is_some_and(|accepted| accepted.ticket == self.mark)
    }

    fn is_ready(&self, goal: &str) -> bool {
        self.missing.is_empty() && !self.unread(goal) && self.open_questions().is_empty()
    }
}

/// The tickets of the release that wait to start, checked by code.
async fn look(session: &Session, release: &release::Model) -> Result<Vec<Looked>, Error> {
    let waiting: Vec<PlanTicket> = plan::waiting(&release.ticket_id).await?;
    let live = releases::live_keys(session, &release.ticket_id).await?;
    let ids: Vec<&str> = waiting.iter().map(|row| row.ticket_id.as_str()).collect();
    let mut known: HashMap<String, ticket::Model> = ticket::Entity::find()
        .filter(ticket::Column::Id.is_in(ids))
        .all(session)
        .await?
        .into_iter()
        .map(|ticket| (ticket.id.clone(), ticket))
        .collect();
    let blockers: BTreeSet<String> = known.values().flat_map(|ticket| stored_keys(&ticket.blocked_by)).collect();
    let open: BTreeSet<String> = ticket::Entity::find()
        .filter(ticket::Column::Id.is_in(blockers.iter().map(String::as_str)))
        .all(session)
        .await?
        .into_iter()
        .filter(|ticket| ticket.status != "done")
        .map(|ticket| ticket.id)
        .collect();
    let waits: BTreeMap<String, Vec<String>> =
        known.values().map(|ticket| (ticket.id.clone(), stored_keys(&ticket.blocked_by))).collect();
    let mut circles = rules::circles(&waits);
    let mut out = Vec::new();
    for row in waiting {
        // a ticket that was deleted is not part of the plan any more
        let Some(ticket) = known.remove(&row.ticket_id) else { continue };
        let outside: Vec<String> = stored_keys(&ticket.blocked_by)
            .into_iter()
            .filter(|key| !live.contains(key) && open.contains(key))
            .collect();
        let criteria = stored_list(&ticket.acceptance_criteria);
        let facts = rules::Facts {
            title: &ticket.title,
            description: &ticket.description,
            criteria: &criteria,
            waits_outside: &outside,
        };
        let mut missing = rules::missing(&facts, &release.version);
        missing.extend(circles.remove(&ticket.id));
        let mark = ticket_mark(&ticket);
        out.push(Looked { ticket, mark, missing, reading: row.reading, accepted: row.accepted });
    }
    Ok(out)
}

/// What the reader is told.
fn read_instruction(key: &str, version: &str, tickets: &[&str]) -> String {
    format!(
        "{} {version} and say for each ticket whether you could build it without asking. You only read: change nothing \
         and write no comment.\n\
         1. Read the goal: ticket_items(item='goal', action='read', ticket_id=\"{key}\").\n\
         2. Read each of these tickets with get_ticket: {}. Look at the code where a ticket points to it.\n\
         3. Report ready: one entry for each of those tickets, with questions: what you would have to ask before you \
         could build it. Ask only what the ticket, the goal and the code do not say; an empty list means that you could \
         build it without asking. Write each question for the owner to read, in the language of the ticket. Do not use \
         ai_run(action='ask'): every question goes into ready.",
        Step::Read.lead(),
        tickets.join(", ")
    )
}

/// Queues the reader for the waiting tickets it has to read, or for those of `only` among them. Whether it did.
async fn queue_reader(
    session: &Session,
    release: &release::Model,
    by: &str,
    only: Option<&[String]>,
) -> Result<bool, Error> {
    let goal = goal_mark(release);
    let looked = look(session, release).await?;
    let wanted: Vec<&Looked> = looked
        .iter()
        .filter(|one| one.unread(&goal) && only.is_none_or(|only| only.contains(&one.ticket.id)))
        .collect();
    if wanted.is_empty() {
        return Ok(false);
    }
    let keys: Vec<&str> = wanted.iter().map(|one| one.ticket.id.as_str()).collect();
    let instruction = read_instruction(&release.ticket_id, &release.version, &keys);
    let run = queue(session, release, Step::Read, by, &instruction).await?;
    let pending = wanted
        .iter()
        .map(|one| {
            let reading =
                Reading { run: run.id.clone(), goal: goal.clone(), ticket: one.mark.clone(), ..Reading::default() };
            (one.ticket.id.clone(), reading)
        })
        .collect();
    plan::keep_readings(&release.ticket_id, pending).await?;
    Ok(true)
}

/// Every ticket of the release that was not moved out, in order, with whether it still waits to start.
async fn listed(session: &Session, release: &release::Model) -> Result<Vec<(ticket::Model, bool)>, Error> {
    let rows = plan::listed(&release.ticket_id).await?;
    let ids: Vec<&str> = rows.iter().map(|(id, _)| id.as_str()).collect();
    let mut known: HashMap<String, ticket::Model> = ticket::Entity::find()
        .filter(ticket::Column::Id.is_in(ids))
        .all(session)
        .await?
        .into_iter()
        .map(|ticket| (ticket.id.clone(), ticket))
        .collect();
    Ok(rows.into_iter().filter_map(|(id, waits)| known.remove(&id).map(|ticket| (ticket, waits))).collect())
}

/// What the PM is told when it plans the release.
fn plan_instruction(release: &release::Model, tickets: &[(ticket::Model, bool)]) -> String {
    let (key, version, project) = (&release.ticket_id, &release.version, &release.project_id);
    let line = |(ticket, waits): &(ticket::Model, bool)| {
        let done = if *waits { "" } else { " (started or done: leave it as it is)" };
        format!("- {}: {}{done}", ticket.id, ticket.title)
    };
    let there = if tickets.is_empty() {
        "The release has no ticket yet.".to_string()
    } else {
        let lines: Vec<String> = tickets.iter().map(line).collect();
        format!(
            "These tickets are in the release already. Keep them, change one only where the goal asks for it, and make \
             none of them a second time:\n{}",
            lines.join("\n")
        )
    };
    format!(
        "{} {version}: write the tickets that reach its goal. You lead as PM, with the BA. Write tickets only: change \
         no file, and start no work on a ticket.\n\
         1. Read the goal: ticket_items(item='goal', action='read', ticket_id=\"{key}\"). Read the code and the tickets \
         as far as you need.\n\
         2. {there}\n\
         3. Make each new ticket with manage_ticket(action='create', project_id=\"{project}\", ...), in the order it \
         should be built: the first is the thinnest slice that works. The board adds each one to the release. Twelve \
         are enough; more may be two releases.\n\
         4. Give each ticket: a title of 5 to 70 characters; the seven headings Why, In, Not in, Example, Where, Edge \
         cases and Waits for, none empty (write None where there is nothing), in the owner's language; 1 to 8 \
         acceptance criteria, each with its check (ticket_items item='criterion'); sub-tasks; and, where one ticket \
         has to wait for another, manage_ticket(action='block').",
        Step::Plan.lead()
    )
}

/// "Plan it" and "Plan it again": queues the run that writes the tickets of the release `key`.
///
/// # Errors
/// An unknown release, a person who may not, a release that started, no goal, an open point, no team with a PM, a
/// run that is going on already, or the team cannot run.
pub async fn plan(key: &str, by: &str) -> Result<(), Error> {
    let _turn = TURN.lock().await;
    let session = database::session();
    let release = for_change(&session, key).await?;
    if !open_for_plan(&release) {
        return refuse(NOT_ANY_MORE);
    }
    let (page, points) = goal::page_of(&release);
    if page.goal.trim().is_empty() {
        return refuse("Write the goal first");
    }
    if points.open() > 0 {
        return refuse("Answer the open points first.");
    }
    // the question about the goal ends here: "Plan it" is pressed with what the goal says now
    if let Some(asked) = releases::asked_run(&session, &points).await?.filter(is_active) {
        runs::cancel(&asked.id, by, Some("The release is being planned"), None, false).await.map_err(run_error)?;
    }
    if let Some(why) = busy(&session, key).await? {
        return refuse(why);
    }
    let instruction = plan_instruction(&release, &listed(&session, &release).await?);
    queue(&session, &release, Step::Plan, by, &instruction).await?;
    events::publish("invalidate", &[]).await;
    Ok(())
}

/// Cancels every run of the plan of the release `key` that is going on. What they wrote stays.
async fn cancel_all(key: &str, by: &str, reason: &str) -> Result<(), Error> {
    // counted before and after: a run that is ending meanwhile is followed by nothing either way
    note_stop(key);
    let session = database::session();
    for (_, run) in runs_of(&session, key).await? {
        if !is_active(&run) {
            continue;
        }
        if let Err(err) = runs::cancel(&run.id, by, Some(reason), None, false).await {
            // one that ended by itself in the meantime cannot be cancelled, and need not be
            let now = ai_run::Entity::find_by_id(run.id.as_str()).one(&database::session()).await?;
            if now.is_some_and(|now| is_active(&now)) {
                return Err(run_error(err));
            }
        }
    }
    note_stop(key);
    Ok(())
}

/// "Stop": ends the runs of the plan.
///
/// # Errors
/// An unknown release, a person who may not, or a run that cannot be stopped.
pub async fn stop(key: &str, by: &str) -> Result<(), Error> {
    let _turn = TURN.lock().await;
    for_change(&database::session(), key).await?;
    cancel_all(key, by, "The owner stopped the planning").await
}

/// The release was approved or closed: nothing of its plan goes on. A run that cannot be stopped is logged, as what
/// the person did is done.
pub async fn left(key: &str, by: &str, reason: &str) {
    let _turn = TURN.lock().await;
    if let Err(err) = cancel_all(key, by, reason).await {
        tracing::warn!(target: "kanban.ai.releases", "The planning of {key} was not stopped: {err}");
    }
}

/// The goal of the release `key` was written: a question of the BA about tickets that now have to be read again is
/// withdrawn with its run. A run that cannot be stopped is logged, as the goal is written.
///
/// # Errors
/// A database error.
pub async fn goal_written(key: &str, by: &str) -> Result<(), Error> {
    let _turn = TURN.lock().await;
    let session = database::session();
    let Some(release) = svc_tickets::releases::release_of(&session, key).await? else { return Ok(()) };
    let asking: Vec<ai_run::Model> = runs_of(&session, key)
        .await?
        .into_iter()
        .filter(|(step, run)| *step == Step::Answer && run.state == "needs_input")
        .map(|(_, run)| run)
        .collect();
    if asking.is_empty() {
        return Ok(());
    }
    let goal = goal_mark(&release);
    let looked = look(&session, &release).await?;
    let still = looked
        .iter()
        .any(|one| !one.open_questions().is_empty() && one.reading.as_ref().is_some_and(|read| read.goal == goal));
    if still {
        return Ok(());
    }
    for run in asking {
        if let Err(err) = runs::cancel(&run.id, by, Some("The goal changed"), None, false).await {
            tracing::warn!(target: "kanban.ai.releases", "The question of {key} about the old goal stays: {err}");
        }
    }
    Ok(())
}

/// "Read again": queues the reader for the tickets it has to read. Nothing to read is no error.
///
/// # Errors
/// An unknown release, a person who may not, a release that started, a run of the plan that is going on, or the team
/// cannot run.
pub async fn read_again(key: &str, by: &str) -> Result<(), Error> {
    let _turn = TURN.lock().await;
    let session = database::session();
    let release = for_change(&session, key).await?;
    if !open_for_plan(&release) {
        return refuse(NOT_ANY_MORE);
    }
    if let Some(why) = busy(&session, key).await? {
        return refuse(why);
    }
    queue_reader(&session, &release, by, None).await?;
    events::publish("invalidate", &[]).await;
    Ok(())
}

/// "Add a ticket" in one sentence: makes the ticket, adds it to the release and has the reader read it.
///
/// # Errors
/// An unknown release, a person who may not, a release that has ended, a title the board refuses, or a database error.
pub async fn add_by_title(key: &str, title: &str, by: &str) -> Result<(), Error> {
    let _turn = TURN.lock().await;
    let session = database::session();
    let release = for_change(&session, key).await?;
    if matches!(release.state.as_str(), "released" | "closed") {
        return refuse("This release has ended.");
    }
    if title.trim().is_empty() {
        return refuse("Write the ticket in one sentence first.");
    }
    let ticket = svc_tickets::create_ticket(&session, &release.project_id, NewTicket::new(title.trim())).await?;
    releases::add(key, &ticket.id, Asker::Person).await?;
    if open_for_plan(&release) && busy(&session, key).await?.is_none() {
        // the ticket is there either way; one that could not be read says so on the page
        if let Err(err) = queue_reader(&session, &release, by, Some(std::slice::from_ref(&ticket.id))).await {
            tracing::warn!(target: "kanban.ai.releases", "The new ticket {} is not read: {err}", ticket.id);
        }
    }
    events::publish("invalidate", &[]).await;
    Ok(())
}

/// "Accept anyway": a person takes a ticket that waits as it is, although it is not ready.
///
/// # Errors
/// An unknown release or ticket, a person who may not, a release that started, or a database error.
pub async fn accept(key: &str, ticket_id: &str, by: &str) -> Result<(), Error> {
    let session = database::session();
    let release = for_change(&session, key).await?;
    if !open_for_plan(&release) {
        return refuse(NOT_ANY_MORE);
    }
    let looked = look(&session, &release).await?;
    let Some(one) = looked.iter().find(|one| one.ticket.id == ticket_id) else {
        return Err(Error::NotFound(format!("{ticket_id} does not wait in this release.")));
    };
    let anyway = Anyway { by: by.to_string(), ticket: one.mark.clone() };
    plan::accept_as_is(key, ticket_id, anyway).await
}

/// Why Approve asks first: the tickets that are neither ready nor accepted, `None` when there is none. A release
/// whose tickets were never planned or read is approved as before.
///
/// # Errors
/// A database error.
pub async fn blocking(key: &str) -> Result<Option<String>, Error> {
    let session = database::session();
    let Some(release) = svc_tickets::releases::release_of(&session, key).await? else { return Ok(None) };
    let all = runs_of(&session, key).await?;
    let tickets = listed(&session, &release).await?;
    if !open_for_plan(&release) || all.iter().all(|(step, run)| came_to_nothing(*step, run, &tickets)) {
        return Ok(None);
    }
    if all.iter().any(|(step, run)| *step == Step::Plan && is_active(run)) {
        return Ok(Some(STILL_PLANNING.to_string()));
    }
    let goal = goal_mark(&release);
    let looked = look(&session, &release).await?;
    let open: Vec<&Looked> = looked.iter().filter(|one| !one.is_accepted() && !one.is_ready(&goal)).collect();
    if open.is_empty() {
        return Ok(None);
    }
    let keys: Vec<&str> = open.iter().map(|one| one.ticket.id.as_str()).collect();
    Ok(Some(format!(
        "Not every ticket is ready or read: {}. Look at the plan, then approve anyway if you want it like this.",
        keys.join(", ")
    )))
}

/// Where the plan of a release stands.
#[derive(Debug, Default)]
struct Standing {
    /// `planning`, `checking`, `answering`, `failed` or `idle`.
    state: &'static str,
    /// The run the state is about.
    run: Option<ai_run::Model>,
    /// The reader's run that goes on.
    reader: Option<String>,
    /// The BA's run that goes on.
    answerer: Option<ai_run::Model>,
}

fn standing(all: &[(Step, ai_run::Model)]) -> Standing {
    let active = |step: Step| all.iter().find(|(s, run)| *s == step && is_active(run)).map(|(_, run)| run.clone());
    let (planner, reader, answerer) = (active(Step::Plan), active(Step::Read), active(Step::Answer));
    let reader_id = reader.as_ref().map(|run| run.id.clone());
    // the newest run is a planning run that did not come through, and was not stopped by a person
    let failed = all.first().filter(|(step, run)| *step == Step::Plan && run.state != "cancelled" && !ended_well(run));
    let (state, run) = if planner.is_some() {
        ("planning", planner)
    } else if reader.is_some() {
        ("checking", reader)
    } else if answerer.is_some() {
        ("answering", answerer.clone())
    } else if let Some((_, run)) = failed {
        ("failed", Some(run.clone()))
    } else {
        ("idle", None)
    };
    Standing { state, run, reader: reader_id, answerer }
}

/// What `GET /api/releases/{key}` answers: the release with where its plan stands (`planning`) and what the check says
/// of each ticket that waits (`ready`).
///
/// # Errors
/// An unknown release, or a database error.
pub async fn view(key: &str) -> Result<Value, Error> {
    let mut out = releases::view(key).await?;
    let session = database::session();
    let Some(release) = svc_tickets::releases::release_of(&session, key).await? else { return Ok(out) };
    let (handed, all) = with_handed(key, || runs_of(&session, key)).await?;
    let mut now = standing(&all);
    if let Some((_, step)) = handed.first().filter(|_| matches!(now.state, "idle" | "failed")) {
        now.state = match step {
            Step::Plan => "planning",
            Step::Read => "checking",
            Step::Answer => "answering",
        };
    }
    let team = match &now.run {
        Some(run) => member::Entity::find_by_id(run.member_id.as_str()).one(&session).await?,
        None => None,
    };
    let waiting = now.run.as_ref().filter(|run| run.state == "queued").and_then(|run| run.waiting_reason.clone());
    // the newest run of the plan could not start, or the usage limit stopped it: the page says why in those words
    let held = all.first().filter(|_| now.state == "idle").and_then(|(_, run)| {
        let limit = run.stop_code.as_deref() == Some("rate_limited");
        run.ended_reason.clone().filter(|why| limit || why.starts_with(COULD_NOT_START))
    });
    let why = waiting.or(held);
    // the PM or the reader has a question for the owner (the BA's is told per ticket)
    let asks_run = now.run.as_ref().filter(|run| run.state == "needs_input" && now.state != "answering");
    let tickets = listed(&session, &release).await?;
    let planned = all
        .iter()
        .filter(|(step, run)| *step == Step::Plan && run.trigger == TRIGGER && !came_to_nothing(*step, run, &tickets))
        .count();
    out["planning"] = json!({
        "state": now.state,
        "planned": planned > 0,
        "again": planned > 1,
        "run_id": now.run.as_ref().map(|run| run.id.clone()),
        "team": team.map(|team| team.name),
        "why": why.filter(|why| !why.is_empty()),
        "asks_run_id": asks_run.map(|run| run.id.clone()),
    });
    let last = CHANGED.lock().unwrap_or_else(PoisonError::into_inner).get(key).cloned();
    out["changed"] = last.map_or(Value::Null, |(by, at)| json!({"by": by, "at": at}));
    let goal = goal_mark(&release);
    let looked = look(&session, &release).await?;
    let answering = now.answerer.as_ref();
    let answer_handed = handed.iter().any(|(_, step)| *step == Step::Answer);
    let asks = answering.is_some_and(|run| run.state == "needs_input");
    let asked_run = answering.map(|run| run.id.clone());
    let retrying = all.iter().any(|(step, run)| *step == Step::Read && is_active(run) && run.trigger == "retry");
    // the BA answers what the newest reader asked, not what an earlier one left open
    let last_reader = all.iter().find(|(step, _)| *step == Step::Read).map(|(_, run)| run.id.clone());
    // a reader was put on a waiting ticket and ended without a word on it
    let mut read_failed = false;
    let Some(tickets) = out["tickets"].as_array_mut() else { return Ok(out) };
    for shown in tickets {
        let Some(one) = looked.iter().find(|one| shown["key"] == one.ticket.id.as_str()) else { continue };
        let pending = one.reading.as_ref().filter(|reading| !reading.done);
        let reading = pending.is_some_and(|reading| {
            now.reader.as_deref().is_some_and(|run| retrying || reading.run == run)
                || handed.iter().any(|(run, _)| *run == reading.run)
        });
        read_failed |= pending.is_some() && !reading && !one.is_accepted() && shown["state"] == "waiting";
        // while the BA works on the questions, its writes are not a reason to read again
        let asked = one.reading.as_ref().filter(|reading| reading.done && !reading.answered);
        let fixing = (answering.is_some() || answer_handed)
            && !one.is_accepted()
            && asked.is_some_and(|reading| !reading.questions.is_empty() && Some(&reading.run) == last_reader.as_ref());
        // what the BA answered is not asked any more
        let questions = if fixing || !one.unread(&goal) { one.open_questions().to_vec() } else { Vec::new() };
        let answered = !one.unread(&goal) && one.reading.as_ref().is_some_and(|reading| reading.answered);
        shown["ready"] = json!({
            "ready": one.is_ready(&goal),
            "missing": one.missing,
            "reader": questions,
            "read": fixing || !one.unread(&goal),
            "reading": reading,
            "fixing": fixing && !asks,
            "asks": fixing && asks,
            "answer_run_id": asked_run.clone().filter(|_| fixing && asks),
            "answered": answered,
            "accepted": one.is_accepted(),
        });
    }
    out["planning"]["read_failed"] = json!(read_failed);
    // the BA asks, and the ticket it asked about is gone or was accepted: the question is still there to answer
    let shown = out["tickets"].as_array().is_some_and(|all| all.iter().any(|t| t["ready"]["asks"] == true));
    if asks && !shown && now.state == "answering" {
        out["planning"]["asks_run_id"] = json!(asked_run);
    }
    Ok(out)
}

/// Whether the run is a planning that was stopped before it wrote anything, which counts as never asked.
fn came_to_nothing(step: Step, run: &ai_run::Model, tickets: &[(ticket::Model, bool)]) -> bool {
    let wrote =
        |ticket: &ticket::Model| stored_list(&ticket.activity_log).iter().any(|e| e["run_id"] == run.id.as_str());
    step == Step::Plan && run.state == "cancelled" && !tickets.iter().any(|(ticket, _)| wrote(ticket))
}

/// What the BA is told when the reader has questions.
fn answer_instruction(release: &release::Model, asked: &[&Looked]) -> String {
    let (key, version) = (&release.ticket_id, &release.version);
    let lines: Vec<String> =
        asked.iter().map(|one| format!("- {}:\n  - {}", one.ticket.id, one.open_questions().join("\n  - "))).collect();
    format!(
        "{} {version}. You are its BA. The reader could not build these tickets without asking:\n{}\n\
         1. Read the goal: ticket_items(item='goal', action='read', ticket_id=\"{key}\"), and each ticket with \
         get_ticket.\n\
         2. Write each answer into its ticket, in the text or the criteria it belongs to (manage_ticket update, \
         ticket_items criterion). Change no other ticket and no file.\n\
         3. What only the owner knows, ask with ai_run(action='ask'), and write the answer into the ticket. Invent \
         nothing.",
        Step::Answer.lead(),
        lines.join("\n")
    )
}

/// Keeps what the reader reported. Only tickets that wait in the release are taken.
async fn keep_report(session: &Session, release: &release::Model, run: &ai_run::Model) -> Result<(), Error> {
    let report: Value = serde_json::from_str(&run.report).unwrap_or_default();
    let Some(entries) = report["ready"].as_array() else { return Ok(()) };
    let goal = goal_mark(release);
    let looked = look(session, release).await?;
    let mut readings = Vec::new();
    for entry in entries {
        let Some(one) = looked.iter().find(|one| entry["ticket"] == one.ticket.id.as_str()) else { continue };
        let mut questions: Vec<String> = Vec::new();
        for question in entry["questions"].as_array().into_iter().flatten().filter_map(Value::as_str).map(str::trim) {
            if !question.is_empty() && !questions.iter().any(|known| known == question) {
                questions.push(question.to_string());
            }
        }
        // what it read is what was there when it was queued
        let read = one.reading.as_ref().filter(|reading| !reading.done);
        let reading = Reading {
            run: run.id.clone(),
            done: true,
            goal: read.map_or_else(|| goal.clone(), |reading| reading.goal.clone()),
            ticket: read.map_or_else(|| one.mark.clone(), |reading| reading.ticket.clone()),
            questions,
            answered: false,
        };
        readings.push((one.ticket.id.clone(), reading));
    }
    plan::keep_readings(&release.ticket_id, readings).await
}

/// Whether the run `run_id` wrote into the ticket, by the ticket's history.
fn written_by(ticket: &ticket::Model, run_id: &str) -> bool {
    stored_list(&ticket.activity_log)
        .iter()
        .any(|entry| entry["run_id"] == run_id && entry["field"].as_str().is_some_and(|field| WRITTEN.contains(&field)))
}

/// The BA's run is over: a ticket it wrote into has its questions answered. A ticket somebody else changed meanwhile,
/// and the BA did not, stays unread.
async fn keep_answers(session: &Session, release: &release::Model, run_id: &str) -> Result<(), Error> {
    let looked = look(session, release).await?;
    let answered = looked
        .iter()
        .filter_map(|one| {
            let reading = one.reading.as_ref()?;
            let asked = reading.done && !reading.answered && !reading.questions.is_empty();
            (asked && reading.ticket != one.mark && written_by(&one.ticket, run_id)).then(|| {
                let reading = Reading { answered: true, ticket: one.mark.clone(), ..reading.clone() };
                (one.ticket.id.clone(), reading)
            })
        })
        .collect();
    plan::keep_readings(&release.ticket_id, answered).await
}

async fn after(run: &ai_run::Model, step: Step) -> Result<(), Error> {
    // before the turn is taken: a run that is cancelled ends while the one who cancels it holds it
    let Some(key) = run.ticket_id.as_deref().filter(|_| ended_well(run)) else { return Ok(()) };
    let _turn = TURN.lock().await;
    if stopped_since(&run.id) {
        return Ok(());
    }
    let session = database::session();
    let Some(release) = svc_tickets::releases::release_of(&session, key).await? else { return Ok(()) };
    if !open_for_plan(&release) {
        return Ok(());
    }
    let by = run.started_by.as_str();
    // a next run would join a person's own run that waits on the release ticket
    let free = on_ticket(&session, key, Some(&run.id)).await?.is_none();
    match step {
        Step::Plan => {
            if free {
                queue_reader(&session, &release, by, None).await?;
            }
        }
        Step::Read => {
            keep_report(&session, &release, run).await?;
            // one round, and only before the release is approved
            if release.state == "draft" && free {
                let goal = goal_mark(&release);
                let looked = look(&session, &release).await?;
                // only what this reader asked: an older question, a changed goal or "Accept anyway" starts nothing
                let asked: Vec<&Looked> = looked
                    .iter()
                    .filter(|one| one.reading.as_ref().is_some_and(|reading| reading.run == run.id))
                    .filter(|one| !one.unread(&goal) && !one.is_accepted() && !one.open_questions().is_empty())
                    .collect();
                if !asked.is_empty() {
                    let instruction = answer_instruction(&release, &asked);
                    queue(&session, &release, Step::Answer, by, &instruction).await?;
                }
            }
        }
        Step::Answer => keep_answers(&session, &release, &run.id).await?,
    }
    Ok(())
}

/// Whether `run` may be started again: a run of a plan only while its release is open for a plan.
///
/// # Errors
/// A database error.
pub(crate) async fn may_retry(session: &Session, run: &ai_run::Model) -> Result<bool, kb_db::sea_orm::DbErr> {
    let Some(key) = run.ticket_id.as_deref().filter(|_| step_of(run).is_some()) else { return Ok(true) };
    let release = release::Entity::find().filter(release::Column::TicketId.eq(key)).one(session).await?;
    Ok(release.is_none_or(|release| open_for_plan(&release)))
}

/// A run has ended. One of a plan is followed by the next step; a failure is logged, and the page then shows what was
/// not read.
pub async fn run_ended(run: &ai_run::Model, handing: Option<HandOver>) {
    let Some(step) = step_of(run) else { return };
    if let Err(err) = after(run, step).await {
        tracing::error!(target: "kanban.ai.releases", "The plan did not go on after run {}: {err}", run.id);
    }
    drop(handing);
    events::publish("invalidate", &[]).await;
}

/// The planning run `run_id`, when it is one, with the release it plans.
async fn planner(session: &Session, run_id: &str) -> Result<Option<release::Model>, Error> {
    let run = ai_run::Entity::find_by_id(run_id).one(session).await?;
    let Some(run) = run.filter(|run| step_of(run) == Some(Step::Plan)) else { return Ok(None) };
    let Some(key) = run.ticket_id else { return Ok(None) };
    Ok(svc_tickets::releases::release_of(session, &key).await?)
}

/// Why the planning run `run_id` may not make a ticket with this title: one in the release has it already. So "Plan it
/// again" makes nothing twice. `None` for every other run.
///
/// # Errors
/// A database error.
pub async fn twice(run_id: &str, title: &str) -> Result<Option<String>, Error> {
    let session = database::session();
    let Some(release) = planner(&session, run_id).await? else { return Ok(None) };
    let wanted = title.trim().to_lowercase();
    let tickets = listed(&session, &release).await?;
    let found = tickets.iter().find(|(ticket, _)| ticket.title.trim().to_lowercase() == wanted);
    Ok(found.map(|(ticket, _)| {
        format!("{} in release {} has this title already. Change that ticket instead.", ticket.id, release.version)
    }))
}

async fn add_planned(run_id: &str, ticket_id: &str) -> Result<(), Error> {
    let session = database::session();
    let Some(release) = planner(&session, run_id).await? else { return Ok(()) };
    releases::add(&release.ticket_id, ticket_id, Asker::Run).await
}

/// The run `run_id` made a ticket: a planning run's ticket goes into the release it plans. One that cannot (a story,
/// say) is logged and stays on the board.
pub async fn planned_ticket(run_id: &str, ticket_id: &str) {
    if let Err(err) = add_planned(run_id, ticket_id).await {
        tracing::warn!(target: "kanban.ai.releases", "The planned ticket {ticket_id} is not in the release: {err}");
    }
}

#[cfg(test)]
mod tests {
    use kb_db::sea_orm::TryIntoModel;

    use super::*;

    fn ticket(id: &str, title: &str, history: &Value) -> ticket::Model {
        let mut row = ticket::new();
        row.id = Set(id.into());
        row.project_id = Set("p1".into());
        row.title = Set(title.into());
        row.activity_log = Set(history.to_string());
        row.try_into_model().expect("a ticket")
    }

    #[tokio::test]
    async fn a_hand_over_that_begins_while_the_runs_are_read_is_seen() {
        let release = "REL-handed";
        let run = "run-that-ends-during-the-read";
        // the planner's run ends between the look at the hand-overs and the read of the runs
        let ended = std::cell::Cell::new(false);
        let read = || {
            if !ended.replace(true) {
                begin_hand_over(run, Handed { release: release.to_string(), step: Step::Plan, stops: 0 });
            }
            std::future::ready(Ok("its run has finished, the reader's is not written yet"))
        };
        let (handed, _) = with_handed(release, read).await.expect("read");
        handing_over().remove(run);
        assert_eq!(handed, [(run.to_string(), Step::Plan)], "or the page says that nothing goes on");
    }

    #[test]
    fn only_what_a_run_wrote_counts_as_its_answer() {
        let history = json!([
            {"field": "description", "run_id": "run_2"},
            {"field": "comment", "run_id": "run_1"},
            {"field": "title"},
        ]);
        let one = ticket("KAN-1", "One", &history);
        assert!(written_by(&one, "run_2"));
        assert!(!written_by(&one, "run_1"), "a comment answers nothing");
    }

    #[test]
    fn the_pm_is_told_every_ticket_of_the_release_and_which_are_started() {
        let mut row = release::new();
        row.ticket_id = Set("KAN-9".into());
        row.project_id = Set("p1".into());
        row.version = Set("5.12".into());
        row.branch = Set("release/5.12".into());
        let release = row.try_into_model().expect("a release");
        let tickets = [(ticket("KAN-1", "Done one", &json!([])), false), (ticket("KAN-2", "Next", &json!([])), true)];
        let told = plan_instruction(&release, &tickets);
        assert!(told.contains("- KAN-1: Done one (started or done: leave it as it is)\n- KAN-2: Next\n"), "{told}");
    }
}
