//! Whether the result of a criterion still speaks for the code on the ticket's branch.
//!
//! A result is fresh when every commit on the branch newer than it is one the board made itself (`board_commit`):
//! a merge of a release, or the files a run left uncommitted, committed as that run ended, when that same run recorded
//! the result.

use std::path::Path;

use kb_db::Session;
use kb_db::entities::{ai_worktree, board_commit};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter};
use serde_json::Value;

use crate::proc::{self, Spec};

/// How the result of a criterion stands against its branch.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Freshness {
    /// Nothing of a person's or a run's came after it.
    Fresh,
    /// The branch has newer commits.
    Older,
    /// There is no result.
    None,
}

impl Freshness {
    /// Returns the word the API answers with.
    pub fn name(self) -> &'static str {
        match self {
            Self::Fresh => "fresh",
            Self::Older => "older",
            Self::None => "none",
        }
    }
}

/// The board commit kind of what a run left uncommitted.
pub const LEFTOVERS: &str = "leftovers";
/// The board commit kind of the merge of a release.
pub const RELEASE_MERGE: &str = "release_merge";

/// Returns whether the commits `newer` (full ids) than a result recorded by `run_id` leave it fresh, given the
/// commits the board made.
fn only_the_boards(newer: &[String], run_id: Option<&str>, board: &[board_commit::Model]) -> bool {
    newer.iter().all(|sha| {
        board.iter().any(|commit| {
            commit.sha == *sha
                && (commit.kind == RELEASE_MERGE
                    || (commit.kind == LEFTOVERS && run_id.is_some() && commit.run_id.as_deref() == run_id))
        })
    })
}

/// The ids of the commits of `branch` in `repo` made after the second of `at`.
async fn commits_after(repo: &str, branch: &str, at: &str) -> Result<Vec<String>, String> {
    let at = chrono::DateTime::parse_from_rfc3339(at).map_err(|e| format!("a result without a time: {e}"))?.timestamp();
    let argv: Vec<String> = ["git", "log", "--first-parent", "--format=%H %ct", "-n", "1000", branch, "--"]
        .iter()
        .map(|s| (*s).to_string())
        .collect();
    let spec = Spec { cwd: Some(repo), ..Spec::default() };
    let out = proc::run(&argv, &spec, 20.0).await.map_err(|e| e.to_string())?;
    if out.returncode != 0 {
        return Err(out.problem());
    }
    Ok(out
        .stdout
        .lines()
        .filter_map(|line| line.split_once(' '))
        .filter(|(_, time)| time.trim().parse::<i64>().is_ok_and(|time| time > at))
        .map(|(sha, _)| sha.to_string())
        .collect())
}

/// Returns how the result of `criterion` (an item of the ticket's `acceptance_criteria`) stands against the branch of
/// `ticket_id`. A ticket without a branch of its own has nothing newer.
///
/// # Errors
///
/// The database or git cannot say (the folder is gone, the branch was deleted).
pub async fn fresh(session: &Session, criterion: &Value, ticket_id: &str) -> Result<Freshness, String> {
    let Some(result) = criterion.get("result").filter(|r| r.is_object()) else {
        return Ok(Freshness::None);
    };
    let tree = ai_worktree::Entity::find_by_id(ticket_id).one(session).await.map_err(|e| e.to_string())?;
    let Some(tree) = tree else {
        return Ok(Freshness::Fresh);
    };
    if !Path::new(&tree.repo).is_dir() {
        return Err("The repository of this ticket is not there.".to_string());
    }
    let at = result.get("at").and_then(Value::as_str).unwrap_or_default();
    let newer = commits_after(&tree.repo, &tree.branch, at).await?;
    if newer.is_empty() {
        return Ok(Freshness::Fresh);
    }
    let board = board_commit::Entity::find()
        .filter(board_commit::Column::TicketId.eq(ticket_id))
        .all(session)
        .await
        .map_err(|e| e.to_string())?;
    let run_id = result.get("run_id").and_then(Value::as_str);
    Ok(if only_the_boards(&newer, run_id, &board) { Freshness::Fresh } else { Freshness::Older })
}
