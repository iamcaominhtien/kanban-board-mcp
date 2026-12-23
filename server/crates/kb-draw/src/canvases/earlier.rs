//! Earlier versions of one frame: who saved each revision of its content and when, the list a person picks from,
//! bringing one back without touching the other frames, and the "AI changed this frame" mark.
//!
//! Every content save writes a record `boards/<board_id>/r<rev>.json` beside the revision folder `r<rev>`, never
//! inside it, so the frame's files stay exactly as saved. A record is written with `done: false` before the canvas file
//! and the database change and set to `done: true` after the commit: a folder a failed save left behind is not listed.
//! Revisions saved before these records exist are read from the folder's time and from the stored canvas versions.

use std::collections::{BTreeMap, HashMap, HashSet};

use kb_base::{activity, pyjson, time};
use kb_db::Session;
use kb_db::entities::canvas_version;
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter, QueryOrder};
use kb_doctext::docs_text::DocsError;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use super::boards::{self, PutContent};
use super::content;
use super::rows::{get_row, member_role, persist, touch};
use super::*;
use crate::{Result, canvas_locks};

/// Saves by one person no further apart than this are one entry of the list.
const SAME_SITTING_SECONDS: i64 = 10 * 60;

/// How a revision of a frame came to be.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Why {
    /// The frame was made (or copied) with this content.
    Add,
    /// The content was saved over an earlier one.
    Edit,
    /// An earlier version was brought back.
    BringBack,
}

/// The record beside one revision folder.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Stamp {
    /// When it was saved (ISO 8601 with an offset).
    pub at: String,
    /// Who saved it: the board user (`user` or an account name), or the AI team's name.
    pub by: String,
    /// Whether an AI saved it.
    pub ai: bool,
    /// How it came to be.
    pub why: Why,
    /// The page the frame showed.
    pub entry: String,
    /// The revision the frame showed when this one replaced it: not the one before it in number when the canvas was
    /// restored from History in between. `None` for a first save and for records made for older revisions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub over: Option<i64>,
    /// The revision a brought back one is a copy of (never itself a copy). `None` for every other save.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub of: Option<i64>,
    /// Whether the save went through.
    #[serde(default)]
    pub done: bool,
}

impl Stamp {
    /// A record for a save made now, by the AI team `ai_team` or else by the current actor.
    pub fn now(why: Why, entry: &str, ai_team: Option<&str>) -> Self {
        let team = ai_team.filter(|t| !t.is_empty());
        Self {
            at: time::now_iso(),
            by: team.map_or_else(activity::current_actor, str::to_string),
            ai: team.is_some(),
            why,
            entry: entry.to_string(),
            over: None,
            of: None,
            done: false,
        }
    }
}

fn record_path(canvas_id: &str, board_id: &str, rev: i64) -> Result<std::path::PathBuf> {
    Ok(board_dir(canvas_id, board_id, rev)?.with_file_name(format!("r{rev}.json")))
}

fn read_stamp(canvas_id: &str, board_id: &str, rev: i64) -> Option<Stamp> {
    let bytes = std::fs::read(record_path(canvas_id, board_id, rev).ok()?).ok()?;
    serde_json::from_slice(&bytes).ok()
}

/// Write the record of a revision, before the save it belongs to is committed.
///
/// # Errors
/// When the record cannot be written.
pub fn stamp(canvas_id: &str, board_id: &str, rev: i64, record: &Stamp) -> Result<()> {
    let bytes = serde_json::to_vec(record).map_err(|e| crate::Error::Value(e.to_string()))?;
    std::fs::write(record_path(canvas_id, board_id, rev)?, bytes)?;
    Ok(())
}

/// Mark the save of a revision as gone through. A record that cannot be rewritten is left as it is: the revision stays
/// listed while the canvas or a stored version refers to it.
pub fn settle(canvas_id: &str, board_id: &str, rev: i64) {
    if let Some(record) = read_stamp(canvas_id, board_id, rev).filter(|r| !r.done) {
        let _ = stamp(canvas_id, board_id, rev, &Stamp { done: true, ..record });
    }
}

