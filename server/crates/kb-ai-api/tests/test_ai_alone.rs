//! The values for a team that works alone, and how much of each Claude account is used (issue #497).

mod common;

use common::{account, exec, insert, project, run, scalar, start, team};
use serde_json::{Value, json};

#[tokio::test]
async fn test_the_usage_of_each_account_is_told_in_whole_percent() {
    let Some(f) = start("alone_usage", true, &[]).await else { return };
    let (pid, _) = project(&f.c).await;
    assert_eq!(f.c.get("/ai/usage").await.json(), json!([]));
    let team_id = team(&f.server, &pid, "Backend team", json!({})).await;
    let main = account(&f.c, "main").await;
    let none = |name: &str| json!({"account": name, "five_hour": null, "seven_day": null, "read_at": null});
    let own = "This computer's own Claude login";
    assert_eq!(f.c.get("/ai/usage").await.json(), json!([none("main"), none(own)]));

    let now = chrono::Utc::now();
    let at =
        |minutes: i64| (now + chrono::Duration::minutes(minutes)).to_rfc3339_opts(chrono::SecondsFormat::Micros, false);
    let row = json!({
        "key": main["id"], "max_parallel": 2, "move_urgent": false, "five_hour_used": 0.62,
        "five_hour_resets_at": at(60), "seven_day_used": 0.41, "seven_day_resets_at": at(600), "updated_at": at(0),
        "keep_five_hour": 25, "keep_week": 10,
    });
    insert(&f.server, "ai_account_state", &row).await;
    let told = f.c.get("/ai/usage").await.json();
    let want = json!({
        "account": "main", "five_hour": {"used": 62, "resets_at": at(60)},
        "seven_day": {"used": 41, "resets_at": at(600)}, "read_at": at(0),
    });
    assert_eq!(told, json!([want, none(own)]));
    for (stored, percent) in [(0.005, 1), (0.999, 100), (1.0, 100), (1.3, 100), (0.0, 0)] {
        exec(&f.server, "UPDATE ai_account_state SET five_hour_used = ?", &[json!(stored)]).await;
        assert_eq!(f.c.get("/ai/usage").await.json()[0]["five_hour"]["used"], percent, "{stored}");
    }
    // a window that was reset since is empty
    exec(&f.server, "UPDATE ai_account_state SET five_hour_resets_at = ?", &[json!(at(-1))]).await;
    assert_eq!(f.c.get("/ai/usage").await.json()[0]["five_hour"], json!({"used": 0, "resets_at": null}));

    let ticket = common::ticket(&f.c, &pid, "T", "todo").await;
    let run_id = run(&f.server, &pid, &team_id, &ticket, "running", None).await;
    // the SHA-256 of `kbr_test`
    let hash = "2f0c3c3e342050e9f0fc789b3d6b3516240304661a2e8c2dcc9e6dc8171818cd";
    exec(&f.server, "UPDATE ai_run SET token_hash = ? WHERE id = ?", &[json!(hash), json!(run_id)]).await;
    let as_run = f.server.client().header("authorization", "Bearer kbr_test");
    as_run.get("/ai/usage").await.assert_status(200);
    // it reads what is kept, and cannot give itself more
    let url = format!("/projects/{pid}/ai/alone");
    as_run.get(&url).await.assert_status(200);
    let refused = as_run.patch(&url, json!({"max_tickets": 2})).await;
    assert_eq!((refused.status, &refused.json()["detail"]), (403, &json!("Only a person can change this.")));
    // nor make its own checks pass, or switch them off
    let settings = format!("/projects/{pid}/ai/settings");
    for ops in [
        json!({"commands": {"test": "true"}}),
        json!({"checks_off": ["test"]}),
        json!({"worktrees": {}}),
        json!({"env_path": ["/tmp/mine"]}),
    ] {
        let refused = as_run.patch(&settings, json!({"ops": ops})).await;
        assert_eq!((refused.status, &refused.json()["detail"]), (403, &json!("Only a person can change this.")));
    }
    // the repository scan writes the same settings: a run may not apply one either
    let folder = tempfile::tempdir().expect("folder");
    let found = f.c.post(&format!("/projects/{pid}/ai/scan"), json!({"folder": folder.path()})).await;
    assert!(found.status < 300, "{}", found.text());
    let scan = found.json()["id"].as_str().expect("scan").to_string();
    let refused = as_run.post(&format!("/ai/scans/{scan}/apply"), json!({"commands": {"test": "true"}})).await;
    assert_eq!((refused.status, &refused.json()["detail"]), (403, &json!("Only a person can change this.")));
}

