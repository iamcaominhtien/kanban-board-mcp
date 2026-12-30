//! The merges of a release: the release branch into a ticket's branch, and the checked ticket into the release branch.
//!
//! Each happens in a folder of the board that has no change and no open operation, with the project's hooks off, and
//! never over a file that git ignores there. Before a merge the board leaves a mark (`kanban-join` in the git folder of
//! the worktree) with the commit it merges: a merge that is found open later is only taken back when it is that one.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use kb_base::pytext;

use crate::checks::changes::{self, Look};
use crate::worktrees::{self, git_try, git_with};

/// The most a merge or a commit may take, in seconds.
const MERGE_TIMEOUT_S: f64 = 300.0;
const MARK: &str = "kanban-join";
/// Git without the project's hooks, and without conflicts it solved once by itself.
const QUIET: [&str; 4] = ["-c", "core.hooksPath=/dev/null", "-c", "rerere.enabled=false"];

/// Why a merge did not happen. The folder is as it was.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Stopped {
    /// Both branches change these files.
    Conflict(Vec<String>),
    /// Something else is in the way; the sentence says what.
    Refused(String),
}

impl From<worktrees::Error> for Stopped {
    fn from(err: worktrees::Error) -> Self {
        Stopped::Refused(kb_base::secrets::redact(&err.to_string()))
    }
}

fn stop<T>(text: impl Into<String>) -> Result<T, Stopped> {
    Err(Stopped::Refused(text.into()))
}

/// Some names for a sentence: at most five, then how many more.
pub(crate) fn named(files: &[String]) -> String {
    let shown = files.iter().take(5).map(String::as_str).collect::<Vec<_>>().join(", ");
    let more = files.len().saturating_sub(5);
    if more == 0 { shown } else { format!("{shown} and {more} more") }
}

/// Whether git can read the repository at `dir`: it is there, and git does not refuse it.
pub(crate) async fn readable(dir: &str) -> bool {
    git_try(dir, &["rev-parse", "--git-dir"]).await.is_ok_and(|out| out.returncode == 0)
}

/// The full id of `name` in the repository of `dir`, `None` when there is none.
pub(crate) async fn commit(dir: &str, name: &str) -> Result<Option<String>, worktrees::Error> {
    let wanted = format!("{name}^{{commit}}");
    let out = git_try(dir, &["rev-parse", "--verify", "--quiet", &wanted]).await?;
    let id = pytext::strip(&out.stdout).to_string();
    Ok((out.returncode == 0 && !id.is_empty()).then_some(id))
}

/// The commit a branch is on, `None` when there is no such branch.
pub(crate) async fn tip(dir: &str, branch: &str) -> Result<Option<String>, worktrees::Error> {
    commit(dir, &format!("refs/heads/{branch}")).await
}

/// Whether `commit` holds `older`.
pub(crate) async fn holds(dir: &str, commit: &str, older: &str) -> Result<bool, worktrees::Error> {
    Ok(git_try(dir, &["merge-base", "--is-ancestor", older, commit]).await?.returncode == 0)
}

/// The merge on `branch` that brought `commit` in, when the board made one.
pub(crate) async fn merge_of(dir: &str, branch: &str, commit: &str) -> Result<Option<String>, worktrees::Error> {
    let range = format!("{commit}..refs/heads/{branch}");
    let out = git_try(dir, &["log", "--first-parent", "--merges", "--format=%H %P", &range]).await?;
    let found = out.stdout.lines().find_map(|line| {
        let mut ids = line.split(' ');
        let merge = ids.next()?;
        (ids.nth(1) == Some(commit)).then(|| merge.to_string())
    });
    Ok(found)
}

/// Whether two commits hold the same files.
pub(crate) async fn same_tree(dir: &str, one: &str, other: &str) -> Result<bool, worktrees::Error> {
    let trees = [format!("{one}^{{tree}}"), format!("{other}^{{tree}}")];
    let out = git_try(dir, &["rev-parse", &trees[0], &trees[1]]).await?;
    let ids: Vec<&str> = out.stdout.lines().collect();
    Ok(out.returncode == 0 && ids.len() == 2 && ids[0] == ids[1])
}

