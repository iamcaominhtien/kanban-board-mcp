//! KBM-43: evidence files on a test case through `ticket_items(item='test_case')`: `notes_files`,
//! `test_data_files`, `expected_files` on add and update, and `files` on `record_run`.

mod common;

use std::path::{Path, PathBuf};

use common::{call, call_err, rest_ticket};
use serde_json::{Value, json};

/// A file under the test server's folder, with its content.
fn make(dir: &Path, name: &str, content: &[u8]) -> String {
    let path = dir.join(name);
    std::fs::write(&path, content).expect("write the file");
    path.to_string_lossy().into_owned()
}

/// The bytes of the file an object points at, in the server's uploads folder.
fn stored(uploads: &Path, file: &Value) -> Vec<u8> {
    let url = file["url"].as_str().expect("url");
    assert!(url.starts_with("/uploads/"), "{file}");
    std::fs::read(uploads.join(url.trim_start_matches("/uploads/"))).expect("the copy is in the uploads folder")
}

fn upload_count(uploads: &Path) -> usize {
    std::fs::read_dir(uploads).map_or(0, |list| list.flatten().filter(|e| e.path().is_file()).count())
}

async fn new_case(mcp: &testkit::Mcp, tid: &str, extra: Value) -> Value {
    let mut args = json!({"ticket_id": tid, "item": "test_case", "action": "add", "title": "Shows evidence"});
    args.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
    call(mcp, "ticket_items", args).await
}

#[tokio::test]
async fn add_with_paths_stores_file_objects_in_the_three_lists() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_p, t) = rest_ticket(&c, "Files on add", "FAD", json!({})).await;
    let tid = t["id"].as_str().unwrap().to_string();
    let shot = make(s.dir(), "login.png", b"\x89PNG-bytes");
    let log = make(s.dir(), "run.log", b"cargo test: 54 passed\n");
    let data = make(s.dir(), "users.csv", b"id,name\n1,Ha\n");
    let want = make(s.dir(), "expected.pdf", b"%PDF-1.4 expected");

    let added =
        new_case(&mcp, &tid, json!({"notes_files": [shot, log], "test_data_files": [data], "expected_files": [want]}))
            .await;
    let case = &added["test_case"];
    let notes = case["notes_files"].as_array().expect("notes_files");
    assert_eq!(notes.len(), 2, "{case}");
    for key in ["id", "name", "url", "size", "type"] {
        assert!(!notes[0][key].is_null(), "{key} in {}", notes[0]);
    }
    assert_eq!(notes[0]["name"], "login.png");
    assert_eq!(notes[0]["type"], "image/png");
    assert_eq!(notes[0]["size"], 10);
    assert_eq!(stored(&s.uploads_dir(), &notes[0]), b"\x89PNG-bytes");
    assert_eq!(stored(&s.uploads_dir(), &notes[1]), b"cargo test: 54 passed\n");
    assert_eq!(case["test_data_files"][0]["name"], "users.csv");
    assert_eq!(case["expected_files"][0]["name"], "expected.pdf");

    // the ticket as the UI reads it (REST) holds the same lists
    let rest = c.get(&format!("/tickets/{tid}")).await.json();
    assert_eq!(rest["test_cases"][0]["notes_files"].as_array().map(Vec::len), Some(2), "{rest}");
}

#[tokio::test]
async fn update_replaces_a_list_and_leaves_the_others() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_p, t) = rest_ticket(&c, "Files on update", "FUP", json!({})).await;
    let tid = t["id"].as_str().unwrap().to_string();
    let first = make(s.dir(), "a.txt", b"a");
    let second = make(s.dir(), "b.txt", b"b");
    let added = new_case(&mcp, &tid, json!({"notes_files": [first], "test_data_files": [second.clone()]})).await;
    let old_note = added["test_case"]["notes_files"][0].clone();

    // an object already uploaded and a path, mixed
    let updated = call(
        &mcp,
        "ticket_items",
        json!({"ticket_id": tid, "item": "test_case", "action": "update", "item_id": "TC-1",
               "notes_files": [old_note.clone(), second]}),
    )
    .await;
    let notes = updated["test_case"]["notes_files"].as_array().unwrap();
    assert_eq!(notes.len(), 2);
    assert_eq!(notes[0], old_note);
    assert_eq!(notes[1]["name"], "b.txt");
    // not named: unchanged
    assert_eq!(updated["test_case"]["test_data_files"].as_array().map(Vec::len), Some(1));

    // an empty list clears one list only
    let cleared = call(
        &mcp,
        "ticket_items",
        json!({"ticket_id": tid, "item": "test_case", "action": "update", "item_id": "TC-1", "notes_files": []}),
    )
    .await;
    assert!(cleared["test_case"]["notes_files"].as_array().is_none_or(Vec::is_empty), "{cleared}");
    assert_eq!(cleared["test_case"]["test_data_files"].as_array().map(Vec::len), Some(1));
}

