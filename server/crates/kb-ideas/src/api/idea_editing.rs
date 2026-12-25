//! Who is writing on an idea's page right now, for the board's "is editing this page" notice.
//!
//! Held in memory only: every page that is open says it again each few seconds, so a restart forgets nothing that
//! the next heartbeat does not bring back.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex, PoisonError};
use std::time::{Duration, Instant};

/// How long a person stays named after their page last said they were writing: a little over two heartbeats.
const TTL: Duration = Duration::from_secs(10);

/// Idea id → person → when their page last said they were writing.
type Writers = HashMap<String, HashMap<String, Instant>>;

static WRITERS: LazyLock<Mutex<Writers>> = LazyLock::new(Mutex::default);

/// Records that `person` is writing on the idea when `typing`, and returns the others who are, by name.
pub(super) fn heartbeat(idea_id: &str, person: &str, typing: bool) -> Vec<String> {
    let mut writers = WRITERS.lock().unwrap_or_else(PoisonError::into_inner);
    note(&mut writers, idea_id, person, typing, Instant::now())
}

/// [`heartbeat`] against a given table and clock.
fn note(writers: &mut Writers, idea_id: &str, person: &str, typing: bool, now: Instant) -> Vec<String> {
    writers.retain(|_, people| {
        people.retain(|_, seen| now.duration_since(*seen) < TTL);
        !people.is_empty()
    });
    if typing {
        writers.entry(idea_id.to_string()).or_default().insert(person.to_string(), now);
    }
    let mut others: Vec<String> =
        writers.get(idea_id).into_iter().flat_map(HashMap::keys).filter(|who| *who != person).cloned().collect();
    others.sort();
    others
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_writer_is_told_to_the_others_only_and_is_forgotten_when_quiet() {
        let (mut writers, start) = (Writers::new(), Instant::now());
        assert!(note(&mut writers, "IDEA-1", "Linh", true, start).is_empty());
        assert_eq!(note(&mut writers, "IDEA-1", "Hoa", false, start), ["Linh"]);
        // only reading says nothing about oneself, and another idea has its own writers
        assert!(note(&mut writers, "IDEA-1", "Linh", false, start).is_empty());
        assert!(note(&mut writers, "IDEA-2", "Hoa", false, start).is_empty());
        assert!(note(&mut writers, "IDEA-1", "Hoa", false, start + TTL).is_empty());
        assert!(writers.is_empty());
    }
}
