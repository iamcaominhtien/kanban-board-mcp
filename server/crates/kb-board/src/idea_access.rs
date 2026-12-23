//! Who may change an idea: the one rule the Idea Space routes and the idea's workspace routes share.

use kb_db::Session;
use kb_db::entities::{idea_ticket, member};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter};
use kb_doctext::docs_access::{has_access, role_in};

/// What someone who may not change an idea is told.
pub const IDEA_READ_ONLY: &str = "Only owners and members can change ideas. You can still vote and comment.";

/// The members of a project.
async fn members_of(session: &Session, project_id: &str) -> Result<Vec<member::Model>, DbErr> {
    member::Entity::find().filter(member::Column::ProjectId.eq(project_id)).all(session).await
}

/// Whether `actor` may move and edit the idea: the members and admins of its project. Anyone may for an idea with no
/// project, and in a project with no member list. Everyone else can read, vote, comment and add ideas of their own.
pub async fn may_edit_idea(session: &Session, idea: &idea_ticket::Model, actor: &str) -> Result<bool, DbErr> {
    let Some(project_id) = idea.project_id.as_deref() else { return Ok(true) };
    let members = members_of(session, project_id).await?;
    if members.is_empty() {
        return Ok(true);
    }
    let role = role_in(&members, actor);
    Ok(role == "member" || role == "admin")
}

/// Whether `actor` belongs to the project: a member with any role, the board's user or the agent. Everyone does in a
/// project with no member list.
pub async fn is_in_project(session: &Session, project_id: &str, actor: &str) -> Result<bool, DbErr> {
    let members = members_of(session, project_id).await?;
    Ok(members.is_empty() || has_access(&members, actor))
}

/// Whether `actor` may change what `author` wrote on the idea: the author, the idea's owner, or a project owner. An
/// idea with no project has no project owner, only the board's user.
pub async fn may_change_words(
    session: &Session,
    idea: &idea_ticket::Model,
    author: Option<&str>,
    actor: &str,
) -> Result<bool, DbErr> {
    let is_actor = |name: Option<&str>| name.is_some_and(|name| name.to_lowercase() == actor.to_lowercase());
    if is_actor(author) || is_actor(idea.owner.as_deref()) {
        return Ok(true);
    }
    let members = match idea.project_id.as_deref() {
        Some(project_id) => {
            let members = members_of(session, project_id).await?;
            if members.is_empty() {
                return Ok(true);
            }
            members
        }
        None => Vec::new(),
    };
    Ok(role_in(&members, actor) == "admin")
}

/// Whether `actor` is an AI: the `agent`, or a name that belongs to an AI member of any project. A person of the same
/// name who is a member of one of `project_ids` is not.
pub async fn is_ai_actor(session: &Session, project_ids: &[&str], actor: &str) -> Result<bool, DbErr> {
    if actor == kb_base::activity::HUMAN_ACTOR {
        return Ok(false);
    }
    if actor == kb_base::activity::AGENT_ACTOR {
        return Ok(true);
    }
    for project_id in project_ids {
        let people: Vec<member::Model> =
            members_of(session, project_id).await?.into_iter().filter(|m| m.kind != "ai").collect();
        if has_access(&people, actor) {
            return Ok(false);
        }
    }
    let ai = member::Entity::find().filter(member::Column::Kind.eq("ai")).all(session).await?;
    Ok(has_access(&ai, actor))
}
