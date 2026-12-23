//! What an idea remembers about the tickets it was promoted to (the activity entries of Promote), and keeping the
//! files that moved to such a ticket when the ticket is dropped or deleted.

use kb_base::time;
use kb_db::Session;
use kb_db::entities::{idea_ticket, ticket};
use kb_db::save_model;
use kb_db::sea_orm::EntityTrait;
use serde_json::{Map, Value, json};

use crate::error::Error;
use crate::idea_tickets::{add_trail, safe_json};

/// How the label of the activity entry that Promote writes starts.
pub(crate) const PROMOTED_LABEL: &str = "Promoted to ticket ";

/// One time an idea was promoted.
pub(crate) struct Promotion {
    /// The ticket made (the parent, for a split).
    pub ticket_id: String,
    /// What happened to the workspace: "move", "copy" or "leave"; None for a promotion made before 4.1 recorded it.
    pub workspace: Option<String>,
}

/// The idea's promotions, oldest first.
pub(crate) fn promotions(idea: &idea_ticket::Model) -> Vec<Promotion> {
    safe_json(&idea.activity_trail)
        .iter()
        .filter(|entry| entry["label"].as_str().is_some_and(|label| label.starts_with(PROMOTED_LABEL)))
        .filter_map(|entry| {
            let ticket_id = entry["meta"]["ticket"].as_str()?.to_string();
            Some(Promotion { ticket_id, workspace: entry["meta"]["workspace"].as_str().map(str::to_string) })
        })
        .collect()
}

/// The idea `ticket` was made from and the promotion that made it; None for a ticket that no Promote made (a
/// sub-ticket of a split carries `from_idea_id` too) or whose idea is gone.
pub(crate) async fn promotion_of(
    session: &Session,
    ticket: &ticket::Model,
) -> Result<Option<(idea_ticket::Model, Promotion)>, Error> {
    let Some(idea_id) = ticket.from_idea_id.as_deref() else { return Ok(None) };
    let Some(idea) = idea_ticket::Entity::find_by_id(idea_id).one(session).await? else { return Ok(None) };
    let promotion = promotions(&idea).into_iter().rfind(|p| p.ticket_id == ticket.id);
    Ok(promotion.map(|promotion| (idea, promotion)))
}

/// The most recent ticket made from this idea that still exists (Won't do counts: it can be restored).
pub(crate) async fn earlier_ticket(
    session: &Session,
    idea: &idea_ticket::Model,
) -> Result<Option<ticket::Model>, Error> {
    for promotion in promotions(idea).into_iter().rev() {
        if let Some(found) = ticket::Entity::find_by_id(promotion.ticket_id.as_str()).one(session).await? {
            if found.from_idea_id.as_deref() == Some(idea.id.as_str()) {
                return Ok(Some(found));
            }
        }
    }
    Ok(None)
}

/// Copies the files of a promoted ticket back to its idea, when they were moved from it (or it is not known), without
/// replacing anything the idea has. Does nothing for any other ticket. Does not commit.
///
/// # Errors
/// The reason in words for a person, when a file cannot be copied; the ticket's folder must then be kept.
pub async fn keep_ticket_files(session: &Session, ticket: &ticket::Model) -> Result<(), String> {
    let failed = |error: Error| error.to_string();
    let Some((idea, promotion)) = promotion_of(session, ticket).await.map_err(failed)? else { return Ok(()) };
    if matches!(promotion.workspace.as_deref(), Some("copy" | "leave")) {
        return Ok(());
    }
    let copied = kb_board::workspace::keep_copy(session, &ticket.id, &idea.id, &ticket.id)
        .await
        .map_err(|error| format!("its files could not be copied to idea {} ({error}). Fix that first.", idea.id))?;
    if copied > 0 {
        let mut changed = idea.clone();
        let files = if copied == 1 { "file" } else { "files" };
        let label = format!("{copied} {files} of {} copied to this idea's workspace", ticket.id);
        let mut meta = Map::new();
        meta.insert("ticket".into(), json!(ticket.id));
        add_trail(&mut changed, &label, &time::now_iso(), Some("system"), None, Some(meta), false);
        save_model(session, &idea, changed).await.map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// An activity entry about a ticket that does not move the idea, written by the system.
pub(crate) fn note(idea: &mut idea_ticket::Model, label: &str, now: &str, ticket_id: &str) {
    let mut meta = Map::new();
    meta.insert("ticket".into(), Value::String(ticket_id.to_string()));
    add_trail(idea, label, now, Some("system"), None, Some(meta), false);
}
