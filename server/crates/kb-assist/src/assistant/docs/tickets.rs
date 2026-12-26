//! From a page to tickets (`services/assistant/docs.py`, lines 644 to 723): ticket drafts from the open items of a
//! page, and creating the reviewed drafts (no model).

use std::collections::{HashMap, HashSet};
use std::sync::{LazyLock, Mutex, MutexGuard};

use kb_base::{activity, pyjson, pytext, time};
use kb_board::tickets::{self, NewTicket};
use kb_db::Session;
use kb_db::entities::{docs_ai_job, project};
use kb_db::sea_orm::EntityTrait;
use kb_docs::docs::{BodyInput, PageBody};
use kb_doctext::docs_text;
use serde_json::{Map, Value, json};

use super::{TurnExtra, boxed, clip, cost, get, get_or, input, items, merge, text_of, turn};
use crate::docs_ai::errors::{DocsAiError, Error};
use crate::docs_ai::jobs::HandlerFuture;

/// What one creation made, to undo it.
struct Created {
    /// The tickets made, in order.
    ids: Vec<String>,
    /// The page the tickets came from.
    page_id: String,
    /// The person's draft before the ticket ids were put in it (`None`: they had no draft).
    draft_before: Option<PageBody>,
    /// The draft the creation saved (`None`: the draft was not changed).
    draft_after: Option<PageBody>,
}

/// `_UNDO`: what each creation made, by undo token.
static UNDO: LazyLock<Mutex<HashMap<String, Created>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

fn undo() -> MutexGuard<'static, HashMap<String, Created>> {
    UNDO.lock().unwrap_or_else(|e| e.into_inner())
}

/// `_norm`: a line's text for comparing (white space squeezed, lower case).
fn norm(text: &str) -> String {
    pytext::split(text).join(" ").to_lowercase()
}

/// `line_text`: the plain text of a list line, with no bullet, checkbox or formatting (what a draft's `text` holds).
fn line_text(raw: &str) -> String {
    pytext::strip(&docs_text::strip_inline(&docs_text::strip_block_prefix(raw, false))).to_string()
}

/// What `chip_lines` made of a draft text.
struct Chipped {
    /// The Markdown with each ticket key at the end of its line.
    markdown: String,
    /// How many lines got a key.
    replaced: usize,
    /// The texts that are on no line of the Markdown.
    missing: Vec<String>,
}

/// `_chip_lines`: appends each ticket key to the line whose text is the draft's text (outside code fences).
///
/// `drafts` holds `(text, ticket key)`; a line takes one draft, the first that matches it. A line that already has
/// the key is left as it is and does not count.
fn chip_lines(base: &str, drafts: &[(String, String)]) -> Chipped {
    let mut lines: Vec<String> = base.split('\n').map(str::to_string).collect();
    let mut used: HashSet<usize> = HashSet::new();
    let mut index: HashMap<String, Vec<usize>> = HashMap::new();
    let mut in_fence = false;
    for (i, raw) in lines.iter().enumerate() {
        if docs_text::is_fence(raw) {
            in_fence = !in_fence;
            continue;
        }
        if !in_fence {
            index.entry(norm(&line_text(raw))).or_default().push(i);
        }
    }
    let mut replaced = 0;
    let mut missing = Vec::new();
    for (text, key) in drafts {
        let at = index.get(&norm(text)).and_then(|rows| rows.iter().copied().find(|i| !used.contains(i)));
        let Some(at) = at else {
            missing.push(text.clone());
            continue;
        };
        used.insert(at);
        if !lines[at].contains(key.as_str()) {
            lines[at] = format!("{} {key}", lines[at].trim_end());
            replaced += 1;
        }
    }
    Chipped { markdown: lines.join("\n"), replaced, missing }
}

/// `_chip_lines` for a rich page: appends each ticket key to the line of a block whose text is the draft's text, in
/// the document itself, so that what Markdown cannot hold (merged cells, colours, block ids) stays as it is.
///
/// `drafts` holds `(text, ticket key)`; a line takes one draft, the first that matches it. Code blocks and tables are
/// left alone. Returns how many lines got a key and the texts that are on no line.
fn chip_doc(doc: &mut Value, drafts: &[(String, String)]) -> (usize, Vec<String>) {
    let mut waiting: Vec<Option<(String, &str)>> =
        drafts.iter().map(|(text, key)| Some((norm(text), key.as_str()))).collect();
    let mut replaced = 0;
    chip_block(doc, &mut waiting, &mut replaced);
    let missing = drafts.iter().zip(&waiting).filter(|(_, left)| left.is_some());
    (replaced, missing.map(|((text, _), _)| text.clone()).collect())
}

