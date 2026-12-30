//! What the tickets know of releases (issue #494): the row of a ticket of type `release`, the release a ticket is in,
//! and the status the board gives a ticket because of one. How a release moves is in `kb_ai_work::releases`.

use kb_base::{activity as act, pytext, time};
use kb_db::Session;
use kb_db::entities::{release, release_ticket, ticket};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{
    ActiveModelTrait, ColumnTrait, Condition, DbErr, EntityTrait, ModelTrait, QueryFilter, QuerySelect,
};
use serde_json::{Value, json};

use super::update::{prompt_pending_dependents, sync_idea};
use super::{Error, clear_pending_flags, dumps, for_edit, loads, save, value_error};

/// The states of a release that is not open any more.
pub const ENDED: [&str; 2] = ["released", "closed"];
/// The most characters a version may have.
pub const MAX_VERSION: usize = 60;
/// The message for a version that cannot be the name of a branch.
pub const BAD_VERSION: &str = "A version can have letters, digits, “.”, “-” and “_”, and no spaces.";
/// The refusal of setting a release to Done by hand.
pub const USE_GO: &str = "Use Go";
/// The refusal of any other status set by hand on an open release.
pub const STATUS_FOLLOWS: &str = "The status of a release follows the release.";

/// The refusal a run gets when it would change what a person approved (issue #498).
pub const FROZEN: &str = "403: this release was approved, so a run cannot change its goal, or add, change or delete a \
                          criterion of a ticket in it, or delete that ticket. Ask a person with ai_run(action='ask').";

/// Refuses a run that would change what was approved: the ticket is an approved open release, or is in one. A person
/// is never refused.
pub(super) async fn keep_approved(session: &Session, ticket_id: &str) -> Result<(), Error> {
    if !act::current_ai().is_some_and(|ai| kb_base::pyjson::truthy(&ai)) {
        return Ok(());
    }
    // released ones are held too: what went out is what was approved
    let approved = |release: &release::Model| !["draft", "closed"].contains(&release.state.as_str());
    let mut frozen = release_of(session, ticket_id).await?.is_some_and(|release| approved(&release));
    let rows = release_ticket::Entity::find()
        .filter(release_ticket::Column::TicketId.eq(ticket_id))
        .filter(release_ticket::Column::State.ne("moved_out"))
        .all(session)
        .await?;
    for row in rows {
        frozen = frozen || release_of(session, &row.release_id).await?.is_some_and(|release| approved(&release));
    }
    if frozen { Err(Error::Forbidden(FROZEN.to_string())) } else { Ok(()) }
}

/// Whether a release in `state` is open.
pub fn is_open(state: &str) -> bool {
    !ENDED.contains(&state)
}

/// Returns the version without spaces around it.
///
/// # Errors
/// It is empty, too long, has another character than letters, digits, `.`, `-` and `_`, or git takes no branch of
/// that name.
pub fn clean_version(version: Option<&str>) -> Result<String, Error> {
    let version = pytext::strip(version.unwrap_or(""));
    if version.is_empty() {
        return value_error("Write a version first");
    }
    if version.chars().count() > MAX_VERSION {
        return value_error(format!("The version must be at most {MAX_VERSION} characters"));
    }
    let letters = version.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'));
    // what git refuses in the name of a branch
    let named = !version.starts_with('.')
        && !version.ends_with('.')
        && !version.contains("..")
        && !version.to_ascii_lowercase().ends_with(".lock");
    if letters && named { Ok(version.to_string()) } else { value_error(BAD_VERSION) }
}

/// The open release of the project with this version, whatever the case of its letters: two of them would want one
/// folder on a computer that does not tell the cases apart.
///
/// # Errors
/// A database error.
pub async fn open_with_version(
    session: &Session,
    project_id: &str,
    version: &str,
) -> Result<Option<release::Model>, DbErr> {
    let open = release::Entity::find()
        .filter(release::Column::ProjectId.eq(project_id))
        .filter(release::Column::State.is_not_in(ENDED))
        .all(session)
        .await?;
    Ok(open.into_iter().find(|r| r.version.eq_ignore_ascii_case(version)))
}

