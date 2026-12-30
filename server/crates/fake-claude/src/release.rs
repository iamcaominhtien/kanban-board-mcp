//! Plays the three runs of a release's plan (issue #496) on the board's real MCP tools, with the run's own token.
//!
//! Each is told what to do by a variable; a value `@/path` is read from that file at each run, so a test can change it
//! while the board runs.
//!
//! - `FAKE_CLAUDE_RELEASE_PLAN`, the planning run: a JSON list of tickets `{title, description, criteria: [{text,
//!   check}], sub_tasks: [text], waits_for: [index in the list]}`, or `fail` or `hang`. Unset: it makes none.
//! - `FAKE_CLAUDE_RELEASE_READ`, the reader: `{"questions": {"<key, part of a title or *>": [question]}, "calls":
//!   [{name, arguments}], "delay": seconds}`, or `fail`, `limit` or `hang`. Unset: it could build every ticket.
//! - `FAKE_CLAUDE_RELEASE_ANSWER`, the BA: `ask` (it asks the owner first), `nothing`, `fail` or `hang`. Unset: it
//!   writes an answer into each ticket.
//! - `FAKE_CLAUDE_RELEASE_LAST`, the last pass over a release (issue #499): `{"bugs": [{title, description,
//!   expected}], "notes": text, "pictures": false}`, or `fail`, `limit` or `hang`. Unset: nothing is wrong, each ticket
//!   gets a picture and the release ticket its notes.
//! - `FAKE_CLAUDE_RELEASE_LOG`: a file that keeps what the board answered to each call, and where the last pass ran.

use std::process::exit;

use serde_json::{Value, json};

use crate::{append, call_board, crash, emit, env_set, now, sleep};

const PLAN_MARK: &str = ": write the tickets that reach its goal.";
const READ_MARK: &str = "and say for each ticket whether you could build it without asking";
const ANSWER_MARK: &str = "The reader could not build these tickets without asking:";
const LAST_MARK: &str = "This is the last look at release ";
/// A picture of one grey pixel.
const PIXEL: &[u8] = &[
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x00, 0x00, 0x00, 0x00, 0x3a, 0x7e, 0x9b, 0x55, 0x00, 0x00, 0x00, 0x0a, 0x49,
    0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x68, 0x00, 0x00, 0x00, 0x82, 0x00, 0x81, 0x77, 0xcd, 0x72, 0xb6, 0x00, 0x00,
    0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
];

pub(super) fn scripted(name: &str) -> Option<String> {
    let value = env_set(name)?;
    match value.strip_prefix('@') {
        Some(path) => std::fs::read_to_string(path).ok().map(|text| text.trim().to_string()).filter(|t| !t.is_empty()),
        None => Some(value),
    }
}

fn parsed(name: &str, text: &str) -> Value {
    serde_json::from_str(text).unwrap_or_else(|_| crash(&format!("ValueError: {name} is not JSON")))
}

/// Ends the run as the script asks: `fail`, `limit` or `hang`.
fn fault(word: &str) {
    match word {
        "fail" => {
            emit(json!({
                "type": "result",
                "subtype": "error_during_execution",
                "is_error": true,
                "result": "Something broke",
            }));
            exit(1);
        }
        "limit" => {
            let resets = now() as i64 + 3600;
            emit(json!({
                "type": "rate_limit_event",
                "rate_limit_info": {"status": "rejected", "resetsAt": resets, "rateLimitType": "seven_day"},
            }));
            emit(json!({
                "type": "result",
                "subtype": "success",
                "is_error": true,
                "api_error": "usage_limit_reached",
                "api_error_status": 429,
                "result": "You've hit your weekly limit · resets 4pm (Asia/Saigon)",
            }));
            exit(1);
        }
        "hang" => sleep(300.0),
        _ => {}
    }
}

/// One tool call of the board; its answer as JSON, or as the text it came as.
fn tool(args: &[String], name: &str, arguments: Value) -> Value {
    let raw = call_board(args, &json!({"name": name, "arguments": arguments}));
    if let Some(log) = env_set("FAKE_CLAUDE_RELEASE_LOG") {
        append(&log, &format!("{}\n", json!({"tool": name, "answer": raw.split_once("\r\n\r\n").map(|(_, b)| b)})));
    }
    let body = raw.split_once("\r\n\r\n").map_or(raw.as_str(), |(_, body)| body);
    // a stream of events carries the answer in its data lines
    let body = body.lines().find_map(|line| line.strip_prefix("data:")).unwrap_or(body);
    let answer: Value = serde_json::from_str(body.trim()).unwrap_or_default();
    let text = answer["result"]["content"][0]["text"].as_str().unwrap_or_default();
    serde_json::from_str(text).unwrap_or_else(|_| json!(text))
}