/// [`chip_doc`] for one node and what stands under it, in reading order.
fn chip_block(node: &mut Value, waiting: &mut [Option<(String, &str)>], replaced: &mut usize) {
    let kind = node["type"].as_str().unwrap_or("").to_string();
    if kind == "codeBlock" || kind == "table" {
        return;
    }
    let Some(children) = node.get_mut("content").and_then(Value::as_array_mut) else {
        return;
    };
    if kind != "paragraph" && kind != "heading" {
        for child in children {
            chip_block(child, waiting, replaced);
        }
        return;
    }
    let split = split_at_newlines(children);
    let mut start = 0;
    while start < children.len() {
        let mut end = start + children[start..].iter().take_while(|n| !ends_line(n)).count();
        if end > start && chip_line(children, start, &mut end, waiting) {
            *replaced += 1;
        }
        start = end + 1;
    }
    if split {
        join_text(children);
    }
}

/// Whether an inline node starts another line of its block: a hard break, or a newline [`split_at_newlines`] cut out.
fn ends_line(node: &Value) -> bool {
    node["type"] == "hardBreak" || node["text"] == "\n"
}

/// Gives every newline inside a text node a node of its own, with the same marks: lines typed with no blank line
/// between them are one paragraph. Returns whether it cut anything, for [`join_text`].
fn split_at_newlines(inline: &mut Vec<Value>) -> bool {
    if !inline.iter().any(|n| n["text"].as_str().is_some_and(|t| t.contains('\n'))) {
        return false;
    }
    for node in std::mem::take(inline) {
        let Some(text) = node["text"].as_str().filter(|t| t.contains('\n')) else {
            inline.push(node);
            continue;
        };
        for piece in text.split_inclusive('\n') {
            let words = piece.strip_suffix('\n');
            for part in [words.unwrap_or(piece), if words.is_some() { "\n" } else { "" }] {
                if !part.is_empty() {
                    let mut cut = node.clone();
                    cut["text"] = json!(part);
                    inline.push(cut);
                }
            }
        }
    }
    true
}

/// Joins neighbouring text nodes that carry the same marks.
fn join_text(inline: &mut Vec<Value>) {
    for node in std::mem::take(inline) {
        match inline.last_mut() {
            Some(last)
                if last["type"] == "text" && node["type"] == "text" && last.get("marks") == node.get("marks") =>
            {
                let joined = [last["text"].as_str(), node["text"].as_str()].map(Option::unwrap_or_default).concat();
                last["text"] = json!(joined);
            }
            _ => inline.push(node),
        }
    }
}

/// Puts the key of the first waiting draft that reads as `inline[start..*end]` at the end of that line, moving `end`
/// past what it adds. False when no draft is on the line, or the line has its key already.
fn chip_line(inline: &mut Vec<Value>, start: usize, end: &mut usize, waiting: &mut [Option<(String, &str)>]) -> bool {
    let paragraph = json!({"type": "doc", "content": [{"type": "paragraph", "content": inline[start..*end]}]});
    let markdown = kb_richdoc::doc_to_markdown(&paragraph);
    let line = norm(&line_text(markdown.trim_end()));
    // the words as they show, too: an item whose text starts like a list marker ("2. Quarter plan") keeps it here
    let shown = norm(&inline[start..*end].iter().filter_map(|n| n["text"].as_str()).collect::<String>());
    let found = waiting.iter_mut().find(|w| w.as_ref().is_some_and(|(text, _)| *text == line || *text == shown));
    let Some((_, key)) = found.and_then(Option::take) else {
        return false;
    };
    if markdown.contains(key) {
        return false;
    }
    // the key as the reader of typed text makes it: a ticket chip
    let read = kb_richdoc::markdown_to_doc(key, &mut kb_richdoc::SeqIds(0));
    let chip = read["content"][0]["content"].as_array().cloned().unwrap_or_default();
    let last = &mut inline[*end - 1];
    if last["type"] == "text" && last.get("marks").and_then(Value::as_array).is_none_or(Vec::is_empty) {
        let text = last["text"].as_str().unwrap_or("").trim_end();
        last["text"] = json!(format!("{text} "));
    } else {
        inline.insert(*end, json!({"type": "text", "text": " "}));
        *end += 1;
    }
    let added = chip.len();
    inline.splice(*end..*end, chip);
    *end += added;
    true
}

