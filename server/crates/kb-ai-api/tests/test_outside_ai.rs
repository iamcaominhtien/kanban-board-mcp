//! An AI from outside the board's teams (ticket gh-492): its name, what the board keeps of its calls, and the
//! questions it asks with `ask_person`, through the real server and the real stdio program.

// Debug only: a release build has no test clock.
#![cfg(debug_assertions)]

use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};
use std::time::Duration;

use serde_json::{Value, json};
use testkit::{Mcp, Options, Server};

async fn start() -> Server {
    Server::start_with(Options { clock: true, ..Options::default() }).await
}

/// Call a tool that must work, and give its payload.
async fn call(mcp: &Mcp, tool: &str, arguments: Value) -> Value {
    let result = mcp.call_tool(tool, arguments.clone()).await;
    assert!(!result.is_error, "{tool} {arguments}: {}", result.text);
    result.raw.get("structuredContent").cloned().unwrap_or_else(|| result.json())
}

/// Call a tool that must be refused, and give what it said.
async fn call_err(mcp: &Mcp, tool: &str, arguments: Value) -> String {
    let result = mcp.call_tool(tool, arguments.clone()).await;
    assert!(result.is_error, "{tool} {arguments} did not fail: {}", result.text);
    result.text
}

fn session(s: &Server, id: &str, name: &str) -> Mcp {
    s.mcp().header("x-kanban-client", id).header("x-kanban-client-name", name)
}

fn text(value: &Value) -> String {
    value.as_str().expect("a string").to_string()
}

fn later(s: &Server, seconds: i64) {
    let clock = s.clock();
    clock.set_seconds(clock.seconds() + seconds);
}

/// A project with two tickets, made by a person over REST.
async fn board(s: &Server) -> (String, String, String) {
    let c = s.client();
    let project = c.post("/projects", json!({"name": "Guide", "prefix": "KAN", "color": "#aabbcc"})).await.json();
    let project = text(&project["id"]);
    let mut tickets = Vec::new();
    for title in ["Write the guide", "Take the pictures"] {
        let made = c.post(&format!("/projects/{project}/tickets"), json!({"title": title})).await.json();
        tickets.push(text(&made["id"]));
    }
    (project, tickets.remove(0), tickets.remove(0))
}

async fn outside(s: &Server, project: &str) -> Vec<Value> {
    let reply = s.client().get(&format!("/projects/{project}/outside-ais")).await;
    reply.assert_status(200);
    reply.json().as_array().expect("a list").clone()
}

fn labels(list: &[Value]) -> Vec<String> {
    let mut labels: Vec<String> = list.iter().map(|c| text(&c["label"])).collect();
    labels.sort();
    labels
}

async fn comment(mcp: &Mcp, ticket: &str, words: &str) {
    call(
        mcp,
        "ticket_items",
        json!({"ticket_id": ticket, "item": "comment", "action": "add", "text": words, "author": "Claude"}),
    )
    .await;
}

async fn ticket(s: &Server, id: &str) -> Value {
    s.client().get(&format!("/tickets/{id}")).await.json()
}

async fn question(s: &Server, project: &str, state: &str) -> Vec<Value> {
    let reply = s.client().get_query(&format!("/projects/{project}/questions"), &[("state", state)]).await;
    reply.json().as_array().expect("a list").clone()
}

