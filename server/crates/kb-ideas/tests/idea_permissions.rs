//! Who may change an idea: viewers, strangers, AI actors and other people's words, on the new and the older routes.

mod common;

use common::{API, add_member, create_idea, create_project, exec, id, stage};
use serde_json::{Value, json};
use testkit::{Client, Resp, Server, skip_unless_available};

macro_rules! guard {
    ($name:literal) => {
        if !skip_unless_available($name) {
            return;
        }
    };
}

/// A project with a viewer (Vera), two members (Mia, Max), an admin (Ada) and an AI member (Bot).
async fn team(server: &Server, c: &Client) -> String {
    let project = id(&create_project(c).await);
    add_member(c, &project, "Vera", "viewer").await;
    add_member(c, &project, "Mia", "member").await;
    add_member(c, &project, "Max", "member").await;
    add_member(c, &project, "Ada", "admin").await;
    add_member(c, &project, "Bot", "member").await;
    exec(server, "UPDATE member SET kind = 'ai' WHERE name = ?", &[json!("Bot")]).await;
    project
}

fn who(c: &Client, name: &str) -> Client {
    c.clone().header("X-Actor", name)
}

fn code(response: &Resp) -> Value {
    response.json()["detail"]["code"].clone()
}

#[tokio::test]
async fn a_viewer_and_a_stranger_are_refused_by_every_older_route() {
    guard!("a_viewer_and_a_stranger_are_refused_by_every_older_route");
    let s = Server::start().await;
    let c = s.client();
    let project = team(&s, &c).await;
    let idea = id(&create_idea(&c, &project, json!({"title": "Offline"})).await);
    let added = c.post(&format!("{API}/{idea}/assumptions"), json!({"text": "they want it"})).await.json();
    let assumption = id(&added["assumptions"][0]);
    let before = c.get(&format!("{API}/{idea}")).await.json();

    for name in ["Vera", "Zed"] {
        let as_them = who(&c, name);
        let base = format!("{API}/{idea}");
        let refused = [
            as_them.patch(&base, json!({"title": "mine"})).await,
            as_them.patch(&format!("{base}/status"), json!({"new_status": "approved"})).await,
            as_them.post(&format!("{base}/assumptions"), json!({"text": "x"})).await,
            as_them.patch(&format!("{base}/assumptions/{assumption}"), json!({"status": "validated"})).await,
            as_them.delete(&format!("{base}/assumptions/{assumption}")).await,
            as_them.delete(&base).await,
        ];
        for response in &refused {
            assert_eq!((response.status, code(response)), (403, json!("read_only")), "{name}: {}", response.text());
        }
    }

    let after = c.get(&format!("{API}/{idea}")).await.json();
    for key in ["title", "idea_status", "stage", "assumptions"] {
        assert_eq!(after[key], before[key], "{key}");
    }
    // a missing idea is answered as before, not as a refusal
    let missing = who(&c, "Vera").delete(&format!("{API}/IDEA-999999")).await;
    assert_eq!(missing.status, 404, "{}", missing.text());
}

#[tokio::test]
async fn a_project_without_a_member_list_stays_open_to_everyone() {
    guard!("a_project_without_a_member_list_stays_open_to_everyone");
    let s = Server::start().await;
    let c = s.client();
    let project = id(&create_project(&c).await);
    let idea = id(&create_idea(&c, &project, json!({"title": "Solo"})).await);
    exec(&s, "DELETE FROM member WHERE project_id = ?", &[json!(project)]).await;

    let anybody = who(&c, "Anybody");
    let renamed = anybody.patch(&format!("{API}/{idea}"), json!({"title": "Solo 2"})).await;
    let moved = stage(&anybody, &idea, "exploring", json!({})).await;

    assert_eq!((renamed.status, moved.status), (200, 200), "{} {}", renamed.text(), moved.text());
    assert_eq!(moved.json()["can_edit"], true);
}

