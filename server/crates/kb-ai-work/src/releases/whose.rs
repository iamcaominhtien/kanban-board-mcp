//! Whose commits a branch holds: the board hands nothing over with the code of another ticket in it.
//!
//! Git does not note who made a commit on which branch, but a branch's reflog says how each commit got there: it was
//! made on the branch (a commit, a cherry-pick, the merge commit itself), or it arrived (a merge, a reset, a rebase
//! onto something). A commit that arrived and is not in the base branch is traced to a ticket: its reflog made it, the
//! board noted it, the merge names its branch, or its branch still holds it. What arrived from an ordinary branch is
//! nobody's ticket. What is left after that cannot be told, and then the board holds back and says so.
//!
//! It lets go as soon as the base branch holds that code, by its commits or, after a squash merge, by its files.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::sync::LazyLock;

use kb_base::pytext;
use kb_db::Session;
use kb_db::entities::{ai_worktree, board_commit, release, release_ticket, ticket};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter};
use regex::Regex;

use super::states::{ReleaseState, TicketState};
use super::{Error, git, rows};
use crate::worktrees::{git_try, git_with};

/// The most a look at `origin` may take, in seconds.
const FETCH_TIMEOUT_S: f64 = 20.0;
/// How far back a squash merge is looked for on the base branch.
const SQUASH_LOOK: &str = "--max-count=50";
/// How many ends of what was found are compared with the base branch by their files.
const MOST_HEADS: usize = 10;
/// How many places a ticket branch was at are compared with the files of the branch that is looked at.
const MOST_STATES: usize = 50;
/// The words of git for a branch that a rebase of another branch moved.
const MOVED_ALONG: &str = "rewritten during rebase";
/// How many commits or files one git command is given.
const AT_ONCE: usize = 200;

/// The ticket's key in the name of a branch the board made.
static KEY_IN_NAME: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?:^|[\s'/])ai/([A-Za-z][A-Za-z0-9]*-[A-Za-z0-9]+)").expect("a fixed pattern"));
/// The name a merge, a reset or a new branch took its commits from.
static SOURCE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"^(?:merge |reset: moving to |branch: Created from |Merge branch '|Merge remote-tracking branch ')([^\s':]+)",
    )
    .expect("a fixed pattern")
});

struct Commit {
    parents: Vec<String>,
    /// Author, author date and subject: what a rebase and a cherry-pick keep.
    kept: (String, String, String),
    /// The files it changed; none for a merge.
    files: Vec<String>,
    /// When it was made on a branch, in seconds: a rebase and an amend move this on, the author date of `kept` stays.
    committed: i64,
}

impl Commit {
    /// Whether the two look like one commit made again with another message.
    fn reworded(&self, other: &Commit) -> bool {
        self.kept.0 == other.kept.0 && self.kept.1 == other.kept.1 && self.files == other.files
    }
}

/// How a commit got onto a branch.
#[derive(Clone)]
enum How {
    /// Made there.
    Own,
    /// Made there as a copy of another commit.
    Copy,
    /// It came from elsewhere; the words of git say how.
    Arrived(String),
}

/// The branch that is looked at.
struct Look<'a> {
    repo: &'a str,
    /// The worktree of the branch.
    folder: &'a str,
    /// The ticket, or the release, whose branch it is.
    key: &'a str,
    branch: &'a str,
    base: &'a str,
    /// The commits to hand over, the first one the branch itself.
    tips: Vec<String>,
    /// Commits that are handed over already: the branch of the release that is joined, the merges of its tickets.
    had: Vec<String>,
}

/// What a branch holds that it did not make.
#[derive(Default)]
struct Others {
    /// Other tickets, each with its commits.
    tickets: BTreeMap<String, Vec<String>>,
    /// Commits whose ticket cannot be told.
    unknown: Vec<String>,
    /// Whether one of those tickets holds commits this branch made, so that neither can be finished first.
    both_ways: bool,
}

impl Others {
    fn is_empty(&self) -> bool {
        self.tickets.is_empty() && self.unknown.is_empty()
    }
}

/// The entries of a reflog, newest first: where the ref was, and the words of git for how it got there.
type Log = Vec<(String, String)>;

/// Every branch of the repository, and which of them belong to a ticket.
struct Refs {
    /// Ticket branches, here and at a remote: the ticket, the full ref, its commit.
    tickets: Vec<(String, String, String)>,
    /// Ordinary branches: neither a ticket's nor a release's.
    ordinary: Vec<String>,
    /// The commit the branch itself has at `origin`.
    own_origin: Option<String>,
}

async fn lines(repo: &str, args: &[&str]) -> Result<Vec<String>, Error> {
    let out = git_try(repo, args).await?;
    if out.returncode != 0 {
        let what = args.first().copied().unwrap_or_default();
        return Err(Error::Refused(format!("git {what} failed in {repo}")));
    }
    Ok(out.stdout.lines().map(str::to_string).collect())
}

async fn refs(session: &Session, look: &Look<'_>) -> Result<Refs, Error> {
    let trees = ai_worktree::Entity::find().filter(ai_worktree::Column::Repo.eq(look.repo)).all(session).await?;
    let known: HashMap<String, String> = trees.into_iter().map(|tree| (tree.branch, tree.ticket_id)).collect();
    let releases = release::Entity::find().all(session).await?;
    let releases: HashSet<String> = releases.into_iter().map(|release| release.branch).collect();
    let format = "--format=%(refname)%00%(objectname)";
    let mut found = Refs { tickets: Vec::new(), ordinary: Vec::new(), own_origin: None };
    for line in lines(look.repo, &["for-each-ref", format, "refs/heads", "refs/remotes"]).await? {
        let Some((full, id)) = line.split_once('\0') else { continue };
        let name = full.strip_prefix("refs/heads/").map(Some).unwrap_or_else(|| {
            full.strip_prefix("refs/remotes/").and_then(|rest| rest.split_once('/').map(|(_, name)| name))
        });
        let Some(name) = name else { continue };
        if name == look.branch {
            if full.starts_with("refs/remotes/origin/") {
                found.own_origin = Some(id.to_string());
            }
            continue;
        }
        let key = known.get(name).cloned().or_else(|| key_in(name));
        match key {
            Some(key) if key != look.key => found.tickets.push((key, full.to_string(), id.to_string())),
            None if !releases.contains(name) && name != "HEAD" => found.ordinary.push(id.to_string()),
            _ => {}
        }
    }
    Ok(found)
}

