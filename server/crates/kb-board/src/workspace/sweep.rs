//! Deleting the workspace folders of closed tickets that have been idle past their retention window, once an hour
//! and on request.

use std::path::Path;
use std::time::Duration;

#[cfg(debug_assertions)]
use kb_base::pypath;
use kb_base::time;
use kb_db::Session;
use kb_db::entities::{idea_ticket, ticket};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter};
use serde_json::{Value, json};

use super::{
    CLOSED_STATUSES, Error, Owner, forget_made, get_workspace_settings, resolve_workspace_path, scan, to_thread,
};
use crate::hooks;

/// How often `sweep_loop` sweeps.
pub const SWEEP_INTERVAL_SECONDS: u64 = 3600;

/// Delete workspace folders of closed tickets idle past their retention window.
///
/// Only `<root>/<ticket_id>` folders are ever touched. Open tickets and tickets whose effective retention is "forever"
/// are skipped. With `dry_run` nothing is deleted. Returns `{ticket_id, path, bytes}` of every folder removed.
pub async fn sweep_expired(session: &Session, dry_run: bool) -> Result<Vec<Value>, Error> {
    let settings = get_workspace_settings(session).await?;
    if !settings.enabled {
        return Ok(Vec::new());
    }
    // before the time is read: a moved clock must not decide about folders the test did not name
    keep_clock_to_own_root(&settings.root_path).await;
    let closed: Vec<&str> = CLOSED_STATUSES.to_vec();
    let tickets = ticket::Entity::find().filter(ticket::Column::Status.is_in(closed)).all(session).await?;
    let ideas = idea_ticket::Entity::find().all(session).await?;
    let mut owners: Vec<Owner> = tickets.into_iter().map(Owner::Ticket).collect();
    owners.extend(ideas.into_iter().map(Owner::Idea).filter(Owner::is_closed));
    let mut removed = Vec::new();
    let now = time::epoch();
    for owner in owners {
        let Some(days) = owner.retention_for(&settings) else {
            continue;
        };
        let Ok(folder) = resolve_workspace_path(&settings.root_path, owner.id()).await else {
            continue;
        };
        if !folder.is_dir() {
            continue;
        }
        let found = {
            let folder = folder.clone();
            to_thread(move || scan(&folder)).await
        };
        let Ok(found) = found else {
            continue;
        };
        if now - owner.retention_start(found.latest) < days as f64 * 86400.0 {
            continue;
        }
        let goes = if dry_run {
            may_remove(session, &owner).await
        } else {
            remove_folder(session, &settings.root_path, &owner, &folder).await?
        };
        if !goes {
            continue;
        }
        removed.push(json!({
            "ticket_id": owner.id(),
            "path": folder.to_string_lossy(),
            "bytes": found.total_bytes,
        }));
    }
    Ok(removed)
}

/// Refuses the clock a test can move (`KANBAN_TEST_CLOCK`) when the workspace folder in use is not the one
/// `KANBAN_WORKSPACE_ROOT` names, as with a copy of a person's database: by that clock their folders would be past
/// their keeping time. The server calls it at its start, before anything reads the clock for long, and each sweep does.
///
/// # Errors
/// The settings cannot be read; the clock is refused then too.
pub async fn check_test_clock(session: &Session) -> Result<(), Error> {
    if !time::clock_is_set() {
        return Ok(());
    }
    let settings = get_workspace_settings(session).await;
    keep_clock_to_own_root(settings.as_ref().map_or("", |s| s.root_path.as_str())).await;
    settings.map(|_| ())
}

/// `check_test_clock` for the workspace folder `root`. A release build has no such clock.
async fn keep_clock_to_own_root(root: &str) {
    #[cfg(debug_assertions)]
    if time::clock_is_set() {
        let named = std::env::var("KANBAN_WORKSPACE_ROOT").unwrap_or_default();
        let (used, own) =
            (pypath::realpath(&pypath::expanduser(root)).await, pypath::realpath(&pypath::expanduser(&named)).await);
        if root.is_empty() || named.is_empty() || used != own {
            time::refuse_clock(&format!(
                "the workspace folder in use is {root:?}, not KANBAN_WORKSPACE_ROOT ({named:?})"
            ));
        }
    }
    #[cfg(not(debug_assertions))]
    let _ = root;
}

/// Whether a preview lists the folder: not when the sweep would keep it, its ticket's files being impossible to save.
async fn may_remove(session: &Session, owner: &Owner) -> bool {
    let (Owner::Ticket(ticket), Some(ideas)) = (owner, hooks::idea_promote()) else {
        return true;
    };
    ticket.status != "wont_do" || ideas.check_ticket_files(session, ticket).await.is_ok()
}

/// Deletes one expired folder and returns whether it is gone. A dropped ticket's files go back to its idea first; if
/// they cannot, or the folder cannot be removed, the reason is logged and the folder stays.
///
/// # Errors
/// The saved files could not be committed.
async fn remove_folder(session: &Session, root: &str, owner: &Owner, folder: &Path) -> Result<bool, Error> {
    if let (Owner::Ticket(ticket), Some(ideas)) = (owner, hooks::idea_promote()) {
        if ticket.status == "wont_do" {
            if let Err(reason) = ideas.keep_ticket_files(session, ticket).await {
                tracing::warn!(target: "services.workspace", "Kept the workspace of {}: {reason}", ticket.id);
                return Ok(false);
            }
            session.commit().await?;
        }
    }
    let target = folder.to_path_buf();
    if let Err(err) = to_thread(move || std::fs::remove_dir_all(target)).await {
        tracing::warn!(target: "services.workspace", "Could not remove workspace {}: {err}", folder.display());
        return Ok(false);
    }
    forget_made(root, owner.id()).await;
    Ok(true)
}

/// Periodically delete expired workspaces until the task is cancelled: one sweep now, then one every hour, each on a
/// new session. A sweep that fails is logged and the loop goes on.
pub async fn sweep_loop() {
    loop {
        let session = kb_db::session();
        match sweep_expired(&session, false).await {
            Ok(removed) if !removed.is_empty() => {
                tracing::info!(target: "services.workspace", "Workspace sweep removed {} folder(s)", removed.len());
            }
            Ok(_) => {}
            Err(err) => tracing::error!(target: "services.workspace", "Workspace sweep failed: {err}"),
        }
        drop(session);
        tokio::time::sleep(time::nap(Duration::from_secs(SWEEP_INTERVAL_SECONDS))).await;
    }
}