/// Writes the release row of a new ticket. The caller commits.
pub(super) async fn insert_release(session: &Session, ticket: &ticket::Model, version: &str) -> Result<(), Error> {
    if let Some(taken) = open_with_version(session, &ticket.project_id, version).await? {
        return value_error(format!(
            "There is an open release {} already: {}. Give this one another version.",
            taken.version, taken.ticket_id
        ));
    }
    let mut row = release::new();
    row.ticket_id = Set(ticket.id.clone());
    row.project_id = Set(ticket.project_id.clone());
    row.version = Set(version.to_string());
    row.branch = Set(format!("release/{version}"));
    row.insert(session).await?;
    Ok(())
}

/// The release row of a ticket of type `release`, `None` for every other ticket.
///
/// # Errors
/// A database error.
pub async fn release_of(session: &Session, ticket_id: &str) -> Result<Option<release::Model>, DbErr> {
    release::Entity::find_by_id(ticket_id).one(session).await
}

/// The open release the ticket is in and its row there. One that was moved out is in none.
///
/// # Errors
/// A database error.
pub async fn open_release_with(
    session: &Session,
    ticket_id: &str,
) -> Result<Option<(release::Model, release_ticket::Model)>, DbErr> {
    let rows = release_ticket::Entity::find()
        .filter(release_ticket::Column::TicketId.eq(ticket_id))
        .filter(release_ticket::Column::State.ne("moved_out"))
        .all(session)
        .await?;
    for row in rows {
        if let Some(found) = release_of(session, &row.release_id).await?.filter(|r| is_open(&r.state)) {
            return Ok(Some((found, row)));
        }
    }
    Ok(None)
}

/// Why the ticket hands nothing over by itself: it joins an open release, or it is one. `None` for every other ticket.
///
/// # Errors
/// A database error.
pub async fn no_handover(session: &Session, ticket_id: &str) -> Result<Option<String>, DbErr> {
    if release_of(session, ticket_id).await?.is_some_and(|r| is_open(&r.state)) {
        return Ok(Some(USE_GO.to_string()));
    }
    let found = open_release_with(session, ticket_id).await?;
    Ok(found.map(|(release, _)| format!("This ticket joins release {}", release.version)))
}

/// Refuses a status set by hand on a release: an open one moves with its state, and one that was closed is not done.
pub(super) async fn check_status(session: &Session, ticket: &ticket::Model, status: &str) -> Result<(), Error> {
    if ticket.r#type != "release" || ticket.status == status {
        return Ok(());
    }
    let Some(release) = release_of(session, &ticket.id).await? else { return Ok(()) };
    keep_approved(session, &ticket.id).await?;
    if status == "done" && release.state != "released" {
        return Err(Error::Conflict(USE_GO.to_string()));
    }
    if is_open(&release.state) {
        return Err(Error::Conflict(STATUS_FOLLOWS.to_string()));
    }
    Ok(())
}

/// Refuses to delete an approved release that is still open, and a ticket whose code the board puts on the branch of its
/// release at this moment.
pub(super) async fn may_delete(session: &Session, ticket_id: &str) -> Result<(), Error> {
    if let Some(release) = release_of(session, ticket_id).await? {
        if is_open(&release.state) && release.state != "draft" {
            return Err(Error::Conflict(format!("Close release {} first", release.version)));
        }
    }
    let rows = release_ticket::Entity::find()
        .filter(release_ticket::Column::TicketId.eq(ticket_id))
        .filter(release_ticket::Column::State.ne("in"))
        .all(session)
        .await?;
    let joins = |row: &release_ticket::Model| {
        serde_json::from_str::<Value>(&row.reason).is_ok_and(|note| note["puts"].is_string())
    };
    if rows.iter().any(joins) {
        return Err(Error::Conflict(format!("{ticket_id} is joining its release now. Try again in a moment.")));
    }
    Ok(())
}

/// With a ticket that is deleted its rows go. One that has joined stays in the list of its release by its key. What a
/// closed release had joined stays written too, also when its ticket is deleted: other branches may hold that code, and
/// the board keeps it out of the base branch. Does not commit.
pub(super) async fn on_delete(session: &Session, ticket: &ticket::Model) -> Result<(), Error> {
    if let Some(release) = release_of(session, &ticket.id).await? {
        if release.state == "closed" && !release.base_branch.is_empty() {
            return Ok(());
        }
        release_ticket::Entity::delete_many()
            .filter(release_ticket::Column::ReleaseId.eq(ticket.id.as_str()))
            .exec(session)
            .await?;
        release.delete(session).await?;
        return Ok(());
    }
    release_ticket::Entity::delete_many()
        .filter(release_ticket::Column::TicketId.eq(ticket.id.as_str()))
        .filter(release_ticket::Column::State.ne("in"))
        .exec(session)
        .await?;
    Ok(())
}

