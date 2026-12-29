//! The AIs from outside the board's teams (a person's own Claude Code and other tools that call the MCP server):
//! one row in `mcp_client` for each connection, the name it shows, and what it last wrote to.
//!
//! A connection is told apart by the random id it sends; every client that sends none shares one entry. Its label is
//! given once, at its first call, and never changes.

use chrono::{DateTime, Duration, Utc};
use kb_ai::store::parse_iso;
use kb_base::{events, time};
use kb_db::database;
use kb_db::entities::{ai_question, mcp_client, ticket};
use kb_db::requests::{self, RequestKey};
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{ActiveModelTrait, ActiveValue::Set, ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use serde_json::{Value, json};

/// The id of every client that sends none.
pub const ANONYMOUS_ID: &str = "anonymous";
/// The name of a client that sends none.
pub const UNNAMED: &str = "Outside AI";
/// The most characters of an id, a name or a label.
pub const MAX_NAME: usize = 100;
/// A second connection of a name gets a number while another one called within this long.
pub const NUMBER_WINDOW_MINUTES: i64 = 30;
/// How long after its last call a connection counts as at work.
pub const AT_WORK_MINUTES: i64 = 10;
/// The last call is written at most this often, so that a chatty client does not write on every read.
const SEEN_EVERY_SECONDS: i64 = 120;

/// The name of the MCP client program as a person knows it; other names are shown as sent.
const KNOWN_NAMES: [(&str, &str); 1] = [("claude-code", "Claude Code")];

/// A header as sent, without control characters and cut to [`MAX_NAME`] characters; `None` when nothing is left.
pub fn clean(raw: &str) -> Option<String> {
    // a tab or a new line separates words; other control characters, and the invisible ones that hide or turn text
    // around (zero width, bidirectional marks), go
    let kept: String = raw
        .chars()
        .map(|c| if c.is_whitespace() { ' ' } else { c })
        .filter(|c| !c.is_control() && !matches!(c, '\u{200b}' | '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}'))
        .collect();
    let cut: String = kept.trim().chars().take(MAX_NAME).collect();
    let cut = cut.trim_end().to_string();
    (!cut.is_empty()).then_some(cut)
}

/// The label of the `number`th connection of `name` (1 has no number), at most [`MAX_NAME`] characters with it.
fn label_of(name: &str, number: usize) -> String {
    let suffix = if number > 1 { format!(" {number}") } else { String::new() };
    let base: String = name.chars().take(MAX_NAME - suffix.chars().count()).collect();
    format!("{}{suffix}", base.trim_end())
}

/// The first label of `name` that none of `taken` has.
fn free_label(name: &str, taken: &[String]) -> String {
    (1..).map(|n| label_of(name, n)).find(|label| !taken.contains(label)).unwrap_or_else(|| label_of(name, 1))
}

fn at(text: &str) -> Option<DateTime<Utc>> {
    parse_iso(Some(text)).map(|t| t.with_timezone(&Utc))
}

/// Whether a connection whose last call was `last_seen` is still at work at `now`.
pub fn at_work(last_seen: &str, now: DateTime<Utc>) -> bool {
    at(last_seen).is_some_and(|seen| now - seen < Duration::minutes(AT_WORK_MINUTES))
}

/// A connection that called: its id and the label it shows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Caller {
    pub id: String,
    pub label: String,
}

/// The row of one connection.
pub async fn find(id: &str) -> Result<Option<mcp_client::Model>, DbErr> {
    mcp_client::Entity::find_by_id(id).one(&database::session()).await
}

/// A tool call of the connection that sent `id` and `name` (as they came, not cleaned yet): adds its row and label at
/// the first one, and keeps the time of the last one.
pub async fn seen(id: Option<&str>, name: Option<&str>) -> Result<Caller, DbErr> {
    let name = name.and_then(clean);
    let id = match (id.and_then(clean), &name) {
        (Some(id), _) => id,
        (None, Some(name)) => label_of(&format!("name:{name}"), 1),
        (None, None) => ANONYMOUS_ID.to_string(),
    };
    let session = database::session();
    let now = time::now();
    if let Some(row) = mcp_client::Entity::find_by_id(id.as_str()).one(&session).await? {
        if at(&row.last_seen).is_none_or(|last| now - last >= Duration::seconds(SEEN_EVERY_SECONDS)) {
            // the row was read: a busy database must not take the call's name from it
            if let Err(err) = touch(&id).await {
                tracing::warn!(target: "kanban.ai.runs", "The last call of a client could not be kept: {err}");
            }
        }
        return Ok(Caller { id, label: row.label });
    }
    let shown = name
        .as_deref()
        .map_or(UNNAMED, |n| KNOWN_NAMES.iter().find(|(sent, _)| *sent == n).map_or(n, |(_, known)| known));
    // one new connection at a time, across processes: two programs started together must not both be "Claude Code"
    let Some(key) = RequestKey::new("mcp-client", Some("naming"), &json!([])) else {
        return Err(DbErr::Custom("no key for naming a client".to_string()));
    };
    requests::claim(&session, &key).await?;
    // another call of this connection may have added it while this one waited
    if let Some(row) = mcp_client::Entity::find_by_id(id.as_str()).one(&session).await? {
        return Ok(Caller { id, label: row.label });
    }
    let since = now - Duration::minutes(NUMBER_WINDOW_MINUTES);
    let taken: Vec<String> = mcp_client::Entity::find()
        .all(&session)
        .await?
        .into_iter()
        .filter(|row| at(&row.last_seen).is_some_and(|seen| seen > since))
        .map(|row| row.label)
        .collect();
    let label = free_label(shown, &taken);
    let row = mcp_client::ActiveModel {
        id: Set(id.clone()),
        client_name: Set(name.unwrap_or_default()),
        label: Set(label.clone()),
        first_seen: Set(time::iso(&now)),
        last_seen: Set(time::iso(&now)),
        ticket_id: Set(None),
        project_id: Set(None),
        last_action: Set(None),
    };
    row.insert(&session).await?;
    requests::release(&session, &key).await?;
    session.commit().await?;
    // only the list of outside AIs shows this: without the mark every window would read everything again
    events::mark_announced();
    Ok(Caller { id, label })
}

