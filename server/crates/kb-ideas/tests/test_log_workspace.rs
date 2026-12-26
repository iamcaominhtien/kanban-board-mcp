//! The research log's attachments, saving what the AI wrote, the state of an idea's folder and the page diff
//! Activity shows.

mod common;

use common::{API, add_member, assumption, create_idea, create_project, exec, id};
use serde_json::{Value, json};
use testkit::{Client, Server, skip_unless_available};

macro_rules! guard {
    ($name:literal) => {
        if !skip_unless_available($name) {
            return;
        }
    };
}

/// Uploads a file as the attach buttons do and returns its `/uploads/...` url.
async fn upload(c: &Client, name: &str) -> String {
    let r = c.upload("/uploads/files", "file", name, "text/plain", name.as_bytes().to_vec(), &[]).await;
    assert_eq!(r.status, 201, "{}", r.text());
    r.json()["url"].as_str().expect("url").to_string()
}

async fn entry_with(c: &Client, idea: &str, body: &str, urls: &[&str]) -> Value {
    let attachments: Vec<Value> = urls.iter().map(|url| json!({"name": "f", "url": url})).collect();
    let r = c.post(&format!("{API}/{idea}/log"), json!({"body": body, "attachments": attachments})).await;
    assert_eq!(r.status, 201, "{}", r.text());
    r.json()
}

async fn served(c: &Client, url: &str) -> bool {
    c.get(url).await.status == 200
}

#[tokio::test]
async fn deleting_an_entry_removes_only_the_files_nothing_else_uses() {
    guard!("deleting_an_entry_removes_only_the_files_nothing_else_uses");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);

    let alone = upload(&c, "only here ảnh.txt").await;
    let in_entry = upload(&c, "entry.txt").await;
    let on_page = upload(&c, "page.txt").await;
    let in_comment = upload(&c, "comment.txt").await;
    let as_evidence = upload(&c, "evidence.txt").await;
    let on_ticket = upload(&c, "ticket-KAN-1.txt").await;
    let in_workspace = upload(&c, "workspace.txt").await;
    let all = [&alone, &in_entry, &on_page, &in_comment, &as_evidence, &on_ticket, &in_workspace];
    let urls: Vec<&str> = all.iter().map(|u| u.as_str()).collect();
    // shown inside the text too: the activity's copy of the first words is not a use of the file
    let first = entry_with(&c, &i, &format!("![shown]({alone}) Everything attached"), &urls).await;

    entry_with(&c, &i, "Another entry", &[&in_entry]).await;
    c.patch(&format!("{API}/{i}/page"), json!({"body": format!("![p]({on_page})")})).await.assert_status(200);
    c.post(&format!("{API}/{i}/comments"), json!({"body": format!("[c](http://localhost:1{in_comment})")}))
        .await
        .assert_status(201);
    let a = assumption(&c, &i, "It holds", "high").await;
    c.post(
        &format!("{API}/{i}/evidence"),
        json!({"kind": "file", "ref": as_evidence, "title": "e", "assumption_ids": [id(&a)]}),
    )
    .await
    .assert_status(201);
    // an address with a ticket key is written with its hyphens encoded
    let encoded = on_ticket.replace("KAN-1", "KAN%2D1");
    c.post(&format!("/projects/{}/tickets", id(&p)), json!({"title": "Uses it", "description": encoded}))
        .await
        .assert_status(201);
    let folder = s.workspace_root().join(&i);
    std::fs::create_dir_all(&folder).unwrap();
    std::fs::write(folder.join("notes.md"), format!("see {in_workspace}")).unwrap();
    for url in &urls {
        assert!(served(&c, url).await, "{url} before");
    }

    c.delete(&format!("{API}/{i}/log/{}", id(&first))).await.assert_status(204);

    assert!(!served(&c, &alone).await, "nothing else used it");
    for url in &urls[1..] {
        assert!(served(&c, url).await, "{url} is still used");
    }
    let activity = c.get(&format!("{API}/{i}/activity")).await.json();
    assert_eq!(activity["items"][0]["label"], "Log entry deleted (note)");
}

