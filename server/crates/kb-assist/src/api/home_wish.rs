//! A wish for Home in words: whether one can be asked here, and the layout Claude proposes. It stores nothing.

use axum::Json;
use axum::http::{HeaderMap, StatusCode, header};
use kb_ai_run::{accounts, cli};
use kb_base::Routes;
use kb_base::error::Body;
use kb_base::origin::local_page;
use serde::Deserialize;
use serde_json::{Map, Value, json};

use crate::api::{Failure, Res, by};
use crate::assistant::engine::{self, OneshotOpts, child_env};
use crate::assistant::errors::Error;
use crate::assistant::home_layout::{self, Grid, Place, Screen, Widget};

/// How long Claude may say nothing before the wish is given up.
const TIMEOUT_S: f64 = 90.0;

const NO_ACCOUNT: &str = "No Claude account on this computer. Sign in with claude to ask.";
const NO_ANSWER: &str = "Claude didn't answer. Nothing changed.";

/// The routes of this file.
pub fn routes() -> Routes {
    Routes::new().get("/api/home/wish", get_wish).post("/api/home/wish", post_wish)
}

fn refusal(status: u16, code: &str, detail: &str) -> Failure {
    Failure::Json(status, json!({"detail": detail, "code": code}))
}

/// Why a wish cannot be asked on this computer; `None` when it can. It runs `claude auth status`, which costs nothing.
async fn missing() -> Option<String> {
    let (path, account) = engine::any_cli().await;
    let Some(path) = path else {
        return Some("Claude Code was not found on this computer. Install it, then ask.".to_string());
    };
    let env = match &account {
        Some(account) => match accounts::env_for(account, &child_env()).await {
            Ok(env) => env,
            Err(_) => return Some(NO_ACCOUNT.to_string()),
        },
        None => child_env(),
    };
    let asked = [path, "auth".to_string(), "status".to_string()];
    let (_, out, _) = cli::run_capture(&asked, 20.0, None, Some(&env)).await.ok()?;
    // only an answer that says so: a CLI that says nothing readable is tried when the wish is sent
    let status: Value = serde_json::from_str(&out).ok()?;
    (status["loggedIn"] == json!(false)).then(|| NO_ACCOUNT.to_string())
}

/// `GET /api/home/wish`: `{ready, message}`.
async fn get_wish() -> Json<Value> {
    let message = missing().await;
    Json(json!({"ready": message.is_none(), "message": message.unwrap_or_default()}))
}

#[derive(Debug, Deserialize)]
struct Wish {
    wish: String,
    grid: Grid,
    widgets: Vec<Widget>,
    #[serde(default)]
    current: Vec<Place>,
    #[serde(default)]
    waiting: u32,
}

/// `POST /api/home/wish`: asks Claude once and answers `{places, note}`, a layout that fits the grid.
async fn post_wish(headers: HeaderMap, Body(body): Body<Wish>) -> Res<(StatusCode, Json<Value>)> {
    // every origin passes the app's CORS, and this route spends the person's plan
    let origin = headers.get(header::ORIGIN).map(|value| value.to_str().unwrap_or_default());
    if !local_page(origin) {
        return Err(refusal(403, "foreign_origin", "A wish can only be asked from this computer."));
    }
    let wish = body.wish.trim();
    if wish.is_empty() || wish.chars().count() > home_layout::WISH_MAX {
        return Err(refusal(422, "bad_wish", "Say what you want to see, in 500 characters at most."));
    }
    let screen = Screen { grid: body.grid, widgets: &body.widgets, current: &body.current, waiting: body.waiting };
    if !home_layout::within_limits(&screen) {
        return Err(refusal(422, "bad_wish", "This screen is too large to ask about."));
    }
    let mut inputs = Map::new();
    inputs.insert("wish".into(), json!(wish));
    inputs.insert("grid".into(), json!(body.grid));
    inputs.insert("widgets".into(), json!(body.widgets));
    inputs.insert("current".into(), json!(body.current));
    inputs.insert("waiting".into(), json!(body.waiting));
    let person = by();
    let opts = OneshotOpts { by: &person, timeout_s: TIMEOUT_S, ..OneshotOpts::default() };
    let turn = engine::oneshot("home-layout", &inputs, opts).await.map_err(|err| match err {
        Error::Assist(exc) => refusal(409, &exc.code, &exc.message),
        other => {
            tracing::warn!(target: "kanban.assistant", "a wish for Home failed: {other}");
            refusal(502, "ai_failed", NO_ANSWER)
        }
    })?;
    if turn.state == "failed" {
        tracing::warn!(target: "kanban.assistant", "a wish for Home failed: {:?}", turn.error);
        return Err(refusal(502, "ai_failed", NO_ANSWER));
    }
    let answer = turn.structured.map(Value::Object).or_else(|| serde_json::from_str(&turn.text).ok());
    let proposal = home_layout::check(&answer.unwrap_or(Value::Null), &screen)
        .map_err(|words| refusal(422, "not_possible", &words))?;
    Ok((StatusCode::OK, Json(json!(proposal))))
}
