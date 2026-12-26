//! `tests/test_idea_space_api.py`: REST API of the Idea Space: stages, triage, merge, votes, assumptions, evidence,
//! log, activity, promote.

mod common;

use chrono::{Duration, Utc};
use common::{
    API, add_member, assumption, count, create_idea, create_project, exec, hook_is_registered, id, ready_idea,
    skipped_without_the_hook, stage, text,
};
use serde_json::{Value, json};
use testkit::{Server, skip_unless_available};

macro_rules! guard {
    ($name:literal) => {
        if !skip_unless_available($name) {
            return;
        }
    };
}

fn tomorrow() -> String {
    (Utc::now().date_naive() + Duration::days(1)).format("%Y-%m-%d").to_string()
}

fn ids(rows: &Value) -> Vec<String> {
    rows.as_array().expect("list").iter().map(id).collect()
}

fn code(response: &testkit::Resp) -> Value {
    response.json()["detail"]["code"].clone()
}

/// Open advice for an idea, written straight into the database (asking the AI for it belongs to another crate).
async fn advise(s: &Server, idea_id: &str) {
    let sql = "INSERT INTO idea_advice (id, idea_id, action, reason, confidence, idea_stamp, cost, state, created_at) \
               VALUES (?, ?, 'keep', '', 'high', '', 0, 'open', '2026-12-01T00:00:00')";
    exec(s, sql, &[json!(format!("adv-{idea_id}")), json!(idea_id)]).await;
}

async fn advice_of(s: &Server, idea_id: &str) -> i64 {
    count(s, "SELECT COUNT(*) FROM idea_advice WHERE idea_id = ? AND state = 'open'", &[json!(idea_id)]).await
}

#[tokio::test]
async fn moving_an_idea_clears_the_advice_made_for_its_old_project() {
    guard!("moving_an_idea_clears_the_advice_made_for_its_old_project");
    let s = Server::start().await;
    let c = s.client();
    let p1 = create_project(&c).await;
    let p2 = create_project(&c).await;
    let moved = id(&create_idea(&c, &id(&p1), json!({"title": "Moves", "body": "Kept text"})).await);
    let stays = id(&create_idea(&c, &id(&p1), json!({"title": "Stays"})).await);
    let loose = id(&c.post(API, json!({"title": "Loose"})).await.json());
    for idea in [&moved, &stays, &loose] {
        advise(&s, idea).await;
    }
    let to = |idea: &str| format!("{API}/{idea}/project");

    let unknown = c.put(&to(&moved), json!({"project_id": "nope"})).await;
    let same = c.put(&to(&moved), json!({"project_id": id(&p1)})).await;
    assert_eq!((unknown.status, same.status), (404, 200));
    assert_eq!(advice_of(&s, &moved).await, 1, "neither changed the project");

    let done = c.put(&to(&moved), json!({"project_id": id(&p2)})).await.json();
    assert_eq!(done["project_id"], p2["id"]);
    assert_eq!(advice_of(&s, &moved).await, 0);
    assert_eq!(advice_of(&s, &stays).await, 1, "another idea of the old project keeps its advice");

    c.put(&to(&loose), json!({"project_id": id(&p1)})).await;
    assert_eq!(advice_of(&s, &loose).await, 1, "a first project replaces none");
    c.put(&to(&loose), json!({"project_id": null})).await;
    assert_eq!(advice_of(&s, &loose).await, 0);
}

#[tokio::test]
async fn a_shipped_idea_is_not_moved() {
    guard!("a_shipped_idea_is_not_moved");
    let s = Server::start().await;
    let c = s.client();
    let p1 = create_project(&c).await;
    let p2 = create_project(&c).await;
    let idea = id(&create_idea(&c, &id(&p1), json!({})).await);
    exec(&s, "UPDATE idea_ticket SET stage = 'shipped' WHERE id = ?", &[json!(idea)]).await;

    let refused = c.put(&format!("{API}/{idea}/project"), json!({"project_id": id(&p2)})).await;

    assert_eq!((refused.status, code(&refused)), (409, json!("idea_closed")));
    assert_eq!(c.get(&format!("{API}/{idea}")).await.json()["project_id"], p1["id"]);
}

// ── listing and counts ─────────────────────────────────────────────────────

#[tokio::test]
async fn test_list_by_project_all_and_none_with_filters_and_counts() {
    guard!("test_list_by_project_all_and_none_with_filters_and_counts");
    let s = Server::start().await;
    let c = s.client();
    let p1 = create_project(&c).await;
    let p2 = create_project(&c).await;
    let a = create_idea(&c, &id(&p1), json!({"title": "Alpha cost badge", "tags": ["ai"]})).await;
    let b = create_idea(&c, &id(&p2), json!({"title": "Beta sync"})).await;
    let loose = c.post(API, json!({"title": "Loose note"})).await.json(); // no project
    stage(&c, &id(&a), "exploring", json!({})).await;

    let space = format!("{API}/space");
    let one = c.get_query(&space, &[("project_id", &id(&p1))]).await.json();
    let everything = c.get_query(&space, &[("scope", "all")]).await.json();
    let none = c.get_query(&space, &[("scope", "none")]).await.json();
    let exploring = c.get_query(&space, &[("scope", "all"), ("stage", "exploring")]).await.json();
    let tagged = c.get_query(&space, &[("scope", "all"), ("tag", "ai")]).await.json();
    let found = c.get_query(&space, &[("scope", "all"), ("q", "sync")]).await.json();
    let counts = c.get(&format!("{API}/counts")).await.json();
    let bad = c.get_query(&space, &[("scope", "project")]).await;

    assert_eq!(ids(&one), [id(&a)]);
    let mut all_ids = ids(&everything);
    all_ids.sort();
    let mut expected = vec![id(&a), id(&b), id(&loose)];
    expected.sort();
    assert_eq!(all_ids, expected);
    assert_eq!(ids(&none), [id(&loose)]);
    assert_eq!(ids(&exploring), [id(&a)]);
    assert_eq!(ids(&tagged), [id(&a)]);
    assert_eq!(ids(&found), [id(&b)]);
    assert!(counts["total_inbox"] == 2 && counts["all"]["active"] == 1);
    assert_eq!(counts["none"]["stages"]["inbox"], 1);
    let by_project = |pid: &str| {
        counts["projects"]
            .as_array()
            .expect("projects")
            .iter()
            .find(|x| x["project_id"] == pid)
            .expect("project")
            .clone()
    };
    assert_eq!(by_project(&id(&p1))["stages"]["exploring"], 1);
    assert_eq!(bad.status, 400);
}

#[tokio::test]
async fn test_the_list_puts_the_ideas_closest_to_ready_first() {
    guard!("test_the_list_puts_the_ideas_closest_to_ready_first");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let bare = create_idea(&c, &id(&p), json!({"title": "No assumptions"})).await;
    let (ready, _) = ready_idea(&c, &id(&p), "Validated").await;
    let half = create_idea(&c, &id(&p), json!({"title": "Half"})).await;
    assumption(&c, &id(&half), "one", "low").await;
    let rows = c.get_query(&format!("{API}/space"), &[("project_id", &id(&p))]).await.json();

    assert_eq!(ids(&rows), [id(&ready), id(&half), id(&bare)]);
    let states: Vec<&Value> = rows.as_array().expect("rows").iter().map(|r| &r["readiness"]["state"]).collect();
    assert_eq!(states, ["ready", "growing", "not_started"]);
}

// ── stages ─────────────────────────────────────────────────────────────────

#[tokio::test]
async fn test_keep_park_archive_restore_and_the_rules_around_them() {
    guard!("test_keep_park_archive_restore_and_the_rules_around_them");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = create_idea(&c, &id(&p), json!({})).await;
    let i = id(&idea);
    assert_eq!(idea["stage"], "inbox");
    let tomorrow = tomorrow();

    let kept = stage(&c, &i, "exploring", json!({"via": "Keep", "tags": ["x"]})).await.json();
    let no_date = stage(&c, &i, "parked", json!({})).await;
    let past = stage(&c, &i, "parked", json!({"park_until": "2020-01-01"})).await;
    let parked = stage(&c, &i, "parked", json!({"park_until": tomorrow, "park_note": "later"})).await.json();
    let no_reason = stage(&c, &i, "archived", json!({})).await;
    let archived =
        stage(&c, &i, "archived", json!({"archive_reason": "not_now", "archive_note": "not yet"})).await.json();
    let restored = stage(&c, &i, "exploring", json!({})).await.json();
    let to_building = stage(&c, &i, "building", json!({})).await;
    let bad_reason = c.post(&format!("{API}/{i}/stage"), json!({"to": "archived", "archive_reason": "bored"})).await;

    assert!(kept["stage"] == "exploring" && kept["tags"] == json!(["x"]));
    assert!(no_date.status == 409 && code(&no_date) == "park_needs_date");
    assert_eq!(code(&past), "park_date_past");
    assert_eq!(
        (&parked["stage"], &parked["park_until"], &parked["park_note"]),
        (&json!("parked"), &json!(tomorrow), &json!("later"))
    );
    assert_eq!(code(&no_reason), "archive_needs_reason");
    assert_eq!(
        (&archived["stage"], &archived["archive_reason"], &archived["archive_note"]),
        (&json!("archived"), &json!("not_now"), &json!("not yet"))
    );
    assert!(restored["stage"] == "exploring" && restored["archive_reason"].is_null());
    assert_eq!(code(&to_building), "use_promote");
    assert_eq!(bad_reason.status, 422);
}

#[tokio::test]
async fn test_ready_needs_the_checks_or_force_and_undo_takes_a_move_back() {
    guard!("test_ready_needs_the_checks_or_force_and_undo_takes_a_move_back");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = create_idea(&c, &id(&p), json!({})).await;
    let i = id(&idea);
    assumption(&c, &i, "They pay", "high").await;
    stage(&c, &i, "exploring", json!({})).await;
    let refused = stage(&c, &i, "ready", json!({})).await;
    let forced = stage(&c, &i, "ready", json!({"force": true})).await.json();
    let undone = c.post_empty(&format!("{API}/{i}/undo")).await.json();
    let again = c.post_empty(&format!("{API}/{i}/undo")).await;

    assert_eq!(refused.status, 409);
    assert_eq!(code(&refused), "not_ready");
    assert_eq!(refused.json()["detail"]["readiness"]["high_open"], 1);
    assert_eq!(forced["stage"], "ready");
    assert_eq!(undone["stage"], "exploring");
    assert_eq!(code(&again), "nothing_to_undo");
}

#[tokio::test]
async fn test_park_many_parks_each_with_the_same_date() {
    guard!("test_park_many_parks_each_with_the_same_date");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let mut idea_ids = Vec::new();
    for n in 0..3 {
        idea_ids.push(id(&create_idea(&c, &id(&p), json!({"title": format!("I{n}")})).await));
    }
    let tomorrow = tomorrow();
    let rows = c.post(&format!("{API}/park-many"), json!({"ids": idea_ids, "park_until": tomorrow})).await.json();

    let stages: Vec<&Value> = rows.as_array().expect("rows").iter().map(|r| &r["stage"]).collect();
    assert_eq!(stages, ["parked"; 3]);
    let dates: std::collections::BTreeSet<String> =
        rows.as_array().expect("rows").iter().map(|r| r["park_until"].as_str().expect("date").to_string()).collect();
    assert_eq!(dates, [tomorrow].into_iter().collect());
}