/// Waits for what the server does on its own time.
async fn until<F: AsyncFnMut() -> bool>(mut done: F, what: &str) {
    for _ in 0..100 {
        if done().await {
            return;
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    panic!("never: {what}");
}

fn example(ticket: &str) -> Value {
    json!({"question": "The guide page needs a screenshot. Take it from staging?", "ticket_id": ticket,
           "options": [{"key": "yes", "label": "Yes, staging", "cost": "none", "suggested": true},
                       {"key": "no", "label": "No, wait", "cost": "The page stays without a picture"}]})
}

#[tokio::test]
async fn two_sessions_get_two_names_on_their_own_tickets() {
    let s = start().await;
    let (project, first, second) = board(&s).await;
    let (a, b) = (session(&s, "one", "claude-code"), session(&s, "two", "claude-code"));
    assert_eq!(outside(&s, &project).await.len(), 0);
    a.list_tools().await;
    assert_eq!(outside(&s, &project).await.len(), 0, "only a tool call counts");
    comment(&a, &first, "from the first").await;
    comment(&b, &second, "from the second").await;
    call(&b, "get_ticket", json!({"ticket_id": first})).await;

    let list = outside(&s, &project).await;
    assert_eq!(labels(&list), ["Claude Code", "Claude Code 2"]);
    let of = |label: &str| list.iter().find(|c| c["label"] == label).expect("listed").clone();
    assert_eq!((&of("Claude Code")["ticket_id"], &of("Claude Code 2")["ticket_id"]), (&json!(first), &json!(second)));
    assert_eq!(of("Claude Code")["last_action"], "comment");
    assert_eq!(of("Claude Code")["ticket_title"], "Write the guide");
    assert_eq!(of("Claude Code")["at_work"], true);

    let stored = ticket(&s, &second).await;
    assert_eq!(stored["comments"][0]["client_label"], "Claude Code 2");
    let line = stored["activity_log"].as_array().expect("activity").last().expect("a line").clone();
    assert_eq!((&line["client_label"], &line["field"]), (&json!("Claude Code 2"), &json!("comment")));

    later(&s, 11 * 60);
    assert_eq!(outside(&s, &project).await[0]["at_work"], false);
}

#[tokio::test]
async fn work_log_and_status_carry_the_name_and_a_person_has_none() {
    let s = start().await;
    let (project, first, _) = board(&s).await;
    let a = session(&s, "one", "release-notes-helper");
    call(&a, "ticket_items", json!({"ticket_id": first, "item": "work_log", "action": "add", "note": "Read it", "author": "Claude", "role": "Developer"})).await;
    call(&a, "manage_ticket", json!({"action": "update", "ticket_id": first, "status": "in-progress"})).await;
    s.client().post(&format!("/tickets/{first}/comments"), json!({"text": "by a person"})).await.assert_status(200);

    let stored = ticket(&s, &first).await;
    assert_eq!(stored["work_log"][0]["client_label"], "release-notes-helper");
    assert_eq!(stored["comments"][0].get("client_label"), None);
    let entry = &outside(&s, &project).await[0];
    assert_eq!((&entry["label"], &entry["last_action"]), (&json!("release-notes-helper"), &json!("status")));
    // a refused write moves nothing
    call_err(
        &a,
        "ticket_items",
        json!({"ticket_id": "KAN-99", "item": "comment", "action": "add", "text": "x", "author": "Claude"}),
    )
    .await;
    assert_eq!(outside(&s, &project).await[0]["ticket_id"], json!(first));
}

#[tokio::test]
async fn callers_without_headers_are_one_outside_ai_and_names_are_cleaned() {
    let s = start().await;
    let (project, first, _) = board(&s).await;
    comment(&s.mcp(), &first, "one").await;
    comment(&s.mcp(), &first, "two").await;
    assert_eq!(labels(&outside(&s, &project).await), ["Outside AI"]);
    assert_eq!(ticket(&s, &first).await["comments"][1]["client_label"], "Outside AI");

    let long = "n".repeat(300);
    comment(&session(&s, "long", &long), &first, "three").await;
    comment(&session(&s, "tab", "Trợ\tlý viết"), &first, "four").await;
    let labels = labels(&outside(&s, &project).await);
    assert!(labels.contains(&"n".repeat(100)), "{labels:?}");
    assert!(labels.contains(&"Trợ lý viết".to_string()), "{labels:?}");
}

#[tokio::test]
async fn a_number_is_free_again_after_half_an_hour() {
    let s = start().await;
    let (_, first, _) = board(&s).await;
    comment(&session(&s, "one", "claude-code"), &first, "one").await;
    later(&s, 31 * 60);
    comment(&session(&s, "two", "claude-code"), &first, "two").await;
    let stored = ticket(&s, &first).await;
    assert_eq!(stored["comments"][1]["client_label"], "Claude Code");
}

#[tokio::test]
async fn the_example_runs_end_to_end() {
    let s = start().await;
    let (project, first, _) = board(&s).await;
    let a = session(&s, "one", "claude-code");
    let asked = call(&a, "ask_person", example(&first)).await;
    assert_eq!(asked["state"], "open");
    let id = text(&asked["id"]);
    let check = json!({"action": "check", "id": id});
    assert_eq!(call(&a, "ask_person", check.clone()).await["state"], "open");

    let open = question(&s, &project, "open").await;
    assert_eq!(open[0]["asker"]["label"], "Claude Code");
    assert_eq!(outside(&s, &project).await[0]["question_id"], json!(id));

    s.client().post(&format!("/questions/{id}/answer"), json!({"key": "yes"})).await.assert_status(200);
    // inside the ten seconds the answer can still be taken back, so it is not given out
    assert_eq!(call(&a, "ask_person", check.clone()).await["state"], "open");
    later(&s, 11);
    let waiting = json!({"action": "check", "id": id, "wait_seconds": 20});
    let found = call(&a, "ask_person", waiting).await;
    assert_eq!((&found["state"], &found["answer"]["key"]), (&json!("answered"), &json!("yes")));
    // it was read, so nothing is written on the ticket, also once the asker is gone
    later(&s, 11 * 60);
    tokio::time::sleep(Duration::from_secs(3)).await;
    assert_eq!(ticket(&s, &first).await["comments"].as_array().expect("comments").len(), 0);
}

#[tokio::test]
async fn an_answer_to_an_asker_that_is_gone_is_a_comment_once() {
    let s = start().await;
    let (project, first, _) = board(&s).await;
    let asked = call(&session(&s, "one", "claude-code"), "ask_person", example(&first)).await;
    let id = text(&asked["id"]);
    later(&s, 11 * 60);
    s.client().post(&format!("/questions/{id}/answer"), json!({"key": "yes"})).await.assert_status(200);
    later(&s, 11);
    until(
        async || !ticket(&s, &first).await["comments"].as_array().expect("comments").is_empty(),
        "the answer as a comment",
    )
    .await;
    tokio::time::sleep(Duration::from_secs(3)).await;
    let comments = ticket(&s, &first).await["comments"].as_array().expect("comments").clone();
    assert_eq!(comments.len(), 1, "{comments:?}");
    let words = text(&comments[0]["text"]);
    assert!(words.contains("Claude Code") && words.contains("Yes, staging"), "{words}");
    let answered = question(&s, &project, "answered").await;
    assert_eq!(answered[0]["asker_gone"], true, "{answered:?}");
}

#[tokio::test]
async fn wrong_calls_and_a_sixth_question_are_refused() {
    let s = start().await;
    let (_, first, _) = board(&s).await;
    let a = session(&s, "one", "claude-code");
    let refused = call_err(&a, "ask_person", json!({"ticket_id": first})).await;
    assert!(refused.contains("needs `question`"), "{refused}");
    let refused = call_err(&a, "ask_person", json!({"question": "?", "ticket_id": first, "level": "urgent"})).await;
    assert!(refused.contains("stops or can_wait"), "{refused}");
    let refused = call_err(&a, "ask_person", json!({"action": "check", "id": "q000000"})).await;
    assert!(refused.contains("q000000"), "{refused}");
    let option = |label: &str| json!({"key": label, "label": label, "suggested": true});
    for (options, says) in [
        (json!((0..7).map(|n| json!({"label": n.to_string()})).collect::<Vec<_>>()), "at most 6"),
        (json!([option("a"), option("b")]), "Only one"),
        (json!([{}]), "needs a `label`"),
        (json!([{"key": "a", "label": "  "}]), "needs a `label`"),
    ] {
        let asked = json!({"question": "Which?", "ticket_id": first, "options": options});
        let refused = call_err(&a, "ask_person", asked).await;
        assert!(refused.contains(says), "{refused}");
    }
    for n in 0..5 {
        call(&a, "ask_person", json!({"question": format!("Question {n}?"), "ticket_id": first})).await;
    }
    let refused = call_err(&a, "ask_person", json!({"question": "A sixth?", "ticket_id": first})).await;
    assert!(refused.contains('5'), "{refused}");
    // another connection has its own five
    call(&session(&s, "two", "claude-code"), "ask_person", json!({"question": "Mine?", "ticket_id": first})).await;
}

/// One `kanban-mcp-stdio` program on the board's database, as an MCP client starts it.
struct Stdio1 {
    child: std::process::Child,
    lines: std::io::Lines<BufReader<std::process::ChildStdout>>,
}

impl Stdio1 {
    fn start(s: &Server, client: &str) -> Stdio1 {
        let server = testkit_server_bin();
        let program = server.with_file_name(format!("kanban-mcp-stdio{}", std::env::consts::EXE_SUFFIX));
        let mut child = Command::new(program)
            .env("KANBAN_CONFIG_DIR", s.config_dir())
            .env("KANBAN_DB_PATH", s.db_path())
            .env_remove("KANBAN_MCP_URL")
            .env_remove("KANBAN_RUN_TOKEN")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .expect("kanban-mcp-stdio starts (cargo build -p kanban-mcp-stdio)");
        let lines = BufReader::new(child.stdout.take().expect("stdout")).lines();
        let mut program = Stdio1 { child, lines };
        program.send(json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
            "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": client, "version": "1"}}}));
        program
    }

    fn send(&mut self, request: Value) -> Value {
        let stdin = self.child.stdin.as_mut().expect("stdin");
        stdin.write_all(format!("{request}\n").as_bytes()).expect("write");
        serde_json::from_str(&self.lines.next().expect("an answer").expect("read")).expect("json")
    }
}