fn key_in(text: &str) -> Option<String> {
    KEY_IN_NAME.captures(text).map(|found| found[1].to_string())
}

/// The commits reachable from `from` that are not in `without`, each with its parents.
async fn graph(repo: &str, from: &[String], without: &[String]) -> Result<HashMap<String, Commit>, Error> {
    let mut found = HashMap::new();
    // in pieces: a command line holds only so much, on Windows 32 thousand characters
    for some in from.chunks(AT_ONCE) {
        let format = "--format=%x01%H%x00%P%x00%ct%x00%ae%x00%at%x00%s";
        let mut args = vec!["log", "--ignore-missing", "--no-renames", "--name-only", format];
        args.extend(some.iter().map(String::as_str));
        args.push("--not");
        args.extend(without.iter().map(String::as_str));
        args.push("--");
        let all = lines(repo, &args).await?.join("\n");
        for record in all.split('\u{1}').skip(1) {
            let mut said = record.lines();
            let mut parts = said.next().unwrap_or_default().splitn(6, '\0');
            let mut next = || parts.next().unwrap_or_default().to_string();
            let (id, parents, committed) = (next(), next(), next().parse().unwrap_or_default());
            let kept = (next(), next(), next());
            let parents = parents.split_whitespace().map(str::to_string).collect();
            let files = said.filter(|file| !file.is_empty()).map(str::to_string).collect();
            found.insert(id, Commit { parents, kept, files, committed });
        }
    }
    Ok(found)
}

/// The commits of `graph` that `from` holds, leaving out `seen` and what only those lead to.
fn reach(graph: &HashMap<String, Commit>, from: &str, seen: &HashSet<String>) -> Vec<String> {
    let mut found = Vec::new();
    let mut taken = HashSet::new();
    let mut next = vec![from.to_string()];
    while let Some(id) = next.pop() {
        let Some(commit) = graph.get(&id) else { continue };
        if seen.contains(&id) || !taken.insert(id.clone()) {
            continue;
        }
        next.extend(commit.parents.iter().cloned());
        found.push(id);
    }
    found
}

/// How each commit got onto the branch, from its reflog (newest entry first). One that is in no entry has no answer.
fn story(graph: &HashMap<String, Commit>, log: &[(String, String)]) -> HashMap<String, How> {
    let mut how: HashMap<String, How> = HashMap::new();
    let mut seen = HashSet::new();
    let mut before: Option<&str> = None;
    for (at, (tip, said)) in log.iter().rev().enumerate() {
        let new = reach(graph, tip, &seen);
        // the oldest entry that is left does not say how what is under it came: git forgets old entries
        let cut_off = at == 0 && !said.starts_with("branch: ");
        let arrived = said_of(graph, tip, said);
        for id in &new {
            let is_tip = id == tip;
            let made = if is_tip { made_here(said, before.and_then(|old| how.get(old))) } else { None };
            let entry = match made {
                Some(entry) => Some(entry),
                None if cut_off => None,
                None if said.contains("(finish): ") || said.contains(MOVED_ALONG) => rewritten(graph, &how, said, id),
                None => Some(How::Arrived(arrived.clone())),
            };
            if let Some(entry) = entry {
                how.insert(id.clone(), entry);
            }
        }
        seen.extend(new);
        before = Some(tip);
    }
    how
}

/// What the newest commit of a reflog entry is when it was made by that very step.
fn made_here(said: &str, old: Option<&How>) -> Option<How> {
    if said.starts_with("commit (amend)") {
        return Some(old.cloned().unwrap_or(How::Own));
    }
    if said.starts_with("cherry-pick") || said.starts_with("commit (cherry-pick)") {
        return Some(How::Copy);
    }
    let made = said.starts_with("commit") || said.starts_with("revert") || said.starts_with("am:");
    let merged = (said.starts_with("merge ") || said.starts_with("pull")) && said.contains("Merge made by");
    (made || merged).then_some(How::Own)
}

/// The words that say where the other commits of an entry came from: for a merge made with `git commit`, its message.
fn said_of(graph: &HashMap<String, Commit>, tip: &str, said: &str) -> String {
    match graph.get(tip) {
        Some(commit) if said.starts_with("commit") => commit.kept.2.clone(),
        _ => said.to_string(),
    }
}

/// A commit a rebase left: one of what it was put on, or a new copy of one the branch had. A copy keeps its author and
/// the date; the message too, unless somebody changed it on the way.
fn rewritten(graph: &HashMap<String, Commit>, how: &HashMap<String, How>, said: &str, id: &str) -> Option<How> {
    // a branch that a rebase of another one moved along says neither where it was put nor anything else
    let onto = said.contains("(finish): ").then(|| said.rsplit(' ').next().unwrap_or_default());
    if onto.is_some_and(|onto| reach(graph, onto, &HashSet::new()).iter().any(|under| under == id)) {
        return Some(How::Arrived(said.to_string()));
    }
    let kept = &graph.get(id)?.kept;
    let alike = |same: &dyn Fn(&Commit) -> bool| {
        let old = how.iter().filter(|(old, _)| *old != id && graph.get(*old).is_some_and(same));
        old.map(|(_, how)| how).collect::<Vec<_>>()
    };
    let mut was = alike(&|old| old.kept == *kept);
    if was.is_empty() {
        let commit = &graph[id];
        was = alike(&|old| old.reworded(commit));
    }
    let arrived = was.iter().find(|how| matches!(how, How::Arrived(_)));
    let found = arrived.or(was.first()).map(|how| (*how).clone());
    Some(found.unwrap_or_else(|| if onto.is_some() { How::Own } else { How::Arrived(said.to_string()) }))
}

