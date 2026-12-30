//! The `watch` field of a `docs_write` answer: the command an AI runs in the background to hear the comments people
//! leave on the page or canvas it has just changed.
//!
//! The board cannot subscribe an AI by itself: it only receives comments while it has a call open. So every change an
//! outside AI makes comes back with that call, ready to run.

use std::sync::OnceLock;
use std::time::Duration;

use kb_db::entities::{docs_comment, docs_comment_thread};
use kb_db::sea_orm::EntityTrait;
use serde_json::{Map, Value, json};

use crate::common::arg_text;

/// Actions after which there is nothing left to listen to.
const REMOVES_THE_TARGET: [&str; 2] = ["delete", "canvas_delete"];

/// The page of the thread or comment a `docs_write` call names, when it names one. Read before the call runs: a comment
/// that is deleted says nothing afterwards.
pub(crate) async fn page_of_comment_call(args: &Map<String, Value>) -> Option<String> {
    Change::before(args).await.page_of_comment
}

/// What a call was about, read from its arguments before it runs.
pub struct Change {
    action: String,
    args: Map<String, Value>,
    /// The page of the thread or comment the call names: a Docs comment answers with its thread, which does not say
    /// which page it is on, and a deleted comment says nothing afterwards.
    page_of_comment: Option<String>,
}

impl Change {
    /// Notes what `args` of a `docs_write` call name.
    pub async fn before(args: &Map<String, Value>) -> Self {
        let action = arg_text(args, "action");
        // a batch names one thread per item
        let named = |key: &str| {
            text(args.get(key)).or_else(|| text(args.get("items").and_then(|i| i.get(0)).and_then(|i| i.get(key))))
        };
        let thread_id = match action.as_str() {
            "reply" | "resolve" | "reopen" => named("thread_id"),
            "edit_comment" | "delete_comment" => match named("comment_id") {
                Some(comment_id) => thread_of(&comment_id).await,
                None => None,
            },
            _ => None,
        };
        let page_of_comment = match thread_id {
            Some(thread_id) => page_of(&thread_id).await,
            None => None,
        };
        Self { action, args: args.clone(), page_of_comment }
    }

    /// Adds `watch` to the answer of the call, when an outside AI changed something a person can comment on, nobody
    /// is listening there and the board is running.
    pub async fn attach(&self, result: &mut Value) {
        // a run the board started hears comments through the board
        if kb_ai::guard::current().is_some() || !result.is_object() {
            return;
        }
        let Some((kind, id)) = self.target(result) else {
            return;
        };
        let Some(board) =
            std::env::var("KANBAN_BOARD_URL").ok().filter(|u| !u.is_empty()).or_else(kb_base::config::live_url)
        else {
            return;
        };
        let Some(state) = stream_state(&board, kind, &id).await else {
            return;
        };
        let listening = state["subscribers"].as_array().is_some_and(|s| s.iter().any(|s| s["waiting"] == json!(true)));
        if listening || state["missing"] == json!(true) {
            return;
        }
        if let Some(answer) = result.as_object_mut() {
            answer.insert("watch".into(), watch(&board, kind, &id, state["epoch"].as_u64().unwrap_or(0)));
        }
    }

    /// The page or canvas the call changed.
    fn target(&self, result: &Value) -> Option<(&'static str, String)> {
        let action = self.action.as_str();
        if REMOVES_THE_TARGET.contains(&action) {
            return None;
        }
        // a batch answers with one result per item
        let first = result.pointer("/results/0/result").unwrap_or(&Value::Null);
        let either =
            |key: &str| text(result.get(key)).or_else(|| text(self.args.get(key))).or_else(|| text(first.get(key)));
        if action.starts_with("canvas_") {
            let canvas = either("canvas_id").or_else(|| text(result.get("id")));
            return canvas.map(|id| ("canvas", id));
        }
        if action.starts_with("diagram_") || action.starts_with("sketch_") {
            return either("owner_id").filter(|_| either("owner_kind").as_deref() == Some("doc")).map(|id| ("doc", id));
        }
        let new_page = match action {
            "create" | "duplicate" => text(result.get("id")),
            "import" => text(result.pointer("/created/0/page_id")),
            _ => None,
        };
        new_page.or_else(|| either("page_id")).or_else(|| self.page_of_comment.clone()).map(|id| ("doc", id))
    }
}

fn text(value: Option<&Value>) -> Option<String> {
    value.and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string)
}

async fn thread_of(comment_id: &str) -> Option<String> {
    let session = kb_db::session();
    Some(docs_comment::Entity::find_by_id(comment_id).one(&session).await.ok()??.thread_id)
}

async fn page_of(thread_id: &str) -> Option<String> {
    let session = kb_db::session();
    Some(docs_comment_thread::Entity::find_by_id(thread_id).one(&session).await.ok()??.page_id)
}

