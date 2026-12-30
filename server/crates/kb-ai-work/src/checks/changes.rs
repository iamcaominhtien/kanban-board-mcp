//! What a command changed in a ticket's folder, keeping a copy of it and putting it back. Files that git ignores do
//! not count.

use std::collections::HashMap;
use std::ffi::{OsStr, OsString};
use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use tokio::io::AsyncWriteExt;
use tokio::process::Command;

/// The most a git call of this module may take.
const GIT_TIMEOUT_S: u64 = 120;
/// Why nothing is put back when the folder changed between the copy and that.
pub const NOT_ALONE: &str = "Someone else is at work in this folder.";
/// How long a repository keeps the copies of changed files, in seconds: 30 days.
const KEEP_COPIES_S: f64 = 30.0 * 24.0 * 3600.0;
/// What git leaves in its folder while a command of a person or a tool is not finished, and what to call it.
const OPERATIONS: [(&str, &str); 7] = [
    ("rebase-merge", "rebase"),
    ("rebase-apply", "rebase"),
    ("MERGE_HEAD", "merge"),
    ("CHERRY_PICK_HEAD", "cherry-pick"),
    ("REVERT_HEAD", "revert"),
    ("sequencer", "cherry-pick or revert"),
    ("BISECT_LOG", "bisect"),
];

/// One line of `git status --porcelain`: the two status letters and the path, as bytes.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Change {
    status: [u8; 2],
    path: Vec<u8>,
}

impl Change {
    /// The path as text, for a person to read.
    pub fn name(&self) -> String {
        String::from_utf8_lossy(&self.path).into_owned()
    }

    /// Whether git does not know the file.
    pub fn untracked(&self) -> bool {
        self.status == *b"??"
    }

    /// Whether no commit has the file: untracked, or added to the index only.
    pub(crate) fn is_new(&self) -> bool {
        self.untracked() || self.status.contains(&b'A')
    }

    /// What is staged is not what the folder holds (or it is a conflict): the copy of the file is not all there is.
    fn staged_apart(&self) -> bool {
        !self.untracked() && self.status[0] != b' ' && self.status[1] != b' '
    }

    fn os_path(&self) -> OsString {
        os_text(&self.path)
    }
}

#[cfg(unix)]
fn os_text(bytes: &[u8]) -> OsString {
    use std::os::unix::ffi::OsStringExt;
    OsString::from_vec(bytes.to_vec())
}

#[cfg(not(unix))]
fn os_text(bytes: &[u8]) -> OsString {
    OsString::from(String::from_utf8_lossy(bytes).into_owned())
}

/// The names for a person to read, each once: git lists a file twice that was taken out of the index and is there.
pub fn names(list: &[Change]) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for change in list {
        let twin = change.untracked() && list.iter().any(|c| !c.untracked() && c.path == change.path);
        if !twin {
            names.push(change.name());
        }
    }
    names
}

/// Runs git in `dir`; returns its standard output when it ends with 0.
async fn git(dir: &Path, args: &[OsString]) -> Result<Vec<u8>, String> {
    git_fed(dir, args, &[], &[]).await
}

/// [`git`] with `env` added to its environment and `input` as its standard input.
async fn git_fed(dir: &Path, args: &[OsString], env: &[(&str, &OsStr)], input: &[u8]) -> Result<Vec<u8>, String> {
    let mut command = Command::new("git");
    command.args(args).current_dir(dir).kill_on_drop(true);
    command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    command.env("GIT_OPTIONAL_LOCKS", "0").env("GIT_TERMINAL_PROMPT", "0").envs(env.iter().copied());
    let run = async {
        let mut child = command.spawn()?;
        if let Some(mut stdin) = child.stdin.take() {
            // git may end before it has read everything: its exit code says what happened
            let _ = stdin.write_all(input).await;
        }
        child.wait_with_output().await
    };
    let out = tokio::time::timeout(Duration::from_secs(GIT_TIMEOUT_S), run)
        .await
        .map_err(|_| "git did not answer in time".to_string())?
        .map_err(|e| format!("git could not be run: {e}"))?;
    if out.status.success() { Ok(out.stdout) } else { Err(String::from_utf8_lossy(&out.stderr).trim().to_string()) }
}

fn words(list: &[&str]) -> Vec<OsString> {
    list.iter().map(OsString::from).collect()
}

/// How the folder of a ticket is, read in one look.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Look {
    /// The merge, rebase, cherry-pick, revert or bisect that is not finished.
    pub operation: Option<&'static str>,
    /// The name of the branch, `None` when the folder is on a commit by itself.
    pub branch: Option<String>,
    /// The full id of the commit.
    pub head: String,
    /// Every file that differs from the commit.
    pub files: Vec<Change>,
}

