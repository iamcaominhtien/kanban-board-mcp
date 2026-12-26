//! `services/idea_promote.py`: promote an idea to a ticket, and keep the idea and its ticket in step afterwards.
//!
//! Design: `design/screens/idea-promote-migration.md`. The idea stays where it is, links to the ticket and follows
//! its status; the ticket is an ordinary ticket with a small mark (`from_idea_id`).

use std::collections::HashMap;

use kb_base::{pyjson, pytext, time};
use kb_board::tickets::{NewTicket, insert_ticket, link_tickets};
use kb_board::workspace::{get_workspace_settings, keep_copy, remove_ticket_workspace, transfer_workspace};
use kb_db::Session;
use kb_db::entities::{idea_assumption, idea_ticket, project, ticket};
use kb_db::sea_orm::{ActiveValue::Set, ColumnTrait, EntityTrait, QueryFilter};
use kb_doctext::pystr::lstrip;
use serde_json::{Map, Value, json};

use crate::error::{Error, rule_error_with, value_error};
use crate::idea_promoted::{COPIED_LABEL, PROMOTED_LABEL, earlier_ticket, keep_ticket_files, locked_idea_of, note};
use crate::idea_space::{self as space, IdeaRuleError};
use crate::idea_ticket_view::check_item_id;
use crate::idea_tickets::{DEFAULT_AUTHOR, add_trail, dumps, safe_json, select_ideas};
use crate::model::{AssumptionRecord, Idea, idea_readiness};
use kb_db::save_model;

/// The stages an idea can be promoted from (`PROMOTABLE_STAGES`).
pub const PROMOTABLE_STAGES: [&str; 3] = ["inbox", "exploring", "ready"];
/// How many sub-tickets a split makes at most (`MAX_SUB_TICKETS`).
pub const MAX_SUB_TICKETS: usize = 10;
/// The ticket types a promotion may make (`TICKET_TYPES`).
pub const TICKET_TYPES: [&str; 4] = ["bug", "feature", "task", "chore"];
/// The priorities a promotion may give (`PRIORITIES`).
pub const PRIORITIES: [&str; 4] = ["low", "medium", "high", "critical"];

/// `_tags(idea)`: the tags of an idea (`[]` for JSON that does not parse or is not a list).
fn tags_of(idea: &idea_ticket::Model) -> Vec<Value> {
    safe_json(&idea.tags)
}

/// `text[:n]` by characters.
fn head(text: &str, n: usize) -> String {
    text.chars().take(n).collect()
}

/// "4 people want this", or None when nobody voted.
pub fn demand_note(idea: &Idea) -> Option<String> {
    let n = idea.vote_records.len();
    if n == 0 { None } else { Some(format!("{n} {} this", if n == 1 { "person wants" } else { "people want" })) }
}

/// The assumptions of an idea, grouped by what they ask of the team (`_split_assumptions`).
struct Groups<'a> {
    open: Vec<&'a AssumptionRecord>,
    validated: Vec<&'a AssumptionRecord>,
    disproved: Vec<&'a AssumptionRecord>,
}

/// `_split_assumptions(idea)`: a status that is none of the four is Python's `KeyError`.
fn split_assumptions(idea: &Idea) -> Result<Groups<'_>, Error> {
    let mut groups = Groups { open: Vec::new(), validated: Vec::new(), disproved: Vec::new() };
    for a in &idea.assumption_records {
        match a.row.status.as_str() {
            "untested" | "testing" => groups.open.push(a),
            "validated" => groups.validated.push(a),
            "disproved" => groups.disproved.push(a),
            other => return Err(Error::Other(format!("KeyError: '{other}'"))),
        }
    }
    Ok(groups)
}

pub(crate) const IMAGE_EXTENSIONS: [&str; 8] = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".avif", ".bmp"];

/// The text of one field of a piece of evidence; empty when it has none.
fn evidence_text<'a>(e: &'a Map<String, Value>, key: &str) -> &'a str {
    e.get(key).and_then(Value::as_str).unwrap_or("")
}

/// A title that can stand between the brackets of a Markdown link.
fn link_title(title: &str) -> String {
    title.replace(['\r', '\n'], " ").replace('[', "(").replace(']', ")").replace('\\', "\\\\")
}

/// A piece that is already a line of Markdown: a drawing, or what an upload answered with.
fn is_markdown(reference: &str) -> bool {
    let line = lstrip(reference);
    (line.starts_with("![") || line.starts_with('[')) && line.contains("](")
}

/// Whether the text holds something the ticket page's editor could take for a ticket key.
fn reads_as_keyed(text: &str) -> bool {
    text.as_bytes()
        .windows(3)
        .any(|w| (w[0].is_ascii_uppercase() || w[0].is_ascii_digit()) && w[1] == b'-' && w[2].is_ascii_digit())
}