/// Whether `branch` holds work of the branch `release` that is neither in `base` here nor in the one of `origin`.
pub(crate) async fn carries(dir: &str, branch: &str, release: &str, base: &str) -> Result<bool, worktrees::Error> {
    let (Some(own), Some(theirs)) = (tip(dir, branch).await?, tip(dir, release).await?) else { return Ok(false) };
    let out = git_try(dir, &["merge-base", &own, &theirs]).await?;
    let shared = pytext::strip(&out.stdout).to_string();
    Ok(out.returncode == 0 && !in_base(dir, &shared, base).await?)
}

/// Whether the base branch, here or as `origin` had it last, holds the commit.
pub(crate) async fn in_base(dir: &str, commit: &str, base: &str) -> Result<bool, worktrees::Error> {
    Ok(holds(dir, base, commit).await? || holds(dir, &format!("refs/remotes/origin/{base}"), commit).await?)
}

/// The commits of `branch` that are neither in `base` here nor in the one of `origin`.
pub(crate) async fn not_in_base(dir: &str, branch: &str, base: &str) -> Result<HashSet<String>, worktrees::Error> {
    let Some(tip) = tip(dir, branch).await? else { return Ok(HashSet::new()) };
    let mut args = vec!["rev-list".to_string(), tip];
    for name in [base.to_string(), format!("refs/remotes/origin/{base}")] {
        args.extend(commit(dir, &name).await?.map(|id| format!("^{id}")));
    }
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let out = git_try(dir, &args).await?;
    if out.returncode != 0 {
        return Err(worktrees::Error::Other(format!("Git could not list the commits of {branch}.")));
    }
    Ok(out.stdout.lines().map(str::to_string).collect())
}

async fn mark_path(dir: &str) -> Result<PathBuf, worktrees::Error> {
    let out = git_try(dir, &["rev-parse", "--absolute-git-dir"]).await?;
    Ok(Path::new(pytext::strip(&out.stdout)).join(MARK))
}

async fn mark(dir: &str, commit: &str) -> Result<(), Stopped> {
    let path = mark_path(dir).await?;
    let written = tokio::fs::write(&path, commit).await;
    written.or_else(|err| stop(format!("The board cannot write in the git folder: {err}")))
}

async fn unmark(dir: &str) {
    if let Ok(path) = mark_path(dir).await {
        // one that stays is looked at again and found done
        let _ = tokio::fs::remove_file(path).await;
    }
}

/// What was found of a merge of the board that did not get to its end.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Left {
    /// Nothing, or it was taken back.
    Nothing,
    /// The merge of this commit is finished: the folder's commit is it.
    Finished {
        /// The commit that was merged.
        merged: String,
        /// The merge.
        merge: String,
    },
}

/// Takes back a merge the board left open in `dir`, after a copy of the files as they are. One that somebody else
/// opened, or that is another commit's, is left alone.
///
/// # Errors
/// Git cannot say what is there, or cannot take it back.
pub(crate) async fn clean_up(dir: &str) -> Result<Left, Stopped> {
    let path = mark_path(dir).await?;
    let Ok(marked) = tokio::fs::read_to_string(&path).await else { return Ok(Left::Nothing) };
    // a second line says that the copy was made
    let copied = marked.lines().nth(1).is_some();
    let marked = marked.lines().next().unwrap_or_default().trim().to_string();
    if commit(dir, "MERGE_HEAD").await?.is_some_and(|open| open == marked) {
        if !copied {
            // once: a merge that cannot be taken back is tried again and again
            let files = changes::status(Path::new(dir)).await.map_err(Stopped::Refused)?;
            let id = format!("join-{}", uuid::Uuid::new_v4().simple());
            changes::backup_files(Path::new(dir), &id, &files).await.map_err(Stopped::Refused)?;
            mark(dir, &format!("{marked}\ncopied")).await?;
        }
        abort(dir).await?;
        unmark(dir).await;
        return Ok(Left::Nothing);
    }
    let head = commit(dir, "HEAD").await?.unwrap_or_default();
    let second = commit(dir, "HEAD^2").await?;
    if second.as_deref() != Some(marked.as_str()) && commit(dir, "MERGE_HEAD").await?.is_none() {
        // git was stopped, or is not done yet, before it noted the merge: the mark stays until the folder is clean
        if path.with_file_name("index.lock").exists() {
            return stop("Git is at work in this folder, or was stopped there. It is looked at again.");
        }
        let half = code(changes::status(Path::new(dir)).await.map_err(Stopped::Refused)?);
        if !half.is_empty() {
            return stop(format!(
                "The board was stopped in the middle of a merge, and this folder has changed files: {}. Look at them, \
                 then commit them or put them back.",
                named(&changes::names(&half))
            ));
        }
    }
    unmark(dir).await;
    Ok(if second.as_deref() == Some(marked.as_str()) {
        Left::Finished { merged: marked, merge: head }
    } else {
        Left::Nothing
    })
}

