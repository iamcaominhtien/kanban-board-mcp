//! The morning note (issue #498): once a day, at the time the project set, what joined since the last note, what is
//! next, what needs a person and what was chosen for them. The numbers come from the tables; no AI is asked.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::{Mutex, OnceLock, PoisonError};
use std::time::Duration;

use chrono::{DateTime, FixedOffset, Timelike, Utc};
use kb_db::Session;
use kb_db::entities::{ai_project_settings, ai_question, member, project, release, release_ticket, ticket};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter, QueryOrder};
use kb_notify::{EmitFields, emit};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use super::Error;
use super::states::ReleaseState;

/// How often the time is looked at.
const EVERY: Duration = Duration::from_secs(30);
/// A note written this long after its time says that the computer was off.
const LATE_MINUTES: i64 = 15;
/// How far back the first note of a project looks.
const FIRST_LOOK_HOURS: i64 = 24;
/// The author of the comment on the release.
const BOARD: &str = "The board";

/// The states of a release that a note can tell about.
const PAST_DRAFT: [ReleaseState; 6] = [
    ReleaseState::Running,
    ReleaseState::Paused,
    ReleaseState::Ready,
    ReleaseState::HandedOver,
    ReleaseState::Released,
    ReleaseState::Closed,
];

/// When this server started.
static STARTED: OnceLock<DateTime<Utc>> = OnceLock::new();

/// When the time was last looked at, by this server.
static LOOKED: Mutex<Option<DateTime<Utc>>> = Mutex::new(None);

/// Whether the note is late because the computer was off or asleep at its time, and not because the time was only just
/// set: nobody looked between the time and now. `looked` is the look before this one, `started` the server's start.
fn late(minutes_past: i64, now: DateTime<Utc>, looked: Option<DateTime<Utc>>, started: DateTime<Utc>) -> bool {
    let due = now - chrono::Duration::minutes(minutes_past);
    minutes_past > LATE_MINUTES && looked.map_or(started > due, |at| at < due)
}

/// Starts the loop of the server that writes the notes.
pub fn start() {
    STARTED.get_or_init(kb_base::time::now);
    tokio::spawn(kb_base::ctx::scope(async {
        loop {
            if super::joining::closing() {
                break;
            }
            if let Err(err) = look().await {
                tracing::error!(target: "kanban.ai.releases", "The morning note was not written: {err}");
            }
            let wait = if kb_base::time::clock_is_set() { Duration::from_millis(500) } else { EVERY };
            tokio::time::sleep(wait).await;
        }
    }));
}

/// What the board holds about the last note of one project.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct Mark {
    /// the local day the time was last looked at
    day: String,
    /// when the last note was written, UTC
    at: String,
    /// what each release looked like then
    seen: BTreeMap<String, Seen>,
}

/// What a release looked like.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
struct Seen {
    state: String,
    tickets: BTreeMap<String, String>,
    questions: BTreeSet<String>,
    chosen: BTreeMap<String, String>,
    /// no note has told about this release yet: kept only to see what was taken out of it since
    #[serde(default)]
    untold: bool,
}

fn mark_key(project_id: &str) -> String {
    format!("morning_note:{project_id}")
}

/// Writes the notes that are due now.
///
/// # Errors
/// A database error.
pub async fn look() -> Result<(), Error> {
    let session = kb_db::session();
    let now = kb_base::time::now();
    let looked = LOOKED.lock().unwrap_or_else(PoisonError::into_inner).replace(now);
    let local = kb_notify::local(&now);
    let releases = release::Entity::find()
        // the states past draft, by name: a row in no known state must not make the board take the lock below
        .filter(release::Column::State.is_in(PAST_DRAFT.map(ReleaseState::name)))
        .order_by_asc(release::Column::CreatedAt)
        .all(&session)
        .await?;
    let mut projects: Vec<&str> = releases.iter().map(|r| r.project_id.as_str()).collect();
    projects.sort_unstable();
    projects.dedup();
    let global = kb_notify::global(&session).await.map_err(|e| Error::Other(e.to_string()))?;
    for project_id in projects {
        let mark: Mark =
            global.get(&mark_key(project_id)).and_then(|v| serde_json::from_value(v.clone()).ok()).unwrap_or_default();
        let today = local.date_naive().to_string();
        if mark.day == today {
            continue;
        }
        let settings = ai_project_settings::Entity::find_by_id(project_id).one(&session).await?;
        let cfg = kb_ai::ops::get(settings.as_ref());
        let Some((hour, minute)) = cfg.get("morning_note").and_then(Value::as_str).and_then(kb_ai::ops::note_time)
        else {
            continue;
        };
        let minutes_past = i64::from(local.hour() * 60 + local.minute()) - i64::from(hour * 60 + minute);
        if minutes_past < 0 {
            continue;
        }
        // one server writes, the one that drives the releases
        if !super::joining::ready().await? {
            return Ok(());
        }
        let mine: Vec<&release::Model> = releases.iter().filter(|r| r.project_id == project_id).collect();
        let started = *STARTED.get_or_init(kb_base::time::now);
        write(project_id, &mine, mark, &local, now, late(minutes_past, now, looked, started)).await?;
    }
    Ok(())
}