#[tokio::test]
async fn test_the_four_values_are_stored_together_or_not_at_all() {
    let Some(f) = start("alone_values", true, &[]).await else { return };
    let (c, server) = (&f.c, &f.server);
    let (pid, _) = project(c).await;
    team(server, &pid, "Backend team", json!({})).await;
    let main = account(c, "main").await;
    let url = format!("/projects/{pid}/ai/alone");
    let kept = |view: &Value| -> Value {
        let accounts = view["accounts"].as_array().expect("accounts").iter();
        let accounts: Vec<_> = accounts.map(|a| json!([a["key"], a["keep_five_hour"], a["keep_week"]])).collect();
        json!([accounts, view["question_wait_minutes"], view["max_tickets"]])
    };
    let read = async || kept(&c.get(&url).await.json());
    assert_eq!(read().await, json!([[[main["id"], 25, 10], ["local", 25, 10]], 10, 1]));

    let body = json!({
        "accounts": [{"key": "local", "keep_five_hour": 10, "keep_week": 20}], "question_wait_minutes": 30,
        "max_tickets": 2,
    });
    let answered = c.patch(&url, body).await;
    answered.assert_status(200);
    let stored = json!([[[main["id"], 25, 10], ["local", 10, 20]], 30, 2]);
    assert_eq!(kept(&answered.json()), stored);
    let row = "SELECT keep_five_hour * 1000 + keep_week FROM ai_account_state WHERE key = 'local'";
    assert_eq!(scalar(server, row, &[]).await, 10_020);

    let keep = |key: &str, field: &str, value: Value| json!([{"key": key, field: value}]);
    let id = main["id"].as_str().expect("id");
    for wrong in [json!(-1), json!(91), json!("5"), json!(5.5), json!(null), json!(true)] {
        for field in ["keep_five_hour", "keep_week"] {
            let mut accounts = keep("local", "keep_five_hour", json!(50));
            accounts.as_array_mut().expect("list").push(json!({"key": id, field: wrong}));
            let r = c.patch(&url, json!({"accounts": accounts, "max_tickets": 1})).await;
            assert_eq!(r.status, 422, "{field} {wrong}: {}", r.text());
        }
    }
    let numbers = [("question_wait_minutes", [json!(-1), json!(241)]), ("max_tickets", [json!(0), json!(3)])];
    for (field, wrong) in numbers {
        for wrong in wrong.into_iter().chain([json!("1"), json!(1.5), json!(null)]) {
            let body = json!({"accounts": keep("local", "keep_week", json!(50)), field: wrong});
            c.patch(&url, body).await.assert_status(422);
            // the same ranges on the route of all settings
            let body = json!({"ops": {field: wrong, "check_minutes": 7}});
            c.patch(&format!("/projects/{pid}/ai/settings"), body).await.assert_status(422);
        }
    }
    c.patch(&url, json!({"accounts": keep("no-such", "keep_week", json!(5))})).await.assert_status(422);
    c.patch(&url, json!({"accounts": 5})).await.assert_status(422);
    assert_eq!(read().await, stored, "nothing of a refused request is stored");
    assert!(c.get(&format!("/projects/{pid}/ai/settings")).await.json()["ops"]["check_minutes"].is_null());

    for (least, most) in [(json!(0), json!(90)), (json!(90), json!(0))] {
        let accounts = json!([{"key": "local", "keep_five_hour": least, "keep_week": most}]);
        c.patch(&url, json!({"accounts": accounts})).await.assert_status(200);
    }
    for (wait, tickets) in [(0, 1), (240, 2)] {
        c.patch(&url, json!({"question_wait_minutes": wait, "max_tickets": tickets})).await.assert_status(200);
    }
    c.get("/projects/no-such/ai/alone").await.assert_status(404);
}

