//! What a running release does next: which ticket starts, which one has to wait, and why nothing can start at all.
//!
//! [`next`] decides that from plain values, [`look`] reads them. The driver in `kb-ai-run` starts the runs and asks the
//! questions; what it changes in a release goes through the functions here, and so through the tables of
//! [`super::states`].

use std::collections::{BTreeSet, HashMap, HashSet};
use std::sync::LazyLock;

use kb_ai::quota;
use kb_db::entities::{ai_account, ai_run, ai_team, member, release, release_ticket, ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter};
use kb_db::{Session, database};
use serde::{Deserialize, Serialize};
use tokio::sync::Notify;

use super::rows::{self, Change, Note, Why, active_runs, note_of, place_of};
use super::states::{MOST_ATTEMPTS, ReleaseEvent, ReleaseState, TicketEvent, TicketState};
use super::{Error, may_be_in, refuse};
use crate::worktrees::BOARD_NOTE;
use crate::worktrees::RUN_ENDED;

/// What starts a run of the driver (`ai_run.trigger`).
pub const STARTS: &str = "release";
/// What starts a run that is only asked what the next try does differently.
pub const ASKS: &str = "release_ask";

static LOOK: LazyLock<Notify> = LazyLock::new(Notify::new);

/// Something changed in a release: the driver of this process looks at once.
pub fn look() {
    LOOK.notify_one();
}

/// Waits until something changed in a release.
pub async fn changed() {
    LOOK.notified().await;
}

/// Whether somebody is at a ticket.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AtIt {
    /// No run of it is going or queued.
    Nobody,
    /// A run is going or queued, or has just ended and the release does not know yet how.
    Works,
    /// Its run waits for the answer to a question that stops it.
    Asks,
}

/// A ticket of a running release, as far as it matters for what starts next.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Candidate {
    /// Its key.
    pub key: String,
    /// How far it is.
    pub state: TicketState,
    /// Whether somebody is at it.
    pub at_it: AtIt,
    /// It keeps its place and goes on later by itself: the usage limit was reached under it.
    pub rests: bool,
    /// It waits to join, and something that nobody works on stands in the way.
    pub held_up: bool,
    /// What it still waits for.
    pub open_blockers: Vec<String>,
    /// Why the board cannot start it, apart from its blockers.
    pub cannot: Option<String>,
}

impl Candidate {
    /// Whether it takes one of the places of the tickets that are worked on at a time.
    fn takes_a_place(&self) -> bool {
        match self.at_it {
            AtIt::Works => true,
            AtIt::Asks => false,
            AtIt::Nobody => (self.state == TicketState::Checking && !self.held_up) || self.rests,
        }
    }

    /// Whether something happens with it without a person.
    fn goes_on(&self) -> bool {
        self.at_it == AtIt::Works || self.state == TicketState::Checking || self.rests
    }

    /// Sent back, or tried once more: its next run has to start, as soon as nothing it waits for is open. A blocker can
    /// be added while it is at work.
    fn comes_back(&self) -> bool {
        self.state == TicketState::AtWork && self.at_it == AtIt::Nobody && !self.rests
    }

    fn waits(&self) -> bool {
        self.state == TicketState::Waiting && self.at_it == AtIt::Nobody
    }
}

/// What to do now.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Next {
    /// The tickets that start, in this order.
    pub start: Vec<String>,
    /// Nothing starts and nothing goes on: every ticket that is left waits for something.
    pub blocked: Vec<String>,
    /// Nothing starts and nothing goes on: these could, but the board cannot start them.
    pub stuck: Vec<String>,
}

/// What a running release does next. `tickets` are in the order of the release; at most `most` of them are worked on at
/// a time. One that was sent back goes before a new one.
pub fn next(tickets: &[Candidate], most: usize) -> Next {
    let taken = tickets.iter().filter(|ticket| ticket.takes_a_place()).count();
    let free = |ticket: &&Candidate| ticket.open_blockers.is_empty();
    let back = tickets.iter().filter(|ticket| ticket.comes_back()).filter(free);
    let new = tickets.iter().filter(|ticket| ticket.waits()).filter(free);
    let (can, cannot): (Vec<&Candidate>, Vec<&Candidate>) = back.chain(new).partition(|t| t.cannot.is_none());
    let keys = |list: Vec<&Candidate>| list.into_iter().map(|ticket| ticket.key.clone()).collect::<Vec<_>>();
    if !can.is_empty() {
        let start = can.into_iter().take(most.saturating_sub(taken)).collect();
        return Next { start: keys(start), ..Next::default() };
    }
    if tickets.iter().any(Candidate::goes_on) {
        return Next::default();
    }
    if !cannot.is_empty() {
        return Next { stuck: keys(cannot), ..Next::default() };
    }
    let left = tickets.iter().filter(|ticket| ticket.waits() || ticket.comes_back());
    Next { blocked: keys(left.collect()), ..Next::default() }
}