#[tokio::test]
async fn test_a_viewer_can_vote_and_comment_but_not_move_ideas() {
    guard!("test_a_viewer_can_vote_and_comment_but_not_move_ideas");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    add_member(&c, &id(&p), "Vera", "viewer").await;
    add_member(&c, &id(&p), "Mia", "member").await;
    let idea = create_idea(&c, &id(&p), json!({})).await;
    let i = id(&idea);
    let viewer = c.clone().header("X-Actor", "Vera");
    let moved = viewer.post(&format!("{API}/{i}/stage"), json!({"to": "exploring"})).await;
    let voted = viewer.post(&format!("{API}/{i}/vote"), json!({})).await;
    let commented = viewer.post(&format!("{API}/{i}/comments"), json!({"body": "+1"})).await;
    let moved_by_member =
        c.clone().header("X-Actor", "Mia").post(&format!("{API}/{i}/stage"), json!({"to": "exploring"})).await;

    assert!(moved.status == 403 && code(&moved) == "read_only");
    assert!(voted.status == 200 && voted.json()["voters"] == json!(["Vera"]));
    assert!(commented.status == 201 && commented.json()["author"] == "Vera");
    assert_eq!(moved_by_member.status, 200);
}

// ── merge, votes ───────────────────────────────────────────────────────────

#[tokio::test]
async fn test_merge_adds_text_and_votes_and_can_be_undone() {
    guard!("test_merge_adds_text_and_votes_and_can_be_undone");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let target = create_idea(&c, &id(&p), json!({"title": "Cost on card", "description": "T"})).await;
    let source = create_idea(&c, &id(&p), json!({"title": "Cost in members", "description": "S text"})).await;
    c.post(&format!("{API}/{}/vote", id(&source)), json!({"voter": "Lan"})).await;
    c.post(&format!("{API}/{}/vote", id(&target)), json!({"voter": "Tuan"})).await;

    let merged = c.post(&format!("{API}/{}/merge", id(&source)), json!({"into_id": id(&target)})).await.json();
    let source_after = c.get(&format!("{API}/{}", id(&source))).await.json();
    let self_merge = c.post(&format!("{API}/{}/merge", id(&target)), json!({"into_id": id(&target)})).await;
    let undone = c.post_empty(&format!("{API}/{}/undo-merge", id(&target))).await.json();
    let source_back = c.get(&format!("{API}/{}", id(&source))).await.json();
    let nothing = c.post_empty(&format!("{API}/{}/undo-merge", id(&target))).await;

    let body = merged["body"].as_str().expect("body");
    assert!(body.contains(&format!("Merged from {}", id(&source))) && body.contains("S text"));
    let voters = |idea: &Value| -> std::collections::BTreeSet<String> {
        idea["voters"].as_array().expect("voters").iter().map(|v| v.as_str().expect("voter").to_string()).collect()
    };
    assert_eq!(voters(&merged), ["Tuan", "Lan", "user"].iter().map(|s| s.to_string()).collect());
    assert_eq!(source_after["stage"], "archived");
    assert_eq!(source_after["merged_into_id"], target["id"]);
    assert_eq!(source_after["archive_note"], format!("Merged into {}", id(&target)));
    assert_eq!(code(&self_merge), "merge_self");
    assert!(!undone["body"].as_str().expect("body").contains("S text"));
    assert_eq!(voters(&undone), ["Tuan"].iter().map(|s| s.to_string()).collect());
    assert!(source_back["stage"] == "inbox" && source_back["merged_into_id"].is_null());
    assert_eq!(code(&nothing), "nothing_to_undo");
}

#[tokio::test]
async fn a_vote_two_merges_brought_goes_with_the_last_of_them() {
    guard!("a_vote_two_merges_brought_goes_with_the_last_of_them");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    for first_undone in [0, 1] {
        let mut ideas = Vec::new();
        for title in ["Target", "One", "Two"] {
            ideas.push(id(&create_idea(&c, &id(&p), json!({"title": title, "description": title})).await));
        }
        let (target, sources) = (&ideas[0], &ideas[1..]);
        for source in sources {
            c.post(&format!("{API}/{source}/vote"), json!({"voter": "Hoa"})).await;
            c.post(&format!("{API}/{source}/merge"), json!({"into_id": target})).await;
        }
        let undo = |n: usize| format!("{API}/{target}/undo-merge?source={}", sources[n]);

        let one_left = c.post_empty(&undo(first_undone)).await.json();
        assert_eq!(one_left["votes"], 2, "Hoa and the person who merged: {}", one_left["voters"]);
        // the second time Hoa has voted here herself in between: that vote is hers, not the merge's
        for on in [false, true].into_iter().filter(|_| first_undone == 1) {
            c.post(&format!("{API}/{target}/vote"), json!({"voter": "Hoa", "on": on})).await;
        }
        let none_left = c.post_empty(&undo(1 - first_undone)).await.json();
        assert_eq!(none_left["votes"], first_undone, "{}", none_left["voters"]);
    }
}

#[tokio::test]
async fn a_decision_does_not_replace_one_somebody_else_made_first() {
    guard!("a_decision_does_not_replace_one_somebody_else_made_first");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let mut ideas = Vec::new();
    for title in ["Theirs", "Parked", "Waiting"] {
        ideas.push(id(&create_idea(&c, &id(&p), json!({"title": title, "tags": ["old"]})).await));
    }
    let path = format!("{API}/{}", ideas[0]);
    let theirs = c.post(&format!("{path}/stage"), json!({"to": "archived", "archive_reason": "too_big"})).await.json();
    let keep = json!({"to": "exploring", "from": "inbox", "tags": ["mine"], "clear_project": true});
    let archive = json!({"to": "archived", "from": "inbox", "archive_reason": "other"});
    for body in [keep, archive] {
        let refused = c.post(&format!("{path}/stage"), body).await;
        assert_eq!((refused.status, code(&refused)), (409, json!("moved_since")), "{}", refused.text());
        assert!(refused.text().contains("moved to Archived"), "{}", refused.text());
    }
    c.post(&format!("{API}/{}/stage", ideas[1]), json!({"to": "exploring"})).await;
    let merge = json!({"into_id": ideas[2], "from": "inbox"});
    let refused = c.post(&format!("{API}/{}/merge", ideas[1]), merge).await;
    assert_eq!((refused.status, code(&refused)), (409, json!("moved_since")), "{}", refused.text());
    let after = c.get(&path).await.json();
    for field in ["stage", "archive_reason", "stage_changed_at", "tags", "project_id"] {
        assert_eq!(after[field], theirs[field], "{field}");
    }

    let park = json!({"to": "parked", "park_until": "2999-01-01"});
    c.post(&format!("{API}/{}/stage", ideas[1]), park).await;
    let all = json!({"ids": ideas, "park_until": "2998-01-01", "from": "inbox"});
    let parked = c.post(&format!("{API}/park-many"), all).await;
    assert_eq!(ids(&parked.json()), [ideas[2].clone()], "{}", parked.text());
    assert_eq!(c.get(&format!("{API}/{}", ideas[1])).await.json()["park_until"], "2999-01-01");
}

#[tokio::test]
async fn keep_can_take_an_idea_out_of_its_project_and_undo_puts_it_back() {
    guard!("keep_can_take_an_idea_out_of_its_project_and_undo_puts_it_back");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let path = format!("{API}/{}", id(&create_idea(&c, &id(&p), json!({"title": "For everyone"})).await));
    let kept = c.post(&format!("{path}/stage"), json!({"to": "exploring", "clear_project": true})).await.json();
    assert_eq!((kept["stage"].clone(), kept["project_id"].clone()), (json!("exploring"), Value::Null));
    let undone = c.post_empty(&format!("{path}/undo")).await.json();
    assert_eq!((undone["stage"].clone(), undone["project_id"].clone()), (json!("inbox"), p["id"].clone()));
}

#[tokio::test]
async fn a_building_idea_takes_a_merge_in_but_is_not_merged_away() {
    guard!("a_building_idea_takes_a_merge_in_but_is_not_merged_away");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let target = id(&create_idea(&c, &id(&p), json!({"title": "Built", "description": "T"})).await);
    let source = id(&create_idea(&c, &id(&p), json!({"title": "Same", "description": "S text"})).await);
    exec(&s, "UPDATE idea_ticket SET stage = 'building' WHERE id = ?", &[json!(target)]).await;

    let away = c.post(&format!("{API}/{target}/merge"), json!({"into_id": source})).await;
    let merged = c.post(&format!("{API}/{source}/merge"), json!({"into_id": target})).await;

    assert_eq!((away.status, code(&away)), (409, json!("not_allowed")));
    assert_eq!(merged.status, 200, "{}", merged.text());
    assert_eq!(merged.json()["stage"], "building");
    let undone = c.post_empty(&format!("{API}/{target}/undo-merge")).await.json();
    assert_eq!((undone["stage"].clone(), undone["body"].clone()), (json!("building"), json!("T")));
}

#[tokio::test]
async fn undoing_a_keep_takes_back_its_project_and_tags_and_the_place_in_the_inbox() {
    guard!("undoing_a_keep_takes_back_its_project_and_tags_and_the_place_in_the_inbox");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = c.post(API, json!({"title": "No project yet", "tags": ["old"]})).await.json();
    let path = format!("{API}/{}", id(&idea));
    let keep = json!({"to": "exploring", "project_id": id(&p), "tags": ["old", "new"]});

    let kept = c.post(&format!("{path}/stage"), keep.clone()).await.json();
    let undone = c.post_empty(&format!("{path}/undo")).await.json();
    assert_eq!((kept["project_id"].clone(), kept["tags"].clone()), (p["id"].clone(), json!(["old", "new"])));
    for field in ["stage", "project_id", "tags", "stage_changed_at"] {
        assert_eq!(undone[field], idea[field], "{field}");
    }

    // tags written after the decision are not the undo's to take
    c.post(&format!("{path}/stage"), keep).await;
    c.patch(&format!("{path}/page"), json!({"tags": ["mine"]})).await;
    let undone = c.post_empty(&format!("{path}/undo")).await.json();
    assert_eq!((undone["stage"].clone(), undone["tags"].clone()), (json!("inbox"), json!(["mine"])));
}

#[tokio::test]
async fn an_undo_that_names_its_move_leaves_a_later_one_alone() {
    guard!("an_undo_that_names_its_move_leaves_a_later_one_alone");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let path = format!("{API}/{}", id(&create_idea(&c, &id(&p), json!({"title": "Two people"})).await));
    let kept = c.post(&format!("{path}/stage"), json!({"to": "exploring"})).await.json();
    let theirs = c.post(&format!("{path}/stage"), json!({"to": "ready", "force": true})).await.json();
    let at = |idea: &Value| idea["stage_changed_at"].as_str().expect("time").replace('+', "%2B");

    let refused = c.post_empty(&format!("{path}/undo?at={}", at(&kept))).await;
    assert_eq!((refused.status, code(&refused)), (409, json!("nothing_to_undo")));
    assert_eq!(c.get(&path).await.json()["stage"], "ready");
    let undone = c.post_empty(&format!("{path}/undo?at={}", at(&theirs))).await;
    assert_eq!(undone.json()["stage"], "exploring");
}

#[tokio::test]
async fn parking_several_ideas_parks_all_or_none() {
    guard!("parking_several_ideas_parks_all_or_none");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let one = id(&create_idea(&c, &id(&p), json!({"title": "Waiting"})).await);
    let gone = id(&create_idea(&c, &id(&p), json!({"title": "Archived meanwhile"})).await);
    c.post(&format!("{API}/{gone}/stage"), json!({"to": "archived", "archive_reason": "other"})).await;

    let body = json!({"ids": [one, gone], "park_until": "2999-01-01"});
    let refused = c.post(&format!("{API}/park-many"), body).await;

    assert_eq!((refused.status, code(&refused)), (409, json!("not_allowed")));
    assert_eq!(c.get(&format!("{API}/{one}")).await.json()["stage"], "inbox");
}

