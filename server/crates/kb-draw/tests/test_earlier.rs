//! Earlier versions of one frame, against a running server: bringing one back, the mark an AI change leaves over a
//! person's work, what the list leaves out, and who is refused.

mod common;

use std::path::{Path, PathBuf};

use common::{form, pid};
use serde_json::{Value, json};
use testkit::{Client, Server, skip_unless_available};

const SIGN_IN: &str = "<!doctype html><link rel=stylesheet href=style.css><h1>Welcome back</h1><button>Go</button>";
const STYLE: &str = "button{background:#e27a3f}";

struct Board {
    srv: Server,
    c: Client,
    pid: String,
    canvas: String,
    frames: PathBuf,
}

fn text(v: &Value) -> String {
    v.as_str().unwrap_or_else(|| panic!("a string, got {v}")).to_string()
}

fn folder(root: &Path, files: &[(&str, &str)]) {
    std::fs::create_dir_all(root).expect("folder");
    for (name, body) in files {
        std::fs::write(root.join(name), body).expect("file");
    }
}

impl Board {
    /// A server and a canvas the AI made with two frames, "Sign in" and "Phone" (whose page is `screen.html`).
    async fn start() -> Board {
        let srv = Server::start().await;
        let c = srv.client();
        let pid = pid(&c).await;
        let r = c
            .post("/canvases", json!({"owner_kind": "doc", "owner_id": "p", "project_id": pid, "start": "none"}))
            .await;
        r.assert_status(201);
        let canvas = text(&r.json()["id"]);
        let frames = srv.dir().join("frames");
        folder(&frames.join("signin"), &[("index.html", SIGN_IN), ("style.css", STYLE)]);
        std::fs::write(frames.join("signin").join("frame.json"), r#"{"name":"Sign in"}"#).expect("meta");
        folder(&frames.join("wrong"), &[("index.html", "<h1>Wrong password</h1>")]);
        let b = Board { srv, c, pid, canvas, frames };
        b.mcp("docs_write", json!({"action": "canvas_create", "canvas_id": b.canvas, "path": b.frames})).await;
        b
    }

    /// Another person of the project, who may edit its canvases.
    async fn colleague(&self, name: &str) -> Client {
        let r = self.c.post(&format!("/projects/{}/members", self.pid), json!({"name": name, "role": "member"})).await;
        r.assert_status(201);
        self.srv.client().header("X-Actor", name)
    }

    async fn mcp(&self, tool: &str, args: Value) -> Value {
        let out = self.srv.mcp().call_tool(tool, args).await;
        assert!(!out.is_error, "{}", out.text);
        out.json()
    }

    async fn canvas(&self) -> Value {
        self.c.get(&format!("/canvases/{}", self.canvas)).await.json()
    }

    async fn frame(&self, name: &str) -> Value {
        let canvas = self.canvas().await;
        canvas["doc"]["boards"]
            .as_array()
            .expect("boards")
            .iter()
            .find(|b| b["name"] == name)
            .unwrap_or_else(|| panic!("no frame {name}"))
            .clone()
    }

    fn url(&self, frame: &Value, tail: &str) -> String {
        format!("/canvases/{}/boards/{}/{tail}", self.canvas, text(&frame["id"]))
    }

    /// Every file of a frame as it is served now.
    async fn files(&self, frame: &Value) -> Vec<(String, String)> {
        let rev = frame["content"]["rev"].as_i64().expect("rev");
        let mut out = Vec::new();
        for f in frame["content"]["files"].as_array().expect("files") {
            let path = text(&f["path"]);
            let served = self.c.get(&self.url(frame, &format!("r/{rev}/{path}"))).await;
            served.assert_status(200);
            out.push((path, served.text()));
        }
        out
    }

    async fn hand_edit(&self, c: &Client, name: &str, html: &str) -> Value {
        let frame = self.frame(name).await;
        let entry = text(&frame["content"]["entry"]);
        let r = c
            .put(&self.url(&frame, "content"), json!({"files": [{"path": entry, "text": html}], "entry": entry}))
            .await;
        r.assert_status(200);
        r.json()["board"].clone()
    }

    async fn ai_update(&self, name: &str, html: &str) -> Value {
        let frame = self.frame(name).await;
        let from = self.srv.dir().join("update");
        let _ = std::fs::remove_dir_all(&from);
        folder(&from, &[(text(&frame["content"]["entry"]).as_str(), html)]);
        let args = json!({"action": "canvas_update", "canvas_id": self.canvas, "board_id": frame["id"], "path": from});
        self.mcp("docs_write", args).await;
        self.frame(name).await
    }

    async fn earlier(&self, frame: &Value) -> Vec<Value> {
        let r = self.c.get(&self.url(frame, "earlier")).await;
        r.assert_status(200);
        r.json()["entries"].as_array().expect("entries").clone()
    }

    async fn restore(&self, frame: &Value, rev: &Value) -> testkit::Resp {
        self.c.post(&self.url(frame, &format!("earlier/{rev}/restore")), json!({})).await
    }
}

fn kinds(entries: &[Value]) -> Vec<String> {
    entries.iter().map(|e| text(&e["kind"])).collect()
}

macro_rules! start {
    ($name:expr) => {{
        if !skip_unless_available($name) {
            return;
        }
        Board::start().await
    }};
}

#[tokio::test]
async fn test_bringing_back_restores_the_bytes_and_leaves_the_other_frames_alone() {
    let b = start!("test_bringing_back_restores_the_bytes_and_leaves_the_other_frames_alone");
    let made = b.frame("Sign in").await;
    let original = b.files(&made).await;
    let other = b.frame("wrong").await;
    assert_eq!(kinds(&b.earlier(&made).await), ["now"]);

    let edited = b.hand_edit(&b.c, "Sign in", "<h1>Mine</h1>").await;
    let by_hand = b.files(&edited).await;
    let list = b.earlier(&edited).await;
    assert_eq!(kinds(&list), ["now", "before_hand_edit"]);
    assert_eq!((list[1]["by"].as_str(), list[1]["ai"].as_bool()), (Some("user"), Some(true)));

    let r = b.restore(&edited, &list[1]["rev"]).await;
    r.assert_status(200);
    let back = b.frame("Sign in").await;
    assert_eq!(r.json()["board"], back);
    assert_eq!(b.files(&back).await, original);
    assert_eq!(
        (&back["x"], &back["y"], &back["w"], &back["name"]),
        (&made["x"], &made["y"], &made["w"], &made["name"])
    );
    assert!(back["content"]["rev"].as_i64() > edited["content"]["rev"].as_i64(), "a new save");
    assert_eq!(b.frame("wrong").await, other);

    // nothing left the list, and what was there a moment ago can be picked (Undo)
    let list = b.earlier(&back).await;
    assert_eq!(list[0]["why"], json!("bring_back"));
    let undo = list.iter().find(|e| e["rev"] == edited["content"]["rev"]).expect("the hand edit is listed");
    b.restore(&back, &undo["rev"]).await.assert_status(200);
    let again = b.frame("Sign in").await;
    assert_eq!(b.files(&again).await, by_hand);
    assert_eq!(b.frame("wrong").await, other);

    // the first bring back was a copy of a listed row, so it is not listed twice; Undo can still ask for it
    let list = b.earlier(&again).await;
    assert!(list.iter().all(|e| e["rev"] != back["content"]["rev"]), "{list:?}");
    b.restore(&again, &back["content"]["rev"]).await.assert_status(200);
    assert_eq!(b.files(&b.frame("Sign in").await).await, original);
}

#[tokio::test]
async fn test_an_ai_change_over_a_hand_edit_is_marked_and_the_hand_edit_comes_back() {
    let b = start!("test_an_ai_change_over_a_hand_edit_is_marked_and_the_hand_edit_comes_back");
    let read = |canvas: Value| canvas["boards"].as_array().expect("boards").clone();
    let args = json!({"action": "canvas", "canvas_id": b.canvas});
    let boards = read(b.mcp("docs_read", args.clone()).await);
    assert!(boards.iter().all(|x| x.get("edited_by_person").is_none()), "{boards:?}");

    let mai = b.colleague("Hoa Mai").await;
    let edited = b.hand_edit(&mai, "Sign in", "<h1>Mai's</h1>").await;
    let by_hand = b.files(&edited).await;
    let boards = read(b.mcp("docs_read", args.clone()).await);
    let told: Vec<&Value> = boards.iter().filter_map(|x| x.get("edited_by_person")).collect();
    assert_eq!(told, [&json!("Hoa Mai")]);

    let changed = b.ai_update("Sign in", "<h1>AI again</h1>").await;
    assert_eq!(changed["ai_changed"], json!({"before_rev": edited["content"]["rev"]}));
    // a second AI change keeps pointing at the person's version
    let changed = b.ai_update("Sign in", "<h1>AI twice</h1>").await;
    assert_eq!(changed["ai_changed"], json!({"before_rev": edited["content"]["rev"]}));
    let boards = read(b.mcp("docs_read", args).await);
    assert!(boards.iter().all(|x| x.get("edited_by_person").is_none()));
    assert_eq!(b.frame("wrong").await.get("ai_changed"), None);

    b.restore(&changed, &changed["ai_changed"]["before_rev"]).await.assert_status(200);
    let back = b.frame("Sign in").await;
    assert_eq!(b.files(&back).await, by_hand);
    assert_eq!((back.get("ai_changed"), back.get("ai_saved_by")), (None, None));
}

#[tokio::test]
async fn test_an_ai_that_made_a_frame_and_updates_it_leaves_no_mark() {
    let b = start!("test_an_ai_that_made_a_frame_and_updates_it_leaves_no_mark");
    assert_eq!(b.frame("Sign in").await["ai_saved_by"], json!("AI"));
    let changed = b.ai_update("Sign in", "<h1>Second</h1>").await;
    assert_eq!((changed.get("ai_changed"), &changed["ai_saved_by"]), (None, &json!("AI")));
    // moving and renaming are not saves of the frame
    let canvas = b.canvas().await;
    let item = json!({"id": changed["id"], "rev": changed["rev"], "name": "Login", "x": 900});
    let r =
        b.c.patch(&format!("/canvases/{}", b.canvas), json!({"base_rev": canvas["rev"], "upsert": {"boards": [item]}}))
            .await;
    r.assert_status(200);
    assert_eq!(b.ai_update("Login", "<h1>Third</h1>").await.get("ai_changed"), None);
}

#[tokio::test]
async fn test_dismissing_the_mark_keeps_the_ai_content_and_a_person_s_save_clears_it() {
    let b = start!("test_dismissing_the_mark_keeps_the_ai_content_and_a_person_s_save_clears_it");
    b.hand_edit(&b.c, "Sign in", "<h1>Mine</h1>").await;
    let changed = b.ai_update("Sign in", "<h1>AI</h1>").await;
    let r = b.c.delete(&b.url(&changed, "ai-notice")).await;
    r.assert_status(200);
    let now = b.frame("Sign in").await;
    assert_eq!((now.get("ai_changed"), &now["content"], &now["rev"]), (None, &changed["content"], &changed["rev"]));
    b.c.delete(&b.url(&changed, "ai-notice")).await.assert_status(200);

    b.hand_edit(&b.c, "Sign in", "<h1>Mine again</h1>").await;
    b.ai_update("Sign in", "<h1>AI</h1>").await;
    let saved = b.hand_edit(&b.c, "Sign in", "<h1>Mine once more</h1>").await;
    assert_eq!((saved.get("ai_changed"), saved.get("ai_saved_by")), (None, None));
}

#[tokio::test]
async fn test_a_frame_whose_page_is_not_index_html_comes_back_with_its_page() {
    let b = start!("test_a_frame_whose_page_is_not_index_html_comes_back_with_its_page");
    let files =
        vec![("files".to_string(), "screen.html".to_string(), "text/html".to_string(), b"<h1>Phone</h1>".to_vec())];
    let r = form(
        &b.srv,
        "POST",
        &format!("/canvases/{}/boards", b.canvas),
        &[("kind", "html"), ("name", "Phone")],
        files,
        &[],
    )
    .await;
    assert_eq!(r.status, 201, "{}", r.text());
    let phone = b.frame("Phone").await;
    let body = json!({"files": [{"path": "index.html", "text": "<h1>New page</h1>"}], "entry": "index.html"});
    b.c.put(&b.url(&phone, "content"), body).await.assert_status(200);
    let list = b.earlier(&phone).await;
    assert_eq!((list[0]["entry"].as_str(), list[1]["entry"].as_str()), (Some("index.html"), Some("screen.html")));
    b.restore(&phone, &list[1]["rev"]).await.assert_status(200);
    assert_eq!(b.frame("Phone").await["content"]["entry"], json!("screen.html"));
}

#[tokio::test]
async fn test_what_a_failed_save_left_is_not_listed_and_refusals_change_nothing() {
    let b = start!("test_what_a_failed_save_left_is_not_listed_and_refusals_change_nothing");
    let edited = b.hand_edit(&b.c, "Sign in", "<h1>Mine</h1>").await;
    let list = b.earlier(&edited).await;
    let old = list[1]["rev"].clone();

    // a folder a save left half way, numbered as the next save would be, and an empty one
    let next = edited["content"]["rev"].as_i64().expect("rev") + 1;
    let dir = b.srv.uploads_dir().join("canvases").join(&b.canvas).join("boards").join(text(&edited["id"]));
    folder(&dir.join(format!("r{next}")), &[("index.html", "<h1>half</h1>")]);
    std::fs::create_dir_all(dir.join(format!("r{}", next + 1))).expect("empty folder");
    assert_eq!(b.earlier(&edited).await, list);
    let r = b.restore(&edited, &json!(next)).await;
    r.assert_status(404);
    assert_eq!(r.json()["detail"]["code"], json!("version_not_found"));

    // a stale expectation, then somebody else editing
    let url = b.url(&edited, &format!("earlier/{old}/restore"));
    let r = b.c.post(&url, json!({"base_content_rev": 1})).await;
    r.assert_status(409);
    let mai = b.colleague("Hoa Mai").await;
    mai.post(&b.url(&edited, "lock"), json!({})).await.assert_status(200);
    let r = b.restore(&edited, &old).await;
    r.assert_status(423);
    assert_eq!(r.json()["detail"]["code"], json!("board_locked"));
    assert_eq!(b.frame("Sign in").await["content"], edited["content"]);
    mai.delete(&b.url(&edited, "lock")).await.assert_status(200);

    // a viewer reads the list and changes nothing
    b.c.post(&format!("/projects/{}/members", b.pid), json!({"name": "Vy", "role": "viewer"})).await.assert_status(201);
    let vy = b.srv.client().header("X-Actor", "Vy");
    vy.get(&b.url(&edited, "earlier")).await.assert_status(200);
    vy.post(&url, json!({})).await.assert_status(403);
    vy.delete(&b.url(&edited, "ai-notice")).await.assert_status(403);

    // the same expectation as what the frame shows, then the frame is deleted
    let r = b.c.post(&url, json!({"base_content_rev": edited["content"]["rev"]})).await;
    r.assert_status(200);
    let canvas = b.canvas().await;
    let r =
        b.c.patch(&format!("/canvases/{}", b.canvas), json!({"base_rev": canvas["rev"], "remove": [edited["id"]]}))
            .await;
    r.assert_status(200);
    let r = b.c.get(&b.url(&edited, "earlier")).await;
    r.assert_status(404);
    assert_eq!(r.json()["detail"]["code"], json!("board_not_found"));
    b.restore(&edited, &old).await.assert_status(404);
}

/// Turn a frame into one saved before the records existed: no record beside its folders and no AI mark on it.
fn as_saved_before_records(b: &Board, frame: &Value) {
    let canvas = b.srv.uploads_dir().join("canvases").join(&b.canvas);
    for entry in std::fs::read_dir(canvas.join("boards").join(text(&frame["id"]))).expect("revisions") {
        let path = entry.expect("entry").path();
        if path.is_file() {
            std::fs::remove_file(path).expect("record");
        }
    }
    let file = canvas.join("canvas.json");
    let mut doc: Value = serde_json::from_slice(&std::fs::read(&file).expect("canvas file")).expect("json");
    for board in doc["boards"].as_array_mut().expect("boards") {
        if board["id"] == frame["id"] {
            board.as_object_mut().expect("board").remove("ai_saved_by");
        }
    }
    std::fs::write(file, serde_json::to_vec(&doc).expect("json")).expect("canvas file");
}

#[tokio::test]
async fn test_a_frame_an_ai_made_before_the_records_is_still_the_ai_s_when_it_updates_it() {
    let b = start!("test_a_frame_an_ai_made_before_the_records_is_still_the_ai_s_when_it_updates_it");
    as_saved_before_records(&b, &b.frame("Sign in").await);

    let updated = b.ai_update("Sign in", "<h1>Newer</h1>").await;
    assert_eq!(updated["ai_changed"], Value::Null);
    let list = b.earlier(&updated).await;
    assert_eq!(kinds(&list), ["now", "added"]);
    assert_eq!(list[1]["ai"], json!(true));
}

#[tokio::test]
async fn test_a_hand_edit_stays_listed_after_bringing_back_and_editing_again() {
    let b = start!("test_a_hand_edit_stays_listed_after_bringing_back_and_editing_again");
    let mine = b.hand_edit(&b.c, "Sign in", "<h1>My work</h1>").await;
    let list = b.earlier(&mine).await;
    b.restore(&mine, &list[1]["rev"]).await.assert_status(200);
    let again = b.hand_edit(&b.c, "Sign in", "<h1>One more</h1>").await;

    let list = b.earlier(&again).await;
    assert!(list.iter().any(|e| e["rev"] == mine["content"]["rev"]), "{list:?}");
    b.restore(&again, &mine["content"]["rev"]).await.assert_status(200);
    assert_eq!(b.files(&b.frame("Sign in").await).await[0].1, "<h1>My work</h1>");
}

#[tokio::test]
async fn test_what_an_ai_replaced_after_a_history_restore_is_listed_and_only_that_mark_is_dismissed() {
    let b = start!("test_what_an_ai_replaced_after_a_history_restore_is_listed_and_only_that_mark_is_dismissed");
    let first = b.hand_edit(&b.c, "Sign in", "<h1>A</h1>").await;
    let versions = format!("/canvases/{}/versions", b.canvas);
    let kept = b.c.post(&versions, json!({"name": "with A"})).await;
    kept.assert_status(201);
    b.hand_edit(&b.c, "Sign in", "<h1>B</h1>").await;
    let restore = format!("{versions}/{}/restore", kept.json()["version"]);
    b.c.post(&restore, json!({"base_rev": b.canvas().await["rev"]})).await.assert_status(200);

    let updated = b.ai_update("Sign in", "<h1>AI</h1>").await;
    assert_eq!(updated["ai_changed"]["before_rev"], first["content"]["rev"]);
    let list = b.earlier(&updated).await;
    assert!(list.iter().any(|e| e["rev"] == first["content"]["rev"]), "{list:?}");

    // a mark the person has not seen stays
    let stale = b.url(&updated, "ai-notice?before_rev=1");
    b.c.delete(&stale).await.assert_status(200);
    assert_eq!(b.frame("Sign in").await["ai_changed"], updated["ai_changed"]);
    let seen = b.url(&updated, &format!("ai-notice?before_rev={}", first["content"]["rev"]));
    b.c.delete(&seen).await.assert_status(200);
    assert_eq!(b.frame("Sign in").await["ai_changed"], Value::Null);
}
