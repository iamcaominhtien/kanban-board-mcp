//! The rows one answer is worked out from, read once, and what several parts of it ask of them.

use std::collections::{HashMap, HashSet};

use chrono::{DateTime, Local, NaiveTime, TimeZone, Utc};
use sea_orm::{FromQueryResult, QueryOrder};
use serde_json::Value;

use kb_ai_work::releases::RunEnd;
use kb_base::{ApiError, ApiResult};
use kb_db::Session;
use kb_db::entities::{
    ai_project_settings, ai_run, ai_team, mcp_client, member, project, release, release_ticket, ticket,
};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter, QuerySelect};

use super::Asked;

/// Who the answer is for.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum Person {
    /// The board's own user (no `X-Actor`): sees every project, and owns what nobody else is named on.
    Owner,
    /// Somebody who says their name: owns what a member of that name is assigned to or asked to review.
    Named(String),
}

impl Person {
    /// The person of the request that is being answered.
    pub fn current() -> Self {
        let actor = kb_base::activity::current_actor();
        if actor == kb_base::activity::HUMAN_ACTOR || actor.trim().is_empty() {
            Person::Owner
        } else {
            Person::Named(actor)
        }
    }

    /// Whether a member of this name is the person themselves.
    pub fn is(&self, name: &str) -> bool {
        matches!(self, Person::Named(own) if own.to_lowercase() == name.to_lowercase())
    }

    /// Whether what `member` is named on (`None`: nobody is) falls to this person.
    pub fn owns(&self, member: Option<&member::Model>) -> bool {
        match member {
            Some(member) => member.kind == "human" && self.is(&member.name),
            None => *self == Person::Owner,
        }
    }

    /// Whether something done by `actor` was done by the person themselves.
    pub fn did(&self, actor: &str) -> bool {
        match self {
            Person::Owner => actor == kb_base::activity::HUMAN_ACTOR,
            Person::Named(_) => self.is(actor),
        }
    }

    /// Whether a question's `answered_by`, which names the board's own user "Admin", is the person.
    pub fn answered(&self, by: &str) -> bool {
        match self {
            Person::Owner => by == "Admin" || self.did(by),
            Person::Named(_) => self.is(by),
        }
    }

    /// How the person reads the name of whoever did something.
    pub fn read_actor(&self, actor: &str) -> String {
        if *self == Person::Owner && actor == kb_base::activity::HUMAN_ACTOR {
            "You".to_string()
        } else {
            actor.to_string()
        }
    }
}

/// The columns of a ticket Home reads: never its description or comments, so that a big board stays quick.
#[derive(Debug, Clone, FromQueryResult)]
pub struct Ticket {
    pub id: String,
    pub project_id: String,
    /// The ticket's type, as in `task`, `story` or `release`.
    pub kind: String,
    pub title: String,
    pub status: String,
    pub priority: String,
    pub due_date: Option<String>,
    pub parent_id: Option<String>,
    pub sub_tasks: String,
    pub acceptance_criteria: String,
    pub assignee: Option<String>,
    pub blocked_by: String,
    pub pending: bool,
    pub review_requested_from: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    /// `updated_at` read once: a big board asks for it many times.
    #[sea_orm(skip)]
    pub changed: Option<DateTime<Utc>>,
}

impl Ticket {
    /// Not done yet (given-up tickets are not loaded at all).
    pub fn is_open(&self) -> bool {
        self.status != "done"
    }
}

/// The columns of a run Home reads: never its instruction, report or summary, so that months of runs stay quick.
#[derive(Debug, Clone, FromQueryResult)]
pub struct Run {
    pub id: String,
    pub project_id: String,
    pub ticket_id: Option<String>,
    pub member_id: String,
    pub state: String,
    pub queued_at: String,
    pub started_at: Option<String>,
    pub ended_at: Option<String>,
    pub last_output_at: Option<String>,
    pub ended_reason: Option<String>,
    pub waiting_reason: Option<String>,
    pub stop_code: Option<String>,
    pub paused: bool,
    pub account_id: Option<String>,
    pub context_used: Option<i32>,
    pub context_window: Option<i32>,
    pub tokens_in: i32,
    pub tokens_out: i32,
    pub tokens_cached: Option<i32>,
}