impl Drop for Stdio1 {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn testkit_server_bin() -> std::path::PathBuf {
    std::env::var_os("KANBAN_SERVER_BIN").map_or_else(
        || std::path::PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/debug/kanban-server")),
        Into::into,
    )
}

#[tokio::test(flavor = "multi_thread")]
async fn two_stdio_programs_side_by_side_get_two_names() {
    let s = start().await;
    let (project, first, second) = board(&s).await;
    let mut programs = [Stdio1::start(&s, "claude-code"), Stdio1::start(&s, "claude-code")];
    for (program, ticket) in programs.iter_mut().zip([&first, &second]) {
        let reply = program.send(json!({"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {
            "name": "ticket_items",
            "arguments": {"ticket_id": ticket, "item": "comment", "action": "add", "text": "hello", "author": "Claude"}}}));
        assert_eq!(reply["result"]["isError"], false, "{reply}");
    }
    let list = outside(&s, &project).await;
    assert_eq!(labels(&list), ["Claude Code", "Claude Code 2"], "{list:?}");
    assert_ne!(list[0]["ticket_id"], list[1]["ticket_id"]);
}

#[tokio::test]
async fn an_answer_taken_back_is_never_given_out() {
    let s = start().await;
    let (project, first, _) = board(&s).await;
    let a = session(&s, "one", "claude-code");
    let id = text(&call(&a, "ask_person", example(&first)).await["id"]);
    let path = format!("/questions/{id}");
    s.client().post(&format!("{path}/answer"), json!({"key": "yes"})).await.assert_status(200);
    s.client().post(&format!("{path}/undo"), json!({})).await.assert_status(200);
    later(&s, 11);
    let found = call(&a, "ask_person", json!({"action": "check", "id": id})).await;
    assert_eq!(found["state"], "open", "{found}");
    assert_eq!(found.get("answer").filter(|v| !v.is_null()), None, "{found}");
    assert_eq!(question(&s, &project, "open").await.len(), 1);

    s.client().post(&format!("{path}/answer"), json!({"text": "Ảnh từ staging, 明天"})).await.assert_status(200);
    later(&s, 11);
    let waiting = json!({"action": "check", "id": id, "wait_seconds": 20});
    assert_eq!(call(&a, "ask_person", waiting).await["answer"]["text"], "Ảnh từ staging, 明天");
}