fn between<'a>(text: &'a str, start: &str, end: &str) -> Option<&'a str> {
    text.split_once(start)?.1.split_once(end).map(|(found, _)| found)
}

/// The key of the ticket an answer of `manage_ticket` is about.
fn key_of(answer: &Value) -> Option<String> {
    let id = answer["ticket"]["id"].as_str().or_else(|| answer["id"].as_str())?;
    Some(id.to_string())
}

fn plan(args: &[String], prompt: &str) -> Value {
    let script = scripted("FAKE_CLAUDE_RELEASE_PLAN").unwrap_or_else(|| "[]".to_string());
    fault(&script);
    let tickets = if script == "hang" { json!([]) } else { parsed("FAKE_CLAUDE_RELEASE_PLAN", &script) };
    let project = between(prompt, "project_id=\"", "\"").unwrap_or_default();
    let mut keys: Vec<Option<String>> = Vec::new();
    for ticket in tickets.as_array().into_iter().flatten() {
        let made = tool(
            args,
            "manage_ticket",
            json!({"action": "create", "project_id": project, "title": ticket["title"],
                "description": ticket["description"].as_str().unwrap_or_default()}),
        );
        let key = key_of(&made);
        if let Some(key) = &key {
            for criterion in ticket["criteria"].as_array().into_iter().flatten() {
                tool(
                    args,
                    "ticket_items",
                    json!({"item": "criterion", "action": "add", "ticket_id": key, "text": criterion["text"],
                        "check": criterion["check"]}),
                );
            }
            for text in ticket["sub_tasks"].as_array().into_iter().flatten() {
                tool(
                    args,
                    "ticket_items",
                    json!({"item": "sub_task", "action": "add", "ticket_id": key, "text": text}),
                );
            }
            for at in ticket["waits_for"].as_array().into_iter().flatten().filter_map(Value::as_u64) {
                if let Some(Some(blocker)) = keys.get(at as usize) {
                    tool(args, "manage_ticket", json!({"action": "block", "ticket_id": key, "target_id": blocker}));
                }
            }
        }
        keys.push(key);
        // a person can watch the tickets arrive
        sleep(env_set("FAKE_CLAUDE_RELEASE_PACE").and_then(|pace| pace.parse().ok()).unwrap_or(0.0));
    }
    let made = keys.iter().flatten().count();
    json!({"status": "done", "summary": format!("Planned {made} tickets.")})
}

fn read(args: &[String], prompt: &str) -> Value {
    let script = scripted("FAKE_CLAUDE_RELEASE_READ").unwrap_or_else(|| "{}".to_string());
    fault(&script);
    let script = if script == "hang" { json!({}) } else { parsed("FAKE_CLAUDE_RELEASE_READ", &script) };
    let keys = between(prompt, "with get_ticket: ", ". Look").unwrap_or_default();
    let mut ready = Vec::new();
    for key in keys.split(", ").filter(|key| !key.is_empty()) {
        let ticket = tool(args, "get_ticket", json!({"ticket_id": key}));
        let title = ticket["title"].as_str().unwrap_or_default();
        let questions = script["questions"].as_object().and_then(|asked| {
            asked.iter().find(|(about, _)| *about == "*" || *about == key || title.contains(about.as_str()))
        });
        ready.push(json!({"ticket": key, "questions": questions.map_or_else(|| json!([]), |(_, q)| q.clone())}));
    }
    for call in script["calls"].as_array().into_iter().flatten() {
        tool(args, call["name"].as_str().unwrap_or_default(), call["arguments"].clone());
    }
    sleep(script["delay"].as_f64().unwrap_or(0.0));
    json!({"status": "done", "summary": "Read the tickets.", "ready": ready})
}

/// Writes an answer into each of the tickets.
fn write_answers(args: &[String], keys: &[String]) -> Value {
    for key in keys {
        let ticket = tool(args, "get_ticket", json!({"ticket_id": key}));
        let text = ticket["description"].as_str().unwrap_or_default();
        let description = format!("{text}\n\nAnswered by the BA: it shows the empty list and says why.");
        tool(args, "manage_ticket", json!({"action": "update", "ticket_id": key, "description": description}));
    }
    json!({"status": "done", "summary": "Answered in the tickets."})
}

/// Where the BA that asked keeps its tickets until it is resumed with the answer.
fn asked_file(session: &str) -> std::path::PathBuf {
    std::env::temp_dir().join(format!("fake-claude-release-{session}"))
}

