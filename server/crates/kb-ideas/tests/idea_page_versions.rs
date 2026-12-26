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

#[tokio::test]
async fn undoing_a_merge_keeps_what_was_written_since() {
    guard!("undoing_a_merge_keeps_what_was_written_since");
    let s = Server::start().await;
    let c = s.client();
    let target = two_writers(&c).await;
    let untouched = id(&create_idea(&c, &id(&create_project(&c).await), json!({"title": "Quiet"})).await);
    let project = page(&c, &target).await["project_id"].as_str().map(str::to_string).expect("project");
    let first = id(&create_idea(&c, &project, json!({"title": "First"})).await);
    let second = id(&create_idea(&c, &project, json!({"title": "Second"})).await);
    c.patch(&format!("{API}/{target}/page"), json!({"body": "before"})).await;
    c.post(&format!("{API}/{first}/merge"), json!({"into_id": target})).await;
    c.patch(&format!("{API}/{target}/page"), json!({"body": "written after the merge"})).await;

    let undone = c.post_empty(&format!("{API}/{target}/undo-merge")).await;

    assert_eq!(undone.status, 200, "{}", undone.text());
    assert_eq!(page(&c, &target).await["body"], json!("written after the merge"));
    assert_eq!(c.get(&format!("{API}/{first}")).await.json()["stage"], json!("inbox"));
    c.post(&format!("{API}/{second}/merge"), json!({"into_id": untouched})).await;
    c.post_empty(&format!("{API}/{untouched}/undo-merge")).await;
    assert!(set_aside(&c, &untouched).await.is_empty(), "nothing was written, so nothing is set aside");
}

#[tokio::test]
async fn undoing_a_merge_takes_out_only_its_own_text() {
    guard!("undoing_a_merge_takes_out_only_its_own_text");
    let s = Server::start().await;
    let c = s.client();
    let project = id(&create_project(&c).await);
    let idea = |title: &'static str, text: &'static str| {
        let (c, project) = (c.clone(), project.clone());
        async move { id(&create_idea(&c, &project, json!({"title": title, "description": text})).await) }
    };
    let target = idea("Target", "before").await;
    let (first, second, third) =
        (idea("One", "text 1").await, idea("Two", "text 2").await, idea("Three", "text 3").await);
    for source in [&first, &second, &third] {
        let merged = c.post(&format!("{API}/{source}/merge"), json!({"into_id": target})).await;
        assert_eq!(merged.status, 200, "{}", merged.text());
    }
    let merged = page(&c, &target).await["body"].as_str().expect("body").to_string();
    // the third block is changed, and a line is added at each end
    let written = format!("top\n\n{}\n\nlast words", merged.replace("text 3", "text 3, which we tried"));
    // as the page editor saves the heading of a merged text, whose idea is a link
    let written =
        written.replace(&format!("**Merged from {third}: Three**"), &format!("**Merged from** {third}**: Three**"));
    assert!(written.contains("from** "), "{written}");
    c.patch(&format!("{API}/{target}/page"), json!({"body": written})).await;

    // the oldest one first: naming it leaves the later merges alone
    let undone = c.post_empty(&format!("{API}/{target}/undo-merge?source={first}")).await;
    assert_eq!(undone.status, 200, "{}", undone.text());
    let body = undone.json()["body"].as_str().expect("body").to_string();
    assert!(body.starts_with("top\n\nbefore\n\n---\n**Merged from ") && body.ends_with("last words"), "{body}");
    assert!(!body.contains("text 1") && body.contains("text 2") && body.contains("which we tried"), "{body}");

    // the last one was written in: what was written is not thrown away, and the activity says so
    let body = c.post_empty(&format!("{API}/{target}/undo-merge")).await.json()["body"].to_string();
    assert!(body.contains("which we tried") && body.contains("text 2"), "{body}");
    assert!(c.get(&format!("{API}/{target}/activity")).await.text().contains("so it stays"));

    let body = c.post_empty(&format!("{API}/{target}/undo-merge")).await.json()["body"].to_string();
    assert!(!body.contains("text 2") && body.contains("last words"), "{body}");
    for source in [&first, &second, &third] {
        assert_eq!(c.get(&format!("{API}/{source}")).await.json()["stage"], json!("inbox"));
    }
    let nothing = c.post_empty(&format!("{API}/{target}/undo-merge")).await;
    assert_eq!((nothing.status, &nothing.json()["detail"]["code"]), (409, &json!("nothing_to_undo")));
}