/// The address as the ticket's description may hold it. One with a ticket key in it (`KAN-3` in a file name) gets its
/// hyphens written as `%2D`, which a server reads the same: the editor turns such a key into a chip, also inside an
/// address, and saving then breaks the link. Only paths and web addresses are touched.
fn editor_safe(address: &str) -> String {
    let web = address.starts_with('/') || address.starts_with("http://") || address.starts_with("https://");
    if reads_as_keyed(address) && web { address.replace('-', "%2D") } else { address.to_string() }
}

/// A picture's caption as the description may hold it: a ticket key in it gets the non-breaking hyphen, which looks
/// the same and is no key, because saving a caption with a chip in it breaks the picture.
fn caption(title: &str) -> String {
    if reads_as_keyed(title) { title.replace('-', "\u{2011}") } else { title.to_string() }
}

/// One markdown list item for a file, link or drawing: a picture shows, a file or link is a link, and a sketch or
/// diagram keeps its own markdown line so it stays editable. A file that is no address (a path in the idea's
/// workspace) is named, not linked: a link would lead nowhere.
fn attachment_line(e: &Map<String, Value>) -> String {
    let (reference, kind) = (evidence_text(e, "ref"), evidence_text(e, "kind"));
    let own = evidence_text(e, "title");
    let lower = reference.to_lowercase();
    // the address of a file in a workspace, as the app serves it
    let workspace = lower.starts_with("/tickets/") && lower.contains("/workspace/file?");
    // untitled, such a file is named by its path: the address as a name would hold the ticket key
    let name = match reference.split_once("?path=") {
        Some((_, file)) if workspace => file.split('&').next().unwrap_or(file),
        _ => reference,
    };
    let title = link_title(if own.is_empty() { name } else { own });
    if is_markdown(reference) {
        let line = pytext::strip(reference);
        let safe = match line.rsplit_once("](").and_then(|(head, tail)| Some((head, tail.split_once(')')?))) {
            Some((head, (address, rest))) => {
                let head = match head.strip_prefix("![") {
                    Some(alt) => format!("![{}", caption(alt)),
                    None => head.to_string(),
                };
                format!("{head}]({}){rest}", editor_safe(address))
            }
            None => line.to_string(),
        };
        return format!("- {safe}");
    }
    if kind == "file"
        && !workspace
        && !lower.starts_with("/uploads/")
        && !lower.starts_with("http://")
        && !lower.starts_with("https://")
    {
        return format!("- {title} (workspace file `{}`)", reference.replace('`', "'"));
    }
    // an address with a space or a bracket would end the link early
    let address = reference.replace(' ', "%20").replace('(', "%28").replace(')', "%29");
    let path = match lower.split_once("/workspace/file?path=") {
        Some((_, file)) if workspace => file.split(['&', '#']).next().unwrap_or(""),
        _ => lower.split(['?', '#']).next().unwrap_or(""),
    };
    let picture = IMAGE_EXTENSIONS.iter().any(|ext| path.ends_with(ext))
        || (kind == "file" && IMAGE_EXTENSIONS.iter().any(|ext| own.to_lowercase().ends_with(ext)));
    // a workspace address is written so when the ticket is known (see `workspace_addresses`)
    let address = if workspace { address } else { editor_safe(&address) };
    if picture {
        return format!("- ![{}]({address})", caption(&title));
    }
    // without it the app answers a workspace file with its preview data, not the file
    let download = if workspace && !lower.contains("&download=") { "&download=1" } else { "" };
    format!("- [{title}]({address}{download})")
}

/// One markdown list item for a note, comment or ticket kept as evidence: its own words, whole. `full` holds, by
/// `ref`, the text of the finding or comment that evidence only names with a cut title.
fn note_line(e: &Map<String, Value>, full: &HashMap<String, String>) -> String {
    let (reference, kind, title) = (evidence_text(e, "ref"), evidence_text(e, "kind"), evidence_text(e, "title"));
    let whole = full.get(reference).map(|text| pytext::strip(text)).filter(|text| !text.is_empty());
    let text = match kind {
        // a finding of the research log; the log itself stays with the idea
        "note" if reference.starts_with("log:") => format!("{} (research log)", whole.unwrap_or(title)),
        "note" if !title.is_empty() && title != reference => format!("{title}: {reference}"),
        "note" => reference.to_string(),
        "comment" if whole.is_some() => {
            let words = whole.unwrap_or_default();
            // the title ends with who wrote the comment and where
            match title.rsplit_once("” · ") {
                Some((_, who)) => format!("“{words}” · {who}"),
                None => words.to_string(),
            }
        }
        _ if title.is_empty() => reference.to_string(),
        _ => title.to_string(),
    };
    // further lines stay inside the list item
    format!("- {}", pytext::strip(&text).replace("\r\n", "\n").replace('\n', "\n  "))
}