impl Look {
    /// The branch, or the commit when there is none, for a person to read.
    pub fn place(&self) -> String {
        self.branch.clone().unwrap_or_else(|| format!("commit {} without a branch", super::short(&self.head)))
    }

    /// Why the board does nothing in this folder, which should be on `branch`; `None` when nothing stands in the way.
    fn blocker(&self, branch: &str) -> Option<String> {
        if let Some(operation) = self.operation {
            return Some(format!("A {operation} is open in this folder. Finish or abort it first."));
        }
        let place = self.place();
        (self.branch.as_deref() != Some(branch))
            .then(|| format!("The folder is on {place}, not on the ticket's branch {branch}. Go back to it first."))
    }
}

/// Looks at the folder.
///
/// # Errors
/// Any part of it cannot be read: the folder is not a repository, has no commit, or git fails.
pub async fn look(dir: &Path) -> Result<Look, String> {
    let out = git(dir, &words(&["rev-parse", "--absolute-git-dir", "HEAD", "--symbolic-full-name", "HEAD"])).await?;
    let out = String::from_utf8_lossy(&out).into_owned();
    let mut lines = out.lines();
    let (Some(git_dir), Some(head), Some(name)) = (lines.next(), lines.next(), lines.next()) else {
        return Err("git does not say where the folder is".to_string());
    };
    let mut operation = None;
    for (file, what) in OPERATIONS {
        let there = tokio::fs::try_exists(Path::new(git_dir).join(file)).await;
        if there.map_err(|err| format!("{file} cannot be read: {err}"))? {
            operation = Some(what);
            break;
        }
    }
    let branch = name.strip_prefix("refs/heads/").map(str::to_string);
    Ok(Look { operation, branch, head: head.to_string(), files: status(dir).await? })
}

/// [`look`] before a command, for a folder that should be on `branch`.
///
/// # Errors
/// The sentence that says why nothing may run there, also when the folder cannot be read.
pub async fn look_to_run(dir: &Path, branch: &str) -> Result<Look, String> {
    let seen = look(dir).await.map_err(|err| format!("The board cannot read the git state of this folder: {err}"))?;
    match seen.blocker(branch) {
        Some(why) => Err(why),
        None => Ok(seen),
    }
}

/// Every file that differs from the folder's commit, each untracked file by itself.
///
/// # Errors
/// Git fails.
pub async fn status(dir: &Path) -> Result<Vec<Change>, String> {
    let out = git(dir, &words(&["status", "--porcelain", "-z", "--untracked-files=all", "--no-renames"])).await?;
    Ok(out
        .split(|b| *b == 0)
        .filter(|entry| entry.len() > 3)
        .map(|entry| Change { status: [entry[0], entry[1]], path: entry[3..].to_vec() })
        .collect())
}

/// What git ignores in the folder now, a wholly ignored folder as one entry ending in `/`.
///
/// # Errors
/// Git fails.
pub async fn ignored(dir: &Path) -> Result<Vec<Vec<u8>>, String> {
    let args = ["status", "--porcelain", "-z", "--ignored=matching", "--untracked-files=all", "--no-renames"];
    let out = git(dir, &words(&args)).await?;
    Ok(out.split(|b| *b == 0).filter_map(|entry| entry.strip_prefix(b"!! ")).map(<[u8]>::to_vec).collect())
}

/// Whether the file was ignored before the command ran: it is never removed, whatever the ignore files say now.
pub fn was_ignored(change: &Change, ignored: &[Vec<u8>]) -> bool {
    ignored.iter().any(|kept| change.path == *kept || (kept.ends_with(b"/") && change.path.starts_with(kept)))
}

/// Keeps the files of `list` as they are now in a commit under `refs/kanban/checks/<id>`, which no branch holds and no
/// push sends, so that putting them back loses nothing. What was staged and is not the same goes into a second one,
/// `<id>.staged`. Returns the names of the refs, the files first.
///
/// # Errors
/// Git fails.
pub async fn backup(dir: &Path, id: &str, list: &[Change]) -> Result<Vec<String>, String> {
    let index = std::env::temp_dir().join(format!("kanban-check-{id}.index"));
    let kept = backup_through(dir, &index, id, list, Staged::Kept).await;
    let _ = tokio::fs::remove_file(&index).await;
    kept
}

/// [`backup`] of the files alone, for a folder with a merge of the board that did not get to its end: what is staged
/// there is the merge itself, and while there is a conflict git cannot write it as a tree.
///
/// # Errors
/// Git fails.
pub async fn backup_files(dir: &Path, id: &str, list: &[Change]) -> Result<Vec<String>, String> {
    let index = std::env::temp_dir().join(format!("kanban-check-{id}.index"));
    let kept = backup_through(dir, &index, id, list, Staged::Left).await;
    let _ = tokio::fs::remove_file(&index).await;
    kept
}