/// Keep what is known about the revision a frame shows, called before a new one is written: its record is settled, and
/// a revision from before the records gets one now, because the frame stops saying who saved it.
pub(super) fn keep(canvas_id: &str, board: &Value) {
    let (Some(rev), Some(id)) = (content_rev(board), board.get("id").and_then(Value::as_str)) else { return };
    if read_stamp(canvas_id, id, rev).is_some() {
        return settle(canvas_id, id, rev);
    }
    let (Ok(root), Ok(revs)) = (board_dir(canvas_id, id, rev), folders(canvas_id, id)) else { return };
    let content = board.get("content");
    let ai = shows_ai_work(canvas_id, board);
    let by = text_of(board.get("ai_saved_by"))
        .or_else(|| content.and_then(|c| text_of(c.get("by"))))
        .unwrap_or(if ai { "AI" } else { "" });
    let record = Stamp {
        at: folder_time(&root),
        by: by.to_string(),
        ai,
        why: if revs.first() == Some(&rev) { Why::Add } else { Why::Edit },
        entry: content.and_then(|c| text_of(c.get("entry"))).unwrap_or_default().to_string(),
        over: None,
        of: None,
        done: true,
    };
    // without it the revision is still listed, only with less said about it
    let _ = stamp(canvas_id, id, rev, &record);
}

/// The revision a frame shows, or `None` for a frame without content.
fn content_rev(board: &Value) -> Option<i64> {
    board.get("content").filter(|c| pyjson::truthy(c)).and_then(|c| c.get("rev")).filter(|v| !v.is_null()).map(as_int)
}

fn text_of(value: Option<&Value>) -> Option<&str> {
    value.and_then(Value::as_str).filter(|s| !s.is_empty())
}

/// The revision numbers that have a folder, smallest first.
fn folders(canvas_id: &str, board_id: &str) -> Result<Vec<i64>> {
    let Some(parent) = board_dir(canvas_id, board_id, 0)?.parent().map(std::path::Path::to_path_buf) else {
        return Ok(Vec::new());
    };
    let Ok(entries) = std::fs::read_dir(parent) else { return Ok(Vec::new()) };
    let mut revs: Vec<i64> = entries
        .filter_map(std::result::Result::ok)
        .filter(|e| e.path().is_dir())
        .filter_map(|e| e.file_name().to_str()?.strip_prefix('r')?.parse().ok())
        .collect();
    revs.sort_unstable();
    Ok(revs)
}

/// Whether an AI saved what the frame shows now. A frame saved before the records existed counts as the AI's only when
/// something says so; otherwise it is treated as a person's, so their work is never replaced without a word.
fn shows_ai_work(canvas_id: &str, board: &Value) -> bool {
    if text_of(board.get("ai_saved_by")).is_some() {
        return true;
    }
    let Some(rev) = content_rev(board) else { return false };
    let id = board.get("id").and_then(Value::as_str).unwrap_or("");
    match read_stamp(canvas_id, id, rev) {
        Some(record) => record.ai,
        None => {
            board.get("content").and_then(|c| text_of(c.get("by"))).is_none()
                && board.get("created_by").and_then(Value::as_str) == Some(activity::AGENT_ACTOR)
                && folders(canvas_id, id).is_ok_and(|revs| revs.len() == 1)
        }
    }
}

/// The person whose save the frame shows, for an AI about to change it: `None` for an AI's work, a frame without
/// content, and an old frame that does not say who saved it.
pub fn person_who_saved(canvas_id: &str, board: &Value) -> Option<String> {
    let rev = content_rev(board)?;
    if shows_ai_work(canvas_id, board) {
        return None;
    }
    let id = board.get("id").and_then(Value::as_str)?;
    read_stamp(canvas_id, id, rev)
        .map(|r| r.by)
        .or_else(|| board.get("content").and_then(|c| text_of(c.get("by"))).map(str::to_string))
}