/// The whole text of each finding and comment kept as evidence, by the `ref` of the evidence. A comment of a ticket is
/// read only when that ticket is in `project`, the one the new ticket goes to: its words must not reach another.
async fn full_texts(session: &Session, idea: &Idea, project: Option<&str>) -> Result<HashMap<String, String>, Error> {
    let mut full = HashMap::new();
    for e in space::list_evidence(idea) {
        let reference = evidence_text(&e, "ref");
        let text = if let Some(id) = reference.strip_prefix("log:") {
            idea.log_records.iter().find(|entry| entry.id == id).map(|entry| entry.body.clone())
        } else if let Some(at) = reference.strip_prefix("comment:") {
            match at.split_once(':') {
                None => idea.comment_records.iter().find(|c| c.id == at).map(|c| c.body.clone()),
                Some((key, id)) => ticket::Entity::find_by_id(key)
                    .one(session)
                    .await?
                    .filter(|t| Some(t.project_id.as_str()) == project)
                    .and_then(|t| {
                        safe_json(&t.comments)
                            .iter()
                            // a deleted comment is hidden everywhere: its words do not come back here
                            .find(|c| c["id"].as_str() == Some(id) && c["deleted_at"].as_str().unwrap_or("").is_empty())
                            .and_then(|c| c["text"].as_str().map(str::to_string))
                    }),
            }
        } else {
            None
        };
        if let Some(text) = text {
            full.insert(reference.to_string(), text);
        }
    }
    Ok(full)
}

/// The text with each address of a file in the workspace of `from` pointed at the one of `to`, its hyphens written as
/// `%2D`: the ticket page's editor turns a ticket key it can read into a chip, also inside an address, and saving then
/// breaks the link. The server reads the address the same either way.
fn workspace_addresses(text: &str, from: &str, to: &str) -> String {
    let mark = format!("/tickets/{from}/workspace/file?");
    let mut parts = text.split(&mark);
    let mut out = parts.next().unwrap_or_default().to_string();
    for part in parts {
        let end = part.find(|c: char| c == ')' || c.is_whitespace()).unwrap_or(part.len());
        let (query, rest) = part.split_at(end);
        let address = format!("/tickets/{to}/workspace/file?{query}");
        out.push_str(&address.replace('-', "%2D"));
        out.push_str(rest);
    }
    out
}

/// Whether the page already places the piece, so that the ticket would show it twice.
fn on_page(page: &str, e: &Map<String, Value>) -> bool {
    let reference = pytext::strip(evidence_text(e, "ref"));
    let address = if is_markdown(reference) {
        reference.rsplit_once("](").and_then(|(_, rest)| rest.split_once(')')).map(|(address, _)| address)
    } else {
        Some(reference)
    };
    // a page may give the picture a Markdown title after its address
    address
        .filter(|a| !a.is_empty())
        .is_some_and(|a| page.contains(&format!("]({a})")) || page.contains(&format!("]({a} ")))
}

/// The ticket text built from the idea: its page, what was already confirmed, and where it came from.
///
/// `full`: the whole text of the findings and comments kept as evidence, by evidence `ref` (see `full_texts`).
pub fn build_description(idea: &Idea, full: &HashMap<String, String>) -> Result<String, Error> {
    let groups = split_assumptions(idea)?;
    // an idea with no text gets none: the ticket's title already says what it is
    let first =
        [idea.row.body.as_str(), idea.row.description.as_str()].into_iter().find(|t| !t.is_empty()).unwrap_or("");
    // a ticket's description has no place for the page editor's own marks
    let first = kb_base::kept::page_markdown(first);
    let mut parts = Vec::new();
    if !pytext::strip(&first).is_empty() {
        parts.push(pytext::strip(&first).to_string());
    }
    if !groups.validated.is_empty() {
        // one line each with the tick as its only mark: a list would draw a bullet before it
        let lines: Vec<String> = groups.validated.iter().map(|a| format!("✓ {}", a.row.text)).collect();
        parts.push(format!("### Already confirmed\n\n{}", lines.join("\n\n")));
    }
    let (attachments, notes): (Vec<_>, Vec<_>) = space::list_evidence(idea)
        .into_iter()
        .partition(|e| matches!(evidence_text(e, "kind"), "file" | "sketch" | "diagram" | "link"));
    let lines: Vec<String> = attachments.iter().filter(|e| !on_page(&first, e)).map(attachment_line).collect();
    if !lines.is_empty() {
        parts.push(format!("### Attachments from the idea\n\n{}", lines.join("\n")));
    }
    if !notes.is_empty() {
        let lines: Vec<String> = notes.iter().map(|e| note_line(e, full)).collect();
        parts.push(format!("### Notes and comments from the idea\n\n{}", lines.join("\n")));
    }
    let mut footer = format!("From idea `{}`", idea.row.id);
    if let Some(demand) = demand_note(idea) {
        footer.push_str(&format!(" · {demand}"));
    }
    parts.push(format!("_{footer}_"));
    Ok(parts.join("\n\n"))
}