/// What the blocked tickets wait for in the end: blockers that do not wait themselves, in the order of the release and
/// then those outside. Tickets that only wait for each other are their own roots.
pub fn roots(tickets: &[Candidate], blocked: &[String]) -> Vec<String> {
    let waiting: HashSet<&str> = blocked.iter().map(String::as_str).collect();
    let open = tickets.iter().filter(|ticket| waiting.contains(ticket.key.as_str()));
    let ends: BTreeSet<&str> =
        open.flat_map(|t| &t.open_blockers).map(String::as_str).filter(|key| !waiting.contains(key)).collect();
    if ends.is_empty() {
        return blocked.to_vec();
    }
    let inside: Vec<&str> = tickets.iter().map(|t| t.key.as_str()).filter(|key| ends.contains(key)).collect();
    let outside = ends.iter().copied().filter(|key| !inside.contains(key));
    inside.iter().copied().chain(outside).map(str::to_string).collect()
}

/// Why a ticket was set aside, as its question keeps it: a person can take the answer of the clock back, and then the
/// next run is told this again.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Aside {
    /// `missing`, `conflict`, `run_failed`, `no_note`, `stopped`, `refused` or `accept_conflict`.
    pub code: String,
    /// The sentence, where there is one.
    pub text: String,
    /// What was missing.
    pub missing: Vec<String>,
    /// The files both branches change.
    pub files: Vec<String>,
    /// The files that hold it back as being of a kind not to push, when they do: an accept is of these.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub held: Option<super::HeldShown>,
}

/// A ticket of a release as the driver sees it.
#[derive(Debug, Clone)]
pub struct Seen {
    /// What decides whether it starts.
    pub candidate: Candidate,
    /// The work attempts so far.
    pub attempts: i32,
    /// The team that works on it.
    pub team: Option<(member::Model, ai_team::Model)>,
    /// Why it is set aside, when it is and nobody has accepted it.
    pub aside: Option<Aside>,
    /// When its present and its last try began, and whether the board asked what is different.
    said: (Option<String>, bool),
    /// Its work log (`ticket.work_log`).
    work_log: String,
    /// When it goes on after the usage limit, or after the AI service was away.
    pub resume_at: Option<String>,
    /// How often the AI service was away one time after the other.
    pub outages: u32,
}

/// Whether a try may start as far as its own words go.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Said {
    /// It said what is different, or does not have to.
    Yes,
    /// It has to be asked.
    NotAsked,
    /// It was asked and did not say it.
    Nothing,
}

impl Seen {
    /// Whether the work log says what the next try does differently: any entry since the last try began, but for the one
    /// the board writes at the end of each run. An AI signs its entries as it likes, so the author decides nothing. The
    /// first try, and one a person asked for, need no word.
    pub fn said(&self) -> Said {
        let (since, asked) = (&self.said.0, self.said.1);
        let Some(since) = since.as_deref().filter(|_| (2..=MOST_ATTEMPTS).contains(&self.attempts)) else {
            return Said::Yes;
        };
        let entries: Vec<serde_json::Value> = serde_json::from_str(&self.work_log).unwrap_or_default();
        let text = |entry: &serde_json::Value, key: &str| entry[key].as_str().unwrap_or_default().to_string();
        let wrote = entries
            .iter()
            .map(|entry| (text(entry, "at"), text(entry, "note")))
            .any(|(at, note)| at.as_str() >= since && !note.starts_with("**Run #") && !note.starts_with(BOARD_NOTE));
        match (wrote, asked) {
            (true, _) => Said::Yes,
            (false, false) => Said::NotAsked,
            (false, true) => Said::Nothing,
        }
    }

    /// Why its team cannot work until a person does something, as a sentence.
    ///
    /// # Errors
    /// A database error.
    pub async fn unwell(&self, session: &Session) -> Result<Option<String>, DbErr> {
        let Some((member, team)) = &self.team else { return Ok(None) };
        let account = match team.account_id.as_deref().filter(|id| !id.is_empty()) {
            Some(id) => ai_account::Entity::find_by_id(id).one(session).await?,
            None => None,
        };
        let the_team = the_team(&member.name);
        if team.health == "not_logged_in" || account.is_some_and(|account| account.status == "needs_sign_in") {
            return Ok(Some(signed_out(&member.name, Some(team))));
        }
        if team.health == "runner_missing" {
            return Ok(Some(format!(
                "{the_team} cannot start: its AI tool is not on this computer. Install it, then go on."
            )));
        }
        Ok(team.paused.then(|| format!("{the_team} is paused. Let the team go on, then the release.")))
    }
}