/// Set or clear the AI's mark on a frame whose content is about to be replaced. `before` is the frame as it is now:
/// an AI saving over a person's work leaves `ai_changed: {before_rev}` until the person has seen it, and a person's save
/// clears both marks.
pub(super) fn mark_saver(canvas_id: &str, before: &Value, board: &mut Map<String, Value>, ai_team: Option<&str>) {
    match ai_team.filter(|t| !t.is_empty()) {
        Some(team) => {
            board.insert("ai_saved_by".into(), json!(team.chars().take(80).collect::<String>()));
            if !board.contains_key("ai_changed") && !shows_ai_work(canvas_id, before) {
                if let Some(rev) = content_rev(before) {
                    board.insert("ai_changed".into(), json!({"before_rev": rev}));
                }
            }
        }
        None => {
            board.shift_remove("ai_saved_by");
            board.shift_remove("ai_changed");
        }
    }
}

/// What the canvas and its stored versions say about one revision of a frame.
#[derive(Default, Clone)]
struct Said {
    entry: Option<String>,
    by: Option<String>,
    ai: Option<String>,
}

impl Said {
    fn add(&mut self, board: &Value) {
        let content = board.get("content");
        let pick = |v: Option<&Value>| text_of(v).map(str::to_string);
        self.entry = self.entry.take().or_else(|| pick(content.and_then(|c| c.get("entry"))));
        self.by = self.by.take().or_else(|| pick(content.and_then(|c| c.get("by"))));
        self.ai = self.ai.take().or_else(|| pick(board.get("ai_saved_by")));
    }
}

async fn said_about(session: &Session, canvas_id: &str, board: &Value) -> Result<HashMap<i64, Said>> {
    let mut out: HashMap<i64, Said> = HashMap::new();
    if let Some(rev) = content_rev(board) {
        out.entry(rev).or_default().add(board);
    }
    let id = board.get("id").and_then(Value::as_str).unwrap_or("");
    let versions = canvas_version::Entity::find()
        .filter(canvas_version::Column::CanvasId.eq(canvas_id))
        .order_by_desc(canvas_version::Column::Version)
        .all(session)
        .await?;
    for version in versions {
        let Some(Value::Object(doc)) = pyjson::loads(&version.doc) else { continue };
        let Some(at) = find(list(&doc, "boards"), id) else { continue };
        let old = &list(&doc, "boards")[at];
        if let Some(rev) = content_rev(old) {
            out.entry(rev).or_default().add(old);
        }
    }
    Ok(out)
}

/// One revision of a frame that a person could have seen.
struct Saved {
    rev: i64,
    at: String,
    /// Empty when an old revision does not say who saved it.
    by: String,
    ai: bool,
    why: Why,
    entry: String,
    /// The revision it replaced, when its record says.
    over: Option<i64>,
    /// The revision it is a copy of, when it was brought back.
    of: Option<i64>,
}

impl Saved {
    /// A person's save over earlier content: what "edited by hand" means.
    fn by_hand(&self) -> bool {
        !self.ai && self.why == Why::Edit && !self.by.is_empty()
    }

    /// Whether `next`, saved right after, belongs to the same sitting. Bringing a version back starts a new one, so that
    /// what it replaced stays listed, and so does a save made over some other revision than this one.
    fn same_sitting(&self, next: &Saved) -> bool {
        let person = |s: &Saved| !s.ai && s.why != Why::Add;
        let seconds = |s: &Saved| time::parse_iso(&s.at).map(|p| p.utc().timestamp());
        next.why == Why::Edit
            && next.over.is_none_or(|over| over == self.rev)
            && person(self)
            && person(next)
            && self.by == next.by
            && matches!((seconds(self), seconds(next)), (Some(a), Some(b)) if (b - a).abs() <= SAME_SITTING_SECONDS)
    }
}