/// Link the new ticket to every ticket that is evidence of the idea and lives in the same project (a ticket link
/// cannot cross projects; the description names those). Does not commit.
async fn link_evidence_tickets(session: &Session, idea: &Idea, ticket: &ticket::Model) -> Result<(), Error> {
    for e in space::list_evidence(idea) {
        if evidence_text(&e, "kind") != "ticket" {
            continue;
        }
        let key = pytext::strip(evidence_text(&e, "ref"));
        let Some(other) = ticket::Entity::find_by_id(key).one(session).await? else { continue };
        if other.project_id == ticket.project_id && other.id != ticket.id {
            link_tickets(session, &ticket.id, &other.id, "relates_to").await?;
        }
    }
    Ok(())
}

/// What Promote would create, before anything is created (nothing is written).
///
/// `project_id`: the project to create the ticket in; defaults to the idea's project.
pub async fn preview(session: &Session, idea_id: &str, project_id: Option<&str>) -> Result<Map<String, Value>, Error> {
    let idea = space::get_or_raise(session, idea_id).await?;
    let target = project_id.filter(|p| !p.is_empty()).or(idea.row.project_id.as_deref());
    let groups = split_assumptions(&idea)?;
    let mut blockers: Vec<String> = Vec::new();
    let mut existing = Value::Null;
    if let Some(promoted) = idea.row.promoted_to_ticket_id.as_deref().filter(|t| !t.is_empty()) {
        if let Some(found) = ticket::Entity::find_by_id(promoted).one(session).await? {
            existing = json!({"id": found.id, "status": found.status});
            blockers.push("already_promoted".to_string());
        }
    }
    if !PROMOTABLE_STAGES.contains(&idea.row.stage.as_str()) && !blockers.iter().any(|b| b == "already_promoted") {
        blockers.push(format!("stage_{}", idea.row.stage));
    }
    match target {
        None => blockers.push("needs_project".to_string()),
        Some(target) => {
            if project::Entity::find_by_id(target).one(session).await?.is_none() {
                blockers.push("project_missing".to_string());
            }
        }
    }
    let readiness = idea_readiness(idea.assumptions());
    let evidence = space::list_evidence(&idea);
    let attachments: Vec<Value> = evidence
        .iter()
        .filter(|e| matches!(e["kind"].as_str(), Some("file" | "sketch" | "diagram")))
        .map(|e| Value::Object(e.clone()))
        .collect();
    let ready = readiness["state"] == "ready";

    let checklist: Vec<Value> = groups
        .open
        .iter()
        .map(|a| {
            json!({
                "assumption_id": a.row.id,
                "text": a.row.text,
                "test_ticket_id": a.row.test_ticket_id,
                "status": a.row.status,
            })
        })
        .collect();
    let mut draft = Map::new();
    draft.insert("title".into(), json!(idea.row.title));
    draft.insert("type".into(), json!("feature"));
    draft.insert("priority".into(), json!("medium"));
    draft.insert("status".into(), json!("backlog"));
    let full = full_texts(session, &idea, target).await?;
    draft.insert("description".into(), json!(build_description(&idea, &full)?));
    draft.insert("checklist".into(), Value::Array(checklist));
    draft.insert("confirmed".into(), json!(groups.validated.iter().map(|a| a.row.text.clone()).collect::<Vec<_>>()));
    draft.insert("attachments".into(), Value::Array(attachments));
    draft.insert("demand".into(), json!(demand_note(&idea)));
    draft.insert("split_suggestion".into(), json!([]));
    let carried = json!({
        "open_assumptions": groups.open.len(),
        "validated_assumptions": groups.validated.len(),
        "disproved_assumptions": groups.disproved.len(),
        "evidence": evidence.len(),
        "votes": idea.vote_records.len(),
        "log_entries": idea.log_records.len(),
    });
    let mut out = Map::new();
    out.insert("can_promote".into(), json!(blockers.is_empty()));
    out.insert("blockers".into(), json!(blockers));
    out.insert("already_promoted_ticket".into(), existing);
    out.insert("not_ready".into(), if ready { Value::Null } else { Value::Object(readiness.clone()) });
    out.insert("readiness".into(), Value::Object(readiness));
    out.insert("project_id".into(), json!(target));
    out.insert("draft".into(), Value::Object(draft));
    out.insert("carried".into(), carried);
    Ok(out)
}