/// "The Frontend team" for a team called Frontend, or Frontend team.
pub(super) fn the_team(name: &str) -> String {
    let name = name.trim();
    let team = if name.to_lowercase().ends_with("team") { "" } else { " team" };
    format!("The {name}{team}")
}

/// A team without an account of its own uses the login of the computer, which no page of the board can renew.
fn signed_out(name: &str, team: Option<&ai_team::Model>) -> String {
    let account = team.map(|team| team.account_id.as_deref().unwrap_or_default());
    let how = if account != Some("") {
        ""
    } else {
        " It uses the login of this computer: run “claude auth login” in a terminal."
    };
    format!("{} is signed out. Sign in, then go on.{how}", the_team(name))
}

/// The releases that run, the oldest first.
///
/// # Errors
/// A database error.
pub async fn running(session: &Session) -> Result<Vec<release::Model>, DbErr> {
    let state = release::Column::State.eq(ReleaseState::Running.name());
    let mut rows = release::Entity::find().filter(state).all(session).await?;
    rows.sort_by(|a, b| (&a.approved_at, &a.ticket_id).cmp(&(&b.approved_at, &b.ticket_id)));
    Ok(rows)
}

/// The keys in a stored list of blockers.
fn keys_in(blocked_by: &str) -> Vec<String> {
    let list: Vec<serde_json::Value> = serde_json::from_str(blocked_by).unwrap_or_default();
    list.iter().filter_map(|key| key.as_str()).map(str::to_string).collect()
}

/// The AI teams of a project.
struct Teams {
    by_id: HashMap<String, (member::Model, ai_team::Model)>,
}

impl Teams {
    async fn of(session: &Session, project_id: &str) -> Result<Teams, DbErr> {
        let members = member::Entity::find()
            .filter(member::Column::ProjectId.eq(project_id))
            .filter(member::Column::Kind.eq("ai"))
            .all(session)
            .await?;
        let ids = members.iter().map(|m| m.id.as_str());
        let teams = ai_team::Entity::find().filter(ai_team::Column::Id.is_in(ids)).all(session).await?;
        let mut teams: HashMap<String, ai_team::Model> = teams.into_iter().map(|t| (t.id.clone(), t)).collect();
        let by_id =
            members.into_iter().filter_map(|m| teams.remove(&m.id).map(|team| (m.id.clone(), (m, team)))).collect();
        Ok(Teams { by_id })
    }

    /// The team of the ticket: its assignee, or without one the only team there is.
    fn for_ticket(&self, ticket: &ticket::Model) -> Option<(member::Model, ai_team::Model)> {
        match ticket.assignee.as_deref().filter(|id| !id.is_empty()) {
            Some(id) => self.by_id.get(id).cloned(),
            None if self.by_id.len() == 1 => self.by_id.values().next().cloned(),
            None => None,
        }
    }
}

/// The tickets of a release and what stands in the way of each.
///
/// # Errors
/// A database error.
pub async fn see(session: &Session, release: &release::Model) -> Result<Vec<Seen>, DbErr> {
    let rows = rows::tickets_of(session, &release.ticket_id).await?;
    let own = ticket::Entity::find().filter(ticket::Column::Id.is_in(rows.iter().map(|row| row.ticket_id.as_str())));
    let tickets: HashMap<String, ticket::Model> =
        own.all(session).await?.into_iter().map(|ticket| (ticket.id.clone(), ticket)).collect();
    let mentioned: HashSet<String> = tickets.values().flat_map(|ticket| keys_in(&ticket.blocked_by)).collect();
    let open_status = ticket::Column::Status.is_not_in(["done", "wont_do"]);
    let others = ticket::Entity::find()
        .filter(ticket::Column::Id.is_in(mentioned.iter().map(String::as_str)))
        .filter(open_status)
        .all(session)
        .await?;
    let not_done: HashSet<&str> = others.iter().map(|ticket| ticket.id.as_str()).collect();
    let state_of = |key: &str| rows.iter().find(|row| row.ticket_id == key).map(|row| row.state.as_str());
    // one that is in the release counts when its code is; every other one when it is Done
    let is_open = |key: &str| match state_of(key) {
        Some("in") => false,
        None | Some("moved_out") => not_done.contains(key),
        Some(_) => true,
    };
    let teams = Teams::of(session, &release.project_id).await?;
    let mut out = Vec::new();
    for row in &rows {
        let Some(ticket) = tickets.get(&row.ticket_id) else { continue };
        let Ok(place) = place_of(row) else { continue };
        let note = note_of(row);
        let runs = active_runs(session, &row.ticket_id).await?;
        let at_it = match at_it(&runs) {
            AtIt::Nobody if place.state == TicketState::AtWork && ends(session, note.run.as_deref()).await? => {
                AtIt::Works
            }
            at_it => at_it,
        };
        let team = teams.for_ticket(ticket);
        let blockers = keys_in(&ticket.blocked_by);
        let open = blockers.into_iter().filter(|key| *key != ticket.id && is_open(key) && !note.without.contains(key));
        let now = kb_base::time::now_iso();
        out.push(Seen {
            candidate: Candidate {
                key: row.ticket_id.clone(),
                state: place.state,
                at_it,
                rests: place.state == TicketState::AtWork && note.resume_at.as_ref().is_some_and(|at| *at > now),
                held_up: place.state == TicketState::Checking && note.code == "refused" && note.works.is_none(),
                open_blockers: open.collect(),
                cannot: cannot(ticket, team.is_some()),
            },
            attempts: place.attempts,
            team,
            aside: (place.state == TicketState::SetAside && note.accept.is_none()).then(|| Aside {
                code: note.code.clone(),
                text: note.text.clone(),
                missing: note.missing.clone(),
                files: note.files.clone(),
                held: super::joining::shown_and_held(&note).and_then(super::HeldShown::of),
            }),
            said: (note.last_began.clone(), note.asked),
            work_log: ticket.work_log.clone(),
            resume_at: note.resume_at,
            outages: note.outages,
        });
    }
    Ok(out)
}