/// Where a ref was, newest first, each with the words of git for how it got there.
async fn reflog_of(repo: &str, full: &str) -> Result<Vec<(String, String)>, Error> {
    let found = lines(repo, &["log", "-g", "--format=%H%x00%gs", full, "--"]).await?;
    Ok(found.iter().filter_map(|line| line.split_once('\0')).map(|(a, b)| (a.to_string(), b.to_string())).collect())
}

/// The reflogs of the other ticket branches here, by their full names.
async fn their_logs(repo: &str, refs: &Refs) -> Result<HashMap<String, Log>, Error> {
    let mine = refs.tickets.iter().map(|(_, full, _)| full.as_str()).filter(|full| full.starts_with("refs/heads/"));
    let mine: Vec<&str> = mine.collect();
    let mut found: HashMap<String, Log> = HashMap::new();
    for some in mine.chunks(AT_ONCE) {
        let mut args = vec!["log", "-g", "--format=%gD%x00%H%x00%gs"];
        args.extend(some);
        args.push("--");
        for line in lines(repo, &args).await? {
            let mut parts = line.splitn(3, '\0');
            let (Some(name), Some(id), Some(said)) = (parts.next(), parts.next(), parts.next()) else { continue };
            let full = name.split("@{").next().unwrap_or_default().to_string();
            found.entry(full).or_default().push((id.to_string(), said.to_string()));
        }
    }
    Ok(found)
}

/// The commits each of the other ticket branches made itself, also those a rebase made again; and those among them
/// that are no copy of another one.
fn made_by(
    graph: &HashMap<String, Commit>,
    refs: &Refs,
    logs: &HashMap<String, Log>,
) -> (HashMap<String, String>, HashSet<String>) {
    let mut made = HashMap::new();
    let mut originals = HashSet::new();
    for (key, full, _) in &refs.tickets {
        let Some(log) = logs.get(full) else { continue };
        for (id, how) in story(graph, log) {
            if matches!(how, How::Own) {
                originals.insert(id.clone());
            }
            if matches!(how, How::Own | How::Copy) {
                made.insert(id, key.clone());
            }
        }
    }
    (made, originals)
}

/// The commits on the first-parent line of `tip`.
fn main_line(graph: &HashMap<String, Commit>, tip: &str) -> HashSet<String> {
    let mut found = HashSet::new();
    let mut next = graph.get_key_value(tip);
    while let Some((id, commit)) = next {
        found.insert(id.clone());
        next = commit.parents.first().and_then(|parent| graph.get_key_value(parent));
    }
    found
}

/// What [`ticket_of`] is asked with.
struct Known<'a> {
    look: &'a Look<'a>,
    refs: Refs,
    graph: HashMap<String, Commit>,
    how: HashMap<String, How>,
    made: HashMap<String, String>,
    /// Those of `made` that are no copy of another commit.
    originals: HashSet<String>,
    noted: HashMap<String, String>,
    /// What the ordinary branches hold.
    ordinary: HashSet<String>,
    /// What `origin` got from somebody else: it came with a fetch or a pull, not with a push from here.
    fetched: HashSet<String>,
    /// The commits made in the folder of the branch, also off it: with a detached HEAD, on a branch for a moment.
    in_folder: HashSet<String>,
    /// What each other ticket's branches hold, and the first-parent line of them.
    held: BTreeMap<String, (HashSet<String>, HashSet<String>)>,
    /// The first-parent line of the branch that is looked at.
    own_line: HashSet<String>,
    /// Commits that are on the second side of a merge.
    sides: HashSet<String>,
}

enum Whose {
    Nobody,
    Ticket(String),
    Unknown,
}

/// Where the commit `id` was copied from, by what `same` compares: `Some(None)` from this branch itself, `None` when
/// from nowhere that is known.
fn copied_from(known: &Known<'_>, id: &str, same: impl Fn(&Commit) -> bool) -> Option<Option<String>> {
    let alike = |other: &str| other != id && known.graph.get(other).is_some_and(&same);
    if known.how.iter().any(|(other, how)| matches!(how, How::Own) && alike(other)) {
        return Some(None);
    }
    let original = known.originals.iter().find(|other| alike(other))?;
    known.made.get(original).map(|key| Some(key.clone()))
}

fn whose(known: &Known<'_>, id: &str) -> Whose {
    let Some(commit) = known.graph.get(id) else { return Whose::Nobody };
    let said = match known.how.get(id) {
        Some(How::Own) => return Whose::Nobody,
        Some(How::Copy) => {
            // by what a copy keeps; then, as the message may have been changed on the way, by author and date alone,
            // and in doubt it is the other ticket's
            let found = copied_from(known, id, |other| other.kept == commit.kept);
            let found = found.or_else(|| {
                let theirs = known.originals.iter().find(|other| {
                    other.as_str() != id && known.graph.get(*other).is_some_and(|other| other.reworded(commit))
                });
                theirs.and_then(|other| known.made.get(other)).map(|key| Some(key.clone()))
            });
            return found.flatten().map_or(Whose::Nobody, Whose::Ticket);
        }
        Some(How::Arrived(said)) => Some(said.as_str()),
        None => None,
    };
    if let Some(key) = known.made.get(id).or_else(|| known.noted.get(id)) {
        return Whose::Ticket(key.clone());
    }
    // "Merge branch 'a' into b" takes from a
    let from = said.map(|said| said.split(" into ").next().unwrap_or_default());
    if let Some(key) = from.and_then(key_in).filter(|key| key != known.look.key) {
        return Whose::Ticket(key);
    }
    // a copy of another ticket's commit that came over a branch of nobody's, made there for a moment
    if let Some(Some(key)) = copied_from(known, id, |other| other.kept == commit.kept) {
        return Whose::Ticket(key);
    }
    if known.ordinary.contains(id) || said.is_some_and(|said| harmless(known, said, id)) {
        return Whose::Nobody;
    }
    let holder = known.held.iter().find(|(_, (all, line))| {
        all.contains(id) && (said.is_some() || !known.own_line.contains(id) || line.contains(id))
    });
    if let Some((key, _)) = holder {
        return Whose::Ticket(key.clone());
    }
    // with no word of how it came, only what a merge brought in is somebody else's
    let nobody_else = (said.is_none() && !known.sides.contains(id)) || known.in_folder.contains(id);
    if nobody_else { Whose::Nobody } else { Whose::Unknown }
}