#[tokio::test]
async fn an_edit_changes_the_attachments_and_deletes_no_file() {
    guard!("an_edit_changes_the_attachments_and_deletes_no_file");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    add_member(&c, &id(&p), "Mia", "member").await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);
    let first = upload(&c, "first.txt").await;
    let second = upload(&c, "second.txt").await;
    let entry = entry_with(&c, &i, "Two files", &[&first]).await;
    let url = format!("{API}/{i}/log/{}", id(&entry));

    // someone who did not write it may not change its files either
    let mia = c.clone().header("X-Actor", "Mia");
    mia.patch(&url, json!({"attachments": []})).await.assert_status(403);

    let edited = c.patch(&url, json!({"attachments": [{"name": "second.txt", "url": second}]})).await;
    assert_eq!(edited.status, 200, "{}", edited.text());
    assert_eq!(edited.json()["attachments"], json!([{"name": "second.txt", "url": second}]));
    assert_eq!(edited.json()["body"], "Two files");
    assert!(served(&c, &first).await, "taking a file off an entry does not delete it");

    // left out, they stay
    let pinned = c.patch(&url, json!({"pinned": true})).await.json();
    assert_eq!(pinned["attachments"], json!([{"name": "second.txt", "url": second}]));
}

#[tokio::test]
async fn the_log_of_a_closed_idea_cannot_be_rewritten_or_deleted() {
    guard!("the_log_of_a_closed_idea_cannot_be_rewritten_or_deleted");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);
    let file = upload(&c, "kept.txt").await;
    let entry = entry_with(&c, &i, "As it was", &[&file]).await;
    let url = format!("{API}/{i}/log/{}", id(&entry));
    c.post(&format!("{API}/{i}/stage"), json!({"to": "archived", "archive_reason": "other", "force": true}))
        .await
        .assert_status(200);

    c.patch(&url, json!({"body": "Rewritten"})).await.assert_status(409);
    c.patch(&url, json!({"pinned": true})).await.assert_status(409);
    c.delete(&url).await.assert_status(409);

    let log = c.get(&format!("{API}/{i}/log")).await.json();
    assert_eq!((log[0]["body"].clone(), log[0]["pinned"].clone()), (json!("As it was"), json!(false)));
    assert!(served(&c, &file).await);
}

#[tokio::test]
async fn saving_to_the_workspace_stays_inside_the_folder_and_never_replaces_unasked() {
    guard!("saving_to_the_workspace_stays_inside_the_folder_and_never_replaces_unasked");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let pid = id(&p);
    add_member(&c, &pid, "Vera", "viewer").await;
    add_member(&c, &pid, "Mia", "member").await;
    let i = id(&create_idea(&c, &pid, json!({})).await);
    let other = id(&create_idea(&c, &pid, json!({})).await);
    let save = format!("{API}/{i}/workspace/save");
    let root = s.workspace_root();
    let folder = root.join(&i);
    let mia = c.clone().header("X-Actor", "Mia");

    let made = mia.post(&save, json!({"path": "research/bài viết 研究.md", "content": "one"})).await;
    assert_eq!(made.status, 201, "{}", made.text());
    assert_eq!(made.json(), json!({"path": "research/bài viết 研究.md", "size": 3}));
    let file = folder.join("research/bài viết 研究.md");
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "one");

    for bad in [
        "../escape.md",
        "../../escape.md",
        "research/../../escape.md",
        &format!("../{other}/x.md"),
        "/tmp/gh404-abs.md",
        "..\\escape.md",
        "",
        ".",
        "..",
        "research/",
        "research//x.md",
        "a\u{0}.md",
        "research",
    ] {
        let r = mia.post(&save, json!({"path": bad, "content": "out", "overwrite": true})).await;
        assert!(r.status == 400 || r.status == 422, "{bad:?} gave {} {}", r.status, r.text());
    }
    assert!(!root.join("escape.md").exists() && !root.join(&other).exists());

    let again = mia.post(&save, json!({"path": "research/bài viết 研究.md", "content": "two"})).await;
    assert_eq!(again.status, 409, "{}", again.text());
    assert_eq!(again.detail()["code"], "file_exists");
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "one");
    let replaced =
        mia.post(&save, json!({"path": "research/bài viết 研究.md", "content": "two", "overwrite": true})).await;
    assert_eq!(replaced.status, 201, "{}", replaced.text());
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "two");
    assert_eq!(std::fs::read_dir(folder.join("research")).unwrap().count(), 1, "no part file is left");

    // a name the file system refuses is said in words, not as its error code
    let long = mia.post(&save, json!({"path": format!("{}.md", "n".repeat(300)), "content": "x"})).await;
    assert_eq!(long.status, 400, "{}", long.text());
    assert!(long.text().contains("the name is too long") && !long.text().contains("os error"), "{}", long.text());

    #[cfg(unix)]
    {
        let outside = s.dir().join("outside");
        std::fs::create_dir_all(&outside).unwrap();
        std::fs::write(outside.join("kept.md"), "kept").unwrap();
        std::os::unix::fs::symlink(&outside, folder.join("linked")).unwrap();
        std::os::unix::fs::symlink(outside.join("kept.md"), folder.join("link.md")).unwrap();
        std::os::unix::fs::symlink(outside.join("new.md"), folder.join("dangling.md")).unwrap();
        for bad in ["linked/kept.md", "linked/new.md", "link.md", "dangling.md"] {
            for overwrite in [false, true] {
                mia.post(&save, json!({"path": bad, "content": "out", "overwrite": overwrite})).await;
            }
        }
        assert_eq!(std::fs::read_to_string(outside.join("kept.md")).unwrap(), "kept");
        assert!(!outside.join("new.md").exists());
    }

    let vera = c.clone().header("X-Actor", "Vera");
    assert_eq!(vera.post(&save, json!({"path": "v.md", "content": "v"})).await.status, 403);
    c.post(&format!("{API}/{i}/stage"), json!({"to": "archived", "archive_reason": "not_now"}))
        .await
        .assert_status(200);
    let closed = mia.post(&save, json!({"path": "late.md", "content": "late"})).await;
    assert_eq!(closed.status, 409, "{}", closed.text());
    assert!(!folder.join("v.md").exists() && !folder.join("late.md").exists());
}