#[tokio::test]
async fn record_run_adds_files_and_links_them_in_the_proof() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_p, t) = rest_ticket(&c, "Files on a run", "FRN", json!({})).await;
    let tid = t["id"].as_str().unwrap().to_string();
    new_case(&mcp, &tid, json!({})).await;
    let shot = make(s.dir(), "step1.png", b"png1");
    let log = make(s.dir(), "step2.log", b"log2");
    let run = |role: &str, file: String, proof: Option<&str>| {
        let mut args = json!({"ticket_id": tid, "item": "test_case", "action": "record_run", "item_id": "TC-1",
            "role": role, "status": "pass", "files": [file]});
        if let Some(p) = proof {
            args["proof"] = json!(p);
        }
        call(&mcp, "ticket_items", args)
    };
    let first = run("executor", shot, Some("clicked Save")).await;
    let second = run("tester", log, None).await;

    let case = &second["test_case"];
    let notes = case["notes_files"].as_array().unwrap();
    assert_eq!(notes.len(), 2, "the second run keeps the first run's file: {case}");
    assert_eq!(notes[0]["name"], "step1.png");
    assert_eq!(notes[1]["name"], "step2.log");
    let runs = case["runs"].as_array().unwrap();
    let url0 = notes[0]["url"].as_str().unwrap();
    let url1 = notes[1]["url"].as_str().unwrap();
    let proof0 = runs[0]["proof"].as_str().unwrap();
    assert!(proof0.starts_with("clicked Save"), "{proof0}");
    assert!(proof0.contains(&format!("![step1.png]({url0})")), "an image is linked as a picture: {proof0}");
    assert!(runs[1]["proof"].as_str().unwrap().contains(&format!("[step2.log]({url1})")));
    assert!(!runs[1]["proof"].as_str().unwrap().contains(url0), "each run links only its own file");
    assert_eq!(first["test_case"]["notes_files"].as_array().map(Vec::len), Some(1));
}

#[tokio::test]
async fn refused_files_leave_the_case_and_the_uploads_unchanged() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_p, t) = rest_ticket(&c, "Refusals", "FRF", json!({})).await;
    let tid = t["id"].as_str().unwrap().to_string();
    let keep = make(s.dir(), "keep.png", b"keep");
    new_case(&mcp, &tid, json!({"notes_files": [keep]})).await;
    let uploads = s.uploads_dir();
    let before = upload_count(&uploads);

    let good = make(s.dir(), "good.txt", b"good");
    let secret = make(s.dir(), ".env", b"TOKEN=1");
    let weird = make(s.dir(), "tool.xyz123", b"?");
    let big: PathBuf = s.dir().join("huge.log");
    std::fs::File::create(&big).unwrap().set_len(25 * 1024 * 1024 + 1).unwrap();
    let missing = s.dir().join("nope.png").to_string_lossy().into_owned();

    for (label, bad) in [
        ("missing", json!(missing)),
        ("secret", json!(secret)),
        ("unknown type", json!(weird)),
        ("too big", json!(big.to_string_lossy())),
        ("object outside uploads", json!({"url": "/etc/passwd", "name": "x"})),
        ("not a file", json!(42)),
        ("relative path", json!("shots/a.png")),
    ] {
        // the good file comes first: its copy must not stay behind
        let err = call_err(
            &mcp,
            "ticket_items",
            json!({"ticket_id": tid, "item": "test_case", "action": "update", "item_id": "TC-1",
                   "notes_files": [good.clone(), bad]}),
        )
        .await;
        assert!(!err.is_empty(), "{label}");
        let case = call(
            &mcp,
            "ticket_items",
            json!({"ticket_id": tid, "item": "test_case", "action": "update",
            "item_id": "TC-1", "description": "same"}),
        )
        .await;
        assert_eq!(case["test_case"]["notes_files"].as_array().map(Vec::len), Some(1), "{label}: {case}");
        assert_eq!(upload_count(&uploads), before, "{label}: no orphan copy");
    }
}