/// Whether the commit came from the branch itself at `origin`, or from a branch that is no ticket's.
fn harmless(known: &Known<'_>, said: &str, id: &str) -> bool {
    let onto = said.starts_with("pull") || said.contains("(finish): ");
    if known.fetched.contains(id) && (onto || said.contains(&format!("origin/{}", known.look.branch))) {
        return true;
    }
    let Some(name) = SOURCE.captures(said).map(|found| found[1].to_string()) else { return false };
    // a commit id, or a name that stands for "what I had a moment ago", says nothing
    let nameless = (name.len() >= 7 && name.chars().all(|c| c.is_ascii_hexdigit()))
        || name.ends_with("FETCH_HEAD")
        || name.ends_with("ORIG_HEAD")
        || name.contains('~')
        || name.contains('^')
        || name.contains('@')
        || (name == "HEAD" && !said.starts_with("branch: "));
    !nameless && key_in(&name).is_none()
}

/// The base branch here and at `origin`, those of them that are there.
async fn bases(repo: &str, base: &str) -> Result<Vec<String>, Error> {
    let mut found = Vec::new();
    for name in [format!("refs/heads/{base}"), format!("refs/remotes/origin/{base}")] {
        found.extend(git::commit(repo, &name).await?);
    }
    if found.is_empty() {
        found.extend(git::commit(repo, base).await?);
    }
    Ok(found)
}

/// `base`, or when that branch is gone (a stacked start whose first ticket is done) the main branch of the repository.
async fn base_there(repo: &str, base: &str) -> Result<String, Error> {
    if !bases(repo, base).await?.is_empty() {
        return Ok(base.to_string());
    }
    let head = git_try(repo, &["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"]).await?;
    let head = pytext::strip(&head.stdout).strip_prefix("refs/remotes/origin/").map(str::to_string);
    for name in head.into_iter().chain(["main".to_string(), "master".to_string()]) {
        if !bases(repo, &name).await?.is_empty() {
            return Ok(name);
        }
    }
    Err(Error::Refused(format!("the base branch {base} is not there")))
}

async fn noted(session: &Session, key: &str) -> Result<HashMap<String, String>, Error> {
    let rows = board_commit::Entity::find().filter(board_commit::Column::TicketId.ne(key)).all(session).await?;
    Ok(rows.into_iter().map(|row| (row.sha, row.ticket_id)).collect())
}

async fn others(session: &Session, look: &Look<'_>) -> Result<Others, Error> {
    let bases = bases(look.repo, look.base).await?;
    if bases.is_empty() {
        // without it the whole history would be walked
        return Err(Error::Refused(format!("the base branch {} is not there", look.base)));
    }
    let mut without = bases.clone();
    without.extend(look.had.iter().cloned());
    if graph(look.repo, &look.tips, &without).await?.is_empty() {
        return Ok(Others::default());
    }
    let refs = refs(session, look).await?;
    let log = reflog_of(look.repo, &format!("refs/heads/{}", look.branch)).await?;
    // what the base branch had once is the base's, also after somebody rewrote it
    let mut had_by_base = Vec::new();
    for name in [format!("refs/heads/{}", look.base), format!("refs/remotes/origin/{}", look.base)] {
        if git::commit(look.repo, &name).await?.is_some() {
            had_by_base.extend(reflog_of(look.repo, &name).await?.into_iter().map(|(id, _)| id));
        }
    }
    let mut from = look.tips.clone();
    from.extend(log.iter().map(|(id, _)| id.clone()));
    from.extend(refs.tickets.iter().map(|(_, _, id)| id.clone()));
    from.extend(refs.ordinary.iter().cloned());
    from.extend(had_by_base.iter().cloned());
    let logs = their_logs(look.repo, &refs).await?;
    from.extend(logs.values().flatten().map(|(id, _)| id.clone()));
    // a folder that is gone tells nothing
    let folder_log = reflog_of(look.folder, "HEAD").await.unwrap_or_default();
    from.extend(folder_log.iter().map(|(id, _)| id.clone()));
    from.extend(refs.own_origin.iter().cloned());
    from.sort();
    from.dedup();
    let graph = graph(look.repo, &from, &without).await?;
    let mut known = known(session, look, refs, graph, &log, &logs, &folder_log).await?;
    for id in &had_by_base {
        let had = reach(&known.graph, id, &known.ordinary);
        known.ordinary.extend(had);
    }
    let new: HashSet<String> = look.tips.iter().flat_map(|tip| reach(&known.graph, tip, &HashSet::new())).collect();
    let mut found = Others::default();
    let mut ids: Vec<&String> = new.iter().collect();
    ids.sort();
    for id in ids {
        match whose(&known, id) {
            Whose::Nobody => {}
            Whose::Ticket(key) => found.tickets.entry(key).or_default().push(id.clone()),
            Whose::Unknown => found.unknown.push(id.clone()),
        }
    }
    squashed_in(&known, &new, &mut found).await?;
    leave_out_what_is_in(session, &known, &bases, &mut found).await?;
    in_other_files(&known, &logs, &bases, &new, &mut found).await?;
    let own = |id: &&String| matches!(known.how.get(*id), Some(How::Own));
    found.both_ways = found
        .tickets
        .keys()
        .filter_map(|key| known.held.get(key))
        .any(|(all, _)| new.iter().filter(own).any(|id| all.contains(id)));
    Ok(found)
}