#[tokio::test]
async fn an_idea_back_from_parked_enters_the_inbox_the_day_it_returns() {
    guard!("an_idea_back_from_parked_enters_the_inbox_the_day_it_returns");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = id(&create_idea(&c, &id(&p), json!({"title": "Voice notes"})).await);
    let old = kb_base::time::iso(&(Utc::now() - Duration::days(40)));
    c.post(&format!("{API}/{idea}/stage"), json!({"to": "parked", "park_until": "2999-01-01", "park_note": "wait"}))
        .await;
    exec(
        &s,
        "UPDATE idea_ticket SET park_until = '2020-01-01', created_at = ?, stage_changed_at = ? WHERE id = ?",
        &[json!(old), json!(old), json!(idea)],
    )
    .await;

    let rows = c.get(&format!("{API}/space?scope=all&stage=inbox")).await.json();

    let row = &rows.as_array().expect("rows")[0];
    assert_eq!((row["stage"].clone(), row["park_note"].clone()), (json!("inbox"), json!("wait")));
    assert!(row["stage_changed_at"].as_str().expect("time") > old.as_str(), "{row}");
    assert_eq!(row["warnings"], json!([]), "it has not been waiting for 40 days");
}

#[tokio::test]
async fn test_a_merge_cannot_be_undone_after_ten_minutes() {
    guard!("test_a_merge_cannot_be_undone_after_ten_minutes");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let target = create_idea(&c, &id(&p), json!({"title": "A"})).await;
    let source = create_idea(&c, &id(&p), json!({"title": "B"})).await;
    c.post(&format!("{API}/{}/merge", id(&source)), json!({"into_id": id(&target)})).await;
    let old = kb_base::time::iso(&(Utc::now() - Duration::minutes(11)));
    let row = text(&s, "SELECT merge_undo FROM idea_ticket WHERE id = ?", &[json!(id(&target))]).await.expect("undo");
    let mut undo: Value = serde_json::from_str(&row).expect("json");
    undo["at"] = json!(old);
    exec(
        &s,
        "UPDATE idea_ticket SET merge_undo = ? WHERE id = ?",
        &[json!(kb_base::pyjson::dumps(&undo)), json!(id(&target))],
    )
    .await;
    let late = c.post_empty(&format!("{API}/{}/undo-merge", id(&target))).await;

    assert!(late.status == 409 && code(&late) == "undo_expired");
}

#[tokio::test]
async fn test_one_vote_per_person_and_it_can_be_taken_back() {
    guard!("test_one_vote_per_person_and_it_can_be_taken_back");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);
    c.post(&format!("{API}/{i}/vote"), json!({"voter": "Lan"})).await;
    let twice = c.post(&format!("{API}/{i}/vote"), json!({"voter": "Lan"})).await.json();
    let back = c.post(&format!("{API}/{i}/vote"), json!({"voter": "Lan", "on": false})).await.json();

    assert!(twice["votes"] == 1 && back["votes"] == 0);
}

// ── assumptions, tests, evidence ───────────────────────────────────────────

#[tokio::test]
async fn test_a_test_ticket_is_linked_both_ways_and_asks_when_it_is_closed() {
    guard!("test_a_test_ticket_is_linked_both_ways_and_asks_when_it_is_closed");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = create_idea(&c, &id(&p), json!({})).await;
    let a = assumption(&c, &id(&idea), "They pay", "high").await;
    let url = format!("{API}/{}/assumption-records/{}", id(&idea), id(&a));
    let made = c.post(&format!("{url}/test-ticket"), json!({"title": "Ask 3 members"})).await;
    let again = c.post(&format!("{url}/test-ticket"), json!({})).await;
    let ticket = made.json()["ticket"].clone();
    let by_ticket = c.get(&format!("{API}/by-ticket/{}", id(&ticket))).await.json();
    c.patch(&format!("/tickets/{}", id(&ticket)), json!({"status": "done"})).await;
    let after = c.get(&format!("{API}/{}", id(&idea))).await.json();
    let resolved = c.post(&format!("{url}/resolve"), json!({"outcome": "disproved"})).await.json();
    let loose = c.post(API, json!({"title": "No project"})).await.json();
    let la = assumption(&c, &id(&loose), "x", "high").await;
    let needs = c.post(&format!("{API}/{}/assumption-records/{}/test-ticket", id(&loose), id(&la)), json!({})).await;

    assert_eq!(made.status, 201);
    assert_eq!(made.json()["idea"]["assumptions"][0]["state"], "testing");
    assert_eq!(made.json()["idea"]["assumptions"][0]["test_ticket_id"], ticket["id"]);
    assert_eq!(ticket["tests_assumption_id"], a["id"]);
    assert_eq!(code(&again), "already_has_test");
    assert_eq!(by_ticket["tests"]["assumption_id"], a["id"]);
    let asks = after["activity_trail"].as_array().expect("trail").iter().any(|e| e["meta"]["asks"] == true);
    if !asks && testkit::target() == testkit::Target::Rust && !hook_is_registered(&c).await {
        skipped_without_the_hook("test_a_test_ticket_is_linked_both_ways_and_asks_when_it_is_closed");
    } else {
        assert!(asks, "closing the test ticket asks what it showed");
    }
    assert_eq!(resolved["assumptions"][0]["state"], "disproved");
    assert_eq!(resolved["readiness"]["state"], "at_risk");
    assert_eq!(code(&needs), "needs_project");
}

#[tokio::test]
async fn a_test_ticket_asked_twice_with_one_request_key_is_one_ticket() {
    guard!("a_test_ticket_asked_twice_with_one_request_key_is_one_ticket");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = create_idea(&c, &id(&p), json!({})).await;
    let a = assumption(&c, &id(&idea), "They pay", "high").await;
    let url = format!("{API}/{}/assumption-records/{}/test-ticket", id(&idea), id(&a));
    let sent = json!({"title": "Ask 3 members", "request_key": "k1"});

    // the second call starts before the first has answered
    let (first, second) = tokio::join!(c.post(&url, sent.clone()), c.post(&url, sent.clone()));
    let again = c.post(&url, sent.clone()).await;
    let other_words = c.post(&url, json!({"title": "Ask 5 members", "request_key": "k1"})).await;
    let other_key = c.post(&url, json!({"title": "Ask 3 members", "request_key": "k2"})).await;

    for r in [&first, &second, &again] {
        assert_eq!(r.status, 201, "{}", r.text());
        assert_eq!(r.json()["ticket"]["id"], first.json()["ticket"]["id"]);
        assert_eq!(r.json()["idea"]["assumptions"][0]["test_ticket_id"], first.json()["ticket"]["id"]);
    }
    assert_eq!(code(&other_words), "request_key_used");
    assert_eq!(code(&other_key), "already_has_test");
    let tickets = c.get(&format!("/projects/{}/tickets", id(&p))).await.json();
    assert_eq!(tickets.as_array().expect("tickets").len(), 1);
}

#[tokio::test]
async fn a_dropped_ticket_that_was_restored_is_not_called_dropped() {
    guard!("a_dropped_ticket_that_was_restored_is_not_called_dropped");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = id(&ready_idea(&c, &id(&p), "Restored").await.0);
    let url = format!("{API}/{idea}");
    c.post(&format!("{url}/promote"), json!({})).await;
    let ticket = c.get(&url).await.json()["promoted_to_ticket_id"].as_str().unwrap().to_string();
    let status = async |fields: Value| c.patch(&format!("/tickets/{ticket}"), fields).await.status;

    assert_eq!(status(json!({"status": "wont_do", "wont_do_reason": "no time"})).await, 200);
    assert_eq!(c.get(&url).await.json()["former_ticket"], "dropped");
    // parked, the idea does not take its ticket back
    c.post(&format!("{url}/stage"), json!({"to": "parked", "park_until": "2099-01-01"})).await;
    assert_eq!(status(json!({"status": "todo"})).await, 200);
    let back = c.post(&format!("{url}/stage"), json!({"to": "exploring"})).await.json();
    assert_eq!((&back["stage"], &back["former_ticket_id"]), (&json!("exploring"), &json!(ticket)));
    assert!(back["former_ticket"].is_null());
}

#[tokio::test]
async fn a_closed_test_waits_for_its_answer() {
    guard!("a_closed_test_waits_for_its_answer");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = id(&create_idea(&c, &id(&p), json!({})).await);
    let a = id(&assumption(&c, &idea, "They pay", "high").await);
    let url = format!("{API}/{idea}/assumption-records/{a}");
    let ticket = id(&c.post(&format!("{url}/test-ticket"), json!({})).await.json()["ticket"]);
    let status = async |to: &str| c.patch(&format!("/tickets/{ticket}"), json!({"status": to})).await;
    let waiting = async || c.get(&format!("{API}/{idea}")).await.json()["closed_tests"].clone();
    let asked = json!([{"assumption_id": a, "ticket_id": ticket}]);

    assert!(waiting().await.is_null(), "the test is still open");
    status("done").await;
    assert_eq!(waiting().await, asked);
    status("in-progress").await;
    assert!(waiting().await.is_null(), "the test was reopened");
    status("done").await;
    let unsure = c.post(&format!("{url}/resolve"), json!({"outcome": "unsure"})).await.json();
    assert_eq!(unsure["assumptions"][0]["state"], "testing");
    assert!(unsure["closed_tests"].is_null(), "not sure yet: it does not ask again by itself");
    status("in-progress").await;
    let dropped = json!({"status": "wont_do", "wont_do_reason": "no time"});
    assert_eq!(c.patch(&format!("/tickets/{ticket}"), dropped).await.status, 200);
    assert_eq!(waiting().await, asked, "closed again, it asks again");
    let yes = c.post(&format!("{url}/resolve"), json!({"outcome": "validated"})).await.json();
    assert_eq!(yes["assumptions"][0]["state"], "validated");
    assert!(yes["closed_tests"].is_null());
}

#[tokio::test]
async fn one_change_of_impact_and_status_is_judged_once() {
    guard!("one_change_of_impact_and_status_is_judged_once");
    let s = Server::start().await;
    let c = s.client();
    let p = id(&create_project(&c).await);
    let i = id(&create_idea(&c, &p, json!({})).await);
    c.post(&format!("{API}/{i}/stage"), json!({"to": "exploring"})).await;
    let done = assumption(&c, &i, "People pay", "high").await;
    let open = assumption(&c, &i, "They come back", "high").await;
    c.patch(&format!("{API}/{i}/assumption-records/{}", id(&done)), json!({"status": "validated"})).await;
    let before = c.get(&format!("{API}/{i}")).await.json();
    // lower alone would make the idea ready; disproved as well, it is not
    let url = format!("{API}/{i}/assumption-records/{}", id(&open));
    let after = c.patch(&url, json!({"impact": "medium", "status": "disproved"})).await.json();
    let trail = |of: &Value| of["activity_trail"].as_array().expect("trail").clone();
    let added: Vec<String> = trail(&after)[trail(&before).len()..]
        .iter()
        .map(|e| e["label"].as_str().unwrap_or_default().to_string())
        .collect();
    assert_eq!(after["stage"], "exploring");
    assert!(!added.iter().any(|label| label.starts_with("Stage:")), "{added:?}");
    assert_eq!(added.iter().filter(|label| label.starts_with("Assumption")).count(), 1, "{added:?}");
}

