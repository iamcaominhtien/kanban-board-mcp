//! Go (issue #499): a release whose list is ticked goes out, by the project's hand-over setting. A pull request is
//! opened from the pushed release branch, or the branch is merged into the base branch on this computer. Nothing else
//! is published, and nothing goes before the owner asks for it.
//!
//! [`watch`] reads what became of the pull request: merged, the release is released; closed, it is ready again.

use std::collections::{HashMap, HashSet};
use std::sync::{LazyLock, Mutex, PoisonError};
use std::time::{Duration, Instant};

use kb_db::entities::{release, ticket};
use kb_db::sea_orm::EntityTrait;
use kb_db::{Session, database};
use regex::Regex;
use serde_json::Value;

use super::last_look::{self, Failed, HeldBack, LastLook, Sent};
use super::rows::{self, Change};
use super::states::{ReleaseEvent, ReleaseState};
use super::{Error, for_change, git, joining};
use crate::github::{self, Polled};
use crate::worktrees::{git_try, git_with};

/// How often the pull request of a handed over release is read.
const READ_EVERY: Duration = Duration::from_secs(30);
const PUSH_TIMEOUT_S: f64 = 180.0;
const GH_TIMEOUT_S: f64 = 120.0;

/// What a Go does with the release branch, after the project's hand-over setting.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Route {
    /// Merged into the base branch on this computer.
    Local,
    /// Pushed, with a pull request to the base branch.
    Pr,
    /// The setting hands a branch over and nothing else: Go has nothing it may do.
    Branch,
}

impl Route {
    pub fn name(self) -> &'static str {
        match self {
            Route::Local => "local",
            Route::Pr => "pr",
            Route::Branch => "branch",
        }
    }
}

/// The route of a release: the setting `pr`, `local` or `branch`; `auto` is a pull request when the repository has a
/// remote and a local merge when it has none.
pub(super) async fn route(session: &Session, release: &release::Model) -> Result<Route, Error> {
    let settings = kb_ai::store::get_settings(session, &release.project_id).await?;
    let ops = kb_ai::ops::get(Some(&settings));
    Ok(match ops["worktrees"]["handover"].as_str() {
        Some("local") => Route::Local,
        Some("pr") => Route::Pr,
        Some("branch") => Route::Branch,
        _ => {
            let repo = super::repo_of_release(session, release).await?;
            let remote = git_try(&repo, &["remote", "get-url", "origin"]).await;
            let there = remote.is_ok_and(|out| out.returncode == 0 && !out.stdout.trim().is_empty());
            if there { Route::Pr } else { Route::Local }
        }
    })
}

/// Whether the press found the release sent already.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Went {
    /// This press sent it.
    Sent,
    /// Somebody had pressed Go just before: their name.
    Already(String),
}

/// Sends a release whose list is ticked, for the person who pressed Go.
///
/// It runs in a task of its own: a page that is closed or reloaded must not stop git half way.
///
/// # Errors
/// An unknown release, a person who may only read, a list that is not all ticked, a release that is out already, git
/// or gh that would not (the release stays ready and the reason is kept for the page), a release that changed while it
/// was being sent, or a database error.
pub async fn go(key: &str, by: &str) -> Result<Went, Error> {
    let (key, by) = (key.to_string(), by.to_string());
    let task = kb_base::ctx::spawn(async move { send(&key, &by).await });
    task.await.map_err(|err| Error::Other(err.to_string()))?
}