async fn known<'a>(
    session: &Session,
    look: &'a Look<'a>,
    refs: Refs,
    graph: HashMap<String, Commit>,
    log: &[(String, String)],
    logs: &HashMap<String, Log>,
    folder_log: &[(String, String)],
) -> Result<Known<'a>, Error> {
    let how = story(&graph, log);
    let (made, originals) = made_by(&graph, &refs, logs);
    let mut ordinary = HashSet::new();
    for tip in &refs.ordinary {
        let new = reach(&graph, tip, &ordinary);
        ordinary.extend(new);
    }
    let all = HashSet::new();
    let mut held: BTreeMap<String, (HashSet<String>, HashSet<String>)> = BTreeMap::new();
    for (key, _, tip) in &refs.tickets {
        let entry = held.entry(key.clone()).or_default();
        entry.0.extend(reach(&graph, tip, &all));
        entry.1.extend(main_line(&graph, tip));
    }
    let own_line = look.tips.iter().flat_map(|tip| main_line(&graph, tip)).collect();
    let mut sides = HashSet::new();
    for side in graph.values().flat_map(|commit| commit.parents.iter().skip(1)) {
        let new = reach(&graph, side, &sides);
        sides.extend(new);
    }
    let noted = noted(session, look.key).await?;
    let fetched = fetched(look, &graph).await?;
    let in_folder = in_folder(&graph, folder_log);
    Ok(Known { look, refs, graph, how, made, originals, noted, ordinary, fetched, in_folder, held, own_line, sides })
}

/// What the branch at `origin` got with a fetch or a pull.
async fn fetched(look: &Look<'_>, graph: &HashMap<String, Commit>) -> Result<HashSet<String>, Error> {
    let name = format!("refs/remotes/origin/{}", look.branch);
    let mut found = HashSet::new();
    if git::commit(look.repo, &name).await?.is_none() {
        return Ok(found);
    }
    let mut seen = HashSet::new();
    for (tip, said) in reflog_of(look.repo, &name).await?.iter().rev() {
        let new = reach(graph, tip, &seen);
        if said.starts_with("fetch") || said.starts_with("pull") {
            found.extend(new.iter().cloned());
        }
        seen.extend(new);
    }
    Ok(found)
}

/// The commits the HEAD of the folder made, also amended or made again by a rebase there. A copy of a commit counts
/// only when the branch's own reflog says so.
fn in_folder(graph: &HashMap<String, Commit>, log: &[(String, String)]) -> HashSet<String> {
    let mut own = HashSet::new();
    let mut written = HashSet::new();
    let mut before = false;
    for (id, said) in log.iter().rev() {
        let kept = graph.get(id).map(|commit| (&commit.kept.0, &commit.kept.1));
        let mine = if said.starts_with("commit (amend)") {
            before
        } else if said.starts_with("commit (cherry-pick)") {
            false
        } else if said.starts_with("commit") {
            true
        } else {
            said.starts_with("rebase") && kept.is_some_and(|kept| written.contains(&kept))
        };
        if mine {
            own.insert(id.clone());
            written.extend(kept);
        }
        before = own.contains(id);
    }
    own
}

/// A `git merge --squash` of another branch leaves one commit of this one, whose message lists what went into it.
async fn squashed_in(known: &Known<'_>, new: &HashSet<String>, found: &mut Others) -> Result<(), Error> {
    for id in new {
        let squash = known.graph.get(id).is_some_and(|commit| commit.kept.2.starts_with("Squashed commit of"));
        if !squash {
            continue;
        }
        for line in lines(known.look.repo, &["log", "-1", "--format=%B", id]).await? {
            let Some(taken) = line.strip_prefix("commit ") else { continue };
            if let Some(key) = known.made.get(taken).filter(|_| known.graph.contains_key(taken)) {
                found.tickets.entry(key.clone()).or_default().push(taken.to_string());
            }
        }
    }
    Ok(())
}

/// Adds the tickets whose whole work is in the files of the branch though their commits are not: after a squash, a soft
/// reset or a fixup, however the commit is called. Files the branch had before that ticket wrote them did not come from
/// there, and files the release holds already go nowhere new.
async fn in_other_files(
    known: &Known<'_>,
    logs: &HashMap<String, Log>,
    bases: &[String],
    new: &HashSet<String>,
    found: &mut Others,
) -> Result<(), Error> {
    let (repo, tip) = (known.look.repo, known.look.tips[0].as_str());
    let none = Log::new();
    let delivered: Vec<String> = bases.iter().chain(&known.look.had).cloned().collect();
    // only a state that changed a file this branch changed too can be in it: no git call for the others
    let touched: HashSet<&String> = new.iter().filter_map(|id| known.graph.get(id)).flat_map(|c| &c.files).collect();
    for (key, full, now) in &known.refs.tickets {
        // the folder of a release is no ticket's work
        if !full.contains("/ai/") || found.tickets.contains_key(key) {
            continue;
        }
        // where the branch is, and where it was before: it may have gone on since
        let were = logs.get(full).unwrap_or(&none).iter().map(|(id, _)| id);
        let mut states: Vec<&String> = std::iter::once(now).chain(were).filter(|id| !new.contains(*id)).collect();
        states.retain(|id| known.graph.contains_key(*id));
        states.dedup();
        // all of them: the newest ones may hold later work, and the one that was taken is further back
        let mut asked = 0;
        for state in states {
            // something that ticket itself wrote, and that the branch does not have as a commit
            let under = reach(&known.graph, state, new);
            let mut files = under.iter().filter_map(|id| known.graph.get(id)).flat_map(|commit| &commit.files);
            if asked == MOST_STATES {
                break;
            }
            if !files.any(|file| touched.contains(file)) {
                continue;
            }
            let theirs = under.iter().filter(|id| known.originals.contains(*id) && known.made.get(*id) == Some(key));
            let written = theirs.filter_map(|id| known.graph.get(id)?.kept.1.parse::<i64>().ok()).max();
            let Some(written) = written else { continue };
            asked += 1;
            let has_it = merging(repo, tip, state).await? == Merging::Nothing;
            if has_it
                && changes_something(repo, bases, state).await?
                && !in_files(repo, &delivered, state).await?
                && !had_first(known, state, written).await?
                && !set_back(known, state, now).await?
            {
                found.tickets.entry(key.clone()).or_default().push(state.clone());
                break;
            }
        }
    }
    Ok(())
}

