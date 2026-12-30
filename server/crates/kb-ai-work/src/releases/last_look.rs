//! The last look at a release (issue #499): what the board does with a ready one by itself (bring the base branch in,
//! run the checks, ask for one last pass over the whole app), the six lines before Go, and what the owner answers.
//!
//! Everything it remembers is one JSON value on the release row ([`LastLook`]). The driver in `kb-ai-run` calls
//! [`tick`] and queues the run it asks for; [`super::go`] sends the release once every line is ticked.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::path::Path;
use std::sync::{Arc, LazyLock, Mutex, PoisonError};

use kb_board::tickets::{self as board_tickets, CreatedOnce, NewTicket};
use kb_db::entities::{ai_run, ai_team, ai_worktree, release, release_ticket, review_finding, ticket};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter, QueryOrder};
use kb_db::{Session, database};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::rows::{self, Change};
use super::states::{ReleaseState, TicketState};
use super::{Asker, Error, RunEnd, add, driving, for_change, git, release_row};
use crate::checks::{self, Verdict};
use crate::timeline::ACTIVE;
use crate::worktrees::Fine;

/// What starts the run that tries the whole release (`ai_run.trigger`).
pub const STARTS_PASS: &str = "last_pass";
/// The most last passes that may find a bug between two decisions of the owner.
const MOST_BUG_PASSES: u32 = 2;
/// How a comment on the release ticket begins that holds its release notes.
const NOTES_HEAD: &str = "release notes";
/// Why a pass stopped after the AI service was away too often.
const AWAY: &str = "The AI service was away five times one after the other.";

/// How long the last pass waits after the AI service was away `outages` times one after the other (1 for the first):
/// 1, 2, 4 and then 8 minutes, as a ticket's run waits. `None` when it has been away too often to try by itself.
fn away_wait(outages: u32) -> Option<chrono::Duration> {
    (outages < driving::MOST_OUTAGES).then(|| chrono::Duration::minutes(1 << outages.saturating_sub(1)))
}
/// The folder in the release's folder where the pass keeps its screenshots until they are on the tickets.
const SHOTS: &str = "last-look-shots";

/// Everything the board remembers of the last look at one release.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct LastLook {
    /// The newest pass over the whole app.
    pub pass: Option<Pass>,
    /// Passes that found a bug since the owner last decided something.
    pub bug_passes: u32,
    /// The bugs the owner is asked about; empty while there is no question.
    pub ask: Vec<Bug>,
    /// The bugs the owner left for the next release.
    pub left: Vec<Left>,
    /// The pictures the owner has opened or confirmed, by their address and by what is in them.
    pub opened: BTreeSet<String>,
    /// The commit that brought the base branch in last.
    pub brought: Option<String>,
    /// The ticket that was made for a conflict with the base branch.
    pub conflict: Option<String>,
    /// The two commits that were tried last and clash.
    pub clashed: Option<Clash>,
    /// Why the base branch could not be brought in.
    pub blocked: Option<String>,
    /// The tickets made for an open line, by the line's key.
    pub fixes: BTreeMap<String, String>,
    /// The ticket made for each `must fix` finding, by the finding's id.
    pub found: BTreeMap<String, String>,
    /// Who pressed Go last.
    pub sent: Option<Sent>,
    /// Why the last Go did not work.
    pub failed: Option<Failed>,
    /// The pull request that was closed without merging.
    pub closed_pr: Option<i32>,
    /// The checks of the pull request that fail.
    pub ci: Vec<String>,
    /// When the owner first opened the picture of a ticket, by the ticket's key.
    pub shown: BTreeMap<String, String>,
    /// The ticket of the note "First part is ready to look at"; `None` until it is sent.
    pub first_part: Option<String>,
    /// The files the last Go was held back for, while a person can still call them fine.
    pub held: Option<HeldBack>,
    /// The files a person called fine at Go, with what they held then.
    pub fine: Vec<Fine>,
    /// What the owner answered each time they were asked about bugs.
    pub decided: Vec<Decided>,
}

/// Two commits that git could not merge.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Clash {
    /// The release branch's.
    pub release: String,
    /// The base branch's.
    pub base: String,
}

/// One answer to "Two last runs found bugs. What now?".
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Decided {
    /// When it was given.
    pub at: String,
    /// The button that was pressed, in its words.
    pub answer: String,
}

impl LastLook {
    /// The answers about bugs, each `{id, question, answer, ticket}` like an answered question.
    pub(super) fn answered_bugs(&self) -> impl Iterator<Item = Value> {
        self.decided.iter().map(|one| {
            let id = format!("bugs:{}", one.at);
            json!({"id": id, "question": "Two last runs found bugs. What now?", "answer": one.answer, "ticket": null})
        })
    }

    /// Whether a pass is not over: at work, waiting to start, or resting until it can go on.
    pub(super) fn looking(&self) -> bool {
        self.pass.as_ref().is_some_and(|pass| matches!(pass.state, PassState::Running | PassState::Rests))
    }
}

/// The files a Go was held back for.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct HeldBack {
    /// The sentence that named them to the person.
    pub said: String,
    /// The files as they were when the sentence was said.
    pub files: Vec<Fine>,
}

/// How far a pass is.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum PassState {
    #[default]
    Running,
    Done,
    Failed,
    /// The usage limit, or an AI service that was away: it goes on by itself.
    Rests,
}

/// One last pass over the whole app.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Pass {
    /// The run that does it; empty when it could not be queued.
    pub run_id: String,
    pub state: PassState,
    /// When it was asked for: what it records counts from here.
    pub at: String,
    /// The tickets that were in when it began.
    pub tickets: BTreeSet<String>,
    /// The commit the release branch was on when it began; empty when the branch was gone.
    pub head: String,
    /// The commit it was on when the pass was over; empty while it runs.
    pub ended: String,
    /// When it goes on, while it rests.
    pub resume_at: Option<String>,
    /// Why it did not finish.
    pub why: String,
    /// How often one after the other the AI service was away; it rests after each time, a few times at most.
    pub outages: u32,
    /// What it found.
    pub bugs: Vec<Bug>,
}

/// A bug that is left for the next release.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Left {
    pub title: String,
    /// The ticket that was made for it: with that ticket in the release, the bug is not left.
    pub ticket: Option<String>,
    /// The test case that recorded it, as [`Bug::case`]: a later pass may word its title anew.
    pub case: String,
}

/// A bug the pass found.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Bug {
    pub title: String,
    /// How to see it, as Markdown.
    pub steps: String,
    /// Where it was recorded: the ticket and the test case.
    pub case: String,
    /// The ticket of the release that was made for it.
    pub ticket: Option<String>,
}

/// Who pressed Go, and when.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Sent {
    pub by: String,
    pub at: String,
    /// That press merged the release itself, so it went out with it and not later with a pull request.
    pub merged: bool,
}

/// Why a Go did not work.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct Failed {
    /// push_failed | pr_failed | merge_failed | dirty
    pub kind: String,
    /// The words of git or gh, or the files.
    pub detail: String,
}

/// What the stored value says; an empty one when there is none.
pub(crate) fn of(row: &release::Model) -> LastLook {
    row.last_look.as_deref().and_then(|text| serde_json::from_str(text).ok()).unwrap_or_default()
}

/// The lock that keeps the looks at one release apart: a tick, a Go and an answer of the owner.
pub(super) fn turn(key: &str) -> Arc<tokio::sync::Mutex<()>> {
    static TURNS: LazyLock<Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>> = LazyLock::new(Default::default);
    let mut turns = TURNS.lock().unwrap_or_else(PoisonError::into_inner);
    turns.entry(key.to_string()).or_default().clone()
}

/// Changes the stored value in one transaction and tells the open windows when it differs.
pub(super) async fn change(key: &str, with: impl FnOnce(&mut LastLook)) -> Result<(), Error> {
    let mut change = Change::open(key).await?;
    let mut look = of(&change.release);
    with(&mut look);
    change.look(&look);
    change.save().await
}

/// The releases the driver has a last look at: ready and handed over ones, and those whose pass is still going on.
///
/// # Errors
/// A database error.
pub async fn to_look_at(session: &Session) -> Result<Vec<String>, Error> {
    let states = [ReleaseState::Ready, ReleaseState::HandedOver, ReleaseState::Running, ReleaseState::Paused];
    let found = release::Entity::find()
        .filter(release::Column::State.is_in(states.map(ReleaseState::name)))
        .all(session)
        .await?;
    let going = |row: &release::Model| {
        matches!(row.state.as_str(), "ready" | "handed_over")
            || row.pr_number.is_some()
            || of(row).pass.is_some_and(|pass| pass.state == PassState::Running)
    };
    Ok(found.into_iter().filter(going).map(|row| row.ticket_id).collect())
}

/// The keys of the tickets that are in the release, in the order they joined.
pub(super) fn joined(rows: &[release_ticket::Model]) -> Vec<String> {
    let mut in_it: Vec<&release_ticket::Model> =
        rows.iter().filter(|row| row.state == TicketState::In.name()).collect();
    in_it.sort_by(|one, other| one.joined_at.cmp(&other.joined_at).then(one.position.cmp(&other.position)));
    in_it.into_iter().map(|row| row.ticket_id.clone()).collect()
}