#[tokio::test]
async fn test_a_viewer_reads_the_values_and_changes_none() {
    let Some(f) = start("alone_viewer", true, &[]).await else { return };
    let (pid, _) = project(&f.c).await;
    let url = format!("/projects/{pid}/ai/alone");
    let made = f.c.post(&format!("/projects/{pid}/members"), json!({"name": "Vi Le", "role": "viewer"})).await;
    made.assert_status(201);
    let viewer = f.server.client().header("x-actor", "Vi Le");
    assert_eq!(viewer.get(&url).await.json()["can_change"], false);
    let r = viewer.patch(&url, json!({"max_tickets": 2})).await;
    assert_eq!((r.status, r.detail()), (403, json!("You can read this project, not change it.")));
    let settings = format!("/projects/{pid}/ai/settings");
    let r = viewer.patch(&settings, json!({"ops": {"commands": {"test": "true"}}})).await;
    assert_eq!((r.status, r.detail()), (403, json!("You can read this project, not change it.")));
    f.c.patch(&settings, json!({"ops": {"commands": {"test": "true"}}})).await.assert_status(200);
    assert_eq!(f.c.get(&url).await.json()["max_tickets"], 1);
    assert_eq!(f.c.get(&url).await.json()["can_change"], true);

    let mut events = f.server.events().await;
    let by = f.server.client().header("x-actor", "Ha Nguyen");
    by.patch(&url, json!({"max_tickets": 2})).await.assert_status(200);
    loop {
        let data = events.next(std::time::Duration::from_secs(10)).await.expect("an event");
        let event: Value = serde_json::from_str(&data).unwrap_or_default();
        if event["type"] == "ai.alone" {
            assert_eq!((&event["project_id"], &event["by"]), (&json!(pid), &json!("Ha Nguyen")));
            break;
        }
    }
}

/// gh-536: every writer of the project's settings changes only its own value on what is stored then, so saves made at
/// the same moment all stay.
#[tokio::test]
async fn test_settings_saved_at_the_same_moment_all_stay() {
    const SAVES: i64 = 8;
    let Some(f) = start("alone_parallel", true, &[]).await else { return };
    let (pid, _) = project(&f.c).await;
    let base = format!("/projects/{pid}/ai");
    // one writer per value, each saving its own again and again: (route, the body for the n-th save)
    type Body = fn(i64) -> Value;
    let writers: [(&str, Body); 10] = [
        ("settings", |n| json!({"ops": {"lessons_in_prompt": n}})),
        ("settings", |n| json!({"ops": {"check_minutes": n}})),
        ("settings", |n| json!({"board_max_parallel": n})),
        ("settings", |n| json!({"lessons_max": n})),
        ("alone", |n| json!({"question_wait_minutes": n})),
        ("alone", |n| json!({"max_tickets": if n == 8 { 2 } else { 1 }})),
        ("alone", |n| json!({"morning_note": format!("07:0{n}")})),
        ("assist", |n| json!({"health": {"stuck_days": n}})),
        ("assist", |n| json!({"health": {"wip_limit": n}})),
        ("pause", |n| json!({"reason": format!("stop {n}"), "cancel_running": false})),
    ];
    let calls = writers.map(|(route, body)| {
        let (c, base) = (f.c.clone(), base.clone());
        tokio::spawn(async move {
            for n in 1..=SAVES {
                let answer = match route {
                    "pause" => c.post(&format!("{base}/pause-all"), body(n)).await,
                    _ => c.patch(&format!("{base}/{route}"), body(n)).await,
                };
                answer.assert_status(200);
            }
        })
    });
    for call in calls {
        call.await.expect("the writer ran");
    }

    let column = async |name: &str| {
        scalar(&f.server, &format!("SELECT {name} FROM ai_project_settings WHERE project_id = ?"), &[json!(pid)]).await
    };
    let ops: Value = serde_json::from_str(column("ops").await.as_str().expect("ops")).expect("json");
    let kept = [
        &ops["lessons_in_prompt"],
        &ops["check_minutes"],
        &ops["question_wait_minutes"],
        &ops["max_tickets"],
        &ops["morning_note"],
        &ops["board_ai"]["stuck_days"],
        &ops["board_ai"]["wip_limit"],
    ];
    let last = [json!(SAVES), json!(SAVES), json!(SAVES), json!(2), json!("07:08"), json!(SAVES), json!(SAVES)];
    assert_eq!(kept.map(Clone::clone), last, "{ops}");
    assert_eq!(column("board_max_parallel").await, json!(SAVES));
    assert_eq!(column("lessons_max").await, json!(SAVES));
    assert_eq!(column("paused_reason").await, json!("stop 8"));
}