/// The keys of the open releases the ticket has a row in, moved out or not.
///
/// # Errors
/// A database error.
pub async fn releases_listing(session: &Session, ticket_id: &str) -> Result<Vec<String>, DbErr> {
    let ids: Vec<String> = release_ticket::Entity::find()
        .select_only()
        .column(release_ticket::Column::ReleaseId)
        .filter(release_ticket::Column::TicketId.eq(ticket_id))
        .into_tuple()
        .all(session)
        .await?;
    let open = release::Entity::find()
        .filter(Condition::all().add(release::Column::TicketId.is_in(ids)).add(release::Column::State.is_not_in(ENDED)))
        .all(session)
        .await?;
    Ok(open.into_iter().map(|r| r.ticket_id).collect())
}

/// Gives a ticket the status that its release asks for: written in its activity, with none of the guards of a move by
/// hand (the release has looked already) and no hand-over. Returns whether anything changed.
///
/// # Errors
/// A database error, or a stored list that cannot be read.
pub async fn follow_status(session: &Session, ticket_id: &str, status: &str) -> Result<bool, Error> {
    let Some(stored) = for_edit(session, ticket_id).await? else { return Ok(false) };
    if stored.status == status {
        session.rollback().await?;
        return Ok(false);
    }
    let previous = stored.status.clone();
    let mut ticket = stored.clone();
    let mut activity = loads(&ticket.activity_log)?;
    activity.push(act::entry("status", json!(previous), json!(status), None, None, None));
    ticket.activity_log = dumps(&activity);
    ticket.status = status.to_string();
    ticket.wont_do_reason = None;
    if status == "done" && ticket.pending {
        clear_pending_flags(&mut ticket);
    }
    ticket.updated_at = time::now_iso();
    let ticket = save(session, &stored, ticket).await?;
    if status == "done" {
        prompt_pending_dependents(session, &ticket, "blocker_done", &ticket.updated_at).await?;
    }
    sync_idea(session, &ticket, &previous).await?;
    session.commit().await?;
    Ok(true)
}

/// Writes into the ticket's activity what a person said about it in its release: `field`, from `from` to `to`.
///
/// # Errors
/// A database error, or a stored list that cannot be read.
pub async fn note_activity(session: &Session, ticket_id: &str, field: &str, from: &str, to: &str) -> Result<(), Error> {
    let Some(stored) = for_edit(session, ticket_id).await? else { return Ok(()) };
    let mut ticket = stored.clone();
    let mut activity = loads(&ticket.activity_log)?;
    activity.push(act::entry(field, json!(from), json!(to), None, None, None));
    ticket.activity_log = dumps(&activity);
    ticket.updated_at = time::now_iso();
    save(session, &stored, ticket).await?;
    session.commit().await?;
    Ok(())
}

/// The rules of the project and the ticket for Done that it does not meet, in the words of a refused move to Done.
/// `without` are blockers a person let it go on without.
///
/// # Errors
/// A database error, or a stored list that cannot be read.
pub async fn done_violations(
    session: &Session,
    ticket: &ticket::Model,
    without: &[String],
) -> Result<Vec<String>, Error> {
    super::update::done_violations(session, ticket, &Value::Null, without).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_version_is_the_name_of_a_branch() {
        for good in ["5.12", "5.12-rc.1", "v1_0", "2026", " 5.12 "] {
            assert_eq!(clean_version(Some(good)).unwrap(), good.trim(), "{good}");
        }
        for bad in ["5.12 beta?", "a/b", "é", "a..b", ".5", "5.", "x.lock", "5.12\n1", "-~1", "@{"] {
            assert_eq!(clean_version(Some(bad)).unwrap_err().to_string(), BAD_VERSION, "{bad}");
        }
        assert_eq!(clean_version(Some("  ")).unwrap_err().to_string(), "Write a version first");
        assert_eq!(clean_version(None).unwrap_err().to_string(), "Write a version first");
        assert!(clean_version(Some(&"1".repeat(61))).unwrap_err().to_string().contains("at most 60"));
    }

    #[test]
    fn a_release_is_open_until_it_is_released_or_closed() {
        for open in ["draft", "running", "paused", "ready", "handed_over"] {
            assert!(is_open(open), "{open}");
        }
        assert!(!is_open("released") && !is_open("closed"));
    }
}