#[tokio::test]
async fn an_existing_ticket_can_be_linked_as_the_test_and_unlinked() {
    guard!("an_existing_ticket_can_be_linked_as_the_test_and_unlinked");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = id(&create_idea(&c, &id(&p), json!({})).await);
    let a = id(&assumption(&c, &idea, "They pay", "high").await);
    let b = id(&assumption(&c, &idea, "They stay", "low").await);
    let url = async |aid: &str| format!("{API}/{idea}/assumption-records/{aid}");
    let made = c.post(&format!("/projects/{}/tickets", id(&p)), json!({"title": "Ask 3 members"})).await.json();
    let ticket = id(&made);
    let link = async |aid: &str, to: Value| c.patch(&url(aid).await, json!({"test_ticket_id": to})).await;
    let tests = async || c.get(&format!("/tickets/{ticket}")).await.json()["tests_assumption_id"].clone();

    let linked = link(&a, json!(ticket)).await.json();
    assert_eq!(linked["assumptions"][0]["test_ticket_id"], json!(ticket));
    assert_eq!(linked["assumptions"][0]["state"], "testing", "an untested assumption with a test is being tested");
    assert_eq!(tests().await, json!(a), "the ticket knows what it tests");
    let last = linked["activity_trail"].as_array().expect("trail").last().expect("entry").clone();
    assert_eq!(last["label"], json!(format!("Test ticket {ticket} linked to “They pay”")));
    assert_eq!((&last["meta"]["from"], &last["meta"]["to"]), (&json!("untested"), &json!("testing")));

    // a second assumption on the same ticket does not take the ticket from the first
    link(&b, json!(ticket)).await;
    assert_eq!(tests().await, json!(a));
    link(&b, Value::Null).await;
    assert_eq!(tests().await, json!(a));

    let unlinked = link(&a, Value::Null).await.json();
    assert!(unlinked["assumptions"][0]["test_ticket_id"].is_null());
    assert!(tests().await.is_null(), "the ticket no longer tests it");
    assert_eq!(link(&a, json!("KAN-999")).await.status, 404);

    // unlinked or deleted, the first hands the ticket on to the other assumption that uses it
    link(&a, json!(ticket)).await;
    link(&b, json!(ticket)).await;
    link(&a, Value::Null).await;
    assert_eq!(tests().await, json!(b), "the ticket still tests the other one");
    link(&a, json!(ticket)).await;
    assert!(c.delete(&format!("{API}/{idea}/assumptions/{b}")).await.status < 300);
    assert_eq!(tests().await, json!(a), "a deleted one hands it on too");

    // what is settled stays settled when a ticket is linked
    c.patch(&url(&a).await, json!({"status": "validated"})).await;
    assert_eq!(link(&a, json!(ticket)).await.json()["assumptions"][0]["state"], "validated");
}

#[tokio::test]
async fn the_same_evidence_is_kept_once_on_an_assumption() {
    guard!("the_same_evidence_is_kept_once_on_an_assumption");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);
    let a1 = id(&assumption(&c, &i, "one", "high").await);
    let a2 = id(&assumption(&c, &i, "two", "low").await);
    let add = async |ids: Value, kind: &str| {
        let body = json!({"assumption_ids": ids, "kind": kind, "ref": " comment:c1 ", "title": "“Yes”"});
        c.post(&format!("{API}/{i}/evidence"), body).await
    };

    assert_eq!(add(json!([a1, a1]), "comment").await.json()["evidence_count"], 1);
    let again = add(json!([a1]), "comment").await;
    assert_eq!((again.status, &again.json()["evidence_count"]), (201, &json!(1)));
    let trail = |idea: &Value| idea["activity_trail"].as_array().expect("trail").len();
    let before = trail(&again.json());
    // the other assumption still gets it, and another kind is another piece
    let both = add(json!([a1, a2]), "comment").await.json();
    assert_eq!((&both["evidence_count"], trail(&both)), (&json!(2), before + 1));
    assert_eq!(add(json!([a1]), "note").await.json()["evidence_count"], 3);
    // a drawing that was renamed since is still that drawing
    let draw = async |aid: &str, line: &str| {
        let body = json!({"assumption_ids": [aid], "kind": "sketch", "ref": line, "title": line});
        c.post(&format!("{API}/{i}/evidence"), body).await.json()["evidence_count"].clone()
    };
    assert_eq!(draw(&a1, "![Old](sketch:sk_0123abcd)").await, 4);
    assert_eq!(draw(&a1, "![New](sketch:sk_0123abcd)").await, 4);
    assert_eq!(draw(&a2, "![New](sketch:sk_0123abcd)").await, 5);
    let listed = c.get(&format!("{API}/{i}/evidence")).await.json();
    let sketches = listed.as_array().expect("list").iter().filter(|e| e["kind"] == "sketch").count();
    assert_eq!(sketches, 1, "one card for one drawing");
}

#[tokio::test]
async fn test_evidence_can_support_several_assumptions_and_be_removed() {
    guard!("test_evidence_can_support_several_assumptions_and_be_removed");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);
    let a1 = assumption(&c, &i, "one", "high").await;
    let a2 = assumption(&c, &i, "two", "low").await;
    let added = c
        .post(
            &format!("{API}/{i}/evidence"),
            json!({
                "assumption_ids": [id(&a1), id(&a2)],
                "kind": "link",
                "ref": "https://example.com/x",
                "title": "Pricing page",
            }),
        )
        .await;
    let listed = c.get(&format!("{API}/{i}/evidence")).await.json();
    let first = listed[0]["ids"][0].as_str().expect("evidence id").to_string();
    let removed = c.delete(&format!("{API}/{i}/evidence/{first}")).await;
    let unknown =
        c.post(&format!("{API}/{i}/evidence"), json!({"assumption_ids": ["nope"], "kind": "link", "ref": "x"})).await;

    assert!(added.status == 201 && added.json()["evidence_count"] == 2);
    assert!(
        listed.as_array().expect("list").len() == 1 && listed[0]["assumptions"].as_array().expect("list").len() == 2
    );
    assert_eq!(removed.json()["evidence_count"], 1);
    assert_eq!(unknown.status, 404);
}

#[tokio::test]
async fn evidence_put_back_by_who_removed_it_keeps_its_author_and_time() {
    guard!("evidence_put_back_by_who_removed_it_keeps_its_author_and_time");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);
    let a1 = assumption(&c, &i, "one", "high").await;
    add_member(&c, &id(&p), "Mia", "member").await;
    let piece = json!({"assumption_ids": [id(&a1)], "kind": "note", "ref": "heard it twice"});
    let added = c.clone().header("X-Actor", "Mia").post(&format!("{API}/{i}/evidence"), piece.clone()).await;
    assert_eq!(added.status, 201, "{}", added.json());
    let first = c.get(&format!("{API}/{i}/evidence")).await.json()[0].clone();
    let evidence = first["ids"][0].as_str().expect("evidence id").to_string();
    c.delete(&format!("{API}/{i}/evidence/{evidence}")).await;
    c.post(&format!("{API}/{i}/evidence"), piece).await;
    let back = c.get(&format!("{API}/{i}/evidence")).await.json()[0].clone();

    assert_eq!(back["created_by"], "Mia");
    assert_eq!(back["created_at"], first["created_at"]);

    // removed again and added with a title of one's own: that is a new piece, by who adds it now
    let evidence = back["ids"][0].as_str().expect("evidence id").to_string();
    c.delete(&format!("{API}/{i}/evidence/{evidence}")).await;
    let titled = json!({"assumption_ids": [id(&a1)], "kind": "note", "ref": "heard it twice", "title": "Mine"});
    c.post(&format!("{API}/{i}/evidence"), titled).await;
    assert_ne!(c.get(&format!("{API}/{i}/evidence")).await.json()[0]["created_by"], "Mia");
}

// ── comments, log, activity ────────────────────────────────────────────────

#[tokio::test]
async fn a_comment_posted_as_ai_is_kept_as_ai() {
    guard!("a_comment_posted_as_ai_is_kept_as_ai");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);
    let ai = c.post(&format!("{API}/{i}/comments"), json!({"body": "from the agent", "ai": true})).await.json();
    let mine = c.post(&format!("{API}/{i}/comments"), json!({"body": "from me"})).await.json();
    assert_eq!((&ai["ai"], &mine["ai"]), (&json!(true), &json!(false)));

    // an AI rewriting its own comment sends no flag and keeps the mark; a person who rewrites it takes the words over
    let writer = c.clone().header("X-Actor", "Idea AI");
    let posted = writer.post(&format!("{API}/{i}/comments"), json!({"body": "draft", "ai": true})).await.json();
    let address = format!("{API}/{i}/comments/{}", id(&posted));
    let again = writer.patch(&address, json!({"body": "![x](https://example.com/p.png)"})).await.json();
    assert_eq!(again["ai"], json!(true), "{again}");
    let theirs = c.patch(&address, json!({"body": "my own words"})).await.json();
    assert_eq!(theirs["ai"], json!(false), "{theirs}");

    // an edit that says nothing keeps the mark while a picture from outside is still in the text
    let id = ai["id"].as_str().unwrap().to_string();
    let edit = |text: &str| json!({"body": text});
    let kept = c.patch(&format!("{API}/{i}/comments/{id}"), edit("v2 ![p](http://probe.invalid/a.png)")).await.json();
    assert_eq!(kept["ai"], true);
    let kept = c.patch(&format!("{API}/{i}/comments/{id}"), edit("v2 ![p](https:&#47;&#47;probe.invalid/a.png)")).await;
    assert_eq!(kept.json()["ai"], true);
    // linked rather than shown, it loads nothing: the edit is the person's
    let theirs =
        c.patch(&format!("{API}/{i}/comments/{id}"), edit("v3 ! [p](http://probe.invalid/a.png)")).await.json();
    assert_eq!(theirs["ai"], false);
}

#[tokio::test]
async fn test_comments_and_the_research_log() {
    guard!("test_comments_and_the_research_log");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);
    let a = assumption(&c, &i, "They pay", "high").await;
    let comment = c.post(&format!("{API}/{i}/comments"), json!({"body": "hello"})).await.json();
    let edited = c.patch(&format!("{API}/{i}/comments/{}", id(&comment)), json!({"body": "hi"})).await.json();
    let entry = c
        .post(&format!("{API}/{i}/log"), json!({"kind": "finding", "body": "5 of 8 checked", "assumption_id": id(&a)}))
        .await
        .json();
    c.post(&format!("{API}/{i}/log"), json!({"kind": "note", "body": "later"})).await;
    let pinned = c.patch(&format!("{API}/{i}/log/{}", id(&entry)), json!({"pinned": true})).await.json();
    let log = c.get(&format!("{API}/{i}/log")).await.json();
    let evidence =
        c.post(&format!("{API}/{i}/log/{}/evidence", id(&entry)), json!({"assumption_id": id(&a)})).await.json();
    c.delete(&format!("{API}/{i}/comments/{}", id(&comment))).await;
    let gone = c.get(&format!("{API}/{i}/comments")).await.json();
    let bad = c.post(&format!("{API}/{i}/log"), json!({"kind": "gossip", "body": "x"})).await;
    stage(&c, &i, "archived", json!({"archive_reason": "other"})).await;
    let closed = c.post(&format!("{API}/{i}/log"), json!({"kind": "note", "body": "x"})).await;

    assert!(comment["author"] == "user" && edited["body"] == "hi");
    assert!(pinned["pinned"] == true && log[0]["id"] == entry["id"]);
    assert_eq!(evidence["assumptions"][0]["evidence"][0]["kind"], "note");
    assert_eq!(gone, json!([]));
    assert_eq!(bad.status, 422);
    assert!(closed.status == 409 && code(&closed) == "idea_closed");
}

#[tokio::test]
async fn test_activity_has_authors_kinds_and_filter_counts() {
    guard!("test_activity_has_authors_kinds_and_filter_counts");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);
    assumption(&c, &i, "They pay", "high").await;
    stage(&c, &i, "exploring", json!({"via": "Keep"})).await;
    c.patch(&format!("{API}/{i}/page"), json!({"body": "new text", "ai": true})).await;
    let activity = format!("{API}/{i}/activity");
    let everything = c.get(&activity).await.json();
    let staged = c.get_query(&activity, &[("filter", "stage")]).await.json();
    let ai = c.get_query(&activity, &[("filter", "ai")]).await.json();
    let bad = c.get_query(&activity, &[("filter", "nope")]).await;

    // the assumption also changed the readiness, which has an entry of its own under Stage
    assert_eq!(everything["counts"]["all"], 5);
    assert!(everything["counts"]["assumptions"] == 1 && everything["counts"]["page"] == 1);
    let to: Vec<Value> = staged["items"].as_array().expect("items").iter().map(|e| e["meta"]["to"].clone()).collect();
    assert_eq!(to, [json!("exploring"), json!("growing"), Value::Null]);
    let kinds: Vec<&Value> = staged["items"].as_array().expect("items").iter().map(|e| &e["kind"]).collect();
    assert_eq!(kinds, ["stage", "readiness", "created"]);
    assert!(everything["items"].as_array().expect("items").iter().all(|e| e["author"] == "user"));
    assert!(ai["items"].as_array().expect("items").len() == 1 && ai["items"][0]["kind"] == "page");
    assert_eq!(bad.status, 422);
}