/// The release's folder and the commit it is on; `None` when the folder or the branch is gone.
pub(super) async fn standing(
    session: &Session,
    release: &release::Model,
) -> Result<Option<(String, String, String)>, Error> {
    // the row, not the folder: a folder somebody removed says nothing about the branch
    let row = ai_worktree::Entity::find_by_id(release.ticket_id.as_str()).one(session).await?;
    let Some(tree) = row else { return Ok(None) };
    let Some(tip) = git::tip(&tree.repo, &release.branch).await.map_err(other)? else { return Ok(None) };
    Ok(Some((tree.path, tree.repo, tip)))
}

pub(super) fn other(err: crate::worktrees::Error) -> Error {
    Error::Other(kb_base::secrets::redact(&err.to_string()))
}

/// One look at a release by the board itself. Returns the instruction of the pass that is to be queued now.
///
/// # Errors
/// An unknown release, git that cannot be asked, or a database error.
pub async fn tick(key: &str) -> Result<Option<String>, Error> {
    let turn = turn(key);
    // a Go or an answer of the owner is at work on this release: it is looked at next time, and no other one waits
    let Ok(_one) = turn.try_lock() else { return Ok(None) };
    let session = database::session();
    let release = release_row(&session, key).await?;
    let state = rows::release_state(&release)?;
    if release.pr_number.is_some() {
        super::go::watch_apart(release.clone());
    }
    if state == ReleaseState::HandedOver {
        return Ok(None);
    }
    let look = of(&release);
    if look.pass.as_ref().is_some_and(|pass| pass.state == PassState::Running) {
        Box::pin(finish(&session, &release, &look)).await?;
        return Ok(None);
    }
    if state != ReleaseState::Ready {
        return Ok(None);
    }
    let Some((folder, repo, head)) = standing(&session, &release).await? else { return Ok(None) };
    git::folder_back(&repo, &folder, &release.branch).await.map_err(other)?;
    // what a ticket brought is gone from the branch: nothing is tried or brought in until it is back
    if super::joining::lost_code(&session, &release).await?.is_some() {
        return Ok(None);
    }
    if git::behind(&repo, &head, &release.base_branch).await.map_err(other)? > 0 {
        set_outputs_aside(&session, key).await?;
        Box::pin(bring_in(&release, &look, &folder, false)).await?;
        return Ok(None);
    }
    // the base branch is in: a conflict there was is over
    if look.conflict.is_some() || look.blocked.is_some() {
        change(key, |look| {
            look.conflict = None;
            look.blocked = None;
        })
        .await?;
    }
    match checks::verdict(&session, key, &head).await.map_err(|err| Error::Other(err.to_string()))? {
        Verdict::Passed => {}
        Verdict::Unknown => {
            set_outputs_aside(&session, key).await?;
            if let Err(err) = Box::pin(checks::start(key, super::joining::BOARD)).await {
                tracing::warn!(target: "kanban.ai.releases", "The checks of release {key} did not start: {err}");
            }
            return Ok(None);
        }
        _ => return Ok(None),
    }
    if !look.ask.is_empty() {
        return Ok(None);
    }
    let rows = rows::tickets_of(&session, key).await?;
    let keys = joined(&rows);
    let now: BTreeSet<String> = keys.iter().cloned().collect();
    let due = match &look.pass {
        None => true,
        Some(pass) if pass.state == PassState::Rests => {
            let after = pass.resume_at.as_deref().and_then(|at| kb_ai::store::parse_iso(Some(at)));
            after.is_none_or(|at| at.with_timezone(&chrono::Utc) <= kb_base::time::now())
        }
        Some(pass) => !now.is_subset(&pass.tickets),
    };
    let left: Vec<String> = left_bugs(&look, &rows).into_iter().map(|one| one.title).collect();
    Ok((due && !keys.is_empty()).then(|| instruction(&release, &keys, &left)))
}

/// What a run left in the release's folder goes where its outputs go, as before a join: a file that is in no commit
/// would stop the checks and the merge of the base branch.
async fn set_outputs_aside(session: &Session, key: &str) -> Result<(), Error> {
    let Some(tree) = rows::folder(session, key).await? else { return Ok(()) };
    crate::worktrees::set_aside(&tree).await.map_err(other)
}

/// The bugs that are not to be built: what the owner answered "Leave them" to, and those of the newest pass whose
/// ticket was taken out of the release. A bug whose ticket is in the release again is not left any more.
fn left_bugs(look: &LastLook, rows: &[release_ticket::Model]) -> Vec<Left> {
    let out = TicketState::MovedOut.name();
    let in_release = |id: &String| rows.iter().any(|row| &row.ticket_id == id && row.state != out);
    let found = look.pass.iter().flat_map(|pass| &pass.bugs).filter(|bug| bug.ticket.is_some());
    let found = found.map(|bug| Left { title: bug.title.clone(), ticket: bug.ticket.clone(), case: bug.case.clone() });
    let mut left = look.left.clone();
    also_left(&mut left, found.collect());
    left.retain(|one| !one.ticket.as_ref().is_some_and(in_release));
    left
}

/// Adds `more` to the bugs left before. One bug is kept once, with its newest ticket.
fn also_left(left: &mut Vec<Left>, more: Vec<Left>) {
    for one in more {
        left.retain(|old| !is_same(old, &one.title, &one.case));
        left.push(one);
    }
}

/// The same bug: by its title, or by the case that recorded it.
fn is_same(one: &Left, title: &str, case: &str) -> bool {
    one.title == title || (!case.is_empty() && one.case == case)
}

fn is_left(left: &[Left], bug: &Bug) -> bool {
    left.iter().any(|one| is_same(one, &bug.title, &bug.case))
}

/// What the run of the last pass is told.
fn instruction(release: &release::Model, keys: &[String], left: &[String]) -> String {
    let (key, version, branch) = (&release.ticket_id, &release.version, &release.branch);
    let tickets = keys.join(", ");
    let known = if left.is_empty() {
        String::new()
    } else {
        let known = left.join("; ");
        format!(
            "\n- These are known and left for the next release, do not record them again or retitle their cases: {known}."
        )
    };
    format!(
        "This is the last look at release {version} ({key}) before it goes out. Your folder holds branch {branch} with \
         every ticket of the release in it: {tickets}. Try the whole app the way the owner will use it: have QA and the \
         User tester test it, and have a writer draft the release notes.\n\
         - For every thing you try, add a test case on {key}, with status pass or fail. A failed one is a bug the owner \
         decides about from its title alone: the title says what goes wrong and where (\"Saving a note on the Notes \
         page loses its last line\"), never what should happen, so give a case that fails such a title even when it had \
         another before. It says in its description the steps to see the bug and in expected_result what should happen. \
         When a case of an earlier last look is there already, update it instead of adding another.\n\
         - For each of these tickets ({tickets}), add one test case titled \"Last look\" on that ticket, with one \
         screenshot of it working as its proof, `![what it shows](path)`. Save the screenshots under {SHOTS}/ in your \
         folder.\n\
         - Write the release notes as a comment on {key} whose first line is \"Release notes\".\n\
         - Change no file that git tracks, commit nothing and push nothing. Do not fix what you find.{known}"
    )
}

/// Notes the pass that is about to be queued, so that what it records counts for it.
///
/// # Errors
/// An unknown release, or a database error.
pub async fn pass_starts(key: &str) -> Result<(), Error> {
    let session = database::session();
    let rows = rows::tickets_of(&session, key).await?;
    let keys = joined(&rows);
    let at = kb_base::time::now_iso();
    let release = release_row(&session, key).await?;
    let head = standing(&session, &release).await?.map(|(_, _, head)| head).unwrap_or_default();
    change(key, |look| {
        // kept, because the new pass forgets which ticket was made for which bug
        look.left = left_bugs(look, &rows);
        let resting = look.pass.as_ref().filter(|pass| pass.state == PassState::Rests);
        let outages = resting.map_or(0, |pass| pass.outages);
        look.pass = Some(Pass { at, tickets: keys.into_iter().collect(), head, outages, ..Pass::default() });
    })
    .await
}

/// Notes the run of the pass, or why none could be queued.
///
/// # Errors
/// An unknown release, or a database error.
pub async fn pass_queued(key: &str, run: Result<String, String>) -> Result<(), Error> {
    change(key, |look| {
        let Some(pass) = &mut look.pass else { return };
        match run {
            Ok(run_id) => pass.run_id = run_id,
            Err(why) => {
                pass.state = PassState::Failed;
                pass.why = why;
            }
        }
    })
    .await
}