/// One entry of a ticket's activity log that moved it to another column.
#[derive(Debug, Clone)]
pub struct Move {
    pub to: String,
    pub actor: String,
    pub at: DateTime<Utc>,
}

/// A time as the answer writes it.
pub fn stamp(at: DateTime<Utc>) -> String {
    at.format("%Y-%m-%dT%H:%M:%SZ").to_string()
}

/// A stored time; one without a zone is UTC.
pub fn time(text: &str) -> Option<DateTime<Utc>> {
    kb_base::time::parse_iso(text).map(|parsed| parsed.utc())
}

/// A stored time as the answer writes it, `null` when there is none.
pub fn stamp_of(text: Option<&str>) -> Value {
    text.and_then(time).map_or(Value::Null, |at| Value::String(stamp(at)))
}

/// `hour` o'clock of the local day `now` is in (the hour may be 0).
pub fn local_hour(now: DateTime<Utc>, hour: u32) -> DateTime<Utc> {
    let day = now.with_timezone(&Local).date_naive();
    let wall = day.and_time(NaiveTime::from_hms_opt(hour, 0, 0).unwrap_or(NaiveTime::MIN));
    // a clock change can skip that hour: the moment itself, read as UTC, is close enough then
    Local.from_local_datetime(&wall).earliest().map_or_else(|| wall.and_utc(), |at| at.with_timezone(&Utc))
}

/// The rows of one answer. Every list holds only what belongs to a project the person may see.
pub struct Board {
    pub person: Person,
    pub now: DateTime<Utc>,
    /// The start of the period the columns show.
    pub from: DateTime<Utc>,
    pub projects: Vec<project::Model>,
    pub members: HashMap<String, member::Model>,
    /// The members that are no person yet: the untouched `Admin` of a project with nobody else.
    nobody: HashSet<String>,
    pub tickets: Vec<Ticket>,
    /// The runs of the teams on tickets and schedules (not the assistants' turns), oldest first.
    pub runs: Vec<Run>,
    /// The settings of the AI teams, by member.
    pub teams: HashMap<String, ai_team::Model>,
    /// The projects whose AI is paused as a whole.
    pub paused_all: HashSet<String>,
    /// Failed runs that their running release tries again by itself: no failure to see to.
    pub retried: HashSet<String>,
    /// The sessions from outside that last wrote to a ticket and are still at work.
    pub outside: Vec<mcp_client::Model>,
    /// The open questions, as `GET /questions?state=open` gives them.
    pub questions: Vec<Value>,
    /// The questions the person answered that the board still holds, and may give back.
    pub answering: Vec<Value>,
    /// Tickets their release set aside.
    pub set_aside: HashSet<String>,
    /// The tickets a release moves: each release's own, and those on its list, also once it is over.
    released: HashSet<String>,
    /// Tickets with something that waits for the person.
    pub waits: HashSet<String>,
    /// The moves between columns of the tickets whose log was read (those changed last, in review or done today),
    /// by ticket.
    pub moves: HashMap<String, Vec<Move>>,
}

