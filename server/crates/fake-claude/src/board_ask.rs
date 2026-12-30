//! Board AI's chat with the board's read tool. FAKE_CLAUDE_BOARD_ASK is a JSON list of
//! `{"when": words of the question, "calls": [arguments of board_ai], "text": the answer}`, or `@` and the file that
//! holds it. The first entry whose words are in the prompt is played: its calls are made over the board's real MCP
//! address with the turn's own token, and FAKE_CLAUDE_BOARD_LOG keeps what the board answered, one call a line.

use serde_json::{Value, json};

use super::release::scripted;
use super::{append, call_board, crash, emit, env_set};

/// The JSON-RPC answer inside an HTTP answer of the board, which comes as one event, in chunks or not. The whole text
/// when there is none, so that a test sees what came.
fn json_of(answer: &str) -> String {
    let Some((head, mut body)) = answer.split_once("\r\n\r\n") else { return answer.to_string() };
    let mut whole = String::new();
    if head.to_ascii_lowercase().contains("transfer-encoding: chunked") {
        while let Some((size, rest)) = body.split_once("\r\n") {
            let size = usize::from_str_radix(size.trim(), 16).unwrap_or(0);
            let Some(chunk) = rest.get(..size).filter(|_| size > 0) else { break };
            whole.push_str(chunk);
            body = rest[size..].trim_start_matches("\r\n");
        }
    } else {
        whole.push_str(body);
    }
    let data = whole.lines().find_map(|line| line.strip_prefix("data: "));
    data.unwrap_or(&whole).replace(['\r', '\n'], " ")
}

/// The scripted answer to this prompt, after its reads of the board; None when no entry is for it.
pub(super) fn turn(args: &[String], prompt_text: &str) -> Option<String> {
    let script = scripted("FAKE_CLAUDE_BOARD_ASK")?;
    let Ok(Value::Array(entries)) = serde_json::from_str::<Value>(&script) else {
        crash("ValueError: FAKE_CLAUDE_BOARD_ASK is not a JSON list")
    };
    let entry = entries.iter().find(|entry| entry["when"].as_str().is_some_and(|words| prompt_text.contains(words)))?;
    for (number, arguments) in entry["calls"].as_array().map(Vec::as_slice).unwrap_or_default().iter().enumerate() {
        let id = format!("board{number}");
        emit(json!({
            "type": "assistant",
            "message": {"content": [
                {"type": "tool_use", "id": id, "name": "mcp__kanban__board_ai", "input": arguments}
            ]},
        }));
        let answer = call_board(args, &json!({"name": "board_ai", "arguments": arguments}));
        if let Some(log) = env_set("FAKE_CLAUDE_BOARD_LOG") {
            append(&log, &format!("{}\n", json_of(&answer)));
        }
        emit(json!({
            "type": "user",
            "message": {"content": [{"type": "tool_result", "tool_use_id": id, "is_error": false, "content": "read"}]},
        }));
    }
    entry["text"].as_str().map(str::to_string)
}