#[tokio::test]
async fn edge_files_zero_byte_unicode_many_and_twice() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_p, t) = rest_ticket(&c, "Edges", "FED", json!({})).await;
    let tid = t["id"].as_str().unwrap().to_string();
    let empty = make(s.dir(), "empty.txt", b"");
    let viet = make(s.dir(), "kết-quả-đăng-nhập.png", b"v");
    let cjk = make(s.dir(), "画面.png", b"c");
    let same = make(s.dir(), "same.txt", b"s");
    let mut many: Vec<String> =
        (0..20).map(|n| make(s.dir(), &format!("f{n}.txt"), format!("{n}").as_bytes())).collect();
    many.extend([empty, viet, cjk, same.clone(), same]);

    let added = new_case(&mcp, &tid, json!({"notes_files": many})).await;
    let notes = added["test_case"]["notes_files"].as_array().unwrap();
    assert_eq!(notes.len(), 25);
    let names: Vec<&str> = notes.iter().map(|f| f["name"].as_str().unwrap()).collect();
    assert!(names.contains(&"kết-quả-đăng-nhập.png") && names.contains(&"画面.png"), "{names:?}");
    assert_eq!(notes[20]["size"], 0, "a zero-byte file is kept");
    let (a, b) = (&notes[23], &notes[24]);
    assert_ne!(a["url"], b["url"], "the same file twice is two objects");
    assert_ne!(a["id"], b["id"]);
    for f in notes {
        let _ = stored(&s.uploads_dir(), f);
    }
}

#[tokio::test]
async fn a_call_that_fails_after_the_copies_leaves_no_copy_behind() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_p, t) = rest_ticket(&c, "Late failures", "FLF", json!({})).await;
    let tid = t["id"].as_str().unwrap().to_string();
    new_case(&mcp, &tid, json!({})).await;
    let uploads = s.uploads_dir();
    let before = upload_count(&uploads);
    let good = make(s.dir(), "good.png", b"good");
    let secret = make(s.dir(), ".env", b"TOKEN=1");

    // the bad file is in another list than the good one
    let err = call_err(
        &mcp,
        "ticket_items",
        json!({"ticket_id": tid, "item": "test_case", "action": "update", "item_id": "TC-1",
               "notes_files": [good.clone()], "test_data_files": [secret]}),
    )
    .await;
    assert!(!err.is_empty());
    assert_eq!(upload_count(&uploads), before, "across lists");

    // the files were fine, the case is not there
    let err = call_err(
        &mcp,
        "ticket_items",
        json!({"ticket_id": tid, "item": "test_case", "action": "record_run", "item_id": "TC-99",
               "role": "tester", "status": "pass", "files": [good.clone()]}),
    )
    .await;
    assert!(!err.is_empty());
    assert_eq!(upload_count(&uploads), before, "unknown case on record_run");
    let err = call_err(
        &mcp,
        "ticket_items",
        json!({"ticket_id": tid, "item": "test_case", "action": "update", "item_id": "TC-99", "notes_files": [good.clone()]}),
    )
    .await;
    assert!(!err.is_empty());
    assert_eq!(upload_count(&uploads), before, "unknown case on update");
    let err = call_err(
        &mcp,
        "ticket_items",
        json!({"ticket_id": "NOPE-1", "item": "test_case", "action": "add", "title": "x", "notes_files": [good]}),
    )
    .await;
    assert!(!err.is_empty());
    assert_eq!(upload_count(&uploads), before, "unknown ticket on add");
}

#[tokio::test]
async fn file_objects_get_the_ids_the_upload_route_gives_and_names_are_clean_in_links() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_p, t) = rest_ticket(&c, "Object ids", "FOI", json!({})).await;
    let tid = t["id"].as_str().unwrap().to_string();
    new_case(&mcp, &tid, json!({})).await;
    for stored in ["screenshot-aaaaaaaaaaaa.png", "screenshot-bbbbbbbbbbbb.png", "a..b-cccccccccccc.png"] {
        std::fs::write(s.uploads_dir().join(stored), b"png").unwrap();
    }
    // two objects of the same long prefix get two ids; a name with dots is not a path climb
    let updated = call(
        &mcp,
        "ticket_items",
        json!({"ticket_id": tid, "item": "test_case", "action": "update", "item_id": "TC-1",
               "notes_files": [{"url": "/uploads/screenshot-aaaaaaaaaaaa.png"},
                               {"url": "/uploads/screenshot-bbbbbbbbbbbb.png"},
                               {"url": "/uploads/a..b-cccccccccccc.png", "name": "a..b.png"}]}),
    )
    .await;
    let notes = updated["test_case"]["notes_files"].as_array().unwrap();
    assert_eq!(notes[0]["id"], "aaaaaaaaaaaa");
    assert_eq!(notes[1]["id"], "bbbbbbbbbbbb");
    assert_eq!(notes[2]["name"], "a..b.png");
    let err = call_err(
        &mcp,
        "ticket_items",
        json!({"ticket_id": tid, "item": "test_case", "action": "update", "item_id": "TC-1",
               "notes_files": [{"url": "/uploads/../secret.txt"}]}),
    )
    .await;
    assert!(err.contains("/uploads/"), "{err}");

    // a name with a bracket does not break the link of the run's proof
    let odd = make(s.dir(), "step]1.png", b"x");
    let run = call(
        &mcp,
        "ticket_items",
        json!({"ticket_id": tid, "item": "test_case", "action": "record_run", "item_id": "TC-1",
               "role": "tester", "status": "pass", "files": [odd]}),
    )
    .await;
    let proof = run["test_case"]["runs"][0]["proof"].as_str().unwrap().to_string();
    assert!(proof.starts_with("![") && !proof.contains("]1"), "{proof}");
}

