//! "Recently deleted" (frames and page tabs come back with what left with them), and the two ways of not losing work:
//! a second save from an older content revision is refused, and restoring a version keeps the canvas as it was first.

mod common;

use common::{form, member, pid, raw_get};
use serde_json::{Value, json};
use testkit::{Client, Server, skip_unless_available};

const PAGE: &str = "<!doctype html><html><body><h1>Sign in</h1></body></html>";

fn s(v: &Value) -> String {
    v.as_str().unwrap_or_else(|| panic!("a string, got {v}")).to_string()
}

/// A canvas in a project of its own, so that another member can be added to it.
async fn canvas_in(c: &Client, project: Option<&str>) -> String {
    let mut body = json!({"owner_kind": "doc", "owner_id": "page-1", "title": "Flow"});
    if let Some(project) = project {
        body["project_id"] = json!(project);
    }
    let r = c.post("/canvases", body).await;
    r.assert_status(201);
    s(&r.json()["id"])
}

async fn canvas(c: &Client) -> String {
    canvas_in(c, None).await
}

async fn frame(srv: &Server, cid: &str, name: &str) -> String {
    let files = vec![("files".into(), "index.html".into(), "text/html".into(), PAGE.as_bytes().to_vec())];
    let r =
        form(srv, "POST", &format!("/canvases/{cid}/boards"), &[("kind", "html"), ("name", name)], files, &[]).await;
    assert_eq!(r.status, 201, "{}", r.text());
    s(&r.json()["board"]["id"])
}

async fn read(c: &Client, cid: &str) -> Value {
    c.get(&format!("/canvases/{cid}")).await.json()
}

async fn deleted(c: &Client, cid: &str) -> Vec<Value> {
    c.get(&format!("/canvases/{cid}/deleted")).await.json().as_array().expect("a list").clone()
}

async fn patch(c: &Client, cid: &str, extra: Value) -> Value {
    let mut body = json!({"base_rev": read(c, cid).await["rev"]});
    for (k, v) in extra.as_object().expect("an object") {
        body[k] = v.clone();
    }
    let r = c.patch(&format!("/canvases/{cid}"), body).await;
    r.assert_status(200);
    r.json()
}

fn named<'a>(doc: &'a Value, list: &str, id: &str) -> Option<&'a Value> {
    doc["doc"][list].as_array().expect("a list").iter().find(|i| i["id"] == id)
}

