//! Moving or copying a ticket's workspace folder to another ticket of the same project (a split ticket, an idea that
//! became a ticket).

use std::io::{self, Read};
use std::path::Path;

use kb_base::{activity, pytext, time};
use kb_db::Session;
use kb_db::entities::ticket;
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::EntityTrait;
use serde_json::{Value, json};

use super::{Error, enabled_folder, folder_for, forget_made, get_workspace_settings, to_thread};

/// Move (or copy) a ticket's Workspace to another ticket of the same project: a split ticket, work that turned out to
/// belong elsewhere. Files already in the target are kept; one of the same name is replaced.
///
/// Returns `{result: moved|copied, path, to}` (the target's folder). Fails with `LookupError` when either ticket is
/// missing, and with `WorkspaceError` when Workspace is off, the tickets are the same or in different projects, or
/// there is nothing to move.
pub async fn move_to_ticket(
    session: &Session,
    ticket_id: &str,
    to_ticket_id: &str,
    mode: &str,
) -> Result<Value, Error> {
    let source = ticket::Entity::find_by_id(ticket_id).one(session).await?;
    let target = ticket::Entity::find_by_id(pytext::strip(to_ticket_id).to_uppercase()).one(session).await?;
    let (Some(source), Some(target)) = (source, target) else {
        return Err(Error::Lookup("Ticket not found".to_string()));
    };
    if target.id == source.id {
        return Err(Error::Workspace("Pick another ticket".to_string()));
    }
    if target.project_id != source.project_id {
        return Err(Error::Workspace("Workspaces move only between tickets of the same project".to_string()));
    }
    let folder = enabled_folder(session, &source.id).await?;
    if !folder.is_dir() {
        return Err(Error::Workspace("This ticket has no workspace folder to move".to_string()));
    }
    // files that came from an idea go back to it first: under another ticket nothing would keep them on delete
    if mode == "move" {
        if let Some(ideas) = crate::hooks::idea_promote() {
            ideas.keep_ticket_files(session, &source).await.map_err(Error::Workspace)?;
        }
    }
    let done = transfer_workspace(session, &source.id, &target.id, mode).await?;
    let settings = get_workspace_settings(session).await?;
    let dest = folder_for(&settings.root_path, &target.id).await?;

    let mut source_log = source.activity_log.clone();
    activity::record(&mut source_log, "workspace", Value::Null, json!(format!("{done} to {}", target.id)), None, None);
    let mut target_log = target.activity_log.clone();
    activity::record(
        &mut target_log,
        "workspace",
        Value::Null,
        json!(format!("{done} from {}", source.id)),
        None,
        None,
    );
    let target_id = target.id.clone();
    let mut source = kb_db::edit(source);
    source.activity_log = Set(source_log);
    source.update(session).await?;
    let mut target = kb_db::edit(target);
    target.activity_log = Set(target_log);
    target.update(session).await?;
    session.commit().await?;
    Ok(json!({"result": done, "path": dest.to_string_lossy(), "to": target_id}))
}

/// Move or copy one workspace folder to another owner (an idea's folder follows it to its ticket).
///
/// `from_id` is the owner whose folder is moved or copied (e.g. "IDEA-14"), `to_id` the new owner (e.g. "KAN-251"),
/// `mode` is "move" (the folder is renamed, files are not copied twice), "copy" (the source keeps its own) or "leave"
/// (nothing happens). Returns what happened: "moved", "copied", "left" or "none" (the source folder does not exist).
pub async fn transfer_workspace(session: &Session, from_id: &str, to_id: &str, mode: &str) -> Result<String, Error> {
    if mode == "leave" {
        return Ok("left".to_string());
    }
    if mode != "move" && mode != "copy" {
        return Err(Error::Workspace("mode must be move, copy or leave".to_string()));
    }
    let settings = get_workspace_settings(session).await?;
    if !settings.enabled {
        return Ok("none".to_string());
    }
    let src = folder_for(&settings.root_path, from_id).await?;
    let dst = folder_for(&settings.root_path, to_id).await?;
    if !src.is_dir() {
        return Ok("none".to_string());
    }
    let moving = mode == "move";
    let done = to_thread(move || {
        if dst.exists() && std::fs::read_dir(&dst)?.next().is_some() {
            copytree(&src, &dst)?;
            if moving {
                std::fs::remove_dir_all(&src)?;
                return Ok("moved");
            }
            return Ok("copied");
        }
        if dst.exists() {
            std::fs::remove_dir(&dst)?;
        }
        if moving {
            // `shutil.move`: a rename, or a copy and a delete when the folders are on different disks
            if std::fs::rename(&src, &dst).is_err() {
                copytree(&src, &dst)?;
                std::fs::remove_dir_all(&src)?;
            }
            return Ok("moved");
        }
        copytree(&src, &dst)?;
        Ok("copied")
    })
    .await?;
    if done == "moved" {
        forget_made(&settings.root_path, from_id).await;
    }
    Ok(done.to_string())
}