/// Takes what a pass that has ended found.
async fn finish(session: &Session, release: &release::Model, look: &LastLook) -> Result<(), Error> {
    let key = release.ticket_id.clone();
    let Some(pass) = look.pass.clone() else { return Ok(()) };
    let run = ai_run::Entity::find_by_id(pass.run_id.as_str()).one(session).await?;
    let Some(run) = run else {
        // queued in a moment, or the board stopped between the note and the queue
        let asked = kb_ai::store::parse_iso(Some(&pass.at));
        let lost = asked.is_none_or(|at| kb_base::time::now().signed_duration_since(at).num_seconds() > 60);
        return if lost { change(&key, |look| look.pass = None).await } else { Ok(()) };
    };
    if ACTIVE.contains(&run.state.as_str()) {
        return Ok(());
    }
    let ended = RunEnd::of(&run);
    Box::pin(drop_shots(session, &key)).await?;
    let rest = |resume_at: String| {
        move |look: &mut LastLook| {
            if let Some(pass) = &mut look.pass {
                pass.state = PassState::Rests;
                pass.resume_at = Some(resume_at);
                pass.outages = 0;
            }
        }
    };
    let stop = |why: String| {
        move |look: &mut LastLook| {
            if let Some(pass) = &mut look.pass {
                pass.state = PassState::Failed;
                pass.why = why;
            }
        }
    };
    // one note for every way the run ended: in a build without optimisation each `change` future written out here
    // would have its own room in this frame, and the frames down to the save of a ticket fill a worker's stack
    let note: Box<dyn FnOnce(&mut LastLook) + Send> = match ended {
        RunEnd::Well => return Box::pin(found(session, release, look, &pass)).await,
        RunEnd::Limit => Box::new(rest(driving::after_the_limit(&run.id).await?)),
        RunEnd::Away => {
            let outages = pass.outages + 1;
            match away_wait(outages) {
                None => Box::new(stop(AWAY.into())),
                Some(wait) => {
                    let rest = rest(kb_base::time::iso(&(kb_base::time::now() + wait)));
                    Box::new(move |look: &mut LastLook| {
                        rest(look);
                        if let Some(pass) = &mut look.pass {
                            pass.outages = outages;
                        }
                    })
                }
            }
        }
        RunEnd::Closed => Box::new(|look: &mut LastLook| look.pass = None),
        RunEnd::Failed(why) => Box::new(stop(kb_base::secrets::redact(&why))),
        RunEnd::SignedOut => Box::new(stop("The AI is signed out.".into())),
        RunEnd::Cancelled(by) => Box::new(stop(format!("{by} stopped it."))),
        RunEnd::Asked => Box::new(stop(String::new())),
    };
    change(&key, note).await
}

/// The folder the pass kept its screenshots in goes, so that it does not stand in the way of a later merge.
async fn drop_shots(session: &Session, key: &str) -> Result<(), Error> {
    let Some(tree) = rows::folder(session, key).await? else { return Ok(()) };
    let tracked = crate::worktrees::git_try(&tree.path, &["ls-files", "--", SHOTS]).await.map_err(other)?;
    if tracked.returncode != 0 || !tracked.stdout.trim().is_empty() {
        return Ok(());
    }
    let folder = Path::new(&tree.path).join(SHOTS);
    if let Err(err) = tokio::fs::remove_dir_all(&folder).await {
        if err.kind() != std::io::ErrorKind::NotFound {
            tracing::warn!(target: "kanban.ai.releases", "The screenshots of release {key} stay: {err}");
        }
    }
    Ok(())
}

/// The test cases of a ticket, as they are stored.
fn cases_of(ticket: &ticket::Model) -> Vec<Value> {
    serde_json::from_str(&ticket.test_cases).unwrap_or_default()
}

/// Whether the text `at` names a moment that is not before `since`.
fn since(at: &str, since: &str) -> bool {
    match (kb_ai::store::parse_iso(Some(at)), kb_ai::store::parse_iso(Some(since))) {
        (Some(at), Some(since)) => at >= since,
        _ => false,
    }
}

/// The failed cases the pass recorded, on the release ticket or on a ticket of the release.
async fn bugs_of(session: &Session, key: &str, pass: &Pass) -> Result<Vec<Bug>, Error> {
    let mut bugs = Vec::new();
    let keys = std::iter::once(key).chain(pass.tickets.iter().map(String::as_str));
    for id in keys {
        let Some(ticket) = ticket::Entity::find_by_id(id).one(session).await? else { continue };
        for case in cases_of(&ticket) {
            let text = |name: &str| case[name].as_str().unwrap_or_default().to_string();
            if case["status"] != "fail" || !since(&text("updated_at"), &pass.at) {
                continue;
            }
            let mut steps = text("description");
            for (head, name) in [("Expected", "expected_result"), ("Seen", "proof")] {
                let part = text(name);
                if !part.trim().is_empty() {
                    steps.push_str(&format!("\n\n{head}:\n\n{part}"));
                }
            }
            bugs.push(Bug {
                title: text("title"),
                steps: steps.trim().to_string(),
                case: format!("{id} {}", text("code")),
                ticket: None,
            });
        }
    }
    Ok(bugs)
}

/// What follows a pass that ended well: the pictures, and what it found.
async fn found(session: &Session, release: &release::Model, look: &LastLook, pass: &Pass) -> Result<(), Error> {
    let key = &release.ticket_id;
    let ended = standing(session, release).await?.map(|(_, _, head)| head).unwrap_or_default();
    let mut bugs = Box::pin(bugs_of(session, key, pass)).await?;
    bugs.retain(|bug| !is_left(&look.left, bug));
    if bugs.is_empty() {
        return change(key, |look| {
            if let Some(pass) = &mut look.pass {
                pass.state = PassState::Done;
                pass.ended = ended;
                pass.bugs.clear();
            }
        })
        .await;
    }
    let bug_passes = look.bug_passes + 1;
    let asks = bug_passes >= MOST_BUG_PASSES;
    if !asks {
        for bug in &mut bugs {
            let request = format!("{key}:pass:{}:{}", pass.run_id, bug.case);
            bug.ticket = Some(Box::pin(make(session, release, &bug.title, &bug.steps, &request, true)).await?);
        }
    }
    change(key, |look| {
        look.bug_passes = bug_passes;
        look.ask = if asks { bugs.clone() } else { Vec::new() };
        if let Some(pass) = &mut look.pass {
            pass.state = PassState::Done;
            pass.ended = ended;
            pass.bugs = bugs;
        }
    })
    .await
}

/// FNV-1a of `text`: the same in every build, as a key that is stored has to be.
fn mark_of(bytes: &[u8]) -> u64 {
    let step = |mark: u64, byte: u8| (mark ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3);
    bytes.iter().copied().fold(0xcbf2_9ce4_8422_2325, step)
}

/// The AI team that worked last on a ticket of the release; `None` when no team has.
async fn last_at_work(session: &Session, release: &release::Model) -> Result<Option<String>, Error> {
    let rows = rows::tickets_of(session, &release.ticket_id).await?;
    let runs = ai_run::Entity::find()
        .filter(ai_run::Column::TicketId.is_in(rows.iter().map(|row| row.ticket_id.as_str())))
        .filter(ai_run::Column::Mode.eq("work"))
        .order_by_desc(ai_run::Column::QueuedAt)
        .all(session)
        .await?;
    for run in runs {
        // the team may be gone since
        if ai_team::Entity::find_by_id(run.member_id.as_str()).one(session).await?.is_some() {
            return Ok(Some(run.member_id));
        }
    }
    Ok(None)
}

/// Makes a bug ticket in the release's project, once for one `request` key, and puts it in the release when `inside`.
async fn make(
    session: &Session,
    release: &release::Model,
    title: &str,
    description: &str,
    request: &str,
    inside: bool,
) -> Result<String, Error> {
    let title: String = title.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(120).collect();
    let title = if title.is_empty() { format!("Something is missing in release {}", release.version) } else { title };
    // in a project with several AI teams the board cannot start a ticket that has none, and would pause the release
    let team = if inside { last_at_work(session, release).await? } else { None };
    let new = NewTicket {
        r#type: "bug",
        priority: "high",
        status: if inside { "todo" } else { "backlog" },
        description,
        assignee: team.as_deref(),
        ..NewTicket::new(&title)
    };
    // a long name is not kept, so it is shortened to a mark of it
    let request = format!("gh499:{:016x}", mark_of(request.as_bytes()));
    let made = Box::pin(board_tickets::create_ticket_once(session, &release.project_id, new, Some(&request))).await;
    let id = match made.map_err(|err| Error::Refused(err.to_string()))? {
        CreatedOnce::Made(ticket) | CreatedOnce::Again(ticket) => ticket.id,
        CreatedOnce::KeyUsed(key) => key,
    };
    if inside {
        let rows = rows::tickets_of(session, &release.ticket_id).await?;
        let there = |row: &release_ticket::Model| row.ticket_id == id && row.state != TicketState::MovedOut.name();
        if !rows.iter().any(there) {
            Box::pin(add(&release.ticket_id, &id, Asker::Person)).await?;
        }
    }
    kb_base::events::publish("invalidate", &[]).await;
    Ok(id)
}

/// What came of bringing the base branch in.
enum Brought {
    /// It is in the release branch now.
    In,
    /// It clashes, and this new ticket says so.
    Ticket(String),
    /// It could not be tried: why.
    Blocked(String),
    /// It clashes, and the ticket made for that stands.
    Nothing,
}

