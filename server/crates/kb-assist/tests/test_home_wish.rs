//! A wish for Home: the check of Claude's answer, and the two routes against the stand-in CLI.

// Unix only: the route tests start shell scripts (Windows CI only compiles the tests).
#![cfg(unix)]

mod http;

use kb_assist::assistant::home_layout::{self, Grid, Place, Screen, Widget};
use serde_json::{Value, json};

fn widgets() -> Vec<Widget> {
    let one = |id: &str, name: &str, sizes: &[&str]| Widget {
        id: id.into(),
        name: name.into(),
        sizes: sizes.iter().copied().map(str::to_string).collect(),
    };
    vec![
        one("your_turn", "Your turn", &["2x2", "1x1"]),
        one("tokens", "Tokens this week", &["2x1"]),
        one("review", "Review", &["1x1", "2x1"]),
        one("ticket", "Ticket", &["2x1"]),
    ]
}

fn check(answer: Value, waiting: u32, current: &[Place]) -> Result<Vec<(String, u32, u32)>, String> {
    let widgets = widgets();
    let screen = Screen { grid: Grid { cols: 6, rows: 2 }, widgets: &widgets, current, waiting };
    home_layout::check(&answer, &screen).map(|p| p.places.into_iter().map(|p| (p.id, p.col, p.row)).collect())
}

fn at(id: &str, size: &str, col: u32, row: u32) -> Value {
    json!({"id": id, "size": size, "col": col, "row": row})
}

fn layout(entries: &[Value]) -> Value {
    json!({"widgets": entries, "note": "Tokens are on top."})
}

#[test]
fn test_a_layout_inside_the_grid_is_passed_on() {
    let answer = layout(&[at("tokens", "2x1", 0, 1), at("review", "2x1", 2, 1)]);
    assert_eq!(check(answer, 0, &[]).unwrap(), [("tokens".into(), 0, 1), ("review".into(), 2, 1)]);
}

#[test]
fn test_what_cannot_be_drawn_is_refused_with_its_words() {
    let cases = [
        (layout(&[at("calendar", "2x1", 0, 0)]), "Home has no calendar widget. Nothing changed."),
        (layout(&[at("tokens", "1x1", 0, 0)]), "Tokens this week has no size 1x1. Nothing changed."),
        (layout(&[at("tokens", "2x1", 5, 0)]), "Tokens this week would not fit on this screen. Nothing changed."),
        (
            layout(&[at("tokens", "2x1", 4_294_967_295, 0)]),
            "Tokens this week would not fit on this screen. Nothing changed.",
        ),
        (
            layout(&[at("tokens", "2x1", 0, 0), at("review", "1x1", 1, 0)]),
            "Review and Tokens this week would cover each other. Nothing changed.",
        ),
        (
            layout(&[at("review", "1x1", 0, 0), at("review", "1x1", 1, 0)]),
            "Home shows review only once. Nothing changed.",
        ),
        (
            json!({"widgets": [], "note": "Home has no calendar widget."}),
            "Home has no calendar widget. Nothing changed.",
        ),
        (json!({"widgets": [], "note": ""}), "Home can't draw that. Nothing changed."),
        (Value::Null, "Claude's answer was not a layout. Nothing changed."),
        (layout(&[json!({"id": "tokens"})]), "Claude's answer was not a layout. Nothing changed."),
    ];
    for (answer, words) in cases {
        assert_eq!(check(answer, 0, &[]).unwrap_err(), words);
    }
}

#[test]
fn test_your_turn_stays_while_a_question_waits() {
    let answer = layout(&[at("tokens", "2x1", 0, 1)]);
    let places = check(answer.clone(), 1, &[]).unwrap();
    assert_eq!(places.last().unwrap(), &("your_turn".to_string(), 2, 0));
    assert_eq!(check(answer, 0, &[]).unwrap().len(), 1);
    let full = layout(&[at("tokens", "2x1", 0, 0), at("tokens", "2x1", 0, 1)]);
    assert!(check(full, 1, &[]).is_err());
}

#[test]
fn test_the_same_ticket_widget_twice_is_shown_once() {
    let answer = layout(&[at("ticket", "2x1", 0, 1), at("ticket", "2x1", 2, 1)]);
    assert_eq!(check(answer, 0, &[]).unwrap(), [("ticket".into(), 0, 1)]);
}

