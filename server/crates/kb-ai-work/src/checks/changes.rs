//! What a command changed in a ticket's folder, and putting exactly that back. Files that git ignores do not count.

use std::collections::HashSet;
use std::ffi::OsString;
use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use tokio::process::Command;

/// The most a git call of this module may take.
const GIT_TIMEOUT_S: u64 = 120;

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

    fn untracked(&self) -> bool {
        self.status == *b"??"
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

fn prefixed(prefix: &str, path: &OsString) -> OsString {
    let mut out = OsString::from(prefix);
    out.push(path);
    out
}

/// Runs git in `dir`; returns its standard output when it ends with 0.
async fn git(dir: &Path, args: &[OsString]) -> Result<Vec<u8>, String> {
    let mut command = Command::new("git");
    command.args(args).current_dir(dir).stdin(Stdio::null()).kill_on_drop(true);
    command.env("GIT_OPTIONAL_LOCKS", "0").env("GIT_TERMINAL_PROMPT", "0");
    let out = tokio::time::timeout(Duration::from_secs(GIT_TIMEOUT_S), command.output())
        .await
        .map_err(|_| "git did not answer in time".to_string())?
        .map_err(|e| format!("git could not be run: {e}"))?;
    if out.status.success() { Ok(out.stdout) } else { Err(String::from_utf8_lossy(&out.stderr).trim().to_string()) }
}

fn words(list: &[&str]) -> Vec<OsString> {
    list.iter().map(OsString::from).collect()
}

/// The full id of the folder's commit.
///
/// # Errors
/// Git fails: the folder is not a repository or has no commit.
pub async fn head(dir: &Path) -> Result<String, String> {
    let out = git(dir, &words(&["rev-parse", "HEAD"])).await?;
    Ok(String::from_utf8_lossy(&out).trim().to_string())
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

/// What is in `after` and was not in `before`.
pub fn new_since(before: &[Change], after: Vec<Change>) -> Vec<Change> {
    let known: HashSet<&Change> = before.iter().collect();
    after.into_iter().filter(|c| !known.contains(c)).collect()
}

/// A tracked file goes back to the commit; one that was only staged is unstaged and removed.
async fn put_back(dir: &Path, change: &Change) {
    let path = change.os_path();
    let literal = prefixed(":(literal)", &path);
    let mut reset = words(&["reset", "-q", "HEAD", "--"]);
    reset.push(literal.clone());
    let _ = git(dir, &reset).await;
    let mut known = words(&["cat-file", "-e"]);
    known.push(prefixed("HEAD:", &path));
    if git(dir, &known).await.is_ok() {
        let mut checkout = words(&["checkout", "-q", "HEAD", "--"]);
        checkout.push(literal);
        let _ = git(dir, &checkout).await;
    } else {
        remove(dir, change);
    }
}

fn remove(dir: &Path, change: &Change) {
    let path = dir.join(change.os_path());
    // a folder is listed only when it is a repository of its own that the command made
    if change.path.ends_with(b"/") {
        let _ = std::fs::remove_dir_all(path);
    } else {
        let _ = std::fs::remove_file(path);
    }
}

/// Puts back or removes exactly what differs from `before`; returns what could not be.
///
/// The order matters: tracked files first, then new ignore files, and only then the other new files, as git lists them
/// after that. A command that rewrote `.gitignore` would otherwise make every ignored file look new, and lose it.
///
/// # Errors
/// Git fails.
pub async fn restore(dir: &Path, before: &[Change]) -> Result<Vec<Change>, String> {
    let now = new_since(before, status(dir).await?);
    for change in now.iter().filter(|c| !c.untracked()) {
        put_back(dir, change).await;
    }
    let now = new_since(before, status(dir).await?);
    for change in now.iter().filter(|c| c.untracked()) {
        if change.path == b".gitignore" || change.path.ends_with(b"/.gitignore") {
            remove(dir, change);
        }
    }
    let now = new_since(before, status(dir).await?);
    for change in now.iter().filter(|c| c.untracked()) {
        remove(dir, change);
    }
    Ok(new_since(before, status(dir).await?))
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

    fn names(list: &[Change]) -> Vec<String> {
        list.iter().map(Change::name).collect()
    }

    #[tokio::test]
    async fn exactly_what_changed_is_put_back() {
        let dir = repo().await;
        let path = dir.path();
        // a file that was already changed before the command stays as it is
        std::fs::write(path.join("mine.txt"), "mine\n").expect("mine");
        let before = status(path).await.expect("status");
        std::fs::remove_file(path.join("a.txt")).expect("delete");
        std::fs::write(path.join("b *.txt"), "new\n").expect("new");
        std::fs::write(path.join("staged.txt"), "new\n").expect("staged");
        git(path, &words(&["add", "staged.txt"])).await.expect("add");

        let left = restore(path, &before).await.expect("restore");

        assert_eq!(names(&left), Vec::<String>::new());
        assert_eq!(names(&status(path).await.expect("status")), ["mine.txt"]);
        assert_eq!(std::fs::read_to_string(path.join("a.txt")).expect("a.txt"), "one\n");
    }

    #[tokio::test]
    async fn a_rewritten_ignore_file_does_not_cost_the_ignored_files() {
        let dir = repo().await;
        let path = dir.path();
        let before = status(path).await.expect("status");
        std::fs::write(path.join(".gitignore"), "other/\n").expect("rewrite");
        std::fs::create_dir_all(path.join("sub")).expect("folder");
        std::fs::write(path.join("sub/.gitignore"), "x\n").expect("new ignore file");

        restore(path, &before).await.expect("restore");

        assert_eq!(std::fs::read_to_string(path.join("kept/env")).expect("kept"), "secret\n");
        assert_eq!(names(&status(path).await.expect("status")), Vec::<String>::new());
    }
}