/// Every revision of the frame that was saved for good, oldest first.
fn saved_revisions(canvas_id: &str, canvas_rev: i64, board: &Value, said: &HashMap<i64, Said>) -> Result<Vec<Saved>> {
    let id = board.get("id").and_then(Value::as_str).unwrap_or("");
    let all = folders(canvas_id, id)?;
    let records: BTreeMap<i64, Stamp> =
        all.iter().filter_map(|rev| read_stamp(canvas_id, id, *rev).map(|r| (*rev, r))).collect();
    let first_recorded = records.keys().next().copied();
    let current_entry = board.get("content").and_then(|c| text_of(c.get("entry")));
    let by_agent = board.get("created_by").and_then(Value::as_str) == Some(activity::AGENT_ACTOR);
    let mut out: Vec<Saved> = Vec::new();
    for &rev in all.iter().filter(|rev| **rev <= canvas_rev) {
        let record = records.get(&rev);
        let referred = said.get(&rev);
        let kept = match record {
            Some(r) => r.done || referred.is_some(),
            // without a record: from before the records, unless a later build should have written one
            None => referred.is_some() || first_recorded.is_none_or(|first| rev < first),
        };
        if !kept {
            continue;
        }
        let root = board_dir(canvas_id, id, rev)?;
        let Some(entry) = main_page(&root, record.map(|r| r.entry.as_str()), referred, current_entry)? else {
            continue;
        };
        let saved = match record {
            Some(r) => {
                Saved { rev, at: r.at.clone(), by: r.by.clone(), ai: r.ai, why: r.why, entry, over: r.over, of: r.of }
            }
            None => {
                let ai = referred.and_then(|s| s.ai.clone());
                let by = referred.and_then(|s| s.by.clone());
                let sole_ai = by.is_none() && by_agent && all.len() == 1;
                Saved {
                    rev,
                    at: folder_time(&root),
                    ai: ai.is_some() || sole_ai,
                    by: ai.or(by).or_else(|| sole_ai.then(|| "AI".to_string())).unwrap_or_default(),
                    why: if out.is_empty() { Why::Add } else { Why::Edit },
                    entry,
                    over: None,
                    of: None,
                }
            }
        };
        out.push(saved);
    }
    Ok(out)
}

/// The page of a revision folder to show: the recorded one, else what the canvas or a version says, else the frame's
/// page now, else `index.html`, else the first page. `None` for a folder without a page.
fn main_page(
    root: &std::path::Path,
    recorded: Option<&str>,
    referred: Option<&Said>,
    current: Option<&str>,
) -> Result<Option<String>> {
    let has = |path: &str| file_in(root, path).is_ok_and(|p| p.is_file());
    let named = [recorded, referred.and_then(|s| s.entry.as_deref()), current, Some("index.html")];
    if let Some(found) = named.into_iter().flatten().find(|p| has(p)) {
        return Ok(Some(found.to_string()));
    }
    Ok(content::read_tree(root)?.into_iter().map(|(path, _)| path).find(|path| {
        let lower = path.to_lowercase();
        lower.ends_with(".html") || lower.ends_with(".htm")
    }))
}

fn folder_time(root: &std::path::Path) -> String {
    let modified = std::fs::metadata(root).and_then(|m| m.modified()).unwrap_or(std::time::UNIX_EPOCH);
    time::iso(&chrono::DateTime::<chrono::Utc>::from(modified))
}

fn entry_out(kind: &str, of: &Saved) -> Map<String, Value> {
    let mut out = Map::new();
    out.insert("rev".into(), json!(of.rev));
    out.insert("kind".into(), json!(kind));
    out.insert("why".into(), json!(of.why));
    out.insert("by".into(), json!(of.by));
    out.insert("ai".into(), json!(of.ai));
    out.insert("at".into(), json!(of.at));
    out.insert("from".into(), json!(of.at));
    out.insert("changes".into(), json!(1));
    out.insert("entry".into(), json!(of.entry));
    out
}

