//! A run that goes quiet (`FAKE_CLAUDE_MODE=quiet`), for Board AI's check-ins: it says one line, then only waits for
//! messages. `FAKE_CLAUDE_CHECKIN` says what it does when "Board AI asks": a JSON object by ticket key (`"*"` for any
//! other ticket) whose value is `{"answer": "...", "blocked": false}`, or `"silent"` to say nothing. Not in the Python
//! script this program is a port of.

use serde_json::{Value, json};

use crate::{Stdin, call_board, emit, message_text, text_or_crash};

/// How the question of a check-in starts.
const ASKS: &str = "Board AI asks:";

/// Say one line, then answer each check-in until the input closes.
pub(crate) fn turn(args: &[String], prompt_text: &str, stdin: &mut Stdin) {
    emit(json!({"type": "assistant", "message": {"content": [{"type": "text", "text": "Working on it."}]}}));
    let plan: Value =
        std::env::var("FAKE_CLAUDE_CHECKIN").ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    let mine = plan_for(&plan, prompt_text);
    let mut asked = 0;
    loop {
        let line = stdin.readline();
        if line.is_empty() {
            break;
        }
        let text = message_text(&line).ok().flatten().map(|value| text_or_crash(Some(value))).unwrap_or_default();
        let Some(answer) = mine.and_then(|m| m.get("answer")).filter(|_| text.starts_with(ASKS)) else { continue };
        asked += 1;
        let blocked = mine.and_then(|m| m.get("blocked")).and_then(Value::as_bool).unwrap_or(false);
        let input = json!({"action": "status", "text": answer, "blocked": blocked});
        let id = format!("checkin{asked}");
        emit(json!({
            "type": "assistant",
            "message": {"content": [{"type": "tool_use", "id": id, "name": "mcp__kanban__ai_run", "input": input}]},
        }));
        let said = call_board(args, &json!({"name": "ai_run", "arguments": input}));
        emit(json!({
            "type": "user",
            "message": {"content": [{"type": "tool_result", "tool_use_id": id, "is_error": false, "content": said}]},
        }));
    }
}

/// What the plan says for the ticket the prompt names, else what it says for any ticket.
fn plan_for<'a>(plan: &'a Value, prompt_text: &str) -> Option<&'a Value> {
    let named = |key: &str| {
        prompt_text
            .match_indices(key)
            .any(|(at, _)| !prompt_text[at + key.len()..].chars().next().is_some_and(|c| c.is_ascii_digit()))
    };
    let map = plan.as_object()?;
    map.iter().find(|(key, _)| key.as_str() != "*" && named(key)).map(|(_, v)| v).or_else(|| map.get("*"))
}