/// Brings the base branch into the release's folder. A conflict leaves both branches as they are and becomes a ticket
/// of the release: one by itself for each time the two clash, and another one only when the owner asks (`again`).
async fn bring_in(release: &release::Model, look: &LastLook, folder: &str, again: bool) -> Result<Brought, Error> {
    let key = release.ticket_id.clone();
    let base = &release.base_branch;
    // a merge this server was stopped in the middle of is taken back first
    let left = git::clean_up(folder).await;
    let ready = match left {
        Ok(_) => git::ready(folder, &release.branch, "The release folder").await.map(|_| ()),
        Err(git::Stopped::Refused(why)) => Err(why),
        Err(git::Stopped::Conflict(files)) => Err(format!("A merge is open: {}", files.join(", "))),
    };
    if let Err(why) = ready {
        let why = kb_base::secrets::redact(&format!("{why} The folder is {folder}."));
        let said = why.clone();
        change(&key, |look| look.blocked = Some(said)).await?;
        return Ok(Brought::Blocked(why));
    }
    let tried = Clash {
        release: git::commit(folder, "HEAD").await.map_err(other)?.unwrap_or_default(),
        base: git::tip(folder, base).await.map_err(other)?.unwrap_or_default(),
    };
    // The same two commits clash again, and a ticket says so. A try would put the folder in the middle of a merge for
    // a moment, where a run, a Go or a person can meet it: the board tries again when one of the two has moved.
    if !again && look.conflict.is_some() && look.clashed.as_ref() == Some(&tried) {
        // the folder is all right again: what was in the way is not said any more
        if look.blocked.is_some() {
            change(&key, |look| look.blocked = None).await?;
        }
        return Ok(Brought::Nothing);
    }
    let message = format!("Bring {base} into release {}", release.version);
    match git::bring_base_in(folder, base, &message).await {
        Ok(head) => {
            change(&key, |look| {
                look.brought = Some(head);
                look.blocked = None;
                look.conflict = None;
            })
            .await?;
            Ok(Brought::In)
        }
        Err(git::Stopped::Conflict(files)) => {
            let session = database::session();
            if look.conflict.is_some() && !again {
                change(&key, |look| {
                    look.clashed = Some(tried);
                    look.blocked = None;
                })
                .await?;
                return Ok(Brought::Nothing);
            }
            let title = format!("Bring in {base}: conflict in {}", files.join(", "));
            let steps = format!(
                "`{base}` and `{}` changed the same lines. Merge `{base}` into this ticket's branch, bring the two \
                 sides together and commit.\n\nFiles: {}",
                release.branch,
                files.join(", ")
            );
            let before = look.conflict.as_deref().unwrap_or_default();
            let request = format!("{key}:conflict:{}:{before}", tried.base);
            let made = make(&session, release, &title, &steps, &request, true).await?;
            let kept = made.clone();
            change(&key, |look| {
                look.conflict = Some(kept);
                look.clashed = Some(tried);
                look.blocked = None;
            })
            .await?;
            Ok(Brought::Ticket(made))
        }
        Err(git::Stopped::Refused(why)) => {
            let said = why.clone();
            change(&key, |look| look.blocked = Some(said)).await?;
            Ok(Brought::Blocked(why))
        }
    }
}

/// The open `must fix` findings of the release and its tickets.
async fn findings(session: &Session, keys: &[String]) -> Result<Vec<review_finding::Model>, Error> {
    Ok(review_finding::Entity::find()
        .filter(review_finding::Column::TicketId.is_in(keys.iter().map(String::as_str)))
        .filter(review_finding::Column::MustFix.eq(true))
        .filter(review_finding::Column::State.eq("open"))
        .order_by_asc(review_finding::Column::Id)
        .all(session)
        .await?)
}

/// The tickets whose findings count: the release's own, and those in it that were not taken out.
fn counted(release: &str, rows: &[release_ticket::Model]) -> Vec<String> {
    let out = TicketState::MovedOut.name();
    let mut all: Vec<String> = rows.iter().filter(|row| row.state != out).map(|row| row.ticket_id.clone()).collect();
    all.push(release.to_string());
    all
}

/// The findings that have no ticket: none was made, or the one made was taken out of the release.
fn uncovered<'a>(
    open: &'a [review_finding::Model],
    look: &LastLook,
    rows: &[release_ticket::Model],
) -> Vec<&'a review_finding::Model> {
    let out = TicketState::MovedOut.name();
    let covered = |finding: &&review_finding::Model| {
        let made = look.found.get(&finding.id);
        made.is_some_and(|id| rows.iter().any(|row| &row.ticket_id == id && row.state != out))
    };
    open.iter().filter(|finding| !covered(finding)).collect()
}

/// The ids of the tickets the findings of `on` are on, each once.
fn holders(on: &[&review_finding::Model]) -> String {
    let ids: BTreeSet<&str> = on.iter().map(|finding| finding.ticket_id.as_str()).collect();
    ids.into_iter().collect::<Vec<_>>().join(", ")
}

/// The line of the findings: the ticket made for them is named, and one is offered for those that have none.
async fn findings_line(session: &Session, seen: &Seen) -> Result<Line, Error> {
    let open = findings(session, &counted(&seen.release.ticket_id, &seen.rows)).await?;
    if open.is_empty() {
        return Ok(if seen.keys.is_empty() {
            Line::with("findings", "open", "Looked at once a ticket is in")
        } else {
            Line::done("findings")
        });
    }
    let on = holders(&open.iter().collect::<Vec<_>>());
    let many = if open.len() == 1 { "finding" } else { "findings" };
    let mut line = Line::with("findings", "failed", format!("{} open must-fix {many} on {on}", open.len()));
    let without = uncovered(&open, &seen.look, &seen.rows);
    line.fix = !without.is_empty();
    let with: Vec<&review_finding::Model> =
        open.iter().filter(|finding| !without.iter().any(|one| one.id == finding.id)).collect();
    // one that is still on its way says more than one that is in already
    let made: Vec<&String> = with.iter().filter_map(|finding| seen.look.found.get(&finding.id)).collect();
    if let Some(made) = made.iter().find(|made| on_its_way(&seen.rows, made)).or_else(|| made.first()) {
        let after = if on_its_way(&seen.rows, made) {
            format!("is in {} to fix it", seen.release.version)
        } else {
            format!("is in, and the finding is still open. Mark it fixed or declined on {}.", holders(&with))
        };
        line.ticket = named(session, made, Some(&after)).await?;
    }
    Ok(line)
}

/// Whether the release ticket holds release notes written at or after `after`.
fn has_notes(ticket: &ticket::Model, after: &str) -> bool {
    notes_of(&ticket.comments).is_some_and(|(at, _)| since(&at, after))
}

/// The newest release notes on the release ticket: when they were written, and the text.
pub(super) fn notes_of(comments: &str) -> Option<(String, String)> {
    let comments: Vec<Value> = serde_json::from_str(comments).unwrap_or_default();
    comments.iter().rev().find_map(|comment| {
        let text = comment["text"].as_str()?;
        let head = text.trim_start_matches(|c: char| c == '#' || c == '*' || c.is_whitespace());
        let notes = head.to_lowercase().starts_with(NOTES_HEAD) && comment["deleted_at"].is_null();
        let at = comment["edited_at"].as_str().or_else(|| comment["at"].as_str())?;
        notes.then(|| (at.to_string(), text.to_string()))
    })
}

/// The first uploaded picture a Markdown text shows.
fn picture_in(text: &str) -> Option<&str> {
    static IMAGE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"!\[[^\]]*\]\((/uploads/[^)\s]+)").expect("a fixed pattern"));
    Some(IMAGE.captures(text)?.get(1)?.as_str())
}

/// The newest picture among the proofs of a ticket's test cases.
pub(super) fn picture_of(ticket: &ticket::Model) -> Option<String> {
    let mut cases = cases_of(ticket);
    cases.sort_by_key(|case| kb_ai::store::parse_iso(case["updated_at"].as_str()));
    cases.iter().rev().find_map(|case| picture_in(case["proof"].as_str()?).map(str::to_string))
}

/// What a ticket's picture is, whatever its address: a new pass that takes the same picture again stores it under a
/// new name. `None` when the file cannot be read.
async fn content_mark(ticket: &str, url: &str) -> Option<String> {
    let path = kb_files::uploads::resolve_upload_path(url.strip_prefix("/uploads/")?)?;
    let bytes = tokio::fs::read(path).await.ok()?;
    Some(format!("{ticket}:{:016x}", mark_of(&bytes)))
}

/// One picture of the release.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub(crate) struct Picture {
    pub ticket: String,
    pub title: String,
    pub url: Option<String>,
    pub seen: bool,
}

/// Before the pass: what the joined tickets have already, three at most. After it: one tile for each ticket.
async fn pictures(session: &Session, keys: &[String], look: &LastLook, after: bool) -> Result<Vec<Picture>, Error> {
    let mut out = Vec::new();
    for key in keys {
        let Some(ticket) = ticket::Entity::find_by_id(key.as_str()).one(session).await? else { continue };
        let url = picture_of(&ticket);
        if !after && (url.is_none() || out.len() >= 3) {
            continue;
        }
        let seen = match &url {
            Some(url) if look.opened.contains(url) => true,
            Some(url) => content_mark(key, url).await.is_some_and(|mark| look.opened.contains(&mark)),
            None => false,
        };
        out.push(Picture { ticket: key.clone(), title: ticket.title, url, seen });
    }
    Ok(out)
}

/// One line of the list before Go.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub(crate) struct Line {
    pub key: &'static str,
    pub ok: bool,
    /// done | failed | work | open
    pub state: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    /// A ticket the line names: its key and what is said after it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ticket: Option<Value>,
    /// The line offers "Make a ticket for it".
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub fix: bool,
    /// The line offers "Try again".
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub retry: bool,
    /// When a pass that rests goes on.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub until: Option<String>,
    /// A second sentence under the line: what the board does about it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub more: Option<&'static str>,
    /// What the line is about, when its usual words would claim more than was done.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub head: Option<String>,
}

impl Line {
    fn done(key: &'static str) -> Line {
        Line { key, ok: true, state: "done", ..Line::default() }
    }

    fn with(key: &'static str, state: &'static str, text: impl Into<String>) -> Line {
        Line { key, state, text: Some(text.into()), ..Line::default() }
    }
}

/// Everything the list before Go is made from.
struct Seen {
    release: release::Model,
    state: ReleaseState,
    look: LastLook,
    rows: Vec<release_ticket::Model>,
    keys: Vec<String>,
    ticket: ticket::Model,
    /// The release's folder, its repository and the commit the list is about; see [`standing`].
    standing: Option<(String, String, String)>,
}