#[tokio::test]
async fn an_impact_change_says_from_what_it_was_to_what() {
    guard!("an_impact_change_says_from_what_it_was_to_what");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);
    let a = id(&assumption(&c, &i, "They pay", "low").await);
    let edited = c.patch(&format!("{API}/{i}/assumption-records/{a}"), json!({"impact": "high"})).await.json();
    let entry = edited["activity_trail"].as_array().expect("trail").iter().rev();
    let entry = entry.clone().find(|e| e["kind"] == "assumption").expect("entry");
    assert_eq!(entry["label"], "Assumption edited");
    assert_eq!((&entry["meta"]["impact_from"], &entry["meta"]["impact_to"]), (&json!("low"), &json!("high")));
    // with the status changed in the same edit, the trail says the status: the impact would hide it
    let both = json!({"impact": "medium", "status": "validated"});
    let edited = c.patch(&format!("{API}/{i}/assumption-records/{a}"), both).await.json();
    let entry = edited["activity_trail"].as_array().expect("trail").iter().rev();
    let entry = entry.clone().find(|e| e["kind"] == "assumption").expect("entry");
    assert_eq!((&entry["meta"]["to"], entry["meta"].get("impact_from")), (&json!("validated"), None));
}

// ── promote and the ticket side ────────────────────────────────────────────

#[tokio::test]
async fn test_promote_preview_then_create_builds_the_ticket_from_the_idea() {
    guard!("test_promote_preview_then_create_builds_the_ticket_from_the_idea");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea =
        create_idea(&c, &id(&p), json!({"title": "Cost badge", "problem_statement": "People ask the cost"})).await;
    let i = id(&idea);
    let done = assumption(&c, &i, "Fits on the card", "low").await;
    let open = assumption(&c, &i, "Price table stays current", "high").await;
    c.patch(&format!("{API}/{i}/assumption-records/{}", id(&done)), json!({"status": "validated"})).await;
    c.post(&format!("{API}/{i}/vote"), json!({"voter": "Lan"})).await;
    c.post(&format!("{API}/{i}/vote"), json!({"voter": "Hoa"})).await;
    stage(&c, &i, "exploring", json!({})).await;

    let preview = c.get(&format!("{API}/{i}/promote/preview")).await.json();
    let no_ack = c.post(&format!("{API}/{i}/promote"), json!({})).await;
    let made = c.post(&format!("{API}/{i}/promote"), json!({"acknowledge_not_ready": true})).await;
    let again = c.post(&format!("{API}/{i}/promote"), json!({"acknowledge_not_ready": true})).await;
    let ticket = made.json()["ticket"].clone();
    let context = c.get(&format!("{API}/by-ticket/{}", id(&ticket))).await.json();
    let listed = c.get(&format!("/projects/{}/tickets", id(&p))).await.json();

    assert!(preview["can_promote"] == true && preview["not_ready"]["high_open"] == 1);
    let checklist: Vec<&Value> =
        preview["draft"]["checklist"].as_array().expect("list").iter().map(|x| &x["text"]).collect();
    assert_eq!(checklist, [&open["text"]]);
    assert_eq!(preview["draft"]["confirmed"], json!(["Fits on the card"]));
    assert_eq!(preview["draft"]["demand"], "2 people want this");
    assert!(preview["draft"]["description"].as_str().expect("text").contains("### Already confirmed"));
    assert!(no_ack.status == 409 && code(&no_ack) == "not_ready");
    assert_eq!(made.status, 201);
    assert_eq!(made.json()["idea"]["stage"], "building");
    assert_eq!(made.json()["idea"]["ticket"]["id"], ticket["id"]);
    assert_eq!(ticket["from_idea_id"], i.as_str());
    let sub_tasks: Vec<&Value> = ticket["sub_tasks"].as_array().expect("list").iter().map(|x| &x["text"]).collect();
    assert_eq!(sub_tasks, [&open["text"]]);
    assert_eq!(code(&again), "already_promoted");
    assert_eq!(context["from_idea"]["assumptions_checked"], 1);
    assert_eq!(context["from_idea"]["demand"], "2 people want this");
    assert!(listed.as_array().expect("list").iter().any(|t| t["from_idea_id"] == i.as_str()));

    // the promoted card names the assignee
    let member = c.post(&format!("/projects/{}/members", id(&p)), json!({"name": "Dev An"})).await.json();
    c.patch(&format!("/tickets/{}", id(&ticket)), json!({"assignee": member["id"]})).await;
    let read = c.get(&format!("{API}/{i}")).await.json();
    assert_eq!(read["ticket"]["assignee_name"], "Dev An", "{read}");
}

/// The page editor keeps formats as comment lines and tags; readers of the text do not get them.
#[tokio::test]
async fn a_formatted_page_is_searched_and_promoted_by_its_text() {
    guard!("a_formatted_page_is_searched_and_promoted_by_its_text");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({"title": "Water"})).await);
    let body = "<!-- align=center -->\nH<sub>2</sub>O boils\n\n<!-- block lines=1 hash=1 {\"type\":\"bulletList\"} -->\n- kettle\n<!-- /block -->";
    let saved = c.patch(&format!("{API}/{i}/page"), json!({"body": body})).await;

    let search = async |q: &str| ids(&c.get(&format!("{API}/space?project_id={}&q={q}", id(&p))).await.json());
    let by_text = search("h2o").await;
    let by_marker = search("bulletlist").await;
    let preview = c.get(&format!("{API}/{i}/promote/preview")).await.json();

    assert_eq!(saved.json()["body"], body, "stored and returned as written");
    assert_eq!(by_text, [i.as_str()]);
    assert!(by_marker.is_empty(), "{by_marker:?}");
    let description = preview["draft"]["description"].as_str().expect("text");
    assert!(description.starts_with("H<sub>2</sub>O boils\n\n- kettle\n"), "{description}");
}

#[tokio::test]
async fn test_promote_can_split_into_sub_tickets_and_assigns_a_project() {
    guard!("test_promote_can_split_into_sub_tickets_and_assigns_a_project");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = c.post(API, json!({"title": "Loose idea"})).await.json();
    let i = id(&idea);
    stage(&c, &i, "exploring", json!({})).await;
    let needs = c.post(&format!("{API}/{i}/promote"), json!({"acknowledge_not_ready": true})).await;
    let made = c
        .post(
            &format!("{API}/{i}/promote"),
            json!({
                "project_id": id(&p),
                "acknowledge_not_ready": true,
                "sub_tickets": ["Price table", "Estimate on the card"],
            }),
        )
        .await;

    assert_eq!(code(&needs), "needs_project");
    let body = made.json();
    assert_eq!(body["idea"]["project_id"], p["id"]);
    let titles: Vec<&Value> = body["sub_tickets"].as_array().expect("list").iter().map(|t| &t["title"]).collect();
    assert_eq!(titles, ["Price table", "Estimate on the card"]);
    let parents: std::collections::BTreeSet<String> = body["sub_tickets"]
        .as_array()
        .expect("list")
        .iter()
        .map(|t| t["parent_id"].as_str().expect("parent").to_string())
        .collect();
    assert_eq!(parents, [body["ticket"]["id"].as_str().expect("id").to_string()].into_iter().collect());
}

#[tokio::test]
async fn test_the_idea_follows_its_ticket_done_wont_do_reopen_and_delete() {
    guard!("test_the_idea_follows_its_ticket_done_wont_do_reopen_and_delete");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;

    async fn promoted(c: &testkit::Client, p: &Value, title: &str) -> (String, String) {
        let idea = create_idea(c, &id(p), json!({"title": title})).await;
        let r = c.post(&format!("{API}/{}/promote", id(&idea)), json!({"acknowledge_not_ready": true})).await;
        (id(&idea), id(&r.json()["ticket"]))
    }
    let (shipped, t1) = promoted(&c, &p, "Ships").await;
    let (dropped, t2) = promoted(&c, &p, "Dropped").await;
    let (deleted, t3) = promoted(&c, &p, "Deleted").await;

    // the idea follows its ticket only where the hook of the ticket code is registered; the app does that
    // (`kb_ideas::register`), and until it does the Rust server leaves the ideas alone
    c.patch(&format!("/tickets/{t1}"), json!({"status": "in-progress"})).await;
    let building = c.get(&format!("{API}/{shipped}")).await.json()["stage"].clone();
    c.patch(&format!("/tickets/{t1}"), json!({"status": "done"})).await;
    let done = c.get(&format!("{API}/{shipped}")).await.json();
    if done["stage"] != "shipped" && testkit::target() == testkit::Target::Rust && !hook_is_registered(&c).await {
        skipped_without_the_hook("test_the_idea_follows_its_ticket_done_wont_do_reopen_and_delete");
        return;
    }
    let archive_while_done = stage(&c, &shipped, "exploring", json!({})).await; // reopen the idea by hand
    c.patch(&format!("/tickets/{t2}"), json!({"status": "wont_do", "wont_do_reason": "no"})).await;
    let wont = c.get(&format!("{API}/{dropped}")).await.json();
    let asked = c.post(&format!("{API}/{dropped}/promote"), json!({"acknowledge_not_ready": true})).await;
    let yes = json!({"acknowledge_not_ready": true, "second_ticket": true});
    let again = c.post(&format!("{API}/{dropped}/promote"), yes).await;
    c.delete(&format!("/tickets/{t3}")).await;
    let gone = c.get(&format!("{API}/{deleted}")).await.json();

    assert_eq!(building, "building");
    assert!(done["stage"] == "shipped" && !done["shipped_at"].is_null());
    assert_eq!(archive_while_done.status, 200);
    assert!(wont["stage"] == "exploring" && wont["ticket"].is_null());
    assert_eq!(wont["former_ticket_id"], t2.as_str());
    assert_eq!((&wont["former_ticket"], &gone["former_ticket"]), (&json!("dropped"), &json!("deleted")));
    assert!(done["former_ticket"].is_null(), "an idea that has its ticket lost none");
    assert_eq!((asked.status, asked.json()["detail"]["code"].clone()), (409, json!("second_ticket")));
    assert_eq!(again.status, 201, "an idea whose ticket was dropped can be promoted again");
    assert!(gone["stage"] == "ready" && gone["former_ticket_id"] == t3.as_str());
}

#[tokio::test]
async fn test_a_building_idea_cannot_be_archived_or_dropped() {
    guard!("test_a_building_idea_cannot_be_archived_or_dropped");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = create_idea(&c, &id(&p), json!({})).await;
    let i = id(&idea);
    c.post(&format!("{API}/{i}/promote"), json!({"acknowledge_not_ready": true})).await;
    let archived = stage(&c, &i, "archived", json!({"archive_reason": "other"})).await;
    let legacy = c.patch(&format!("{API}/{i}/status"), json!({"new_status": "dropped"})).await;

    assert_eq!(archived.status, 409);
    assert_eq!(code(&archived), "building_locked");
    assert_eq!(legacy.status, 400);
}

// ── similarity ─────────────────────────────────────────────────────────────

#[tokio::test]
async fn test_similar_ideas_tickets_and_tags_are_found_without_a_model() {
    guard!("test_similar_ideas_tickets_and_tags_are_found_without_a_model");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let like = create_idea(
        &c,
        &id(&p),
        json!({
            "title": "Show cost on every AI run card",
            "description": "People ask what a run cost before they start it",
            "tags": ["ai", "cost"],
        }),
    )
    .await;
    create_idea(&c, &id(&p), json!({"title": "Dark mode for Docs"})).await;
    c.post(
        &format!("/projects/{}/tickets", id(&p)),
        json!({"title": "Cost estimate on the run card", "description": "show the AI run cost"}),
    )
    .await;
    let found = c
        .get_query(&format!("{API}/similar"), &[("text", "Show cost on the AI run card"), ("project_id", &id(&p))])
        .await
        .json();
    let tags = c.get_query(&format!("{API}/tag-suggestions"), &[("text", "AI run card cost estimate")]).await.json();
    let nothing = c.get_query(&format!("{API}/similar"), &[("text", "the and of")]).await.json();

    let found_list = found.as_array().expect("list");
    assert!(
        found_list.iter().take(2).any(|f| f["id"] == like["id"])
            && found_list[0]["score"].as_f64().expect("score") >= 0.5
    );
    let kinds: std::collections::BTreeSet<&str> =
        found_list.iter().map(|f| f["kind"].as_str().expect("kind")).collect();
    assert_eq!(kinds, ["idea", "ticket"].into_iter().collect());
    assert!(!found_list.iter().any(|f| f["title"] == "Dark mode for Docs"));
    let tags = tags.as_array().expect("tags");
    assert!(tags.contains(&json!("ai")) && tags.contains(&json!("cost")));
    assert_eq!(nothing, json!([]));
}