/// Copies the files of one workspace folder into another and never replaces one (an idea takes back what went to its
/// ticket). A file already there with the same content is skipped; with other content the copy is named
/// `name-from-{label}.ext`. Returns how many files were written. Works while Workspace is switched off too, because a
/// deleted ticket loses its folder then as well.
///
/// # Errors
/// When a file cannot be read or written; the message names the path. What was copied before it stays.
pub async fn keep_copy(session: &Session, from_id: &str, to_id: &str, label: &str) -> Result<usize, Error> {
    let settings = get_workspace_settings(session).await?;
    let src = folder_for(&settings.root_path, from_id).await?;
    let dst = folder_for(&settings.root_path, to_id).await?;
    if !src.is_dir() {
        return Ok(0);
    }
    let label = label.to_string();
    Ok(to_thread(move || copy_kept(&src, &dst, &label)).await?)
}

/// Whether [`keep_copy`] could copy the folder of `from_id` into that of `to_id`, found out without writing: every
/// file can be read and nothing that is not a folder stands where the folder has to go.
///
/// # Errors
/// When it could not; the message names the path.
pub async fn can_keep_copy(session: &Session, from_id: &str, to_id: &str, label: &str) -> Result<(), Error> {
    let settings = get_workspace_settings(session).await?;
    let src = folder_for(&settings.root_path, from_id).await?;
    let dst = folder_for(&settings.root_path, to_id).await?;
    let label = label.to_string();
    Ok(to_thread(move || check_kept(&src, &dst, &label)).await?)
}

fn check_kept(src: &Path, dst: &Path, label: &str) -> io::Result<()> {
    if !src.is_dir() {
        return Ok(());
    }
    for entry in std::fs::read_dir(src).map_err(at(src))? {
        let entry = entry.map_err(at(src))?;
        let from = entry.path();
        let kind = entry.file_type().map_err(at(&from))?;
        // only what has something to copy needs the folder
        if (kind.is_file() || kind.is_symlink() || kind.is_dir()) && dst.exists() && !dst.is_dir() {
            return Err(at(dst)(io::ErrorKind::NotADirectory.into()));
        }
        if kind.is_dir() {
            check_kept(&from, &free_folder(dst, &entry.file_name().to_string_lossy(), label), label)?;
        } else if kind.is_file() {
            std::fs::File::open(&from).map_err(at(&from))?;
        }
    }
    Ok(())
}

/// `error` with the path it happened on, which `std::io` leaves out.
fn at(path: &Path) -> impl Fn(io::Error) -> io::Error + '_ {
    move |error| io::Error::new(error.kind(), format!("{}: {error}", path.display()))
}

fn copy_kept(src: &Path, dst: &Path, label: &str) -> io::Result<usize> {
    let mut written = 0;
    for entry in std::fs::read_dir(src).map_err(at(src))? {
        let entry = entry.map_err(at(src))?;
        let from = entry.path();
        let name = entry.file_name().to_string_lossy().into_owned();
        let kind = entry.file_type().map_err(at(&from))?;
        std::fs::create_dir_all(dst).map_err(at(dst))?;
        if kind.is_dir() {
            let folder = free_folder(dst, &name, label);
            std::fs::create_dir_all(&folder).map_err(at(&folder))?;
            written += copy_kept(&from, &folder, label)?;
            continue;
        }
        // a socket or a pipe some program left behind holds nothing to keep, and must not block the delete
        if !kind.is_file() && !kind.is_symlink() {
            continue;
        }
        for candidate in candidates(&name, label, true) {
            match place(&from, &dst.join(candidate), kind.is_symlink())? {
                Placed::Written => {
                    written += 1;
                    break;
                }
                Placed::There => break,
                Placed::Taken => {}
            }
        }
    }
    Ok(written)
}