/// What a copy does with what is staged and is not the same as the file.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Staged {
    /// It gets a copy of its own.
    Kept,
    /// It is left out.
    Left,
}

async fn backup_through(
    dir: &Path,
    index: &Path,
    id: &str,
    list: &[Change],
    staged: Staged,
) -> Result<Vec<String>, String> {
    let board = OsStr::new("Kanban board");
    let mail = OsStr::new("board@kanban.invalid");
    let env = [
        ("GIT_INDEX_FILE", index.as_os_str()),
        ("GIT_AUTHOR_NAME", board),
        ("GIT_AUTHOR_EMAIL", mail),
        ("GIT_COMMITTER_NAME", board),
        ("GIT_COMMITTER_EMAIL", mail),
    ];
    git_fed(dir, &words(&["read-tree", "HEAD"]), &env, &[]).await?;
    let mut paths = Vec::new();
    // a folder that is a repository of its own cannot go into a commit; it is not removed either
    for change in list.iter().filter(|c| !c.path.ends_with(b"/")) {
        // a file that is gone and was never committed (untracked, or only staged) has nothing to keep
        let committed = !change.untracked() && change.status[0] != b'A';
        if dir.join(change.os_path()).symlink_metadata().is_ok() || committed {
            paths.extend_from_slice(b":(literal)");
            paths.extend_from_slice(&change.path);
            paths.push(0);
        }
    }
    if !paths.is_empty() {
        let add = words(&["add", "-A", "-f", "--pathspec-from-file=-", "--pathspec-file-nul"]);
        git_fed(dir, &add, &env, &paths).await?;
    }
    let tree = git_fed(dir, &words(&["write-tree"]), &env, &[]).await?;
    let mut kept = vec![keep(dir, &env, &tree, id).await?];
    if staged == Staged::Kept && list.iter().any(Change::staged_apart) {
        // git refuses to write a tree while there is a conflict: then there is no copy, and nothing is put back
        let staged = git(dir, &words(&["write-tree"])).await?;
        kept.push(keep(dir, &env, &staged, &format!("{id}.staged")).await?);
    }
    prune(dir).await;
    Ok(kept)
}

/// Keeps a tree in a commit under `refs/kanban/checks/<name>`; returns the ref.
async fn keep(dir: &Path, env: &[(&str, &OsStr)], tree: &[u8], name: &str) -> Result<String, String> {
    let tree = String::from_utf8_lossy(tree).trim().to_string();
    let message = "What a check found changed in the folder, kept before it was put back";
    let commit = git_fed(dir, &words(&["commit-tree", &tree, "-p", "HEAD", "-m", message]), env, &[]).await?;
    let commit = String::from_utf8_lossy(&commit).trim().to_string();
    let name = format!("refs/kanban/checks/{name}");
    git(dir, &words(&["update-ref", &name, &commit])).await?;
    Ok(name)
}

/// Deletes the copies older than [`KEEP_COPIES_S`]. One that cannot be deleted stays.
async fn prune(dir: &Path) {
    let list = ["for-each-ref", "--format=%(committerdate:unix) %(refname)", "refs/kanban/checks"];
    let Ok(out) = git(dir, &words(&list)).await else { return };
    let oldest = kb_base::time::real_epoch() - KEEP_COPIES_S;
    for line in String::from_utf8_lossy(&out).lines() {
        let Some((at, name)) = line.split_once(' ') else { continue };
        if at.parse::<f64>().is_ok_and(|at| at < oldest) {
            let _ = git(dir, &words(&["update-ref", "-d", name])).await;
        }
    }
}

/// Git without the project's hooks: putting a file back must not run them.
fn quiet(list: &[&str]) -> Vec<OsString> {
    let mut args = words(&["-c", "core.hooksPath=/dev/null"]);
    args.extend(words(list));
    args
}

/// What tells that a file is still the one that was seen: a save, a rename over it or a new mode changes it.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Print {
    size: u64,
    modified: Option<std::time::SystemTime>,
    /// its number on the disk, its mode and when either or its content changed
    #[cfg(unix)]
    node: (u64, u32, i64, i64),
}

/// `None` when there is no file (a folder is none either: it is never removed as a whole).
async fn print_of(path: &Path) -> Option<Print> {
    let seen = tokio::fs::symlink_metadata(path).await.ok().filter(|seen| !seen.is_dir())?;
    Some(Print {
        size: seen.len(),
        modified: seen.modified().ok(),
        #[cfg(unix)]
        node: {
            use std::os::unix::fs::MetadataExt;
            (seen.ino(), seen.mode(), seen.ctime(), seen.ctime_nsec())
        },
    })
}

