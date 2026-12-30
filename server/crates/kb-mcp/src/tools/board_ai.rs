//! The `board_ai` tool: what the board knows for sure, for Board AI's chat. The reads themselves are in
//! `kb_assist::assistant::facts`; this file says who may call and takes the arguments apart.

use kb_assist::assistant::facts::{self, Action, Error, Query};
use serde_json::{Map, Value};

use crate::common::{self, ToolError, ToolResult, arg_int, arg_str};

/// An argument that holds a moment, when it was given.
fn moment(args: &Map<String, Value>, name: &str) -> Result<Option<chrono::DateTime<chrono::Utc>>, ToolError> {
    let Some(text) = arg_str(args, name).filter(|text| !text.trim().is_empty()) else { return Ok(None) };
    facts::moment_given(&text)
        .map(Some)
        .ok_or_else(|| ToolError::value(format!("`{name}` is a day or a time, such as 2026-03-09T18:00.")))
}

async fn answer(args: Map<String, Value>) -> ToolResult {
    let Some(run) = common::resolve().await? else {
        return Err(ToolError::value(facts::ONLY_CHAT));
    };
    let session = common::async_session();
    if !facts::is_board_chat(&session, &run.run_id).await? {
        return Err(ToolError::value(facts::ONLY_CHAT));
    }
    let word = arg_str(&args, "action").unwrap_or_default();
    let action = match word.as_str() {
        "" => Action::Today,
        word => Action::of_word(word)
            .ok_or_else(|| ToolError::value("`action` is today, log, rounds, actions or checkins.".to_string()))?,
    };
    let ticket = arg_str(&args, "ticket_id");
    let query = Query {
        action,
        ticket: ticket.as_deref(),
        since: moment(&args, "since")?,
        until: moment(&args, "until")?,
        all_projects: arg_str(&args, "projects").as_deref() == Some("all"),
        limit: arg_int(&args, "limit").map(|limit| usize::try_from(limit.max(1)).unwrap_or(1)),
    };
    facts::answer(&session, &run.project_id, &run.on_behalf_of, &run.run_id, query).await.map_err(|err| match err {
        Error::Refused(why) => ToolError::Value(why),
        Error::Db(err) => err.into(),
    })
}

/// Read what needs the person now, the log, Board AI's rounds and changes, or what the teams said. It only reads.
pub async fn board_ai(args: Map<String, Value>) -> ToolResult {
    super::checked_read("board_ai", args, |args| Box::pin(answer(args))).await
}