/// "1 at work, 2 set aside": the tickets that are not in yet, in the words and the order of the road. A set-aside
/// ticket that somebody accepted is being checked in.
fn count_line(rows: &[release_ticket::Model]) -> Option<String> {
    let count = |test: &dyn Fn(&release_ticket::Model) -> bool| rows.iter().filter(|row| test(row)).count();
    let is = |row: &release_ticket::Model, state: TicketState| row.state == state.name();
    let accepted = |row: &release_ticket::Model| is(row, TicketState::SetAside) && rows::note_of(row).accept.is_some();
    let kinds = [
        (count(&|row| is(row, TicketState::AtWork)), "at work"),
        (count(&|row| is(row, TicketState::Waiting)), "waiting"),
        (count(&|row| is(row, TicketState::Checking) || accepted(row)), "checking"),
        (count(&|row| is(row, TicketState::SetAside) && !accepted(row)), "set aside"),
    ];
    let parts: Vec<String> = kinds.iter().filter(|(n, _)| *n > 0).map(|(n, words)| format!("{n} {words}")).collect();
    (!parts.is_empty()).then(|| parts.join(", "))
}

fn tickets_line(seen: &Seen) -> Line {
    let started = |row: &release_ticket::Model| {
        row.state != TicketState::Waiting.name() && row.state != TicketState::MovedOut.name()
    };
    if !seen.rows.iter().any(started) {
        return Line::with("tickets", "open", "No ticket has joined yet");
    }
    match count_line(&seen.rows) {
        Some(text) => Line::with("tickets", "open", text),
        None if seen.keys.is_empty() => Line::with("tickets", "open", "No ticket has joined yet"),
        None => Line::done("tickets"),
    }
}

/// The merge that put the newest ticket into the release: a branch made from it holds the code of every ticket.
fn last_joined(rows: &[release_ticket::Model]) -> Option<&str> {
    let in_it = rows.iter().filter(|row| row.state == TicketState::In.name());
    let newest = in_it.max_by(|a, b| a.joined_at.cmp(&b.joined_at));
    newest.and_then(|row| row.joined_commit.as_deref())
}

/// The name of a kind of check, as a sentence begins with it.
fn kind_name(kind: &str) -> &'static str {
    match kind {
        "test" => "Tests",
        "lint" => "Lint",
        _ => "Build",
    }
}

/// The line of the checks on the last commit of the release branch.
async fn checks_line(session: &Session, seen: &Seen) -> Result<Line, Error> {
    let (release, look) = (&seen.release, &seen.look);
    if release.base_branch.is_empty() {
        return Ok(Line::with("checks", "open", "No check has run yet"));
    }
    let Some((_, repo, head)) = seen.standing.clone() else {
        let from = last_joined(&seen.rows).map_or(release.base_branch.as_str(), checks::short);
        let branch = &release.branch;
        let text = format!("The branch {branch} is gone. Bring it back with git branch {branch} {from}.");
        return Ok(Line::with("checks", "failed", text));
    };
    if let Some(text) = super::joining::lost_code(session, release).await? {
        return Ok(Line::with("checks", "failed", text));
    }
    let behind = git::behind(&repo, &head, &release.base_branch).await.map_err(other)?;
    if let Some(made) = look.conflict.as_ref().filter(|_| behind > 0) {
        let mut line = Line::with("checks", "failed", new_commits(&release.base_branch, behind));
        // the ticket while it is on its way; after that, one more when the owner asks for it
        if on_its_way(&seen.rows, made) {
            line.ticket = named(session, made, None).await?;
        } else {
            line.text = look.blocked.clone().or(line.text);
            line.fix = true;
        }
        return Ok(line);
    }
    if behind > 0 && seen.state == ReleaseState::Ready {
        return Ok(match &look.blocked {
            Some(why) => Line::with("checks", "failed", why.clone()),
            None => {
                let mut line = Line::with("checks", "work", new_commits(&release.base_branch, behind));
                line.more = Some("They are merged into the release branch and the checks run again.");
                line
            }
        });
    }
    let verdict = checks::verdict(session, &release.ticket_id, &head).await;
    let verdict = verdict.map_err(|err| Error::Other(err.to_string()))?;
    let short = checks::short(&head);
    let failed = match verdict {
        Verdict::Passed => {
            return passed_line(session, &release.ticket_id).await;
        }
        Verdict::Unknown => {
            let joined = passed_at_the_join(session, seen, &repo, &head).await?;
            return Ok(joined.unwrap_or_else(|| Line::with("checks", "open", "No check has run yet")));
        }
        Verdict::Going => return Ok(Line::with("checks", "work", "The checks are running")),
        Verdict::Failed(kinds) if look.brought.as_deref() == Some(head.as_str()) => {
            let names: Vec<&str> = kinds.iter().map(|kind| kind_name(kind)).collect();
            format!("{} failed after {} was merged in.", names.join(" and "), release.base_branch)
        }
        Verdict::Failed(kinds) => {
            let names: Vec<&str> = kinds.iter().map(|kind| kind_name(kind)).collect();
            format!("{} failed on {short}.", names.join(" and "))
        }
        Verdict::CouldNotRun { command, .. } => format!("The command “{command}” does not exist."),
        Verdict::Stopped => format!("The checks on {short} were stopped."),
        Verdict::Blocked(why) => why,
    };
    let mut line = Line::with("checks", "failed", failed);
    fix_or_ticket(session, seen, &mut line).await?;
    Ok(line)
}

/// The checks line that is ticked, naming the kinds `ticket` had no command for.
async fn passed_line(session: &Session, ticket: &str) -> Result<Line, Error> {
    let rows = checks::latest(session, ticket).await?;
    let (skipped, ran): (Vec<_>, Vec<_>) = rows.into_iter().partition(|row| row.state == "skipped");
    let mut line = Line::done("checks");
    if !skipped.is_empty() {
        let skipped: Vec<&str> = skipped.iter().map(|row| row.kind.as_str()).collect();
        line.text = Some(format!("No check set for {}, so it was not checked.", skipped.join(" and ")));
        line.head = Some(passed_head(&ran.iter().map(|row| row.kind.as_str()).collect::<Vec<_>>()));
    }
    Ok(line)
}

/// "Tests and lint pass on the release branch": only the kinds in `ran`, which may be none.
fn passed_head(ran: &[&str]) -> String {
    let names: Vec<String> = ran
        .iter()
        .enumerate()
        .map(|(at, kind)| if at == 0 { kind_name(kind).into() } else { kind_name(kind).to_lowercase() })
        .collect();
    let verb = if matches!(ran, ["lint" | "build"]) { "passes" } else { "pass" };
    match names.split_last() {
        // a check may be left out for want of a command, or be switched off as known to fail
        None => "Nothing was run on the release branch".into(),
        Some((last, [])) => format!("{last} {verb} on the release branch"),
        Some((last, rest)) => format!("{} and {last} {verb} on the release branch", rest.join(", ")),
    }
}

/// While the release runs, its branch holds the very files the newest ticket was checked with when it joined: the
/// line is ticked by that check. A ready release is checked on its own branch.
async fn passed_at_the_join(session: &Session, seen: &Seen, repo: &str, head: &str) -> Result<Option<Line>, Error> {
    if !matches!(seen.state, ReleaseState::Running | ReleaseState::Paused) {
        return Ok(None);
    }
    let in_it = seen.rows.iter().filter(|row| row.state == TicketState::In.name());
    let Some(newest) = in_it.max_by(|a, b| a.joined_at.cmp(&b.joined_at)) else { return Ok(None) };
    let ticket = newest.ticket_id.as_str();
    let Some(commit) = checks::latest(session, ticket).await?.into_iter().find_map(|row| row.commit) else {
        return Ok(None);
    };
    let verdict = checks::verdict(session, ticket, &commit).await.map_err(|err| Error::Other(err.to_string()))?;
    if verdict != Verdict::Passed || !git::same_tree(repo, &commit, head).await.map_err(other)? {
        return Ok(None);
    }
    Ok(Some(passed_line(session, ticket).await?))
}

pub(super) fn new_commits(base: &str, behind: u32) -> String {
    let commits = if behind == 1 { "commit" } else { "commits" };
    format!("{base} has {behind} new {commits}")
}

/// A ticket as a line names it: `{key, title}`, with `after` in place of the title.
async fn named(session: &Session, id: &str, after: Option<&str>) -> Result<Option<Value>, Error> {
    let found = ticket::Entity::find_by_id(id).one(session).await?;
    Ok(found.map(|ticket| json!({"key": ticket.id, "title": after.map_or(ticket.title, str::to_string)})))
}

/// Whether the ticket `id` is in the release and not in it yet: neither joined nor taken out.
fn on_its_way(rows: &[release_ticket::Model], id: &str) -> bool {
    let over = [TicketState::In.name(), TicketState::MovedOut.name()];
    rows.iter().any(|row| row.ticket_id == id && !over.contains(&row.state.as_str()))
}

/// An open line offers "Make a ticket for it", or names the ticket that was made and is not in yet.
async fn fix_or_ticket(session: &Session, seen: &Seen, line: &mut Line) -> Result<(), Error> {
    let made = seen.look.fixes.get(line.key);
    match made.filter(|id| on_its_way(&seen.rows, id)) {
        Some(made) => {
            line.ticket = named(session, made, Some(&format!("is in {} to fix it", seen.release.version))).await?
        }
        None => line.fix = true,
    }
    Ok(())
}

/// Whether the newest pass looked at every ticket of `keys`.
pub(super) fn tried(look: &LastLook, keys: &[String]) -> bool {
    look.pass.as_ref().is_some_and(|pass| keys.iter().all(|key| pass.tickets.contains(key)))
}