/// How the changed files and what is staged were just before they were copied. [`restore`] takes only a file that is
/// still like that, as only then it is the one in the copy.
#[derive(Debug)]
pub struct Marks {
    staged: Vec<u8>,
    files: HashMap<Vec<u8>, Option<Print>>,
}

/// Every entry of the index, conflicts included.
async fn staged(dir: &Path) -> Result<Vec<u8>, String> {
    git(dir, &words(&["ls-files", "-s", "-z"])).await
}

/// Notes how the files of `list` are now; to be called before [`backup`].
///
/// # Errors
/// Git cannot say what is staged.
pub async fn mark(dir: &Path, list: &[Change]) -> Result<Marks, String> {
    let mut files = HashMap::new();
    for change in list {
        files.insert(change.path.clone(), print_of(&dir.join(change.os_path())).await);
    }
    Ok(Marks { staged: staged(dir).await?, files })
}

/// Removes a file when it is still the one of the copy, and with `folders` also the folders that leaves empty.
/// A folder in `list` is a repository of its own: it stays, nothing of it was kept.
async fn remove(dir: &Path, change: &Change, marks: &Marks, folders: bool) {
    let path = dir.join(change.os_path());
    let now = print_of(&path).await;
    if now.is_none() || marks.files.get(&change.path) != Some(&now) || tokio::fs::remove_file(&path).await.is_err() {
        return;
    }
    for folder in path.ancestors().skip(1).take_while(|folder| folders && *folder != dir) {
        // fails, and ends the walk, at the first folder that still holds something
        if tokio::fs::remove_dir(folder).await.is_err() {
            break;
        }
    }
}

/// The folder's commit as its short id and its subject, for a person to read.
pub async fn last_commit(dir: &Path) -> Option<String> {
    let out = git(dir, &words(&["log", "-1", "--abbrev=7", "--format=%h “%s”"])).await.ok()?;
    Some(String::from_utf8_lossy(&out).trim().to_string())
}

/// The refs of the copy that was made for a row, when there is one: the files first, then what was staged.
pub async fn copies(dir: &Path, id: &str) -> Vec<String> {
    let names = [format!("refs/kanban/checks/{id}"), format!("refs/kanban/checks/{id}.staged")];
    let list = ["for-each-ref", "--format=%(refname)", &names[0], &names[1]];
    let out = git(dir, &words(&list)).await.unwrap_or_default();
    let found = String::from_utf8_lossy(&out).into_owned();
    names.into_iter().filter(|name| found.lines().any(|line| line == name)).collect()
}