/// Keep that the connection `id` called now.
pub async fn touch(id: &str) -> Result<(), DbErr> {
    let session = database::session();
    mcp_client::Entity::update_many()
        .col_expr(mcp_client::Column::LastSeen, Expr::value(time::now_iso()))
        .filter(mcp_client::Column::Id.eq(id))
        .exec(&session)
        .await?;
    session.commit().await?;
    events::mark_announced();
    Ok(())
}

/// Keep what the connection `id` last wrote: the ticket and the kind of thing it did there. It announces nothing: a
/// write of a ticket is announced by the write itself, after this.
pub async fn wrote(id: &str, ticket_id: &str, action: &str) -> Result<(), DbErr> {
    let session = database::session();
    let project = ticket::Entity::find_by_id(ticket_id).one(&session).await?.map(|t| t.project_id);
    let mut update = mcp_client::Entity::update_many()
        .col_expr(mcp_client::Column::TicketId, Expr::value(ticket_id))
        .col_expr(mcp_client::Column::LastAction, Expr::value(action))
        .col_expr(mcp_client::Column::LastSeen, Expr::value(time::now_iso()))
        .filter(mcp_client::Column::Id.eq(id));
    // a deleted ticket keeps the project it was in
    if let Some(project) = project {
        update = update.col_expr(mcp_client::Column::ProjectId, Expr::value(project));
    }
    update.exec(&session).await?;
    session.commit().await
}

/// Tell open windows that the list of outside AIs changed.
pub async fn changed() {
    events::publish(events::INVALIDATE, &["outside"]).await;
}

/// The connections a project's page shows: those whose last ticket is in it, and those that have written to none;
/// the newest call first.
pub async fn list(project_id: &str) -> Result<Vec<Value>, DbErr> {
    let session = database::session();
    let rows: Vec<mcp_client::Model> = mcp_client::Entity::find()
        .order_by_desc(mcp_client::Column::LastSeen)
        .all(&session)
        .await?
        .into_iter()
        .filter(|row| row.project_id.as_deref().is_none_or(|p| p == project_id))
        .collect();
    let asking: Vec<(String, String)> = ai_question::Entity::find()
        .filter(ai_question::Column::State.eq("open"))
        .filter(ai_question::Column::RunId.is_null())
        .order_by_asc(ai_question::Column::AskedAt)
        .all(&session)
        .await?
        .into_iter()
        .filter(|q| q.project_id == project_id)
        .filter_map(|q| asker_client(&q).map(|client| (client, q.id)))
        .collect();
    let now = time::now();
    let ids: Vec<&str> = rows.iter().filter_map(|row| row.ticket_id.as_deref()).collect();
    let titles: std::collections::HashMap<String, String> = ticket::Entity::find()
        .filter(ticket::Column::Id.is_in(ids))
        .all(&session)
        .await?
        .into_iter()
        .map(|t| (t.id, t.title))
        .collect();
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        let title = row.ticket_id.as_ref().and_then(|id| titles.get(id));
        out.push(json!({
            "id": row.id,
            "label": row.label,
            "client_name": row.client_name,
            "ticket_id": row.ticket_id,
            "ticket_title": title,
            "ticket_deleted": row.ticket_id.is_some() && title.is_none(),
            "last_action": row.last_action,
            "first_seen": row.first_seen,
            "last_seen": row.last_seen,
            "at_work": at_work(&row.last_seen, now),
            "question_id": asking.iter().find(|(client, _)| *client == row.id).map(|(_, id)| id),
        }));
    }
    Ok(out)
}

/// The connection that asked a question; `None` for a team's or the board's.
pub fn asker_client(row: &ai_question::Model) -> Option<String> {
    let asker: Value = serde_json::from_str(&row.asker).ok()?;
    (asker.get("kind")?.as_str()? == "outside").then(|| asker.get("client")?.as_str().map(str::to_string))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_header_is_cleaned_and_cut() {
        assert_eq!(clean("  Claude\u{7} Code\r\n "), Some("Claude Code".to_string()));
        assert_eq!(clean("Trợ\tlý"), Some("Trợ lý".to_string()));
        assert_eq!(clean("a\u{202e}b\u{200b}"), Some("ab".to_string()));
        assert_eq!(clean("\u{200b}\u{feff}"), None);
        assert_eq!(clean(&"é".repeat(150)).map(|n| n.chars().count()), Some(MAX_NAME));
        assert_eq!(clean("\u{0}\t "), None);
    }

    #[test]
    fn the_first_free_number_is_given_and_the_label_stays_within_the_limit() {
        let taken = ["A".to_string(), "A 3".to_string()];
        assert_eq!(free_label("A", &taken), "A 2");
        assert_eq!(free_label("A", &[]), "A");
        let long = "n".repeat(MAX_NAME);
        let second = free_label(&long, std::slice::from_ref(&long));
        assert_eq!(second.chars().count(), MAX_NAME);
        assert!(second.ends_with(" 2"));
    }
}
