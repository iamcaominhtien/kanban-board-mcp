//! Removing an uploaded file once the last thing that used it is gone.
//!
//! The same file can be named by many things: an idea's page, a comment, a ticket's description, a Docs page, a
//! drawing, a file in a workspace. Nothing keeps a count, so before a file is removed every text column of the
//! database and every file in the uploads and workspace folders is searched for it. Whenever the search cannot be
//! complete (an error, a folder that cannot be read, too much to read), the file is kept: a stray file costs disk
//! space, a removed one that was still used is lost.

use std::collections::HashSet;
use std::fs;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use kb_base::pypath;
use kb_db::Session;
use kb_db::entities::META;
use kb_db::sea_orm::sea_query::{Alias, Cond, Expr, ExprTrait, Query};
use kb_db::sea_orm::{ConnectionTrait, DbErr};
use kb_files::uploads;

use crate::workspace;

/// Files looked at in one search; a folder tree with more is not searched to the end, so the file stays.
const MAX_FILES: usize = 20_000;
/// Bytes read in one search, for the same reason.
const MAX_BYTES: u64 = 512 * 1024 * 1024;

/// Removes each upload of `urls` (`/uploads/<name>`) that nothing on the board names any more, and returns how many
/// were removed. Only a file the upload routes named (`<stem>-<12 hex digits>[.ext]`, directly in the uploads folder)
/// is ever removed: drawings and other files the board keeps there are not uploads of one thing.
///
/// Call it after the thing that used the files is gone from the database.
pub async fn remove_unused(session: &Session, urls: &[&str]) -> usize {
    let mut targets = Vec::new();
    for url in urls {
        let Some((name, token)) = upload_name(url) else {
            continue;
        };
        let Some(path) = uploads::resolve_upload_path(&name) else {
            continue;
        };
        if !tokio::fs::symlink_metadata(&path).await.is_ok_and(|meta| meta.is_file()) {
            continue;
        }
        match used_in_database(session, &token).await {
            Ok(false) => targets.push(Target { path, token: token.into_bytes() }),
            Ok(true) => {}
            Err(error) => tracing::warn!(target: "uploads", "Kept {name}: could not search the database ({error})"),
        }
    }
    if targets.is_empty() {
        return 0;
    }
    let Ok(settings) = workspace::get_workspace_settings(session).await else {
        return 0;
    };
    // not `default_root()`: the environment can point that anywhere, a drive included
    let chosen = settings.root_path != "~/kanban-workspace";
    let workspace_root = PathBuf::from(pypath::realpath(&pypath::expanduser(&settings.root_path)).await);
    let removed = tokio::task::spawn_blocking(move || {
        if chosen && looks_unmounted(&workspace_root) {
            return Err(io::Error::other(format!(
                "{} is empty or not there: it may be a drive that is not mounted",
                workspace_root.display()
            )));
        }
        let roots = [uploads::get_uploads_dir(false), workspace_root];
        let used = used_in_files(&roots, &targets)?;
        let unused = targets.iter().zip(used).filter(|(_, used)| !used);
        Ok::<_, io::Error>(unused.filter(|(target, _)| fs::remove_file(&target.path).is_ok()).count())
    })
    .await;
    match removed {
        Ok(Ok(removed)) => removed,
        Ok(Err(error)) => {
            tracing::warn!(target: "uploads", "Kept the files of a deleted entry: {error}");
            0
        }
        Err(_) => 0,
    }
}

/// An upload nothing in the database names: its file and the part of its name that is searched for.
struct Target {
    path: PathBuf,
    token: Vec<u8>,
}