/// What became of one file at one name.
enum Placed {
    /// It was created there.
    Written,
    /// The same file is there already (or it is a link this system cannot create).
    There,
    /// Something else has the name.
    Taken,
}

/// Puts `from` at `to` unless something else is there; what is there is never replaced, not even a file that
/// appears while `from` is being copied.
fn place(from: &Path, to: &Path, link: bool) -> io::Result<Placed> {
    loop {
        match std::fs::symlink_metadata(to) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => match create_new(from, to, link) {
                Ok(true) => return Ok(Placed::Written),
                Ok(false) => return Ok(Placed::There),
                // the name was taken meanwhile: look at what has it now
                Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
                Err(error) => return Err(at(to)(error)),
            },
            Err(error) => return Err(at(to)(error)),
            Ok(there) => {
                let same = if link {
                    there.file_type().is_symlink() && std::fs::read_link(to)? == std::fs::read_link(from)?
                } else {
                    there.is_file() && same_content(from, to)?
                };
                return Ok(if same { Placed::There } else { Placed::Taken });
            }
        }
    }
}

/// `name`, then `name-from-{label}`, `name-from-{label}-2`, …: before the extension for a file (`split`).
fn candidates(name: &str, label: &str, split: bool) -> impl Iterator<Item = String> {
    let path = Path::new(name);
    let (stem, ext) = match (split, path.file_stem(), path.extension()) {
        (true, Some(stem), Some(ext)) => (stem.to_string_lossy().into_owned(), format!(".{}", ext.to_string_lossy())),
        _ => (name.to_string(), String::new()),
    };
    let label = label.to_string();
    std::iter::once(name.to_string()).chain((1..).map(move |n| match n {
        1 => format!("{stem}-from-{label}{ext}"),
        n => format!("{stem}-from-{label}-{n}{ext}"),
    }))
}

/// The folder to copy `name` into: the first candidate that is a real folder or not there yet.
fn free_folder(dst: &Path, name: &str, label: &str) -> std::path::PathBuf {
    let free = |path: &std::path::PathBuf| std::fs::symlink_metadata(path).map_or(true, |m| m.is_dir());
    candidates(name, label, false).map(|c| dst.join(c)).find(free).unwrap_or_else(|| dst.join(name))
}

/// Creates `to` from `from`, whole or not at all: the bytes go to a temporary name first, which is then linked to
/// `to` (that fails with `AlreadyExists` where a rename would replace). `false` for a link this system cannot create.
fn create_new(from: &Path, to: &Path, link: bool) -> io::Result<bool> {
    if link {
        #[cfg(unix)]
        std::os::unix::fs::symlink(std::fs::read_link(from)?, to)?;
        return Ok(cfg!(unix));
    }
    let partial = to.with_file_name(format!(".{}.partial", time::uuid4()));
    let created = std::fs::copy(from, &partial).and_then(|_| match std::fs::hard_link(&partial, to) {
        Err(error) if error.kind() != io::ErrorKind::AlreadyExists => copy_without_links(&partial, to),
        linked => linked,
    });
    let _ = std::fs::remove_file(&partial);
    created.map(|()| true)
}

/// For a file system without hard links: the name `to` is taken first, so that nothing is replaced, and the whole
/// copy `from` then takes its place in one step: a crash leaves an empty file at most, never half of one.
fn copy_without_links(from: &Path, to: &Path) -> io::Result<()> {
    std::fs::OpenOptions::new().write(true).create_new(true).open(to)?;
    std::fs::rename(from, to).inspect_err(|_| {
        let _ = std::fs::remove_file(to);
    })
}

/// Whether two files hold the same bytes.
fn same_content(a: &Path, b: &Path) -> io::Result<bool> {
    let (mut a, mut b) = (std::fs::File::open(a)?, std::fs::File::open(b)?);
    if a.metadata()?.len() != b.metadata()?.len() {
        return Ok(false);
    }
    let (mut left, mut right) = (vec![0; 64 * 1024], vec![0; 64 * 1024]);
    loop {
        let n = a.read(&mut left)?;
        if n == 0 {
            return Ok(true);
        }
        b.read_exact(&mut right[..n])?;
        if left[..n] != right[..n] {
            return Ok(false);
        }
    }
}

