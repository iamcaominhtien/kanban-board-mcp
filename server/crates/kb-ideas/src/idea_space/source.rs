//! Where an idea came from, as a line of text, and the drawings that come with a new idea.

use std::collections::HashSet;

use kb_db::Session;
use kb_db::entities::{canvas, docs_page, idea_ticket, sketch, ticket};
use kb_db::sea_orm::{ActiveModelTrait, ActiveValue::Set, ColumnTrait, EntityTrait, IntoActiveModel, QueryFilter};
use serde_json::{Value, json};

use super::{get, json_or};
use crate::error::Error;

/// The owner of a drawing made in Quick add, before its idea exists (`kb_draw::sketches::NEW_IDEA_OWNER`).
pub const NEW_IDEA_OWNER: &str = "new-idea";

/// A text that cannot break out of the label of a Markdown link.
fn plain(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ").replace('\\', "\\\\").replace('[', "\\[").replace(']', "\\]")
}

/// The address in this app of the place the idea was made from, when it is still there.
async fn place_url(session: &Session, source: &str, reference: &Value) -> Result<Option<String>, Error> {
    let text = |key: &str| get(reference, key).as_str().filter(|v| !v.is_empty());
    let Some(id) = text("id") else { return Ok(None) };
    let on_doc = source == "doc" || (source == "comment" && text("place") == Some("doc"));
    let (project, query) = if on_doc {
        let page = docs_page::Entity::find_by_id(id).one(session).await?;
        (page.filter(|p| p.deleted_at.is_none()).map(|p| p.project_id), "docs")
    } else {
        (ticket::Entity::find_by_id(id).one(session).await?.map(|t| t.project_id), "ticket")
    };
    let anchor = text("anchor").filter(|a| a.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'));
    Ok(project.map(|project| {
        let anchor = anchor.map(|a| format!("#{a}")).unwrap_or_default();
        format!("/?proj={project}&{query}={id}{anchor}")
    }))
}

/// "Source: from Doc “[AI limits](…)”, added by Linh Pham": where an idea came from and who wrote it down, as Markdown.
/// `None` for an idea the board's own user typed in.
pub async fn source_line(session: &Session, idea: &idea_ticket::Model) -> Result<Option<String>, Error> {
    let reference = json_or(&idea.source_ref, json!({}));
    let text = |key: &str| get(&reference, key).as_str().filter(|v| !v.is_empty());
    // the id of a Docs page says nothing to a reader; a ticket key does
    let on_doc = idea.source == "doc" || text("place") == Some("doc");
    // a Doc that was not on screen has its id for a label
    let label = text("label").filter(|label| !on_doc || Some(*label) != text("id")).map(plain);
    let name = label.clone().or_else(|| text("id").filter(|_| !on_doc).map(plain));
    let linked = match (name, place_url(session, &idea.source, &reference).await?) {
        (Some(name), Some(url)) => Some(format!("[{name}]({url})")),
        (None, Some(url)) => Some(format!("[a Doc]({url})")),
        (name, None) => name,
    };
    let author = idea.created_by.as_deref().filter(|a| !a.is_empty() && *a != "user").map(plain);
    let place = match idea.source.as_str() {
        "doc" => Some(match linked {
            Some(doc) if label.is_some() => format!("from Doc “{doc}”"),
            Some(doc) => format!("from {doc}"),
            None => "from a Doc".to_string(),
        }),
        "comment" => {
            Some(linked.map_or_else(|| "from a comment".to_string(), |place| format!("from a comment in {place}")))
        }
        "ticket" => Some(format!("from {}", linked.unwrap_or_else(|| "a ticket".to_string()))),
        "selection" => Some(match text("label").map(plain) {
            Some(label) => format!("from “{label}”"),
            None => "from highlighted text".to_string(),
        }),
        "picture" => Some("from a picture".to_string()),
        "import" => Some("imported".to_string()),
        "ai" => {
            let by = text("by").map(plain).or_else(|| author.clone()).unwrap_or_else(|| "an AI team".to_string());
            let on = linked.map(|on| format!(" on {on}")).unwrap_or_default();
            return Ok(Some(format!("Source: suggested by {by}{on}")));
        }
        _ => None,
    };
    Ok(match (place, author) {
        (Some(place), Some(author)) => Some(format!("Source: {place}, added by {author}")),
        (Some(place), None) => Some(format!("Source: {place}")),
        (None, Some(author)) => Some(format!("Source: added by {author}")),
        (None, None) => None,
    })
}

/// The ids behind `scheme` (`sketch:` or `canvas:`) that a Markdown text places.
fn drawing_ids(markdown: &str, scheme: &str) -> HashSet<String> {
    markdown
        .split(&format!("({scheme}"))
        .skip(1)
        .map(|rest| rest.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_').collect::<String>())
        .filter(|id| !id.is_empty())
        .collect()
}

/// Give the sketches and canvases that `markdown` places, and that were drawn before their idea existed, to the idea.
/// Drawings that already belong to something keep their owner.
pub async fn adopt_drawings(
    session: &Session,
    idea_id: &str,
    project_id: Option<&str>,
    markdown: &str,
) -> Result<(), Error> {
    let sketches = drawing_ids(markdown, "sketch:");
    if !sketches.is_empty() {
        let mine = sketch::Entity::find()
            .filter(sketch::Column::Id.is_in(sketches))
            .filter(sketch::Column::OwnerKind.eq("idea"))
            .filter(sketch::Column::OwnerId.eq(NEW_IDEA_OWNER))
            .all(session)
            .await?;
        for row in mine {
            let mut row = row.into_active_model();
            row.owner_id = Set(idea_id.to_string());
            row.project_id = Set(project_id.map(str::to_string));
            row.update(session).await?;
        }
    }
    let canvases = drawing_ids(markdown, "canvas:");
    if !canvases.is_empty() {
        let mine = canvas::Entity::find()
            .filter(canvas::Column::Id.is_in(canvases))
            .filter(canvas::Column::OwnerKind.eq("idea"))
            .filter(canvas::Column::OwnerId.eq(NEW_IDEA_OWNER))
            .all(session)
            .await?;
        for row in mine {
            let mut row = row.into_active_model();
            row.owner_id = Set(idea_id.to_string());
            row.project_id = Set(project_id.map(str::to_string));
            row.update(session).await?;
        }
    }
    Ok(())
}