#[tokio::test(flavor = "multi_thread")]
async fn twelve_sessions_at_once_get_twelve_names() {
    let s = start().await;
    let (project, first, _) = board(&s).await;
    let mut calls = tokio::task::JoinSet::new();
    for n in 0..12 {
        let (a, ticket) = (session(&s, &format!("c{n}"), "claude-code"), first.clone());
        calls.spawn(async move { comment(&a, &ticket, "hello").await });
    }
    calls.join_all().await;
    let labels = labels(&outside(&s, &project).await);
    let mut expected: Vec<String> = (2..=12).map(|n| format!("Claude Code {n}")).collect();
    expected.push("Claude Code".to_string());
    expected.sort();
    assert_eq!(labels, expected);
    assert_eq!(ticket(&s, &first).await["comments"].as_array().expect("comments").len(), 12);
}

#[tokio::test]
async fn a_suggestion_is_taken_only_when_the_asker_allows_it_and_a_change_is_a_comment_at_once() {
    let s = start().await;
    let (project, first, second) = board(&s).await;
    let a = session(&s, "one", "claude-code");
    let kept = text(&call(&a, "ask_person", example(&first)).await["id"]);
    let mut allowed = example(&second);
    allowed["reversible"] = json!(true);
    let taken = text(&call(&a, "ask_person", allowed).await["id"]);
    later(&s, 11 * 60);
    let waiting = json!({"action": "check", "id": taken, "wait_seconds": 30});
    assert_eq!(call(&a, "ask_person", waiting).await["state"], "defaulted");
    assert_eq!(call(&a, "ask_person", json!({"action": "check", "id": kept})).await["state"], "open");

    // the asker is at work and read "yes": the change reaches the ticket without waiting for it to be gone
    s.client().post(&format!("/questions/{taken}/answer"), json!({"key": "no"})).await.assert_status(200);
    later(&s, 11);
    call(&a, "get_ticket", json!({"ticket_id": second})).await;
    until(
        async || !ticket(&s, &second).await["comments"].as_array().expect("comments").is_empty(),
        "the change as a comment",
    )
    .await;
    assert!(text(&ticket(&s, &second).await["comments"][0]["text"]).contains("No, wait"));
    let answered = question(&s, &project, "answered").await;
    assert_eq!(answered[0]["asker_gone"], false, "{answered:?}");
}

