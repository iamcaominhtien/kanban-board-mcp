//! Ticket activity log entries: who changed what, and when.

use std::sync::{Arc, Mutex, PoisonError};

use serde_json::{Map, Value, json};

use crate::{ctx, pyjson, time};

pub const HUMAN_ACTOR: &str = "user";
pub const AGENT_ACTOR: &str = "agent";
/// The actor of what the board's own Board AI writes on a ticket.
pub const BOARD_AI: &str = "Board AI";
pub const MAX_TEXT: usize = 200;

/// Where the request came from when it is not a person at the board: "mcp" for a tool acting for a person (MCP full
/// control). Recorded with the action, never worked out afterwards.
pub const ORIGINS: [&str; 1] = ["mcp"];

#[derive(Clone)]
struct Actor(String);
/// Set while an AI member acts: `{"member_id", "on_behalf_of", "run_id"}`; every entry then records "AI name, on
/// behalf of person".
#[derive(Clone)]
struct Ai(Option<Value>);
/// Set while a person applies a Board AI draft: entries read "suggested by <AI name>".
#[derive(Clone)]
struct Suggested(Option<String>);
#[derive(Clone)]
struct Origin(Option<String>);
/// Set while an AI from outside the board's teams acts: the name it shows.
#[derive(Clone)]
struct Client(Option<String>);
/// Set while Board AI changes a ticket: the sentence that says why, kept on every entry.
#[derive(Clone)]
struct Reason(Option<String>);
/// Set while an Undo of Board AI writes: the entries say that something was put back.
#[derive(Clone)]
struct PutBack;

/// The short fields of a ticket whose old and new value a writer tells whoever called it.
const TOLD: [&str; 6] = ["status", "priority", "start_date", "due_date", "assignee", "tags"];

/// What the writes of one call changed on tickets, as each write saw it under its own lock: one list for each write,
/// in order. Put one in the context with `ctx::set` to collect them.
#[derive(Clone, Default)]
pub struct Changes(Arc<Mutex<Vec<(String, Vec<Value>)>>>);

impl Changes {
    /// What the first write of this ticket changed, as activity entries (`field`, `from`, `to`); empty when nothing
    /// wrote it. Later writes are not the call's own: they come from what the first one set off.
    pub fn first_of(&self, ticket_id: &str) -> Vec<Value> {
        let all = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        all.iter().find(|(id, _)| id == ticket_id).map(|(_, told)| told.clone()).unwrap_or_default()
    }
}

/// Tells the collector of the call, if there is one, what a write of `ticket_id` changed: `entries` are the activity
/// entries the write added, of which only the short fields are kept (never a text). Call it for every write, also one
/// that changed none of them, and only after its commit.
pub fn note_changes(ticket_id: &str, entries: &[Value]) {
    let Some(Changes(all)) = ctx::get::<Changes>() else { return };
    let short = |e: &&Value| e["field"].as_str().is_some_and(|f| TOLD.contains(&f));
    let told = entries.iter().filter(short).cloned().collect();
    all.lock().unwrap_or_else(PoisonError::into_inner).push((ticket_id.to_string(), told));
}

/// Mark the changes of the current task as made by the AI from outside called `label`; returns a token for
/// `ctx::reset`.
pub fn set_client(label: Option<&str>) -> ctx::Token {
    ctx::set(Client(label.map(str::to_string)))
}

/// The name of the AI from outside the current task acts for, if it is one.
pub fn current_client() -> Option<String> {
    ctx::get::<Client>().and_then(|c| c.0)
}

/// Mark the current request as coming through `origin`; returns a token for `ctx::reset`.
pub fn set_origin(origin: Option<&str>) -> ctx::Token {
    ctx::set(Origin(origin.filter(|o| ORIGINS.contains(o)).map(str::to_string)))
}

/// "mcp" when a tool is acting for the person making the current request, else `None`.
pub fn current_origin() -> Option<String> {
    ctx::get::<Origin>().and_then(|o| o.0)
}

/// Mark the changes of the current task as suggested by the Board AI; returns a token for `ctx::reset`.
pub fn set_suggested(name: Option<&str>) -> ctx::Token {
    ctx::set(Suggested(name.map(str::to_string)))
}

/// Keep `reason` on the changes of the current task; returns a token for `ctx::reset`.
pub fn set_reason(reason: Option<&str>) -> ctx::Token {
    ctx::set(Reason(reason.map(str::to_string)))
}

/// Mark the changes of the current task as putting back what Board AI changed; returns a token for `ctx::reset`.
pub fn set_put_back() -> ctx::Token {
    ctx::set(PutBack)
}

/// Whether the change being made takes an earlier one back.
pub fn putting_back() -> bool {
    ctx::get::<PutBack>().is_some()
}

/// Mark the current task as acting for an AI member; returns a token for `ctx::reset`.
pub fn set_ai(info: Option<Value>) -> ctx::Token {
    ctx::set(Ai(info))
}

/// The AI member the current task acts for, if any.
pub fn current_ai() -> Option<Value> {
    ctx::get::<Ai>().and_then(|a| a.0)
}

/// Set the actor recorded on activity entries; returns a token for `ctx::reset`. `None` sets no actor, which reads
/// back as the default, as `_actor.set(None)` followed by `actor or current_actor()` does in practice.
pub fn set_actor(name: Option<&str>) -> ctx::Token {
    ctx::set(Actor(name.unwrap_or("").to_string()))
}