#[tokio::test]
async fn test_a_deleted_frame_is_listed_hidden_from_reads_and_comes_back_with_its_arrows_and_comments() {
    if !skip_unless_available(
        "test_a_deleted_frame_is_listed_hidden_from_reads_and_comes_back_with_its_arrows_and_comments",
    ) {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let (a, b) = (frame(&srv, &cid, "Sign in").await, frame(&srv, &cid, "Wrong password").await);
    let saved = patch(&c, &cid, json!({"upsert": {"arrows": [{"from": a, "to": b}]}})).await;
    let arrow = s(&saved["doc"]["arrows"][0]["id"]);
    c.post(&format!("/canvases/{cid}/threads"), json!({"board_id": b, "body": "too red"})).await.assert_status(201);

    let out = patch(&c, &cid, json!({"remove": [b, arrow]})).await;
    assert!(out["doc"].get("deleted").is_none(), "a save must not send the list back");
    let now = read(&c, &cid).await;
    assert!(now["doc"].get("deleted").is_none() && named(&now, "boards", &b).is_none());
    let list = deleted(&c, &cid).await;
    assert_eq!(list.len(), 1);
    assert_eq!(
        (list[0]["kind"].clone(), list[0]["name"].clone(), list[0]["by"].clone()),
        (json!("board"), json!("Wrong password"), json!("user"))
    );
    let zip = raw_get(&srv, &format!("/canvases/{cid}/download"), &[]).await;
    let mut z = zip::ZipArchive::new(std::io::Cursor::new(zip.body.clone())).expect("a zip");
    let text = std::io::read_to_string(z.by_name("canvas.json").expect("canvas.json")).expect("text");
    assert!(!text.contains("deleted") && !text.contains("Wrong password"), "{text}");

    let r = c.post(&format!("/canvases/{cid}/deleted/{}/restore", s(&list[0]["id"])), json!({})).await;
    r.assert_status(200);
    let now = read(&c, &cid).await;
    let back = named(&now, "boards", &b).expect("the frame is back");
    assert_eq!(back["content"]["entry"], "index.html");
    assert!(named(&now, "arrows", &arrow).is_some());
    assert_eq!(c.get(&format!("/canvases/{cid}/threads")).await.json()[0]["board_id"], json!(b));
    assert!(deleted(&c, &cid).await.is_empty());
    let again = c.post(&format!("/canvases/{cid}/deleted/{}/restore", s(&list[0]["id"])), json!({})).await;
    again.assert_status(404);
}

#[tokio::test]
async fn test_naming_a_deleted_frame_again_brings_its_content_back() {
    if !skip_unless_available("test_naming_a_deleted_frame_again_brings_its_content_back") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let a = frame(&srv, &cid, "Sign in").await;
    let before = named(&read(&c, &cid).await, "boards", &a).expect("there").clone();
    patch(&c, &cid, json!({"remove": [a]})).await;

    let mut again = before.clone();
    again.as_object_mut().expect("a frame").remove("rev");
    let out = patch(&c, &cid, json!({"upsert": {"boards": [again]}})).await;
    let back = out["doc"]["boards"].as_array().expect("frames").iter().find(|x| x["id"] == json!(a)).expect("back");
    assert_eq!(back["content"], before["content"]);
    assert!(deleted(&c, &cid).await.is_empty());

    // a stale copy that still carries its revision is a conflict, not a silent revival
    patch(&c, &cid, json!({"remove": [a]})).await;
    let r = c.patch(&format!("/canvases/{cid}"), json!({"base_rev": 1, "upsert": {"boards": [before]}})).await;
    r.assert_status(409);
}

#[tokio::test]
async fn test_a_deleted_page_comes_back_with_its_frames_notes_and_labels() {
    if !skip_unless_available("test_a_deleted_page_comes_back_with_its_frames_notes_and_labels") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let saved = patch(&c, &cid, json!({"upsert": {"pages": [{"name": "Reset"}]}})).await;
    let page = s(&saved["doc"]["pages"][1]["id"]);
    let r = form(&srv, "POST", &format!("/canvases/{cid}/boards"), &[("kind", "empty"), ("page", &page)], vec![], &[])
        .await;
    let board = s(&r.json()["board"]["id"]);
    patch(
        &c,
        &cid,
        json!({"upsert": {"notes": [{"text": "n", "page": page}], "labels": [{"text": "l", "page": page}]}}),
    )
    .await;

    patch(&c, &cid, json!({"remove": [page]})).await;
    let list = deleted(&c, &cid).await;
    assert_eq!((list.len(), list[0]["kind"].clone(), list[0]["frames"].clone()), (1, json!("page"), json!(1)));
    // the frames that left with the page are named, so that a link to one can say what happened to it
    assert_eq!(list[0]["inside"].as_array().map(Vec::len), Some(1));
    assert_eq!(list[0]["inside"][0]["id"], json!(board));
    c.post(&format!("/canvases/{cid}/deleted/{}/restore", s(&list[0]["id"])), json!({})).await.assert_status(200);
    let now = read(&c, &cid).await;
    assert!(named(&now, "pages", &page).is_some() && named(&now, "boards", &board).is_some());
    assert_eq!(now["doc"]["notes"][0]["page"], json!(page));
    assert_eq!(now["doc"]["labels"][0]["page"], json!(page));
}

#[tokio::test]
async fn test_a_frame_whose_page_was_deleted_later_brings_the_page_back() {
    if !skip_unless_available("test_a_frame_whose_page_was_deleted_later_brings_the_page_back") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let saved = patch(&c, &cid, json!({"upsert": {"pages": [{"name": "Reset"}]}})).await;
    let page = s(&saved["doc"]["pages"][1]["id"]);
    let r = form(&srv, "POST", &format!("/canvases/{cid}/boards"), &[("kind", "empty"), ("page", &page)], vec![], &[])
        .await;
    let board = s(&r.json()["board"]["id"]);
    patch(&c, &cid, json!({"remove": [board]})).await;
    patch(&c, &cid, json!({"remove": [page]})).await;

    let entry = deleted(&c, &cid).await.into_iter().find(|e| e["kind"] == "board").expect("the frame");
    c.post(&format!("/canvases/{cid}/deleted/{}/restore", s(&entry["id"])), json!({})).await.assert_status(200);
    let now = read(&c, &cid).await;
    assert!(named(&now, "pages", &page).is_some() && named(&now, "boards", &board).is_some());
    assert!(deleted(&c, &cid).await.is_empty());
}

#[tokio::test]
async fn test_two_sessions_of_one_person_the_second_content_save_is_refused() {
    if !skip_unless_available("test_two_sessions_of_one_person_the_second_content_save_is_refused") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let a = frame(&srv, &cid, "Sign in").await;
    let base = named(&read(&c, &cid).await, "boards", &a).expect("there")["content"]["rev"].clone();
    let path = format!("/canvases/{cid}/boards/{a}");
    // both tabs get the lock: it is the same person
    c.post(&format!("{path}/lock"), json!({})).await.assert_status(200);
    c.post(&format!("{path}/lock"), json!({})).await.assert_status(200);
    let body = |text: &str| json!({"files": [{"path": "index.html", "text": text}], "base_content_rev": base});
    c.put(&format!("{path}/content"), body("<p>one</p>")).await.assert_status(200);
    let second = c.put(&format!("{path}/content"), body("<p>two</p>")).await;
    second.assert_status(409);
    assert_eq!(second.json()["detail"]["code"], "board_conflict");
    assert_eq!(second.json()["detail"]["latest_author"], "user");
    assert!(c.get(&format!("{path}/source")).await.json().to_string().contains("one"));
}

#[tokio::test]
async fn test_restoring_a_version_keeps_the_canvas_as_it_was_and_lets_go_of_your_own_lock() {
    if !skip_unless_available("test_restoring_a_version_keeps_the_canvas_as_it_was_and_lets_go_of_your_own_lock") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let project = pid(&c).await;
    member(&c, &project, "An", "member").await;
    member(&c, &project, "Design AI", "member").await;
    let cid = canvas_in(&c, Some(&project)).await;
    let a = frame(&srv, &cid, "Sign in").await;
    let gone = frame(&srv, &cid, "Old").await;
    patch(&c, &cid, json!({"remove": [gone]})).await;
    let versions = c.get(&format!("/canvases/{cid}/versions")).await.json();
    let first = versions.as_array().expect("versions").last().expect("created").clone();
    let lock = format!("/canvases/{cid}/boards/{a}/lock");

    // somebody else holds a frame: nothing changes
    c.post(&format!("/canvases/{cid}/threads"), json!({"body": "x"})).await.assert_status(201);
    let other = srv.client().header("X-Actor", "An");
    other.post(&lock, json!({})).await.assert_status(200);
    let r = c.post(&format!("/canvases/{cid}/versions/{}/restore", first["version"]), json!({})).await;
    r.assert_status(423);
    assert_eq!(r.json()["detail"]["message"], "Someone is editing a frame. Try again when they finish.");
    other.delete(&lock).await.assert_status(200);

    c.post(&lock, json!({})).await.assert_status(200);
    let r = c.post(&format!("/canvases/{cid}/versions/{}/restore", first["version"]), json!({})).await;
    r.assert_status(200);
    assert_eq!(r.json()["locks"], json!([]));
    let versions = c.get(&format!("/canvases/{cid}/versions")).await.json();
    let list = versions.as_array().expect("versions");
    assert_eq!(list[0]["reason"], "restore");
    assert_eq!(list[1]["reason"], "before_restore");
    let kept = c.get(&format!("/canvases/{cid}/versions/{}", list[1]["version"])).await.json();
    assert!(kept["doc"].get("deleted").is_none());
    assert!(named(&kept, "boards", &a).is_some(), "what was on the canvas is in that version");
    // what the version does not have can still be brought back one by one, beside what was deleted before
    let names: Vec<Value> = deleted(&c, &cid).await.iter().map(|e| e["name"].clone()).collect();
    assert!(names.contains(&json!("Old")) && names.contains(&json!("Sign in")), "{names:?}");
}

#[tokio::test]
async fn test_a_copy_of_a_canvas_leaves_the_deleted_list_behind_and_a_team_is_refused_a_held_frame() {
    if !skip_unless_available(
        "test_a_copy_of_a_canvas_leaves_the_deleted_list_behind_and_a_team_is_refused_a_held_frame",
    ) {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let project = pid(&c).await;
    member(&c, &project, "An", "member").await;
    member(&c, &project, "Design AI", "member").await;
    let cid = canvas_in(&c, Some(&project)).await;
    let a = frame(&srv, &cid, "Sign in").await;
    let b = frame(&srv, &cid, "Old").await;
    patch(&c, &cid, json!({"remove": [b]})).await;
    let copy = c.post(&format!("/canvases/{cid}/copy"), json!({})).await;
    copy.assert_status(201);
    assert!(deleted(&c, &s(&copy.json()["id"])).await.is_empty());

    c.post(&format!("/canvases/{cid}/boards/{a}/lock"), json!({})).await.assert_status(200);
    let ai = srv.client().header("X-Actor", "Design AI");
    let r = ai
        .put(
            &format!("/canvases/{cid}/boards/{a}/content"),
            json!({"files": [{"path": "index.html", "text": "<p>ai</p>"}]}),
        )
        .await;
    r.assert_status(423);
    assert_eq!(r.json()["detail"]["message"], "user is editing Sign in. You can still look, comment and move it.");
}

#[tokio::test]
async fn test_a_page_returns_to_its_old_place_among_the_tabs() {
    if !skip_unless_available("test_a_page_returns_to_its_old_place_among_the_tabs") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let saved = patch(&c, &cid, json!({"upsert": {"pages": [{"name": "Two"}, {"name": "Three"}]}})).await;
    let pages = saved["doc"]["pages"].clone();
    let second = s(&pages[1]["id"]);
    let names = |doc: &Value| -> Vec<String> {
        doc["doc"]["pages"].as_array().expect("pages").iter().map(|p| s(&p["name"])).collect()
    };

    // from "Recently deleted"
    patch(&c, &cid, json!({"remove": [second]})).await;
    let entry = s(&deleted(&c, &cid).await[0]["id"]);
    c.post(&format!("/canvases/{cid}/deleted/{entry}/restore"), json!({})).await.assert_status(200);
    assert_eq!(names(&read(&c, &cid).await), ["Page 1", "Two", "Three"]);

    // and by naming it again (Undo)
    patch(&c, &cid, json!({"remove": [second]})).await;
    let mut again = pages[1].clone();
    again.as_object_mut().expect("a page").remove("rev");
    let out = patch(&c, &cid, json!({"upsert": {"pages": [again]}})).await;
    assert_eq!(names(&out), ["Page 1", "Two", "Three"]);
}

async fn add_note(c: &Client, cid: &str, page: &str, text: &str) -> String {
    let out = patch(c, cid, json!({"upsert": {"notes": [{"text": text, "page": page}]}})).await;
    let notes = out["doc"]["notes"].as_array().expect("notes");
    s(&notes.iter().find(|n| n["text"] == text).expect("the note")["id"])
}

async fn restore_named(c: &Client, cid: &str, name: &str) {
    let entry = deleted(c, cid).await.into_iter().find(|e| e["name"] == name).expect("listed");
    c.post(&format!("/canvases/{cid}/deleted/{}/restore", s(&entry["id"])), json!({})).await.assert_status(200);
}

#[tokio::test]
async fn test_an_arrow_comes_back_whatever_order_its_ends_come_back_in() {
    if !skip_unless_available("test_an_arrow_comes_back_whatever_order_its_ends_come_back_in") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let (a, b) = (frame(&srv, &cid, "A").await, frame(&srv, &cid, "B").await);
    let saved = patch(&c, &cid, json!({"upsert": {"arrows": [{"from": a, "to": b}]}})).await;
    let arrow = s(&saved["doc"]["arrows"][0]["id"]);
    patch(&c, &cid, json!({"remove": [a]})).await;
    patch(&c, &cid, json!({"remove": [b]})).await;

    restore_named(&c, &cid, "A").await;
    assert!(named(&read(&c, &cid).await, "arrows", &arrow).is_none(), "one end is still away");
    restore_named(&c, &cid, "B").await;
    assert!(named(&read(&c, &cid).await, "arrows", &arrow).is_some());
}

#[tokio::test]
async fn test_an_arrow_of_a_note_leaves_and_returns_with_the_frame_deleted_beside_it() {
    if !skip_unless_available("test_an_arrow_of_a_note_leaves_and_returns_with_the_frame_deleted_beside_it") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let (a, b) = (frame(&srv, &cid, "A").await, frame(&srv, &cid, "B").await);
    let page = s(&read(&c, &cid).await["doc"]["pages"][0]["id"]);
    let note = add_note(&c, &cid, &page, "why").await;
    let saved = patch(&c, &cid, json!({"upsert": {"arrows": [{"from": note, "to": b}]}})).await;
    let arrow = s(&saved["doc"]["arrows"][0]["id"]);
    patch(&c, &cid, json!({"remove": [a, note]})).await;

    restore_named(&c, &cid, "A").await;
    let now = read(&c, &cid).await;
    assert!(named(&now, "notes", &note).is_some() && named(&now, "arrows", &arrow).is_some());
}

#[tokio::test]
async fn test_an_arrow_drawn_to_a_frame_deleted_meanwhile_waits_with_it_instead_of_failing_the_save() {
    if !skip_unless_available(
        "test_an_arrow_drawn_to_a_frame_deleted_meanwhile_waits_with_it_instead_of_failing_the_save",
    ) {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let (a, b) = (frame(&srv, &cid, "A").await, frame(&srv, &cid, "B").await);
    patch(&c, &cid, json!({"remove": [b]})).await;

    let out = patch(&c, &cid, json!({"upsert": {"arrows": [{"from": a, "to": b}]}})).await;
    assert!(out["doc"]["arrows"].as_array().expect("arrows").is_empty());
    restore_named(&c, &cid, "B").await;
    assert_eq!(read(&c, &cid).await["doc"]["arrows"].as_array().expect("arrows").len(), 1);
    // an end that never was is still refused
    let base = read(&c, &cid).await["rev"].clone();
    let bad = json!({"base_rev": base, "upsert": {"arrows": [{"from": a, "to": "b_00000000"}]}});
    c.patch(&format!("/canvases/{cid}"), bad).await.assert_status(422);
}

#[tokio::test]
async fn test_undoing_a_page_delete_keeps_what_others_had_put_on_the_page() {
    if !skip_unless_available("test_undoing_a_page_delete_keeps_what_others_had_put_on_the_page") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let saved = patch(&c, &cid, json!({"upsert": {"pages": [{"name": "Reset"}]}})).await;
    let tab = saved["doc"]["pages"][1].clone();
    let page = s(&tab["id"]);
    // somebody else's note, which the person undoing never saw
    let note = add_note(&c, &cid, &page, "Ada's").await;
    patch(&c, &cid, json!({"remove": [page]})).await;

    let mut again = tab.clone();
    again.as_object_mut().expect("a tab").remove("rev");
    let out = patch(&c, &cid, json!({"upsert": {"pages": [again]}})).await;
    assert!(out["doc"]["notes"].as_array().expect("notes").iter().any(|n| n["id"] == json!(note)));
}

#[tokio::test]
async fn test_replace_theirs_over_a_delete_brings_the_frame_back() {
    if !skip_unless_available("test_replace_theirs_over_a_delete_brings_the_frame_back") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let a = frame(&srv, &cid, "A").await;
    let mine = named(&read(&c, &cid).await, "boards", &a).expect("there").clone();
    patch(&c, &cid, json!({"remove": [a]})).await;

    let out = patch(&c, &cid, json!({"upsert": {"boards": [mine]}, "force": true})).await;
    assert!(out["doc"]["boards"].as_array().expect("frames").iter().any(|x| x["id"] == json!(a)));
    assert!(deleted(&c, &cid).await.is_empty());
}

#[tokio::test]
async fn test_frames_a_restored_version_does_not_have_are_listed_as_deleted() {
    if !skip_unless_available("test_frames_a_restored_version_does_not_have_are_listed_as_deleted") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    frame(&srv, &cid, "A").await;
    c.post(&format!("/canvases/{cid}/versions"), json!({})).await.assert_status(201);
    let b = frame(&srv, &cid, "Added later").await;

    c.post_empty(&format!("/canvases/{cid}/versions/1/restore")).await.assert_status(200);
    assert!(named(&read(&c, &cid).await, "boards", &b).is_none());
    restore_named(&c, &cid, "Added later").await;
    assert!(named(&read(&c, &cid).await, "boards", &b).is_some());
}

#[tokio::test]
async fn test_two_tabs_on_an_empty_frame_and_the_name_of_who_wrote_it() {
    if !skip_unless_available("test_two_tabs_on_an_empty_frame_and_the_name_of_who_wrote_it") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let project = pid(&c).await;
    member(&c, &project, "Mia", "member").await;
    let cid = canvas_in(&c, Some(&project)).await;
    let r = form(&srv, "POST", &format!("/canvases/{cid}/boards"), &[("kind", "empty")], vec![], &[]).await;
    let board = s(&r.json()["board"]["id"]);
    let path = format!("/canvases/{cid}/boards/{board}/content");
    // 0 is what the editor sends for a frame that had no content when it was opened
    let body =
        |text: &str| json!({"files": [{"path": "index.html", "text": text}], "base_content_rev": 0, "release": true});
    let mia = srv.client().header("X-Actor", "Mia");
    mia.put(&path, body("<h1>one</h1>")).await.assert_status(200);
    // somebody else touches the canvas; the question still names who wrote the frame
    let page = s(&read(&c, &cid).await["doc"]["pages"][0]["id"]);
    add_note(&c, &cid, &page, "later").await;
    let second = c.put(&path, body("<h1>two</h1>")).await;
    second.assert_status(409);
    assert_eq!(second.json()["detail"]["latest_author"], "Mia");
}

#[tokio::test]
async fn test_a_restored_version_with_the_tab_keeps_the_frames_it_does_not_have() {
    if !skip_unless_available("test_a_restored_version_with_the_tab_keeps_the_frames_it_does_not_have") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let saved = patch(&c, &cid, json!({"upsert": {"pages": [{"name": "Reset"}]}})).await;
    let page = s(&saved["doc"]["pages"][1]["id"]);
    let on_page = |name: &'static str| {
        let (srv, cid, page) = (&srv, cid.clone(), page.clone());
        async move {
            let fields = [("kind", "empty"), ("page", page.as_str()), ("name", name)];
            let r = form(srv, "POST", &format!("/canvases/{cid}/boards"), &fields, vec![], &[]).await;
            assert_eq!(r.status, 201, "{}", r.text());
        }
    };
    on_page("A").await;
    c.post(&format!("/canvases/{cid}/versions"), json!({})).await.assert_status(201);
    on_page("B").await;
    patch(&c, &cid, json!({"remove": [page]})).await;

    c.post_empty(&format!("/canvases/{cid}/versions/2/restore")).await.assert_status(200);
    let names: Vec<Value> = deleted(&c, &cid).await.iter().map(|e| e["name"].clone()).collect();
    assert_eq!(names, vec![json!("B")]);
    restore_named(&c, &cid, "B").await;
    let now = read(&c, &cid).await;
    let mut frames: Vec<&str> =
        now["doc"]["boards"].as_array().expect("frames").iter().filter_map(|b| b["name"].as_str()).collect();
    frames.retain(|n| ["A", "B"].contains(n));
    frames.sort_unstable();
    assert_eq!(frames, vec!["A", "B"]);
}

#[tokio::test]
async fn test_undo_over_a_second_delete_keeps_the_arrow_for_later() {
    if !skip_unless_available("test_undo_over_a_second_delete_keeps_the_arrow_for_later") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let (a, b) = (frame(&srv, &cid, "A").await, frame(&srv, &cid, "B").await);
    let saved = patch(&c, &cid, json!({"upsert": {"arrows": [{"from": a, "to": b}]}})).await;
    let mine = named(&read(&c, &cid).await, "boards", &a).expect("there").clone();
    let arrow = s(&saved["doc"]["arrows"][0]["id"]);
    patch(&c, &cid, json!({"remove": [a]})).await;
    patch(&c, &cid, json!({"remove": [b]})).await;

    // Ctrl+Z after somebody else deleted the other end: the editor names the frame, not the arrow
    let mut again = mine;
    again.as_object_mut().expect("a frame").remove("rev");
    patch(&c, &cid, json!({"upsert": {"boards": [again]}})).await;
    restore_named(&c, &cid, "B").await;
    assert!(named(&read(&c, &cid).await, "arrows", &arrow).is_some());
}

#[tokio::test]
async fn test_a_frame_brought_back_does_not_land_under_a_note() {
    if !skip_unless_available("test_a_frame_brought_back_does_not_land_under_a_note") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let a = frame(&srv, &cid, "A").await;
    let was = named(&read(&c, &cid).await, "boards", &a).expect("there").clone();
    let page = s(&was["page"]);
    patch(&c, &cid, json!({"remove": [a]})).await;
    patch(&c, &cid, json!({"upsert": {"notes": [{"text": "here", "page": page, "x": was["x"], "y": was["y"]}]}})).await;

    restore_named(&c, &cid, "A").await;
    let now = read(&c, &cid).await;
    let (frame, note) = (named(&now, "boards", &a).expect("back"), &now["doc"]["notes"][0]);
    let n = |v: &Value, k: &str| v[k].as_f64().unwrap_or(0.0);
    let apart = n(frame, "x") >= n(note, "x") + n(note, "w")
        || n(frame, "x") + n(frame, "w") <= n(note, "x")
        || n(frame, "y") >= n(note, "y") + n(note, "h")
        || n(frame, "y") + n(frame, "h") <= n(note, "y");
    assert!(apart, "{frame} {note}");
}

#[tokio::test]
async fn test_a_frame_under_a_note_returns_to_its_place() {
    if !skip_unless_available("test_a_frame_under_a_note_returns_to_its_place") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let a = frame(&srv, &cid, "A").await;
    let was = named(&read(&c, &cid).await, "boards", &a).expect("there").clone();
    let note = json!({"text": "on it", "page": was["page"], "x": was["x"], "y": was["y"]});
    patch(&c, &cid, json!({"upsert": {"notes": [note]}})).await;
    patch(&c, &cid, json!({"remove": [a]})).await;

    restore_named(&c, &cid, "A").await;
    let now = read(&c, &cid).await;
    let back = named(&now, "boards", &a).expect("back");
    assert_eq!((back["x"].clone(), back["y"].clone()), (was["x"].clone(), was["y"].clone()));
}

#[tokio::test]
async fn test_a_restored_version_keeps_the_notes_deleted_with_a_page_it_has() {
    if !skip_unless_available("test_a_restored_version_keeps_the_notes_deleted_with_a_page_it_has") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let saved = patch(&c, &cid, json!({"upsert": {"pages": [{"name": "Reset"}]}})).await;
    let page = s(&saved["doc"]["pages"][1]["id"]);
    c.post(&format!("/canvases/{cid}/versions"), json!({})).await.assert_status(201);
    let note = add_note(&c, &cid, &page, "written later").await;
    patch(&c, &cid, json!({"remove": [page]})).await;

    c.post_empty(&format!("/canvases/{cid}/versions/2/restore")).await.assert_status(200);
    assert!(named(&read(&c, &cid).await, "notes", &note).is_some());
}

#[tokio::test]
async fn test_undoing_a_delete_brings_back_an_arrow_the_person_never_saw() {
    if !skip_unless_available("test_undoing_a_delete_brings_back_an_arrow_the_person_never_saw") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let (a, b) = (frame(&srv, &cid, "A").await, frame(&srv, &cid, "B").await);
    let mine = named(&read(&c, &cid).await, "boards", &a).expect("there").clone();
    let saved = patch(&c, &cid, json!({"upsert": {"arrows": [{"from": a, "to": b}]}})).await;
    let arrow = s(&saved["doc"]["arrows"][0]["id"]);
    patch(&c, &cid, json!({"remove": [a]})).await;

    let mut again = mine;
    again.as_object_mut().expect("a frame").remove("rev");
    patch(&c, &cid, json!({"upsert": {"boards": [again]}})).await;
    assert!(named(&read(&c, &cid).await, "arrows", &arrow).is_some());
}

#[tokio::test]
async fn test_a_restored_version_keeps_an_arrow_that_waits_for_a_frame_it_does_not_have() {
    if !skip_unless_available("test_a_restored_version_keeps_an_arrow_that_waits_for_a_frame_it_does_not_have") {
        return;
    }
    let srv = Server::start().await;
    let c = srv.client();
    let cid = canvas(&c).await;
    let a = frame(&srv, &cid, "A").await;
    c.post(&format!("/canvases/{cid}/versions"), json!({})).await.assert_status(201);
    let b = frame(&srv, &cid, "B").await;
    let saved = patch(&c, &cid, json!({"upsert": {"arrows": [{"from": a, "to": b}]}})).await;
    let arrow = s(&saved["doc"]["arrows"][0]["id"]);
    patch(&c, &cid, json!({"remove": [a]})).await;
    patch(&c, &cid, json!({"remove": [b]})).await;

    c.post_empty(&format!("/canvases/{cid}/versions/2/restore")).await.assert_status(200);
    restore_named(&c, &cid, "B").await;
    assert!(named(&read(&c, &cid).await, "arrows", &arrow).is_some());
}