/// The list a person reads, newest first: "now", then one entry per AI change and per sitting of a person, with the
/// content from just before the first hand edit set apart. A revision the frame was showing when it was saved over out
/// of turn, and the one `marked` as replaced by AI, is always listed itself. A version brought back and not edited after
/// is left out once something replaces it, but only while the revision it copies has a row of its own.
fn entries(saved: &[Saved], current: Option<i64>, marked: Option<i64>) -> Vec<Value> {
    let out_of_turn = saved.windows(2).filter_map(|pair| pair[1].over.filter(|over| *over != pair[0].rev));
    // what somebody chose to bring back keeps its own row, whatever is saved on top of the copy
    let copied = saved.iter().filter_map(|s| s.of);
    let kept: HashSet<i64> = out_of_turn.chain(copied).chain(marked).collect();
    let first_hand = saved.iter().position(Saved::by_hand);
    // an old save over earlier content that names nobody may itself have been a hand edit, so it is not "before" one
    let unknown = |s: &Saved| !s.ai && s.why == Why::Edit && s.by.is_empty();
    let before_hand = first_hand
        .and_then(|at| match saved[at].over {
            Some(over) => saved.iter().position(|s| s.rev == over),
            None => at.checked_sub(1),
        })
        .filter(|at| !unknown(&saved[*at]));
    let mut now = None;
    let mut out: Vec<Map<String, Value>> = Vec::new();
    // the index in `saved` of the newest revision of the last entry, while a next one may still join it
    let mut open: Option<usize> = None;
    for (at, one) in saved.iter().enumerate() {
        if Some(one.rev) == current {
            now = Some(entry_out("now", one));
            open = None;
        } else if let Some(hand) = first_hand.filter(|_| Some(at) == before_hand).map(|first| &saved[first]) {
            let mut entry = entry_out("before_hand_edit", one);
            entry.insert("by".into(), json!(hand.by));
            entry.insert("at".into(), json!(hand.at));
            entry.insert("from".into(), json!(hand.at));
            out.push(entry);
            open = None;
        } else if let (Some(last), Some(entry)) =
            (open.filter(|last| !kept.contains(&saved[*last].rev) && saved[*last].same_sitting(one)), out.last_mut())
        {
            let changes = entry.get("changes").map_or(1, as_int) + 1;
            let from = entry.get("from").cloned().unwrap_or_else(|| json!(saved[last].at));
            *entry = entry_out("edits", one);
            entry.insert("from".into(), from);
            entry.insert("changes".into(), json!(changes));
            open = Some(at);
        } else {
            let kind = match one.why {
                Why::Add => "added",
                _ if one.ai => "ai",
                _ => "edits",
            };
            out.push(entry_out(kind, one));
            open = Some(at);
        }
    }
    let listed: HashSet<i64> = now.iter().chain(&out).filter_map(|e| e.get("rev").map(as_int)).collect();
    let copy = |e: &Map<String, Value>| {
        let rev = e.get("rev").map(as_int);
        e.get("why") == Some(&json!(Why::BringBack))
            && e.get("kind") != Some(&json!("before_hand_edit"))
            && rev.is_some_and(|rev| !kept.contains(&rev))
            && saved.iter().find(|s| Some(s.rev) == rev).and_then(|s| s.of).is_some_and(|of| listed.contains(&of))
    };
    now.into_iter().chain(out.into_iter().rev().filter(|e| !copy(e))).map(Value::Object).collect()
}

/// The frame of `board_id` when it is one that has earlier versions (a page or an empty frame).
fn page_frame(doc: &Doc, board_id: &str) -> Result<Value> {
    let board = list(doc, "boards")[board_of(doc, board_id)?].clone();
    if !matches!(board.get("kind").and_then(Value::as_str), Some("html" | "empty")) {
        return Err(DocsError::new(
            422,
            "not_editable_here",
            "Images, Sketches and Diagrams are changed in their own editors.",
        )
        .into());
    }
    Ok(board)
}

/// The earlier versions of one frame: `{board_id, content_rev, entries}`, newest first, each entry `{rev, kind, why,
/// by, ai, at, from, changes, entry}`. `kind` is `now`, `edits`, `before_hand_edit`, `ai` or `added`.
///
/// # Errors
/// 404 `board_not_found` for a frame that is not on the canvas, 422 for a picture, Sketch or Diagram.
pub async fn list_earlier(session: &Session, canvas_id: &str, board_id: &str) -> Result<Map<String, Value>> {
    let c = get_row(session, canvas_id, false).await?;
    let board = page_frame(&read_doc(&c.id)?, board_id)?;
    let said = said_about(session, &c.id, &board).await?;
    let saved = saved_revisions(&c.id, i64::from(c.rev), &board, &said)?;
    let marked = board.get("ai_changed").and_then(|m| m.get("before_rev")).map(as_int);
    let mut out = Map::new();
    out.insert("board_id".into(), json!(board_id));
    out.insert("content_rev".into(), json!(content_rev(&board)));
    out.insert("entries".into(), Value::Array(entries(&saved, content_rev(&board), marked)));
    Ok(out)
}