/// The arguments of `promote` after the session and the idea, with the Python defaults.
#[derive(Debug, Clone)]
pub struct Promote<'a> {
    /// Where to create the ticket; defaults to the idea's project.
    pub project_id: Option<&'a str>,
    /// Ticket title; defaults to the idea's.
    pub title: Option<&'a str>,
    /// One of `TICKET_TYPES`.
    pub r#type: &'a str,
    /// One of `PRIORITIES`.
    pub priority: &'a str,
    /// The ticket's first status.
    pub status: &'a str,
    /// Ticket text; defaults to the one built from the idea.
    pub description: Option<&'a str>,
    /// Titles of sub-tickets for "Ticket with sub-tickets" (the ticket becomes their parent).
    pub sub_tickets: &'a [String],
    /// The person ticked "I understand, promote anyway".
    pub acknowledge_not_ready: bool,
    /// What happens to the idea's workspace folder: "move" it to the ticket, "copy" it or "leave" it.
    pub workspace: &'a str,
    /// The person said yes to a second ticket although an earlier one of this idea still exists.
    pub second_ticket: bool,
    /// A person; an AI member is never allowed to promote (the MCP tools do not offer it).
    pub author: Option<&'a str>,
}

impl Default for Promote<'_> {
    fn default() -> Self {
        Self {
            project_id: None,
            title: None,
            r#type: "feature",
            priority: "medium",
            status: "backlog",
            description: None,
            sub_tickets: &[],
            acknowledge_not_ready: false,
            workspace: "leave",
            second_ticket: false,
            author: Some(DEFAULT_AUTHOR),
        }
    }
}

/// Create the ticket (and, for a split, its sub-tickets) from an idea and make the idea Building.
///
/// Open assumptions become the ticket's checklist; validated ones an "Already confirmed" list. The idea is not
/// changed otherwise: it keeps its page, log and activity and links to the ticket. An idea with no project gets the
/// project the ticket is created in. Returns `(idea, ticket, sub_tickets)`.
///
/// Fails with `IdeaRuleError`: `already_promoted`, `bad_stage`, `needs_project`, `not_ready`, `second_ticket`,
/// `too_many_sub_tickets`; with `ValueError` if the project does not exist or a value is invalid.
pub async fn promote(
    session: &Session,
    idea_id: &str,
    args: &Promote<'_>,
) -> Result<(Idea, ticket::Model, Vec<ticket::Model>), Error> {
    // boxed: its state is large, and a caller's stack need not hold it
    let promoted = Box::pin(promote_in_one_transaction(session, idea_id, args)).await;
    if promoted.is_err() {
        session.rollback().await?;
    }
    promoted
}

/// Refuses a promotion of an idea that had a ticket before, naming that ticket, until the person says yes.
async fn refuse_second_ticket(session: &Session, idea: &idea_ticket::Model) -> Result<(), Error> {
    let Some(earlier) = earlier_ticket(session, idea).await? else {
        return Ok(());
    };
    let why = if earlier.status == "wont_do" { "can still be restored" } else { "was already made from this idea" };
    let mut extra = Map::new();
    extra.insert("ticket_id".into(), json!(earlier.id));
    // the field of the request that says yes
    extra.insert("confirm_with".into(), json!("second_ticket"));
    rule_error_with("second_ticket", format!("{} {why}. Create a second ticket anyway?", earlier.id), extra)
}

