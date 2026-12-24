//! What the page of a promoted ticket shows about its idea: what is still to check, and the drawings and pictures
//! the idea holds.

use std::collections::HashSet;

use kb_db::Session;
use kb_db::entities::ticket;
use kb_db::sea_orm::EntityTrait;
use serde_json::{Map, Value, json};

use crate::error::Error;
use crate::idea_promote::IMAGE_EXTENSIONS;
use crate::idea_promoted::promotion_of;
use crate::idea_space as space;
use crate::idea_tickets::safe_json;
use crate::model::Idea;

/// The longest text of a checklist item, as Promote writes it.
const ITEM_LENGTH: usize = 300;

/// Adds to `out` what the page of `ticket` shows about `idea`:
///
/// - `to_check`: one entry per assumption to check before closing, with the id of its checklist item (null when the
///   ticket has none) and its test ticket (null when there is none, or it is gone).
/// - `attachments`: the drawings and pictures of the idea (`kind`, `title`, `ref`).
/// - `checked_first`: how many assumptions were validated before the ticket was made.
///
/// A ticket that no Promote made (a sub-ticket of a split) gets empty lists.
pub(crate) async fn add_page_facts(
    session: &Session,
    ticket: &ticket::Model,
    idea: &Idea,
    out: &mut Map<String, Value>,
) -> Result<(), Error> {
    let promotion = promotion_of(session, ticket).await?.map(|(_, p)| p);
    let items = safe_json(&ticket.sub_tasks);
    let mut used: HashSet<usize> = HashSet::new();
    let mut matched: Vec<(usize, Value)> = Vec::new();
    let mut added: Vec<Value> = Vec::new();
    let mut checked_first = 0;
    for a in idea.assumptions() {
        let item = items.iter().position(|item| item["text"].as_str().is_some_and(|text| is_item_of(text, &a.text)));
        let item = item.filter(|at| used.insert(*at));
        if item.is_none() && a.status == "validated" {
            checked_first += 1;
        }
        if promotion.is_none() || (item.is_none() && a.status != "untested" && a.status != "testing") {
            continue;
        }
        let test = match a.test_ticket_id.as_deref().filter(|t| !t.is_empty()) {
            Some(id) => ticket::Entity::find_by_id(id)
                .one(session)
                .await?
                .map(|t| json!({"id": t.id, "status": t.status, "project_id": t.project_id})),
            None => None,
        };
        let row = json!({
            "assumption_id": a.id,
            "text": a.text,
            "status": a.status,
            "checklist_item_id": item.and_then(|at| items[at]["id"].as_str()),
            "test": test,
        });
        match item {
            Some(at) => matched.push((at, row)),
            None => added.push(row),
        }
    }
    // the order of the checklist, then what was added to the idea since
    matched.sort_by_key(|(at, _)| *at);
    let to_check: Vec<Value> = matched.into_iter().map(|(_, row)| row).chain(added).collect();

    let attachments = match &promotion {
        Some(promotion) => {
            // files that went with the ticket are served from its folder
            let moved = matches!(promotion.workspace.as_deref(), Some("move" | "copy"));
            attachments_of(idea, moved.then_some(ticket.id.as_str()))
        }
        None => Vec::new(),
    };

    out.insert("checked_first".into(), json!(checked_first));
    out.insert("to_check".into(), Value::Array(to_check));
    out.insert("attachments".into(), Value::Array(attachments));
    Ok(())
}

/// Whether a checklist item of the ticket is the one Promote wrote for the assumption `text`: the text itself, or
/// followed by the key of its test, cut at the longest item.
fn is_item_of(item: &str, text: &str) -> bool {
    let cut: String = text.chars().take(ITEM_LENGTH).collect();
    if item == cut {
        return true;
    }
    let with_test = format!("{text} (test ");
    item.starts_with(&with_test) || (item.chars().count() == ITEM_LENGTH && with_test.starts_with(item))
}

