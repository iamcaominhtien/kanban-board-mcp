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

use std::collections::BTreeSet;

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
        Action::Checkins => rows::checkins(session, &project.id, ticket, query.since, query.until, limit, now).await,
    }
}

/// The keys under which an answer names a ticket or a change that a button may act on.
const NAMING: [&str; 3] = ["ticket", "action_id", "start_with"];

/// Every ticket key and change id of `value`.
fn named(value: &Value, out: &mut BTreeSet<String>) {
    match value {
        Value::Array(items) => items.iter().for_each(|item| named(item, out)),
        Value::Object(map) => {
            for (key, one) in map {
                if NAMING.contains(&key.as_str()) {
                    let texts = one.as_array().map_or_else(|| std::slice::from_ref(one), Vec::as_slice);
                    out.extend(texts.iter().filter_map(Value::as_str).map(str::to_string));
                }
                named(one, out);
            }
        }
        _ => {}
    }
}

/// Where the answer comes from, for the line under it. `answers` holds one answer for each project of `ids`.
fn source(query: Query<'_>, ids: &[&str], answers: &[Value]) -> Source {
    let first = answers.first();
    let text = |key: &str| first.and_then(|a| a.get(key)).and_then(Value::as_str).map(str::to_string);
    // a board with nothing to tell gets no line: the answer is the one sentence that says so
    let nothing = !answers.is_empty() && answers.iter().all(|a| a.get("nothing").is_some());
    let since = match query.action {
        // None before the first look: there is no look to speak of
        Action::Today => text("looked_at"),
        _ => text("since_time").filter(|_| !nothing),
    };
    let counted = ids.iter().zip(answers).find(|(_, a)| a.get("counts_by_member").is_some());
    let mut keys = BTreeSet::new();
    answers.iter().for_each(|answer| named(answer, &mut keys));
    Source {
        from: query.action.word(),
        since,
        until: query.until.map(|until| time::iso(&until)),
        counted: counted.is_some(),
        ticket: query.ticket.map(|key| key.trim().to_uppercase()).filter(|key| !key.is_empty()),
        project: counted.map(|(id, _)| (*id).to_string()),
        several: answers.len() > 1,
        named: keys,
    }
}

/// The most characters of one answer: about 20,000 tokens, which an MCP client still takes from one call. 200 short
/// entries of the log come to about 55,000.
const ANSWER_MAX: usize = 65_000;

/// The size and the path of the longest list under a key, `projects` apart: every project stays in the answer.
fn longest(value: &Value, path: &str) -> Option<(usize, String)> {
    let escaped = |key: &str| key.replace('~', "~0").replace('/', "~1");
    let inner: Vec<(Option<&str>, String, &Value)> = match value {
        Value::Object(map) => {
            map.iter().map(|(k, v)| (Some(k.as_str()), format!("{path}/{}", escaped(k)), v)).collect()
        }
        Value::Array(items) => items.iter().enumerate().map(|(n, v)| (None, format!("{path}/{n}"), v)).collect(),
        _ => Vec::new(),
    };
    inner
        .into_iter()
        .flat_map(|(key, path, one)| {
            let listed = key.is_some_and(|key| key != "projects");
            let own = one.as_array().filter(|list| listed && list.len() > 1);
            [own.map(|_| (one.to_string().len(), path.clone())), longest(one, &path)]
        })
        .flatten()
        .max_by_key(|(size, _)| *size)
}

/// Cuts the longest lists of an answer until it is small enough to be read, and says beside each how many are not shown.
/// Every list is in the order of what matters first.
fn fit(answer: &mut Value) {
    while answer.to_string().len() > ANSWER_MAX {
        let Some((_, path)) = longest(answer, "") else { return };
        let Some((parent, key)) = path.rsplit_once('/') else { return };
        let key = key.replace("~1", "/").replace("~0", "~");
        let Some(map) = answer.pointer_mut(parent).and_then(Value::as_object_mut) else { return };
        let Some(list) = map.get_mut(&key).and_then(Value::as_array_mut) else { return };
        let keep = list.len() * 3 / 4;
        let cut = list.len() - keep;
        list.truncate(keep);
        let note = format!("{key}_not_shown");
        let before = map.get(&note).and_then(Value::as_u64).unwrap_or(0);
        map.insert(note, json!(before + cut as u64));
    }
}