/// [`promote`], whose first step takes the lock: a second Promote of the same idea waits there, then sees the ticket
/// this one made. Nothing is committed before the idea points at its ticket.
async fn promote_in_one_transaction(
    session: &Session,
    idea_id: &str,
    args: &Promote<'_>,
) -> Result<(Idea, ticket::Model, Vec<ticket::Model>), Error> {
    if !TICKET_TYPES.contains(&args.r#type) {
        return value_error(format!("type must be one of: {}", TICKET_TYPES.join(", ")));
    }
    if !PRIORITIES.contains(&args.priority) {
        return value_error(format!("priority must be one of: {}", PRIORITIES.join(", ")));
    }
    let sub_tickets: Vec<&str> = args.sub_tickets.iter().map(|t| pytext::strip(t)).filter(|t| !t.is_empty()).collect();
    if sub_tickets.len() > MAX_SUB_TICKETS {
        return Err(Error::Rule(IdeaRuleError {
            code: "too_many_sub_tickets".to_string(),
            message: format!("At most {MAX_SUB_TICKETS} sub-tickets"),
            extra: Map::new(),
        }));
    }
    if args.workspace != "leave" {
        // a board without workspace settings gets them here: making the row commits, which must not happen half way
        get_workspace_settings(session).await?;
    }
    session.read_for_edit::<idea_ticket::Entity, _>(idea_id).await?;
    let idea = space::get_or_raise(session, idea_id).await?;
    if let Some(promoted) = idea.row.promoted_to_ticket_id.as_deref().filter(|t| !t.is_empty()) {
        if ticket::Entity::find_by_id(promoted).one(session).await?.is_some() {
            let mut extra = Map::new();
            extra.insert("ticket_id".into(), json!(promoted));
            return rule_error_with(
                "already_promoted",
                format!("This idea became {promoted}. Open it instead."),
                extra,
            );
        }
    }
    if !PROMOTABLE_STAGES.contains(&idea.row.stage.as_str()) {
        return crate::error::rule_error("bad_stage", format!("An idea that is {} cannot be promoted", idea.row.stage));
    }
    let Some(target) = args.project_id.filter(|p| !p.is_empty()).or(idea.row.project_id.as_deref()).map(str::to_string)
    else {
        return crate::error::rule_error("needs_project", "Choose a project to promote this idea");
    };
    let Some(target_project) = project::Entity::find_by_id(target.as_str()).one(session).await? else {
        return value_error(format!("Project '{target}' not found"));
    };
    let readiness = idea_readiness(idea.assumptions());
    if readiness["state"] != "ready" && !args.acknowledge_not_ready {
        let mut extra = Map::new();
        extra.insert("readiness".into(), Value::Object(readiness));
        return rule_error_with("not_ready", "Not every high-impact assumption is validated yet", extra);
    }
    if !args.second_ticket {
        refuse_second_ticket(session, &idea.row).await?;
    }

    let groups = split_assumptions(&idea)?;
    let description = match args.description {
        Some(description) => description.to_string(),
        None => build_description(&idea, &full_texts(session, &idea, Some(&target)).await?)?,
    };
    let title = args.title.filter(|t| !t.is_empty()).unwrap_or(&idea.row.title);
    let tags: Vec<Value> = tags_of(&idea.row).iter().map(|t| json!(pyjson::py_str(t))).collect();
    let new = NewTicket {
        description: &description,
        r#type: args.r#type,
        priority: args.priority,
        status: args.status,
        tags: Some(&tags),
        ..NewTicket::new(title)
    };
    let created = insert_ticket(session, &target, new).await?;
    let mut checklist: Vec<Value> = Vec::new();
    for a in &groups.open {
        let text = match a.row.test_ticket_id.as_deref().filter(|t| !t.is_empty()) {
            Some(test) => format!("{} (test {test})", a.row.text),
            None => a.row.text.clone(),
        };
        checklist.push(json!({"id": check_item_id(&a.row.id), "text": head(&text, 300), "done": false}));
    }
    let mut linked = kb_db::edit(created.clone());
    linked.from_idea_id = Set(Some(idea.row.id.clone()));
    linked.sub_tasks = Set(dumps(&checklist));
    // the files go to the new ticket unless they are left, so an address of one of them follows
    let holder = if args.workspace == "leave" { &idea.row.id } else { &created.id };
    linked.description = Set(workspace_addresses(&created.description, &idea.row.id, holder));
    let mut parent = linked.update(session).await?;
    link_evidence_tickets(session, &idea, &parent).await?;
    if let Some(stored) = ticket::Entity::find_by_id(parent.id.as_str()).one(session).await? {
        parent = stored;
    }
    let mut children: Vec<ticket::Model> = Vec::new();
    for child_title in sub_tickets {
        let new = NewTicket {
            r#type: args.r#type,
            priority: args.priority,
            status: args.status,
            parent_id: Some(&parent.id),
            ..NewTicket::new(child_title)
        };
        let child = insert_ticket(session, &target, new).await?;
        let mut linked = kb_db::edit(child);
        linked.from_idea_id = Set(Some(idea.row.id.clone()));
        children.push(linked.update(session).await?);
    }

    let mut idea = space::get_or_raise(session, idea_id).await?;
    let now = time::now_iso();
    let before = idea.row.stage.clone();
    if idea.row.project_id.is_none() {
        idea.row.project_id = Some(target.clone());
        space::record_project(session, &mut idea.row, None, Some(&target_project), &now, args.author).await?;
    }
    idea.row.promoted_to_ticket_id = Some(parent.id.clone());
    idea.row.promoted_at = Some(now.clone());
    idea.row.former_ticket_id = None;
    idea.row.stage = "building".to_string();
    idea.row.idea_status = "approved".to_string();
    idea.row.stage_changed_at = Some(now.clone());
    idea.row.park_until = None;
    let mut meta = Map::new();
    meta.insert("from".into(), json!(before));
    meta.insert("to".into(), json!("building"));
    meta.insert("ticket".into(), json!(parent.id));
    meta.insert("workspace".into(), json!(args.workspace));
    add_trail(
        &mut idea.row,
        &format!("{PROMOTED_LABEL}{}", parent.id),
        &now,
        args.author,
        Some("stage"),
        Some(meta),
        false,
    );
    let idea = if args.workspace == "leave" {
        space::save(session, &mut idea).await?
    } else {
        // the folder goes first, while the ticket can still be taken back (`save` commits): a folder that cannot be
        // moved or copied leaves no ticket behind
        let saved = match transfer_workspace(session, &idea.row.id, &parent.id, args.workspace).await {
            Ok(_) => space::save(session, &mut idea).await,
            Err(error) => Err(error.into()),
        };
        match saved {
            Ok(saved) => saved,
            Err(error) => {
                session.rollback().await?;
                // when only reading the saved idea failed, the ticket exists and keeps its files
                if matches!(ticket::Entity::find_by_id(parent.id.as_str()).one(session).await, Ok(None)) {
                    give_files_back(session, idea_id, &parent.id).await;
                }
                return Err(error);
            }
        }
    };
    Ok((idea, parent, children))
}