/// The drawings and pictures of an idea: those its page places, then those kept as evidence, each once.
///
/// `holder`: the ticket the idea's workspace files went to, if they did; their addresses follow.
fn attachments_of(idea: &Idea, holder: Option<&str>) -> Vec<Value> {
    let mut found: Vec<(&'static str, String, String)> = Vec::new();
    let body = [idea.row.body.as_str(), idea.row.description.as_str()].into_iter().find(|t| !t.is_empty());
    for line in outside_code(body.unwrap_or("")) {
        for (image, label, address) in references(line) {
            if let Some(kind) = kind_of(address, image, label) {
                found.push((kind, label.to_string(), address.to_string()));
            }
        }
    }
    for e in space::list_evidence(idea) {
        let text = |key: &str| e.get(key).and_then(Value::as_str).unwrap_or("").to_string();
        let (kind, reference, title) = (text("kind"), text("ref"), text("title"));
        if !matches!(kind.as_str(), "file" | "sketch" | "diagram") {
            continue;
        }
        match references(&reference).into_iter().next() {
            Some((image, label, address)) => {
                let name = if title.is_empty() { label } else { &title };
                if let Some(kind) = kind_of(address, image, name) {
                    found.push((kind, name.to_string(), address.to_string()));
                }
            }
            None => {
                let name = if title.is_empty() { &reference } else { &title };
                // an uploaded file is a picture by its name or by its address
                if let Some(kind) = kind_of(&reference, kind == "file", name) {
                    found.push((kind, name.to_string(), reference.clone()));
                }
            }
        }
    }
    let mut seen: HashSet<String> = HashSet::new();
    let own = format!("/tickets/{}/workspace/file?", idea.row.id);
    found
        .into_iter()
        .filter(|(_, _, address)| seen.insert(address.clone()))
        .map(|(kind, title, address)| {
            let address = match holder {
                Some(holder) => address.replace(&own, &format!("/tickets/{holder}/workspace/file?")),
                None => address,
            };
            // `name|320` is a picture's width, not part of its name
            let title = title.split('|').next().unwrap_or("").trim().to_string();
            let title = if title.is_empty() { file_name(&address).to_string() } else { title };
            json!({"kind": kind, "title": title, "ref": address})
        })
        .collect()
}

/// What an address is to the list: a drawing by its scheme, a picture by being shown as one with a picture's name.
fn kind_of(address: &str, image: bool, name: &str) -> Option<&'static str> {
    for (scheme, kind) in [("sketch:sk_", "sketch"), ("diagram:dg_", "diagram"), ("canvas:cv_", "canvas")] {
        if address.starts_with(scheme) {
            return Some(kind);
        }
    }
    let file = address.split_once("/workspace/file?path=").map_or(address, |(_, file)| file);
    let file = file.split(['?', '#', '&']).next().unwrap_or("").to_lowercase();
    let name = name.to_lowercase();
    let picture = IMAGE_EXTENSIONS.iter().any(|ext| file.ends_with(ext) || name.ends_with(ext));
    (image && picture).then_some("picture")
}

/// The last part of an address, to name what has no title.
fn file_name(address: &str) -> &str {
    address.rsplit(['/', ':', '=']).next().unwrap_or(address)
}

/// The lines of a Markdown text that are not inside a code fence.
fn outside_code(text: &str) -> impl Iterator<Item = &str> {
    let mut fenced = false;
    text.lines().filter(move |line| {
        if line.trim_start().starts_with("```") {
            fenced = !fenced;
            return false;
        }
        !fenced
    })
}

/// The Markdown links and pictures of one line: whether it is a picture, its label and its address (without a
/// Markdown title after it).
fn references(line: &str) -> Vec<(bool, &str, &str)> {
    let mut out = Vec::new();
    let mut from = 0;
    while let Some(at) = line[from..].find("](").map(|at| from + at) {
        from = at + 2;
        // the label opens at the bracket that this one closes
        let mut depth = 0;
        let open = line[..at].char_indices().rev().find(|(_, c)| match c {
            ']' => {
                depth += 1;
                false
            }
            '[' if depth > 0 => {
                depth -= 1;
                false
            }
            '[' => true,
            _ => false,
        });
        let Some((open, _)) = open else { continue };
        // the address closes at the first bracket that opens nothing inside it
        let mut depth = 0;
        let close = line[from..].char_indices().find(|(_, c)| match c {
            '(' => {
                depth += 1;
                false
            }
            ')' if depth > 0 => {
                depth -= 1;
                false
            }
            ')' => true,
            _ => false,
        });
        let Some((close, _)) = close else { continue };
        let address = line[from..from + close].split_whitespace().next().unwrap_or("");
        if !address.is_empty() {
            out.push((line[..open].ends_with('!'), &line[open + 1..at], address));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_links_and_pictures_with_brackets() {
        let found = references(r#"a ![Run [v2]](sketch:sk_1) b [x](/uploads/a_(1).png "t") `](`"#);
        assert_eq!(found, vec![(true, "Run [v2]", "sketch:sk_1"), (false, "x", "/uploads/a_(1).png")]);
    }

    #[test]
    fn knows_the_checklist_item_of_an_assumption() {
        assert!(is_item_of("It fits", "It fits"));
        assert!(is_item_of("It fits (test KAN-4)", "It fits"));
        assert!(!is_item_of("It fits well", "It fits"));
        let long = "x".repeat(400);
        assert!(is_item_of(&"x".repeat(300), &long));
        let near: String = format!("{} (test KAN-4)", "y".repeat(295)).chars().take(300).collect();
        assert!(is_item_of(&near, &"y".repeat(295)));
    }
}