async fn abort(dir: &str) -> Result<(), Stopped> {
    let out = git_with(dir, &["merge", "--abort"], MERGE_TIMEOUT_S, false).await?;
    if out.returncode != 0 {
        return stop(format!("The merge could not be taken back: {}", short_problem(&out.problem())));
    }
    Ok(())
}

fn short_problem(text: &str) -> String {
    kb_base::secrets::redact(text).chars().take(300).collect()
}

/// The files of `list` that are the project's, without what a run left for a person to see (a screenshot, a log).
fn code(list: Vec<changes::Change>) -> Vec<changes::Change> {
    list.into_iter().filter(|file| !(file.untracked() && worktrees::is_output(&file.name()))).collect()
}

/// The folder as it is, when the board may merge there: on `branch`, no operation open and nothing changed.
///
/// # Errors
/// The sentence that says what is in the way.
pub(crate) async fn ready(dir: &str, branch: &str, whose: &str) -> Result<Look, String> {
    let seen = changes::look_to_run(Path::new(dir), branch).await?;
    if seen.files.is_empty() {
        return Ok(seen);
    }
    let files = named(&changes::names(&seen.files));
    Err(format!("{whose} has changes that are not in a commit: {files}. Commit them or move them away first."))
}

/// Refuses when `from` brings a file to a place where the folder holds something git ignores: a merge would write
/// over it without a word.
async fn spare_ignored(dir: &str, from: &str) -> Result<(), Stopped> {
    let list = ["diff", "--no-renames", "--name-only", "-z", "--diff-filter=A", "HEAD", from];
    let out = git_try(dir, &list).await?;
    if out.returncode != 0 {
        return stop(format!("git could not compare the branches: {}", short_problem(&out.problem())));
    }
    let root = Path::new(dir);
    let in_the_way = |name: &&str| {
        // the folder has no change, so what is there and in no commit is ignored
        let path = root.join(name);
        let above = path.ancestors().skip(1).take_while(|above| *above != root);
        path.symlink_metadata().is_ok()
            || above.into_iter().any(|above| above.symlink_metadata().is_ok_and(|seen| !seen.is_dir()))
    };
    let taken: Vec<String> =
        out.stdout.split('\0').filter(|name| !name.is_empty()).filter(in_the_way).map(str::to_string).collect();
    if taken.is_empty() {
        return Ok(());
    }
    stop(format!(
        "The folder holds files that git ignores and the other branch brings: {}. Move them away first.",
        named(&taken)
    ))
}

/// Merges `from` into the folder without a commit; a conflict is taken back.
async fn merge_open(dir: &str, from: &str) -> Result<(), Stopped> {
    spare_ignored(dir, from).await?;
    mark(dir, from).await?;
    let mut args = QUIET.to_vec();
    args.extend(["merge", "--no-ff", "--no-commit", "--no-edit", from]);
    let out = git_with(dir, &args, MERGE_TIMEOUT_S, false).await?;
    if out.returncode == 0 {
        return Ok(());
    }
    let list = git_try(dir, &["diff", "--name-only", "-z", "--diff-filter=U"]).await?;
    let files: Vec<String> = list.stdout.split('\0').filter(|name| !name.is_empty()).map(str::to_string).collect();
    if commit(dir, "MERGE_HEAD").await?.is_some() {
        abort(dir).await?;
    }
    unmark(dir).await;
    if files.is_empty() {
        return stop(format!("git could not merge: {}", short_problem(&out.problem())));
    }
    Err(Stopped::Conflict(files))
}

/// Commits the open merge; returns the new commit.
async fn commit_merge(dir: &str, message: &str) -> Result<String, Stopped> {
    let mut args = QUIET.to_vec();
    args.extend(["commit", "--no-verify", "-m", message]);
    let out = git_with(dir, &args, MERGE_TIMEOUT_S, false).await?;
    if out.returncode != 0 {
        let why = short_problem(&out.problem());
        abort(dir).await?;
        unmark(dir).await;
        return stop(format!("git could not make the commit: {why}"));
    }
    match commit(dir, "HEAD").await? {
        Some(head) => Ok(head),
        None => stop("git does not say which commit it made."),
    }
}