/// Whether the newest pass looked at every ticket that is in now.
fn covers(seen: &Seen) -> bool {
    tried(&seen.look, &seen.keys)
}

/// The bugs of the newest pass that still hold the release: not left for the next one, and their ticket not taken out.
fn held<'a>(look: &'a LastLook, rows: &[release_ticket::Model]) -> Vec<&'a Bug> {
    let Some(pass) = &look.pass else { return Vec::new() };
    let in_release = |id: &String| {
        let out = TicketState::MovedOut.name();
        rows.iter().any(|row| &row.ticket_id == id && row.state != out)
    };
    let holds = |bug: &&Bug| !is_left(&look.left, bug) && bug.ticket.as_ref().is_none_or(in_release);
    pass.bugs.iter().filter(holds).collect()
}

/// Says which commits came on the release branch while the newest pass ran and are not the board's own: the app was not
/// tried with them, and Go would send them. `None`: there are none.
///
/// A join and a merge of the base branch are the board's own. Anything else (a commit of the pass itself) is not; a new
/// pass starts from it, so that the whole app is tried with it in. A commit made after the pass only has the checks run
/// again.
async fn unchecked_line(seen: &Seen) -> Result<Option<String>, Error> {
    const NAMED: usize = 3;
    let Some((_, repo, head)) = &seen.standing else { return Ok(None) };
    let ran = seen.look.pass.as_ref().filter(|pass| !pass.head.is_empty() && !pass.ended.is_empty());
    let Some(ran) = ran else { return Ok(None) };
    let range = format!("{}..{}", ran.head, ran.ended);
    let args = ["log", "--first-parent", "--format=%H%x09%P%x09%s", &range];
    let log = crate::worktrees::git_try(repo, &args).await.map_err(other)?;
    let joins: BTreeSet<&str> = seen.rows.iter().filter_map(|row| row.joined_commit.as_deref()).collect();
    let base = format!("refs/heads/{}", seen.release.base_branch);
    let mut found = Vec::new();
    for line in log.stdout.lines() {
        let mut parts = line.splitn(3, '\t');
        let (Some(id), Some(parents), Some(subject)) = (parts.next(), parts.next(), parts.next()) else { continue };
        // one that was taken off the branch since is no matter any more
        if joins.contains(id) || !git::holds(repo, head, id).await.map_err(other)? {
            continue;
        }
        if let Some(from) = parents.split(' ').nth(1)
            && git::holds(repo, &base, from).await.map_err(other)?
        {
            continue;
        }
        found.push(format!("{} “{}”", checks::short(id), kb_base::secrets::redact(subject)));
    }
    if found.is_empty() {
        return Ok(None);
    }
    let more = match found.len().saturating_sub(NAMED) {
        0 => String::new(),
        more => format!(" and {more} more"),
    };
    found.truncate(NAMED);
    Ok(Some(format!(
        "Commits were made on {} while the app was tried: {}{more}. Take them off the branch, or try the whole app again \
         with them in.",
        seen.release.branch,
        found.join(", ")
    )))
}

/// Whether the newest pass is over, has looked at everything and left no bug open.
fn passed(look: &LastLook, rows: &[release_ticket::Model], keys: &[String]) -> bool {
    let done = look.pass.as_ref().is_some_and(|pass| pass.state == PassState::Done);
    done && tried(look, keys) && look.ask.is_empty() && held(look, rows).is_empty()
}

async fn pass_line(session: &Session, seen: &Seen, tickets_ok: bool, checks_ok: bool) -> Result<Line, Error> {
    const WORKS: &str = "QA and User tester are trying the whole app";
    let look = &seen.look;
    if !look.ask.is_empty() {
        return Ok(Line::with("last_pass", "failed", "Two last runs found bugs."));
    }
    if let Some(made) = held(&seen.look, &seen.rows).into_iter().find_map(|bug| bug.ticket.clone()) {
        // said until a new pass begins
        if !tickets_ok || !covers(seen) {
            let mut line = Line::with("last_pass", "failed", "Found a bug. The release runs again.");
            line.ticket = named(session, &made, None).await?;
            if !tickets_ok {
                return Ok(line);
            }
        }
    }
    if !tickets_ok {
        return Ok(Line::with("last_pass", "open", "Starts when all tickets are in"));
    }
    if passed(&seen.look, &seen.rows, &seen.keys) {
        if let Some(text) = unchecked_line(seen).await? {
            let mut line = Line::with("last_pass", "failed", text);
            line.retry = true;
            return Ok(line);
        }
        let mut line = Line::done("last_pass");
        // the ones the owner left, and the ones whose ticket the owner took out
        let left = left_bugs(look, &seen.rows).len();
        if left > 0 {
            let bugs = if left == 1 { "bug is" } else { "bugs are" };
            line.text = Some(format!("{left} {bugs} left for the next release."));
        }
        return Ok(line);
    }
    if !checks_ok {
        return Ok(Line::with("last_pass", "open", "Starts when the checks pass"));
    }
    Ok(match &look.pass {
        // also one that ended and still holds the release: it is not shown at work when no run is
        Some(pass) if pass.state == PassState::Failed || (pass.state == PassState::Done && covers(seen)) => {
            let mut line = Line::with("last_pass", "failed", "The last pass did not finish.");
            line.retry = true;
            line.more = (pass.why == AWAY).then_some(AWAY);
            line
        }
        Some(pass) if pass.state == PassState::Rests => {
            let at = pass.resume_at.as_deref().and_then(|at| kb_ai::store::parse_iso(Some(at)));
            let at = at.map(|at| at.with_timezone(&chrono::Local).format("%H:%M").to_string()).unwrap_or_default();
            let why = if pass.outages > 0 { "The AI service is away" } else { "The usage limit is reached" };
            let text = format!("{why}. The last pass goes on by itself shortly after {at}.");
            let mut line = Line::with("last_pass", "open", text);
            line.until = pass.resume_at.clone();
            line
        }
        _ if asks(session, look).await? => Line::with("last_pass", "open", "The last pass waits for your answer."),
        _ => match held_back(session, look).await? {
            Some(why) => Line::with("last_pass", "open", format!("The last pass waits to start: {why}.")),
            None => Line::with("last_pass", "work", WORKS),
        },
    })
}

/// Whether the run of the pass is parked on a question to a person.
async fn asks(session: &Session, look: &LastLook) -> Result<bool, Error> {
    let Some(pass) = &look.pass else { return Ok(false) };
    let run = ai_run::Entity::find_by_id(pass.run_id.as_str()).one(session).await?;
    Ok(run.is_some_and(|run| run.state == "needs_input"))
}

/// Why the run of the pass is still in the queue; `None` once it has started, or before the queue said why.
async fn held_back(session: &Session, look: &LastLook) -> Result<Option<String>, Error> {
    let Some(pass) = &look.pass else { return Ok(None) };
    let run = ai_run::Entity::find_by_id(pass.run_id.as_str()).one(session).await?;
    Ok(run.filter(|run| run.state == "queued").and_then(|run| run.waiting_reason).filter(|why| !why.is_empty()))
}

/// The list before Go as `GET /api/releases/{key}/before-go` gives it.
///
/// # Errors
/// An unknown release, git that cannot be asked, or a database error.
pub async fn before_go(key: &str) -> Result<Value, Error> {
    Ok(list(key).await?.0)
}

/// [`before_go`], and the commit of the release branch its lines are about: what a Go sends.
pub(super) async fn list(key: &str) -> Result<(Value, Option<String>), Error> {
    let session = database::session();
    let release = release_row(&session, key).await?;
    let state = rows::release_state(&release)?;
    let rows = rows::tickets_of(&session, key).await?;
    let keys = joined(&rows);
    let ticket = ticket::Entity::find_by_id(key).one(&session).await?;
    let ticket = ticket.ok_or_else(|| Error::NotFound(format!("Release {key} not found")))?;
    let look = of(&release);
    let done = matches!(state, ReleaseState::HandedOver | ReleaseState::Released);
    let standing = if done { None } else { standing(&session, &release).await? };
    let head = standing.as_ref().map(|(_, _, head)| head.clone());
    let seen = Seen { release, state, look, rows, keys, ticket, standing };
    let lines = if done {
        ["checks", "tickets", "last_pass", "notes", "findings", "pictures"].map(Line::done).to_vec()
    } else if state == ReleaseState::Closed {
        closed(lines(&session, &seen).await?, &seen.rows)
    } else {
        lines(&session, &seen).await?
    };
    let after = done || passed(&seen.look, &seen.rows, &seen.keys);
    let pictures = pictures(&session, &seen.keys, &seen.look, after).await?;
    let ok = seen.state == ReleaseState::Ready && lines.iter().all(|line| line.ok);
    let route = super::go::route(&session, &seen.release).await?;
    let look = &seen.look;
    let can_change = super::may_change(&session, &seen.release.project_id).await.is_ok();
    let bugs: Vec<&str> = look.ask.iter().map(|bug| bug.title.as_str()).collect();
    let held = look.held.as_ref().filter(|_| seen.state == ReleaseState::Ready);
    let held = held.and_then(super::joining::HeldShown::of).unwrap_or_default();
    let data = json!({
        "ok": ok,
        "state": seen.state.name(),
        "lines": lines,
        "handover": route.name(),
        "version": seen.release.version,
        "branch": seen.release.branch,
        "base_branch": seen.release.base_branch,
        "pr": seen.release.pr_number.map(|number| json!({"number": number, "url": seen.release.pr_url})),
        "bugs": bugs,
        "pictures": pictures,
        "after_pass": after,
        "failed": look.failed,
        "held": look.held.as_ref().filter(|_| seen.state == ReleaseState::Ready).map(|held| &held.said),
        "held_files": held.files,
        "held_mark": held.mark,
        "closed_pr": look.closed_pr.filter(|_| seen.state == ReleaseState::Ready),
        "ci": if seen.state == ReleaseState::HandedOver { look.ci.clone() } else { Vec::new() },
        "sent": look.sent.as_ref().filter(|_| done),
        "can_change": can_change,
    });
    Ok((data, head))
}