// ── MCP: AI members read and suggest only ──────────────────────────────────
//
// `test_an_ai_member_can_read_ideas_and_add_to_the_inbox_only` calls the MCP operations (`ops.create_idea_ticket`,
// `list_idea_tickets`, `list_idea_assumptions`, `get_idea_activity_trail`) and checks that `ops` has no
// `update_idea_status`, `promote_idea_to_ticket` or `delete_idea_ticket`: it waits for the MCP port (`kb-mcp`).

#[tokio::test]
async fn test_the_old_status_endpoint_keeps_working_for_the_current_board() {
    guard!("test_the_old_status_endpoint_keeps_working_for_the_current_board");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let i = id(&create_idea(&c, &id(&p), json!({})).await);
    let r = c.patch(&format!("{API}/{i}/status"), json!({"new_status": "in_review"})).await;
    let got = c.get(&format!("{API}/{i}")).await.json();

    assert_eq!(r.status, 200);
    assert!(got["stage"] == "exploring" && got["idea_status"] == "in_review");
}

// ── the idea's workspace folder ────────────────────────────────────────────

#[tokio::test]
async fn test_an_idea_has_a_workspace_folder_that_can_follow_its_ticket() {
    guard!("test_an_idea_has_a_workspace_folder_that_can_follow_its_ticket");
    let s = Server::start().await;
    let c = s.client();
    let dir = tempfile::tempdir().expect("temporary folder");
    c.patch("/workspace/settings", json!({"root_path": dir.path().to_string_lossy()})).await;
    let p = create_project(&c).await;
    let idea = create_idea(&c, &id(&p), json!({"title": "With a folder"})).await;
    let i = id(&idea);
    let info = c.get(&format!("/tickets/{i}/workspace")).await.json();
    c.post_empty(&format!("/tickets/{i}/workspace/init")).await;
    c.upload(
        &format!("/tickets/{i}/workspace/files"),
        "file",
        "notes.md",
        "text/markdown",
        b"# prior art".to_vec(),
        &[("directory", "")],
    )
    .await;
    let listed = c.get(&format!("/tickets/{i}/workspace")).await.json();
    let moved =
        c.post(&format!("{API}/{i}/promote"), json!({"acknowledge_not_ready": true, "workspace": "move"})).await.json();
    let ticket_id = id(&moved["ticket"]);
    let on_ticket = c.get(&format!("/tickets/{ticket_id}/workspace")).await.json();
    let on_idea = c.get(&format!("/tickets/{i}/workspace")).await.json();

    assert!(info["exists"] == false && info["path"].as_str().expect("path").ends_with(&format!("/{i}")));
    let names =
        |w: &Value| -> Vec<Value> { w["files"].as_array().expect("files").iter().map(|f| f["name"].clone()).collect() };
    assert_eq!(names(&listed), [json!("notes.md")]);
    assert_eq!(names(&on_ticket), [json!("notes.md")]);
    assert_eq!(on_idea["exists"], false, "the folder was moved, not copied");
}

#[tokio::test]
async fn test_a_closed_idea_workspace_expires_after_thirty_days_unless_kept() {
    guard!("test_a_closed_idea_workspace_expires_after_thirty_days_unless_kept");
    let s = Server::start().await;
    let c = s.client();
    let dir = tempfile::tempdir().expect("temporary folder");
    let root = dir.path().to_path_buf();
    c.patch("/workspace/settings", json!({"root_path": root.to_string_lossy()})).await;
    let p = create_project(&c).await;
    let closed = id(&create_idea(&c, &id(&p), json!({"title": "Closed"})).await);
    let open = id(&create_idea(&c, &id(&p), json!({"title": "Open"})).await);
    let kept = id(&create_idea(&c, &id(&p), json!({"title": "Kept"})).await);
    let old = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).expect("clock").as_secs() - 40 * 86400;
    for i in [&closed, &open, &kept] {
        c.post_empty(&format!("/tickets/{i}/workspace/init")).await;
        std::fs::write(root.join(i).join("x.txt"), "x").expect("write");
        set_mtime(&root.join(i).join("x.txt"), old);
        set_mtime(&root.join(i), old);
    }
    stage(&c, &closed, "archived", json!({"archive_reason": "other"})).await;
    stage(&c, &kept, "archived", json!({"archive_reason": "other"})).await;
    c.patch(&format!("{API}/{kept}/page"), json!({"workspace_retention": "forever"})).await;
    // archived today: the thirty days count from that day, not from the last file change
    let early = c.post("/workspace/sweep", json!({"dry_run": true})).await.json();
    assert_eq!(early["removed"], json!([]));
    let day = (Utc::now() - Duration::days(40)).to_rfc3339();
    for i in [&closed, &kept] {
        exec(&s, "UPDATE idea_ticket SET stage_changed_at = ? WHERE id = ?", &[json!(day), json!(i)]).await;
    }
    let swept = c.post("/workspace/sweep", json!({"dry_run": false})).await.json();

    let removed: std::collections::BTreeSet<String> = swept["removed"]
        .as_array()
        .expect("removed")
        .iter()
        .map(|r| r["ticket_id"].as_str().expect("id").to_string())
        .collect();
    assert_eq!(removed, [closed.clone()].into_iter().collect());
    assert!(!root.join(&closed).exists());
    assert!(root.join(&open).exists() && root.join(&kept).exists());
}

#[tokio::test]
async fn test_two_promotes_at_once_make_one_ticket() {
    guard!("test_two_promotes_at_once_make_one_ticket");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    for n in 0..5 {
        let idea = id(&create_idea(&c, &id(&p), json!({"title": format!("Twice {n}")})).await);
        let url = format!("{API}/{idea}/promote");
        let body = json!({"acknowledge_not_ready": true});
        let (a, b, d) =
            tokio::join!(c.post(&url, body.clone()), c.post(&url, body.clone()), c.post(&url, body.clone()));
        let mut statuses = [a.status, b.status, d.status];
        statuses.sort_unstable();
        assert_eq!(statuses, [201, 409, 409], "{idea}");
    }
}

/// `os.utime(path, (t, t))`.
fn set_mtime(path: &std::path::Path, secs: u64) {
    let when = std::time::UNIX_EPOCH + std::time::Duration::from_secs(secs);
    std::fs::File::open(path).expect("open").set_modified(when).expect("set_modified");
}

#[tokio::test]
async fn test_attachments_and_the_viewer_flag_come_with_the_idea() {
    guard!("test_attachments_and_the_viewer_flag_come_with_the_idea");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    add_member(&c, &id(&p), "Vera", "viewer").await;
    let idea = create_idea(&c, &id(&p), json!({"title": "With proof"})).await;
    let a = assumption(&c, &id(&idea), "They pay", "high").await;
    for (kind, reference, title) in [
        ("file", "/uploads/run-cost-sheet.png", "run-cost-sheet.png"),
        ("link", "https://example.com/price", "Price page"),
        ("sketch", "![Run card](sketch:abc)", "Run card with cost"),
    ] {
        c.post(
            &format!("{API}/{}/evidence", id(&idea)),
            json!({"assumption_ids": [id(&a)], "kind": kind, "ref": reference, "title": title}),
        )
        .await;
    }
    let preview = c.get(&format!("{API}/{}/promote/preview", id(&idea))).await.json();
    let as_member = c.get(&format!("{API}/{}", id(&idea))).await.json();
    let as_viewer = c.clone().header("X-Actor", "Vera").get(&format!("{API}/{}", id(&idea))).await.json();

    let text = preview["draft"]["description"].as_str().expect("description");
    assert!(text.contains("### Attachments from the idea"));
    assert!(text.contains("![run-cost-sheet.png](/uploads/run-cost-sheet.png)"));
    assert!(text.contains("[Price page](https://example.com/price)"));
    assert!(text.contains("![Run card](sketch:abc)"));
    assert!(as_member["can_edit"] == true && as_viewer["can_edit"] == false);
}

// ── similar ideas, where an idea came from, what it brings along (gh-400) ───

/// The matches of `kind` for a text.
async fn matches(c: &testkit::Client, text: &str, kind: &str) -> Vec<Value> {
    let found = c.get_query(&format!("{API}/similar"), &[("text", text), ("kinds", kind)]).await.json();
    found.as_array().expect("list").clone()
}

#[tokio::test]
async fn a_similar_idea_says_how_far_it_is_and_why_it_was_archived() {
    guard!("a_similar_idea_says_how_far_it_is_and_why_it_was_archived");
    let s = Server::start().await;
    let c = s.client();
    let p = id(&create_project(&c).await);
    let open = id(&create_idea(&c, &p, json!({"title": "Show cost on every run card"})).await);
    for (text, status) in
        [("They ask", "validated"), ("It is cheap", "disproved"), ("They pay", "testing"), ("They stay", "untested")]
    {
        let record = assumption(&c, &open, text, "high").await;
        let path = format!("{API}/{open}/assumption-records/{}", id(&record));
        assert_eq!(c.patch(&path, json!({"status": status})).await.status, 200);
    }
    let gone = id(&create_idea(&c, &p, json!({"title": "Sound when a robot finishes"})).await);
    let why = json!({"archive_reason": "not_now", "archive_note": "wait for v5"});
    assert_eq!(stage(&c, &gone, "archived", why).await.status, 200);

    let found = matches(&c, "Show cost on the run card", "idea").await;
    assert_eq!(found[0]["id"], open);
    assert_eq!((found[0]["assumptions_tested"].as_i64(), found[0]["assumptions_total"].as_i64()), (Some(2), Some(4)));
    assert!(found[0].get("archive_reason").is_none(), "only an archived idea has a reason: {}", found[0]);

    let found = matches(&c, "Sound when a robot finishes", "idea").await;
    assert_eq!(found[0]["id"], gone);
    assert_eq!((&found[0]["archive_reason"], &found[0]["archive_note"]), (&json!("not_now"), &json!("wait for v5")));
}

#[tokio::test]
async fn a_doc_is_a_match_for_the_people_of_its_project_only() {
    guard!("a_doc_is_a_match_for_the_people_of_its_project_only");
    let s = Server::start().await;
    let c = s.client();
    let p = id(&create_project(&c).await);
    let page = c.post(&format!("/projects/{p}/docs/pages"), json!({"title": "Token price table"})).await;
    assert_eq!(page.status, 201, "{}", page.text());
    add_member(&c, &p, "Mia", "member").await;

    let as_member = matches(&c.clone().header("X-Actor", "Mia"), "Token price table", "doc").await;
    let as_stranger = matches(&c.clone().header("X-Actor", "Sam"), "Token price table", "doc").await;

    assert_eq!(as_member.iter().map(id).collect::<Vec<_>>(), [id(&page.json())]);
    assert_eq!(as_stranger, Vec::<Value>::new());

    // a long page is found by its title too
    let long: String = (0..400).map(|i| format!("word{i} ")).collect();
    let body = json!({"title": "AI limits", "markdown": long});
    let named = c.post(&format!("/projects/{p}/docs/pages"), body).await.json();
    c.post(&format!("/docs/pages/{}/publish", id(&named)), json!({"base_version": 0})).await;
    let found = matches(&c, "Where are the AI limits?", "doc").await;
    assert_eq!((id(&found[0]), found[0]["score"].clone()), (id(&named), json!(0.5)), "{found:?}");
}