/// Whether the run that is at work on a ticket is over, and the release has not been told how it ended: only that says
/// whether the ticket comes back, and as which try. One that nobody told is found by the joins.
async fn ends(session: &Session, run_id: Option<&str>) -> Result<bool, DbErr> {
    let Some(run_id) = run_id else { return Ok(false) };
    let run = ai_run::Entity::find_by_id(run_id).one(session).await?;
    Ok(run.is_some_and(|run| RUN_ENDED.contains(&run.state.as_str())))
}

fn at_it(runs: &[ai_run::Model]) -> AtIt {
    if runs.is_empty() {
        AtIt::Nobody
    } else if runs.iter().all(|run| run.state == "needs_input") {
        AtIt::Asks
    } else {
        AtIt::Works
    }
}

/// Why the board does not start work on the ticket, whatever it waits for.
fn cannot(ticket: &ticket::Model, has_team: bool) -> Option<String> {
    let key = &ticket.id;
    match ticket.status.as_str() {
        "done" => Some(format!(
            "{key} is Done on the board, but its code has not joined. Set it back to In progress or move it out, then go on."
        )),
        "wont_do" => Some(format!("{key} will not be done. Open it again or move it out, then go on.")),
        _ if !has_team => Some(format!("{key} has no AI team. Give it to one, then go on.")),
        _ => None,
    }
}

/// Why no more work starts for the team now: the person keeps the rest of a usage window. `None` for a team that has
/// no such windows, and without a reading to go by.
///
/// # Errors
/// A database error.
pub async fn rests(session: &Session, team: &ai_team::Model) -> Result<Option<quota::Rest>, DbErr> {
    let Some(key) = account_of(team) else { return Ok(None) };
    let state = quota::state_or_default(session, &key).await?;
    Ok(quota::rests(&state, kb_base::time::now()))
}

/// How the usage of the teams' accounts stands in the way of a running release.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Budget {
    /// Why no new ticket starts, `None` when one may.
    pub rest: Option<quota::Rest>,
    /// The teams use a Claude account, and the board has no reading of it to go by.
    pub no_reading: bool,
}

/// What the usage limits do to a release: a person keeps the rest of a window only when that holds for every ticket that
/// could start next.
///
/// # Errors
/// A database error.
pub async fn budget(session: &Session, seen: &[Seen]) -> Result<Budget, DbErr> {
    let left = |seen: &&Seen| !matches!(seen.candidate.state, TicketState::In | TicketState::MovedOut);
    let starts = |seen: &&Seen| {
        let candidate = &seen.candidate;
        candidate.comes_back() || (candidate.waits() && candidate.open_blockers.is_empty())
    };
    let mut next: Vec<&Seen> = seen.iter().filter(starts).collect();
    if next.is_empty() {
        next = seen.iter().filter(left).collect();
    }
    let now = kb_base::time::now();
    // each account is read once: two readings of one could disagree about the tickets that share it
    let (accounts, mut all) = each_once(next.iter().map(|t| t.team.as_ref().and_then(|(_, team)| account_of(team))));
    let (mut rest, mut read) = (None, false);
    for key in &accounts {
        let state = quota::state_or_default(session, key).await?;
        let rests = quota::rests(&state, now);
        read |= rests.is_some() || quota::is_fresh(&state, now);
        match rests {
            Some(found) => rest = rest.or(Some(found)),
            None => all = false,
        }
    }
    Ok(Budget { rest: rest.filter(|_| all), no_reading: !accounts.is_empty() && !read })
}