/// Merges the release branch at `from` into the ticket's folder; returns the new commit, which `noted` is told of
/// before the mark goes.
///
/// # Errors
/// A conflict, or something in the way. The folder is as it was.
pub(crate) async fn bring_up_to_date(ticket_id: &str, dir: &str, from: &str, message: &str) -> Result<String, Stopped> {
    merge_open(dir, from).await?;
    let made = commit_merge(dir, message).await?;
    let noted = worktrees::note_board_commit(ticket_id, &made, crate::freshness::RELEASE_MERGE, None).await;
    if let Err(err) = noted {
        // the mark stays: the next look finds the finished merge and notes it
        return stop(err.to_string());
    }
    unmark(dir).await;
    Ok(made)
}

/// Joins the checked commit `ticket` to the release branch in `dir`; returns the merge. What gets on the branch is the
/// tree of that commit, or nothing.
///
/// # Errors
/// A conflict, another tree than the checked one, or something in the way. The branch is as it was.
pub(crate) async fn join(dir: &str, ticket: &str, message: &str) -> Result<String, Stopped> {
    merge_open(dir, ticket).await?;
    let made = git_try(dir, &["write-tree"]).await?;
    let wanted = git_try(dir, &["rev-parse", &format!("{ticket}^{{tree}}")]).await?;
    if made.returncode != 0 || pytext::strip(&made.stdout) != pytext::strip(&wanted.stdout) {
        abort(dir).await?;
        unmark(dir).await;
        return stop("What came together is not what was checked, so nothing was joined.");
    }
    let made = commit_merge(dir, message).await?;
    unmark(dir).await;
    Ok(made)
}

/// How many commits the branch `base` has that the commit `tip` of the repository at `repo` does not.
///
/// Asked of the repository, not of the release's folder, which may be gone.
///
/// # Errors
/// Git could not be run.
pub(crate) async fn behind(repo: &str, tip: &str, base: &str) -> Result<u32, worktrees::Error> {
    let range = format!("{tip}..refs/heads/{base}");
    let out = git_try(repo, &["rev-list", "--count", &range]).await?;
    Ok(pytext::strip(&out.stdout).parse().unwrap_or_default())
}

/// Makes the folder of the branch `branch` again at `dir` when somebody removed it.
///
/// # Errors
/// Git would not make it.
pub(crate) async fn folder_back(repo: &str, dir: &str, branch: &str) -> Result<(), worktrees::Error> {
    if Path::new(dir).join(".git").exists() {
        return Ok(());
    }
    git_try(repo, &["worktree", "prune"]).await?;
    let out = git_try(repo, &["worktree", "add", dir, branch]).await?;
    if out.returncode == 0 { Ok(()) } else { Err(worktrees::Error::Worktree(pytext::strip(&out.stderr).to_string())) }
}

/// Merges the branch `base` into the release's folder at `dir`; returns the new commit.
///
/// # Errors
/// A conflict, or something in the way. The folder is as it was.
pub(crate) async fn bring_base_in(dir: &str, base: &str, message: &str) -> Result<String, Stopped> {
    // by its commit, not its name: `clean_up` knows a merge a stopped server left open by it
    let Some(from) = commit(dir, &format!("refs/heads/{base}")).await? else {
        return stop(format!("The branch {base} is not there."));
    };
    merge_open(dir, &from).await?;
    let head = commit_merge(dir, message).await?;
    unmark(dir).await;
    Ok(head)
}

/// Why `release` did not get onto the base branch in the repository's own checkout. Nothing was changed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum NotMerged {
    /// The checkout has changes that are not in a commit, in these files.
    Dirty(Vec<String>),
    /// Git would not; its words.
    Failed(String),
    /// The base branch has commits the release has not seen: how many, 0 when git cannot say.
    Moved(u32),
}

impl From<worktrees::Error> for NotMerged {
    fn from(err: worktrees::Error) -> Self {
        NotMerged::Failed(kb_base::secrets::redact(&err.to_string()))
    }
}