/// Saves a page body as the caller's draft, as it is.
async fn save_body(session: &Session, page_id: &str, body: &PageBody) -> Result<(), Error> {
    let input = match &body.content {
        Some(doc) => BodyInput::Content(doc),
        None => BodyInput::Markdown(&body.markdown),
    };
    kb_docs::docs::save_draft(session, page_id, input, None, None).await?;
    Ok(())
}

/// The caller's draft of the page, if they have one.
async fn own_draft(session: &Session, page_id: &str) -> Result<Option<PageBody>, Error> {
    let draft = kb_docs::docs::draft_for(session, page_id, &activity::current_actor()).await?;
    Ok(draft.as_ref().map(PageBody::of_draft))
}

/// Ticket drafts from the open items of a page; nothing is created.
pub fn tickets_draft_job(job: docs_ai_job::Model) -> HandlerFuture {
    boxed(async move {
        let mut inputs = Map::new();
        inputs.insert("page_id".into(), json!(job.page_id));
        inputs.insert("selection".into(), get(&input(&job), "selection"));
        let out = turn(&job, "docs-tickets", inputs, None, TurnExtra::default()).await?;
        let data = out.data();
        let mut drafts = Vec::new();
        for d in items(data.get("drafts")) {
            let Some(d) = d.as_object() else { continue };
            if !d.get("title").is_some_and(pyjson::truthy) {
                continue;
            }
            drafts.push(json!({
                "title": clip(&text_of(&get_or(d, "title", json!(""))), 200),
                "text": get_or(d, "text", json!("")),
                "type": get_or(d, "type", json!("task")),
                "line": get(d, "line"),
            }));
        }
        let mut result = Map::new();
        result.insert("drafts".into(), Value::Array(drafts));
        result.insert("skipped".into(), get_or(&data, "skipped", json!([])));
        Ok(merge(result, cost(&out)))
    })
}

/// `d.get(key)` as text, when it is true.
fn given<'a>(d: &'a Map<String, Value>, key: &str) -> Option<&'a str> {
    d.get(key).filter(|v| pyjson::truthy(v)).and_then(Value::as_str)
}

/// Whether to put each ticket's key on the draft line it came from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LineKeys {
    /// Leave the person's draft of the page as it is.
    Keep,
    /// Append the key to the line whose text is the draft's text, in the caller's draft of the page.
    Put,
}