/// The accounts of the tickets, each once and in the order met, and whether every ticket has one.
fn each_once(of_tickets: impl Iterator<Item = Option<String>>) -> (Vec<String>, bool) {
    let (mut accounts, mut all) = (Vec::new(), true);
    for account in of_tickets {
        match account {
            Some(key) if !accounts.contains(&key) => accounts.push(key),
            Some(_) => {}
            None => all = false,
        }
    }
    (accounts, all)
}

/// The key of the Claude account whose windows the team uses, `None` when it uses none.
pub fn account_of(team: &ai_team::Model) -> Option<String> {
    (team.provider == "claude-code" && team.connection != "api_key").then(|| quota::key_for(Some(team), None))
}

/// When a run that hit the usage limit goes on: one to five minutes after the limit is over, so that not everything
/// that waited for it starts in the same second.
pub(super) async fn after_the_limit(run_id: &str) -> Result<String, DbErr> {
    let session = database::session();
    let mut from = kb_base::time::now();
    if let Some(run) = ai_run::Entity::find_by_id(run_id).one(&session).await? {
        let team = ai_team::Entity::find_by_id(run.member_id.as_str()).one(&session).await?;
        let key = quota::key_for(team.as_ref(), Some(&run));
        let held = quota::held(Some(&quota::state_or_default(&session, &key).await?), None);
        from = kb_ai::store::parse_iso(held.as_deref()).map_or(from, |until| until.with_timezone(&chrono::Utc));
    }
    let chance = u64::from_str_radix(&kb_base::time::uuid4_hex()[..8], 16).unwrap_or_default();
    let pause = chrono::Duration::seconds(60 + i64::try_from(chance % 241).unwrap_or_default());
    Ok(kb_base::time::iso(&(from + pause)))
}

/// How often in a row a run may meet an AI service that is away before the release is paused.
pub(super) const MOST_OUTAGES: u32 = 5;
const SERVICE_AWAY: &str = "The AI service was away five times one after the other. Go on when it is back.";

/// A run ended because the AI service was away: no fault of the ticket, so it is no try. The next one waits 1, 2, 4 and
/// then 8 minutes; after [`MOST_OUTAGES`] the release is paused.
pub(super) async fn service_away(ticket_id: &str, run_id: &str) -> Result<(), Error> {
    let session = database::session();
    let Some((release, row)) = kb_board::tickets::releases::open_release_with(&session, ticket_id).await? else {
        return Ok(());
    };
    let outages = note_of(&row).outages + 1;
    if outages >= MOST_OUTAGES {
        super::from_run(ticket_id, run_id, TicketEvent::RunInterrupted, |note| Note { outages: 0, ..note }).await?;
        return pause_because(&release.ticket_id, "team_unwell", SERVICE_AWAY).await;
    }
    let at = kb_base::time::iso(&(kb_base::time::now() + chrono::Duration::minutes(1 << (outages - 1))));
    let note = |note| Note { resume_at: Some(at), outages, ..note };
    super::from_run(ticket_id, run_id, TicketEvent::RunRests, note).await
}

/// Pauses a running release because it cannot go on; `code` and `text` say why. One that does not run stays as it is.
///
/// # Errors
/// An unknown release, or a database error.
pub async fn pause_because(key: &str, code: &str, text: &str) -> Result<(), Error> {
    let mut change = Change::open(key).await?;
    if change.state()? != ReleaseState::Running {
        return Ok(());
    }
    change.fire(ReleaseEvent::TeamGone, Some(Why::new(code, "", text)))?;
    change.save().await
}

/// Pauses the release of a ticket whose run found its CLI signed out.
pub(super) async fn pause_signed_out(ticket_id: &str, run_id: &str) -> Result<(), Error> {
    let session = database::session();
    let Some((release, _)) = kb_board::tickets::releases::open_release_with(&session, ticket_id).await? else {
        return Ok(());
    };
    let (mut name, mut team) = ("AI".to_string(), None);
    if let Some(run) = ai_run::Entity::find_by_id(run_id).one(&session).await? {
        if let Some(member) = member::Entity::find_by_id(run.member_id.as_str()).one(&session).await? {
            name = member.name;
        }
        team = ai_team::Entity::find_by_id(run.member_id.as_str()).one(&session).await?;
    }
    pause_because(&release.ticket_id, "team_unwell", &signed_out(&name, team.as_ref())).await
}