/// After a promotion that was taken back: what reached the folder of the ticket that does not exist goes back to the
/// idea. The ticket's folder is removed only once the idea has everything of it.
async fn give_files_back(session: &Session, idea_id: &str, ticket_id: &str) {
    match keep_copy(session, ticket_id, idea_id, ticket_id).await {
        Ok(_) => remove_ticket_workspace(session, ticket_id).await,
        Err(error) => {
            tracing::warn!(target: "services.idea_promote", "Files of {idea_id} stay in {ticket_id}: {error}")
        }
    }
}

// ── keeping the idea and its ticket in step ────────────────────────────────

/// `_ideas_of_ticket`: the ideas promoted to this ticket.
async fn ideas_of_ticket(session: &Session, ticket_id: &str) -> Result<Vec<idea_ticket::Model>, Error> {
    Ok(select_ideas(session).filter(idea_ticket::Column::PromotedToTicketId.eq(ticket_id)).all(session).await?)
}

/// A `system` entry of the activity of an idea changed by its ticket.
fn system_trail(idea: &mut idea_ticket::Model, label: &str, now: &str, from: &str, to: &str, ticket_id: &str) {
    let mut meta = Map::new();
    meta.insert("from".into(), json!(from));
    meta.insert("to".into(), json!(to));
    meta.insert("ticket".into(), json!(ticket_id));
    add_trail(idea, label, now, Some("system"), Some("stage"), Some(meta), false);
}

/// Follow a ticket's status: Done ships the idea, Won't do returns it to Exploring (and copies its files back),
/// restoring or reopening restores it.
///
/// Called by the ticket service before it commits; this function does not commit.
pub async fn on_ticket_status_change(
    session: &Session,
    ticket: &ticket::Model,
    previous_status: &str,
) -> Result<(), Error> {
    let new = ticket.status.as_str();
    if new == previous_status {
        return Ok(());
    }
    let now = time::now_iso();
    for stored in ideas_of_ticket(session, &ticket.id).await? {
        let mut idea = stored.clone();
        if new == "done" && idea.stage == "building" {
            idea.stage = "shipped".to_string();
            idea.idea_status = "approved".to_string();
            idea.shipped_at = Some(now.clone());
            idea.stage_changed_at = Some(now.clone());
            let label = format!("{} is Done: shipped", ticket.id);
            system_trail(&mut idea, &label, &now, "building", "shipped", &ticket.id);
        } else if new == "wont_do" && (idea.stage == "building" || idea.stage == "shipped") {
            idea.stage = "exploring".to_string();
            idea.idea_status = "in_review".to_string();
            idea.stage_changed_at = Some(now.clone());
            idea.former_ticket_id = Some(ticket.id.clone());
            idea.promoted_to_ticket_id = None;
            idea.promoted_at = None;
            let label = format!("{} was dropped: back to Exploring. Try again, park or archive.", ticket.id);
            system_trail(&mut idea, &label, &now, "building", "exploring", &ticket.id);
        } else if previous_status == "done" && new != "done" && new != "wont_do" && idea.stage == "shipped" {
            idea.stage = "building".to_string();
            idea.idea_status = "approved".to_string();
            idea.stage_changed_at = Some(now.clone());
            idea.shipped_at = None;
            let label = format!("{} was reopened: building again", ticket.id);
            system_trail(&mut idea, &label, &now, "shipped", "building", &ticket.id);
        } else {
            continue;
        }
        idea.updated_at = now.clone();
        save_model(session, &stored, idea).await?;
    }
    if new == "wont_do" {
        // a failure does not stop the status change: the sweep and the delete try again, and keep the folder until then
        if let Err(reason) = keep_ticket_files(session, ticket).await {
            if let Some(stored) = locked_idea_of(session, ticket).await? {
                let mut idea = stored.clone();
                note(&mut idea, &format!("{} was dropped, but {reason}", ticket.id), &now, &ticket.id);
                save_model(session, &stored, idea).await?;
            }
        }
    } else if previous_status == "wont_do" {
        relink_restored(session, ticket, &now).await?;
    }
    note_test_ticket_closed(session, ticket, &now).await
}