#[tokio::test]
async fn only_the_author_the_owner_of_the_idea_or_an_admin_changes_words() {
    guard!("only_the_author_the_owner_of_the_idea_or_an_admin_changes_words");
    let s = Server::start().await;
    let c = s.client();
    let project = team(&s, &c).await;
    let idea = id(&create_idea(&c, &project, json!({"title": "Offline"})).await);
    let base = format!("{API}/{idea}");
    let mia = who(&c, "Mia");
    let comment = id(&mia.post(&format!("{base}/comments"), json!({"body": "mine"})).await.json());
    let entry = id(&mia.post(&format!("{base}/log"), json!({"body": "my note"})).await.json());

    for name in ["Max", "Vera", "Zed", "agent"] {
        let as_them = who(&c, name);
        let refused = [
            as_them.patch(&format!("{base}/comments/{comment}"), json!({"body": "theirs"})).await,
            as_them.delete(&format!("{base}/comments/{comment}")).await,
            as_them.delete(&format!("{base}/microthoughts/{comment}")).await,
            as_them.patch(&format!("{base}/log/{entry}"), json!({"body": "theirs"})).await,
            as_them.patch(&format!("{base}/log/{entry}"), json!({"kind": "finding"})).await,
            as_them.delete(&format!("{base}/log/{entry}")).await,
        ];
        for response in &refused {
            assert_eq!(response.status, 403, "{name}: {}", response.text());
        }
    }
    // pinning is not changing the words
    let pinned = who(&c, "Max").patch(&format!("{base}/log/{entry}"), json!({"pinned": true})).await;
    assert_eq!(pinned.status, 200, "{}", pinned.text());

    // the author, an admin and the board's user may; names are compared without case
    for name in ["mia", "Ada", "user"] {
        let as_them = who(&c, name);
        let a = as_them.patch(&format!("{base}/comments/{comment}"), json!({"body": format!("by {name}")})).await;
        let b = as_them.patch(&format!("{base}/log/{entry}"), json!({"body": format!("by {name}")})).await;
        assert_eq!((a.status, b.status), (200, 200), "{name}: {} {}", a.text(), b.text());
    }
    // so may the idea's owner, until someone else owns it
    let max = who(&c, "Max");
    c.patch(&format!("{base}/page"), json!({"owner": "Max"})).await;
    let as_owner = max.patch(&format!("{base}/log/{entry}"), json!({"body": "by the owner"})).await;
    c.patch(&format!("{base}/page"), json!({"owner": null})).await;
    let after = max.delete(&format!("{base}/log/{entry}")).await;
    assert_eq!((as_owner.status, after.status), (200, 403), "{}", as_owner.text());

    // a viewer's own comment is theirs, on the new and the old route
    let vera = who(&c, "Vera");
    let own = id(&vera.post(&format!("{base}/comments"), json!({"body": "v1"})).await.json());
    let edited = vera.patch(&format!("{base}/comments/{own}"), json!({"body": "v2"})).await;
    let removed = vera.delete(&format!("{base}/comments/{own}")).await;
    let old = vera.post(&format!("{base}/microthoughts"), json!({"text": "old way"})).await.json();
    let old = old["microthoughts"].as_array().expect("microthoughts").last().expect("one").clone();
    let gone = vera.delete(&format!("{base}/microthoughts/{}", id(&old))).await;
    assert_eq!((edited.status, removed.status, gone.status), (200, 204, 200), "{}", gone.text());
}

#[tokio::test]
async fn an_ai_actor_cannot_promote() {
    guard!("an_ai_actor_cannot_promote");
    let s = Server::start().await;
    let c = s.client();
    let project = team(&s, &c).await;
    let idea = id(&create_idea(&c, &project, json!({"title": "Offline"})).await);
    let body = json!({"project_id": project, "title": "built", "acknowledge_not_ready": true});

    // an AI member of another project is still an AI
    let elsewhere = id(&create_project(&c).await);
    add_member(&c, &elsewhere, "Scout", "member").await;
    exec(&s, "UPDATE member SET kind = 'ai' WHERE name = ?", &[json!("Scout")]).await;
    let loose = id(&c.post(API, json!({"title": "No project"})).await.json());
    let outsider = who(&c, "Scout").post(&format!("{API}/{loose}/promote"), body.clone()).await;
    assert_eq!((outsider.status, code(&outsider)), (403, json!("ai_cannot_promote")), "{}", outsider.text());

    for name in ["agent", "Bot", "bot"] {
        let refused = who(&c, name).post(&format!("{API}/{idea}/promote"), body.clone()).await;
        assert_eq!((refused.status, code(&refused)), (403, json!("ai_cannot_promote")), "{name}: {}", refused.text());
    }
    let person = who(&c, "Mia").post(&format!("{API}/{idea}/promote"), body).await;
    assert_eq!(person.status, 201, "{}", person.text());
}

