//! Removing an uploaded file once the last thing that used it is gone.
//!
//! The same file can be named by many things: an idea's page, a comment, a ticket's description, a Docs page, a
//! drawing, a file in a workspace. Nothing keeps a count, so before a file is removed every text column of the
//! database and every file in the uploads and workspace folders is searched for it. Whenever the search cannot be
//! complete (an error, a folder that cannot be read, too much to read), the file is kept: a stray file costs disk
//! space, a removed one that was still used is lost.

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

/// Removes the upload `url` (`/uploads/<name>`) when nothing on the board names it any more, and returns whether it
/// was removed. Only a file the upload routes named (`<stem>-<12 hex digits>[.ext]`, directly in the uploads folder)
/// is ever removed: drawings and other files the board keeps there are not uploads of one thing.
///
/// Call it after the thing that used the file is gone from the database.
pub async fn remove_if_unused(session: &Session, url: &str) -> bool {
    let Some((name, token)) = upload_name(url) else {
        return false;
    };
    let Some(path) = uploads::resolve_upload_path(&name) else {
        return false;
    };
    if !fs::symlink_metadata(&path).is_ok_and(|meta| meta.is_file()) {
        return false;
    }
    match used_in_database(session, &token).await {
        Ok(false) => {}
        Ok(true) => return false,
        Err(error) => {
            tracing::warn!(target: "uploads", "Kept {name}: could not search the database ({error})");
            return false;
        }
    }
    let Ok(settings) = workspace::get_workspace_settings(session).await else {
        return false;
    };
    let roots = [
        uploads::get_uploads_dir(false),
        PathBuf::from(pypath::realpath(&pypath::expanduser(&settings.root_path)).await),
    ];
    let removed = tokio::task::spawn_blocking(move || match used_in_files(&roots, &path, token.as_bytes()) {
        Ok(false) => fs::remove_file(&path).map(|()| true),
        Ok(true) => Ok(false),
        Err(error) => Err(error),
    })
    .await;
    match removed {
        Ok(Ok(removed)) => removed,
        Ok(Err(error)) => {
            tracing::warn!(target: "uploads", "Kept {name}: {error}");
            false
        }
        Err(_) => false,
    }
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

/// Whether a file under one of `roots`, other than `target`, holds `token`. Fails when the answer would be a guess.
fn used_in_files(roots: &[PathBuf], target: &Path, token: &[u8]) -> io::Result<bool> {
    let mut folders: Vec<PathBuf> = roots.iter().filter(|root| root.is_dir()).cloned().collect();
    let mut files = 0;
    let mut bytes = 0;
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(&folder)? {
            let entry = entry?;
            let kind = entry.file_type()?;
            let path = entry.path();
            if kind.is_dir() {
                folders.push(path);
            } else if kind.is_file() && path != target {
                files += 1;
                bytes += entry.metadata()?.len();
                if files > MAX_FILES || bytes > MAX_BYTES {
                    return Err(io::Error::other("there is too much to search"));
                }
                if holds(&path, token)? {
                    return Ok(true);
                }
            }
        }
    }
    Ok(false)
}

/// Whether the file at `path` holds `token`, read a piece at a time.
fn holds(path: &Path, token: &[u8]) -> io::Result<bool> {
    let mut file = fs::File::open(path)?;
    let mut buffer = vec![0u8; 64 * 1024];
    // the end of the last piece is kept, so a match cut in two is still found
    let mut kept = 0;
    loop {
        let read = file.read(&mut buffer[kept..])?;
        if read == 0 {
            return Ok(false);
        }
        let filled = kept + read;
        if buffer[..filled].windows(token.len()).any(|window| window == token) {
            return Ok(true);
        }
        kept = filled.min(token.len() - 1);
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

    #[test]
    fn a_name_cut_between_two_reads_is_still_found() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("big.txt");
        let mut text = vec![b'x'; 64 * 1024 - 6];
        text.extend_from_slice(b"0123456789ab");
        text.extend(vec![b'y'; 100]);
        fs::write(&path, &text).unwrap();

        assert!(holds(&path, b"0123456789ab").unwrap());
        assert!(!holds(&path, b"ffffffffffff").unwrap());
        let target = folder.path().join("target");
        fs::write(&target, b"0123456789ab").unwrap();
        assert!(used_in_files(&[folder.path().to_path_buf()], &target, b"0123456789ab").unwrap());
        fs::remove_file(&path).unwrap();
        assert!(!used_in_files(&[folder.path().to_path_buf()], &target, b"0123456789ab").unwrap());
    }
}
