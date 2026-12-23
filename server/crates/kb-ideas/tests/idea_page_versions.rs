//! Two people writing on one idea page: a save made on an old version is refused, and what loses is kept.

mod common;

use common::{API, add_member, create_idea, create_project, id};
use serde_json::{Value, json};
use testkit::{Client, Server, skip_unless_available};

macro_rules! guard {
    ($name:literal) => {
        if !skip_unless_available($name) {
            return;
        }
    };
}

/// A project with two members (Mia, Max), and an idea of it with an empty page.
async fn two_writers(c: &Client) -> String {
    let project = id(&create_project(c).await);
    add_member(c, &project, "Mia", "member").await;
    add_member(c, &project, "Max", "member").await;
    id(&create_idea(c, &project, json!({"title": "Shared"})).await)
}

fn who(c: &Client, name: &str) -> Client {
    c.clone().header("X-Actor", name)
}

async fn page(c: &Client, idea: &str) -> Value {
    c.get(&format!("{API}/{idea}")).await.json()
}

#[tokio::test]
async fn the_second_save_made_on_one_version_is_refused_with_the_first_ones_text() {
    guard!("the_second_save_made_on_one_version_is_refused_with_the_first_ones_text");
    let s = Server::start().await;
    let c = s.client();
    let idea = two_writers(&c).await;
    let path = format!("{API}/{idea}/page");

    let first = who(&c, "Mia").patch(&path, json!({"body": "mia's text", "base_rev": 0})).await;
    let second = who(&c, "Max").patch(&path, json!({"body": "max's text", "title": "Taken", "base_rev": 0})).await;

    assert_eq!((first.status, first.json()["body_rev"].clone()), (200, json!(1)), "{}", first.text());
    assert_eq!(second.status, 409, "{}", second.text());
    let detail = second.json()["detail"].clone();
    assert_eq!(
        (detail["code"].clone(), detail["rev"].clone(), detail["body"].clone(), detail["by"].clone()),
        (json!("page_conflict"), json!(1), json!("mia's text"), json!("Mia"))
    );
    let now = page(&c, &idea).await;
    assert_eq!((now["body"].clone(), now["title"].clone()), (json!("mia's text"), json!("Shared")));
}

#[tokio::test]
async fn only_a_change_of_the_text_can_clash() {
    guard!("only_a_change_of_the_text_can_clash");
    let s = Server::start().await;
    let c = s.client();
    let idea = two_writers(&c).await;
    let path = format!("{API}/{idea}/page");
    c.patch(&path, json!({"body": "one", "base_rev": 0})).await;

    let same_text = c.patch(&path, json!({"body": "one", "base_rev": 0})).await;
    let title_only = c.patch(&path, json!({"title": "New", "base_rev": 0})).await;
    let no_base = c.patch(&path, json!({"body": "from an old client"})).await;

    assert_eq!((same_text.status, title_only.status, no_base.status), (200, 200, 200), "{}", no_base.text());
    assert_eq!(page(&c, &idea).await["body_rev"], json!(2));
}

#[tokio::test]
async fn of_many_saves_on_one_version_exactly_one_gets_through() {
    guard!("of_many_saves_on_one_version_exactly_one_gets_through");
    let s = Server::start().await;
    let c = s.client();
    let idea = two_writers(&c).await;
    let path = format!("{API}/{idea}/page");

    let saves = (0..12).map(|n| {
        let (c, path) = (c.clone(), path.clone());
        tokio::spawn(async move { c.patch(&path, json!({"body": format!("writer {n}"), "base_rev": 0})).await.status })
    });
    let mut statuses = Vec::new();
    for save in saves.collect::<Vec<_>>() {
        statuses.push(save.await.expect("a save"));
    }

    statuses.sort_unstable();
    assert_eq!(statuses.iter().filter(|s| **s == 200).count(), 1, "{statuses:?}");
    assert_eq!(statuses.iter().filter(|s| **s == 409).count(), 11, "{statuses:?}");
}

#[tokio::test]
async fn the_text_that_loses_is_kept_whole_in_the_activity() {
    guard!("the_text_that_loses_is_kept_whole_in_the_activity");
    let s = Server::start().await;
    let c = s.client();
    let idea = two_writers(&c).await;
    let path = format!("{API}/{idea}/page");
    let lost = format!("{}END", "long ".repeat(300));
    c.patch(&path, json!({"body": "kept", "base_rev": 0})).await;

    let answer = who(&c, "Max").patch(&path, json!({"set_aside": lost})).await;

    assert_eq!(answer.status, 200, "{}", answer.text());
    let activity = c.get(&format!("{API}/{idea}/activity")).await.text();
    assert!(activity.contains("Page text set aside") && activity.contains("long END"), "{activity}");
    let now = page(&c, &idea).await;
    assert_eq!((now["body"].clone(), now["body_rev"].clone()), (json!("kept"), json!(1)));
}

#[tokio::test]
async fn every_other_way_of_writing_the_page_raises_its_version() {
    guard!("every_other_way_of_writing_the_page_raises_its_version");
    let s = Server::start().await;
    let c = s.client();
    let project = id(&create_project(&c).await);
    let target = id(&create_idea(&c, &project, json!({"title": "Target"})).await);
    let source = id(&create_idea(&c, &project, json!({"title": "Source"})).await);

    c.patch(&format!("{API}/{target}"), json!({"description": "old route"})).await;
    let after_legacy = page(&c, &target).await["body_rev"].clone();
    let merged = c.post(&format!("{API}/{source}/merge"), json!({"into_id": target})).await;
    let after_merge = page(&c, &target).await["body_rev"].clone();
    c.post_empty(&format!("{API}/{target}/undo-merge")).await;
    let after_undo = page(&c, &target).await["body_rev"].clone();

    assert_eq!(merged.status, 200, "{}", merged.text());
    assert_eq!((after_legacy, after_merge, after_undo), (json!(1), json!(2), json!(3)));
}