/// Refuses a question that would be answered as if a part of it had not been asked.
fn refuse(query: Query<'_>) -> Result<(), Error> {
    let one_ticket = query.ticket.is_some_and(|key| !key.trim().is_empty());
    if one_ticket && matches!(query.action, Action::Today | Action::Rounds) {
        let word = query.action.word();
        return Err(Error::Refused(format!(
            "{word} is about the whole board: ticket_id is for log, actions and checkins."
        )));
    }
    if query.since.zip(query.until).is_some_and(|(since, until)| since >= until) {
        return Err(Error::Refused("since must be before until.".to_string()));
    }
    Ok(())
}

/// Answers one call of the tool for the chat of `project_id`, asked by `by`, and notes where the answer of the turn
/// `run_id` comes from.
///
/// # Errors
/// [`Error::Refused`] for a ticket that is not on the board, a ticket given to `today` or `rounds`, or a range that
/// ends before it starts; a database error.
pub async fn answer(
    session: &Session,
    project_id: &str,
    by: &str,
    run_id: &str,
    query: Query<'_>,
) -> Result<Value, Error> {
    let now = time::local_now();
    refuse(query)?;
    let projects = projects(session, project_id, by, query.all_projects).await?;
    let ticket = match query.ticket.filter(|t| !t.trim().is_empty()) {
        Some(key) => Some(ticket_of(session, &projects, key).await?),
        None => None,
    };
    let asked = projects.iter().filter(|p| ticket.as_ref().is_none_or(|t| t.project_id == p.id));
    let mut answers = Vec::new();
    let mut ids = Vec::new();
    for project in asked {
        let mut one = of_project(session, project, ticket.as_ref(), query, now).await?;
        if let Value::Object(map) = &mut one {
            let mut named = Map::new();
            named.insert("project".into(), json!(project.name));
            named.append(map);
            *map = named;
        }
        answers.push(one);
        ids.push(project.id.as_str());
    }
    calls::note(run_id, source(query, &ids, &answers));
    let mut out =
        if query.all_projects { json!({"projects": answers}) } else { answers.pop().unwrap_or_else(|| json!({})) };
    if let Value::Object(map) = &mut out {
        map.insert("now".into(), json!(when::words(now.to_utc(), now)));
    }
    fit(&mut out);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::{ANSWER_MAX, fit, named};

    #[test]
    fn a_long_list_is_cut_from_its_end_and_counted() {
        let entries: Vec<Value> = (0..400).map(|n| json!({"n": n, "said": "x".repeat(300)})).collect();
        let mut answer = json!({"projects": [{"project": "A", "entries": entries}, {"project": "B", "entries": []}]});
        fit(&mut answer);
        assert!(answer.to_string().len() <= ANSWER_MAX);
        let kept = answer["projects"][0]["entries"].as_array().expect("entries");
        assert_eq!(kept[0]["n"], 0);
        assert_eq!(kept.len() as u64 + answer["projects"][0]["entries_not_shown"].as_u64().expect("count"), 400);
        assert_eq!(answer["projects"].as_array().map(Vec::len), Some(2));
    }

    #[test]
    fn a_short_answer_stays_whole() {
        let mut answer = json!({"entries": [1, 2, 3]});
        fit(&mut answer);
        assert_eq!(answer, json!({"entries": [1, 2, 3]}));
    }

    #[test]
    fn only_the_named_fields_name_a_ticket() {
        let mut keys = Default::default();
        named(
            &json!({"stuck": [{"start_with": ["A-1"], "chain": [{"ticket": "A-2"}]}], "note": "A-9",
                      "actions": [{"action_id": "act_1", "change": {"to": "A-8"}}]}),
            &mut keys,
        );
        assert_eq!(keys.into_iter().collect::<Vec<_>>(), ["A-1", "A-2", "act_1"]);
    }
}
