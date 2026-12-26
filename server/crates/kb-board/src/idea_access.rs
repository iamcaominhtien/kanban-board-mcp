//! Who may change an idea, its Owner and what others wrote on it: the rules the Idea Space routes and the idea's
//! workspace routes share.

use kb_db::Session;
use kb_db::entities::{idea_comment, idea_log_entry, idea_ticket, member, project};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter};
use kb_doctext::docs_access::{has_access, role_in};

/// What someone who may not change an idea is told.
pub const IDEA_READ_ONLY: &str = "Only owners and members can change ideas. You can still vote and comment.";

/// What someone who may not change an idea's Owner is told.
pub const IDEA_OWNER_ONLY: &str = "Only a project admin or the idea's Owner can change the Owner.";

/// What someone is told whose move of an idea would let them change what others wrote on it.
pub const IDEA_WOULD_TAKE_OVER: &str = "This move would let you change comments or log entries that others wrote. \
    Ask the idea's Owner or an admin of its project to move it.";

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

/// Whether `name` is `actor`, without regard to case.
fn is_same_name(name: Option<&str>, actor: &str) -> bool {
    name.is_some_and(|name| name.to_lowercase() == actor.to_lowercase())
}

/// Whether `actor` is the Owner of the idea. Who added it does not count.
pub fn is_owner(idea: &idea_ticket::Model, actor: &str) -> bool {
    is_same_name(idea.owner.as_deref(), actor)
}

/// Whether `actor` may change the Owner of the ideas of a project that somebody else owns, or nobody: its admins. In a
/// project with no admin who is a person, and for ideas with no project (`None`), anyone may.
pub async fn may_change_any_owner(session: &Session, project_id: Option<&str>, actor: &str) -> Result<bool, DbErr> {
    let Some(project_id) = project_id else { return Ok(true) };
    let members = members_of(session, project_id).await?;
    let has_admin = members.iter().any(|m| m.role == "admin" && m.kind != "ai");
    Ok(!has_admin || role_in(&members, actor) == "admin")
}

/// Whether `actor` may change the Owner of the idea: someone who may edit it and is its Owner or passes
/// [`may_change_any_owner`].
pub async fn may_set_owner(session: &Session, idea: &idea_ticket::Model, actor: &str) -> Result<bool, DbErr> {
    if !may_edit_idea(session, idea, actor).await? {
        return Ok(false);
    }
    Ok(is_owner(idea, actor) || may_change_any_owner(session, idea.project_id.as_deref(), actor).await?)
}

/// Whether the idea holds a comment or a log entry that `actor` did not write.
async fn holds_others_words(session: &Session, idea_id: &str, actor: &str) -> Result<bool, DbErr> {
    let comments = idea_comment::Entity::find().filter(idea_comment::Column::IdeaId.eq(idea_id)).all(session).await?;
    if comments.iter().any(|c| !is_same_name(c.author.as_deref(), actor)) {
        return Ok(true);
    }
    let entries =
        idea_log_entry::Entity::find().filter(idea_log_entry::Column::IdeaId.eq(idea_id)).all(session).await?;
    Ok(entries.iter().any(|e| !is_same_name(e.author.as_deref(), actor)))
}

/// Whether moving the idea to `project_id` (`None`: out of its project) would give `actor` a way to change what others
/// wrote on it that they do not have now.
///
/// The way is the Owner: whoever may set it may make themselves Owner and then change any words ([`may_change_words`]).
/// So the move takes over when `actor` is not the Owner, may not set it where the idea is, and may in the new place
/// ([`may_change_any_owner`]). Their role there does not have to let them edit: in a project with no admin anyone can
/// give themselves one. False while nobody else has written on the idea, and for a project that does not exist (the
/// move answers that itself).
pub async fn move_takes_over_words(
    session: &Session,
    idea: &idea_ticket::Model,
    project_id: Option<&str>,
    actor: &str,
) -> Result<bool, DbErr> {
    if idea.project_id.as_deref() == project_id || is_owner(idea, actor) {
        return Ok(false);
    }
    if let Some(id) = project_id
        && project::Entity::find_by_id(id).one(session).await?.is_none()
    {
        return Ok(false);
    }
    Ok(!may_change_any_owner(session, idea.project_id.as_deref(), actor).await?
        && may_change_any_owner(session, project_id, actor).await?
        && holds_others_words(session, &idea.id, actor).await?)
}

/// Whether `actor` may change what `author` wrote on the idea: the author, the idea's owner, or a project owner. An
/// idea with no project has no project owner, only the board's user.
pub async fn may_change_words(
    session: &Session,
    idea: &idea_ticket::Model,
    author: Option<&str>,
    actor: &str,
) -> Result<bool, DbErr> {
    if is_same_name(author, actor) || is_owner(idea, actor) {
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