#[tokio::test]
async fn the_list_marks_ideas_that_look_like_another_one_when_asked() {
    guard!("the_list_marks_ideas_that_look_like_another_one_when_asked");
    let s = Server::start().await;
    let c = s.client();
    let p = id(&create_project(&c).await);
    let twin = id(&create_idea(&c, &p, json!({"title": "Offline mode for the board"})).await);
    let alone = id(&create_idea(&c, &p, json!({"title": "Voice notes everywhere"})).await);
    let other = id(&c.post(API, json!({"title": "Offline mode for the whole board"})).await.json());

    let rows = |query: Vec<(&'static str, String)>| {
        let c = c.clone();
        async move {
            let query: Vec<(&str, &str)> = query.iter().map(|(k, v)| (*k, v.as_str())).collect();
            c.get_query(&format!("{API}/space"), &query).await.json().as_array().expect("list").clone()
        }
    };
    let of = |rows: &[Value], i: &str| rows.iter().find(|r| id(r) == i).expect("the idea")["similar"].clone();
    let asked = rows(vec![("scope", "all".into()), ("similar", "true".into())]).await;
    let in_project = rows(vec![("project_id", p.clone()), ("similar", "true".into())]).await;
    let plain = rows(vec![("scope", "all".into())]).await;

    assert_eq!((of(&asked, &twin), of(&asked, &alone), of(&asked, &other)), (json!(true), json!(false), json!(true)));
    assert_eq!(of(&in_project, &twin), json!(true), "ideas of every project count");
    assert_eq!(of(&plain, &twin), Value::Null, "the list is as before without the question");
}

#[tokio::test]
async fn a_merge_adds_where_the_text_came_from() {
    guard!("a_merge_adds_where_the_text_came_from");
    let s = Server::start().await;
    let c = s.client();
    let p = id(&create_project(&c).await);
    let page = id(&c.post(&format!("/projects/{p}/docs/pages"), json!({"title": "AI limits"})).await.json());
    let quote = "People ask what a run costs";
    let from = |kind: &str, i: &str, more: Value| {
        let mut reference = json!({"kind": kind, "id": i, "label": "AI [limits]", "quote": quote});
        reference.as_object_mut().expect("object").extend(more.as_object().expect("object").clone());
        json!({"title": "From a place", "description": format!("> {quote}"), "source": kind, "source_ref": reference})
    };
    let linh = c.clone().header("X-Actor", "Linh Pham");
    let cases = [
        (from("doc", &page, json!({})), format!("Source: from Doc “[AI \\[limits\\]](/?proj={p}&docs={page})”")),
        (
            from("comment", &page, json!({"place": "doc", "anchor": "comment-t1"})),
            format!("Source: from a comment in [AI \\[limits\\]](/?proj={p}&docs={page}#comment-t1)"),
        ),
        (from("ticket", "GONE-1", json!({})), "Source: from AI \\[limits\\]".to_string()),
        (from("doc", &page, json!({"label": ""})), format!("Source: from [a Doc](/?proj={p}&docs={page})")),
        (json!({"title": "Typed"}), "Source: added by Linh Pham".to_string()),
    ];
    for (idea, line) in cases {
        let target = id(&create_idea(&c, &p, json!({"title": "Target", "description": "T"})).await);
        let made = linh.post(API, idea.clone()).await.json();
        let merged = c.post(&format!("{API}/{}/merge", id(&made)), json!({"into_id": target})).await.json();
        let body = merged["body"].as_str().expect("body").to_string();
        assert!(body.contains(&line), "{line} is not in: {body}");
        assert!(body.ends_with("added by Linh Pham"), "{body}");
        assert!(body.matches(quote).count() <= 1, "the quote is there once: {body}");
        let undone = c.post_empty(&format!("{API}/{target}/undo-merge")).await.json();
        assert_eq!(undone["body"], "T");
    }
}

#[tokio::test]
async fn drawings_made_in_quick_add_belong_to_the_idea_they_came_with() {
    guard!("drawings_made_in_quick_add_belong_to_the_idea_they_came_with");
    let s = Server::start().await;
    let c = s.client();
    let p = id(&create_project(&c).await);
    let draw = |i: &'static str, owner: &'static str| {
        let s = &s;
        async move {
            let sql = "INSERT INTO sketch (id, owner_kind, owner_id, title, width, height, layer_count, version, \
                       png_bytes, source_bytes, created_by, created_at, updated_by, updated_at) \
                       VALUES (?, 'idea', ?, 'S', 8, 6, 1, 1, 1, 1, 'user', '2026-12-01', 'user', '2026-12-01')";
            exec(s, sql, &[json!(i), json!(owner)]).await;
        }
    };
    for (i, owner) in [
        ("sk_00000001", "new-idea"),
        ("sk_00000002", "new-idea"),
        ("sk_00000003", "IDEA-99"),
        ("sk_00000004", "new-idea"),
    ] {
        draw(i, owner).await;
    }
    let sql = "INSERT INTO canvas (id, owner_kind, owner_id, title, rev, version, board_count, total_bytes, \
               created_by, created_at, updated_by, updated_at) \
               VALUES ('cv_00000001', 'idea', 'new-idea', 'C', 1, 1, 0, 0, 'user', '2026-12-01', 'user', '2026-12-01')";
    exec(&s, sql, &[]).await;

    let text = "![S](sketch:sk_00000001)\n\n![C](canvas:cv_00000001 \"x\")\n\n![Other](sketch:sk_00000003)";
    let idea = id(&create_idea(&c, &p, json!({"description": text})).await);
    let old = id(&create_idea(&c, &p, json!({"title": "Older"})).await);
    let said = c.post(&format!("{API}/{old}/comments"), json!({"body": "![S](sketch:sk_00000004)"})).await;
    assert_eq!(said.status, 201);

    let owner = |table: &'static str, i: &'static str| {
        let s = &s;
        async move { text_of(s, table, i).await }
    };
    assert_eq!(owner("sketch", "sk_00000001").await, format!("{idea} {p}"));
    assert_eq!(owner("canvas", "cv_00000001").await, format!("{idea} {p}"));
    assert_eq!(owner("sketch", "sk_00000002").await, "new-idea -", "not placed by this idea");
    assert_eq!(owner("sketch", "sk_00000003").await, "IDEA-99 -", "it belongs to another idea");
    assert_eq!(owner("sketch", "sk_00000004").await, format!("{old} {p}"), "\"Add to it instead\" brings it along");
}

#[tokio::test]
async fn deleting_a_sketch_that_an_idea_shows_can_be_undone() {
    guard!("deleting_a_sketch_that_an_idea_shows_can_be_undone");
    let s = Server::start().await;
    let c = s.client();
    let p = id(&create_project(&c).await);
    let (idea, said) = (id(&create_idea(&c, &p, json!({})).await), id(&create_idea(&c, &p, json!({})).await));
    // older sketches kept the owner "new-idea" after their idea was added
    for i in ["sk_00000001", "sk_00000002"] {
        let sql = "INSERT INTO sketch (id, owner_kind, owner_id, title, width, height, layer_count, version, \
                   png_bytes, source_bytes, created_by, created_at, updated_by, updated_at) \
                   VALUES (?, 'idea', 'new-idea', 'S', 8, 6, 1, 1, 1, 1, 'user', '2026-12-01', 'user', '2026-12-01')";
        exec(&s, sql, &[json!(i)]).await;
    }
    exec(&s, "UPDATE idea_ticket SET body = '![S](sketch:sk_00000001)' WHERE id = ?", &[json!(idea)]).await;
    let sql = "INSERT INTO idea_comment (id, idea_id, body, ai, created_at) \
               VALUES ('c1', ?, '![S](sketch:sk_00000002)', 0, '2026-12-01')";
    exec(&s, sql, &[json!(said)]).await;

    for i in ["sk_00000001", "sk_00000002"] {
        assert_eq!(c.delete(&format!("/sketches/{i}")).await.status, 200);
        assert_eq!(c.post_empty(&format!("/sketches/{i}/restore")).await.status, 200, "{i}");
    }
}

/// The owner and the project of a drawing.
async fn text_of(s: &Server, table: &str, i: &str) -> String {
    let sql = format!("SELECT owner_id || ' ' || COALESCE(project_id, '-') FROM {table} WHERE id = ?");
    text(s, &sql, &[json!(i)]).await.expect("the drawing")
}

// ── what Promote carries (gh-402) ──────────────────────────────────────────

#[tokio::test]
async fn test_promote_carries_every_piece_of_evidence_and_links_evidence_tickets() {
    guard!("test_promote_carries_every_piece_of_evidence_and_links_evidence_tickets");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let q = create_project(&c).await;
    let near = c.post(&format!("/projects/{}/tickets", id(&p)), json!({"title": "Near"})).await.json();
    let far = c.post(&format!("/projects/{}/tickets", id(&q)), json!({"title": "Far"})).await.json();
    let idea = create_idea(&c, &id(&p), json!({"title": "Proof"})).await;
    let i = id(&idea);
    c.patch(&format!("{API}/{i}/page"), json!({"body": "Words\n\n![Shot](/uploads/shot.png)"})).await;
    let a = assumption(&c, &i, "They pay", "high").await;
    let (near_id, far_id) = (id(&near), id(&far));
    // files of the idea's workspace, by the address the app serves them at
    let kept = format!("/tickets/{i}/workspace/file?path=research/prior art.md");
    let seen = format!("/tickets/{i}/workspace/file?path=shots/a.png");
    for (kind, reference, title) in [
        ("file", kept.as_str(), "Prior art"),
        ("file", seen.as_str(), "Seen"),
        ("file", "/uploads/shot.png", "Shot"),
        ("file", "/uploads/files/x/report.pdf", "report [v2].pdf"),
        ("file", "/uploads/notes-KAN-3-ab12.txt", "up notes"),
        ("file", "[kept line](/uploads/plan-KAN-4.txt)", ""),
        ("file", "/uploads/shot-KAN-5.png", "shot-KAN-5.png"),
        ("file", "mockups/a sheet.png", "a sheet.png"),
        ("link", "https://example.com/a (b)", "A page"),
        ("note", "2 runs compared", ""),
        ("note", "first line\nsecond line", "Talk"),
        ("comment", "c-1", "“Yes” · Mai"),
        ("ticket", near_id.as_str(), "Near ticket"),
        ("ticket", far_id.as_str(), "Far ticket"),
    ] {
        let r = c
            .post(
                &format!("{API}/{i}/evidence"),
                json!({"assumption_ids": [id(&a)], "kind": kind, "ref": reference, "title": title}),
            )
            .await;
        assert_eq!(r.status, 201, "{}", r.text());
    }

    let preview = c.get(&format!("{API}/{i}/promote/preview")).await.json();
    let text = preview["draft"]["description"].as_str().expect("description").to_string();
    let made =
        c.post(&format!("{API}/{i}/promote"), json!({"acknowledge_not_ready": true, "workspace": "move"})).await.json();
    let ticket = c.get(&format!("/tickets/{}", id(&made["ticket"]))).await.json();
    let other = c.get(&format!("/tickets/{near_id}")).await.json();
    let outside = c.get(&format!("/tickets/{far_id}")).await.json();

    for line in [
        "- [report (v2).pdf](/uploads/files/x/report.pdf)",
        // a file name that reads like a ticket key: the editor must not read one inside the address
        "- [up notes](/uploads/notes%2DKAN%2D3%2Dab12.txt)",
        "- [kept line](/uploads/plan%2DKAN%2D4.txt)",
        "- ![shot\u{2011}KAN\u{2011}5.png](/uploads/shot%2DKAN%2D5.png)",
        "- a sheet.png (workspace file `mockups/a sheet.png`)",
        &format!("- [Prior art](/tickets/{i}/workspace/file?path=research/prior%20art.md&download=1)"),
        &format!("- ![Seen](/tickets/{i}/workspace/file?path=shots/a.png)"),
        "- [A page](https://example.com/a%20%28b%29)",
        "### Notes and comments from the idea",
        "- 2 runs compared",
        "- Talk: first line\n  second line",
        "- “Yes” · Mai",
        "- Near ticket",
        "- Far ticket",
    ] {
        assert!(text.contains(line), "missing {line:?} in {text}");
    }
    assert_eq!(text.matches("/uploads/shot.png").count(), 1, "the page already shows it: {text}");
    // the files moved to the ticket, so their addresses name it
    // and their hyphens are written as %2D, so that the editor does not read a ticket key inside them
    let at = format!("/tickets/{}/", id(&made["ticket"]).replace('-', "%2D"));
    let moved = text.replace(&format!("/tickets/{i}/"), &at);
    assert_ne!(moved, text);
    assert_eq!(made["ticket"]["description"], json!(moved));
    let targets = |t: &Value| -> Vec<Value> {
        t["links"].as_array().expect("links").iter().map(|l| l["target_id"].clone()).collect()
    };
    assert_eq!(targets(&ticket), [json!(near_id)]);
    assert_eq!(ticket["links"][0]["relation_type"], "relates_to");
    assert_eq!(targets(&other), [ticket["id"].clone()]);
    assert!(targets(&outside).is_empty(), "a link cannot cross projects");
}

