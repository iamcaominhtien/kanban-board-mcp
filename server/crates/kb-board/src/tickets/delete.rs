//! `services/tickets.py`, lines 756-796: deleting a ticket with its workspace, leaving nothing that points at it.

use kb_base::time;
use kb_db::Session;
use kb_db::entities::{board_commit, review_finding, ticket, ticket_check};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, ModelTrait, QueryFilter};
use serde_json::Value;

use super::update::prompt_pending_dependents;
use super::{Error, dumps, for_edit, keep_files_early, loads, releases, save};
use crate::hooks;
use crate::workspace::remove_ticket_workspace;

/// Delete a ticket; return False if it does not exist.
pub async fn delete_ticket(session: &Session, ticket_id: &str) -> Result<bool, Error> {
    releases::keep_approved(session, ticket_id).await?;
    releases::may_delete(session, ticket_id).await?;
    keep_files_early(session, ticket_id, false).await?;
    let Some(ticket) = for_edit(session, ticket_id).await? else {
        return Ok(false);
    };
    let listed_in = releases::releases_listing(session, ticket_id).await?;
    releases::may_delete(session, ticket_id).await?;
    if let Some(ideas) = hooks::idea_promote() {
        // first, while nothing has changed yet: files that cannot be saved stop the delete
        if let Err(reason) = ideas.keep_ticket_files(session, &ticket).await {
            return Err(Error::Value(format!("{ticket_id} was not deleted: {reason}")));
        }
        ideas.on_ticket_deleted(session, &ticket).await?;
    }
    releases::on_delete(session, &ticket).await?;

    // Don't leave dangling references behind: detach children, drop block/link entries
    let now = time::now_iso();
    let children = ticket::Entity::find().filter(ticket::Column::ParentId.eq(ticket_id)).all(session).await?;
    for child in children {
        let mut detached = child.clone();
        detached.parent_id = None;
        detached.updated_at = now.clone();
        save(session, &child, detached).await?;
    }
    prompt_pending_dependents(session, &ticket, "blocker_removed", &now).await?;
    // read after the two steps above, so that each row carries what they wrote (Python holds one object per row)
    let others = ticket::Entity::find()
        .filter(ticket::Column::ProjectId.eq(ticket.project_id.as_str()))
        .filter(ticket::Column::Id.ne(ticket_id))
        .all(session)
        .await?;
    let this = Value::String(ticket_id.to_string());
    for other in others {
        let blocks = loads(&other.blocks)?;
        let blocked_by = loads(&other.blocked_by)?;
        let links = loads(&other.links)?;
        let new_links: Vec<Value> = links.iter().filter(|lk| lk.get("target_id") != Some(&this)).cloned().collect();
        if blocks.contains(&this) || blocked_by.contains(&this) || new_links.len() != links.len() {
            let mut cleaned = other.clone();
            cleaned.blocks = dumps(&blocks.into_iter().filter(|b| *b != this).collect::<Vec<_>>());
            cleaned.blocked_by = dumps(&blocked_by.into_iter().filter(|b| *b != this).collect::<Vec<_>>());
            cleaned.links = dumps(&new_links);
            cleaned.updated_at = now.clone();
            save(session, &other, cleaned).await?;
        }
    }
    review_finding::Entity::delete_many().filter(review_finding::Column::TicketId.eq(ticket_id)).exec(session).await?;
    board_commit::Entity::delete_many().filter(board_commit::Column::TicketId.eq(ticket_id)).exec(session).await?;
    // the results of its checks go with it: a key that is used again must not show them
    ticket_check::Entity::delete_many().filter(ticket_check::Column::TicketId.eq(ticket_id)).exec(session).await?;
    ticket.delete(session).await?;
    session.commit().await?;
    remove_ticket_workspace(session, ticket_id).await;
    if let Some(ai) = hooks::ai_runs().filter(|_| !listed_in.is_empty()) {
        ai.release_lost_ticket(&listed_in).await;
    }
    Ok(true)
}