/// Bring back a listed version of one frame as a new save; no other frame changes. `base_content_rev` is what the person
/// saw the frame show. Returns `{board, rev}`.
///
/// # Errors
/// 404 `version_not_found` for a version that is not listed, 423 `board_locked` while somebody else edits the frame,
/// 409 `board_conflict` when the frame changed meanwhile, and 403 for viewers.
pub async fn restore_earlier(
    session: &Session,
    canvas_id: &str,
    board_id: &str,
    rev: i64,
    base_content_rev: Option<i64>,
) -> Result<Map<String, Value>> {
    let _guard = serial(canvas_id).await;
    let c = get_row(session, canvas_id, false).await?;
    member_role(session, &c).await?;
    let board = page_frame(&read_doc(&c.id)?, board_id)?;
    let listed = list_earlier(session, canvas_id, board_id).await?;
    let mut found = listed
        .get("entries")
        .and_then(Value::as_array)
        .and_then(|all| all.iter().find(|e| e.get("rev").map(as_int) == Some(rev)))
        .and_then(|e| text_of(e.get("entry")))
        .map(str::to_string);
    if found.is_none() {
        // Undo of a bring back may ask for a copy the list leaves out
        let said = said_about(session, &c.id, &board).await?;
        found = saved_revisions(&c.id, i64::from(c.rev), &board, &said)?
            .into_iter()
            .find(|s| s.rev == rev && s.why == Why::BringBack)
            .map(|s| s.entry);
    }
    let Some(entry) = found else {
        return Err(DocsError::new(404, "version_not_found", "That version of the frame was not found.").into());
    };
    if content_rev(&board) == Some(rev) {
        let mut out = Map::new();
        out.insert("board".into(), board);
        out.insert("rev".into(), json!(c.rev));
        return Ok(out);
    }
    let files = content::read_tree(&board_dir(&c.id, board_id, rev)?)?;
    let actor = activity::current_actor();
    // an editor of the same person that holds the frame keeps it
    let held_before = canvas_locks::locks_of(&c.id)
        .iter()
        .any(|lk| lk.get("board_id") == Some(&json!(board_id)) && lk.get("holder") == Some(&json!(actor)));
    let opts = PutContent { entry: Some(&entry), base_content_rev, release: !held_before, ai_team: None };
    let source = read_stamp(&c.id, board_id, rev).and_then(|r| r.of).unwrap_or(rev);
    let out = boards::save_content(session, canvas_id, board_id, &files, opts, Why::BringBack).await?;
    // the record says what was copied, so the list can leave the copy out; without it the copy stays listed
    if let Some(new_rev) = out.get("board").and_then(content_rev) {
        if let Some(record) = read_stamp(&c.id, board_id, new_rev) {
            // the save has worked, so a record that cannot be rewritten is not a failure
            let _ = stamp(&c.id, board_id, new_rev, &Stamp { of: Some(source), ..record });
        }
    }
    Ok(out)
}