/// Why a release that was paused because a team was removed cannot go on yet: a ticket of it still has none.
pub(super) async fn still_gone(session: &Session, release: &release::Model) -> Result<Option<String>, DbErr> {
    let Some(why) = rows::why_of(release).filter(|why| why.code == "team") else { return Ok(None) };
    let over = [TicketState::In, TicketState::MovedOut];
    let without =
        see(session, release).await?.iter().any(|seen| seen.team.is_none() && !over.contains(&seen.candidate.state));
    // "The Frontend team is not there any more. …": the name is kept in that sentence only
    let team = why.text.split(" is not there any more").next().unwrap_or_default().replacen("The ", "the ", 1);
    Ok(without.then(|| format!("Couldn't go on: {team} is still not there. Nothing was changed.")))
}

/// Notes that the ticket's team is asked what it does differently.
///
/// # Errors
/// The ticket is not in this release any more, or a database error.
pub async fn asks_what_is_different(key: &str, ticket_id: &str) -> Result<(), Error> {
    let mut change = Change::open(key).await?;
    change.note(ticket_id, false, |note| note.asked = true)?;
    change.save().await
}

/// Sets a ticket aside that did not say what it does differently.
///
/// # Errors
/// The ticket is not at that point any more, or a database error.
pub async fn said_nothing(key: &str, ticket_id: &str) -> Result<(), Error> {
    let mut change = Change::open(key).await?;
    let before = change.row(ticket_id).map(note_of).unwrap_or_default();
    let note = Note { missing: before.missing, files: before.files, text: before.text, ..Note::code("no_note") };
    change.move_ticket(ticket_id, TicketEvent::SaidNothing, note)?;
    change.save().await
}

/// Gives a ticket one try more, also after it was moved out; the run is told `why` it was set aside.
///
/// # Errors
/// A release or a ticket that is not at that point, a ticket that cannot be in this release any more, or a database
/// error.
pub async fn try_once_more(key: &str, ticket_id: &str, why: &Aside) -> Result<(), Error> {
    let mut change = change_of(key, ticket_id).await?;
    let code = if why.code == "no_note" { "missing" } else { why.code.as_str() };
    let note =
        Note { text: why.text.clone(), missing: why.missing.clone(), files: why.files.clone(), ..Note::code(code) };
    let note = if code == "missing" && why.missing.is_empty() { Note::default() } else { note };
    change.move_ticket(ticket_id, TicketEvent::TryOnce, note)?;
    at_work_again(&mut change)?;
    if change.state()? != ReleaseState::Running {
        return refuse("The release is not running.");
    }
    change.save().await?;
    compare(key, ticket_id).await
}

/// Puts a ticket that was moved out back where it was set aside, so that it can be accepted. One that is set aside stays
/// so.
///
/// # Errors
/// As [`try_once_more`].
pub async fn put_back(key: &str, ticket_id: &str, why: &Aside) -> Result<(), Error> {
    let mut change = change_of(key, ticket_id).await?;
    if change.row(ticket_id).is_some_and(|row| row.state == TicketState::MovedOut.name()) {
        let note = Note {
            text: why.text.clone(),
            missing: why.missing.clone(),
            files: why.files.clone(),
            ..Note::code(&why.code)
        };
        change.move_ticket(ticket_id, TicketEvent::PutBack, note)?;
        at_work_again(&mut change)?;
        change.save().await?;
        compare(key, ticket_id).await?;
    }
    Ok(())
}

/// A release that got ready while the answer about one of its tickets was on its way is running again.
fn at_work_again(change: &mut Change) -> Result<(), Error> {
    if change.state()? == ReleaseState::Ready {
        change.fire(ReleaseEvent::TicketAdded, None)?;
    }
    Ok(())
}

/// The release for a change to a ticket that is or was in it.
async fn change_of(key: &str, ticket_id: &str) -> Result<Change, Error> {
    let change = Change::open(key).await?;
    let ticket = change.session.read_for_edit::<ticket::Entity, _>(ticket_id.to_string()).await?;
    let Some(ticket) = ticket else { return Err(Error::NotFound(format!("Ticket {ticket_id} not found"))) };
    if change.row(ticket_id).is_some_and(|row| row.state == TicketState::MovedOut.name()) {
        may_be_in(&change, &ticket).await?;
    }
    Ok(change)
}

async fn compare(key: &str, ticket_id: &str) -> Result<(), Error> {
    let session = database::session();
    if let Some(release) = release::Entity::find_by_id(key).one(&session).await? {
        rows::compare_with(&session, &[ticket_id.to_string()], &release.branch).await?;
    }
    Ok(())
}

