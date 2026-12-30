//! Which reads of the board a turn of the chat made: the board writes the line under an answer from them, not the AI.
//! Kept in memory: a turn that the board's restart cuts off has no answer to put a line under.

use std::collections::{BTreeSet, HashMap};
use std::sync::{LazyLock, Mutex, PoisonError};

use serde_json::{Value, json};

/// The most turns that are remembered: a turn that never took its calls does not stay for ever.
const TURNS_MAX: usize = 200;

/// One read of the board in a turn.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Source {
    /// The action of the tool.
    pub from: &'static str,
    /// From which moment the answer speaks (ISO 8601).
    pub since: Option<String>,
    /// Until which moment; None: until now.
    pub until: Option<String>,
    /// Whether there were too many entries to give them all.
    pub counted: bool,
    /// The one ticket the read was about.
    pub ticket: Option<String>,
    /// The project whose log holds what was counted.
    pub project: Option<String>,
    /// Whether the read was of more than one project: then no one log holds all of it.
    pub several: bool,
    /// The ticket keys and change ids the read gave: a button under the answer names one of these, never one that only
    /// stood in a text.
    pub named: BTreeSet<String>,
}

impl Source {
    /// The source as the chat message keeps it.
    #[must_use]
    pub fn to_value(&self) -> Value {
        json!({"from": self.from, "since": self.since, "until": self.until, "counted": self.counted,
               "ticket": self.ticket, "project_id": self.project, "several": self.several})
    }
}

#[derive(Default)]
struct Calls {
    by_run: HashMap<String, Vec<Source>>,
    order: Vec<String>,
}

static CALLS: LazyLock<Mutex<Calls>> = LazyLock::new(|| Mutex::new(Calls::default()));

/// Notes one read of the turn `run_id`.
pub(super) fn note(run_id: &str, source: Source) {
    let mut calls = CALLS.lock().unwrap_or_else(PoisonError::into_inner);
    if !calls.by_run.contains_key(run_id) {
        calls.order.push(run_id.to_string());
        if calls.order.len() > TURNS_MAX {
            let oldest = calls.order.remove(0);
            calls.by_run.remove(&oldest);
        }
    }
    calls.by_run.entry(run_id.to_string()).or_default().push(source);
}

/// The reads of the turn `run_id`, in the order they were made; they are forgotten.
#[must_use]
pub fn take(run_id: &str) -> Vec<Source> {
    let mut calls = CALLS.lock().unwrap_or_else(PoisonError::into_inner);
    calls.order.retain(|id| id != run_id);
    calls.by_run.remove(run_id).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::{Source, TURNS_MAX, note, take};

    fn source(from: &'static str) -> Source {
        Source { from, ..Source::default() }
    }

    #[test]
    fn a_turn_takes_its_own_reads_once() {
        note("calls-a", source("log"));
        note("calls-b", source("today"));
        note("calls-a", source("rounds"));
        let mine: Vec<&str> = take("calls-a").iter().map(|s| s.from).collect();
        assert_eq!(mine, ["log", "rounds"]);
        assert!(take("calls-a").is_empty());
        assert_eq!(take("calls-b").len(), 1);
    }

    #[test]
    fn reads_nobody_takes_do_not_pile_up() {
        for n in 0..TURNS_MAX + 5 {
            note(&format!("pile-{n}"), source("log"));
        }
        assert!(take("pile-0").is_empty());
        assert_eq!(take(&format!("pile-{}", TURNS_MAX + 4)).len(), 1);
    }
}