/// Create the reviewed drafts as tickets and link them to the page. No model.
///
/// With `link` each ticket is linked to the page. With `keys` set to `LineKeys::Put` each ticket's key is appended to
/// the line of the page text that the draft came from (the caller's draft of the page, else the published text; the
/// result is saved as the caller's draft).
///
/// Returns `{tickets, undo_token, replaced, not_replaced, linked, draft_markdown}`: `replaced` is how many lines got a
/// key, `not_replaced` the draft texts that were on no line, `linked` how many tickets were linked and
/// `draft_markdown` the text saved as the draft (`null` when the draft was not changed).
///
/// # Errors
/// `invalid` for a project that does not exist; `not_found` and the other Docs errors for the page.
pub async fn create_tickets(
    session: &Session,
    page_id: &str,
    by: &str,
    drafts: &[Value],
    link: bool,
    keys: LineKeys,
) -> Result<Map<String, Value>, Error> {
    let page = kb_docs::docs::get_page(session, page_id, false, true).await?;
    let mut made: Vec<Value> = Vec::new();
    // (text, ticket id) of the drafts made in the page's own project that have a text to find
    let mut on_page: Vec<(String, String)> = Vec::new();
    let mut linked = 0;
    for d in drafts {
        let empty = Map::new();
        let d = d.as_object().unwrap_or(&empty);
        let title = pytext::strip(given(d, "title").unwrap_or("")).to_string();
        if title.is_empty() {
            continue;
        }
        let project_id = given(d, "project_id").unwrap_or(page.project_id.as_str()).to_string();
        if project::Entity::find_by_id(project_id.as_str()).one(session).await?.is_none() {
            return Err(DocsAiError::new("invalid", "That project does not exist.").into());
        }
        let mut new = NewTicket::new(&title);
        new.r#type = given(d, "type").unwrap_or("task");
        new.status = given(d, "column").unwrap_or("backlog");
        new.description = given(d, "text").unwrap_or("");
        new.due_date = given(d, "due_date");
        new.assignee = given(d, "assignee_id");
        new.created_by = Some(by);
        let ticket = tickets::create_ticket(session, &project_id, new).await?;
        made.push(json!({
            "id": ticket.id,
            "title": ticket.title,
            "project_id": project_id,
            "status": ticket.status,
            "type": ticket.r#type,
            "assignee": ticket.assignee,
            "due_date": ticket.due_date,
        }));
        // a draft with no text has no line to look for
        let text = pytext::strip(given(d, "text").unwrap_or("")).to_string();
        if project_id == page.project_id && !text.is_empty() {
            on_page.push((text, ticket.id.clone()));
        }
        // a link that fails does not undo the ticket
        if link && kb_docs::docs::link_ticket_doc(session, &ticket.id, &page.id).await.is_ok() {
            linked += 1;
        }
    }
    let mut draft_before = None;
    let mut draft_after = None;
    let mut replaced = 0;
    let mut not_replaced: Vec<String> = Vec::new();
    if keys == LineKeys::Put && !on_page.is_empty() {
        draft_before = own_draft(session, &page.id).await?;
        let mut body = match &draft_before {
            Some(body) => body.clone(),
            None => kb_docs::docs::latest_version(session, &page).await?.map_or_else(
                || PageBody::from_doc(json!({"type": "doc", "content": []})),
                |v| PageBody::of_version(&v),
            ),
        };
        (replaced, not_replaced) = match &mut body.content {
            Some(doc) => chip_doc(doc, &on_page),
            None => {
                let chipped = chip_lines(&body.markdown, &on_page);
                body.markdown = chipped.markdown;
                (chipped.replaced, chipped.missing)
            }
        };
        if replaced > 0 {
            save_body(session, &page.id, &body).await?;
            draft_after = own_draft(session, &page.id).await?;
        }
    }
    let token = time::uuid4_hex();
    let ids: Vec<String> = made.iter().filter_map(|t| t["id"].as_str().map(str::to_string)).collect();
    let saved = draft_after.as_ref().map(|body| body.markdown.clone());
    undo().insert(token.clone(), Created { ids, page_id: page.id.clone(), draft_before, draft_after });
    let mut out = Map::new();
    out.insert("tickets".into(), Value::Array(made));
    out.insert("undo_token".into(), json!(token));
    out.insert("replaced".into(), json!(replaced));
    out.insert("not_replaced".into(), json!(not_replaced));
    out.insert("linked".into(), json!(linked));
    out.insert("draft_markdown".into(), json!(saved));
    Ok(out)
}

/// Delete the tickets a creation made and put the draft text back when it was not changed since.
///
/// Returns `{deleted, draft_restored, removed}`: how many tickets were deleted, whether the person's draft is back
/// as it was before the ticket keys went in, and the ids deleted.
///
/// # Errors
/// `not_found` when the token is unknown or was used already.
pub async fn undo_tickets(session: &Session, token: &str, _by: &str) -> Result<Map<String, Value>, Error> {
    let entry = undo().remove(token);
    let Some(entry) = entry else {
        return Err(DocsAiError::new("not_found", "Nothing to undo: that creation is too old.").into());
    };
    let mut removed = Vec::new();
    for tid in &entry.ids {
        if tickets::delete_ticket(session, tid).await? {
            removed.push(json!(tid));
        }
    }
    let mut restored = false;
    // only a draft still as the creation left it is put back
    if entry.draft_after.is_some() && own_draft(session, &entry.page_id).await? == entry.draft_after {
        match &entry.draft_before {
            None => {
                kb_docs::docs::discard_draft(session, &entry.page_id).await?;
            }
            Some(before) => save_body(session, &entry.page_id, before).await?,
        }
        restored = true;
    }
    let mut out = Map::new();
    out.insert("deleted".into(), json!(removed.len()));
    out.insert("draft_restored".into(), json!(restored));
    out.insert("removed".into(), Value::Array(removed));
    Ok(out)
}