/// Lets the tickets that are left start although what they wait for is still open: `without` has each ticket and those
/// blockers.
///
/// # Errors
/// An unknown release, or a database error.
pub async fn start_without(key: &str, without: &[(String, Vec<String>)]) -> Result<(), Error> {
    let mut change = Change::open(key).await?;
    for (ticket_id, blockers) in without {
        let left = [TicketState::Waiting.name(), TicketState::AtWork.name()];
        if change.row(ticket_id).is_some_and(|row| left.contains(&row.state.as_str())) {
            change.note(ticket_id, true, |note| note.goes_without(blockers))?;
        }
    }
    change.save().await
}

/// Whether the ticket of a run that the driver queued is still in an open release, so that the run may start.
///
/// # Errors
/// A database error.
pub async fn still_wanted(session: &Session, run: &ai_run::Model) -> Result<bool, DbErr> {
    let Some(ticket_id) = run.ticket_id.as_deref().filter(|_| [STARTS, ASKS].contains(&run.trigger.as_str())) else {
        return Ok(true);
    };
    let found = kb_board::tickets::releases::open_release_with(session, ticket_id).await?;
    let over = [TicketState::In.name(), TicketState::SetAside.name()];
    Ok(found.is_some_and(|(_, row): (_, release_ticket::Model)| !over.contains(&row.state.as_str())))
}