async fn send(key: &str, by: &str) -> Result<Went, Error> {
    let turn = last_look::turn(key);
    // a press that had to wait for another one is told who won; a later one is refused
    let (_one, waited) = match turn.try_lock() {
        Ok(one) => (one, false),
        Err(_) => (turn.lock().await, true),
    };
    let session = database::session();
    let release = for_change(&session, key).await?;
    let state = rows::release_state(&release)?;
    let sent = last_look::of(&release).sent;
    match state {
        ReleaseState::HandedOver => return Ok(Went::Already(sent.map(|sent| sent.by).unwrap_or_default())),
        ReleaseState::Released => {
            return match sent.filter(|sent| sent.merged && waited) {
                Some(sent) => Ok(Went::Already(sent.by)),
                None => Err(Error::Refused(format!("Release {} is out already.", release.version))),
            };
        }
        ReleaseState::Ready => {}
        _ => return Err(Error::Refused("Go opens when the list above is ticked.".into())),
    }
    // what did not work last time says nothing about this press
    last_look::change(key, |look| (look.failed, look.held) = (None, None)).await?;
    let (now, head) = last_look::list(key).await?;
    let Some(head) = head.filter(|_| now["ok"] == true) else {
        let checks = &now["lines"][0];
        let moved = checks["text"].as_str().filter(|text| text.contains(" new commit"));
        return Err(Error::Refused(match moved {
            Some(text) => format!("Not sent: {text}. The list was read again."),
            None => "Go opens when the list above is ticked.".into(),
        }));
    };
    let route = route(&session, &release).await?;
    nothing_to_keep_out(&session, &release, &head, matches!(route, Route::Pr)).await?;
    let done = match route {
        Route::Branch => {
            return Err(Error::Refused(
                "This project hands over a branch only. Choose a pull request or a local merge to use Go.".into(),
            ));
        }
        Route::Local => merge(&session, &release, &head).await?,
        Route::Pr => hand_over(&session, &release, &head).await?,
    };
    let (number, url) = match done {
        Ok(pr) => pr,
        Err(failed) => {
            let text = failed_text(&release, &failed);
            last_look::change(key, |look| look.failed = Some(failed)).await?;
            return Err(Error::Refused(text));
        }
    };
    record(
        &session,
        &release,
        &head,
        Sent { by: by.to_string(), at: kb_base::time::now_iso(), merged: matches!(route, Route::Local) },
        (number, url),
    )
    .await
}

/// Refuses to send a release whose commits have a file that must never be pushed. `pushes` says that Go pushes; a
/// local merge sends only what the base branch has not.
async fn nothing_to_keep_out(
    session: &Session,
    release: &release::Model,
    head: &str,
    pushes: bool,
) -> Result<(), Error> {
    let Some(held) = held_at_go(session, release, head, pushes).await? else { return Ok(()) };
    let said = held.said.clone();
    last_look::change(&release.ticket_id, |look| look.held = Some(held)).await?;
    Err(Error::Refused(format!(
        "Not sent. {said} Or close this release and make a new one: each of its tickets is then asked to do that."
    )))
}

/// The files that hold a Go of the commit `head` back, but for those a person called fine.
async fn held_at_go(
    session: &Session,
    release: &release::Model,
    head: &str,
    pushes: bool,
) -> Result<Option<HeldBack>, Error> {
    let repo = super::repo_of_release(session, release).await?;
    let base = release.base_branch.as_str();
    // what the remote has is out already; without one, what the base branch has
    let pushed = format!("origin/{base}");
    let remote = format!("refs/remotes/{pushed}");
    let out = pushes && git::tip(&repo, &remote).await.map_err(last_look::other)?.is_some();
    let not = [if out { pushed.as_str() } else { base }];
    let found = crate::worktrees::in_history(&repo, head, &not).await.map_err(last_look::other)?;
    // what a person said is fine, ticket by ticket or at an earlier Go, holds nothing back
    let rows = rows::tickets_of(session, &release.ticket_id).await?;
    let said_at_go = last_look::of(release).fine;
    let fine: Vec<_> = rows.iter().flat_map(|row| rows::note_of(row).fine).chain(said_at_go).collect();
    let found = crate::worktrees::not_said_fine(&repo, head, &not, found, &fine).await.map_err(last_look::other)?;
    if found.is_empty() {
        return Ok(None);
    }
    let said = crate::worktrees::in_commits(&found);
    // every one of them, also those the sentence only counts: the page lists them where they are accepted
    let files = crate::worktrees::looked_at(&repo, head, &not, &found).await.map_err(last_look::other)?;
    Ok(Some(HeldBack { said, files }))
}