/// The commits made on the branch, also those of its folder, newest first.
fn made_on_it<'a>(known: &'a Known<'_>) -> Vec<(&'a String, &'a Commit)> {
    let own = |id: &String| matches!(known.how.get(id), Some(How::Own)) || known.in_folder.contains(id);
    let mut found: Vec<_> = known.graph.iter().filter(|(id, _)| own(id)).collect();
    found.sort_unstable_by(|a, b| (b.1.committed, b.0).cmp(&(a.1.committed, a.0)));
    found
}

/// Whether the branch put the files of `state` on top of the other ticket's finished work, which is at `now`: it then
/// set something back and took nothing. Every commit that brought those files in has to show that, so one made before
/// that work was in still holds.
async fn set_back(known: &Known<'_>, state: &str, now: &str) -> Result<bool, Error> {
    let repo = known.look.repo;
    let mut found = false;
    for (id, commit) in made_on_it(known).into_iter().take(MOST_STATES) {
        let Some(parent) = commit.parents.first() else { continue };
        if merging(repo, id, state).await? != Merging::Nothing
            || merging(repo, parent, state).await? == Merging::Nothing
        {
            continue;
        }
        // where the branch left what others wrote
        let mut fork = parent;
        while let Some(below) = known.graph.get(fork).and_then(|c| c.parents.first()) {
            fork = below;
        }
        if !got_in(repo, std::slice::from_ref(parent), now).await?
            && !got_in(repo, std::slice::from_ref(fork), now).await?
        {
            return Ok(false);
        }
        found = true;
    }
    Ok(found)
}

