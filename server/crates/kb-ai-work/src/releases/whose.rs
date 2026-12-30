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
const SQUASH_LOOK: &str = "--max-count=200";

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
    let mut args = vec!["log", "--ignore-missing", "--format=%H%x00%P%x00%ae%x00%at%x00%s"];
    args.extend(from.iter().map(String::as_str));
    args.push("--not");
    args.extend(without.iter().map(String::as_str));
    let mut found = HashMap::new();
    for line in lines(repo, &args).await? {
        let mut parts = line.splitn(5, '\0');
        let mut next = || parts.next().unwrap_or_default().to_string();
        let (id, parents) = (next(), next());
        let kept = (next(), next(), next());
        let parents = parents.split_whitespace().map(str::to_string).collect();
        found.insert(id, Commit { parents, kept });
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
                None if said.contains("(finish): ") => rewritten(graph, &how, said, id),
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

/// A commit a rebase left: one of what it was put on, or a new copy of one the branch had.
fn rewritten(graph: &HashMap<String, Commit>, how: &HashMap<String, How>, said: &str, id: &str) -> Option<How> {
    let onto = said.rsplit(' ').next().unwrap_or_default();
    if reach(graph, onto, &HashSet::new()).iter().any(|under| under == id) {
        return Some(How::Arrived(said.to_string()));
    }
    let kept = &graph.get(id)?.kept;
    let mut was = how.iter().filter(|(old, _)| graph.get(*old).is_some_and(|old| old.kept == *kept)).map(|(_, h)| h);
    let first = was.next();
    let arrived = first.into_iter().chain(was).find(|h| matches!(h, How::Arrived(_)));
    Some(arrived.or(first).cloned().unwrap_or(How::Own))
}

/// Where a ref was, newest first, each with the words of git for how it got there.
async fn reflog_of(repo: &str, full: &str) -> Result<Vec<(String, String)>, Error> {
    let found = lines(repo, &["log", "-g", "--format=%H%x00%gs", full, "--"]).await?;
    Ok(found.iter().filter_map(|line| line.split_once('\0')).map(|(a, b)| (a.to_string(), b.to_string())).collect())
}

/// The commits each of the other ticket branches made itself, by their reflogs.
async fn made_by(repo: &str, refs: &Refs) -> Result<HashMap<String, String>, Error> {
    let keys: HashMap<&str, &str> = refs.tickets.iter().map(|(key, full, _)| (full.as_str(), key.as_str())).collect();
    let mine: Vec<&str> = keys.keys().copied().filter(|full| full.starts_with("refs/heads/")).collect();
    let mut found = HashMap::new();
    if mine.is_empty() {
        return Ok(found);
    }
    let mut args = vec!["log", "-g", "--format=%gD%x00%H%x00%gs"];
    args.extend(mine);
    args.push("--");
    for line in lines(repo, &args).await? {
        let mut parts = line.splitn(3, '\0');
        let (Some(name), Some(id), Some(said)) = (parts.next(), parts.next(), parts.next()) else { continue };
        let full = name.split("@{").next().unwrap_or_default();
        if let (Some(key), Some(How::Own | How::Copy)) = (keys.get(full), made_here(said, None)) {
            found.insert(id.to_string(), (*key).to_string());
        }
    }
    Ok(found)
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
    noted: HashMap<String, String>,
    /// What the ordinary branches hold.
    ordinary: HashSet<String>,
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

fn whose(known: &Known<'_>, id: &str) -> Whose {
    let Some(commit) = known.graph.get(id) else { return Whose::Nobody };
    let said = match known.how.get(id) {
        Some(How::Own) => return Whose::Nobody,
        Some(How::Copy) => {
            let original = known.made.iter().find(|(other, _)| {
                other.as_str() != id && known.graph.get(*other).is_some_and(|other| other.kept == commit.kept)
            });
            return original.map_or(Whose::Nobody, |(_, key)| Whose::Ticket(key.clone()));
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
    if said.is_none() && !known.sides.contains(id) { Whose::Nobody } else { Whose::Unknown }
}

/// Whether the commit came from the branch itself at `origin`, or from a branch that is no ticket's.
fn harmless(known: &Known<'_>, said: &str, id: &str) -> bool {
    let at_origin = known.refs.own_origin.as_deref();
    let own = at_origin.is_some_and(|tip| reach(&known.graph, tip, &HashSet::new()).iter().any(|held| held == id));
    if own && (said.starts_with("pull") || said.contains(&format!("origin/{}", known.look.branch))) {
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

async fn noted(session: &Session, key: &str) -> Result<HashMap<String, String>, Error> {
    let rows = board_commit::Entity::find().filter(board_commit::Column::TicketId.ne(key)).all(session).await?;
    Ok(rows.into_iter().map(|row| (row.sha, row.ticket_id)).collect())
}

async fn others(session: &Session, look: &Look<'_>) -> Result<Others, Error> {
    let bases = bases(look.repo, look.base).await?;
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
    from.extend(refs.own_origin.iter().cloned());
    from.sort();
    from.dedup();
    let graph = graph(look.repo, &from, &without).await?;
    let mut known = known(session, look, refs, graph, &log).await?;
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
    leave_out_what_is_in(session, &known.graph, look.repo, &bases, &mut found).await?;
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
) -> Result<Known<'a>, Error> {
    let how = story(&graph, log);
    let made = made_by(look.repo, &refs).await?;
    let all = HashSet::new();
    let ordinary = refs.ordinary.iter().flat_map(|tip| reach(&graph, tip, &all)).collect();
    let mut held: BTreeMap<String, (HashSet<String>, HashSet<String>)> = BTreeMap::new();
    for (key, _, tip) in &refs.tickets {
        let entry = held.entry(key.clone()).or_default();
        entry.0.extend(reach(&graph, tip, &all));
        entry.1.extend(main_line(&graph, tip));
    }
    let own_line = look.tips.iter().flat_map(|tip| main_line(&graph, tip)).collect();
    let sides = graph
        .values()
        .flat_map(|commit| commit.parents.iter().skip(1))
        .flat_map(|side| reach(&graph, side, &all))
        .collect();
    let noted = noted(session, look.key).await?;
    Ok(Known { look, refs, graph, how, made, noted, ordinary, held, own_line, sides })
}

/// Takes out what got to the base branch in another way than by its commits: with a squash merge, or with a release.
async fn leave_out_what_is_in(
    session: &Session,
    graph: &HashMap<String, Commit>,
    repo: &str,
    bases: &[String],
    found: &mut Others,
) -> Result<(), Error> {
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
        squashed(graph, repo, bases, ids).await?;
    }
    found.tickets.retain(|_, ids| !ids.is_empty());
    squashed(graph, repo, bases, &mut found.unknown).await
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

/// Takes out of `ids` what the newest of them have in files that the base branch has too.
async fn squashed(
    graph: &HashMap<String, Commit>,
    repo: &str,
    bases: &[String],
    ids: &mut Vec<String>,
) -> Result<(), Error> {
    let below: HashSet<&String> =
        ids.iter().filter_map(|id| graph.get(id)).flat_map(|commit| &commit.parents).collect();
    let heads: Vec<String> = ids.iter().filter(|id| !below.contains(id)).cloned().collect();
    let mut gone = HashSet::new();
    for head in heads {
        if in_files(repo, bases, &head).await? {
            gone.extend(reach(graph, &head, &HashSet::new()));
        }
    }
    ids.retain(|id| !gone.contains(id));
    Ok(())
}

/// Whether merging `head` into `into` would change nothing; `None` when the two cannot be merged without a person.
async fn adds_nothing(repo: &str, into: &str, head: &str) -> Result<Option<bool>, Error> {
    let out = git_try(repo, &["merge-tree", "--write-tree", into, head]).await?;
    if out.returncode != 0 {
        return Ok(None);
    }
    let tree = format!("{into}^{{tree}}");
    let wanted = git_try(repo, &["rev-parse", &tree]).await?;
    Ok(Some(out.stdout.lines().next() == Some(pytext::strip(&wanted.stdout))))
}

/// Whether the base branch has the files of `head`. Where later work on the base changed the same lines, the commit
/// of the base that took them in is looked for.
async fn in_files(repo: &str, bases: &[String], head: &str) -> Result<bool, Error> {
    for base in bases {
        match adds_nothing(repo, base, head).await? {
            Some(true) => return Ok(true),
            Some(false) => continue,
            None => {}
        }
        let shared = git_try(repo, &["merge-base", base, head]).await?;
        let range = format!("{}..{base}", pytext::strip(&shared.stdout));
        for then in lines(repo, &["rev-list", "--first-parent", SQUASH_LOOK, &range]).await? {
            if adds_nothing(repo, &then, head).await? == Some(true) {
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
        there &= ticket::Entity::find_by_id(other.as_str()).one(session).await?.is_some();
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
    let base = goes_to(session, &tree).await?;
    let looked = async {
        let Some(tip) = git::tip(&tree.repo, &tree.branch).await? else { return Ok(None) };
        let mut tips = vec![tip];
        // a pull request is what origin has
        if tree.pr_number.is_some() {
            tips.extend(git::commit(&tree.repo, &format!("refs/remotes/origin/{}", tree.branch)).await?);
        }
        let look = Look { repo: &tree.repo, key: ticket_id, branch: &tree.branch, base: &base, tips, had: Vec::new() };
        let found = others_fresh(session, &look, fetch).await?;
        if found.is_empty() {
            return Ok(None);
        }
        say(session, ticket_id, &base, None, &found).await.map(Some)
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
pub(super) async fn why_go(session: &Session, release: &release::Model, repo: &str, head: &str) -> Option<String> {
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