/// Writes down that `by`, a person, looked at the files the last Go was held back for and calls them fine. It counts for
/// those files with what they held then, and sends nothing: Go is still to be pressed. `seen` is the mark of the list
/// they were shown ([`joining::HeldShown`]).
///
/// # Errors
/// An unknown release, a person who may not, no Go that was held back for files it named, or files that are not the
/// ones `seen` stands for ([`Error::Refused`]).
pub async fn files_fine(key: &str, by: &str, seen: Option<&str>) -> Result<(), Error> {
    let turn = last_look::turn(key);
    let _one = turn.lock().await;
    let session = database::session();
    let release = for_change(&session, key).await?;
    let ready = rows::release_state(&release)? == ReleaseState::Ready;
    let Some(held) = last_look::of(&release).held.filter(|_| ready) else {
        return Err(Error::Refused("Press Go first: it names the files that hold the release back.".into()));
    };
    // looked at again at the click: what was committed since the Go is shown before anything counts
    let repo = super::repo_of_release(&session, &release).await?;
    let tip = git::tip(&repo, &release.branch).await.map_err(last_look::other)?;
    if let Some(head) = tip {
        let pushes = matches!(route(&session, &release).await?, Route::Pr);
        let now = held_at_go(&session, &release, &head, pushes).await?;
        if now.as_ref() != Some(&held) {
            let shown = now.clone();
            last_look::change(key, |look| look.held = shown).await?;
            return Err(Error::Refused(joining::LIST_CHANGED.into()));
        }
    }
    joining::seen_these(Some(&held), seen)?;
    // written down first: a word that cannot be traced does not count
    joining::note_who_called_fine(&release.ticket_id, by, &held.files).await?;
    last_look::change(key, |look| {
        look.fine.extend(held.files);
        look.held = None;
    })
    .await
}

/// Notes what went out: the commit `head` the list had ticked. When the release moved on while it was sent, it does
/// not count as sent, and only the pull request is kept.
async fn record(
    session: &Session,
    release: &release::Model,
    head: &str,
    by: Sent,
    (number, url): (Option<i32>, Option<String>),
) -> Result<Went, Error> {
    let repo = super::repo_of_release(session, release).await?;
    let tip = git::tip(&repo, &release.branch).await.map_err(last_look::other)?;
    let mut change = Change::open(&release.ticket_id).await?;
    let mut look = last_look::of(&change.release);
    // also a ticket that joined without moving the branch: the last run never saw it
    let keys = last_look::joined(&rows::tickets_of(&change.session, &release.ticket_id).await?);
    let as_checked =
        change.state()? == ReleaseState::Ready && tip.as_deref() == Some(head) && last_look::tried(&look, &keys);
    if number.is_some() {
        change.release.pr_number = number;
        change.release.pr_url = url;
    }
    look.failed = None;
    look.closed_pr = None;
    look.ci = Vec::new();
    if as_checked {
        let event = if by.merged { ReleaseEvent::GoLocal } else { ReleaseEvent::GoPullRequest };
        change.fire(event, None)?;
        look.sent = Some(by.clone());
        look.bug_passes = 0;
    }
    change.look(&look);
    change.save().await?;
    if as_checked {
        return Ok(Went::Sent);
    }
    let branch = &release.branch;
    let there = if by.merged {
        format!("{} has {branch}", release.base_branch)
    } else {
        format!("The pull request has {branch}")
    };
    Err(Error::Refused(format!(
        "{there} as it was checked. The release changed while it was sent: press Go again once the list is ticked."
    )))
}

/// The sentence of a Go that did not work, as the page says it.
fn failed_text(release: &release::Model, failed: &Failed) -> String {
    let (branch, base, detail) = (&release.branch, &release.base_branch, &failed.detail);
    match failed.kind.as_str() {
        "push_failed" => format!("Couldn't push. The release is still ready. {detail}"),
        "pr_failed" => format!("{branch} is pushed, but the pull request could not be opened. {detail}"),
        "dirty" => {
            format!("Couldn't merge: {base} has changes that are not committed. Nothing was changed. {detail}")
        }
        _ => format!("Couldn't merge. Nothing was changed. {detail}"),
    }
}

/// What a route gives: the number and address of the pull request, or why nothing came of it.
type Outcome = Result<(Option<i32>, Option<String>), Failed>;

async fn merge(session: &Session, release: &release::Model, head: &str) -> Result<Outcome, Error> {
    let repo = super::repo_of_release(session, release).await?;
    let message = format!("Merge release {}", release.version);
    Ok(match git::merge_into_base(&repo, head, &release.base_branch, &message).await {
        Ok(()) => Ok((None, None)),
        Err(git::NotMerged::Dirty(files)) => Err(Failed { kind: "dirty".into(), detail: git::named(&files) }),
        Err(git::NotMerged::Failed(why)) => Err(Failed { kind: "merge_failed".into(), detail: why }),
        // nothing failed: the list was about an older base branch, as when it moved before the press
        Err(git::NotMerged::Moved(commits)) => {
            let base = &release.base_branch;
            let moved = match commits {
                0 => format!("{base} has new commits"),
                _ => last_look::new_commits(base, commits),
            };
            return Err(Error::Refused(format!("Not sent: {moved}. The list was read again.")));
        }
    })
}