/// What the ticket still waits for when a person starts it by hand: they were asked, and it joins without those too.
///
/// # Errors
/// A database error.
pub(super) async fn started_without(session: &Session, ticket_id: &str, run_id: &str) -> Result<Vec<String>, DbErr> {
    let run = ai_run::Entity::find_by_id(run_id).one(session).await?;
    if run.is_none_or(|run| [STARTS, ASKS].contains(&run.trigger.as_str())) {
        return Ok(Vec::new());
    }
    let found = kb_board::tickets::releases::open_release_with(session, ticket_id).await?;
    let Some((release, _)) = found else { return Ok(Vec::new()) };
    let seen = see(session, &release).await?;
    let mine = seen.into_iter().find(|ticket| ticket.candidate.key == ticket_id);
    Ok(mine.map(|ticket| ticket.candidate.open_blockers).unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::super::states::{Place, next_ticket};
    use super::*;

    fn ticket(key: &str, state: TicketState, waits_for: &[&str]) -> Candidate {
        Candidate {
            key: key.into(),
            state,
            at_it: AtIt::Nobody,
            rests: false,
            held_up: false,
            open_blockers: waits_for.iter().map(ToString::to_string).collect(),
            cannot: None,
        }
    }

    use TicketState as S;

    #[test]
    fn the_first_ticket_that_waits_for_nothing_starts_and_only_as_many_as_may() {
        let mut list = vec![
            ticket("205", S::In, &[]),
            ticket("207", S::Waiting, &["300"]),
            ticket("208", S::Waiting, &[]),
            ticket("209", S::Waiting, &[]),
            ticket("210", S::Waiting, &[]),
        ];
        assert_eq!(next(&list, 1).start, ["208"]);
        assert_eq!(next(&list, 2).start, ["208", "209"]);
        list[2].at_it = AtIt::Works;
        assert_eq!((next(&list, 1), next(&list, 2).start), (Next::default(), vec!["209".to_string()]));
        // one question does not stop the night
        list[2].at_it = AtIt::Asks;
        assert_eq!(next(&list, 1).start, ["209"]);
        // one that is checked, or that rests until the limit is over, keeps its place
        list[2] = ticket("208", S::Checking, &[]);
        assert_eq!(next(&list, 1), Next::default());
        list[2].held_up = true;
        assert_eq!(next(&list, 1).start, ["209"]);
        list[2] = Candidate { rests: true, ..ticket("208", S::AtWork, &[]) };
        assert_eq!(next(&list, 1), Next::default());
        // one that was sent back goes before a new one, wherever it stands
        list[2] = ticket("208", S::Waiting, &[]);
        list[4] = ticket("210", S::AtWork, &[]);
        assert_eq!(next(&list, 1).start, ["210"]);
        // unless it got a blocker meanwhile
        list[4].open_blockers = vec!["208".into()];
        assert_eq!(next(&list, 1).start, ["208"]);
        let alone = [ticket("208", S::SetAside, &[]), ticket("210", S::AtWork, &["208"])];
        assert_eq!(next(&alone, 1).blocked, ["210"]);
    }

    #[test]
    fn a_release_in_which_nothing_can_go_on_says_why() {
        let mut list = vec![
            ticket("211", S::SetAside, &[]),
            ticket("207", S::Waiting, &["211", "300"]),
            ticket("208", S::Waiting, &["207"]),
        ];
        let blocked = next(&list, 1);
        assert_eq!(blocked, Next { blocked: vec!["207".into(), "208".into()], ..Next::default() });
        assert_eq!(roots(&list, &blocked.blocked), ["211", "300"]);
        list.push(Candidate { cannot: Some("no team".into()), ..ticket("209", S::Waiting, &[]) });
        assert_eq!(next(&list, 1), Next { stuck: vec!["209".into()], ..Next::default() });
        list[3] = ticket("209", S::Checking, &[]);
        assert_eq!(next(&list, 1), Next::default());
        let circle = [ticket("1", S::Waiting, &["2"]), ticket("2", S::Waiting, &["1"])];
        assert_eq!(roots(&circle, &next(&circle, 1).blocked), ["1", "2"]);
        // nothing waits: a set-aside ticket alone blocks nobody
        assert_eq!(next(&list[..1], 1), Next::default());
    }

    /// A small generator, so that a failing order can be run again by its number.
    struct Chance(u64);

    impl Chance {
        fn below(&mut self, n: usize) -> usize {
            self.0 = self.0.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
            usize::try_from(self.0 >> 33).unwrap_or_default() % n
        }
    }

    #[test]
    fn in_a_thousand_random_orders_nothing_starts_too_early_or_too_often() {
        for seed in 0..1000 {
            let mut chance = Chance(seed);
            let count = 2 + chance.below(6);
            let most = 1 + chance.below(2);
            let mut blockers: Vec<Vec<usize>> =
                (0..count).map(|n| (0..n).filter(|_| chance.below(3) == 0).collect()).collect();
            let mut places = vec![Place { state: S::Waiting, attempts: 0 }; count];
            let mut at_it = vec![AtIt::Nobody; count];
            // the starts since the owner's last answer
            let mut starts = vec![0; count];
            for step in 0..400 {
                let list: Vec<Candidate> = (0..count)
                    .map(|n| Candidate {
                        at_it: at_it[n],
                        open_blockers: blockers[n]
                            .iter()
                            .filter(|b| places[**b].state != S::In)
                            .map(ToString::to_string)
                            .collect(),
                        ..ticket(&n.to_string(), places[n].state, &[])
                    })
                    .collect();
                let now = next(&list, most);
                for key in &now.start {
                    let n: usize = key.parse().expect("a number");
                    let early = blockers[n].iter().any(|b| places[*b].state != S::In);
                    assert!(!early, "order {seed}, step {step}: {n} started before its blockers");
                    places[n] = next_ticket(places[n], TicketEvent::RunStarted).expect("it can start");
                    at_it[n] = AtIt::Works;
                    starts[n] += 1;
                    assert!(starts[n] <= MOST_ATTEMPTS, "order {seed}, step {step}: {n} was tried too often");
                }
                let busy = (0..count).filter(|n| at_it[*n] == AtIt::Works || places[*n].state == S::Checking).count();
                assert!(busy <= most, "order {seed}, step {step}: {busy} at a time");
                // then one thing happens to one ticket; now and then somebody adds a blocker, wherever it stands
                let n = chance.below(count);
                if n > 0 && chance.below(20) == 0 {
                    blockers[n].push(chance.below(n));
                }
                let event = match (places[n].state, at_it[n], chance.below(4)) {
                    (S::AtWork, AtIt::Works, 0) => {
                        at_it[n] = AtIt::Asks;
                        continue;
                    }
                    (S::AtWork, AtIt::Works, 1) => TicketEvent::RunFailed,
                    (S::AtWork, AtIt::Works, _) => TicketEvent::RunEndedWell,
                    (S::AtWork, AtIt::Asks, 0) if busy < most => {
                        at_it[n] = AtIt::Works;
                        continue;
                    }
                    (S::Checking, _, 0) => TicketEvent::SentBack,
                    (S::Checking, _, _) => TicketEvent::Joined,
                    (S::SetAside, _, 0) => {
                        starts[n] = MOST_ATTEMPTS - 1;
                        TicketEvent::TryOnce
                    }
                    _ => continue,
                };
                at_it[n] = AtIt::Nobody;
                places[n] = next_ticket(places[n], event).expect("the table has it");
            }
        }
    }

    #[test]
    fn a_team_is_named_once_as_a_team() {
        assert_eq!(the_team("Frontend"), "The Frontend team");
        assert_eq!(the_team("Frontend team "), "The Frontend team");
    }

    #[test]
    fn the_budget_reads_each_account_once() {
        let of = |names: &[Option<&str>]| each_once(names.iter().map(|name| name.map(str::to_string)));
        assert_eq!(of(&[Some("a"), Some("b"), Some("a")]), (vec!["a".to_string(), "b".to_string()], true));
        assert_eq!(of(&[Some("a"), None, Some("a")]), (vec!["a".to_string()], false));
    }
}