/// A dropped ticket was restored: its idea takes it back when the idea has no other ticket and is still Exploring or
/// Ready; otherwise the activity says why not.
async fn relink_restored(session: &Session, ticket: &ticket::Model, now: &str) -> Result<(), Error> {
    let Some(stored) = locked_idea_of(session, ticket).await? else { return Ok(()) };
    let mut idea = stored.clone();
    let other = match idea.promoted_to_ticket_id.as_deref().filter(|id| !id.is_empty()) {
        Some(id) if id == ticket.id => return Ok(()),
        Some(id) => ticket::Entity::find_by_id(id).one(session).await?.map(|t| t.id),
        None => None,
    };
    let why_not = match other {
        Some(other) => Some(format!("the idea became {other}")),
        None if idea.stage != "exploring" && idea.stage != "ready" => Some(format!("the idea is {}", idea.stage)),
        None => None,
    };
    if let Some(why_not) = why_not {
        // what was copied back when the ticket was dropped stays here, which nothing else on the screen says
        let copied = safe_json(&idea.activity_trail).iter().any(|entry| {
            entry["meta"]["ticket"] == ticket.id.as_str()
                && entry["label"].as_str().is_some_and(|label| label.ends_with(COPIED_LABEL))
        });
        let files = if copied { ". A copy of its files stays on this idea" } else { "" };
        note(&mut idea, &format!("{} was restored; not linked because {why_not}{files}", ticket.id), now, &ticket.id);
    } else {
        let before = idea.stage.clone();
        let stage = if ticket.status == "done" { "shipped" } else { "building" };
        idea.stage = stage.to_string();
        idea.idea_status = "approved".to_string();
        idea.stage_changed_at = Some(now.to_string());
        idea.shipped_at = (stage == "shipped").then(|| now.to_string());
        idea.promoted_to_ticket_id = Some(ticket.id.clone());
        idea.promoted_at = Some(now.to_string());
        idea.former_ticket_id = None;
        idea.park_until = None;
        let label = format!("{} was restored: {stage} again", ticket.id);
        system_trail(&mut idea, &label, now, &before, stage, &ticket.id);
    }
    idea.updated_at = now.to_string();
    save_model(session, &stored, idea).await?;
    Ok(())
}

/// Tell the idea that a ticket testing one of its assumptions was closed, so the UI can ask what it showed.
async fn note_test_ticket_closed(session: &Session, ticket: &ticket::Model, now: &str) -> Result<(), Error> {
    if ticket.status != "done" && ticket.status != "wont_do" {
        return Ok(());
    }
    let rows = idea_assumption::Entity::find()
        .filter(idea_assumption::Column::TestTicketId.eq(ticket.id.as_str()))
        .all(session)
        .await?;
    for a in rows {
        let Some(stored) = idea_ticket::Entity::find_by_id(a.idea_id.as_str()).one(session).await? else {
            continue;
        };
        let mut idea = stored.clone();
        let label =
            format!("Test ticket {} was closed: was “{}” validated or disproved?", ticket.id, head(&a.text, 60));
        let mut meta = Map::new();
        meta.insert("assumption".into(), json!(a.id));
        meta.insert("ticket".into(), json!(ticket.id));
        meta.insert("asks".into(), json!(true));
        add_trail(&mut idea, &label, now, Some("system"), Some("assumption"), Some(meta), false);
        save_model(session, &stored, idea).await?;
    }
    Ok(())
}

/// A ticket was deleted: its idea goes back to Ready with the link cleared (it can be promoted again); an assumption
/// that was tested by it loses the link. Does not commit.
pub async fn on_ticket_deleted(session: &Session, ticket: &ticket::Model) -> Result<(), Error> {
    let now = time::now_iso();
    for stored in ideas_of_ticket(session, &ticket.id).await? {
        let mut idea = stored.clone();
        idea.stage = "ready".to_string();
        idea.idea_status = "approved".to_string();
        idea.stage_changed_at = Some(now.clone());
        idea.former_ticket_id = Some(ticket.id.clone());
        idea.promoted_to_ticket_id = None;
        idea.promoted_at = None;
        idea.updated_at = now.clone();
        let label = format!("{} was deleted: back to Ready. Promote again if you want.", ticket.id);
        let mut meta = Map::new();
        meta.insert("to".into(), json!("ready"));
        meta.insert("ticket".into(), json!(ticket.id));
        add_trail(&mut idea, &label, &now, Some("system"), Some("stage"), Some(meta), false);
        save_model(session, &stored, idea).await?;
    }
    let rows = idea_assumption::Entity::find()
        .filter(idea_assumption::Column::TestTicketId.eq(ticket.id.as_str()))
        .all(session)
        .await?;
    for a in rows {
        let mut changed = a.clone();
        changed.test_ticket_id = None;
        if a.status == "testing" {
            changed.status = "untested".to_string();
        }
        save_model(session, &a, changed).await?;
    }
    Ok(())
}