/// The list of a closed release: a line that was not ticked says that it stays open, and offers nothing to press.
fn closed(lines: Vec<Line>, rows: &[release_ticket::Model]) -> Vec<Line> {
    const CLOSED: &str = "The release is closed";
    let not_in =
        |row: &&release_ticket::Model| row.state != TicketState::In.name() && row.state != TicketState::MovedOut.name();
    let left = rows.iter().filter(not_in).count();
    lines
        .into_iter()
        .map(|line| match line.key {
            _ if line.ok => line,
            "tickets" if left > 0 => Line::with(line.key, "open", format!("{left} not in it")),
            _ => Line::with(line.key, "open", CLOSED),
        })
        .collect()
}

async fn lines(session: &Session, seen: &Seen) -> Result<Vec<Line>, Error> {
    let checks = checks_line(session, seen).await?;
    let mut tickets = tickets_line(seen);
    // the last pass runs all the same: it is Go that waits
    let all_in = tickets.ok;
    if all_in
        && let Some((folder, repo, head)) = &seen.standing
        && let Some(why) = super::whose::why_go(session, &seen.release, folder, repo, head).await
    {
        tickets = Line::with("tickets", "open", why);
    }
    let pass = pass_line(session, seen, all_in, checks.ok).await?;
    let over = seen.look.pass.as_ref().filter(|pass| pass.state == PassState::Done && covers(seen));
    let notes = match over {
        Some(pass) if has_notes(&seen.ticket, &pass.at) => Line::done("notes"),
        Some(_) => {
            let mut line = Line::with("notes", "failed", "The last pass wrote no release notes.");
            line.more = Some("A comment on the release ticket that begins with “Release notes” counts too.");
            line.retry = true;
            line
        }
        // written is written until a pass over everything asks for newer ones
        None if notes_of(&seen.ticket.comments).is_some() => Line::done("notes"),
        None => Line::with("notes", "open", "The writer drafts them as tickets join"),
    };
    let findings = findings_line(session, seen).await?;
    let pictures = if passed(&seen.look, &seen.rows, &seen.keys) {
        let shown = pictures(session, &seen.keys, &seen.look, true).await?;
        if shown.iter().all(|picture| picture.url.is_none() || picture.seen) {
            Line::done("pictures")
        } else {
            Line::with("pictures", "open", "Open each picture, or press “Seen”.")
        }
    } else {
        Line::with("pictures", "open", "Counts after the last pass")
    };
    Ok(vec![checks, tickets, pass, notes, findings, pictures])
}

/// Notes pictures the owner has opened; without `urls` every picture there is now. A look before the last pass is kept
/// for "shown to you" only: the line of the list counts after the pass.
///
/// # Errors
/// An unknown release, a person who may only read, or a database error.
pub async fn seen(key: &str, urls: Option<Vec<String>>) -> Result<(), Error> {
    let turn = turn(key);
    let _one = turn.lock().await;
    let session = database::session();
    for_change(&session, key).await?;
    let rows = rows::tickets_of(&session, key).await?;
    let keys = joined(&rows);
    let shown = pictures(&session, &keys, &LastLook::default(), true).await?;
    // a look counts where the list would tick the pass: not while a ticket waits for one to be run again
    let after = count_line(&rows).is_none() && passed(&of(&release_row(&session, key).await?), &rows, &keys);
    let mut add = Vec::new();
    let mut looked = Vec::new();
    for picture in shown {
        let Some(url) = picture.url else { continue };
        if urls.as_ref().is_none_or(|urls| urls.contains(&url)) {
            if after {
                add.extend(content_mark(&picture.ticket, &url).await);
                add.push(url);
            }
            looked.push(picture.ticket);
        }
    }
    let now = kb_base::time::now_iso();
    change(key, |look| {
        look.opened.extend(add);
        for ticket in looked {
            look.shown.entry(ticket).or_insert_with(|| now.clone());
        }
    })
    .await
}

/// Asks for a new pass after one that did not finish.
///
/// # Errors
/// An unknown release, a person who may only read, or a database error.
pub async fn try_again(key: &str) -> Result<(), Error> {
    let turn = turn(key);
    let _one = turn.lock().await;
    let session = database::session();
    for_change(&session, key).await?;
    let rows = rows::tickets_of(&session, key).await?;
    change(key, |look| {
        if look.pass.as_ref().is_some_and(|pass| pass.state != PassState::Running) {
            look.left = left_bugs(look, &rows);
            look.pass = None;
        }
    })
    .await?;
    driving::look();
    Ok(())
}

/// What the owner does with the bugs of two last passes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Bugs {
    /// They become tickets of the release, and the count starts again.
    Build,
    /// They become tickets of the backlog, and this release goes on without them.
    Leave,
}

/// Carries out the owner's answer to the bugs.
///
/// # Errors
/// An unknown release, a person who may only read, no question to answer, or a database error.
pub async fn decide_bugs(key: &str, choice: Bugs) -> Result<(), Error> {
    let turn = turn(key);
    let _one = turn.lock().await;
    let session = database::session();
    let release = for_change(&session, key).await?;
    let look = of(&release);
    if look.ask.is_empty() {
        return Err(Error::Refused("There is no question about bugs now.".into()));
    }
    let run = look.pass.as_ref().map(|pass| pass.run_id.clone()).unwrap_or_default();
    let mut bugs = look.ask.clone();
    let mut dropped = Vec::new();
    for bug in &mut bugs {
        let request = format!("{key}:pass:{run}:{}", bug.case);
        let inside = choice == Bugs::Build;
        let made = make(&session, &release, &bug.title, &bug.steps, &request, inside).await?;
        if inside {
            bug.ticket = Some(made);
        } else {
            bug.ticket = None;
            dropped.push(Left { title: bug.title.clone(), ticket: Some(made), case: bug.case.clone() });
        }
    }
    let answer = match choice {
        Bugs::Build => "Build them",
        Bugs::Leave => "Leave them for the next release",
    };
    change(key, |look| {
        look.decided.push(Decided { at: kb_base::time::now_iso(), answer: answer.into() });
        look.ask.clear();
        look.bug_passes = 0;
        also_left(&mut look.left, dropped);
        if let Some(pass) = &mut look.pass {
            pass.bugs = bugs;
        }
    })
    .await
}

/// "Not yet": what the owner misses becomes a ticket of the release, which runs again. Returns its key.
///
/// `request` tells this press from another one: the same one makes one ticket.
///
/// # Errors
/// An unknown release, a person who may only read, an empty text, a release that is over, or a database error.
pub async fn not_yet(key: &str, text: &str, request: &str) -> Result<String, Error> {
    let turn = turn(key);
    let _one = turn.lock().await;
    let session = database::session();
    let release = for_change(&session, key).await?;
    let text = text.trim();
    if text.is_empty() {
        return Err(Error::Refused("Write what is missing first".into()));
    }
    let state = rows::release_state(&release)?;
    if matches!(state, ReleaseState::Draft | ReleaseState::Released | ReleaseState::Closed) {
        return Err(Error::Refused("Not yet is for a release that runs or is ready.".into()));
    }
    let title = text.lines().next().unwrap_or_default();
    let request = format!("{key}:not-yet:{request}:{text}");
    let made = make(&session, &release, title, text, &request, true).await?;
    change(key, |look| look.bug_passes = 0).await?;
    Ok(made)
}

/// A Markdown fence that no run of backticks in `text` closes.
fn fence_for(text: &str) -> String {
    let longest = text.split(|c| c != '`').map(str::len).max().unwrap_or_default();
    "`".repeat(longest.max(2) + 1)
}