#[tokio::test]
async fn a_file_object_must_name_a_stored_file_and_its_metadata_is_the_files_own() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_p, t) = rest_ticket(&c, "Object checks", "FOC", json!({})).await;
    let tid = t["id"].as_str().unwrap().to_string();
    new_case(&mcp, &tid, json!({})).await;
    let update = |files: Value| {
        call_err(
            &mcp,
            "ticket_items",
            json!({"ticket_id": tid, "item": "test_case", "action": "update", "item_id": "TC-1", "notes_files": files}),
        )
    };
    // a made-up url, a folder and a path climb are refused
    assert!(update(json!([{"url": "/uploads/does-not-exist.png"}])).await.contains("already in the board's uploads"));
    std::fs::create_dir_all(s.uploads_dir().join("sub")).unwrap();
    assert!(!update(json!([{"url": "/uploads/sub"}])).await.is_empty());
    assert!(!update(json!([{"url": "/uploads/../x"}])).await.is_empty());

    // a real upload with false metadata is stored with its own size and type and a clean name
    std::fs::write(s.uploads_dir().join("real-123456789abc.png"), b"12345").unwrap();
    let ok = call(
        &mcp,
        "ticket_items",
        json!({"ticket_id": tid, "item": "test_case", "action": "update", "item_id": "TC-1",
               "notes_files": [{"url": "/uploads/real-123456789abc.png", "name": "../../x\ny<b>.png",
                                "size": 99999999999u64, "type": "text/html"}]}),
    )
    .await;
    let f = &ok["test_case"]["notes_files"][0];
    assert_eq!((f["size"].as_u64(), f["type"].as_str()), (Some(5), Some("image/png")), "{f}");
    assert_eq!(f["name"], "xy<b>.png");
}

#[tokio::test]
async fn append_files_adds_to_the_lists_and_parallel_appends_lose_nothing() {
    let s = common::start().await;
    let (mcp, c) = (s.mcp(), s.client());
    let (_p, t) = rest_ticket(&c, "Append", "FAP", json!({})).await;
    let tid = t["id"].as_str().unwrap().to_string();
    let first = make(s.dir(), "first.txt", b"1");
    new_case(&mcp, &tid, json!({"notes_files": [first]})).await;

    let extra = make(s.dir(), "extra.txt", b"x");
    let added = call(
        &mcp,
        "ticket_items",
        json!({"ticket_id": tid, "item": "test_case", "action": "update", "item_id": "TC-1",
               "notes_files": [extra], "append_files": true}),
    )
    .await;
    let names: Vec<&str> =
        added["test_case"]["notes_files"].as_array().unwrap().iter().map(|f| f["name"].as_str().unwrap()).collect();
    assert_eq!(names, ["first.txt", "extra.txt"]);

    // eight edits at once, each adding its own file: all eight stay
    let paths: Vec<String> = (0..8).map(|n| make(s.dir(), &format!("par{n}.txt"), b"p")).collect();
    let calls = paths.iter().map(|p| {
        call(
            &mcp,
            "ticket_items",
            json!({"ticket_id": tid, "item": "test_case", "action": "update", "item_id": "TC-1",
                   "test_data_files": [p], "append_files": true}),
        )
    });
    futures::future::join_all(calls).await;
    let after = call(
        &mcp,
        "ticket_items",
        json!({"ticket_id": tid, "item": "test_case", "action": "update", "item_id": "TC-1", "title": "same"}),
    )
    .await;
    assert_eq!(after["test_case"]["test_data_files"].as_array().map(Vec::len), Some(8), "{after}");
    assert_eq!(after["test_case"]["notes_files"].as_array().map(Vec::len), Some(2));
}
