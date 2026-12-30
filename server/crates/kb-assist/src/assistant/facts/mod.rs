//! What the board knows for sure, for Board AI's chat (issue #541): the read tool `board_ai` answers from the tables
//! the rounds (#535), the changes (#536), the check-ins (#537) and the log (#538) already write. Nothing here writes
//! to the database, and no AI is asked.

mod blocked;
mod calls;
mod log;
pub mod offer;
mod rows;
mod today;
mod when;

pub use blocked::blocked;
pub use calls::{Source, take as take_sources};
pub use when::given as moment_given;

use chrono::{DateTime, Local, Utc};
use kb_base::time;
use kb_db::Session;
use kb_db::entities::{ai_run, project, ticket};
use kb_db::sea_orm::{DbErr, EntityTrait, QueryOrder};
use kb_doctext::docs_access;
use serde_json::{Map, Value, json};

/// What anybody but Board AI's own chat is told.
pub const ONLY_CHAT: &str = "board_ai is only for Board AI's chat.";

/// The most entries, rounds, changes or check-ins one call gives.
pub const LIMIT_MAX: usize = 200;

/// What the tool is asked for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    /// What needs the person now.
    Today,
    /// What every AI and person did.
    Log,
    /// The rounds of Board AI.
    Rounds,
    /// What Board AI changed and suggests.
    Actions,
    /// What the teams said when they were asked how it goes.
    Checkins,
}

impl Action {
    /// The action of a word of the tool.
    #[must_use]
    pub fn of_word(word: &str) -> Option<Self> {
        match word {
            "today" => Some(Self::Today),
            "log" => Some(Self::Log),
            "rounds" => Some(Self::Rounds),
            "actions" => Some(Self::Actions),
            "checkins" => Some(Self::Checkins),
            _ => None,
        }
    }

    fn word(self) -> &'static str {
        match self {
            Self::Today => "today",
            Self::Log => "log",
            Self::Rounds => "rounds",
            Self::Actions => "actions",
            Self::Checkins => "checkins",
        }
    }
}

/// One question to the board.
#[derive(Debug, Clone, Copy)]
pub struct Query<'a> {
    /// What is asked for.
    pub action: Action,
    /// Only what is about this ticket (a key).
    pub ticket: Option<&'a str>,
    /// From this moment on; None: what the action takes by itself.
    pub since: Option<DateTime<Utc>>,
    /// Before this moment; None: until now.
    pub until: Option<DateTime<Utc>>,
    /// Every project the person belongs to, not only the chat's.
    pub all_projects: bool,
    /// The most entries of a list.
    pub limit: Option<usize>,
}

/// Why a question is not answered.
#[derive(Debug)]
pub enum Error {
    /// A question the board cannot answer as asked; the text says why.
    Refused(String),
    /// The database failed.
    Db(DbErr),
}

impl From<DbErr> for Error {
    fn from(err: DbErr) -> Self {
        Self::Db(err)
    }
}

/// Whether a run is a turn of Board AI's own chat: the only caller of the tool.
///
/// # Errors
/// A database error.
pub async fn is_board_chat(session: &Session, run_id: &str) -> Result<bool, DbErr> {
    let run = ai_run::Entity::find_by_id(run_id).one(session).await?;
    Ok(run.is_some_and(|run| {
        run.kind == "assistant"
            && run.trigger == "board-ask"
            && run.target.as_deref().is_some_and(|target| target.starts_with("chat:"))
    }))
}

/// The projects a question is about: the chat's, or every one the person belongs to.
async fn projects(session: &Session, chat_project: &str, by: &str, all: bool) -> Result<Vec<project::Model>, DbErr> {
    let every = project::Entity::find().order_by_asc(project::Column::Name).all(session).await?;
    let mut out = Vec::new();
    for one in every {
        let wanted = if all {
            docs_access::has_access(&docs_access::members_of(session, &one.id).await?, by)
        } else {
            one.id == chat_project
        };
        if wanted {
            out.push(one);
        }
    }
    Ok(out)
}

