//! Keeps the comments no AI has answered across a restart of the board, in one small file.
//!
//! Only the board server does this. A stdio MCP process has a hub of its own, nearly empty, and would overwrite the
//! file with it.

use std::collections::{BTreeMap, BTreeSet};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tokio::sync::oneshot;
use tokio::task::JoinHandle;

use super::{StreamCommentEvent, TargetStream, hub};

/// How often the file is brought up to date: what a killed process can lose.
const SAVE_EVERY: Duration = Duration::from_millis(200);

/// The file as written: per `kind:id` target.
#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
struct Saved {
    targets: BTreeMap<String, SavedTarget>,
}

/// What of a target outlives the process. Subscribers and the delivery mode do not.
#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct SavedTarget {
    /// Queued, sent but not read, and read but not answered.
    waiting: Vec<StreamCommentEvent>,
    follow_ups: BTreeSet<String>,
    answerable_after: BTreeMap<String, String>,
    handed: BTreeSet<String>,
    /// The sessions the user's × refused, and how often it was pressed: they go together, or the next session an
    /// AI is given would be a refused one.
    kicked: BTreeSet<String>,
    epoch: u64,
}

impl TargetStream {
    /// What would be queued if every AI left now.
    fn saved(&self) -> SavedTarget {
        let mut waiting = self.pending.clone();
        let mut answerable_after: BTreeMap<_, _> = self.answerable_after.clone().into_iter().collect();
        let known = |list: &[StreamCommentEvent], ev: &StreamCommentEvent| {
            list.iter().any(|other| other.comment_id == ev.comment_id)
        };
        for sub in &self.subscribers {
            for ev in &sub.held {
                if !known(&waiting, ev) {
                    if let (Some(id), Some(at)) = (&ev.comment_id, sub.delivered_at.get(&ev.thread_id)) {
                        answerable_after.insert(id.clone(), at.clone());
                    }
                    waiting.push(ev.clone());
                }
            }
            for ev in &sub.inbox {
                if !known(&waiting, ev) {
                    waiting.push(ev.clone());
                }
            }
        }
        SavedTarget {
            waiting,
            follow_ups: self.follow_ups.iter().cloned().collect(),
            answerable_after,
            handed: self.handed.iter().cloned().collect(),
            kicked: self.kicked.iter().cloned().collect(),
            epoch: self.epoch,
        }
    }
}

fn snapshot() -> Saved {
    let g = hub().lock().unwrap_or_else(|e| e.into_inner());
    Saved { targets: g.targets.iter().map(|(k, entry)| (k.clone(), entry.saved())).collect() }
}

fn restore(saved: Saved) {
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    for (k, target) in saved.targets {
        let entry = g.targets.entry(k).or_default();
        entry.requeue(target.waiting);
        entry.follow_ups.extend(target.follow_ups);
        entry.answerable_after.extend(target.answerable_after);
        entry.handed.extend(target.handed);
        entry.kicked.extend(target.kicked);
        entry.epoch = target.epoch;
    }
}

/// What `file` holds; `None` when it must be left as it is because it cannot be read. A file that is not ours is
/// renamed to `*.bad` and counts as empty.
fn read(file: &Path) -> Option<Saved> {
    let bytes = match std::fs::read(file) {
        Ok(bytes) => bytes,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Some(Saved::default()),
        Err(err) => {
            tracing::warn!("Waiting comments are not kept: cannot read {}: {err}", file.display());
            return None;
        }
    };
    match serde_json::from_slice(&bytes) {
        Ok(saved) => Some(saved),
        Err(err) => {
            let aside = file.with_extension("json.bad");
            tracing::warn!("{} is damaged ({err}): moved to {}", file.display(), aside.display());
            std::fs::rename(file, aside).ok().map(|()| Saved::default())
        }
    }
}

/// Replaces `file` in one step, readable by its owner only: it holds comment text.
fn write(file: &Path, saved: &Saved) -> std::io::Result<()> {
    if let Some(folder) = file.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let temp = file.with_extension(format!("{}.tmp", std::process::id()));
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let mut out = options.open(&temp)?;
    out.write_all(&serde_json::to_vec(saved)?)?;
    out.sync_all()?;
    std::fs::rename(temp, file)
}

/// Writes the hub to `file` when it differs from `last`.
async fn save(file: &Path, last: &mut Saved, warned: &mut bool) {
    let now = snapshot();
    if now == *last {
        return;
    }
    let file = file.to_path_buf();
    let written = tokio::task::spawn_blocking(move || write(&file, &now).map(|()| now)).await;
    match written {
        Ok(Ok(now)) => *last = now,
        Ok(Err(err)) if !*warned => {
            *warned = true;
            tracing::warn!("Waiting comments could not be saved: {err}");
        }
        _ => {}
    }
}

/// Keeps the queue on disk until [`Keeper::finish`].
#[must_use = "the last changes are saved by `finish`"]
pub struct Keeper {
    stop: oneshot::Sender<()>,
    task: JoinHandle<()>,
}

impl Keeper {
    /// Saves what changed since the last time and stops.
    pub async fn finish(self) {
        let _ = self.stop.send(());
        if let Err(err) = self.task.await {
            tracing::warn!("Waiting comments could not be saved at the end: {err}");
        }
    }
}

/// Puts back what an earlier run left in `file`, then writes every change to it shortly after it happens.
///
/// Call it before requests are served: a comment posted earlier would not know that its thread is with an AI.
pub fn keep_in(file: PathBuf) -> Keeper {
    let saved = read(&file);
    let usable = saved.is_some();
    if let Some(saved) = saved {
        restore(saved);
    }
    let (stop, mut stopped) = oneshot::channel();
    let task = tokio::spawn(async move {
        if !usable {
            return;
        }
        let mut last = snapshot();
        let mut warned = false;
        loop {
            let ending = tokio::select! {
                _ = &mut stopped => true,
                () = tokio::time::sleep(SAVE_EVERY) => false,
            };
            save(&file, &mut last, &mut warned).await;
            if ending {
                break;
            }
        }
    });
    Keeper { stop, task }
}