impl Board {
    pub async fn load(session: &Session, asked: &Asked) -> ApiResult<Self> {
        let person = asked.person.clone();
        let now = kb_base::time::now();
        let from = asked.days.from(now);
        let members: Vec<member::Model> = member::Entity::find().all(session).await?;
        let nobody = nobody_yet(&members);
        let all = kb_board::projects::list_projects(session).await?;
        let projects = visible(all, &members, &nobody, &person);
        // refused before the rest is read: a request for a project that is not there costs next to nothing
        if asked.project.as_ref().is_some_and(|wanted| !projects.iter().any(|p| p.id == *wanted)) {
            return Err(ApiError::not_found("Project not found"));
        }
        let ids: HashSet<&str> = projects.iter().map(|p| p.id.as_str()).collect();
        let tickets = tickets(session, &ids).await?;
        let mut runs = runs(session).await?;
        runs.retain(|run| ids.contains(run.project_id.as_str()));
        let settings = ai_project_settings::Entity::find().all(session).await?;
        let paused_all = settings.into_iter().filter(|s| s.paused_all).map(|s| s.project_id).collect();
        let teams = ai_team::Entity::find().all(session).await?.into_iter().map(|t| (t.id.clone(), t)).collect();
        let mut outside = mcp_client::Entity::find().all(session).await?;
        // the one that wrote last comes last, and speaks for its ticket
        outside.sort_by(|a, b| (&a.last_seen, &a.id).cmp(&(&b.last_seen, &b.id)));
        outside.retain(|row| {
            row.ticket_id.is_some()
                && row.project_id.as_deref().is_some_and(|id| ids.contains(id))
                && kb_ai_run::outside::at_work(&row.last_seen, now)
        });
        let mut questions = kb_ai_run::questions::list(None, Some("open"), None).await?;
        questions.retain(|q| q["project_id"].as_str().is_some_and(|id| ids.contains(id)));
        let mut answering = kb_ai_run::questions::list(None, Some("answering"), None).await?;
        // only the person's own: "Undo" belongs to whoever gave the answer
        answering.retain(|q| {
            q["project_id"].as_str().is_some_and(|id| ids.contains(id))
                && q["answered_by"].as_str().is_some_and(|by| person.answered(by))
        });
        let waits = waiting(&questions, &runs);
        let Released { tickets: released, set_aside, retried } = releases(session).await?;
        let moves = moves(session, &tickets, now, asked.since).await?;
        let members = members.into_iter().map(|m| (m.id.clone(), m)).collect();
        Ok(Self {
            person,
            now,
            from,
            projects,
            members,
            nobody,
            tickets,
            runs,
            teams,
            paused_all,
            retried,
            outside,
            questions,
            answering,
            set_aside,
            released,
            waits,
            moves,
        })
    }

    /// The project whose columns are shown: `wanted`, else the first with open work; `None` on a board without one.
    pub fn chosen(&self, wanted: Option<&str>) -> Option<&project::Model> {
        let Some(wanted) = wanted else {
            let has_work = |p: &&project::Model| self.tickets.iter().any(|t| t.project_id == p.id && t.is_open());
            return self.projects.iter().find(has_work).or_else(|| self.projects.first());
        };
        self.projects.iter().find(|p| p.id == wanted)
    }

    pub fn member(&self, id: Option<&str>) -> Option<&member::Model> {
        id.and_then(|id| self.members.get(id))
    }

    /// The member a ticket is assigned to or asked of, as ownership counts it: `None` also for the `Admin` that stands
    /// for nobody yet, unless the person goes by that name.
    pub fn named_on(&self, id: Option<&str>) -> Option<&member::Model> {
        self.member(id).filter(|member| !self.nobody.contains(&member.id) || self.person.is(&member.name))
    }

    /// Whether the ticket waits for this person's review.
    pub fn review_is_asked(&self, ticket: &Ticket) -> bool {
        ticket.status == "review" && {
            let reviewer = self.named_on(ticket.review_requested_from.as_deref());
            self.person.owns(reviewer)
        }
    }

    /// Whether the run ended in a failure that somebody has to see to.
    pub fn has_failed(&self, run: &Run) -> bool {
        run.state == "failed" && !hit_the_limit(run) && !self.retried.contains(&run.id)
    }

    /// The account a run waits on while its usage window is used up; `None` for a team that has no such window (an API
    /// key, another CLI), as the scheduler judges it.
    pub fn window_of(&self, run: &Run) -> Option<String> {
        let team = self.teams.get(&run.member_id);
        if team.is_some_and(|t| t.connection == "api_key" || t.provider != "claude-code") {
            return None;
        }
        let own = run.account_id.clone().filter(|account| !account.is_empty());
        Some(own.unwrap_or_else(|| kb_ai::quota::key_for(team, None)))
    }

    /// Whether a move by `actor` may be the board's own: a release moves its tickets, and its own, when a run ends, and
    /// the log then says `user`.
    pub fn may_be_the_board(&self, key: &str, actor: &str) -> bool {
        actor == kb_base::activity::HUMAN_ACTOR && self.released.contains(key)
    }