/// "Make a ticket for it" under an open line (`checks` or `findings`). Returns the ticket's key.
///
/// # Errors
/// An unknown release or line, a person who may only read, a line that offers no ticket, or a database error.
pub async fn fix(key: &str, line: &str) -> Result<String, Error> {
    let turn = turn(key);
    let _one = turn.lock().await;
    let session = database::session();
    let release = for_change(&session, key).await?;
    let now = before_go(key).await?;
    let lines = now["lines"].as_array().cloned().unwrap_or_default();
    let Some(found) = lines.iter().find(|one| one["key"] == line) else {
        return Err(Error::NotFound(format!("The list before Go has no line {line}")));
    };
    let nothing = || Error::Refused("There is nothing to make a ticket for.".into());
    if !matches!(line, "checks" | "findings") {
        return Err(nothing());
    }
    // a second press finds the ticket the first one made
    if found["fix"] != true {
        return found["ticket"]["key"].as_str().map(str::to_string).ok_or_else(nothing);
    }
    let look = of(&release);
    if line == "checks" && look.conflict.is_some() {
        // the clash with the base branch has its own ticket, told what to merge
        let Some((folder, _, _)) = standing(&session, &release).await? else { return Err(nothing()) };
        return match Box::pin(bring_in(&release, &look, &folder, true)).await? {
            Brought::Ticket(made) => {
                change(key, |look| look.bug_passes = 0).await?;
                Ok(made)
            }
            Brought::Blocked(why) => Err(Error::Refused(why)),
            Brought::In => Err(Error::Refused(format!(
                "{} is in {} now, so no ticket is needed. The checks run again.",
                release.base_branch, release.branch
            ))),
            Brought::Nothing => Err(nothing()),
        };
    }
    let text = found["text"].as_str().unwrap_or_default();
    let head = standing(&session, &release).await?.map(|(_, _, head)| head).unwrap_or_default();
    let title = format!("Release {}: {}", release.version, text.trim_end_matches('.'));
    let mut steps = format!("Release {} cannot go out: {text}\n", release.version);
    let mut request = format!("{key}:fix:{line}:{head}:{text}");
    // the findings this ticket is for, read once: one recorded meanwhile gets a ticket of its own
    let mut for_findings = Vec::new();
    if line == "checks" {
        for row in checks::latest(&session, key).await?.into_iter().filter(|row| row.state == "failed") {
            let fence = fence_for(&row.tail);
            steps.push_str(&format!("\n`{}` ended with:\n\n{fence}\n{}\n{fence}\n", row.command, row.tail));
        }
    } else {
        let rows = rows::tickets_of(&session, key).await?;
        let open = findings(&session, &counted(key, &rows)).await?;
        for finding in uncovered(&open, &look, &rows) {
            steps.push_str(&format!("\n- On {}: {}", finding.ticket_id, finding.text));
            // with the ticket there was before: one that was closed does not come back
            let before = look.found.get(&finding.id).map_or("", String::as_str);
            request.push_str(&format!(":{}:{before}", finding.id));
            for_findings.push(finding.id.clone());
        }
        // settled since the list was read
        if for_findings.is_empty() {
            return Err(nothing());
        }
    }
    let made = make(&session, &release, &title, &steps, &request, true).await?;
    let (line, fixed) = (line.to_string(), made.clone());
    change(key, |look| {
        if line == "checks" {
            look.fixes.insert(line, fixed);
        } else {
            look.found.extend(for_findings.into_iter().map(|id| (id, fixed.clone())));
        }
        look.bug_passes = 0;
    })
    .await?;
    Ok(made)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(id: &str, state: TicketState) -> release_ticket::Model {
        release_ticket::Model {
            id: id.into(),
            release_id: "R-1".into(),
            ticket_id: id.into(),
            position: 0,
            state: state.name().into(),
            attempts: 0,
            reason: String::new(),
            joined_commit: None,
            joined_at: None,
        }
    }

    #[test]
    fn the_checks_line_names_only_what_ran() {
        assert_eq!(super::passed_head(&["test"]), "Tests pass on the release branch");
        assert_eq!(super::passed_head(&["lint"]), "Lint passes on the release branch");
        assert_eq!(super::passed_head(&["test", "build"]), "Tests and build pass on the release branch");
        assert_eq!(super::passed_head(&[]), "Nothing was run on the release branch");
    }

    #[test]
    fn the_last_pass_is_told_to_title_a_bug_by_what_goes_wrong_and_where() {
        let release = release::Model {
            ticket_id: "KAN-9".into(),
            project_id: "p".into(),
            version: "1.0".into(),
            branch: "release/1.0".into(),
            base_branch: "main".into(),
            state: "ready".into(),
            pause_reason: String::new(),
            approved_by: None,
            approved_at: None,
            pr_number: None,
            pr_url: None,
            created_at: String::new(),
            goal: None,
            points: None,
            last_look: None,
        };
        let said = super::instruction(&release, &["KAN-1".into()], &[]);
        assert!(said.contains("the title says what goes wrong and where"), "{said}");
        assert!(said.contains("never what should happen"), "{said}");
    }

    #[test]
    fn the_tickets_that_are_not_in_are_counted_by_what_happens_to_them() {
        let rows = [
            row("A", TicketState::AtWork),
            row("B", TicketState::Checking),
            row("C", TicketState::AtWork),
            row("D", TicketState::SetAside),
            row("E", TicketState::In),
            row("F", TicketState::MovedOut),
        ];
        assert_eq!(count_line(&rows).as_deref(), Some("2 at work, 1 checking, 1 set aside"));
        // a ticket somebody accepted is being checked in, and the order is the one of the road
        let accepted = release_ticket::Model {
            reason: r#"{"accept":{"by":"Ana","reason":"good"}}"#.to_string(),
            ..row("G", TicketState::SetAside)
        };
        let mixed = [row("A", TicketState::SetAside), accepted, row("B", TicketState::Waiting)];
        assert_eq!(count_line(&mixed).as_deref(), Some("1 waiting, 1 checking, 1 set aside"));
        assert_eq!(count_line(&[row("A", TicketState::Waiting)]).as_deref(), Some("1 waiting"));
        assert_eq!(count_line(&[row("A", TicketState::In), row("B", TicketState::MovedOut)]), None);
    }

    #[test]
    fn a_lost_branch_is_brought_back_from_the_newest_join_wherever_it_stands_in_the_list() {
        let joined = |id: &str, at: &str| release_ticket::Model {
            joined_at: Some(at.to_string()),
            joined_commit: Some(format!("merge-{id}")),
            ..row(id, TicketState::In)
        };
        let rows = [joined("A", "2026-01-03T00:00:00"), joined("B", "2026-01-02T00:00:00")];
        assert_eq!(last_joined(&rows), Some("merge-A"));
        assert_eq!(last_joined(&[row("C", TicketState::Waiting)]), None);
    }

    #[test]
    fn the_wait_after_an_outage_doubles_and_the_fifth_stops_it() {
        let minutes = |outages| away_wait(outages).map(|wait| wait.num_minutes());
        assert_eq!([1, 2, 3, 4, 5].map(minutes), [Some(1), Some(2), Some(4), Some(8), None]);
    }

    #[test]
    fn a_bug_whose_ticket_was_taken_out_is_left_like_one_the_owner_left() {
        let bug = |title: &str, ticket: Option<&str>| Bug {
            title: title.into(),
            ticket: ticket.map(str::to_string),
            ..Bug::default()
        };
        let bugs = vec![bug("out", Some("A")), bug("in", Some("B")), bug("no ticket", None)];
        let look = LastLook {
            left: vec![Left { title: "answered".into(), ticket: Some("Z".into()), ..Left::default() }],
            pass: Some(Pass { bugs, ..Pass::default() }),
            ..LastLook::default()
        };
        let rows = [row("A", TicketState::MovedOut), row("B", TicketState::In)];
        let titles = |left: Vec<Left>| left.into_iter().map(|one| one.title).collect::<Vec<_>>();
        assert_eq!(titles(left_bugs(&look, &rows)), ["answered", "out"]);

        // a ticket that is in the release again takes its bug off the list
        let back = [row("A", TicketState::Waiting), row("B", TicketState::In), row("Z", TicketState::In)];
        assert!(left_bugs(&look, &back).is_empty());
    }

    #[test]
    fn a_left_bug_stays_left_when_its_case_is_worded_anew() {
        let left = [Left { title: "A note keeps its last line".into(), ticket: None, case: "KAN-9 TC-2".into() }];
        let bug = |title: &str, case: &str| Bug { title: title.into(), case: case.into(), ..Bug::default() };
        assert!(is_left(&left, &bug("Saving a note loses its last line", "KAN-9 TC-2")));
        assert!(!is_left(&left, &bug("Saving a note loses its last line", "KAN-9 TC-3")));
    }

    #[test]
    fn a_new_answer_keeps_what_was_left_before() {
        let one =
            |title: &str, ticket: &str| Left { title: title.into(), ticket: Some(ticket.into()), ..Left::default() };
        let mut left = vec![one("first", "A"), one("again", "B")];
        also_left(&mut left, vec![one("again", "C"), one("second", "D")]);
        assert_eq!(left, [one("first", "A"), one("again", "C"), one("second", "D")]);
    }

    #[test]
    fn the_findings_of_a_ticket_taken_out_do_not_count() {
        let rows =
            [row("KAN-1", TicketState::MovedOut), row("KAN-2", TicketState::In), row("KAN-3", TicketState::Waiting)];
        assert_eq!(counted("KAN-9", &rows), ["KAN-2", "KAN-3", "KAN-9"]);
    }

    #[test]
    fn a_picture_is_the_first_uploaded_image_of_a_proof() {
        assert_eq!(picture_in("seen ![the board](/uploads/a.png) ![two](/uploads/b.png)"), Some("/uploads/a.png"));
        assert_eq!(picture_in("[a link](/uploads/a.png) ![far](https://example.com/a.png)"), None);
    }

    #[test]
    fn release_notes_are_a_comment_that_begins_with_those_words() {
        let comments = json!([{"text": "## Release notes\nFilters stay", "at": "2026-01-02T00:00:00"}]).to_string();
        let at = notes_of(&comments).map(|(at, _)| at);
        assert_eq!(at.as_deref(), Some("2026-01-02T00:00:00"));
        assert!(since("2026-01-02T00:00:00", "2026-01-01T00:00:00"));
        assert!(!since("2026-01-02T00:00:00", "2026-01-03T00:00:00"), "written before the pass");
        let later = json!([{"text": "The release notes come later", "at": "2026-01-02T00:00:00"}]);
        assert_eq!(notes_of(&later.to_string()), None);
        let gone = json!([{"text": "Release notes", "at": "2026-01-02T00:00:00", "deleted_at": "2026-01-02T00:00:00"}]);
        assert_eq!(notes_of(&gone.to_string()), None);
    }
}
