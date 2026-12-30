//! Why Board AI's chat cannot be asked at all just now, for the two states of the window that say so (issue #541): no
//! Claude account is connected, or the account's window is used up.

use chrono::Utc;
use kb_ai::quota;
use kb_db::sea_orm::DbErr;
use serde_json::{Value, json};

use crate::assistant::round::ai::nobody;
use crate::assistant::settings as svc_settings;

/// What keeps the chat of `project_id` from being asked: `{"why":"no_account"}` when the team's Claude account is
/// signed out, `{"why":"limit","until":…}` while its window is used up, `None` otherwise.
///
/// The reserve the person keeps of a window does not count: it holds back what the board starts by itself, and a
/// question is the person's own.
///
/// # Errors
///
/// When the database cannot be read.
pub async fn blocked(project_id: &str) -> Result<Option<Value>, DbErr> {
    if nobody(project_id).await?.is_some_and(|n| n.account) {
        return Ok(Some(json!({"why": "no_account"})));
    }
    let session = kb_db::session();
    let team = svc_settings::first_team(&session, project_id).await?.map(|(_, profile)| profile);
    let state = quota::state_or_default(&session, &quota::key_for(team.as_ref(), None)).await?;
    let now = kb_base::time::now().with_timezone(&Utc);
    Ok(quota::held(Some(&state), Some(now)).map(|until| json!({"why": "limit", "until": until})))
}