/// The file name of an upload url and the part of it that no other upload shares (the 12 hex digits), which is what
/// is searched for: an address written with a ticket key in it has its hyphens encoded, the digits never change.
fn upload_name(url: &str) -> Option<(String, String)> {
    let rest = url.strip_prefix("/uploads/")?;
    let name = rest.split(['?', '#']).next()?;
    if name.contains(['/', '\\', '%']) {
        return None;
    }
    let stem = name.rsplit_once('.').map_or(name, |(stem, _)| stem);
    let (_, token) = stem.rsplit_once('-')?;
    (token.len() == 12 && token.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)))
        .then(|| (name.to_string(), token.to_string()))
}

/// Whether any text column of any table holds `token`.
async fn used_in_database(session: &Session, token: &str) -> Result<bool, DbErr> {
    let present = kb_db::schema::table_names(session).await?;
    let pattern = format!("%{token}%");
    for table in META.iter().filter(|t| present.iter().any(|name| name == t.name)) {
        let mut any = Cond::any();
        let mut texts = 0;
        for column in table.columns.iter().filter(|c| c.kind == "str") {
            any = any.add(Expr::col(Alias::new(column.name)).like(pattern.as_str()));
            texts += 1;
        }
        if texts == 0 {
            continue;
        }
        let mut query = Query::select();
        query.expr(Expr::val(1)).from(Alias::new(table.name)).cond_where(any).limit(1);
        let statement = session.get_database_backend().build(&query);
        if session.query_one_raw(statement).await?.is_some() {
            return Ok(true);
        }
    }
    Ok(false)
}

/// Whether a workspace folder somebody picked looks like a drive that is not mounted: not there, not readable, or with
/// nothing in it (an empty mount point). `~/kanban-workspace` is in the home folder and is never asked about.
fn looks_unmounted(root: &Path) -> bool {
    fs::read_dir(root).map_or(true, |mut entries| entries.next().is_none())
}

/// For each target, whether a file under one of `roots` (other than a target itself) holds its token. Links are
/// followed. Fails when an answer would be a guess: a folder or file that cannot be read, a link that leads nowhere,
/// a root on a drive that is not there, or too much to read.
fn used_in_files(roots: &[PathBuf], targets: &[Target]) -> io::Result<Vec<bool>> {
    let mut used = vec![false; targets.len()];
    let mut folders = Vec::new();
    for root in roots {
        match fs::metadata(root) {
            Ok(meta) if meta.is_dir() => folders.push(root.clone()),
            Ok(_) => return Err(io::Error::other(format!("{} is not a folder", root.display()))),
            // a folder nothing was ever written to; without its parent it may be a drive that is not mounted
            Err(error) if error.kind() == io::ErrorKind::NotFound && root.parent().is_some_and(Path::is_dir) => {}
            Err(error) => return Err(error),
        }
    }
    let mut seen = HashSet::new();
    let mut files = 0;
    let mut bytes = 0;
    while let Some(folder) = folders.pop() {
        // a link back up the tree is walked once
        if !seen.insert(fs::canonicalize(&folder)?) {
            continue;
        }
        for entry in fs::read_dir(&folder)? {
            let path = entry?.path();
            let meta = fs::metadata(&path)?;
            if meta.is_dir() {
                folders.push(path);
            } else if meta.is_file() && targets.iter().all(|target| target.path != path) {
                files += 1;
                bytes += meta.len();
                if files > MAX_FILES || bytes > MAX_BYTES {
                    return Err(io::Error::other("there is too much to search"));
                }
                mark(&path, targets, &mut used)?;
                if used.iter().all(|used| *used) {
                    return Ok(used);
                }
            }
        }
    }
    Ok(used)
}