#[tokio::test]
async fn an_answer_with_no_ticket_stays_listed_while_it_can_be_taken_back() {
    let s = start().await;
    let c = s.client();
    let project = c.post("/projects", json!({"name": "One", "prefix": "ONE", "color": "#aabbcc"})).await.json();
    let project = text(&project["id"]);
    let a = session(&s, "one", "claude-code");
    let id = text(&call(&a, "ask_person", json!({"question": "Go on?"})).await["id"]);
    c.post(&format!("/questions/{id}/answer"), json!({"text": "yes"})).await.assert_status(200);
    let listed = c.get(&format!("/projects/{project}/questions")).await.json();
    assert_eq!(listed[0]["state"], "answering", "{listed}");
    later(&s, 11);
    let waiting = json!({"action": "check", "id": id, "wait_seconds": 20});
    assert_eq!(call(&a, "ask_person", waiting).await["state"], "answered");
    assert_eq!(c.get(&format!("/projects/{project}/questions")).await.json(), json!([]));
}

#[tokio::test]
async fn a_suggestion_picked_for_a_gone_asker_of_a_question_that_could_wait_is_a_comment() {
    let s = start().await;
    let (_, first, _) = board(&s).await;
    let mut asked = example(&first);
    asked["level"] = json!("can_wait");
    let id = text(&call(&session(&s, "one", "claude-code"), "ask_person", asked).await["id"]);
    later(&s, 11 * 60);
    s.client().post(&format!("/questions/{id}/answer"), json!({"key": "yes"})).await.assert_status(200);
    later(&s, 11);
    until(
        async || !ticket(&s, &first).await["comments"].as_array().expect("comments").is_empty(),
        "the answer as a comment",
    )
    .await;
}