/// Everything the lines of one release are made of.
struct Facts {
    release: release::Model,
    team: String,
    seen: Seen,
    joined: usize,
    newly_aside: Vec<String>,
    taken_out: Vec<String>,
    next: Vec<String>,
    asked: Vec<String>,
    chosen: Vec<(String, usize)>,
}

fn keys_of(row: &[release_ticket::Model]) -> Vec<String> {
    row.iter().map(|r| r.ticket_id.clone()).collect()
}

async fn facts(
    session: &Session,
    release: &release::Model,
    before: Option<&Seen>,
    since: &str,
) -> Result<Facts, Error> {
    let rows: Vec<release_ticket::Model> = super::rows::tickets_of(session, &release.ticket_id).await?;
    let keys = keys_of(&rows);
    let tickets: HashMap<String, ticket::Model> = ticket::Entity::find()
        .filter(ticket::Column::ProjectId.eq(release.project_id.as_str()))
        .all(session)
        .await?
        .into_iter()
        .map(|t| (t.id.clone(), t))
        .collect();
    let mut seen = Seen { state: release.state.clone(), ..Seen::default() };
    let (mut joined, mut newly_aside, mut next) = (0, Vec::new(), Vec::new());
    let mut taken_out = Vec::new();
    for row in &rows {
        seen.tickets.insert(row.ticket_id.clone(), row.state.clone());
        if row.state == "in" && row.joined_at.as_deref().is_some_and(|at| at > since) {
            joined += 1;
        }
        let was = before.and_then(|b| b.tickets.get(&row.ticket_id));
        if row.state == "set_aside" && was.is_none_or(|was| was != "set_aside") {
            newly_aside.push(row.ticket_id.clone());
        }
        // left out without a note having said so: it was in the release at the last one, or was added since. With no
        // look before, only one that was worked on: the board gave up on it
        let told = was.is_some_and(|was| ["moved_out", "set_aside"].contains(&was.as_str()));
        if row.state == "moved_out" && (before.is_some() || row.attempts > 0) && !told {
            taken_out.push(row.ticket_id.clone());
        }
    }
    for state in ["at_work", "checking", "waiting"] {
        for row in rows.iter().filter(|r| r.state == state) {
            if let Some(t) = tickets.get(&row.ticket_id) {
                next.push(t.title.clone());
            }
        }
    }
    let mut about = keys.clone();
    about.push(release.ticket_id.clone());
    let questions = ai_question::Entity::find()
        .filter(ai_question::Column::ProjectId.eq(release.project_id.as_str()))
        .filter(ai_question::Column::State.is_in(["open", "defaulted"]))
        .order_by_asc(ai_question::Column::AskedAt)
        .all(session)
        .await?;
    let blockers: HashMap<String, Vec<String>> = tickets
        .values()
        .map(|t| {
            let list = serde_json::from_str::<Vec<String>>(&t.blocked_by).unwrap_or_default();
            (t.id.clone(), list)
        })
        .collect();
    let (mut asked, mut chosen) = (Vec::new(), Vec::new());
    for q in questions {
        let Some(on) = q.ticket_id.clone().filter(|on| about.contains(on)) else { continue };
        if q.state == "open" {
            seen.questions.insert(q.id.clone());
            asked.push(on);
            continue;
        }
        if q.action.is_some() {
            continue;
        }
        let label = label_of(&q);
        let new = before.is_none_or(|b| b.chosen.get(&q.id) != Some(&label));
        let new = new && q.answered_at.as_deref().is_some_and(|at| at > since);
        seen.chosen.insert(q.id.clone(), label.clone());
        if new {
            chosen.push((label, waiting_for(&on, &blockers)));
        }
    }
    let team_id = rows.iter().filter_map(|r| tickets.get(&r.ticket_id)).find_map(|t| t.assignee.clone());
    let team = match team_id {
        Some(id) => member::Entity::find_by_id(id).one(session).await?.map(|m| m.name),
        None => None,
    };
    let team = match team {
        Some(name) => name,
        None => {
            project::Entity::find_by_id(&release.project_id).one(session).await?.map(|p| p.name).unwrap_or_default()
        }
    };
    Ok(Facts { release: release.clone(), team, seen, joined, newly_aside, taken_out, next, asked, chosen })
}