/// What git or gh said that is worth showing: the lines of the remote or of the error, without a password and at most
/// `SAID_MAX` characters, ending in `…` when cut.
fn said(text: &str) -> String {
    const SAID_MAX: usize = 300;
    // greedy to the last `@` before the path: a password may hold one of its own
    static LOGIN: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"://[^/\s]+@").expect("a fixed pattern"));
    let lines: Vec<&str> = text.lines().map(str::trim).filter(|line| !line.is_empty()).collect();
    // ssh writes `ERROR:`, git `error:`; a line with nothing after its head (`remote:`) tells nothing
    let tells = |line: &str, head: &str| {
        let parts = line.split_at_checked(head.len());
        parts.is_some_and(|(start, rest)| start.eq_ignore_ascii_case(head) && !rest.trim().is_empty())
    };
    let told = ["remote:", "error:", "fatal:", "gh:"].into_iter().find_map(|head| {
        let told: Vec<&str> = lines.iter().copied().filter(|line| tells(line, head)).collect();
        (!told.is_empty()).then(|| told.join(" "))
    });
    // without a line that tells, the message is all of it: its last line alone reads as a cut piece
    let line = kb_base::secrets::redact(&told.unwrap_or_else(|| lines.join(" ")));
    let line = LOGIN.replace_all(&line, "://••••@");
    if line.chars().count() <= SAID_MAX {
        return line.into_owned();
    }
    line.chars().take(SAID_MAX - 1).chain(['…']).collect()
}

const NOT_ON_GITHUB: &str = "origin is not on GitHub, so no pull request can be opened from here.";

/// What gh said, in plain words for the three things a person can set right.
fn gh_said(text: &str) -> String {
    let lower = text.to_ascii_lowercase();
    if lower.contains("known github host") {
        NOT_ON_GITHUB.into()
    } else if lower.contains("gh auth login") {
        "gh is not signed in to GitHub on this computer.".into()
    } else if lower.contains("no such file or directory: 'gh'") {
        "gh, GitHub's command line tool, is not installed on this computer.".into()
    } else {
        said(text)
    }
}

/// Pushes the commit `head` to the release branch and opens its pull request, unless the one of an earlier Go is
/// still open.
async fn hand_over(session: &Session, release: &release::Model, head: &str) -> Result<Outcome, Error> {
    let repo = super::repo_of_release(session, release).await?;
    let branch = &release.branch;
    let failed = |kind: &str, text: &str| {
        let detail = if kind == "pr_failed" { gh_said(text) } else { said(text) };
        Err(Failed { kind: kind.into(), detail })
    };
    let spec = format!("{head}:refs/heads/{branch}");
    match git_with(&repo, &["push", "origin", &spec], PUSH_TIMEOUT_S, false).await {
        Ok(out) if out.returncode == 0 => {}
        Ok(out) => return Ok(failed("push_failed", &out.problem())),
        Err(err) => return Ok(failed("push_failed", &err.to_string())),
    }
    if let Some(number) = release.pr_number {
        match read(&repo, number).await {
            Ok(Polled::Read { state, .. }) if state == "open" => {
                return Ok(Ok((Some(number), release.pr_url.clone())));
            }
            Ok(Polled::Read { .. }) => {}
            Ok(Polled::Error(why)) => return Ok(failed("pr_failed", &why)),
            Err(why) => return Ok(failed("pr_failed", &why.to_string())),
        }
    }
    let ticket = ticket::Entity::find_by_id(release.ticket_id.as_str()).one(session).await?;
    let (name, notes) = ticket
        .as_ref()
        .map(|ticket| {
            let notes = last_look::notes_of(&ticket.comments).map(|(_, text)| text).unwrap_or_default();
            (ticket.title.clone(), notes)
        })
        .unwrap_or_default();
    let title = format!("Release {}: {name}", release.version);
    let args = ["pr", "create", "--base", &release.base_branch, "--head", branch, "--title", &title, "--body", &notes];
    let (code, text) = github::gh(&args, &repo, GH_TIMEOUT_S).await;
    // gh refuses a second one for the same branch, and its words hold the address of the first
    static ADDRESS: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"https://[^\s]+/pull/(\d+)").expect("a fixed pattern"));
    let found = ADDRESS.captures(&text).and_then(|found| {
        let number: i32 = found[1].parse().ok()?;
        Some((Some(number), Some(found[0].to_string())))
    });
    Ok(match found {
        Some(pr) if code == 0 || text.contains("already exists") => Ok(pr),
        // gh asks to be signed in before it looks at the remote: neither that nor installing it helps with a folder
        _ if about_gh_itself(&text) && origin_is_folder(&repo).await => {
            Err(Failed { kind: "pr_failed".into(), detail: NOT_ON_GITHUB.into() })
        }
        _ => failed("pr_failed", &text),
    })
}