/// The target's comment stream, or `None` when the board at `board` does not answer (it is closed).
async fn stream_state(board: &str, kind: &str, id: &str) -> Option<Value> {
    let client = reqwest::Client::builder().no_proxy().timeout(Duration::from_secs(1)).build().ok()?;
    let answer = client.get(format!("{board}/comment-streams/{kind}/{id}")).send().await.ok()?;
    if !answer.status().is_success() {
        return None;
    }
    serde_json::from_str(&answer.text().await.ok()?).ok()
}

/// The session this process listens under. It changes after the user disconnected an AI from the target (`epoch`), so
/// the next change asks again while the listener that was disconnected stays refused.
fn session_id(epoch: u64) -> String {
    static PROCESS: OnceLock<String> = OnceLock::new();
    let process = PROCESS.get_or_init(|| kb_base::time::uuid4_hex().chars().take(10).collect());
    if epoch == 0 { process.clone() } else { format!("{process}-{epoch}") }
}

fn watch(board: &str, kind: &str, id: &str, epoch: u64) -> Value {
    let session = session_id(epoch);
    let reply = if kind == "canvas" {
        "docs_write(action='canvas_comment', canvas_id, thread_id, body)"
    } else {
        "docs_write(action='reply', thread_id, body)"
    };
    // a session that starts again after the user's × must not undo it by itself
    let start = if epoch == 0 {
        "Run `command` now"
    } else {
        "The user stopped an earlier listener here. Only if this change is for a request the user made after that \
         (not while you finish earlier comments), run `command` now"
    };
    let mut out = json!({
        "kind": kind,
        "id": id,
        "session": session,
        // -sS: a failure says why; --noproxy: a proxy in the shell must not be asked for this computer
        "command": format!("curl -sS --noproxy 127.0.0.1,localhost \"{board}/comment-streams/{kind}/{id}/listen?agent=AI&session={session}\""),
        "note": format!(
            "{start} in the background with your longest timeout (agent= is your name, one word; curl.exe in \
             PowerShell) and carry on: it returns when the user sends comments. Reply to every thread_id with \
             {reply}, then run it again. If it says do_not_reconnect or closed, or ends with no answer, do not run \
             this command again: comments are kept."
        ),
    });
    // for a client that writes its own note from the fields, such as `kanban-kit kb`
    if epoch > 0 {
        out["after_stop"] = json!(true);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn change(args: Value) -> Change {
        let args = args.as_object().cloned().unwrap_or_default();
        Change { action: arg_text(&args, "action"), args, page_of_comment: None }
    }

    #[test]
    fn each_kind_of_change_names_its_page_or_canvas() {
        let target = |args: Value, result: Value| change(args).target(&result);
        let doc = |id: &str| Some(("doc", id.to_string()));
        let canvas = |id: &str| Some(("canvas", id.to_string()));

        assert_eq!(target(json!({"action": "create"}), json!({"id": "p1"})), doc("p1"));
        assert_eq!(target(json!({"action": "duplicate", "page_id": "p1"}), json!({"id": "p2"})), doc("p2"));
        for action in ["update", "edit", "settings", "move", "restore", "restore_version", "comment", "tickets"] {
            assert_eq!(target(json!({"action": action, "page_id": "p1"}), json!({"id": "x"})), doc("p1"), "{action}");
        }
        // a comment call answers with the thread, so the page is the one looked up before the call
        for action in ["reply", "resolve", "reopen", "edit_comment", "delete_comment"] {
            let mut about = change(json!({"action": action}));
            about.page_of_comment = Some("p9".to_string());
            assert_eq!(about.target(&json!({"id": "th"})), doc("p9"), "{action}");
        }
        assert_eq!(target(json!({"action": "import"}), json!({"created": [{"page_id": "p3"}]})), doc("p3"));
        let diagram = json!({"action": "diagram_create", "owner_kind": "doc", "owner_id": "p1"});
        assert_eq!(target(diagram, json!({"id": "dg"})), doc("p1"));
        assert_eq!(target(json!({"action": "sketch_save"}), json!({"id": "sk"})), None);

        assert_eq!(target(json!({"action": "canvas_create"}), json!({"id": "cv_1"})), canvas("cv_1"));
        for action in ["canvas_update", "canvas_comment", "canvas_design_system", "canvas_restore"] {
            let got = target(json!({"action": action, "canvas_id": "cv_2"}), json!({"id": "x"}));
            assert_eq!(got, canvas("cv_2"), "{action}");
        }
        for action in ["delete", "canvas_delete"] {
            assert_eq!(target(json!({"action": action, "page_id": "p1", "canvas_id": "cv"}), json!({})), None);
        }
    }

    #[test]
    fn a_disconnect_changes_the_session() {
        assert_eq!(session_id(0), session_id(0));
        assert_ne!(session_id(0), session_id(1));
        let shown = watch("http://127.0.0.1:1", "doc", "p1", 0);
        let command = shown["command"].as_str().expect("command");
        assert!(command.contains("/comment-streams/doc/p1/listen?agent=AI&session="), "{command}");
    }
}