/// Take the "AI changed this frame" mark off a frame; its content stays. `before_rev` is the mark the person was looking
/// at: a newer mark, over another revision, stays. Returns `{board, rev}`.
///
/// # Errors
/// 404 `board_not_found`, and 403 for viewers.
pub async fn dismiss_ai_notice(
    session: &Session,
    canvas_id: &str,
    board_id: &str,
    before_rev: Option<i64>,
) -> Result<Map<String, Value>> {
    let _guard = serial(canvas_id).await;
    let mut c = get_row(session, canvas_id, false).await?;
    let read = c.clone();
    member_role(session, &c).await?;
    let mut doc = read_doc(&c.id)?;
    let at = board_of(&doc, board_id)?;
    let marked = match &mut list_mut(&mut doc, "boards")[at] {
        Value::Object(board) => {
            let seen = board
                .get("ai_changed")
                .and_then(|m| m.get("before_rev"))
                .map(as_int)
                .is_some_and(|rev| before_rev.is_none_or(|seen| seen == rev));
            seen && board.shift_remove("ai_changed").is_some()
        }
        _ => false,
    };
    if marked {
        // the canvas moves on so open editors read it again; the frame itself is unchanged for their next save
        touch(&mut c, &doc);
        write_doc(&c.id, &doc)?;
        c = persist(session, &read, &c).await?;
        session.commit().await?;
    }
    let mut out = Map::new();
    out.insert("board".into(), list(&doc, "boards")[at].clone());
    out.insert("rev".into(), json!(c.rev));
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn saved(rev: i64, minute: i64, by: &str, ai: bool, why: Why) -> Saved {
        let at = format!("2026-03-02T10:{minute:02}:00+00:00");
        Saved { rev, at, by: by.to_string(), ai, why, entry: "index.html".to_string(), over: None, of: None }
    }

    fn copy_of(one: Saved, rev: i64) -> Saved {
        Saved { of: Some(rev), ..one }
    }

    fn over(one: Saved, rev: i64) -> Saved {
        Saved { over: Some(rev), ..one }
    }

    /// `(rev, kind, changes)` of each listed entry.
    fn shape(list: &[Value]) -> Vec<(i64, String, i64)> {
        list.iter()
            .map(|e| (as_int(&e["rev"]), e["kind"].as_str().unwrap_or_default().to_string(), as_int(&e["changes"])))
            .collect()
    }

    fn of(rows: &[(i64, &str, i64)]) -> Vec<(i64, String, i64)> {
        rows.iter().map(|(r, k, c)| (*r, (*k).to_string(), *c)).collect()
    }

    #[test]
    fn one_sitting_is_one_entry_while_each_save_is_within_ten_minutes_of_the_last() {
        let all = [
            saved(1, 0, "AI", true, Why::Add),
            saved(2, 1, "user", false, Why::Edit),
            saved(3, 7, "user", false, Why::Edit),
            saved(4, 13, "user", false, Why::Edit),
            saved(5, 24, "user", false, Why::Edit),
            saved(6, 25, "AI", true, Why::Edit),
            saved(7, 26, "user", false, Why::Edit),
        ];
        let list = entries(&all, Some(7), None);
        assert_eq!(
            shape(&list),
            of(&[(7, "now", 1), (6, "ai", 1), (5, "edits", 1), (4, "edits", 3), (1, "before_hand_edit", 1)])
        );
        // the group spans its first and last save
        assert_eq!(list[3]["from"], json!("2026-03-02T10:01:00+00:00"));
        assert_eq!(list[3]["at"], json!("2026-03-02T10:13:00+00:00"));
        // "before you edited by hand" is dated by the hand edit, and says the AI made that content
        assert_eq!(list[4]["at"], json!("2026-03-02T10:01:00+00:00"));
        assert_eq!(list[4]["ai"], json!(true));
    }

    #[test]
    fn another_person_or_an_ai_change_starts_a_new_entry() {
        let all = [
            saved(1, 0, "AI", true, Why::Add),
            saved(2, 1, "user", false, Why::Edit),
            saved(3, 1, "Hoa Mai", false, Why::Edit),
            saved(4, 2, "AI", true, Why::Edit),
            saved(5, 2, "AI", true, Why::Edit),
            saved(6, 3, "user", false, Why::Edit),
        ];
        let list = entries(&all, Some(6), None);
        assert_eq!(
            shape(&list),
            of(&[
                (6, "now", 1),
                (5, "ai", 1),
                (4, "ai", 1),
                (3, "edits", 1),
                (2, "edits", 1),
                (1, "before_hand_edit", 1)
            ])
        );
    }

    #[test]
    fn only_the_content_before_the_first_hand_edit_is_set_apart() {
        // the person added the frame: what they edited first is still "before you edited by hand"; a second hand edit
        // after an AI change is not set apart again
        let all = [
            saved(1, 0, "user", false, Why::Add),
            saved(2, 1, "user", false, Why::Edit),
            saved(3, 2, "AI", true, Why::Edit),
            saved(4, 3, "user", false, Why::Edit),
        ];
        assert_eq!(
            shape(&entries(&all, Some(4), None)),
            of(&[(4, "now", 1), (3, "ai", 1), (2, "edits", 1), (1, "before_hand_edit", 1)])
        );
    }

    #[test]
    fn a_frame_never_saved_over_lists_only_now() {
        let all = [saved(1, 0, "AI", true, Why::Add)];
        assert_eq!(shape(&entries(&all, Some(1), None)), of(&[(1, "now", 1)]));
        // no known hand edit: nothing is claimed about old revisions that do not say who saved them
        let old = [saved(1, 0, "", false, Why::Add), saved(2, 1, "", false, Why::Edit)];
        assert_eq!(shape(&entries(&old, Some(2), None)), of(&[(2, "now", 1), (1, "added", 1)]));
    }

    #[test]
    fn an_old_save_that_names_nobody_is_not_called_the_content_before_a_hand_edit() {
        let old = [
            saved(1, 0, "", false, Why::Add),
            saved(2, 1, "", false, Why::Edit),
            saved(3, 30, "user", false, Why::Edit),
        ];
        assert_eq!(shape(&entries(&old, Some(3), None)), of(&[(3, "now", 1), (2, "edits", 1), (1, "added", 1)]));
    }

    #[test]
    fn bringing_a_version_back_never_folds_away_what_it_replaced() {
        let all = [
            saved(1, 0, "AI", true, Why::Add),
            over(saved(2, 1, "user", false, Why::Edit), 1),
            copy_of(over(saved(3, 2, "user", false, Why::BringBack), 2), 1),
            over(saved(4, 3, "user", false, Why::Edit), 3),
        ];
        assert_eq!(
            shape(&entries(&all, Some(4), None)),
            of(&[(4, "now", 1), (2, "edits", 1), (1, "before_hand_edit", 1)])
        );
        // the copy is listed while the frame shows it, and when the AI replaced it
        assert_eq!(shape(&entries(&all[..3], Some(3), None))[0], (3, "now".to_string(), 1));
        assert_eq!(shape(&entries(&all[..3], None, Some(3)))[0], (3, "edits".to_string(), 1));
    }

    #[test]
    fn what_was_brought_back_keeps_a_row_of_its_own() {
        // three saves in one sitting, the second brought back through History, then the first and the original
        let all = [
            saved(1, 0, "user", false, Why::Add),
            over(saved(2, 1, "user", false, Why::Edit), 1),
            over(saved(3, 2, "user", false, Why::Edit), 2),
            over(saved(4, 3, "user", false, Why::Edit), 3),
            copy_of(over(saved(5, 4, "user", false, Why::BringBack), 3), 2),
            copy_of(over(saved(6, 5, "user", false, Why::BringBack), 5), 1),
        ];
        let listed: Vec<i64> = entries(&all, Some(6), None).iter().map(|e| as_int(&e["rev"])).collect();
        // revision 2 would fold into the row of revision 3; having been brought back, it keeps a row of its own
        assert_eq!(listed, vec![6, 4, 3, 2, 1]);
    }

    #[test]
    fn a_revision_the_frame_showed_again_is_listed_itself() {
        // after revision 3 the canvas was restored from History to 2, and the AI saved over that
        let all = [
            saved(1, 0, "AI", true, Why::Add),
            over(saved(2, 1, "user", false, Why::Edit), 1),
            over(saved(3, 2, "user", false, Why::Edit), 2),
            over(saved(5, 3, "AI", true, Why::Edit), 2),
        ];
        assert_eq!(
            shape(&entries(&all, Some(5), Some(2))),
            of(&[(5, "now", 1), (3, "edits", 1), (2, "edits", 1), (1, "before_hand_edit", 1)])
        );
    }

    #[test]
    fn the_content_before_a_hand_edit_is_what_the_person_edited() {
        // the canvas was restored from History to revision 1, then edited: 2 is not what the edit replaced
        let all = [
            saved(1, 0, "AI", true, Why::Add),
            over(saved(2, 1, "AI", true, Why::Edit), 1),
            over(saved(3, 2, "user", false, Why::Edit), 1),
        ];
        assert_eq!(
            shape(&entries(&all, Some(3), None)),
            of(&[(3, "now", 1), (2, "ai", 1), (1, "before_hand_edit", 1)])
        );
    }
}