#[tokio::test]
async fn test_promote_that_fails_halfway_creates_nothing() {
    guard!("test_promote_that_fails_halfway_creates_nothing");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = create_idea(&c, &id(&p), json!({"title": "Halfway"})).await;
    let i = id(&idea);
    c.post_empty(&format!("/tickets/{i}/workspace/init")).await;
    c.upload(
        &format!("/tickets/{i}/workspace/files"),
        "file",
        "notes.md",
        "text/markdown",
        b"keep me".to_vec(),
        &[("directory", "")],
    )
    .await;
    common::exec(
        &s,
        "CREATE TRIGGER halfway BEFORE INSERT ON ticket WHEN NEW.title = 'FAIL' BEGIN SELECT RAISE(ABORT, 'no'); END",
        &[],
    )
    .await;
    let body =
        |second: &str| json!({"acknowledge_not_ready": true, "workspace": "move", "sub_tickets": ["ok", second]});

    let failed = c.post(&format!("{API}/{i}/promote"), body("FAIL")).await;
    let tickets = c.get(&format!("/projects/{}/tickets", id(&p))).await.json();
    let after = c.get(&format!("{API}/{i}")).await.json();
    let kept = c.get(&format!("/tickets/{i}/workspace")).await.json();
    common::exec(&s, "DROP TRIGGER halfway", &[]).await;
    let again = c.post(&format!("{API}/{i}/promote"), body("fine")).await;
    let all = c.get(&format!("/projects/{}/tickets", id(&p))).await.json();

    assert!(failed.status >= 400, "{}", failed.text());
    assert_eq!(tickets.as_array().expect("list").len(), 0, "{tickets}");
    assert!(after["stage"] != "building" && after["promoted_to_ticket_id"].is_null(), "{after}");
    assert_eq!(kept["files"][0]["name"], "notes.md");
    assert_eq!(again.status, 201, "{}", again.text());
    assert_eq!(all.as_array().expect("list").len(), 3);
}

#[tokio::test]
async fn test_a_workspace_that_cannot_be_moved_leaves_no_ticket() {
    guard!("test_a_workspace_that_cannot_be_moved_leaves_no_ticket");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = create_idea(&c, &id(&p), json!({"title": "Stuck folder"})).await;
    let i = id(&idea);
    c.post_empty(&format!("/tickets/{i}/workspace/init")).await;
    c.upload(
        &format!("/tickets/{i}/workspace/files"),
        "file",
        "notes.md",
        "text/markdown",
        b"keep me".to_vec(),
        &[("directory", "")],
    )
    .await;
    let folder = c.get(&format!("/tickets/{i}/workspace")).await.json()["path"].as_str().expect("path").to_string();
    // a file where the first ticket of the project wants its folder
    let prefix = p["prefix"].as_str().expect("prefix");
    let taken = std::path::Path::new(&folder).with_file_name(format!("{prefix}-1"));
    std::fs::write(&taken, "in the way").expect("write");
    let body = json!({"acknowledge_not_ready": true, "workspace": "move"});

    let failed = c.post(&format!("{API}/{i}/promote"), body.clone()).await;
    let tickets = c.get(&format!("/projects/{}/tickets", id(&p))).await.json();
    let after = c.get(&format!("{API}/{i}")).await.json();
    let kept = c.get(&format!("/tickets/{i}/workspace")).await.json();
    std::fs::remove_file(&taken).expect("remove");
    let again = c.post(&format!("{API}/{i}/promote"), body).await;

    assert!(failed.status >= 400, "{}", failed.text());
    assert_eq!(tickets.as_array().expect("list").len(), 0, "{tickets}");
    assert!(after["promoted_to_ticket_id"].is_null() && after["stage"] != "building", "{after}");
    assert_eq!(kept["files"][0]["name"], "notes.md");
    assert_eq!(again.status, 201, "{}", again.text());
}

#[tokio::test]
async fn test_promote_carries_a_long_finding_and_comment_whole() {
    guard!("test_promote_carries_a_long_finding_and_comment_whole");
    let s = Server::start().await;
    let c = s.client();
    let p = create_project(&c).await;
    let idea = create_idea(&c, &id(&p), json!({"title": "Long words"})).await;
    let i = id(&idea);
    let a = assumption(&c, &i, "They pay", "high").await;
    let finding = format!("{} and the last finding word", "we asked around ".repeat(12));
    let said = format!("{} and the last comment word", "I always check the bill ".repeat(10));
    let entry = c.post(&format!("{API}/{i}/log"), json!({"kind": "note", "body": finding})).await.json();
    c.post(&format!("{API}/{i}/log/{}/evidence", id(&entry)), json!({"assumption_id": id(&a)})).await;
    let comments = c.post(&format!("{API}/{i}/comments"), json!({"body": said})).await.json();
    let comment = comments.as_array().and_then(|all| all.last()).cloned().unwrap_or(comments.clone());
    let r = c
        .post(
            &format!("{API}/{i}/evidence"),
            json!({"assumption_ids": [id(&a)], "kind": "comment", "ref": format!("comment:{}", id(&comment)),
                   "title": "“I always check…” · Mai"}),
        )
        .await;
    assert_eq!(r.status, 201, "{}", r.text());

    let preview = c.get(&format!("{API}/{i}/promote/preview")).await.json();
    let text = preview["draft"]["description"].as_str().expect("description");

    assert!(text.contains("and the last finding word (research log)"), "{text}");
    assert!(text.contains("and the last comment word” · Mai"), "{text}");

    // a comment of a ticket that was deleted does not come back with its words
    let t = c.post(&format!("/projects/{}/tickets", id(&p)), json!({"title": "Talk"})).await.json();
    let gone = format!("{} and the deleted word", "please forget this ".repeat(10));
    let r = c.post(&format!("/tickets/{}/comments", id(&t)), json!({"text": gone})).await;
    assert!(r.status < 300, "{}", r.text());
    let held = c.get(&format!("/tickets/{}", id(&t))).await.json();
    let cid = id(&held["comments"][0]);
    let r = c
        .post(
            &format!("{API}/{i}/evidence"),
            json!({"assumption_ids": [id(&a)], "kind": "comment", "ref": format!("comment:{}:{cid}", id(&t)),
                   "title": "“please forget…” · Mai"}),
        )
        .await;
    assert_eq!(r.status, 201, "{}", r.text());
    let preview = c.get(&format!("{API}/{i}/promote/preview")).await.json();
    assert!(preview["draft"]["description"].as_str().expect("description").contains("and the deleted word"));
    let r = c.delete(&format!("/tickets/{}/comments/{cid}", id(&t))).await;
    assert!(r.status < 300, "{}", r.text());
    let preview = c.get(&format!("{API}/{i}/promote/preview")).await.json();
    let text = preview["draft"]["description"].as_str().expect("description");
    assert!(!text.contains("and the deleted word") && text.contains("please forget…"), "{text}");
}

#[tokio::test]
async fn rewording_a_later_assumption_never_takes_another_ones_checklist_item() {
    guard!("rewording_a_later_assumption_never_takes_another_ones_checklist_item");
    let s = Server::start().await;
    let c = s.client();
    let p = id(&create_project(&c).await);
    let i = id(&create_idea(&c, &p, json!({})).await);
    let a = id(&assumption(&c, &i, "They pay", "high").await);
    let made = c.post(&format!("{API}/{i}/promote"), json!({"acknowledge_not_ready": true})).await.json();
    let ticket = id(&made["ticket"]);
    c.patch(&format!("{API}/{i}/assumption-records/{a}"), json!({"text": "They pay yearly"})).await;
    // a second one with the first words of the first, then reworded: the item of the first is not its own
    let later = id(&assumption(&c, &i, "They pay", "low").await);
    c.patch(&format!("{API}/{i}/assumption-records/{later}"), json!({"text": "They pay more"})).await;
    let shown = c.get(&format!("{API}/by-ticket/{ticket}")).await.json();
    let row = &shown["from_idea"]["to_check"][0];
    assert_eq!(row["text"], "They pay yearly", "{shown}");
    assert!(row["checklist_item_id"].is_string(), "{shown}");
}

#[tokio::test]
async fn a_ticket_made_before_the_item_ids_keeps_its_link_when_the_assumption_is_reworded() {
    guard!("a_ticket_made_before_the_item_ids_keeps_its_link_when_the_assumption_is_reworded");
    let s = Server::start().await;
    let c = s.client();
    let p = id(&create_project(&c).await);
    let i = id(&create_idea(&c, &p, json!({})).await);
    let a = id(&assumption(&c, &i, "They pay", "high").await);
    let made = c.post(&format!("{API}/{i}/promote"), json!({"acknowledge_not_ready": true})).await.json();
    let ticket = id(&made["ticket"]);
    // as an earlier release wrote it: an item of its own id, known only by its words
    let old = r#"[{"id": "old-item", "text": "They pay", "done": false}]"#;
    exec(&s, "UPDATE ticket SET sub_tasks = ? WHERE id = ?", &[json!(old), json!(ticket)]).await;
    c.patch(&format!("{API}/{i}/assumption-records/{a}"), json!({"text": "They pay each month"})).await;
    let shown = c.get(&format!("{API}/by-ticket/{ticket}")).await.json();
    let row = &shown["from_idea"]["to_check"][0];
    assert_eq!(row["text"], "They pay each month", "{shown}");
    assert!(row["checklist_item_id"].is_string(), "{row}");
}

#[tokio::test]
async fn a_keep_that_is_refused_saves_no_tags_however_close_the_other_move_comes() {
    guard!("a_keep_that_is_refused_saves_no_tags_however_close_the_other_move_comes");
    let s = Server::start().await;
    let c = s.client();
    let p = id(&create_project(&c).await);
    let mut refused = 0;
    for turn in 0..30 {
        let path = format!("{API}/{}", id(&create_idea(&c, &p, json!({})).await));
        let stage = format!("{path}/stage");
        let keeping = c.post(&stage, json!({"to": "exploring", "from": "inbox", "tags": ["kept"]}));
        let archiving = c.post(&stage, json!({"to": "archived", "from": "inbox", "archive_reason": "too_big"}));
        // each of the two is sent first every other time
        let (keep, archive) = if turn % 2 == 0 {
            tokio::join!(keeping, archiving)
        } else {
            let (archive, keep) = tokio::join!(archiving, keeping);
            (keep, archive)
        };
        assert!(keep.status < 300 || archive.status < 300, "{} {}", keep.text(), archive.text());
        if keep.status >= 300 {
            refused += 1;
            let now = c.get(&path).await.json();
            assert_eq!(now["tags"], json!([]), "Keep was refused: {now}");
        }
    }
    // the two did cross at least once, or nothing was tested
    assert!(refused > 0);
}
