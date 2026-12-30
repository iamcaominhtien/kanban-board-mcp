//! An AI listening for comments on a Docs page, through the real server and the real stdio MCP program: the `watch`
//! field of `docs_write`, the one-call `/listen` route, comments written while nobody listened, and replies made from
//! the stdio process (which the server only sees in the database).

use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use serde_json::{Value, json};
use testkit::{Client, Options, Server, skip_unless_available};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};

/// `docs_write` through the stdio MCP server, run the way an AI client runs it.
struct Stdio1 {
    _child: Child,
    input: ChildStdin,
    output: Lines<BufReader<ChildStdout>>,
    next: u64,
}

impl Stdio1 {
    async fn start(server: &Server) -> Self {
        let program = std::env::var("KANBAN_SERVER_BIN").unwrap_or_else(|_| {
            format!("{}/../../target/debug/kanban-server{}", env!("CARGO_MANIFEST_DIR"), std::env::consts::EXE_SUFFIX)
        });
        let mut command = Command::new(program);
        for (name, _) in std::env::vars_os() {
            if name.to_string_lossy().starts_with("KANBAN_") {
                command.env_remove(name);
            }
        }
        command
            .arg("mcp-stdio")
            .env("KANBAN_CONFIG_DIR", server.config_dir())
            .env("KANBAN_DB_PATH", server.db_path())
            .env("KANBAN_LOG_DIR", server.log_dir())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        let mut child = command.spawn().expect("start the stdio server");
        let input = child.stdin.take().expect("stdin");
        let output = BufReader::new(child.stdout.take().expect("stdout")).lines();
        let mut stdio = Self { _child: child, input, output, next: 0 };
        stdio
            .request(
                "initialize",
                json!({"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}),
            )
            .await;
        stdio
    }

    async fn request(&mut self, method: &str, params: Value) -> Value {
        self.next += 1;
        let line = json!({"jsonrpc": "2.0", "id": self.next, "method": method, "params": params}).to_string();
        self.input.write_all(format!("{line}\n").as_bytes()).await.expect("write");
        self.input.flush().await.expect("flush");
        loop {
            let line = tokio::time::timeout(Duration::from_secs(30), self.output.next_line())
                .await
                .expect("an answer in time")
                .expect("read")
                .expect("the stdio server is running");
            let message: Value = serde_json::from_str(&line).expect("JSON");
            if message["id"] == json!(self.next) {
                return message["result"].clone();
            }
        }
    }

    async fn docs_write(&mut self, arguments: Value) -> Value {
        let result = self.request("tools/call", json!({"name": "docs_write", "arguments": arguments})).await;
        assert_ne!(result["isError"], json!(true), "{result}");
        serde_json::from_str(result["content"][0]["text"].as_str().expect("text")).expect("JSON")
    }
}

async fn project(c: &Client) -> String {
    let made = c.post("/projects", json!({"name": "Docs", "prefix": "DOC", "color": "#123456"})).await;
    made.assert_status(201);
    made.json()["id"].as_str().expect("id").to_string()
}

async fn comment(c: &Client, page: &str, body: &str) -> String {
    let made = c.post(&format!("/docs/pages/{page}/comments"), json!({"kind": "page", "body": body})).await;
    made.assert_status(201);
    made.json()["id"].as_str().expect("thread id").to_string()
}

async fn state(c: &Client, page: &str) -> Value {
    let got = c.get(&format!("/comment-streams/doc/{page}")).await;
    got.assert_status(200);
    got.json()
}

/// The path of the `watch` command, which runs `curl` on the board's own address.
fn listen_path(server: &Server, watch: &Value) -> String {
    let command = watch["command"].as_str().expect("a command");
    let path = command.split(server.base_url()).nth(1).unwrap_or_else(|| panic!("not this board: {command}"));
    path.trim_end_matches('"').to_string()
}

async fn wait_for_listener(c: &Client, page: &str) {
    for _ in 0..200 {
        let now = state(c, page).await;
        if now["subscribers"].as_array().is_some_and(|s| s.iter().any(|s| s["waiting"] == json!(true))) {
            return;
        }
        tokio::time::sleep(Duration::from_millis(25)).await;
    }
    panic!("nobody started listening");
}

#[tokio::test]
async fn an_ai_that_edits_a_page_hears_its_comments_and_a_stdio_reply_ends_the_wait() {
    if !skip_unless_available("comment streams") {
        return;
    }
    let server = Server::start().await;
    let c = server.client();
    let project = project(&c).await;
    let mut ai = Stdio1::start(&server).await;

    let page =
        ai.docs_write(json!({"action": "create", "project_id": project, "title": "Plan", "markdown": "x"})).await;
    let id = page["id"].as_str().expect("page id").to_string();
    assert_eq!(page["watch"]["kind"], "doc", "{page}");
    assert_eq!(page["watch"]["id"], id);
    let listen = listen_path(&server, &page["watch"]);

    // written before anyone listens: kept, and not sent until the user presses Send
    let thread = comment(&c, &id, "Sửa đoạn mở đầu giúp tôi").await;
    let first = c.get(&format!("{listen}&timeout=1")).await;
    first.assert_status(200);
    assert_eq!(first.json()["events"], json!([]), "{}", first.text());
    assert_eq!(state(&c, &id).await["pending_count"], 1);

    c.post(&format!("/comment-streams/doc/{id}/flush"), json!({})).await.assert_status(200);
    let heard = c.get(&format!("{listen}&timeout=20")).await.json();
    assert_eq!(heard["events"][0]["thread_id"], thread, "{heard}");
    assert_eq!(heard["events"][0]["body"], "Sửa đoạn mở đầu giúp tôi");
    assert_eq!(state(&c, &id).await["subscribers"][0]["status"], "working");

    let replied = ai.docs_write(json!({"action": "reply", "thread_id": thread, "body": "Đã sửa"})).await;
    // nobody is waiting at this moment, so the answer asks to listen again
    assert_eq!(listen_path(&server, &replied["watch"]), listen, "{replied}");
    let after = state(&c, &id).await;
    assert_eq!(after["subscribers"][0]["status"], "listening", "{after}");
    assert_eq!(after["pending_count"], 0);

    // a comment's answer does not say which page it is on, yet every comment action asks to listen there
    let mine = replied["comments"][1]["id"].clone();
    // only an inline thread can be resolved
    let inline = ai.docs_write(json!({"action": "comment", "page_id": id, "body": "Chỗ này", "quote": "x"})).await;
    assert_eq!(inline["watch"]["id"], id, "{inline}");
    let inline = inline["id"].clone();
    for arguments in [
        json!({"action": "edit_comment", "comment_id": mine, "body": "Đã sửa xong"}),
        json!({"action": "delete_comment", "comment_id": mine}),
        json!({"action": "resolve", "thread_id": inline}),
        json!({"action": "reopen", "thread_id": inline}),
        json!({"action": "reply", "items": [{"thread_id": thread, "body": "a"}, {"thread_id": thread, "body": "b"}]}),
    ] {
        let answer = ai.docs_write(arguments.clone()).await;
        assert_eq!(answer["watch"]["id"], id, "{arguments} -> {answer}");
    }
}

#[tokio::test]
async fn nothing_is_asked_while_an_ai_waits_and_a_disconnected_one_stays_out() {
    if !skip_unless_available("comment streams") {
        return;
    }
    let server = Server::start().await;
    let c = server.client();
    let project = project(&c).await;
    let mcp = server.mcp();
    let write = |arguments: Value| {
        let mcp = &mcp;
        async move { mcp.call_tool("docs_write", arguments).await.json() }
    };

    let page = write(json!({"action": "create", "project_id": project, "title": "Plan", "markdown": "x"})).await;
    let id = page["id"].as_str().expect("page id").to_string();
    let listen = listen_path(&server, &page["watch"]);
    let waiting = {
        let (c, listen) = (server.client(), listen.clone());
        tokio::spawn(async move { c.get(&listen).await.json() })
    };
    wait_for_listener(&c, &id).await;

    let settings = write(json!({"action": "settings", "page_id": id, "settings": {"icon": "📌"}})).await;
    assert!(settings.get("watch").is_none(), "{settings}");

    // the user presses × while it waits
    let sub = state(&c, &id).await["subscribers"][0]["id"].as_str().expect("subscriber").to_string();
    c.delete(&format!("/comment-streams/doc/{id}/subscribers/{sub}")).await.assert_status(200);
    let told = waiting.await.expect("listener");
    assert_eq!(told["disconnect_reason"], "user_disconnected", "{told}");
    let again = c.get(&listen).await.json();
    assert_eq!(again["do_not_reconnect"], true, "{again}");

    // a later change asks again, under a new session the server accepts; the AI is told not to undo the × by itself
    let edited = write(json!({"action": "settings", "page_id": id, "settings": {"icon": "📎"}})).await;
    let fresh = listen_path(&server, &edited["watch"]);
    assert_ne!(fresh, listen);
    let note = |v: &Value| v["watch"]["note"].as_str().expect("a note").to_string();
    assert!(note(&page).starts_with("Run `command` now"), "{page}");
    assert!(note(&edited).starts_with("The user stopped an earlier listener here."), "{edited}");
    assert_eq!(edited["watch"]["after_stop"], true);
    assert!(page["watch"].get("after_stop").is_none(), "{page}");
    let accepted = c.get(&format!("{fresh}&timeout=1")).await.json();
    assert_ne!(accepted["disconnected"], true, "{accepted}");

    let gone = write(json!({"action": "delete", "page_id": id})).await;
    assert!(gone.get("watch").is_none(), "{gone}");
    c.get("/comment-streams/doc/no-such-page/listen?session=abc").await.assert_status(404);
    c.get(&format!("/comment-streams/doc/{id}/listen?agent=AI")).await.assert_status(422);
}

#[tokio::test]
async fn the_queue_and_the_waiting_lines_follow_what_happens_to_the_comments() {
    if !skip_unless_available("comment streams") {
        return;
    }
    let server = Server::start().await;
    let c = server.client();
    let project = project(&c).await;
    let mcp = server.mcp();
    let page = mcp
        .call_tool("docs_write", json!({"action": "create", "project_id": project, "title": "P", "markdown": "x"}))
        .await
        .json();
    let id = page["id"].as_str().expect("page id").to_string();
    let listen = listen_path(&server, &page["watch"]);
    c.get(&format!("{listen}&timeout=1")).await.assert_status(200);

    let edited = comment(&c, &id, "first draft").await;
    let removed = comment(&c, &id, "never mind").await;
    let sent = comment(&c, &id, "please do").await;
    assert_eq!(state(&c, &id).await["pending_count"], 3);
    let first = |thread: &str| {
        let (c, id, thread) = (server.client(), id.clone(), thread.to_string());
        async move {
            let all = c.get(&format!("/docs/pages/{id}/comments")).await.json();
            let thread = all["threads"].as_array().expect("threads").iter().find(|t| t["id"] == json!(thread)).cloned();
            thread.expect("the thread")["comments"][0]["id"].as_str().expect("comment id").to_string()
        }
    };
    let changed = first(&edited).await;
    c.patch(&format!("/docs/comments/{changed}"), json!({"body": "second draft"})).await.assert_status(200);
    c.delete(&format!("/docs/comments/{}", first(&removed).await)).await.assert_status(200);
    let queued = state(&c, &id).await;
    assert_eq!(queued["pending_count"], 2, "{queued}");
    assert_eq!(queued["pending"][0]["body"], "second draft");

    // sent, then the user resolves one thread: nothing waits for it any more
    c.post(&format!("/comment-streams/doc/{id}/flush"), json!({})).await.assert_status(200);
    let heard = c.get(&format!("{listen}&timeout=20")).await.json();
    assert_eq!(heard["events"].as_array().map(Vec::len), Some(2), "{heard}");
    assert_eq!(state(&c, &id).await["subscribers"][0]["status"], "working");
    for thread in [&edited, &sent] {
        mcp.call_tool("docs_write", json!({"action": "reply", "thread_id": thread, "body": "ok"})).await;
    }
    assert_eq!(state(&c, &id).await["subscribers"][0]["status"], "listening");

    // the page is deleted while the AI waits: the wait ends
    let waiting = {
        let (c, listen) = (server.client(), listen.clone());
        tokio::spawn(async move { c.get(&listen).await.json() })
    };
    wait_for_listener(&c, &id).await;
    mcp.call_tool("docs_write", json!({"action": "delete", "page_id": id})).await;
    let told = tokio::time::timeout(Duration::from_secs(20), waiting).await.expect("the wait ends").expect("listener");
    assert_eq!(told["do_not_reconnect"], true, "{told}");
    assert_eq!(told["disconnect_reason"], "gone");
    c.get(&format!("{listen}&timeout=1")).await.assert_status(404);
}

#[tokio::test]
async fn a_listener_that_dies_is_not_shown_and_loses_nothing() {
    if !skip_unless_available("comment streams") {
        return;
    }
    let server = Server::start().await;
    let c = server.client();
    let project = project(&c).await;
    let page = server
        .mcp()
        .call_tool("docs_write", json!({"action": "create", "project_id": project, "title": "P", "markdown": "x"}))
        .await
        .json();
    let id = page["id"].as_str().expect("page id").to_string();
    let listen = listen_path(&server, &page["watch"]);

    let mut curl = Command::new("curl")
        .args(["-s", "--noproxy", "*", &format!("{}{listen}", server.base_url())])
        .stdout(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .expect("curl");
    wait_for_listener(&c, &id).await;
    comment(&c, &id, "still here?").await;
    curl.kill().await.expect("kill curl");

    for _ in 0..200 {
        if state(&c, &id).await["subscribers"] == json!([]) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    let after = state(&c, &id).await;
    assert_eq!(after["subscribers"], json!([]), "{after}");
    assert_eq!(after["pending_count"], 1);
    assert!(after.get("epoch").is_none(), "nobody pressed the button: {after}");
}

#[cfg(unix)]
#[tokio::test]
async fn a_listening_ai_does_not_keep_the_app_from_stopping() {
    if !skip_unless_available("comment streams") {
        return;
    }
    let server = Server::start().await;
    let c = server.client();
    let project = project(&c).await;
    let page = server
        .mcp()
        .call_tool("docs_write", json!({"action": "create", "project_id": project, "title": "P", "markdown": "x"}))
        .await
        .json();
    let id = page["id"].as_str().expect("page id").to_string();
    let listen = listen_path(&server, &page["watch"]);
    let mut curl = Command::new("curl")
        .args(["-s", "--noproxy", "*", &format!("{}{listen}", server.base_url())])
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .expect("curl");
    wait_for_listener(&c, &id).await;

    let asked = Command::new("kill").args(["-TERM", &server.pid().to_string()]).status().await.expect("kill");
    assert!(asked.success());
    let done = tokio::time::timeout(Duration::from_secs(20), curl.wait()).await;
    assert!(done.expect("the listen call ends").expect("curl").success());
}

#[tokio::test]
async fn nothing_written_around_an_answer_from_stdio_is_lost() {
    if !skip_unless_available("comment streams") {
        return;
    }
    let server = Server::start().await;
    let c = server.client();
    let project = project(&c).await;
    let mut ai = Stdio1::start(&server).await;
    let page = ai.docs_write(json!({"action": "create", "project_id": project, "title": "P", "markdown": "x"})).await;
    let id = page["id"].as_str().expect("page id").to_string();
    let listen = listen_path(&server, &page["watch"]);

    // two comments in one thread before anyone listens: both are kept
    let thread = comment(&c, &id, "rewrite the intro").await;
    let reply = format!("/docs/comments/threads/{thread}/replies");
    c.post(&reply, json!({"body": "and add a date"})).await.assert_status(201);
    c.get(&format!("{listen}&timeout=1")).await.assert_status(200);
    assert_eq!(state(&c, &id).await["pending_count"], 2);
    c.post(&format!("/comment-streams/doc/{id}/flush"), json!({})).await.assert_status(200);
    let heard = c.get(&format!("{listen}&timeout=20")).await.json();
    assert_eq!(heard["events"].as_array().map(Vec::len), Some(2), "{heard}");

    // one more while the AI works: its reply to the first two does not answer it, not even when it resolves
    c.post(&reply, json!({"body": "in Vietnamese please"})).await.assert_status(201);
    ai.docs_write(json!({"action": "reply", "thread_id": thread, "body": "done"})).await;
    assert_eq!(state(&c, &id).await["pending_count"], 1);
    c.post(&format!("/comment-streams/doc/{id}/flush"), json!({})).await.assert_status(200);
    let heard = c.get(&format!("{listen}&timeout=20")).await.json();
    assert_eq!(heard["events"][0]["body"], "in Vietnamese please", "{heard}");
}

#[tokio::test]
async fn each_follow_up_waits_for_a_reply_written_after_it_was_handed_over() {
    if !skip_unless_available("comment streams") {
        return;
    }
    let server = Server::start().await;
    let c = server.client();
    let project = project(&c).await;
    let mut ai = Stdio1::start(&server).await;
    let page = ai.docs_write(json!({"action": "create", "project_id": project, "title": "P", "markdown": "x"})).await;
    let id = page["id"].as_str().expect("page id").to_string();
    let listen = listen_path(&server, &page["watch"]);
    let flush = format!("/comment-streams/doc/{id}/flush");
    let hear = || async {
        let got = c.get(&format!("{listen}&timeout=20")).await.json();
        got["events"][0]["body"].as_str().unwrap_or_default().to_string()
    };

    c.get(&format!("{listen}&timeout=1")).await.assert_status(200);
    let thread = comment(&c, &id, "first").await;
    let reply = format!("/docs/comments/threads/{thread}/replies");
    c.post(&flush, json!({})).await.assert_status(200);
    assert_eq!(hear().await, "first");

    c.post(&reply, json!({"body": "second"})).await.assert_status(201);
    ai.docs_write(json!({"action": "reply", "thread_id": thread, "body": "did the first"})).await;
    c.post(&flush, json!({})).await.assert_status(200);
    assert_eq!(hear().await, "second");
    // the earlier answer is newer than "second" was when it was written, and does not answer it
    assert_eq!(state(&c, &id).await["subscribers"][0]["status"], "working");

    c.post(&reply, json!({"body": "third"})).await.assert_status(201);
    ai.docs_write(json!({"action": "reply", "thread_id": thread, "body": "did the second"})).await;
    assert_eq!(state(&c, &id).await["pending_count"], 1);
    c.post(&flush, json!({})).await.assert_status(200);
    assert_eq!(hear().await, "third");
}

/// A board whose database and settings are in `home`, so that another can start where it stopped.
async fn board_in(home: &Path) -> Server {
    for folder in ["config", "data"] {
        std::fs::create_dir_all(home.join(folder)).expect("create folder");
    }
    let env = |name: &str, path: &str| (name.to_string(), home.join(path).to_string_lossy().into_owned());
    let env = vec![env("KANBAN_CONFIG_DIR", "config"), env("KANBAN_DB_PATH", "data/kanban.db")];
    Server::start_with(Options { env, fresh_db: true, ..Options::default() }).await
}

/// Stops the board with `signal` (`-TERM` as the desktop app does, `-KILL` as a crash does) and waits until it is gone.
async fn end(server: Server, signal: &str) {
    let pid = server.pid().to_string();
    assert!(Command::new("kill").args([signal, &pid]).status().await.expect("kill").success());
    for _ in 0..800 {
        let seen = Command::new("ps").args(["-o", "stat=", "-p", &pid]).output().await.expect("ps");
        let stat = String::from_utf8_lossy(&seen.stdout);
        if stat.trim().is_empty() || stat.trim().starts_with('Z') {
            server.stop().await;
            return;
        }
        tokio::time::sleep(Duration::from_millis(25)).await;
    }
    panic!("the board did not stop");
}

/// A page an AI wrote and listens to, with the path of its listen command.
async fn watched_page(server: &Server) -> (String, String) {
    let project = project(&server.client()).await;
    let page = server
        .mcp()
        .call_tool("docs_write", json!({"action": "create", "project_id": project, "title": "P", "markdown": "x"}))
        .await
        .json();
    let id = page["id"].as_str().expect("page id").to_string();
    (id, listen_path(server, &page["watch"]))
}

/// What a listen call that is already open gets when the queue is sent.
async fn send_to_listener(server: &Server, page: &str, listen: &str) -> Vec<String> {
    let c = server.client();
    let waiting = {
        let (c, listen) = (server.client(), format!("{listen}&timeout=20"));
        tokio::spawn(async move { c.get(&listen).await.json() })
    };
    wait_for_listener(&c, page).await;
    c.post(&format!("/comment-streams/doc/{page}/flush"), json!({})).await.assert_status(200);
    let heard = waiting.await.expect("listener");
    bodies(&heard["events"])
}

fn bodies(events: &Value) -> Vec<String> {
    events.as_array().expect("events").iter().map(|e| e["body"].as_str().expect("body").to_string()).collect()
}

async fn answer(server: &Server, thread: &str) {
    let reply = json!({"action": "reply", "thread_id": thread, "body": "done"});
    server.mcp().call_tool("docs_write", reply).await.json();
}

/// Waits until the file says that an AI was handed these threads: a board killed before that has lost it, and how
/// long the write takes depends on the machine.
#[cfg(unix)]
async fn handed_on_disk(home: &Path, threads: &[&str]) {
    let file = home.join("config/comment-queue.json");
    let end = tokio::time::Instant::now() + Duration::from_secs(30);
    loop {
        let text = tokio::fs::read_to_string(&file).await.unwrap_or_default();
        let saved: Value = serde_json::from_str(&text).unwrap_or_default();
        let targets: Vec<&Value> = saved["targets"].as_object().into_iter().flat_map(|t| t.values()).collect();
        let on = |id: &&str| targets.iter().any(|t| t["handed"].as_array().is_some_and(|h| h.contains(&json!(id))));
        if threads.iter().all(on) {
            return;
        }
        assert!(tokio::time::Instant::now() < end, "not saved: {text}");
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

/// Longer than the file takes to follow a change.
async fn saved() {
    tokio::time::sleep(Duration::from_millis(700)).await;
}

#[cfg(unix)]
#[tokio::test]
async fn a_follow_up_outlives_a_restart_although_the_ai_answered_after_it() {
    if !skip_unless_available("comment streams") {
        return;
    }
    let home = tempfile::tempdir().expect("temp dir");
    let server = board_in(home.path()).await;
    let c = server.client();
    let (id, listen) = watched_page(&server).await;
    c.get(&format!("{listen}&timeout=1")).await.assert_status(200);
    let thread = comment(&c, &id, "first").await;
    assert_eq!(send_to_listener(&server, &id, &listen).await, ["first"]);
    let reply = format!("/docs/comments/threads/{thread}/replies");
    c.post(&reply, json!({"body": "second"})).await.assert_status(201);
    answer(&server, &thread).await;
    end(server, "-TERM").await;

    let server = board_in(home.path()).await;
    let c = server.client();
    let now = state(&c, &id).await;
    assert_eq!(bodies(&now["pending"]), ["second"], "shown before any AI is back: {now}");
    let listen = listen.split('?').next().expect("path").to_string() + "?session=again";
    assert_eq!(send_to_listener(&server, &id, &listen).await, ["second"]);
    server.stop().await;
}

#[cfg(unix)]
#[tokio::test]
async fn what_an_ai_has_and_has_not_answered_outlives_a_crash() {
    if !skip_unless_available("comment streams") {
        return;
    }
    let home = tempfile::tempdir().expect("temp dir");
    let server = board_in(home.path()).await;
    let c = server.client();
    let (id, listen) = watched_page(&server).await;
    c.get(&format!("{listen}&timeout=1")).await.assert_status(200);
    let answered = comment(&c, &id, "answered").await;
    let open = comment(&c, &id, "read, not answered").await;
    assert_eq!(send_to_listener(&server, &id, &listen).await.len(), 2);
    handed_on_disk(home.path(), &[&answered, &open]).await;
    end(server, "-KILL").await;

    // the AI lived on: more is written, then it answers what it had
    let server = board_in(home.path()).await;
    let c = server.client();
    let reply = format!("/docs/comments/threads/{answered}/replies");
    c.post(&reply, json!({"body": "written after the restart"})).await.assert_status(201);
    answer(&server, &answered).await;
    let now = state(&c, &id).await;
    assert_eq!(bodies(&now["pending"]), ["read, not answered", "written after the restart"], "{now}");
    answer(&server, &open).await;
    assert_eq!(bodies(&state(&c, &id).await["pending"]), ["written after the restart"]);
    server.stop().await;
}

#[cfg(unix)]
#[tokio::test]
async fn a_damaged_queue_file_does_not_stop_the_board() {
    if !skip_unless_available("comment streams") {
        return;
    }
    let home = tempfile::tempdir().expect("temp dir");
    let config = home.path().join("config");
    std::fs::create_dir_all(&config).expect("create folder");
    std::fs::write(config.join("comment-queue.json"), "{not json").expect("write");
    let server = board_in(home.path()).await;
    let c = server.client();
    let (id, listen) = watched_page(&server).await;
    c.get(&format!("{listen}&timeout=1")).await.assert_status(200);
    comment(&c, &id, "still works").await;
    saved().await;
    assert_eq!(std::fs::read_to_string(config.join("comment-queue.json.bad")).expect("kept aside"), "{not json");
    let file = config.join("comment-queue.json");
    assert!(std::fs::read_to_string(&file).expect("written").contains("still works"));
    let mode = std::os::unix::fs::PermissionsExt::mode(&std::fs::metadata(&file).expect("metadata").permissions());
    assert_eq!(mode & 0o077, 0, "comment text is for its owner only");
    server.stop().await;
}

#[tokio::test]
async fn a_thread_that_is_reopened_gets_its_waiting_comment_back() {
    if !skip_unless_available("comment streams") {
        return;
    }
    let server = Server::start().await;
    let c = server.client();
    let (id, listen) = watched_page(&server).await;
    c.get(&format!("{listen}&timeout=1")).await.assert_status(200);
    let made = c
        .post(
            &format!("/docs/pages/{id}/comments"),
            json!({"kind": "inline", "body": "why x?", "anchor": {"quote": "x"}}),
        )
        .await;
    made.assert_status(201);
    let thread = made.json()["id"].as_str().expect("thread id").to_string();
    assert_eq!(state(&c, &id).await["pending_count"], 1);

    c.post(&format!("/docs/comments/threads/{thread}/resolve"), json!({})).await.assert_status(200);
    assert_eq!(state(&c, &id).await["pending_count"], 0);
    c.post(&format!("/docs/comments/threads/{thread}/reopen"), json!({})).await.assert_status(200);
    assert_eq!(bodies(&state(&c, &id).await["pending"]), ["why x?"]);

    // and one written while the AI worked, which stands before the AI's reply
    assert_eq!(send_to_listener(&server, &id, &listen).await, ["why x?"]);
    let reply = format!("/docs/comments/threads/{thread}/replies");
    c.post(&reply, json!({"body": "and y?"})).await.assert_status(201);
    answer(&server, &thread).await;
    assert_eq!(bodies(&state(&c, &id).await["pending"]), ["and y?"]);
    c.post(&format!("/docs/comments/threads/{thread}/resolve"), json!({})).await.assert_status(200);
    assert_eq!(state(&c, &id).await["pending_count"], 0);
    c.post(&format!("/docs/comments/threads/{thread}/reopen"), json!({})).await.assert_status(200);
    assert_eq!(bodies(&state(&c, &id).await["pending"]), ["and y?"]);
}

#[cfg(unix)]
#[tokio::test]
async fn the_users_stop_outlives_a_restart() {
    if !skip_unless_available("comment streams") {
        return;
    }
    let home = tempfile::tempdir().expect("temp dir");
    let server = board_in(home.path()).await;
    let c = server.client();
    let (id, listen) = watched_page(&server).await;
    c.get(&format!("{listen}&timeout=1")).await.assert_status(200);
    let sub = state(&c, &id).await["subscribers"][0]["id"].as_str().expect("subscriber").to_string();
    c.delete(&format!("/comment-streams/doc/{id}/subscribers/{sub}")).await.assert_status(200);
    end(server, "-TERM").await;

    let server = board_in(home.path()).await;
    let again = server.client().get(&format!("{listen}&timeout=1")).await.json();
    assert_eq!(again["do_not_reconnect"], true, "{again}");
    let edit = json!({"action": "settings", "page_id": id, "settings": {"icon": "📎"}});
    let edited = server.mcp().call_tool("docs_write", edit).await.json();
    assert_eq!(edited["watch"]["after_stop"], true, "{edited}");
    server.stop().await;
}