    /// The last move of a ticket into `status`.
    pub fn moved_into(&self, key: &str, status: &str) -> Option<&Move> {
        self.moves.get(key)?.iter().filter(|m| m.to == status).max_by_key(|m| m.at)
    }
}

/// Whether the run ended because the usage limit was reached: it goes on later, so nothing failed.
pub fn hit_the_limit(run: &Run) -> bool {
    run.stop_code.as_deref() == Some("rate_limited")
}

/// The members that stand for nobody yet: the `Admin` every new project starts with, while it is its only person.
fn nobody_yet(members: &[member::Model]) -> HashSet<String> {
    let mut humans: HashMap<&str, Vec<&member::Model>> = HashMap::new();
    for member in members.iter().filter(|m| m.kind == "human") {
        humans.entry(&member.project_id).or_default().push(member);
    }
    let untouched = |members: Vec<&member::Model>| match members.as_slice() {
        [only] if only.name == "Admin" && only.color == "#3B82F6" => Some(only.id.clone()),
        _ => None,
    };
    humans.into_values().filter_map(untouched).collect()
}

/// The projects the person may see: the board's own user all of them, somebody named the ones they are a member of and
/// the ones nobody human is a member of yet.
fn visible(
    projects: Vec<project::Model>,
    members: &[member::Model],
    nobody: &HashSet<String>,
    person: &Person,
) -> Vec<project::Model> {
    if *person == Person::Owner {
        return projects;
    }
    projects
        .into_iter()
        .filter(|project| {
            let humans = || members.iter().filter(|m| m.project_id == project.id && m.kind == "human");
            humans().all(|m| nobody.contains(&m.id)) || humans().any(|m| person.is(&m.name))
        })
        .collect()
}

async fn runs(session: &Session) -> ApiResult<Vec<Run>> {
    use ai_run::Column as C;
    Ok(ai_run::Entity::find()
        .select_only()
        .columns([
            C::Id,
            C::ProjectId,
            C::TicketId,
            C::MemberId,
            C::State,
            C::QueuedAt,
            C::StartedAt,
            C::EndedAt,
            C::LastOutputAt,
            C::EndedReason,
            C::WaitingReason,
            C::StopCode,
            C::Paused,
            C::AccountId,
            C::ContextUsed,
            C::ContextWindow,
            C::TokensIn,
            C::TokensOut,
            C::TokensCached,
        ])
        .filter(C::Kind.ne("assistant"))
        .order_by_asc(C::QueuedAt)
        .order_by_asc(C::Id)
        .into_model::<Run>()
        .all(session)
        .await?)
}

/// What the releases say about tickets and runs.
struct Released {
    /// Each release's own ticket and the tickets on its list (not those moved out), ended releases too.
    tickets: HashSet<String>,
    /// The tickets an open release has set aside.
    set_aside: HashSet<String>,
    /// The failed runs a running release tries again.
    retried: HashSet<String>,
}

async fn releases(session: &Session) -> ApiResult<Released> {
    let all: Vec<release::Model> = release::Entity::find().all(session).await?;
    let open: HashMap<&str, bool> = all
        .iter()
        .filter(|r| !kb_board::tickets::releases::ENDED.contains(&r.state.as_str()))
        .map(|r| (r.ticket_id.as_str(), r.state == "running"))
        .collect();
    let mut tickets: HashSet<String> = all.iter().map(|r| r.ticket_id.clone()).collect();
    let mut set_aside = HashSet::new();
    let mut driven = Vec::new();
    for row in release_ticket::Entity::find().all(session).await? {
        if row.state != "moved_out" {
            tickets.insert(row.ticket_id.clone());
        }
        let Some(&running) = open.get(row.release_id.as_str()) else { continue };
        match row.state.as_str() {
            "set_aside" => {
                set_aside.insert(row.ticket_id);
            }
            "at_work" | "checking" | "waiting" if running => driven.push(row.ticket_id),
            _ => {}
        }
    }
    let failed = ai_run::Entity::find()
        .filter(ai_run::Column::TicketId.is_in(driven))
        .filter(ai_run::Column::State.eq("failed"))
        .all(session)
        .await?;
    // the release's own rule for what is no failed try
    let again = |run: &ai_run::Model| matches!(RunEnd::of(run), RunEnd::Limit | RunEnd::Away | RunEnd::Closed);
    let retried = failed.into_iter().filter(again).map(|run| run.id).collect();
    Ok(Released { tickets, set_aside, retried })
}