#[tokio::test]
async fn an_edit_that_undoing_a_merge_cannot_tell_from_layout_is_kept_in_the_activity() {
    guard!("an_edit_that_undoing_a_merge_cannot_tell_from_layout_is_kept_in_the_activity");
    let s = Server::start().await;
    let c = s.client();
    let project = id(&create_project(&c).await);
    let target = id(&create_idea(&c, &project, json!({"title": "Target", "description": "before"})).await);
    let source = id(&create_idea(&c, &project, json!({"title": "One", "description": "run rm *.log"})).await);
    c.post(&format!("{API}/{source}/merge"), json!({"into_id": target})).await;
    let body = page(&c, &target).await["body"].as_str().expect("body").replace("*.log", ".log");
    c.patch(&format!("{API}/{target}/page"), json!({"body": body})).await;

    let undone = c.post_empty(&format!("{API}/{target}/undo-merge")).await.json();
    assert_eq!(undone["body"], "before");
    let kept = set_aside(&c, &target).await;
    assert!(kept.len() == 1 && kept[0].contains("run rm .log"), "{kept:?}");
}

#[tokio::test]
async fn undoing_a_merge_whose_idea_is_gone_or_back_changes_nothing_it_should_not() {
    guard!("undoing_a_merge_whose_idea_is_gone_or_back_changes_nothing_it_should_not");
    let s = Server::start().await;
    let c = s.client();
    let project = id(&create_project(&c).await);
    let target = id(&create_idea(&c, &project, json!({"title": "Target", "description": "T"})).await);
    let gone = id(&create_idea(&c, &project, json!({"title": "Gone", "description": "only copy"})).await);
    let back = id(&create_idea(&c, &project, json!({"title": "Back", "description": "brought back"})).await);
    c.post(&format!("{API}/{gone}/merge"), json!({"into_id": target})).await;
    c.post(&format!("{API}/{back}/merge"), json!({"into_id": target})).await;
    c.post(&format!("{API}/{back}/stage"), json!({"to": "exploring"})).await;
    c.delete(&format!("{API}/{gone}")).await;

    let undone = c.post_empty(&format!("{API}/{target}/undo-merge")).await;
    assert_eq!(undone.status, 200, "{}", undone.text());
    assert_eq!(c.get(&format!("{API}/{back}")).await.json()["stage"], json!("exploring"));
    let refused = c.post_empty(&format!("{API}/{target}/undo-merge")).await;
    assert_ne!(refused.status, 200);
    assert!(page(&c, &target).await["body"].as_str().expect("body").contains("only copy"));
}

#[tokio::test]
async fn votes_and_saves_at_the_same_moment_do_not_drop_a_text_set_aside() {
    guard!("votes_and_saves_at_the_same_moment_do_not_drop_a_text_set_aside");
    let s = Server::start().await;
    let c = s.client();
    let idea = two_writers(&c).await;
    let path = format!("{API}/{idea}");

    let mut work = tokio::task::JoinSet::new();
    for n in 0..8 {
        let (c, path) = (c.clone(), path.clone());
        work.spawn(
            async move { c.patch(&format!("{path}/page"), json!({"set_aside": format!("kept {n}")})).await.status },
        );
    }
    for name in ["Mia", "Max"] {
        let (c, path) = (who(&c, name), path.clone());
        work.spawn(async move { c.post(&format!("{path}/vote"), json!({"voter": name, "on": true})).await.status });
    }
    while let Some(status) = work.join_next().await {
        assert_eq!(status.expect("request"), 200);
    }

    let mut kept = set_aside(&c, &idea).await;
    kept.sort();
    assert_eq!(kept, (0..8).map(|n| format!("kept {n}")).collect::<Vec<_>>());
}

/// The whole texts the activity of an idea holds because they were replaced.
async fn set_aside(c: &Client, idea: &str) -> Vec<String> {
    page(c, idea).await["activity_trail"]
        .as_array()
        .expect("trail")
        .iter()
        .filter_map(|e| e["meta"]["text"].as_str().map(str::to_string))
        .collect()
}

#[tokio::test]
async fn the_others_are_told_who_is_writing_and_a_viewer_is_never_named() {
    guard!("the_others_are_told_who_is_writing_and_a_viewer_is_never_named");
    let s = Server::start().await;
    let c = s.client();
    let idea = two_writers(&c).await;
    let project = page(&c, &idea).await["project_id"].clone();
    add_member(&c, project.as_str().expect("the idea's project"), "Vera", "viewer").await;
    let path = format!("{API}/{idea}/editing");
    let say = |name: &'static str, typing: bool| {
        let (c, path) = (who(&c, name), path.clone());
        async move {
            let answer = c.post(&path, json!({"typing": typing})).await;
            assert_eq!(answer.status, 200, "{}", answer.text());
            answer.json()["editors"].clone()
        }
    };

    assert_eq!(say("Mia", true).await, json!([]));
    assert_eq!(say("Vera", true).await, json!(["Mia"]), "a viewer is told");
    assert_eq!(say("Max", false).await, json!(["Mia"]), "and is not named herself");
    assert_eq!(c.post(&format!("{API}/IDEA-999/editing"), json!({})).await.status, 404);
}
