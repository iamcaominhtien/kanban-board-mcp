//! The last look at a release (issue #499): what the board does with a ready one by itself (bring the base branch in,
//! run the checks, ask for one last pass over the whole app), the six lines before Go, and what the owner answers.
//!
//! Everything it remembers is one JSON value on the release row ([`LastLook`]). The driver in `kb-ai-run` calls
//! [`tick`] and queues the run it asks for; [`super::go`] sends the release once every line is ticked.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::Path;
use std::sync::{Arc, LazyLock, Mutex, PoisonError};

use kb_board::tickets::{self as board_tickets, CreatedOnce, NewTicket};
use kb_db::entities::{ai_run, ai_worktree, release, release_ticket, review_finding, ticket};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter};
use kb_db::{Session, database};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::rows::{self, Change};
use super::states::{ReleaseState, TicketState};
use super::{Asker, Error, RunEnd, add, driving, for_change, git, release_row};
use crate::checks::{self, Verdict};
use crate::timeline::ACTIVE;

/// What starts the run that tries the whole release (`ai_run.trigger`).
pub const STARTS_PASS: &str = "last_pass";
/// The most last passes that may find a bug between two decisions of the owner.
const MOST_BUG_PASSES: u32 = 2;
/// How a comment on the release ticket begins that holds its release notes.
const NOTES_HEAD: &str = "release notes";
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
    pub left: Vec<String>,
    /// The pictures the owner has opened or confirmed, by their address.
    pub opened: BTreeSet<String>,
    /// The commit that brought the base branch in last.
    pub brought: Option<String>,
    /// The ticket that was made for a conflict with the base branch.
    pub conflict: Option<String>,
    /// Why the base branch could not be brought in.
    pub blocked: Option<String>,
    /// The tickets made for an open line, by the line's key.
    pub fixes: BTreeMap<String, String>,
    /// Who pressed Go last.
    pub sent: Option<Sent>,
    /// Why the last Go did not work.
    pub failed: Option<Failed>,
    /// The pull request that was closed without merging.
    pub closed_pr: Option<i32>,
    /// The checks of the pull request that fail.
    pub ci: Vec<String>,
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
    /// When it goes on, while it rests.
    pub resume_at: Option<String>,
    /// Why it did not finish.
    pub why: String,
    /// What it found.
    pub bugs: Vec<Bug>,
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
            || of(row).pass.is_some_and(|pass| pass.state == PassState::Running)
    };
    Ok(found.into_iter().filter(going).map(|row| row.ticket_id).collect())
}