async fn tickets(session: &Session, projects: &HashSet<&str>) -> ApiResult<Vec<Ticket>> {
    use ticket::Column as C;
    let mut rows = ticket::Entity::find()
        .select_only()
        .columns([
            C::Id,
            C::ProjectId,
            C::Title,
            C::Status,
            C::Priority,
            C::DueDate,
            C::ParentId,
            C::SubTasks,
            C::AcceptanceCriteria,
            C::Assignee,
            C::BlockedBy,
            C::Pending,
            C::ReviewRequestedFrom,
            C::CreatedAt,
            C::UpdatedAt,
        ])
        .column_as(C::Type, "kind")
        // a given-up ticket is on no list and in no count
        .filter(C::Status.ne("wont_do"))
        .into_model::<Ticket>()
        .all(session)
        .await?;
    rows.retain(|t| projects.contains(t.project_id.as_str()));
    for row in &mut rows {
        row.changed = time(&row.updated_at);
    }
    Ok(rows)
}

/// The tickets something waits for the person on: a question that stops work, or a run that needs input.
fn waiting(questions: &[Value], runs: &[Run]) -> HashSet<String> {
    let asked = questions.iter().filter(|q| q["level"] == "stops").filter_map(|q| q["ticket_id"].as_str());
    let needs = runs.iter().filter(|r| r.state == "needs_input").filter_map(|r| r.ticket_id.as_deref());
    asked.chain(needs).map(str::to_string).collect()
}

/// How many of the tickets changed last have their log read, for the list of what happened.
const LOGS_READ: usize = 50;

/// The moves between columns written in the logs of the tickets changed last, in review, done today or changed since
/// the person was last here. Reading every log would make a big board slow.
async fn moves(
    session: &Session,
    tickets: &[Ticket],
    now: DateTime<Utc>,
    since: Option<DateTime<Utc>>,
) -> ApiResult<HashMap<String, Vec<Move>>> {
    let midnight = local_hour(now, 0);
    let mut latest: Vec<&Ticket> = tickets.iter().collect();
    latest.sort_by_key(|t| std::cmp::Reverse(t.changed));
    let wanted: Vec<&str> = latest
        .iter()
        .enumerate()
        .filter(|(place, ticket)| {
            *place < LOGS_READ
                || ticket.status == "review"
                || (ticket.status == "done" && ticket.changed.is_some_and(|at| at >= midnight))
                || since.is_some_and(|since| ticket.changed.is_some_and(|at| at > since))
        })
        .map(|(_, ticket)| ticket.id.as_str())
        .collect();
    let mut out = HashMap::new();
    // a database takes only so many values in one `IN`
    for keys in wanted.chunks(500) {
        let logs: Vec<(String, String)> = ticket::Entity::find()
            .select_only()
            .columns([ticket::Column::Id, ticket::Column::ActivityLog])
            .filter(ticket::Column::Id.is_in(keys.iter().copied()))
            .into_tuple()
            .all(session)
            .await?;
        for (key, log) in logs {
            let moves = moves_in(&log);
            out.insert(key, moves);
        }
    }
    Ok(out)
}

fn moves_in(log: &str) -> Vec<Move> {
    let entries: Vec<Value> = serde_json::from_str(log).unwrap_or_default();
    entries
        .iter()
        .filter(|entry| entry["field"] == "status")
        .filter_map(|entry| {
            Some(Move {
                to: entry["to"].as_str()?.to_string(),
                actor: entry["actor"].as_str()?.to_string(),
                at: time(entry["at"].as_str()?)?,
            })
        })
        .collect()
}
