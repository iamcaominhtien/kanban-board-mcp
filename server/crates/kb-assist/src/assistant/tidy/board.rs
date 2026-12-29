//! What the tidying reads of a project, and what holds a ticket still.

use std::collections::{HashMap, HashSet};

use chrono::Duration;
use kb_ai::store::{loads, parse_iso};
use kb_base::time;
use kb_db::Session;
use kb_db::entities::{ai_run, member, release, release_ticket, ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use serde_json::{Value, json};

use super::may::{Held, Release};
use crate::assistant::round::rules::written_at;

/// The states of a run that still goes on.
const ACTIVE_RUNS: [&str; 4] = ["queued", "starting", "running", "needs_input"];
/// A ticket a person changed this recently is changed only with a Yes.
pub const FRESH_MINUTES: i64 = 30;

/// The tickets of one project, and what holds each of them.
#[derive(Debug, Default)]
pub struct Board {
    /// Every ticket of the project, the oldest first.
    pub tickets: Vec<ticket::Model>,
    /// The members of the project by id.
    pub members: HashMap<String, member::Model>,
    releases: HashMap<String, Release>,
    /// The ticket of each run that goes on, with when that run began.
    running: HashMap<String, String>,
    /// The ids of the runs that go on.
    live: HashSet<String>,
    busy_teams: HashSet<String>,
    at: HashMap<String, usize>,
}

impl Board {
    /// Reads the project as it is now.
    pub async fn load(session: &Session, project_id: &str) -> Result<Self, DbErr> {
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
        let held = release::Entity::find()
            .filter(release::Column::ProjectId.eq(project_id))
            .filter(release::Column::State.is_not_in(["draft", "closed"]))
            .all(session)
            .await?;
        let mut releases = HashMap::new();
        for row in &held {
            let how = if row.state == "approved" { Release::Approved } else { Release::Runs };
            releases.insert(row.ticket_id.clone(), how);
            let inside = release_ticket::Entity::find()
                .filter(release_ticket::Column::ReleaseId.eq(row.ticket_id.as_str()))
                .filter(release_ticket::Column::State.ne("moved_out"))
                .all(session)
                .await?;
            releases.extend(inside.into_iter().map(|r| (r.ticket_id, how)));
        }
        let runs = ai_run::Entity::find()
            .filter(ai_run::Column::ProjectId.eq(project_id))
            .filter(ai_run::Column::Kind.ne("assistant"))
            .filter(ai_run::Column::State.is_in(ACTIVE_RUNS))
            .all(session)
            .await?;
        let mut running = HashMap::new();
        let mut busy_teams = HashSet::new();
        let mut live = HashSet::new();
        for run in runs {
            live.insert(run.id);
            busy_teams.insert(run.member_id);
            if let Some(ticket_id) = run.ticket_id {
                running.insert(ticket_id, run.started_at.unwrap_or(run.queued_at));
            }
        }
        let at = tickets.iter().enumerate().map(|(i, t)| (t.id.clone(), i)).collect();
        Ok(Self { tickets, members, releases, running, live, busy_teams, at })
    }

    /// The ticket of this project with the key `id`.
    pub fn ticket(&self, id: &str) -> Option<&ticket::Model> {
        self.at.get(id).map(|i| &self.tickets[*i])
    }

    /// Whether a ticket under this one is still open, or still waits for something.
    pub fn has_open_children(&self, id: &str) -> bool {
        self.tickets.iter().any(|t| t.parent_id.as_deref() == Some(id) && (is_open(t) || t.pending))
    }

    /// Whether a run works on the ticket.
    pub fn has_run(&self, id: &str) -> bool {
        self.running.contains_key(id)
    }

    /// When the run that works on the ticket began, or was queued if it has not begun.
    pub fn run_since(&self, id: &str) -> Option<&str> {
        self.running.get(id).map(String::as_str)
    }

    /// Whether this run still goes on.
    pub fn goes_on(&self, run_id: &str) -> bool {
        self.live.contains(run_id)
    }

    /// Whether the team has no run that goes on.
    pub fn team_free(&self, member_id: &str) -> bool {
        !self.busy_teams.contains(member_id)
    }

    /// What holds the ticket now.
    pub fn held(&self, id: &str) -> Held {
        let ticket = self.ticket(id);
        let since = time::now() - Duration::minutes(FRESH_MINUTES);
        Held {
            release: self.releases.get(id).copied(),
            goal: ticket.is_some_and(|t| t.r#type == "release"),
            run: self.has_run(id),
            fresh: ticket.and_then(written_at).is_some_and(|at| at > since),
        }
    }

    /// The tags any ticket of the project has.
    pub fn tags(&self) -> HashSet<String> {
        self.tickets.iter().flat_map(tags_of).collect()
    }
}

/// The tags of a ticket.
pub fn tags_of(t: &ticket::Model) -> Vec<String> {
    strings(&t.tags)
}

/// A stored JSON list of texts.
pub fn strings(text: &str) -> Vec<String> {
    match loads(Some(text), json!([])) {
        Value::Array(list) => list.iter().filter_map(|v| v.as_str().map(str::to_string)).collect(),
        _ => Vec::new(),
    }
}

/// A stored JSON list.
pub fn list(text: &str) -> Vec<Value> {
    match loads(Some(text), json!([])) {
        Value::Array(list) => list,
        _ => Vec::new(),
    }
}

/// Whether the ticket is neither done nor dropped.
pub fn is_open(t: &ticket::Model) -> bool {
    !matches!(t.status.as_str(), "done" | "wont_do")
}

/// Whether work on the ticket has not begun.
pub fn not_started(t: &ticket::Model) -> bool {
    matches!(t.status.as_str(), "backlog" | "todo")
}

/// Whether the ticket has a link of any kind to `other`.
pub fn linked(t: &ticket::Model, other: &str) -> bool {
    list(&t.links).iter().any(|l| l.get("target_id").and_then(Value::as_str) == Some(other))
}

/// Whether `key` stands as a whole key in the title, the description or a live comment of the ticket.
pub fn names_key(t: &ticket::Model, key: &str) -> bool {
    let comments = list(&t.comments);
    let live = comments.iter().filter(|c| c.get("deleted_at").is_none_or(Value::is_null));
    let texts = [t.title.as_str(), t.description.as_str()];
    let said = live.filter_map(|c| c.get("text").and_then(Value::as_str));
    texts.into_iter().chain(said).any(|text| stands_in(text, key))
}

/// Whether `key` is in `text` with no letter or digit on either side.
fn stands_in(text: &str, key: &str) -> bool {
    let free = |c: Option<char>| c.is_none_or(|c| !c.is_alphanumeric());
    text.match_indices(key)
        .any(|(at, _)| free(text[..at].chars().next_back()) && free(text[at + key.len()..].chars().next()))
}

/// When the stored time was, if it says so.
pub fn when(stored: Option<&str>) -> Option<chrono::DateTime<chrono::Utc>> {
    parse_iso(stored).map(|at| at.with_timezone(&chrono::Utc))
}

#[cfg(test)]
mod tests {
    use super::stands_in;

    #[test]
    fn a_key_stands_only_as_a_whole() {
        assert!(stands_in("see KAN-1.", "KAN-1"));
        assert!(stands_in("KAN-1", "KAN-1"));
        assert!(stands_in("(KAN-1) và hơn", "KAN-1"));
        assert!(!stands_in("see KAN-12", "KAN-1"));
        assert!(!stands_in("SKAN-1", "KAN-1"));
    }
}