fn answer(args: &[String], prompt: &str, session: &str) -> Value {
    let script = scripted("FAKE_CLAUDE_RELEASE_ANSWER").unwrap_or_default();
    fault(&script);
    let keys: Vec<String> = prompt
        .split_once(ANSWER_MARK)
        .map_or("", |(_, rest)| rest)
        .lines()
        .filter_map(|line| line.strip_prefix("- ")?.strip_suffix(':').map(str::to_string))
        .collect();
    match script.as_str() {
        "nothing" => json!({"status": "done", "summary": "Nothing to add."}),
        "ask" => {
            if let Err(err) = std::fs::write(asked_file(session), keys.join("\n")) {
                crash(&format!("OSError: {err}"));
            }
            json!({"status": "question", "summary": "I need your answer.",
                "asks": ["What should a link to a deleted tag show?"]})
        }
        _ => write_answers(args, &keys),
    }
}

/// Tries the whole release as the script says: cases on the release ticket, a picture for each ticket, the notes.
fn last_look(args: &[String], prompt: &str) -> Value {
    let script = scripted("FAKE_CLAUDE_RELEASE_LAST").unwrap_or_else(|| "{}".to_string());
    fault(&script);
    let script = if script == "hang" { json!({}) } else { parsed("FAKE_CLAUDE_RELEASE_LAST", &script) };
    let release = between(prompt, " (", ") before it goes out").unwrap_or_default();
    let tickets = between(prompt, "every ticket of the release in it: ", ". Try").unwrap_or_default();
    if let Some(log) = env_set("FAKE_CLAUDE_RELEASE_LOG") {
        let folder = std::env::current_dir().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default();
        append(&log, &format!("{}\n", json!({"last_look": folder, "tickets": tickets})));
    }
    let case = |ticket: &str, title: &str, status: &str, more: Value| {
        let mut arguments =
            json!({"item": "test_case", "action": "add", "ticket_id": ticket, "title": title, "status": status});
        for (key, value) in more.as_object().into_iter().flatten() {
            arguments[key] = value.clone();
        }
        tool(args, "ticket_items", arguments);
    };
    case(release, "The whole app, start to end", "pass", json!({"proof": "Tried every screen."}));
    for bug in script["bugs"].as_array().into_iter().flatten() {
        let title = bug["title"].as_str().unwrap_or("Something is wrong");
        let more = json!({"description": bug["description"], "expected_result": bug["expected"]});
        case(release, title, "fail", more);
    }
    if script["pictures"] != false {
        for ticket in tickets.split(", ").filter(|ticket| !ticket.is_empty()) {
            let path = format!("last-look-shots/{ticket}.png");
            if let Err(err) = std::fs::create_dir_all("last-look-shots").and_then(|()| std::fs::write(&path, PIXEL)) {
                crash(&format!("OSError: {err}"));
            }
            case(ticket, "Last look", "pass", json!({"proof": format!("![{ticket} at work]({path})")}));
        }
    }
    let notes = script["notes"].as_str().unwrap_or("Everything the tickets promise is in.");
    if !notes.is_empty() {
        let text = format!("Release notes\n\n{notes}");
        let comment = json!({"item": "comment", "action": "add", "ticket_id": release, "text": text,
            "author": "Writer"});
        tool(args, "ticket_items", comment);
    }
    // `asks` in the script ends the pass on a question, with what it lists (nothing, when the words stay in the summary)
    if script["asks"].is_array() {
        return json!({"status": "question", "summary": "Should it join into main?", "asks": script["asks"]});
    }
    json!({"status": "done", "summary": "Tried the whole release."})
}

/// The report of a run of a release's plan, `None` for every other run.
pub fn turn(args: &[String], prompt: &str) -> Option<Value> {
    let session = args
        .iter()
        .position(|a| a == "--session-id" || a == "--resume")
        .and_then(|at| args.get(at + 1))
        .map(String::as_str)
        .unwrap_or_default();
    if args.iter().any(|a| a == "--resume") {
        if let Ok(keys) = std::fs::read_to_string(asked_file(session)) {
            let _ = std::fs::remove_file(asked_file(session));
            let keys: Vec<String> = keys.lines().map(str::to_string).collect();
            return Some(write_answers(args, &keys));
        }
    }
    if prompt.contains(LAST_MARK) {
        Some(last_look(args, prompt))
    } else if prompt.contains(ANSWER_MARK) {
        Some(answer(args, prompt, session))
    } else if prompt.contains(READ_MARK) {
        Some(read(args, prompt))
    } else if prompt.contains(PLAN_MARK) {
        Some(plan(args, prompt))
    } else {
        None
    }
}