#[tokio::test]
async fn an_ai_answer_is_credited_to_the_ai_and_never_to_another_person() {
    guard!("an_ai_answer_is_credited_to_the_ai_and_never_to_another_person");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let pid = id(&p);
    add_member(&c, &pid, "Mia", "member").await;
    add_member(&c, &pid, "Bot", "member").await;
    exec(&s, "UPDATE member SET kind = 'ai' WHERE name = ?", &[json!("Bot")]).await;
    let i = id(&create_idea(&c, &pid, json!({})).await);
    let log = format!("{API}/{i}/log");
    let mia = c.clone().header("X-Actor", "Mia");

    for name in ["Bot", "Board AI", "Idea AI"] {
        let r = mia.post(&log, json!({"kind": "research", "body": "Found", "ai": true, "ai_member": name})).await;
        assert_eq!(r.status, 201, "{}", r.text());
        assert_eq!((r.json()["author"].clone(), r.json()["ai"].clone()), (json!(name), json!(true)));
    }
    let person = mia.post(&log, json!({"body": "Forged", "ai": true, "ai_member": "Someone else"})).await;
    assert_eq!(person.status, 400, "{}", person.text());
    let own = mia.post(&log, json!({"body": "Mine", "ai_member": "Bot"})).await;
    assert_eq!(own.json()["author"], "Mia", "without `ai` the name is not taken");

    let saved = mia
        .post(&format!("{API}/{i}/workspace/save"), json!({"path": "a.md", "content": "x", "ai_member": "Bot"}))
        .await;
    assert_eq!(saved.status, 201, "{}", saved.text());
    let by_ai = c.get(&format!("{API}/{i}/activity?filter=ai")).await.json();
    let line = &by_ai["items"][0];
    assert_eq!(
        (line["kind"].clone(), line["author"].clone(), line["meta"]["path"].clone()),
        (json!("workspace"), json!("Bot"), json!("a.md"))
    );
}

#[tokio::test]
async fn a_folder_removed_by_hand_is_told_from_one_never_made() {
    guard!("a_folder_removed_by_hand_is_told_from_one_never_made");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);
    let state = async || {
        let r = c.get(&format!("/tickets/{i}/workspace")).await;
        (r.json()["exists"].clone(), r.json()["made"].clone())
    };

    assert_eq!(state().await, (json!(false), json!(false)));
    c.post_empty(&format!("/tickets/{i}/workspace/init")).await.assert_status(200);
    assert_eq!(state().await, (json!(true), json!(true)));
    std::fs::remove_dir_all(s.workspace_root().join(&i)).unwrap();
    assert_eq!(state().await, (json!(false), json!(true)));
    c.post_empty(&format!("/tickets/{i}/workspace/init")).await.assert_status(200);
    assert_eq!(state().await, (json!(true), json!(true)));
}

#[tokio::test]
async fn the_activity_of_a_page_edit_holds_the_changed_lines_however_far_down() {
    guard!("the_activity_of_a_page_edit_holds_the_changed_lines_however_far_down");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);
    let old: Vec<String> = (1..=40).map(|n| format!("line {n} of a page that is long enough to be cut")).collect();
    let mut new = old.clone();
    new[29] = format!("line 30, changed {}", "and long ".repeat(100));

    for body in [old.join("\n"), new.join("\n")] {
        c.patch(&format!("{API}/{i}/page"), json!({"body": body})).await.assert_status(200);
    }

    let activity = c.get(&format!("{API}/{i}/activity?filter=page")).await.json();
    assert_eq!(activity["items"][0]["meta"]["lines"], json!([["-", old[29]], ["+", new[29]]]));
}