/// Merges the commit `from` of the release branch into `base` in the repository at `repo` with a merge commit, only
/// when that checkout is on `base` and holds no change.
///
/// # Errors
/// A dirty checkout, another branch checked out, or a merge git would not make.
pub(crate) async fn merge_into_base(repo: &str, from: &str, base: &str, message: &str) -> Result<(), NotMerged> {
    let on = git_try(repo, &["symbolic-ref", "--short", "-q", "HEAD"]).await?;
    let on = pytext::strip(&on.stdout);
    if on != base {
        let there = if on.is_empty() { "a commit by itself" } else { on };
        return Err(NotMerged::Failed(format!("The repository is on {there}, not on {base}. Switch to {base} first.")));
    }
    let seen = changes::look_to_run(Path::new(repo), base).await.map_err(NotMerged::Failed)?;
    if !seen.files.is_empty() {
        return Err(NotMerged::Dirty(changes::names(&seen.files)));
    }
    if let Err(Stopped::Refused(why)) = spare_ignored(repo, from).await {
        return Err(NotMerged::Failed(why));
    }
    // the last look before the merge: what was checked has to hold everything the base branch has
    if !holds(repo, from, &format!("refs/heads/{base}")).await? {
        return Err(NotMerged::Moved(behind(repo, from, base).await?));
    }
    let mut args = QUIET.to_vec();
    args.extend(["merge", "--no-ff", "--no-verify", "-m", message, from]);
    let out = git_with(repo, &args, MERGE_TIMEOUT_S, false).await?;
    if out.returncode != 0 {
        let why = short_problem(&out.problem());
        if commit(repo, "MERGE_HEAD").await?.is_some() && git_try(repo, &["merge", "--abort"]).await?.returncode != 0 {
            // Another git process holds the index: the abort needs it too, and nothing was written to the files yet.
            // Forgetting the merge does not need it.
            git_try(repo, &["merge", "--quit"]).await?;
        }
        return Err(NotMerged::Failed(why));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn by_hand(dir: &Path, args: &[&str]) -> String {
        let who = ["-c", "user.email=t@t", "-c", "user.name=T", "-c", "commit.gpgsign=false"];
        let mut command = std::process::Command::new("git");
        let out = command.args(who).args(args).current_dir(dir).env("GIT_EDITOR", "true").output().expect("git runs");
        String::from_utf8_lossy(&out.stdout).trim().to_string()
    }

    fn commit_file(dir: &Path, name: &str, text: &str) -> String {
        std::fs::write(dir.join(name), text).expect("write");
        by_hand(dir, &["add", "-A"]);
        by_hand(dir, &["commit", "-qm", name]);
        by_hand(dir, &["rev-parse", "HEAD"])
    }

    /// `main` with `a.txt`, and `other` one commit ahead with `other.txt`; the folder is on `main`.
    fn repo() -> (tempfile::TempDir, String) {
        let dir = tempfile::tempdir().expect("folder");
        let path = dir.path();
        by_hand(path, &["init", "-q", "-b", "main"]);
        by_hand(path, &["config", "user.email", "t@t"]);
        by_hand(path, &["config", "user.name", "T"]);
        commit_file(path, "a.txt", "one\n");
        by_hand(path, &["checkout", "-qb", "other"]);
        let other = commit_file(path, "other.txt", "other\n");
        by_hand(path, &["checkout", "-q", "main"]);
        (dir, other)
    }

    fn text(dir: &tempfile::TempDir) -> String {
        dir.path().to_string_lossy().into_owned()
    }

    #[tokio::test]
    async fn what_joins_is_the_tree_that_was_checked() {
        let (dir, other) = repo();
        let before = by_hand(dir.path(), &["rev-parse", "HEAD"]);
        let made = join(&text(&dir), &other, "Join").await.expect("joined");
        assert_eq!(
            by_hand(dir.path(), &["rev-parse", "HEAD^{tree}"]),
            by_hand(dir.path(), &["rev-parse", "other^{tree}"])
        );
        assert_eq!(by_hand(dir.path(), &["rev-parse", "HEAD^1", "HEAD^2"]), format!("{before}\n{other}"));
        assert_eq!(merge_of(&text(&dir), "main", &other).await.expect("log"), Some(made));
        assert!(!dir.path().join(".git").join(MARK).exists());

        // main has moved on since the ticket was checked: the tree would be another one, so nothing is joined
        let (dir, other) = repo();
        let before = commit_file(dir.path(), "newer.txt", "newer\n");
        let why = join(&text(&dir), &other, "Join").await.expect_err("another tree");
        assert!(matches!(why, Stopped::Refused(text) if text.contains("not what was checked")));
        assert_eq!(by_hand(dir.path(), &["rev-parse", "HEAD"]), before);
        assert_eq!(by_hand(dir.path(), &["status", "--porcelain"]), "");
    }

    #[tokio::test]
    async fn a_conflict_names_its_files_and_leaves_the_folder_as_it_was() {
        let (dir, _) = repo();
        by_hand(dir.path(), &["checkout", "-q", "other"]);
        let other = commit_file(dir.path(), "a.txt", "theirs\n");
        by_hand(dir.path(), &["checkout", "-q", "main"]);
        let before = commit_file(dir.path(), "a.txt", "ours\n");
        let why = join(&text(&dir), &other, "Join").await.expect_err("conflict");
        assert_eq!(why, Stopped::Conflict(vec!["a.txt".into()]));
        assert_eq!(by_hand(dir.path(), &["rev-parse", "HEAD"]), before);
        assert_eq!(std::fs::read_to_string(dir.path().join("a.txt")).expect("a.txt"), "ours\n");
        assert!(!dir.path().join(".git/MERGE_HEAD").exists());
    }

    #[tokio::test]
    async fn a_base_branch_that_moved_is_not_merged_into() {
        let (dir, other) = repo();
        let moved = commit_file(dir.path(), "newer.txt", "newer\n");
        let why = merge_into_base(&text(&dir), &other, "main", "Merge").await.expect_err("main has moved");
        assert!(matches!(why, NotMerged::Moved(1)), "{why:?}");
        assert_eq!(by_hand(dir.path(), &["rev-parse", "HEAD"]), moved);
    }

    #[tokio::test]
    async fn a_merge_that_another_git_process_blocks_leaves_no_merge_open() {
        let (dir, _) = repo();
        let before = by_hand(dir.path(), &["rev-parse", "HEAD"]);
        let lock = dir.path().join(".git/index.lock");
        std::fs::write(&lock, "").expect("lock");
        let why = merge_into_base(&text(&dir), "other", "main", "Merge").await.expect_err("blocked");
        assert!(matches!(why, NotMerged::Failed(_)), "{why:?}");
        assert!(!dir.path().join(".git/MERGE_HEAD").exists(), "no merge is left half made");
        std::fs::remove_file(lock).expect("unlock");
        assert_eq!(by_hand(dir.path(), &["rev-parse", "HEAD"]), before);
        merge_into_base(&text(&dir), "other", "main", "Merge").await.expect("the next try merges");
    }

    #[tokio::test]
    async fn an_ignored_file_is_not_written_over() {
        let (dir, other) = repo();
        commit_file(dir.path(), ".gitignore", "other.txt\n");
        std::fs::write(dir.path().join("other.txt"), "mine\n").expect("write");
        let why = join(&text(&dir), &other, "Join").await.expect_err("in the way");
        assert!(matches!(why, Stopped::Refused(text) if text.contains("other.txt")));
        assert_eq!(std::fs::read_to_string(dir.path().join("other.txt")).expect("mine"), "mine\n");
    }

    #[tokio::test]
    async fn a_merge_of_the_board_is_taken_back_and_one_of_a_person_is_not() {
        let (dir, other) = repo();
        let before = by_hand(dir.path(), &["rev-parse", "HEAD"]);
        merge_open(&text(&dir), &other).await.expect("open");
        std::fs::write(dir.path().join("late.txt"), "a person wrote this\n").expect("write");
        assert_eq!(clean_up(&text(&dir)).await.expect("clean"), Left::Nothing);
        assert!(!dir.path().join(".git/MERGE_HEAD").exists());
        assert_eq!(by_hand(dir.path(), &["rev-parse", "HEAD"]), before);
        assert_eq!(std::fs::read_to_string(dir.path().join("late.txt")).expect("late"), "a person wrote this\n");
        let kept = by_hand(dir.path(), &["for-each-ref", "--format=%(refname)", "refs/kanban/checks"]);
        assert!(by_hand(dir.path(), &["ls-tree", "--name-only", &kept]).contains("late.txt"));
        by_hand(dir.path(), &["clean", "-fdq"]);

        by_hand(dir.path(), &["merge", "--no-ff", "--no-commit", "other"]);
        assert_eq!(clean_up(&text(&dir)).await.expect("clean"), Left::Nothing);
        assert!(dir.path().join(".git/MERGE_HEAD").exists(), "a person's merge stays open");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_merge_of_the_base_branch_that_was_stopped_is_taken_back() {
        use std::os::unix::fs::PermissionsExt;
        let (dir, _) = repo();
        // the signing step stops git in the middle of the commit and leaves its lock, as a server that is stopped would
        let signer = dir.path().join(".git/stop.sh");
        let lock = dir.path().join(".git/index.lock");
        let script = format!("#!/bin/sh\n: > '{}'\nkill -9 $PPID\n", lock.display());
        std::fs::write(&signer, script).expect("script");
        std::fs::set_permissions(&signer, std::fs::Permissions::from_mode(0o700)).expect("chmod");
        by_hand(dir.path(), &["config", "commit.gpgsign", "true"]);
        // whatever the machine signs with otherwise
        by_hand(dir.path(), &["config", "gpg.format", "openpgp"]);
        by_hand(dir.path(), &["config", "gpg.program", signer.to_str().expect("path")]);
        bring_base_in(&text(&dir), "other", "Bring in").await.expect_err("stopped");
        assert!(dir.path().join(".git/MERGE_HEAD").exists(), "left open");
        std::fs::remove_file(&lock).expect("unlock");
        assert_eq!(clean_up(&text(&dir)).await.expect("clean"), Left::Nothing);
        assert!(!dir.path().join(".git/MERGE_HEAD").exists(), "the board knows its own merge");
    }

    #[tokio::test]
    async fn a_merge_that_was_finished_is_found() {
        let (dir, other) = repo();
        merge_open(&text(&dir), &other).await.expect("open");
        let made = commit_merge(&text(&dir), "Join").await.expect("commit");
        let left = clean_up(&text(&dir)).await.expect("clean");
        assert_eq!(left, Left::Finished { merged: other, merge: made });
        assert_eq!(clean_up(&text(&dir)).await.expect("clean"), Left::Nothing);
    }

    #[tokio::test]
    async fn a_merge_that_git_did_not_get_to_note_keeps_its_mark() {
        let (dir, other) = repo();
        let mark = dir.path().join(".git").join(MARK);
        std::fs::write(&mark, &other).expect("mark");
        std::fs::write(dir.path().join(".git/index.lock"), "").expect("lock");
        assert!(matches!(clean_up(&text(&dir)).await, Err(Stopped::Refused(why)) if why.contains("Git is at work")));
        std::fs::remove_file(dir.path().join(".git/index.lock")).expect("unlock");
        std::fs::write(dir.path().join("other.txt"), "oth").expect("half a merge");
        let why = clean_up(&text(&dir)).await.expect_err("changed files");
        assert!(matches!(why, Stopped::Refused(why) if why.contains("middle of a merge") && why.contains("other.txt")));
        assert!(mark.exists());
        std::fs::remove_file(dir.path().join("other.txt")).expect("put back");
        assert_eq!(clean_up(&text(&dir)).await.expect("clean"), Left::Nothing);
        assert!(!mark.exists());
    }

    #[tokio::test]
    async fn the_copy_before_a_merge_is_taken_back_is_made_once() {
        let (dir, other) = repo();
        merge_open(&text(&dir), &other).await.expect("open");
        let lock = dir.path().join(".git/index.lock");
        std::fs::write(&lock, "").expect("lock");
        let copies = || by_hand(dir.path(), &["for-each-ref", "--format=%(refname)", "refs/kanban/checks"]);
        clean_up(&text(&dir)).await.expect_err("git cannot take it back");
        let first = copies();
        clean_up(&text(&dir)).await.expect_err("git cannot take it back");
        assert_eq!(copies(), first);
        std::fs::remove_file(&lock).expect("unlock");
        assert_eq!(clean_up(&text(&dir)).await.expect("clean"), Left::Nothing);
        assert!(!dir.path().join(".git/MERGE_HEAD").exists());
    }

    #[test]
    fn a_sentence_names_five_files_at_most() {
        let files: Vec<String> = (1..=8).map(|n| format!("f{n}")).collect();
        assert_eq!(named(&files), "f1, f2, f3, f4, f5 and 3 more");
        assert_eq!(named(&files[..1]), "f1");
    }
}