#[tokio::test]
async fn a_closed_idea_refuses_changes_to_its_page_and_its_files() {
    guard!("a_closed_idea_refuses_changes_to_its_page_and_its_files");
    let s = Server::start().await;
    let c = s.client();
    let project = team(&s, &c).await;
    let idea = id(&create_idea(&c, &project, json!({"title": "Old"})).await);
    let base = format!("{API}/{idea}");
    let space = format!("/tickets/{idea}/workspace");
    c.post_empty(&format!("{space}/init")).await;
    stage(&c, &idea, "archived", json!({"archive_reason": "not_now"})).await;

    let mia = who(&c, "Mia");
    let refused = [
        mia.patch(&format!("{base}/page"), json!({"body": "late"})).await,
        mia.patch(&format!("{base}/page"), json!({"title": "late"})).await,
        mia.patch(&format!("{base}/page"), json!({"owner": "Mia"})).await,
        mia.patch(&base, json!({"title": "late"})).await,
        mia.post_empty(&format!("{space}/init")).await,
        mia.post(&format!("{space}/folders"), json!({"path": "late"})).await,
        mia.delete(&format!("{space}/entry?path=keep.md")).await,
    ];
    for response in &refused {
        assert_eq!((response.status, code(response)), (409, json!("idea_closed")), "{}", response.text());
    }
    let kept = mia.patch(&format!("{base}/page"), json!({"workspace_retention": "forever"})).await;
    let read = mia.get(&space).await;
    assert_eq!((kept.status, read.status), (200, 200), "{}", kept.text());

    // staying archived must not be a way to retag it
    let retag = mia.post(&format!("{base}/stage"), json!({"to": "archived", "tags": ["late"]})).await;
    assert_eq!((retag.status, code(&retag)), (409, json!("idea_closed")), "{}", retag.text());

    stage(&c, &idea, "exploring", json!({})).await;
    let again = mia.patch(&format!("{base}/page"), json!({"body": "back"})).await;
    let folder = mia.post(&format!("{space}/folders"), json!({"path": "new"})).await;
    assert_eq!((again.status, folder.status), (200, 200), "{} {}", again.text(), folder.text());
}

#[tokio::test]
async fn a_viewer_cannot_write_an_ideas_files_but_can_write_a_tickets() {
    guard!("a_viewer_cannot_write_an_ideas_files_but_can_write_a_tickets");
    let s = Server::start().await;
    let c = s.client();
    let project = team(&s, &c).await;
    let idea = id(&create_idea(&c, &project, json!({"title": "Files"})).await);
    let space = format!("/tickets/{idea}/workspace");
    let vera = who(&c, "Vera");

    let looked = vera.get(&space).await;
    let refused = [
        vera.post_empty(&format!("{space}/init")).await,
        vera.post_empty(&format!("{space}/open")).await,
        vera.post(&format!("{space}/folders"), json!({"path": "a"})).await,
        vera.delete(&format!("{space}/entry?path=a")).await,
    ];
    for response in &refused {
        assert_eq!((response.status, code(response)), (403, json!("read_only")), "{}", response.text());
    }
    assert_eq!(looked.json()["exists"], false, "{}", looked.text());
    assert_eq!(vera.get(&space).await.json()["exists"], false);

    let ticket = id(&c.post(&format!("/projects/{project}/tickets"), json!({"title": "plain"})).await.json());
    let made = vera.post(&format!("/tickets/{ticket}/workspace/folders"), json!({"path": "d"})).await;
    assert_eq!(made.status, 200, "{}", made.text());
}

#[tokio::test]
async fn people_outside_the_tickets_project_get_its_key_only() {
    guard!("people_outside_the_tickets_project_get_its_key_only");
    let s = Server::start().await;
    let c = s.client();
    let project = team(&s, &c).await;
    let other = id(&create_project(&c).await);
    add_member(&c, &other, "Nga", "member").await;
    let idea = id(&create_idea(&c, &project, json!({"title": "Cross"})).await);
    let body = json!({"project_id": other, "title": "SECRET-title", "acknowledge_not_ready": true});
    let promoted = who(&c, "Mia").post(&format!("{API}/{idea}/promote"), body).await;
    assert_eq!(promoted.status, 201, "{}", promoted.text());
    let ticket = id(&promoted.json()["ticket"]);
    assert!(!promoted.json()["idea"]["ticket"].to_string().contains("SECRET"), "{}", promoted.text());

    for name in ["Vera", "Mia", "Zed"] {
        let shown = who(&c, name).get(&format!("{API}/{idea}")).await.json();
        assert_eq!(shown["ticket"], json!({"id": ticket, "project_id": other}), "{name}");
        let preview = who(&c, name).get(&format!("{API}/{idea}/promote/preview")).await.json();
        assert_eq!(preview["already_promoted_ticket"], json!({"id": ticket}), "{name}");
    }
    for name in ["Nga", "user", "agent"] {
        let shown = who(&c, name).get(&format!("{API}/{idea}")).await.json();
        assert_eq!(shown["ticket"]["title"], "SECRET-title", "{name}");
    }
}