/// Whether the advice for these words would be to sign gh in or to install it.
fn about_gh_itself(text: &str) -> bool {
    let said = gh_said(text);
    said.starts_with("gh is not signed in") || said.starts_with("gh, GitHub's command line tool")
}

/// Whether `origin` of `repo` is a folder on this computer, so that no pull request can be opened for it.
async fn origin_is_folder(repo: &str) -> bool {
    let url = git_with(repo, &["remote", "get-url", "origin"], PUSH_TIMEOUT_S, false).await;
    url.is_ok_and(|out| out.returncode == 0 && is_folder(out.stdout.trim()))
}

/// Whether a remote's address is a path: not `scheme://…` and not `host:path`. `C:\…` is a path too.
fn is_folder(url: &str) -> bool {
    if url.starts_with("file://") {
        return true;
    }
    !url.contains("://") && url.find(':').is_none_or(|colon| colon < 2 || url[..colon].contains(['/', '\\']))
}

/// The pull request as gh shows it now.
async fn read(repo: &str, number: i32) -> Result<Polled, Error> {
    let number = number.to_string();
    let args = ["pr", "view", &number, "--json", "state,statusCheckRollup,headRefName,baseRefName,url"];
    let (code, text) = github::gh(&args, repo, GH_TIMEOUT_S).await;
    if code != 0 {
        return Ok(Polled::Error(text));
    }
    let data: Value = serde_json::from_str(&text).map_err(|err| Error::Other(err.to_string()))?;
    github::shape_poll(&data, &HashSet::new()).map_err(|err| Error::Other(err.to_string()))
}

/// Whether the pull request of `key` is due to be read, and notes that it is read now.
fn due(key: &str) -> bool {
    static READ: LazyLock<Mutex<HashMap<String, Instant>>> = LazyLock::new(Default::default);
    let mut read = READ.lock().unwrap_or_else(PoisonError::into_inner);
    let due = read.get(key).is_none_or(|at| at.elapsed() >= kb_base::time::nap(READ_EVERY));
    if due {
        read.insert(key.to_string(), Instant::now());
    }
    due
}

/// Looks at the pull request of a release, at most once in [`READ_EVERY`], in a task of its own: a slow `gh` holds
/// no release up.
pub(super) fn watch_apart(release: release::Model) {
    drop(kb_base::ctx::spawn(async move {
        if let Err(err) = watch(&release).await {
            tracing::warn!(target: "kanban.ai.releases", "Release {} was not watched: {err}", release.version);
        }
    }));
}