/// `shutil.copytree(src, dst, symlinks=True, dirs_exist_ok=True)`: links stay links, files keep their times, a file
/// that is already there is replaced.
fn copytree(src: &Path, dst: &Path) -> io::Result<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let from = entry.path();
        let to = dst.join(entry.file_name());
        let kind = entry.file_type()?;
        if kind.is_symlink() {
            let link = std::fs::read_link(&from)?;
            if std::fs::symlink_metadata(&to).is_ok() {
                std::fs::remove_file(&to)?;
            }
            #[cfg(unix)]
            std::os::unix::fs::symlink(link, &to)?;
            #[cfg(not(unix))]
            let _ = link;
        } else if kind.is_dir() {
            copytree(&from, &to)?;
        } else {
            std::fs::copy(&from, &to)?;
            copystat_times(&from, &to);
        }
    }
    copystat_times(src, dst);
    Ok(())
}

/// The modification time of `from` on `to` (`shutil.copystat`); the retention clock reads it.
fn copystat_times(from: &Path, to: &Path) {
    if let Ok(modified) = std::fs::metadata(from).and_then(|m| m.modified()) {
        if let Ok(file) = std::fs::File::open(to) {
            let _ = file.set_modified(modified);
        }
    }
}

#[cfg(test)]
mod keep_copy_tests {
    use std::io::ErrorKind;

    use super::{check_kept, copy_kept, create_new};

    #[test]
    fn the_check_takes_the_folder_the_copy_would_take() {
        let root = tempfile::tempdir().unwrap();
        let (src, dst) = (root.path().join("src"), root.path().join("dst"));
        std::fs::create_dir_all(src.join("out")).unwrap();
        std::fs::write(src.join("out/a.txt"), "a").unwrap();
        std::fs::create_dir_all(&dst).unwrap();
        // a file has the folder's name: the copy goes beside it, so the check must pass too
        std::fs::write(dst.join("out"), "x").unwrap();
        check_kept(&src, &dst, "ALP-1").unwrap();
        assert_eq!(copy_kept(&src, &dst, "ALP-1").unwrap(), 1);
        assert_eq!(std::fs::read_to_string(dst.join("out-from-ALP-1/a.txt")).unwrap(), "a");
    }

    #[test]
    fn a_file_that_appeared_during_the_copy_is_not_replaced() {
        let dir = tempfile::tempdir().expect("temporary folder");
        let (from, to) = (dir.path().join("ticket.md"), dir.path().join("idea.md"));
        std::fs::write(&from, "from the ticket").expect("write");
        std::fs::write(&to, "uploaded meanwhile").expect("write");
        // what `place` does when the name was free before the copy and taken after it
        let refused = create_new(&from, &to, false).expect_err("never replaces");
        assert_eq!(refused.kind(), ErrorKind::AlreadyExists);
        assert_eq!(std::fs::read_to_string(&to).expect("read"), "uploaded meanwhile");
        assert_eq!(std::fs::read_dir(dir.path()).expect("list").count(), 2, "no temporary file is left");
    }

    #[test]
    fn without_hard_links_the_whole_copy_takes_a_free_name() {
        let dir = tempfile::tempdir().expect("temporary folder");
        let (part, to) = (dir.path().join("part"), dir.path().join("to"));
        std::fs::write(&part, "whole").expect("write");
        super::copy_without_links(&part, &to).expect("copied");
        assert_eq!(std::fs::read_to_string(&to).expect("read"), "whole");
        assert!(!part.exists(), "the copy itself took the name: nothing was written a second time");
        std::fs::write(&part, "other").expect("write");
        let refused = super::copy_without_links(&part, &to).expect_err("refused");
        assert_eq!(refused.kind(), std::io::ErrorKind::AlreadyExists);
        assert_eq!(std::fs::read_to_string(&to).expect("read"), "whole");
    }

    #[test]
    fn empty_folders_are_copied_too() {
        let dir = tempfile::tempdir().expect("temporary folder");
        let (src, dst) = (dir.path().join("ticket"), dir.path().join("idea"));
        std::fs::create_dir_all(src.join("shots/empty")).expect("folders");
        assert_eq!(copy_kept(&src, &dst, "KAN-1").expect("copied"), 0);
        assert!(dst.join("shots/empty").is_dir());
    }
}