/// Puts back the files of `list`, of which there is a copy, and touches no other (only after [`backup`]: that refuses a
/// path which now leads out of the folder through a link); returns what still differs from the
/// folder's commit. Nothing is overwritten: a file goes only while it is the one of the copy (`marks`), and git then
/// writes the commit's file only where there is none. A file that was saved again meanwhile stays and is returned.
///
/// # Errors
/// Git cannot say what differs, or something else was staged since the copy: then nothing was touched.
pub async fn restore(dir: &Path, list: &[Change], marks: &Marks) -> Result<Vec<Change>, String> {
    if staged(dir).await? != marks.staged {
        return Err(NOT_ALONE.to_string());
    }
    let mut tracked = Vec::new();
    let mut literal = Vec::new();
    for change in list.iter().filter(|c| !c.untracked()) {
        tracked.extend_from_slice(&change.path);
        tracked.push(0);
        literal.extend_from_slice(b":(literal)");
        literal.extend_from_slice(&change.path);
        literal.push(0);
    }
    if !tracked.is_empty() {
        let reset = quiet(&["reset", "-q", "HEAD", "--pathspec-from-file=-", "--pathspec-file-nul"]);
        if git_fed(dir, &reset, &[], &literal).await.is_err() {
            // git is locked or cannot write: what it cannot put back is not removed either
            return status(dir).await;
        }
    }
    // git lists a file twice that was taken out of the index and is still there; it is removed once
    let new = |change: &Change| change.untracked() || change.status[0] == b'A';
    for change in list {
        remove(dir, change, marks, new(change)).await;
    }
    if !tracked.is_empty() {
        // without `-f` it leaves a file that is there alone; it also grumbles about files that were only staged
        let write = quiet(&["checkout-index", "-q", "-u", "-z", "--stdin"]);
        if git_fed(dir, &write, &[], &tracked).await.is_err() {
            // git may end at the first file it cannot write: the ones after it are written one by one, without `-u`,
            // so that a lock somebody else holds on the index is no reason to leave them out
            let write = quiet(&["checkout-index", "-q", "-z", "--stdin"]);
            for change in list.iter().filter(|c| !new(c)) {
                if dir.join(change.os_path()).symlink_metadata().is_err() {
                    let _ = git_fed(dir, &write, &[], &[&change.path[..], &[0]].concat()).await;
                }
            }
        }
    }
    status(dir).await
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn repo() -> tempfile::TempDir {
        let dir = tempfile::tempdir().expect("temporary folder");
        std::fs::write(dir.path().join(".gitignore"), "kept/\n").expect(".gitignore");
        std::fs::write(dir.path().join("a.txt"), "one\n").expect("a.txt");
        for args in [
            &["init", "-q", "-b", "main"][..],
            &["add", "."],
            &["-c", "user.email=t@t", "-c", "user.name=T", "commit", "-q", "-m", "first"],
        ] {
            git(dir.path(), &words(args)).await.expect("git");
        }
        std::fs::create_dir_all(dir.path().join("kept")).expect("folder");
        std::fs::write(dir.path().join("kept/env"), "secret\n").expect("ignored");
        dir
    }

    async fn shown(dir: &Path, what: &str) -> String {
        String::from_utf8_lossy(&git(dir, &words(&["show", what])).await.expect("show")).into_owned()
    }

    /// Everything that differs, put back as the board does it.
    async fn restore_all(dir: &Path, keep: &[Vec<u8>]) -> Vec<Change> {
        let list: Vec<Change> =
            status(dir).await.expect("status").into_iter().filter(|c| !was_ignored(c, keep)).collect();
        take_back(dir, &list).await
    }

    /// `list` put back as it is now.
    async fn take_back(dir: &Path, list: &[Change]) -> Vec<Change> {
        let marks = mark(dir, list).await.expect("marks");
        restore(dir, list, &marks).await.expect("restore")
    }

    /// Runs git as a person does, whether it succeeds or not.
    fn by_hand(dir: &Path, args: &[&str]) {
        let who = ["-c", "user.email=t@t", "-c", "user.name=T", "-c", "commit.gpgsign=false"];
        let mut command = std::process::Command::new("git");
        command.args(who).args(args).current_dir(dir).env("GIT_EDITOR", "true").output().expect("git runs");
    }

    /// `main` and `other` with a change of the same line, so that joining them stops half way.
    async fn two_branches() -> tempfile::TempDir {
        let dir = repo().await;
        let path = dir.path();
        by_hand(path, &["checkout", "-qb", "other"]);
        std::fs::write(path.join("a.txt"), "theirs\n").expect("edit");
        by_hand(path, &["commit", "-qam", "theirs"]);
        by_hand(path, &["checkout", "-q", "main"]);
        std::fs::write(path.join("a.txt"), "ours\n").expect("edit");
        by_hand(path, &["commit", "-qam", "ours"]);
        dir
    }

    #[tokio::test]
    async fn an_operation_that_is_not_finished_is_seen() {
        for (args, what) in [
            (&["merge", "other"][..], "merge"),
            (&["merge", "--no-commit", "--no-ff", "-Xours", "other"], "merge"),
            (&["rebase", "other"], "rebase"),
            (&["rebase", "--apply", "other"], "rebase"),
            (&["cherry-pick", "other"], "cherry-pick"),
            (&["revert", "--no-edit", "HEAD~1"], "revert"),
            (&["bisect", "start"], "bisect"),
        ] {
            let dir = two_branches().await;
            assert_eq!(look_to_run(dir.path(), "main").await.expect("free").operation, None, "{args:?}");
            by_hand(dir.path(), args);
            let seen = look(dir.path()).await.expect("look");
            assert_eq!(seen.operation, Some(what), "{args:?}");
            let why = look_to_run(dir.path(), "main").await.expect_err("nothing runs there");
            assert_eq!(why, format!("A {what} is open in this folder. Finish or abort it first."));
        }
    }

    #[tokio::test]
    async fn a_folder_off_its_branch_or_that_git_cannot_read_is_said_so() {
        let dir = repo().await;
        let path = dir.path();
        by_hand(path, &["checkout", "-qb", "side"]);
        let why = look_to_run(path, "main").await.expect_err("another branch");
        assert_eq!(why, "The folder is on side, not on the ticket's branch main. Go back to it first.");
        by_hand(path, &["checkout", "-q", "--detach"]);
        let why = look_to_run(path, "main").await.expect_err("no branch");
        assert!(why.starts_with("The folder is on commit "), "{why}");
        assert!(why.contains(" without a branch, not on the ticket's branch main."), "{why}");
        std::fs::write(path.join(".git/index"), "broken").expect("break it");
        let why = look_to_run(path, "main").await.expect_err("broken");
        assert!(why.starts_with("The board cannot read the git state of this folder: "), "{why}");
    }

    #[tokio::test]
    async fn a_conflict_that_only_the_index_knows_gets_no_copy() {
        let dir = two_branches().await;
        by_hand(dir.path(), &["merge", "--squash", "other"]);
        let seen = look(dir.path()).await.expect("look");
        assert_eq!((seen.operation, names(&seen.files)), (None, vec!["a.txt".to_string()]));
        backup(dir.path(), "conflict", &seen.files).await.expect_err("no copy of a conflict");
    }

    #[tokio::test]
    async fn only_the_files_that_were_copied_are_put_back() {
        let dir = repo().await;
        let path = dir.path();
        std::fs::write(path.join("a.txt"), "by the command\n").expect("edit");
        let list = status(path).await.expect("status");
        std::fs::write(path.join("mine.txt"), "written a moment later\n").expect("new");

        let left = take_back(path, &list).await;

        assert_eq!(names(&left), ["mine.txt"]);
        assert_eq!(std::fs::read_to_string(path.join("mine.txt")).expect("kept"), "written a moment later\n");
        assert_eq!(std::fs::read_to_string(path.join("a.txt")).expect("a.txt"), "one\n");
    }

    #[tokio::test]
    async fn a_file_saved_after_the_copy_is_not_overwritten() {
        let dir = repo().await;
        let path = dir.path();
        for file in ["a.txt", "new.txt", "other.txt"] {
            std::fs::write(path.join(file), "by the command\n").expect("write");
        }
        let list = status(path).await.expect("status");
        let marks = mark(path, &list).await.expect("marks");
        backup(path, "late", &list).await.expect("copy");
        for file in ["a.txt", "new.txt"] {
            std::fs::write(path.join(file), "saved by hand\n").expect("save");
        }
        assert_eq!(status(path).await.expect("status"), list, "git's list does not tell the difference");

        let left = restore(path, &list, &marks).await.expect("restore");

        assert_eq!(names(&left), ["a.txt", "new.txt"]);
        for file in ["a.txt", "new.txt"] {
            assert_eq!(std::fs::read_to_string(path.join(file)).expect(file), "saved by hand\n");
        }
        assert!(!path.join("other.txt").exists());
    }

    #[tokio::test]
    async fn what_is_staged_after_the_copy_stops_the_putting_back() {
        let dir = repo().await;
        let path = dir.path();
        std::fs::write(path.join("a.txt"), "first\n").expect("edit");
        by_hand(path, &["add", "a.txt"]);
        let list = status(path).await.expect("status");
        let marks = mark(path, &list).await.expect("marks");
        std::fs::write(path.join("a.txt"), "staged later\n").expect("edit");
        by_hand(path, &["add", "a.txt"]);

        assert_eq!(restore(path, &list, &marks).await, Err(NOT_ALONE.to_string()));
        assert_eq!(shown(path, ":a.txt").await, "staged later\n");
    }

    #[tokio::test]
    async fn a_file_taken_out_of_the_index_comes_back_whole() {
        let dir = repo().await;
        let path = dir.path();
        by_hand(path, &["rm", "-q", "--cached", "a.txt"]);
        let list = status(path).await.expect("status");
        assert_eq!(list.len(), 2, "gone from the index, and there as a new file");
        assert_eq!(names(&list), ["a.txt"]);
        assert!(restore_all(path, &[]).await.is_empty());
        assert_eq!(std::fs::read_to_string(path.join("a.txt")).expect("a.txt"), "one\n");
    }

    #[tokio::test]
    async fn a_file_that_became_a_folder_comes_back_only_when_nothing_else_is_in_it() {
        for late in [false, true] {
            let dir = repo().await;
            let path = dir.path();
            std::fs::remove_file(path.join("a.txt")).expect("delete");
            std::fs::create_dir(path.join("a.txt")).expect("folder");
            std::fs::write(path.join("a.txt/x"), "by the command\n").expect("new");
            let list = status(path).await.expect("status");
            let marks = mark(path, &list).await.expect("marks");
            if late {
                std::fs::write(path.join("a.txt/mine"), "by hand\n").expect("late");
            }
            let left = restore(path, &list, &marks).await.expect("restore");
            assert!(!path.join("a.txt/x").exists());
            assert_eq!(left.is_empty(), !late, "{left:?}");
            let kept = if late { "a.txt/mine" } else { "a.txt" };
            let text = std::fs::read_to_string(path.join(kept)).expect(kept);
            assert_eq!(text, if late { "by hand\n" } else { "one\n" });
        }
    }

    #[tokio::test]
    async fn a_file_git_cannot_write_does_not_keep_the_others_away() {
        let dir = repo().await;
        let path = dir.path();
        std::fs::create_dir(path.join("d")).expect("folder");
        std::fs::write(path.join("d/x"), "one\n").expect("d/x");
        std::fs::write(path.join("z.txt"), "one\n").expect("z.txt");
        by_hand(path, &["add", "."]);
        by_hand(path, &["commit", "-qm", "more"]);
        std::fs::remove_dir_all(path.join("d")).expect("delete");
        std::fs::write(path.join("d"), "by the command\n").expect("a file in its place");
        std::fs::write(path.join("z.txt"), "by the command\n").expect("edit");
        let list = status(path).await.expect("status");
        let marks = mark(path, &list).await.expect("marks");
        std::fs::write(path.join("d"), "saved by hand\n").expect("save");

        let left = restore(path, &list, &marks).await.expect("restore");

        assert_eq!(names(&left), ["d/x", "d"]);
        assert_eq!(std::fs::read_to_string(path.join("d")).expect("d"), "saved by hand\n");
        assert_eq!(std::fs::read_to_string(path.join("z.txt")).expect("z.txt"), "one\n");
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_folder_that_became_a_link_out_of_the_repository_gets_no_copy_so_nothing_is_put_back() {
        let dir = repo().await;
        let path = dir.path();
        let outside = tempfile::tempdir().expect("outside");
        std::fs::write(outside.path().join("x"), "a file of a person\n").expect("outside file");
        std::fs::create_dir(path.join("d")).expect("folder");
        std::fs::write(path.join("d/x"), "one\n").expect("d/x");
        by_hand(path, &["add", "."]);
        by_hand(path, &["commit", "-qm", "more"]);
        std::fs::remove_dir_all(path.join("d")).expect("delete");
        std::os::unix::fs::symlink(outside.path(), path.join("d")).expect("link");
        let list = status(path).await.expect("status");

        let copy = backup(path, "row", &list).await;

        assert!(copy.is_err(), "{copy:?}");
        let kept = std::fs::read_to_string(outside.path().join("x")).expect("outside file");
        assert_eq!(kept, "a file of a person\n");
    }

    #[tokio::test]
    async fn the_copies_of_a_row_are_found_again() {
        let dir = repo().await;
        let path = dir.path();
        std::fs::write(path.join("a.txt"), "staged\n").expect("edit");
        by_hand(path, &["add", "a.txt"]);
        std::fs::write(path.join("a.txt"), "file\n").expect("edit");
        let list = status(path).await.expect("status");
        let made = backup(path, "row", &list).await.expect("copy");
        assert_eq!((copies(path, "row").await, made.len()), (made, 2));
        assert!(copies(path, "ro").await.is_empty());
    }

    #[tokio::test]
    async fn a_file_staged_and_deleted_again_does_not_stop_the_copy() {
        let dir = repo().await;
        let path = dir.path();
        std::fs::write(path.join("s"), "x\n").expect("new");
        git(path, &words(&["add", "s"])).await.expect("add");
        std::fs::remove_file(path.join("s")).expect("delete");
        std::fs::write(path.join("a.txt"), "two\n").expect("edit");
        let changed = status(path).await.expect("status");
        backup(path, "staged", &changed).await.expect("copy");
        assert!(take_back(path, &changed).await.is_empty());
        // what was staged was nowhere but in the index
        assert_eq!(shown(path, "refs/kanban/checks/staged.staged:s").await, "x\n");
    }

    #[tokio::test]
    async fn the_folders_a_new_file_leaves_empty_go_with_it() {
        let dir = repo().await;
        let path = dir.path();
        std::fs::create_dir_all(path.join("out/kết quả")).expect("folders");
        std::fs::write(path.join("out/kết quả/a b.txt"), "y\n").expect("new");
        assert!(restore_all(path, &[]).await.is_empty());
        assert!(!path.join("out").exists() && path.join("a.txt").exists());
    }

    #[tokio::test]
    async fn a_copy_is_kept_for_thirty_days() {
        let dir = repo().await;
        let path = dir.path();
        std::fs::write(path.join("a.txt"), "two\n").expect("edit");
        let changed = status(path).await.expect("status");
        for n in 0..25 {
            backup(path, &format!("copy{n}"), &changed).await.expect("copy");
        }
        for (name, days) in [("young", 29.0), ("old", 31.0)] {
            let at = format!("@{} +0000", (kb_base::time::real_epoch() - days * 24.0 * 3600.0) as i64);
            let env = [
                ("GIT_COMMITTER_DATE", OsStr::new(&at)),
                ("GIT_COMMITTER_NAME", OsStr::new("T")),
                ("GIT_COMMITTER_EMAIL", OsStr::new("t@t")),
                ("GIT_AUTHOR_NAME", OsStr::new("T")),
                ("GIT_AUTHOR_EMAIL", OsStr::new("t@t")),
            ];
            let tree = git(path, &words(&["rev-parse", "HEAD^{tree}"])).await.expect("tree");
            keep(path, &env, &tree, name).await.expect("copy");
        }
        backup(path, "last", &changed).await.expect("copy");
        let out = git(path, &words(&["for-each-ref", "--format=%(refname:lstrip=3)", "refs/kanban/checks"]))
            .await
            .expect("refs");
        let kept = String::from_utf8_lossy(&out);
        assert_eq!(kept.lines().count(), 27, "{kept}");
        assert!(kept.contains("young") && !kept.contains("old"), "{kept}");
    }

    #[tokio::test]
    async fn exactly_what_changed_is_put_back() {
        let dir = repo().await;
        let path = dir.path();
        let kept = ignored(path).await.expect("ignored");
        std::fs::remove_file(path.join("a.txt")).expect("delete");
        std::fs::write(path.join("b *.txt"), "new\n").expect("new");
        std::fs::write(path.join("staged.txt"), "new\n").expect("staged");
        git(path, &words(&["add", "staged.txt"])).await.expect("add");

        let left = restore_all(path, &kept).await;

        assert_eq!(names(&left), Vec::<String>::new());
        assert_eq!(names(&status(path).await.expect("status")), Vec::<String>::new());
        assert_eq!(std::fs::read_to_string(path.join("a.txt")).expect("a.txt"), "one\n");
    }

    #[tokio::test]
    async fn what_is_put_back_is_kept_in_a_ref_no_branch_holds() {
        let dir = repo().await;
        let path = dir.path();
        std::fs::write(path.join("a.txt"), "mine\n").expect("edit");
        std::fs::write(path.join("notes *.txt"), "written meanwhile\n").expect("new");
        let index = status(path).await.expect("status");

        let kept = backup(path, "row1", &index).await.expect("backup");
        take_back(path, &index).await;

        assert_eq!(kept, ["refs/kanban/checks/row1"]);
        let name = &kept[0];
        for (file, text) in [("a.txt", "mine\n"), ("notes *.txt", "written meanwhile\n")] {
            assert_eq!(shown(path, &format!("{name}:{file}")).await, text, "{file}");
        }
        let branches = git(path, &words(&["branch", "--contains", name])).await.expect("branches");
        assert_eq!(String::from_utf8_lossy(&branches), "");
    }

    #[tokio::test]
    async fn a_rewritten_ignore_file_does_not_cost_the_ignored_files() {
        let dir = repo().await;
        let path = dir.path();
        let kept = ignored(path).await.expect("ignored");
        std::fs::write(path.join(".gitignore"), "other/\n").expect("rewrite");
        std::fs::create_dir_all(path.join("sub")).expect("folder");
        std::fs::write(path.join("sub/.gitignore"), "x\n").expect("new ignore file");

        restore_all(path, &kept).await;

        assert_eq!(std::fs::read_to_string(path.join("kept/env")).expect("kept"), "secret\n");
        assert_eq!(names(&status(path).await.expect("status")), Vec::<String>::new());
    }

    #[tokio::test]
    async fn when_git_cannot_put_the_ignore_file_back_the_ignored_files_stay() {
        let dir = repo().await;
        let path = dir.path();
        let kept = ignored(path).await.expect("ignored");
        std::fs::write(path.join(".gitignore"), "other/\n").expect("rewrite");
        // what a git command killed half way leaves: nothing can be checked out
        std::fs::write(path.join(".git/index.lock"), "").expect("lock");

        let left = restore_all(path, &kept).await;

        assert_eq!(std::fs::read_to_string(path.join("kept/env")).expect("kept"), "secret\n");
        assert!(names(&left).contains(&".gitignore".to_string()), "{left:?}");
    }

    #[tokio::test]
    async fn a_repository_made_inside_the_folder_stays() {
        let dir = repo().await;
        let path = dir.path();
        std::fs::create_dir_all(path.join("inner")).expect("folder");
        git(&path.join("inner"), &words(&["init", "-q"])).await.expect("init");
        std::fs::write(path.join("inner/work.txt"), "w\n").expect("work");

        let left = restore_all(path, &[]).await;

        assert!(path.join("inner/work.txt").exists());
        assert_eq!(names(&left), ["inner/"]);
    }
}
