//! The `ask_person` tool: how an AI from outside the board's teams asks a person, and reads the answer later.

use kb_ai_run::questions::{self, Error, MAX_OPTIONS, OutsideAsk, ask_of};
use serde_json::{Map, Value, json};

use crate::common::{self, ToolError, ToolResult, arg_int, arg_str};
use crate::outside;

/// What a run of the board is told: it has its own way to ask.
const IN_A_RUN: &str = "You are in a run the board started: use ai_run(action='ask').";

fn refusal(err: Error) -> ToolError {
    match err {
        Error::Db(err) => err.into(),
        other => ToolError::Value(other.to_string()),
    }
}

/// Refuses options the card could not show as they were sent, instead of dropping some without a word.
fn check_options(options: Option<&Value>) -> Result<(), ToolError> {
    let Some(list) = options.and_then(Value::as_array) else { return Ok(()) };
    if list.len() > MAX_OPTIONS {
        return Err(ToolError::Value(format!("`options` takes at most {MAX_OPTIONS}.")));
    }
    let flag = |option: &&Value, key: &str| option.get(key).is_some_and(kb_base::pyjson::truthy);
    if list.iter().filter(|o| flag(o, "suggested") || flag(o, "recommended")).count() > 1 {
        return Err(ToolError::Value("Only one of `options` can be `suggested`.".to_string()));
    }
    let named = |o: &Value, key: &str| o.get(key).and_then(Value::as_str).is_some_and(|v| !v.trim().is_empty());
    if list.iter().any(|o| o.is_object() && !named(o, "label") && !named(o, "text")) {
        return Err(ToolError::Value("Each of `options` needs a `label`.".to_string()));
    }
    Ok(())
}

/// Ask a person a question the board shows on the ticket, and check for the answer. For an AI that is not a run of
/// the board: ask gives back an id at once; check waits up to 50 seconds. Do not wait without end: check once, then
/// go on with other work, and check again later.
pub async fn ask_person(args: Map<String, Value>) -> ToolResult {
    if common::resolve().await?.is_some() {
        return Err(ToolError::Value(IN_A_RUN.to_string()));
    }
    let Some(call) = outside::current() else {
        return Err(ToolError::Other("the board could not record this connection".to_string()));
    };
    match arg_str(&args, "action").unwrap_or_default().as_str() {
        "check" => {
            let Some(id) = arg_str(&args, "id").filter(|id| !id.is_empty()) else {
                return Err(ToolError::Value("ask_person(action='check') needs `id`.".to_string()));
            };
            let wait = arg_int(&args, "wait_seconds").unwrap_or(0).max(0).unsigned_abs();
            let found = questions::check(&id, wait).await.map_err(|err| match err {
                Error::NotFound => ToolError::Value(format!("Question {id} not found.")),
                other => refusal(other),
            })?;
            Ok(json!({"id": id, "state": found.state, "answer": found.answer}))
        }
        "" | "ask" => {
            let level = arg_str(&args, "level").unwrap_or_default();
            if !["", "stops", "can_wait"].contains(&level.as_str()) {
                return Err(ToolError::Value("`level` is stops or can_wait.".to_string()));
            }
            check_options(args.get("options"))?;
            let Some(ask) = ask_of(&Value::Object(args.clone())) else {
                return Err(ToolError::Value("ask_person needs `question`.".to_string()));
            };
            let ticket_id = arg_str(&args, "ticket_id").filter(|t| !t.is_empty());
            let new = OutsideAsk { caller: &call.caller, ticket_id: ticket_id.as_deref(), ask: &ask };
            let row = questions::ask_outside(new).await.map_err(refusal)?;
            if let Some(ticket_id) = row.ticket_id.as_deref() {
                if let Err(err) = kb_ai_run::outside::wrote(&call.caller.id, ticket_id, "question").await {
                    tracing::warn!(target: "kanban_mcp.outside", "The last ticket of the client could not be kept: {err}");
                }
                kb_ai_run::outside::changed().await;
            }
            Ok(json!({"id": row.id, "state": row.state}))
        }
        other => Err(ToolError::Value(format!("Unknown action {}.", kb_base::pytext::repr(other)))),
    }
}