#[tokio::test]
async fn nobody_but_the_boards_user_votes_for_someone_else() {
    guard!("nobody_but_the_boards_user_votes_for_someone_else");
    let s = Server::start().await;
    let c = s.client();
    let project = team(&s, &c).await;
    let idea = id(&create_idea(&c, &project, json!({"title": "Votes"})).await);
    let vote = format!("{API}/{idea}/vote");
    who(&c, "Mia").post(&vote, json!({})).await;

    let taken = who(&c, "Vera").post(&vote, json!({"voter": "Mia", "on": false})).await;
    let added = who(&c, "Vera").post(&vote, json!({"voter": "Max"})).await;
    let own = who(&c, "Vera").post(&vote, json!({"voter": "vera"})).await;
    let by_user = c.post(&vote, json!({"voter": "Max"})).await;

    assert_eq!((taken.status, added.status), (403, 403), "{}", taken.text());
    assert_eq!((own.status, by_user.status), (200, 200), "{}", own.text());
    let voters = c.get(&format!("{API}/{idea}")).await.json()["voters"].to_string();
    assert!(voters.contains("Mia"), "{voters}");
    // another spelling of your own name is not another vote
    who(&c, "Mia").post(&vote, json!({"voter": "MIA"})).await;
    who(&c, "mia").post(&vote, json!({})).await;
    let shown = c.get(&format!("{API}/{idea}")).await.json();
    let mias = shown["voters"].as_array().expect("voters").iter().filter(|v| v.as_str() == Some("Mia")).count();
    assert_eq!((mias, shown["voters"].to_string().contains("mia")), (1, false), "{}", shown["voters"]);
    let voters = c.get(&format!("{API}/{idea}")).await.json()["voters"].to_string();
    assert!(!voters.contains("MIA"), "{voters}");
}

#[tokio::test]
async fn only_an_admin_changes_who_is_in_a_project_and_in_which_role() {
    guard!("only_an_admin_changes_who_is_in_a_project_and_in_which_role");
    let s = Server::start().await;
    let c = s.client();
    let project = team(&s, &c).await;
    let members = format!("/projects/{project}/members");
    let listed = c.get(&members).await.json();
    let vera = id(listed.as_array().expect("members").iter().find(|m| m["name"] == "Vera").expect("Vera"));

    for name in ["Vera", "Mia", "Zed"] {
        let as_them = who(&c, name);
        let refused = [
            as_them.post(&members, json!({"name": "Friend", "role": "admin"})).await,
            as_them.patch(&format!("{members}/{vera}"), json!({"role": "admin"})).await,
            as_them.delete(&format!("{members}/{vera}")).await,
        ];
        for response in &refused {
            assert_eq!(response.status, 403, "{name}: {}", response.text());
        }
    }
    assert_eq!(c.get(&members).await.json(), listed);
    let by_admin = who(&c, "Ada").patch(&format!("{members}/{vera}"), json!({"role": "member"})).await;
    assert_eq!(by_admin.status, 200, "{}", by_admin.text());
}

#[tokio::test]
async fn similar_tickets_are_only_those_of_the_persons_projects() {
    guard!("similar_tickets_are_only_those_of_the_persons_projects");
    let s = Server::start().await;
    let c = s.client();
    let project = team(&s, &c).await;
    let other = id(&create_project(&c).await);
    add_member(&c, &other, "Nga", "member").await;
    let made = c.post(&format!("/projects/{other}/tickets"), json!({"title": "Quarterly zebra invoices"})).await;
    assert_eq!(made.status, 201, "{}", made.text());
    let similar = |name: &'static str| {
        let url = format!("{API}/similar?text=Quarterly%20zebra%20invoices&project_id={other}&kinds=ticket");
        let client = who(&c, name);
        async move { client.get(&url).await.json().to_string() }
    };
    let _ = project;
    assert!(!similar("Mia").await.contains("zebra"));
    assert!(similar("Nga").await.contains("zebra"));
}

#[tokio::test]
async fn a_move_into_a_project_one_can_only_view_needs_a_yes() {
    guard!("a_move_into_a_project_one_can_only_view_needs_a_yes");
    let s = Server::start().await;
    let c = s.client();
    let mine = team(&s, &c).await;
    let other = id(&create_project(&c).await);
    add_member(&c, &other, "Nga", "member").await;
    let i = id(&create_idea(&c, &mine, json!({})).await);
    let mia = c.clone().header("X-Actor", "Mia");
    let path = format!("{API}/{i}/project");

    let refused = mia.put(&path, json!({"project_id": other})).await;
    assert_eq!(refused.status, 409, "{}", refused.text());
    assert_eq!(refused.detail()["code"], "view_only_project");
    assert_eq!(c.get(&format!("{API}/{i}")).await.json()["project_id"], json!(mine));

    // Keep is the other way in
    let keep = json!({"to": "exploring", "project_id": other});
    let refused = mia.post(&format!("{API}/{i}/stage"), keep).await;
    assert_eq!(refused.status, 409, "{}", refused.text());
    assert_eq!(refused.detail()["code"], "view_only_project");

    let moved = mia.put(&path, json!({"project_id": other, "accept_view_only": true})).await;
    assert_eq!(moved.status, 200, "{}", moved.text());
    assert_eq!(moved.json()["project_id"], json!(other));
}