/// Whether a commit made on the branch before `written`, in seconds, has the files of `state`: the other ticket wrote
/// them after this one had them. The same second says nothing, and the board holds back.
async fn had_first(known: &Known<'_>, state: &str, written: i64) -> Result<bool, Error> {
    let before = made_on_it(known).into_iter().filter(|(_, commit)| commit.committed < written);
    for (id, _) in before.take(MOST_HEADS) {
        if merging(known.look.repo, id, state).await? == Merging::Nothing {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Takes out what got to the base branch in another way than by its commits: with a squash merge, or with a release.
async fn leave_out_what_is_in(
    session: &Session,
    known: &Known<'_>,
    bases: &[String],
    found: &mut Others,
) -> Result<(), Error> {
    let (graph, repo) = (&known.graph, known.look.repo);
    for (key, ids) in &mut found.tickets {
        for joined in released_with(session, key).await? {
            let mut left = Vec::new();
            for id in ids.drain(..) {
                if !git::holds(repo, &joined, &id).await? {
                    left.push(id);
                }
            }
            *ids = left;
        }
        // the whole of the other ticket's work may be in, though an earlier state of it never was
        for (_, _, tip) in known.refs.tickets.iter().filter(|(other, _, _)| other == key) {
            if !ids.is_empty() && got_in(repo, bases, tip).await? {
                let under: HashSet<String> = reach(graph, tip, &HashSet::new()).into_iter().collect();
                let earlier: Vec<String> = ids.iter().filter(|id| under.contains(*id)).cloned().collect();
                if nothing_thrown_away(repo, bases, &heads_of(graph, &earlier)).await? {
                    ids.retain(|id| !under.contains(id));
                }
            }
        }
        squashed(graph, repo, bases, ids).await?;
    }
    found.tickets.retain(|_, ids| !ids.is_empty());
    squashed(graph, repo, bases, &mut found.unknown).await
}

/// Whether an earlier state of a branch that got in would still change nothing but what both changed since: what that
/// branch threw away before it got in would otherwise come in with the one that holds it.
async fn nothing_thrown_away(repo: &str, bases: &[String], heads: &[String]) -> Result<bool, Error> {
    for head in heads.iter().take(MOST_HEADS) {
        let mut clean = false;
        for base in bases {
            clean |= merging(repo, base, head).await? != Merging::Something;
        }
        if !clean {
            return Ok(false);
        }
    }
    Ok(true)
}

/// Whether the files at `tip` differ from where it left the base branch.
async fn changes_something(repo: &str, bases: &[String], tip: &str) -> Result<bool, Error> {
    for base in bases {
        let shared = git_try(repo, &["merge-base", base, tip]).await?;
        if git::same_tree(repo, pytext::strip(&shared.stdout), tip).await? {
            return Ok(false);
        }
    }
    Ok(true)
}

/// Whether the base branch has what a branch at `tip` changed. A branch that took its own work back changed nothing.
async fn got_in(repo: &str, bases: &[String], tip: &str) -> Result<bool, Error> {
    Ok(changes_something(repo, bases, tip).await? && in_files(repo, bases, tip).await?)
}

/// The commits with which the ticket joined releases that are released.
async fn released_with(session: &Session, key: &str) -> Result<Vec<String>, Error> {
    let rows = release_ticket::Entity::find()
        .filter(release_ticket::Column::TicketId.eq(key))
        .filter(release_ticket::Column::State.eq(TicketState::In.name()))
        .all(session)
        .await?;
    let mut found = Vec::new();
    for row in rows {
        let release = release::Entity::find_by_id(row.release_id.as_str()).one(session).await?;
        if release.is_some_and(|release| release.state == ReleaseState::Released.name()) {
            found.extend(row.joined_commit);
        }
    }
    Ok(found)
}

/// The commits of `ids` that no other of them was made on.
fn heads_of(graph: &HashMap<String, Commit>, ids: &[String]) -> Vec<String> {
    let below: HashSet<&String> =
        ids.iter().filter_map(|id| graph.get(id)).flat_map(|commit| &commit.parents).collect();
    ids.iter().filter(|id| !below.contains(id)).cloned().collect()
}

/// Takes out of `ids` what the newest of them have in files that the base branch has too.
async fn squashed(
    graph: &HashMap<String, Commit>,
    repo: &str,
    bases: &[String],
    ids: &mut Vec<String>,
) -> Result<(), Error> {
    let heads = heads_of(graph, ids);
    let mut gone = HashSet::new();
    // more than a few and the board holds back rather than ask git about each
    for head in heads.into_iter().take(MOST_HEADS) {
        if in_files(repo, bases, &head).await? {
            gone.extend(reach(graph, &head, &HashSet::new()));
        }
    }
    ids.retain(|id| !gone.contains(id));
    Ok(())
}

/// What merging `head` into `into` would change.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Merging {
    Nothing,
    /// Files that would change without a person looking at them.
    Something,
    /// Only files that both changed, which a person has to put together.
    OnlyConflicts,
}

async fn merging(repo: &str, into: &str, head: &str) -> Result<Merging, Error> {
    let out = git_try(repo, &["merge-tree", "--write-tree", "--name-only", into, head]).await?;
    let mut said = out.stdout.lines();
    let tree = said.next().unwrap_or_default().to_string();
    if out.returncode == 0 {
        let wanted = git_try(repo, &["rev-parse", &format!("{into}^{{tree}}")]).await?;
        let same = tree == pytext::strip(&wanted.stdout);
        return Ok(if same { Merging::Nothing } else { Merging::Something });
    }
    if out.returncode != 1 {
        return Ok(Merging::Something);
    }
    let conflicted: HashSet<&str> = said.take_while(|line| !line.is_empty()).collect();
    let changed = lines(repo, &["diff-tree", "-r", "--no-renames", "--name-only", into, &tree]).await?;
    let only = changed.iter().all(|file| conflicted.contains(file.as_str()));
    Ok(if only { Merging::OnlyConflicts } else { Merging::Something })
}

/// Whether the base branch has the files of `head`. Where later work on the base changed the same lines, the commit
/// of the base that took them in is looked for.
async fn in_files(repo: &str, bases: &[String], head: &str) -> Result<bool, Error> {
    for base in bases {
        match merging(repo, base, head).await? {
            Merging::Nothing => return Ok(true),
            Merging::Something => continue,
            Merging::OnlyConflicts => {}
        }
        let shared = git_try(repo, &["merge-base", base, head]).await?;
        let shared = pytext::strip(&shared.stdout);
        let changed = lines(repo, &["diff", "--no-renames", "--name-only", shared, head]).await?;
        let range = format!("{shared}..{base}");
        // only a commit of the base that touched the same files can have taken them in
        let mut args = vec!["rev-list", "--first-parent", SQUASH_LOOK, &range, "--"];
        args.extend(changed.iter().take(AT_ONCE).map(String::as_str));
        for then in lines(repo, &args).await? {
            if merging(repo, &then, head).await? == Merging::Nothing {
                return Ok(true);
            }
        }
    }
    Ok(false)
}

/// [`others`], and when something is found and there is an `origin`, once more after a fetch of the base branch: the
/// code may be there by now.
async fn others_fresh(session: &Session, look: &Look<'_>, fetch: bool) -> Result<Others, Error> {
    let found = others(session, look).await?;
    let origin = git_try(look.repo, &["remote", "get-url", "origin"]).await?;
    if !fetch || found.is_empty() || origin.returncode != 0 {
        return Ok(found);
    }
    let spec = format!("+refs/heads/{0}:refs/remotes/origin/{0}", look.base);
    let args = ["fetch", "--no-tags", "--quiet", "origin", &spec];
    // an origin that does not answer leaves what was found
    let fetched = git_with(look.repo, &args, FETCH_TIMEOUT_S, false).await;
    if fetched.is_ok_and(|out| out.returncode == 0) { others(session, look).await } else { Ok(found) }
}

/// The keys as a sentence names them.
fn names(found: &Others) -> String {
    git::named(&found.tickets.keys().cloned().collect::<Vec<_>>())
}

fn short_ids(ids: &[String]) -> String {
    git::named(&ids.iter().map(|id| crate::checks::short(id).to_string()).collect::<Vec<_>>())
}

/// What a ticket's branch holds, said to who hands it over. `release` is the version it is about to join.
async fn say(session: &Session, key: &str, base: &str, release: Option<&str>, found: &Others) -> Result<String, Error> {
    let new = format!("make its branch new from {base}, with only the commits of {key}.");
    if found.tickets.is_empty() {
        let ids = short_ids(&found.unknown);
        return Ok(format!(
            "The branch of {key} also holds commits that {key} did not make ({ids}) and that are not in {base}, and \
             the board cannot tell whose they are. First {new}"
        ));
    }
    let others = names(found);
    let mut there = !found.both_ways;
    for other in found.tickets.keys() {
        let other = ticket::Entity::find_by_id(other.as_str()).one(session).await?;
        there &= other.is_some_and(|other| other.status != "done");
    }
    let missing = match release {
        Some(version) => format!("neither in {base} nor in release {version}"),
        None => format!("not in {base}"),
    };
    let advice = if !there {
        format!("First {new}")
    } else {
        let first = match release {
            Some(_) => format!("Let {others} into the release or finish it first"),
            None => format!("Finish {others} first"),
        };
        format!("{first}, or make the branch of {key} new from {base}, with only the commits of {key}.")
    };
    Ok(format!("The branch of {key} also holds code of {others} that is {missing}. {advice}"))
}

/// The base branch the ticket's own work goes to: its folder's base, or that release's base when it started from a
/// release.
async fn goes_to(session: &Session, tree: &ai_worktree::Model) -> Result<String, Error> {
    let of = release::Entity::find().filter(release::Column::Branch.eq(tree.base.as_str())).one(session).await?;
    Ok(of.map(|release| release.base_branch).filter(|base| !base.is_empty()).unwrap_or_else(|| tree.base.clone()))
}

/// What the board says when it cannot look: it holds back.
fn cannot_look(key: &str, err: &Error) -> String {
    let why = kb_base::secrets::redact(&err.to_string());
    format!("The board cannot tell what the branch of {key} holds, so it hands it over to nobody: {why}")
}

/// Why the ticket's branch must not be handed over by itself: it holds code of another ticket. With `fetch`, `origin`
/// is asked for the base branch before the answer is no. `None` also without a folder, a repository or a branch.
///
/// # Errors
/// A database error.
pub(super) async fn why_ticket(session: &Session, ticket_id: &str, fetch: bool) -> Result<Option<String>, Error> {
    let Some(tree) = ai_worktree::Entity::find_by_id(ticket_id).one(session).await? else { return Ok(None) };
    if !git::readable(&tree.repo).await {
        return Ok(None);
    }
    let wanted = goes_to(session, &tree).await?;
    let looked = async {
        let base = base_there(&tree.repo, &wanted).await?;
        let Some(tip) = git::tip(&tree.repo, &tree.branch).await? else { return Ok(None) };
        let mut tips = vec![tip];
        // a pull request is what origin has
        if tree.pr_number.is_some() {
            tips.extend(git::commit(&tree.repo, &format!("refs/remotes/origin/{}", tree.branch)).await?);
        }
        let mut look = Look {
            repo: &tree.repo,
            folder: &tree.path,
            key: ticket_id,
            branch: &tree.branch,
            base: &base,
            tips,
            had: Vec::new(),
        };
        let found = others_fresh(session, &look, fetch).await?;
        if found.is_empty() {
            return Ok(None);
        }
        let mut said = say(session, ticket_id, &base, None, &found).await?;
        // the branch was made new here, and origin still has the old one
        look.tips.truncate(1);
        if tree.pr_number.is_some() && others(session, &look).await?.is_empty() {
            said.push_str(" The new branch is not at origin yet: push it with git push --force-with-lease.");
        }
        Ok(Some(said))
    };
    let looked: Result<Option<String>, Error> = looked.await;
    Ok(looked.unwrap_or_else(|err| Some(cannot_look(ticket_id, &err))))
}

/// Why the commit `head` of the ticket must not join `release`, whose branch is at `onto`: it holds code of another
/// ticket that is neither in the release nor in the base branch.
///
/// # Errors
/// Git or the database cannot be asked.
pub(super) async fn why_join(
    session: &Session,
    tree: &ai_worktree::Model,
    release: &release::Model,
    head: &str,
    onto: &str,
) -> Result<Option<String>, Error> {
    let (key, base) = (tree.ticket_id.as_str(), release.base_branch.as_str());
    let look = Look {
        repo: &tree.repo,
        folder: &tree.path,
        key,
        branch: &tree.branch,
        base,
        tips: vec![head.to_string()],
        had: vec![onto.to_string()],
    };
    let found = others_fresh(session, &look, true).await?;
    if found.is_empty() {
        return Ok(None);
    }
    say(session, key, base, Some(&release.version), &found).await.map(Some)
}

/// Why `release`, whose branch is at `head` in `repo`, gets no Go: it holds code of a ticket that did not join it.
/// What a ticket brought when it joined was looked at then.
pub(super) async fn why_go(
    session: &Session,
    release: &release::Model,
    folder: &str,
    repo: &str,
    head: &str,
) -> Option<String> {
    let looked = async {
        let joined = rows::tickets_of(session, &release.ticket_id).await?;
        let joined: Vec<_> = joined.into_iter().filter(|row| row.state == TicketState::In.name()).collect();
        let had = joined.iter().filter_map(|row| row.joined_commit.as_ref()).map(|id| format!("{id}^2")).collect();
        let mut had: Vec<String> = had;
        for name in &mut had {
            *name = git::commit(repo, name).await?.unwrap_or_default();
        }
        had.retain(|id| !id.is_empty());
        let look = Look {
            repo,
            folder,
            key: &release.ticket_id,
            branch: &release.branch,
            base: &release.base_branch,
            tips: vec![head.to_string()],
            had,
        };
        let mut found = others(session, &look).await?;
        found.tickets.retain(|key, _| !joined.iter().any(|row| row.ticket_id == *key));
        Ok::<_, Error>(found)
    };
    let found = match looked.await {
        Ok(found) if found.is_empty() => return None,
        Ok(found) => found,
        Err(err) => return Some(cannot_look(&release.ticket_id, &err)),
    };
    let (version, base, branch) = (&release.version, &release.base_branch, &release.branch);
    if found.tickets.is_empty() {
        let ids = short_ids(&found.unknown);
        return Some(format!(
            "Release {version} also holds commits that none of its tickets brought ({ids}) and that are not in {base}, \
             and the board cannot tell whose they are. First take them out of {branch}."
        ));
    }
    let others = names(&found);
    Some(format!(
        "Release {version} also holds code of {others} that is not in {base} and did not join it. Let {others} into \
         the release or finish it first."
    ))
}