/// The keys of the tickets that are in the release, in the order they joined.
fn joined(rows: &[release_ticket::Model]) -> Vec<String> {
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
    let _one = turn.lock().await;
    let session = database::session();
    let release = release_row(&session, key).await?;
    let state = rows::release_state(&release)?;
    if state == ReleaseState::HandedOver {
        super::go::watch(&release).await?;
        return Ok(None);
    }
    let look = of(&release);
    if look.pass.as_ref().is_some_and(|pass| pass.state == PassState::Running) {
        finish(&session, &release, &look).await?;
        return Ok(None);
    }
    if state != ReleaseState::Ready {
        return Ok(None);
    }
    let Some((folder, repo, head)) = standing(&session, &release).await? else { return Ok(None) };
    git::folder_back(&repo, &folder, &release.branch).await.map_err(other)?;
    if git::behind(&repo, &head, &release.base_branch).await.map_err(other)? > 0 {
        bring_in(&release, &look, &folder).await?;
        return Ok(None);
    }
    match checks::verdict(&session, key, &head).await.map_err(|err| Error::Other(err.to_string()))? {
        Verdict::Passed => {}
        Verdict::Unknown => {
            if let Err(err) = checks::start(key, super::joining::BOARD).await {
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
    Ok((due && !keys.is_empty()).then(|| instruction(&release, &keys)))
}

/// What the run of the last pass is told.
fn instruction(release: &release::Model, keys: &[String]) -> String {
    let (key, version, branch) = (&release.ticket_id, &release.version, &release.branch);
    let tickets = keys.join(", ");
    format!(
        "This is the last look at release {version} ({key}) before it goes out. Your folder holds branch {branch} with \
         every ticket of the release in it: {tickets}. Try the whole app the way the owner will use it: have QA and the \
         User tester test it, and have a writer draft the release notes.\n\
         - For every thing you try, add a test case on {key}, with status pass or fail. A failed one says in its \
         description the steps to see the bug and in expected_result what should happen. When a case of an earlier last \
         look is there already, update it instead of adding another.\n\
         - For each of these tickets ({tickets}), add one test case titled \"Last look\" on that ticket, with one \
         screenshot of it working as its proof, `![what it shows](path)`. Save the screenshots under {SHOTS}/ in your \
         folder.\n\
         - Write the release notes as a comment on {key} whose first line is \"Release notes\".\n\
         - Change no file that git tracks, commit nothing and push nothing. Do not fix what you find."
    )
}

/// Notes the pass that is about to be queued, so that what it records counts for it.
///
/// # Errors
/// An unknown release, or a database error.
pub async fn pass_starts(key: &str) -> Result<(), Error> {
    let session = database::session();
    let keys = joined(&rows::tickets_of(&session, key).await?);
    let at = kb_base::time::now_iso();
    change(key, |look| {
        look.left.clear();
        look.pass = Some(Pass { at, tickets: keys.into_iter().collect(), ..Pass::default() });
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
    drop_shots(session, &key).await?;
    let rest = |resume_at: String| {
        move |look: &mut LastLook| {
            if let Some(pass) = &mut look.pass {
                pass.state = PassState::Rests;
                pass.resume_at = Some(resume_at);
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
    match ended {
        RunEnd::Well => found(session, release, look, &pass).await,
        RunEnd::Limit => change(&key, rest(driving::after_the_limit(&run.id).await?)).await,
        RunEnd::Away => {
            let at = kb_base::time::now() + chrono::Duration::minutes(2);
            change(&key, rest(kb_base::time::iso(&at))).await
        }
        RunEnd::Closed => change(&key, |look| look.pass = None).await,
        RunEnd::Failed(why) => change(&key, stop(kb_base::secrets::redact(&why))).await,
        RunEnd::SignedOut => change(&key, stop("The AI is signed out.".into())).await,
        RunEnd::Cancelled(by) => change(&key, stop(format!("{by} stopped it."))).await,
        RunEnd::Asked => change(&key, stop(String::new())).await,
    }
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
    let mut bugs = bugs_of(session, key, pass).await?;
    if bugs.is_empty() {
        return change(key, |look| {
            if let Some(pass) = &mut look.pass {
                pass.state = PassState::Done;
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
            bug.ticket = Some(make(session, release, &bug.title, &bug.steps, &request, true).await?);
        }
    }
    change(key, |look| {
        look.bug_passes = bug_passes;
        look.ask = if asks { bugs.clone() } else { Vec::new() };
        if let Some(pass) = &mut look.pass {
            pass.state = PassState::Done;
            pass.bugs = bugs;
        }
    })
    .await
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
    let new = NewTicket {
        r#type: "bug",
        priority: "high",
        status: if inside { "todo" } else { "backlog" },
        description,
        ..NewTicket::new(&title)
    };
    // a long name is not kept, so it is shortened to a mark of it
    let mut mark = DefaultHasher::new();
    request.hash(&mut mark);
    let request = format!("gh499:{:016x}", mark.finish());
    let made = board_tickets::create_ticket_once(session, &release.project_id, new, Some(&request)).await;
    let id = match made.map_err(|err| Error::Refused(err.to_string()))? {
        CreatedOnce::Made(ticket) | CreatedOnce::Again(ticket) => ticket.id,
        CreatedOnce::KeyUsed(key) => key,
    };
    if inside {
        let rows = rows::tickets_of(session, &release.ticket_id).await?;
        if !rows.iter().any(|row| row.ticket_id == id) {
            add(&release.ticket_id, &id, Asker::Person).await?;
        }
    }
    kb_base::events::publish("invalidate", &[]).await;
    Ok(id)
}

/// Brings the base branch into the release's folder. A conflict leaves both branches as they are and becomes a ticket
/// of the release.
async fn bring_in(release: &release::Model, look: &LastLook, folder: &str) -> Result<(), Error> {
    let key = release.ticket_id.clone();
    let base = &release.base_branch;
    if let Err(why) = git::ready(folder, &release.branch, "The release folder").await {
        let why = kb_base::secrets::redact(&why);
        return change(&key, |look| look.blocked = Some(why)).await;
    }
    let message = format!("Bring {base} into release {}", release.version);
    match git::bring_base_in(folder, base, &message).await {
        Ok(head) => {
            change(&key, |look| {
                look.brought = Some(head);
                look.blocked = None;
                look.conflict = None;
            })
            .await
        }
        Err(git::Stopped::Conflict(files)) => {
            let session = database::session();
            // one ticket for one conflict: while the one made before is still on its way, none is added
            if let Some(made) = &look.conflict {
                let rows = rows::tickets_of(&session, &key).await?;
                let open = |row: &release_ticket::Model| {
                    &row.ticket_id == made && row.state != TicketState::MovedOut.name() && row.state != "in"
                };
                if rows.iter().any(open) {
                    return Ok(());
                }
            }
            let tip = git::tip(folder, base).await.map_err(other)?.unwrap_or_default();
            let title = format!("Bring in {base}: conflict in {}", files.join(", "));
            let steps = format!(
                "`{base}` and `{}` changed the same lines. Merge `{base}` into this ticket's branch, bring the two \
                 sides together and commit.\n\nFiles: {}",
                release.branch,
                files.join(", ")
            );
            let request = format!("{key}:conflict:{tip}");
            let made = make(&session, release, &title, &steps, &request, true).await?;
            change(&key, |look| {
                look.conflict = Some(made);
                look.blocked = None;
            })
            .await
        }
        Err(git::Stopped::Refused(why)) => change(&key, |look| look.blocked = Some(why)).await,
    }
}

/// The open `must fix` findings of the release and its tickets: how many, and on which tickets.
async fn findings(session: &Session, keys: &[String]) -> Result<(usize, Vec<String>), Error> {
    let open = review_finding::Entity::find()
        .filter(review_finding::Column::TicketId.is_in(keys.iter().map(String::as_str)))
        .filter(review_finding::Column::MustFix.eq(true))
        .filter(review_finding::Column::State.eq("open"))
        .all(session)
        .await?;
    let on: BTreeSet<String> = open.iter().map(|finding| finding.ticket_id.clone()).collect();
    Ok((open.len(), on.into_iter().collect()))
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
fn picture_of(ticket: &ticket::Model) -> Option<String> {
    let mut cases = cases_of(ticket);
    cases.sort_by_key(|case| kb_ai::store::parse_iso(case["updated_at"].as_str()));
    cases.iter().rev().find_map(|case| picture_in(case["proof"].as_str()?).map(str::to_string))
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
        let seen = url.as_ref().is_some_and(|url| look.opened.contains(url));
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
}

/// "1 at work, 2 set aside": the tickets that are not in yet.
fn count_line(rows: &[release_ticket::Model]) -> Option<String> {
    let count =
        |states: &[TicketState]| rows.iter().filter(|row| states.iter().any(|state| row.state == state.name())).count();
    let kinds = [
        (count(&[TicketState::AtWork, TicketState::Checking]), "at work"),
        (count(&[TicketState::SetAside]), "set aside"),
        (count(&[TicketState::Waiting]), "waiting"),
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
    let Some((_, repo, head)) = standing(session, release).await? else {
        let from = last_joined(&seen.rows).map_or(release.base_branch.as_str(), checks::short);
        let branch = &release.branch;
        let text = format!("The branch {branch} is gone. Bring it back with git branch {branch} {from}.");
        return Ok(Line::with("checks", "failed", text));
    };
    let behind = git::behind(&repo, &head, &release.base_branch).await.map_err(other)?;
    if let Some(made) = look.conflict.as_ref().filter(|_| behind > 0) {
        let mut line = Line::with("checks", "failed", new_commits(&release.base_branch, behind));
        line.ticket = named(session, made, None).await?;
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
            let skipped: Vec<String> = checks::latest(session, &release.ticket_id)
                .await?
                .into_iter()
                .filter(|row| row.state == "skipped")
                .map(|row| row.kind)
                .collect();
            let mut line = Line::done("checks");
            if !skipped.is_empty() {
                line.text = Some(format!("No check set for {}, so it was not checked.", skipped.join(" and ")));
            }
            return Ok(line);
        }
        Verdict::Unknown => return Ok(Line::with("checks", "open", "No check has run yet")),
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

fn new_commits(base: &str, behind: u32) -> String {
    let commits = if behind == 1 { "commit" } else { "commits" };
    format!("{base} has {behind} new {commits}")
}

/// A ticket as a line names it: `{key, title}`, with `after` in place of the title.
async fn named(session: &Session, id: &str, after: Option<&str>) -> Result<Option<Value>, Error> {
    let found = ticket::Entity::find_by_id(id).one(session).await?;
    Ok(found.map(|ticket| json!({"key": ticket.id, "title": after.map_or(ticket.title, str::to_string)})))
}

/// An open line offers "Make a ticket for it", or names the ticket that was made and is not in yet.
async fn fix_or_ticket(session: &Session, seen: &Seen, line: &mut Line) -> Result<(), Error> {
    let made = seen.look.fixes.get(line.key);
    let open = |id: &&String| {
        seen.rows.iter().any(|row| {
            &row.ticket_id == *id && row.state != TicketState::In.name() && row.state != TicketState::MovedOut.name()
        })
    };
    match made.filter(open) {
        Some(made) => {
            line.ticket = named(session, made, Some(&format!("is in {} to fix it", seen.release.version))).await?
        }
        None => line.fix = true,
    }
    Ok(())
}

/// Whether the newest pass looked at every ticket that is in now.
fn covers(seen: &Seen) -> bool {
    seen.look.pass.as_ref().is_some_and(|pass| seen.keys.iter().all(|key| pass.tickets.contains(key)))
}

/// Whether the newest pass is over, has looked at everything and left no bug open.
fn passed(seen: &Seen) -> bool {
    covers(seen)
        && seen.look.ask.is_empty()
        && seen
            .look
            .pass
            .as_ref()
            .is_some_and(|pass| pass.state == PassState::Done && (pass.bugs.is_empty() || !seen.look.left.is_empty()))
}

async fn pass_line(session: &Session, seen: &Seen, tickets_ok: bool, checks_ok: bool) -> Result<Line, Error> {
    const WORKS: &str = "QA and User tester are trying the whole app";
    let look = &seen.look;
    if !look.ask.is_empty() {
        return Ok(Line::with("last_pass", "failed", "Two last runs found bugs."));
    }
    let bug = look.pass.as_ref().and_then(|pass| pass.bugs.iter().find_map(|bug| bug.ticket.clone()));
    if let Some(made) = bug.filter(|_| look.left.is_empty()) {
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
    if passed(seen) {
        let mut line = Line::done("last_pass");
        let left = look.left.len();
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
        Some(pass) if pass.state == PassState::Failed => {
            let mut line = Line::with("last_pass", "failed", "The last pass did not finish.");
            line.retry = true;
            line
        }
        Some(pass) if pass.state == PassState::Rests => {
            let at = pass.resume_at.as_deref().and_then(|at| kb_ai::store::parse_iso(Some(at)));
            let at = at.map(|at| at.with_timezone(&chrono::Local).format("%H:%M").to_string()).unwrap_or_default();
            let text = format!("The usage limit is reached. The last pass goes on by itself shortly after {at}.");
            let mut line = Line::with("last_pass", "open", text);
            line.until = pass.resume_at.clone();
            line
        }
        _ => Line::with("last_pass", "work", WORKS),
    })
}

/// The list before Go as `GET /api/releases/{key}/before-go` gives it.
///
/// # Errors
/// An unknown release, git that cannot be asked, or a database error.
pub async fn before_go(key: &str) -> Result<Value, Error> {
    let session = database::session();
    let release = release_row(&session, key).await?;
    let state = rows::release_state(&release)?;
    let rows = rows::tickets_of(&session, key).await?;
    let keys = joined(&rows);
    let ticket = ticket::Entity::find_by_id(key).one(&session).await?;
    let ticket = ticket.ok_or_else(|| Error::NotFound(format!("Release {key} not found")))?;
    let look = of(&release);
    let seen = Seen { release, state, look, rows, keys, ticket };
    let done = matches!(seen.state, ReleaseState::HandedOver | ReleaseState::Released);
    let lines = if done {
        ["checks", "tickets", "last_pass", "notes", "findings", "pictures"].map(Line::done).to_vec()
    } else {
        lines(&session, &seen).await?
    };
    let after = done || seen.look.pass.as_ref().is_some_and(|pass| pass.state == PassState::Done) && covers(&seen);
    let pictures = pictures(&session, &seen.keys, &seen.look, after).await?;
    let ok = seen.state == ReleaseState::Ready && lines.iter().all(|line| line.ok);
    let route = super::go::route(&session, &seen.release).await?;
    let look = &seen.look;
    let can_change = super::may_change(&session, &seen.release.project_id).await.is_ok();
    let bugs: Vec<&str> = look.ask.iter().map(|bug| bug.title.as_str()).collect();
    Ok(json!({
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
        "closed_pr": look.closed_pr.filter(|_| seen.state == ReleaseState::Ready),
        "ci": if seen.state == ReleaseState::HandedOver { look.ci.clone() } else { Vec::new() },
        "sent": look.sent.as_ref().filter(|_| done),
        "can_change": can_change,
    }))
}

async fn lines(session: &Session, seen: &Seen) -> Result<Vec<Line>, Error> {
    let checks = checks_line(session, seen).await?;
    let tickets = tickets_line(seen);
    let pass = pass_line(session, seen, tickets.ok, checks.ok).await?;
    let fresh = |pass: &&Pass| pass.state == PassState::Done && covers(seen) && has_notes(&seen.ticket, &pass.at);
    let notes = if seen.look.pass.as_ref().filter(fresh).is_some() {
        Line::done("notes")
    } else {
        Line::with("notes", "open", "The writer drafts them as tickets join")
    };
    let mut all: Vec<String> = seen.keys.clone();
    all.extend(
        seen.rows.iter().filter(|row| row.state != "in" && row.state != "moved_out").map(|r| r.ticket_id.clone()),
    );
    all.push(seen.release.ticket_id.clone());
    let (open, on) = findings(session, &all).await?;
    let findings = if open > 0 {
        let many = if open == 1 { "finding" } else { "findings" };
        let text = format!("{open} open must-fix {many} on {}", on.join(", "));
        let mut line = Line::with("findings", "failed", text);
        fix_or_ticket(session, seen, &mut line).await?;
        line
    } else if seen.keys.is_empty() {
        Line::with("findings", "open", "Looked at once a ticket is in")
    } else {
        Line::done("findings")
    };
    let pictures = if passed(seen) {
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

/// Notes pictures the owner has opened; without `urls` every picture there is now.
///
/// # Errors
/// An unknown release, a person who may only read, or a database error.
pub async fn seen(key: &str, urls: Option<Vec<String>>) -> Result<(), Error> {
    let turn = turn(key);
    let _one = turn.lock().await;
    let session = database::session();
    for_change(&session, key).await?;
    let keys = joined(&rows::tickets_of(&session, key).await?);
    let shown = pictures(&session, &keys, &LastLook::default(), true).await?;
    let now: BTreeSet<String> = shown.into_iter().filter_map(|picture| picture.url).collect();
    let add: Vec<String> = match urls {
        Some(urls) => urls.into_iter().filter(|url| now.contains(url)).collect(),
        None => now.into_iter().collect(),
    };
    change(key, |look| look.opened.extend(add)).await
}

/// Asks for a new pass after one that did not finish.
///
/// # Errors
/// An unknown release, a person who may only read, or a database error.
pub async fn try_again(key: &str) -> Result<(), Error> {
    let turn = turn(key);
    let _one = turn.lock().await;
    for_change(&database::session(), key).await?;
    change(key, |look| {
        if look.pass.as_ref().is_some_and(|pass| matches!(pass.state, PassState::Failed | PassState::Rests)) {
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
    for bug in &mut bugs {
        let request = format!("{key}:pass:{run}:{}", bug.case);
        let inside = choice == Bugs::Build;
        let made = make(&session, &release, &bug.title, &bug.steps, &request, inside).await?;
        bug.ticket = inside.then_some(made);
    }
    change(key, |look| {
        look.ask.clear();
        look.bug_passes = 0;
        if choice == Bugs::Leave {
            look.left = bugs.iter().map(|bug| bug.title.clone()).collect();
        }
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
    // a second press finds the ticket the first one made
    if let Some(made) = of(&release).fixes.get(line).filter(|_| !found["ticket"].is_null()) {
        return Ok(made.clone());
    }
    if found["fix"] != true {
        return Err(Error::Refused("There is nothing to make a ticket for.".into()));
    }
    let text = found["text"].as_str().unwrap_or_default();
    let head = standing(&session, &release).await?.map(|(_, _, head)| head).unwrap_or_default();
    let title = format!("Release {}: {}", release.version, text.trim_end_matches('.'));
    let mut steps = format!("Release {} cannot go out: {text}\n", release.version);
    if line == "checks" {
        for row in checks::latest(&session, key).await?.into_iter().filter(|row| row.state == "failed") {
            steps.push_str(&format!("\n`{}` ended with:\n\n```\n{}\n```\n", row.command, row.tail));
        }
    }
    let request = format!("{key}:fix:{line}:{head}:{text}");
    let made = make(&session, &release, &title, &steps, &request, true).await?;
    let (line, fixed) = (line.to_string(), made.clone());
    change(key, |look| {
        look.fixes.insert(line, fixed);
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
    fn the_tickets_that_are_not_in_are_counted_by_what_happens_to_them() {
        let rows = [
            row("A", TicketState::AtWork),
            row("B", TicketState::Checking),
            row("C", TicketState::AtWork),
            row("D", TicketState::SetAside),
            row("E", TicketState::In),
            row("F", TicketState::MovedOut),
        ];
        assert_eq!(count_line(&rows).as_deref(), Some("3 at work, 1 set aside"));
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