fn label_of(q: &ai_question::Model) -> String {
    let answer: Value = q.answer.as_deref().and_then(|a| serde_json::from_str(a).ok()).unwrap_or(Value::Null);
    answer["label"].as_str().unwrap_or_default().to_string()
}

/// How many tickets wait for `of`, directly or through others.
fn waiting_for(of: &str, blockers: &HashMap<String, Vec<String>>) -> usize {
    let mut found: BTreeSet<&str> = BTreeSet::new();
    let mut queue = vec![of];
    while let Some(next) = queue.pop() {
        for (ticket, waits) in blockers {
            if ticket != of && waits.iter().any(|w| w == next) && found.insert(ticket) {
                queue.push(ticket);
            }
        }
    }
    found.len()
}

fn count(n: usize, one: &str) -> String {
    format!("{n} {one}{}", if n == 1 { "" } else { "s" })
}

/// The lines of one release. `several`: the note holds more than one, so each block names its release.
fn lines(f: &Facts, several: bool) -> Vec<String> {
    let version = &f.release.version;
    let mut first = match (f.joined, several) {
        (0, false) => format!("No ticket joined {version} last night."),
        (0, true) => format!("Release {version}: no ticket joined last night."),
        (n, false) => format!("{} joined {version} last night.", count(n, "ticket")),
        (n, true) => format!("Release {version}: {} joined last night.", count(n, "ticket")),
    };
    for key in &f.newly_aside {
        first.push_str(&format!(" {key} was set aside."));
    }
    for key in &f.taken_out {
        first.push_str(&format!(" {key} was taken out of the release."));
    }
    let next = match (f.next.as_slice(), f.release.state.as_str()) {
        ([a, b, ..], _) => format!("Next: {a}, then {b}."),
        ([a], _) => format!("Next: {a}."),
        ([], _) => "Next: nothing is left to build.".to_string(),
    };
    let needs = match f.asked.as_slice() {
        [] => match (f.release.state.as_str(), f.release.pr_number) {
            ("ready", _) => "Needs you: your Go.".to_string(),
            ("handed_over", Some(number)) => format!("Needs you: the merge of pull request #{number}."),
            _ => "Needs you: nothing yet.".to_string(),
        },
        [first, rest @ ..] => {
            let more = if rest.is_empty() { String::new() } else { format!(" and {} more", rest.len()) };
            format!("Needs you: {} on {first}{more}.", count(f.asked.len(), "question"))
        }
    };
    let mut out = vec![first, next, needs];
    if let Some((label, builders)) = f.chosen.first() {
        let mut line = format!("Chosen for you: {label}.");
        if *builders > 0 {
            line.push_str(&format!(" {} on it.", count_builders(*builders)));
        }
        if f.chosen.len() > 1 {
            line.push_str(&format!(" And {} more.", f.chosen.len() - 1));
        }
        out.push(line);
    }
    out
}

fn count_builders(n: usize) -> String {
    if n == 1 { "1 ticket builds".to_string() } else { format!("{n} tickets build") }
}