/// Sets `used` for every target whose token the file at `path` holds, reading it a piece at a time.
fn mark(path: &Path, targets: &[Target], used: &mut [bool]) -> io::Result<()> {
    let longest = targets.iter().map(|target| target.token.len()).max().unwrap_or(1);
    let mut file = fs::File::open(path)?;
    let mut buffer = vec![0u8; 64 * 1024];
    // the end of the last piece is kept, so a match cut in two is still found
    let mut kept = 0;
    loop {
        let read = file.read(&mut buffer[kept..])?;
        if read == 0 {
            return Ok(());
        }
        let filled = kept + read;
        for (target, used) in targets.iter().zip(used.iter_mut()) {
            *used = *used || buffer[..filled].windows(target.token.len()).any(|window| window == target.token);
        }
        kept = filled.min(longest - 1);
        buffer.copy_within(filled - kept..filled, 0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_file_an_upload_named_has_a_name_to_search_for() {
        let found = upload_name("/uploads/run-notes-0123456789ab.md?name=x");
        assert_eq!(found, Some(("run-notes-0123456789ab.md".to_string(), "0123456789ab".to_string())));
        for url in [
            "/uploads/sketches/sk_1.png",
            "/uploads/../secret-0123456789ab",
            "/uploads/plain.txt",
            "/uploads/short-012345.txt",
            "https://example.com/uploads/a-0123456789ab.md",
            "/uploads/a%2F-0123456789ab.md",
        ] {
            assert_eq!(upload_name(url), None, "{url}");
        }
    }

    fn target(folder: &Path, token: &str) -> Target {
        let path = folder.join(format!("target-{token}"));
        fs::write(&path, token).unwrap();
        Target { path, token: token.as_bytes().to_vec() }
    }

    #[test]
    fn a_name_cut_between_two_reads_is_still_found() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("big.txt");
        let mut text = vec![b'x'; 64 * 1024 - 6];
        text.extend_from_slice(b"0123456789ab");
        text.extend(vec![b'y'; 100]);
        fs::write(&path, &text).unwrap();
        let targets = [target(folder.path(), "0123456789ab"), target(folder.path(), "ffffffffffff")];
        let roots = [folder.path().to_path_buf()];

        assert_eq!(used_in_files(&roots, &targets).unwrap(), [true, false]);
        fs::remove_file(&path).unwrap();
        assert_eq!(used_in_files(&roots, &targets).unwrap(), [false, false]);
    }

    #[test]
    fn a_folder_never_made_holds_nothing_but_one_on_a_missing_drive_is_a_guess() {
        let folder = tempfile::tempdir().unwrap();
        let targets = [target(folder.path(), "0123456789ab")];

        assert_eq!(used_in_files(&[folder.path().join("never")], &targets).unwrap(), [false]);
        assert!(used_in_files(&[folder.path().join("drive").join("workspace")], &targets).is_err());
    }

    #[test]
    fn a_picked_folder_that_is_gone_or_empty_looks_like_a_drive_that_is_not_mounted() {
        let folder = tempfile::tempdir().unwrap();

        assert!(looks_unmounted(folder.path()));
        assert!(looks_unmounted(&folder.path().join("never")));
        fs::write(folder.path().join("note.md"), "x").unwrap();
        assert!(!looks_unmounted(folder.path()));
    }

    #[cfg(unix)]
    #[test]
    fn a_linked_folder_is_searched_and_a_link_that_leads_nowhere_is_a_guess() {
        use std::os::unix::fs::symlink;
        let folder = tempfile::tempdir().unwrap();
        let elsewhere = tempfile::tempdir().unwrap();
        let targets = [target(folder.path(), "0123456789ab")];
        let root = folder.path().join("workspace");
        fs::create_dir(&root).unwrap();
        fs::write(elsewhere.path().join("note.md"), "see 0123456789ab").unwrap();
        symlink(elsewhere.path(), root.join("linked")).unwrap();
        symlink(&root, root.join("loop")).unwrap();

        assert_eq!(used_in_files(std::slice::from_ref(&root), &targets).unwrap(), [true]);
        symlink(elsewhere.path().join("gone"), root.join("dangling")).unwrap();
        fs::remove_file(elsewhere.path().join("note.md")).unwrap();
        assert!(used_in_files(std::slice::from_ref(&root), &targets).is_err());
    }
}
