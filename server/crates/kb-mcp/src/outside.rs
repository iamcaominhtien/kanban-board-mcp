//! A call from an AI from outside the board's teams: who it is (the headers, or what the stdio program knows of its
//! client), the name its changes are recorded under, and the ticket it last wrote to.
//!
//! A run the board started is not from outside: it is told apart by its token.

use kb_ai_run::outside::{self, Caller};
use kb_base::{activity, ctx};
use serde_json::{Map, Value};

use crate::common;

/// The header of the random id a client makes when it starts.
pub const CLIENT_HEADER: &str = "X-Kanban-Client";
/// The header of the client program's name.
pub const NAME_HEADER: &str = "X-Kanban-Client-Name";

/// Who a call says it is, as sent: the transport sets it for the request.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ClientIdentity {
    pub id: Option<String>,
    pub name: Option<String>,
}

/// The connection behind the call being handled.
#[derive(Debug, Clone)]
struct Current(Option<Call>);

/// One tool call of an AI from outside.
#[derive(Debug, Clone)]
pub struct Call {
    pub caller: Caller,
    pub tool: String,
    pub arguments: Map<String, Value>,
}

/// The call being handled, when an AI from outside makes it.
pub fn current() -> Option<Call> {
    ctx::get::<Current>().and_then(|c| c.0)
}

/// `tools/call`: the tool, run under the caller's name when an AI from outside makes it.
pub async fn call_tool(name: &str, arguments: Map<String, Value>) -> Value {
    // a token is a run of the board's (or is refused by the tool)
    if common::request_token().is_some() {
        return crate::registry::call_tool(name, arguments).await;
    }
    let identity = ctx::get::<ClientIdentity>().unwrap_or_default();
    let caller = match outside::seen(identity.id.as_deref(), identity.name.as_deref()).await {
        Ok(caller) => caller,
        // the board cannot name it: the call itself still runs
        Err(err) => {
            tracing::warn!(target: "kanban_mcp.outside", "The client could not be recorded: {err}");
            return crate::registry::call_tool(name, arguments).await;
        }
    };
    let label = activity::set_client(Some(&caller.label));
    let call = ctx::set(Current(Some(Call { caller, tool: name.to_string(), arguments: arguments.clone() })));
    let result = crate::registry::call_tool(name, arguments).await;
    ctx::reset(call);
    ctx::reset(label);
    result
}

/// "picture" for a path that ends like one, else "file".
fn file_kind(path: &str) -> &'static str {
    let path = path.to_lowercase();
    let picture = [".png", ".jpg", ".jpeg", ".gif", ".webp"].iter().any(|ext| path.ends_with(ext));
    if picture { "picture" } else { "file" }
}

/// The kind of thing a writing call did, in the words of the ticket's activity.
fn kind_of(tool: &str, arguments: &Map<String, Value>) -> &'static str {
    let text = |name: &str| arguments.get(name).and_then(Value::as_str).unwrap_or_default();
    let action = text("action");
    match tool {
        "ticket_items" => match text("item") {
            "comment" => "comment",
            "work_log" => "work_log",
            "attachment" => file_kind(text("path")),
            "sub_task" if action == "toggle" => "subtask_done",
            "sub_task" => "subtask",
            "criterion" if action == "toggle" || action == "record_result" => "criterion_done",
            "criterion" => "criterion",
            "test_case" => "test_case",
            "finding" => "finding",
            _ => "updated",
        },
        "manage_ticket" => match action {
            "create" => "created",
            "delete" => "deleted",
            "update" if arguments.get("status").is_some_and(|s| !s.is_null()) => "status",
            _ => "updated",
        },
        "docs_write" if action == "upload" => file_kind(text("path")),
        "ticket_branches" => "branch",
        _ => "updated",
    }
}

/// After a tool changed a ticket: keep it as the last ticket of the connection. `result` is the tool's answer, which
/// holds the id of a ticket just made.
pub async fn wrote_ticket(result: &Value) {
    let Some(call) = current() else { return };
    let given = call.arguments.get("ticket_id").and_then(Value::as_str);
    let ticket_id = given.or_else(|| result.get("id").and_then(Value::as_str));
    let Some(ticket_id) = ticket_id else { return };
    let kind = kind_of(&call.tool, &call.arguments);
    if let Err(err) = outside::wrote(&call.caller.id, ticket_id, kind).await {
        tracing::warn!(target: "kanban_mcp.outside", "The last ticket of the client could not be kept: {err}");
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn a_writing_call_is_named_by_what_it_did() {
        let kind = |tool: &str, args: Value| kind_of(tool, args.as_object().expect("object"));
        assert_eq!(kind("ticket_items", json!({"item": "comment", "action": "add"})), "comment");
        assert_eq!(kind("ticket_items", json!({"item": "sub_task", "action": "toggle"})), "subtask_done");
        assert_eq!(kind("ticket_items", json!({"item": "attachment", "path": "/x/Shot.PNG"})), "picture");
        assert_eq!(kind("ticket_items", json!({"item": "attachment", "path": "/x/run.log"})), "file");
        assert_eq!(kind("manage_ticket", json!({"action": "update", "status": "done"})), "status");
        assert_eq!(kind("manage_ticket", json!({"action": "update", "status": null})), "updated");
        assert_eq!(kind("manage_ticket", json!({"action": "create"})), "created");
    }
}