/// Writes the note of one project, when a release changed since the last one.
async fn write(
    project_id: &str,
    releases: &[&release::Model],
    mut mark: Mark,
    local: &DateTime<FixedOffset>,
    now: DateTime<Utc>,
    late: bool,
) -> Result<(), Error> {
    let session = kb_db::session();
    let since = match mark.at.as_str() {
        "" => kb_base::time::iso(&(now - chrono::Duration::hours(FIRST_LOOK_HOURS))),
        at => at.to_string(),
    };
    let mut changed = Vec::new();
    let mut seen = BTreeMap::new();
    for release in releases {
        let before = mark.seen.get(&release.ticket_id);
        let ended = ["released", "closed"].contains(&release.state.as_str());
        // one that had ended at the last note has nothing more to tell
        if ended && before.is_none_or(|b| b.state == release.state) {
            if let Some(b) = before {
                seen.insert(release.ticket_id.clone(), b.clone());
            }
            continue;
        }
        let found = facts(&session, release, before, &since).await?;
        let moved = match before {
            Some(before) if !before.untold => *before != found.seen,
            _ => {
                found.joined > 0
                    || !found.newly_aside.is_empty()
                    || !found.taken_out.is_empty()
                    || !found.asked.is_empty()
                    || !found.chosen.is_empty()
            }
        };
        seen.insert(
            release.ticket_id.clone(),
            Seen { untold: !moved && before.is_none_or(|b| b.untold), ..found.seen.clone() },
        );
        if moved {
            changed.push(found);
        }
    }
    mark.day = local.date_naive().to_string();
    if changed.is_empty() {
        mark.seen.extend(seen.into_iter().filter(|(_, s)| s.untold));
    } else {
        mark.at = kb_base::time::iso(&now);
        mark.seen = seen;
    }
    // the day is claimed before the note is told: a failure never writes it twice
    let value = serde_json::to_value(&mark).map_err(|e| Error::Other(e.to_string()))?;
    kb_notify::set_global(&session, &[(mark_key(project_id).as_str(), value)])
        .await
        .map_err(|e| Error::Other(e.to_string()))?;
    session.commit().await?;
    if changed.is_empty() {
        return Ok(());
    }
    let several = changed.len() > 1;
    let head = format!("{}, {}:{:02}, {}", local.format("%A"), local.hour(), local.minute(), changed[0].team);
    let mut body: Vec<String> = Vec::new();
    if late {
        body.push("Written when the computer was started.".to_string());
    }
    let mut blocks = Vec::new();
    for found in &changed {
        let text = lines(found, several);
        body.extend(text.clone());
        blocks.push(json!({
            "release": found.release.ticket_id,
            "version": found.release.version,
            "team": found.team,
            "lines": text,
        }));
        let comment = text.join("\n");
        kb_board::tickets::add_comment(&session, &found.release.ticket_id, &comment, BOARD, None)
            .await
            .map_err(|e| Error::Other(e.to_string()))?;
    }
    let people = kb_notify::people(&session).await.map_err(|e| Error::Other(e.to_string()))?;
    let first = changed[0].release.ticket_id.clone();
    let mut data = Map::new();
    data.insert("head".into(), json!(head));
    data.insert("late".into(), json!(late));
    data.insert("blocks".into(), Value::Array(blocks));
    emit(
        "morning_note",
        Some(&session),
        EmitFields {
            project_id: Some(project_id.to_string()),
            recipients: people,
            title: head,
            body: Some(body.join("\n")),
            target_kind: Some("ticket".into()),
            target_id: Some(first.clone()),
            ticket_id: Some(first),
            data: Some(data),
            ..Default::default()
        },
    )
    .await
    .map_err(|e| Error::Other(e.to_string()))?;
    session.commit().await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn facts_of(state: &str, joined: usize, aside: &[&str], pr_number: Option<i32>) -> Facts {
        let release = serde_json::from_value(json!({
            "ticket_id": "KAN-1", "project_id": "p", "version": "5.12", "state": state, "branch": "release/5.12",
            "base_branch": "main", "pause_reason": "", "pr_number": pr_number, "created_at": "2026-01-01", "updated_at": "2026-01-01",
        }))
        .expect("a release row");
        let newly_aside = aside.iter().map(ToString::to_string).collect();
        let (seen, team) = (Seen::default(), "Frontend team".to_string());
        let (taken_out, next, asked, chosen) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        Facts { release, team, seen, joined, newly_aside, taken_out, next, asked, chosen }
    }

    #[test]
    fn test_a_ticket_set_aside_is_named_beside_the_joined_ones() {
        let out = lines(&facts_of("running", 3, &["KAN-211"], None), true);
        assert_eq!(out[0], "Release 5.12: 3 tickets joined last night. KAN-211 was set aside.");
    }

    #[test]
    fn test_a_go_and_a_merge_need_you() {
        assert_eq!(lines(&facts_of("ready", 0, &[], None), false)[2], "Needs you: your Go.");
        let handed = lines(&facts_of("handed_over", 0, &[], Some(7)), false);
        assert_eq!(handed[2], "Needs you: the merge of pull request #7.");
    }

    #[test]
    fn test_late_only_when_the_computer_started_after_the_time() {
        let now = kb_base::time::now();
        let ago = |minutes| now - chrono::Duration::minutes(minutes);
        assert!(late(72, now, None, ago(1)));
        assert!(!late(72, now, None, ago(600)), "the time was set after it had passed");
        assert!(!late(5, now, None, ago(1)));
        assert!(late(72, now, Some(ago(180)), ago(600)), "the computer slept through the time");
        assert!(!late(72, now, Some(ago(1)), ago(600)));
    }
}