/// The actor for the current request or task. Python returns whatever was set, including `None` or an empty
/// string; `raw_actor` gives that, this gives the person's name with the default filled in.
pub fn current_actor() -> String {
    ctx::get::<Actor>().map(|a| a.0).unwrap_or_else(|| HUMAN_ACTOR.to_string())
}

/// Shorten free text so one long note cannot bloat the log (only strings are clipped).
pub fn clip(value: Value) -> Value {
    match value {
        Value::String(s) => Value::String(clip_str(&s)),
        other => other,
    }
}

/// `clip` for a string: 200 characters at most, the last one an ellipsis when it was cut.
pub fn clip_str(s: &str) -> String {
    if s.chars().count() > MAX_TEXT {
        let mut out: String = s.chars().take(MAX_TEXT - 1).collect();
        out.push('…');
        out
    } else {
        s.to_string()
    }
}

/// Build one activity-log entry for a field change. `actor` defaults to the current actor and `at` to now.
pub fn entry(
    field: &str,
    from: Value,
    to: Value,
    reference: Option<&str>,
    actor: Option<&str>,
    at: Option<&str>,
) -> Value {
    let mut out = Map::new();
    out.insert("field".into(), json!(field));
    out.insert("from".into(), from);
    out.insert("to".into(), to);
    out.insert("at".into(), json!(at.filter(|a| !a.is_empty()).map(str::to_string).unwrap_or_else(time::now_iso)));
    let actor = match actor.filter(|a| !a.is_empty()) {
        Some(actor) => actor.to_string(),
        None => current_actor(),
    };
    out.insert("actor".into(), json!(actor));
    if let Some(reference) = reference.filter(|r| !r.is_empty()) {
        out.insert("ref".into(), json!(clip_str(reference)));
    }
    if let Some(ai) = current_ai().filter(pyjson::truthy) {
        out.insert("ai".into(), json!(true));
        out.insert("on_behalf_of".into(), ai.get("on_behalf_of").cloned().unwrap_or(Value::Null));
        out.insert("run_id".into(), ai.get("run_id").cloned().unwrap_or(Value::Null));
        out.insert("member_id".into(), ai.get("member_id").cloned().unwrap_or(Value::Null));
    }
    if let Some(suggested) = ctx::get::<Suggested>().and_then(|s| s.0).filter(|s| !s.is_empty()) {
        out.insert("suggested_by".into(), json!(suggested));
    }
    if let Some(label) = current_client() {
        out.insert("client_label".into(), json!(label));
    }
    if let Some(reason) = ctx::get::<Reason>().and_then(|r| r.0).filter(|r| !r.is_empty()) {
        out.insert("reason".into(), json!(clip_str(&reason)));
    }
    if putting_back() {
        out.insert("put_back".into(), json!(true));
    }
    Value::Object(out)
}

/// Append an entry to a ticket's activity log (the JSON text of the `activity_log` column); the caller saves it.
pub fn record(
    activity_log: &mut String,
    field: &str,
    from: Value,
    to: Value,
    reference: Option<&str>,
    actor: Option<&str>,
) {
    let mut log = match serde_json::from_str::<Value>(if activity_log.is_empty() { "[]" } else { activity_log }) {
        Ok(Value::Array(log)) => log,
        _ => Vec::new(),
    };
    log.push(entry(field, clip(from), clip(to), reference, actor, None));
    *activity_log = pyjson::dumps(&Value::Array(log));
}

/// A comment / work-log author is the actor, unless it is just the default.
pub fn author_actor(author: Option<&str>) -> Option<&str> {
    author.filter(|a| !a.is_empty() && *a != HUMAN_ACTOR)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_task_of_its_own_does_not_tell_the_call_that_started_it_what_it_changes() {
        ctx::scope(async {
            let changes = Changes::default();
            let token = ctx::set(changes.clone());
            let told = |field: &str| entry(field, json!("a"), json!("b"), None, None, Some("t"));
            let other = told("status");
            ctx::spawn(async move { note_changes("T-1", &[other]) }).await.expect("the task");
            note_changes("T-1", &[told("priority"), told("description")]);
            note_changes("T-1", &[told("tags")]);
            ctx::reset(token);
            // the first write of this call, without the text
            let fields: Vec<Value> = changes.first_of("T-1").iter().map(|e| e["field"].clone()).collect();
            assert_eq!(fields, [json!("priority")]);
            assert_eq!(changes.first_of("T-2"), Vec::<Value>::new());
        })
        .await;
    }

    #[tokio::test]
    async fn entries_carry_the_actor_and_the_ai() {
        ctx::scope(async {
            let e = entry("status", json!("todo"), json!("done"), None, None, Some("t"));
            assert_eq!(
                pyjson::dumps(&e),
                r#"{"field": "status", "from": "todo", "to": "done", "at": "t", "actor": "user"}"#
            );
            let _a = set_actor(Some("Tien"));
            let _ai = set_ai(Some(json!({"member_id": "m1", "on_behalf_of": "Tien", "run_id": "r1"})));
            let mut log = String::from("[]");
            record(&mut log, "title", json!("x".repeat(300)), json!(3), Some("c1"), None);
            let parsed: Value = serde_json::from_str(&log).unwrap();
            let first = &parsed[0];
            assert_eq!(first["actor"], "Tien");
            assert_eq!(first["from"].as_str().unwrap().chars().count(), 200);
            assert_eq!(first["ref"], "c1");
            assert_eq!(first["ai"], true);
            assert_eq!(first["member_id"], "m1");
        })
        .await;
    }
}