#[test]
fn test_a_screen_past_the_limits_is_not_asked_about() {
    let widgets = widgets();
    let screen = |cols, rows, widgets| Screen { grid: Grid { cols, rows }, widgets, current: &[], waiting: 0 };
    assert!(home_layout::within_limits(&screen(16, 12, &widgets[..])));
    assert!(!home_layout::within_limits(&screen(3000, 3000, &widgets[..])));
    assert!(!home_layout::within_limits(&screen(0, 2, &widgets[..])));
    let mut long = widgets.clone();
    long[0].name = "a".repeat(81);
    assert!(!home_layout::within_limits(&screen(6, 2, &long[..])));
    let mut flat = widgets.clone();
    flat[0].sizes = vec!["0x1".into()];
    assert!(!home_layout::within_limits(&screen(6, 2, &flat[..])));
    let many: Vec<Widget> = (0..65).map(|_| widgets[0].clone()).collect();
    assert!(!home_layout::within_limits(&screen(6, 2, &many[..])));
}

#[test]
fn test_a_ticket_keeps_what_it_is_about() {
    let about = |key: &str, col| Place {
        id: "ticket".into(),
        size: "2x1".into(),
        col,
        row: 0,
        ticket: Some(key.into()),
        column: None,
        column_name: None,
    };
    let current = [about("KAN-1", 0), about("KAN-2", 2)];
    let widgets = widgets();
    let screen = Screen { grid: Grid { cols: 6, rows: 2 }, widgets: &widgets, current: &current, waiting: 0 };
    let answer = layout(&[at("ticket", "2x1", 0, 1), at("ticket", "2x1", 2, 1)]);
    let places = home_layout::check(&answer, &screen).unwrap().places;
    let keys: Vec<_> = places.iter().map(|p| p.ticket.as_deref()).collect();
    assert_eq!(keys, [Some("KAN-1"), Some("KAN-2")]);
}

fn wish(words: &str) -> Value {
    let widgets = serde_json::to_value(widgets()).unwrap();
    json!({"wish": words, "grid": {"cols": 6, "rows": 2}, "widgets": widgets, "current": [], "waiting": 0})
}

#[tokio::test]
async fn test_the_wish_routes_answer_a_layout_or_say_why_not() {
    let Some(f) = http::start("test_the_wish_routes", &[]).await else { return };
    let ready = f.c.get("/api/home/wish").await;
    ready.assert_status(200);
    assert_eq!(ready.json(), json!({"ready": true, "message": ""}));

    f.by_skill(&json!({"home-layout": layout(&[at("tokens", "2x1", 0, 1)])}));
    let ok = f.c.post("/api/home/wish", wish("tokens on top")).await;
    ok.assert_status(200);
    assert_eq!(ok.json(), json!({"places": [at("tokens", "2x1", 0, 1)], "note": "Tokens are on top."}));

    f.by_skill(&json!({"home-layout": layout(&[at("calendar", "2x1", 0, 0)])}));
    let unknown = f.c.post("/api/home/wish", wish("my calendar")).await;
    unknown.assert_status(422);
    assert_eq!(
        unknown.json(),
        json!({"detail": "Home has no calendar widget. Nothing changed.", "code": "not_possible"})
    );

    f.c.post("/api/home/wish", wish("   ")).await.assert_status(422);
    f.c.post("/api/home/wish", wish(&"a".repeat(501))).await.assert_status(422);
    let mut huge = wish("tokens");
    huge["grid"] = json!({"cols": 3000, "rows": 3000});
    f.c.post("/api/home/wish", huge).await.assert_status(422);

    // a page of another website must not spend the plan: a "simple" request skips the preflight
    f.by_skill(&json!({"home-layout": layout(&[at("tokens", "2x1", 0, 1)])}));
    let body = serde_json::to_vec(&wish("tokens on top")).unwrap();
    for (origin, status) in [
        ("http://evil.example", 403),
        ("http://localhost.evil.example", 403),
        // a sandboxed frame of any website says `null`: taken only where the app's secret was checked first
        ("null", 403),
        ("file://", 403),
        ("http://localhost:5173", 200),
    ] {
        let headers = [("origin", origin), ("content-type", "text/plain")];
        let answered = f.c.request("POST", "/api/home/wish", &headers, Some(body.clone())).await;
        answered.assert_status(status);
    }

    f.fake(&[("FAKE_CLAUDE_MODE", "logged_out")]);
    let signed_out = f.c.get("/api/home/wish").await;
    assert_eq!(
        signed_out.json(),
        json!({"ready": false, "message": "No Claude account on this computer. Sign in with claude to ask."})
    );
}