/// A handed over release follows its pull request. Any other one forgets a pull request that is not open any more, so
/// that the page does not call it open.
async fn watch(release: &release::Model) -> Result<(), Error> {
    let key = &release.ticket_id;
    let Some(number) = release.pr_number.filter(|_| due(key)) else { return Ok(()) };
    let session = database::session();
    let repo = super::repo_of_release(&session, release).await?;
    let (state, ci, failing) = match read(&repo, number).await? {
        Polled::Read { state, ci, failing, .. } => (state, ci, failing),
        Polled::Error(why) => {
            tracing::warn!(target: "kanban.ai.releases", "Pull request #{number} was not read: {}", said(&why));
            return Ok(());
        }
    };
    let event = match state.as_str() {
        "merged" => ReleaseEvent::PullRequestMerged,
        "closed" => ReleaseEvent::PullRequestClosed,
        _ => {
            let red = if ci == "red" { names_of(&failing) } else { Vec::new() };
            return last_look::change(key, |look: &mut LastLook| look.ci = red).await;
        }
    };
    let mut change = Change::open(key).await?;
    // a Go in the meantime may have opened another one
    if change.release.pr_number != Some(number) {
        return Ok(());
    }
    let handed_over = change.state()? == ReleaseState::HandedOver;
    if handed_over {
        change.fire(event, None)?;
    }
    let mut look = last_look::of(&change.release);
    look.ci = Vec::new();
    let closed = event == ReleaseEvent::PullRequestClosed;
    if handed_over && closed {
        look.closed_pr = Some(number);
    }
    if closed || !handed_over {
        change.release.pr_number = None;
        change.release.pr_url = None;
    }
    change.look(&look);
    change.save().await
}

/// The names of the failing checks: a check run has `name`, a commit status `context`.
fn names_of(failing: &[Value]) -> Vec<String> {
    let name =
        |check: &Value| check["name"].as_str().or_else(|| check["context"].as_str()).unwrap_or("a check").to_string();
    failing.iter().map(name).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_remote_that_is_a_path_is_a_folder_and_an_address_is_not() {
        for folder in ["/srv/git/app.git", "../app", "file:///srv/app.git", "C:\\git\\app", "./a:b"] {
            assert!(super::is_folder(folder), "{folder}");
        }
        for address in ["https://github.com/o/r.git", "git@github.com:o/r.git", "ssh://git@host/o/r", "host:o/r"] {
            assert!(!super::is_folder(address), "{address}");
        }
    }

    #[test]
    fn what_git_said_is_one_line_without_the_password() {
        let push = "To https://me:s3cret@example.com/r.git\n ! [remote rejected] x\nerror: failed to push to \
                    'https://me:s3cret@example.com/r.git'";
        assert_eq!(said(push), "error: failed to push to 'https://••••@example.com/r.git'");
        assert_eq!(
            said("hint\nremote: Permission to the repository was denied\nerror: no"),
            "remote: Permission to the repository was denied"
        );
        assert_eq!(
            said("gh: could not create pull request: HTTP 502\n"),
            "gh: could not create pull request: HTTP 502"
        );
        // a message of more than one line is not cut to its last one
        assert_eq!(said("no such thing here.\nTry another.\n"), "no such thing here. Try another.");
    }

    #[test]
    fn what_gh_said_about_the_things_a_person_can_set_right_is_said_plainly() {
        let elsewhere = "none of the git remotes configured for this repository point to a known GitHub host. To tell \
                         gh about a new GitHub host, please use `gh auth login`";
        assert_eq!(gh_said(elsewhere), "origin is not on GitHub, so no pull request can be opened from here.");
        let signed_out = "To get started with GitHub CLI, please run:  gh auth login";
        assert_eq!(gh_said(signed_out), "gh is not signed in to GitHub on this computer.");
        let missing = "[Errno 2] No such file or directory: 'gh'";
        assert_eq!(gh_said(missing), "gh, GitHub's command line tool, is not installed on this computer.");
        assert_eq!(gh_said("gh: HTTP 502"), "gh: HTTP 502");
    }

    #[test]
    fn a_rejection_of_several_lines_is_said_whole_and_a_cut_one_shows_it_is_cut() {
        // a server may open its refusal with an empty `remote:` line
        let hook = "remote:\nremote: GitLab: You are not allowed to push.\nremote: Ask a maintainer.\nremote:\n\
                    error: failed to push some refs";
        assert_eq!(said(hook), "remote: GitLab: You are not allowed to push. remote: Ask a maintainer.");
        // nothing after the head anywhere: all of it
        assert_eq!(said("remote:\nsomething broke"), "remote: something broke");
        let long = said(&format!("gh: {}", "word ".repeat(100)));
        assert_eq!((long.chars().count(), long.ends_with('…')), (300, true), "{long}");
    }

    #[test]
    fn a_password_with_an_at_sign_is_hidden_whole() {
        let said = said("fatal: unable to access 'https://bob:p@ss-w0rd@host.invalid/a@b'");
        assert_eq!(said, "fatal: unable to access 'https://••••@host.invalid/a@b'");
    }
}
