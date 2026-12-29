//! The note "First part is ready to look at" (issue #500): sent once for a release, as soon as a ticket that joined it
//! has a picture, so that the owner sees an early demo.

use kb_db::database;
use kb_db::entities::{release, ticket};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter};
use kb_notify::{EmitFields, emit};
use serde_json::{Map, json};

use super::last_look::{change, joined, of, picture_of};
use super::states::ReleaseState;
use super::{Error, rows};

/// The kind of the notification.
pub const KIND: &str = "first_part";
/// Its headline.
const TITLE: &str = "First part is ready to look at";

/// Sends the note for every release on its way that has a joined ticket with a picture and no note yet.
///
/// # Errors
/// A database error.
pub async fn look() -> Result<(), Error> {
    let session = database::session();
    let open = [ReleaseState::Running, ReleaseState::Ready].map(ReleaseState::name);
    let releases = release::Entity::find().filter(release::Column::State.is_in(open)).all(&session).await?;
    for release in releases.iter().filter(|release| of(release).first_part.is_none()) {
        let keys = joined(&rows::tickets_of(&session, &release.ticket_id).await?);
        for key in keys {
            let Some(found) = ticket::Entity::find_by_id(key.as_str()).one(&session).await? else { continue };
            if picture_of(&found).is_some() {
                send(release, &found).await?;
                break;
            }
        }
    }
    Ok(())
}

async fn send(release: &release::Model, part: &ticket::Model) -> Result<(), Error> {
    let key = release.ticket_id.as_str();
    // noted first: a note that could not be written is not tried for ever, and none is written twice
    let mut first = false;
    change(key, |look| {
        first = look.first_part.is_none();
        look.first_part.get_or_insert_with(|| part.id.clone());
    })
    .await?;
    if !first {
        return Ok(());
    }
    let session = database::session();
    let title = ticket::Entity::find_by_id(key).one(&session).await?.map(|t| t.title).unwrap_or_default();
    let people = kb_notify::people(&session).await.map_err(|e| Error::Other(e.to_string()))?;
    let mut data = Map::new();
    data.insert("picture".into(), json!(part.id));
    let fields = EmitFields {
        project_id: Some(release.project_id.clone()),
        recipients: people,
        title: TITLE.to_string(),
        body: Some(format!("{title}: {}", part.title)),
        target_kind: Some("ticket".into()),
        target_id: Some(key.to_string()),
        ticket_id: Some(key.to_string()),
        data: Some(data),
        ..Default::default()
    };
    emit(KIND, Some(&session), fields).await.map_err(|e| Error::Other(e.to_string()))?;
    session.commit().await?;
    Ok(())
}