/// The ticket of a key among these projects.
async fn ticket_of(session: &Session, projects: &[project::Model], key: &str) -> Result<ticket::Model, Error> {
    let key = key.trim().to_uppercase();
    let found = ticket::Entity::find_by_id(key.as_str()).one(session).await?;
    if let Some(found) = found.filter(|t| projects.iter().any(|p| p.id == t.project_id)) {
        return Ok(found);
    }
    let ids: Vec<&str> = projects.iter().map(|p| p.id.as_str()).collect();
    let newest = rows::newest_ticket(session, &ids).await?;
    let newest = newest.map(|id| format!(" The newest ticket is {id}.")).unwrap_or_default();
    Err(Error::Refused(format!("There is no {key} on this board.{newest}")))
}

/// The answer for one project.
async fn of_project(
    session: &Session,
    project: &project::Model,
    ticket: Option<&ticket::Model>,
    query: Query<'_>,
    now: DateTime<Local>,
) -> Result<Value, DbErr> {
    let limit = query.limit.map(|limit| limit.clamp(1, LIMIT_MAX));
    match query.action {
        Action::Today => today::read(session, project, now).await,
        Action::Log => {
            let range = log::Range { since: query.since, until: query.until, limit };
            log::read(session, &project.id, ticket, range, now).await
        }
        Action::Rounds => rows::rounds(session, &project.id, query.since, query.until, limit, now).await,
        Action::Actions => rows::actions(session, &project.id, ticket, query.since, query.until, limit, now).await,
        Action::Checkins => rows::checkins(session, &project.id, ticket, query.since, limit, now).await,
    }
}

/// Where the answer comes from, for the line under it.
fn source(query: Query<'_>, answers: &[Value], now: DateTime<Local>) -> Source {
    let first = answers.first();
    let text = |key: &str| first.and_then(|a| a.get(key)).and_then(Value::as_str).map(str::to_string);
    let since = match query.action {
        Action::Today => text("looked_at"),
        _ => text("since_time"),
    };
    Source {
        from: query.action.word(),
        since: since.or_else(|| (query.action == Action::Today).then(|| time::iso(&now.to_utc()))),
        until: query.until.map(|until| time::iso(&until)),
        counted: answers.iter().any(|a| a.get("counts_by_member").is_some()),
    }
}

/// Answers one call of the tool for the chat of `project_id`, asked by `by`, and notes where the answer of the turn
/// `run_id` comes from.
///
/// # Errors
/// [`Error::Refused`] for a ticket that is not on the board; a database error.
pub async fn answer(
    session: &Session,
    project_id: &str,
    by: &str,
    run_id: &str,
    query: Query<'_>,
) -> Result<Value, Error> {
    let now = time::local_now();
    let projects = projects(session, project_id, by, query.all_projects).await?;
    let ticket = match query.ticket.filter(|t| !t.trim().is_empty()) {
        Some(key) => Some(ticket_of(session, &projects, key).await?),
        None => None,
    };
    let asked = projects.iter().filter(|p| ticket.as_ref().is_none_or(|t| t.project_id == p.id));
    let mut answers = Vec::new();
    for project in asked {
        let mut one = of_project(session, project, ticket.as_ref(), query, now).await?;
        if let Value::Object(map) = &mut one {
            let mut named = Map::new();
            named.insert("project".into(), json!(project.name));
            named.append(map);
            *map = named;
        }
        answers.push(one);
    }
    calls::note(run_id, source(query, &answers, now));
    if query.all_projects {
        return Ok(json!({"now": when::words(now.to_utc(), now), "projects": answers}));
    }
    let mut out = answers.pop().unwrap_or_else(|| json!({}));
    if let Value::Object(map) = &mut out {
        map.insert("now".into(), json!(when::words(now.to_utc(), now)));
    }
    Ok(out)
}
