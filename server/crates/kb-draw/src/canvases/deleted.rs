//! "Recently deleted": frames and page tabs that were taken off a canvas, kept in its `canvas.json` under `deleted`
//! so they can be brought back.
//!
//! A save that removes a frame or a page tab records one entry per frame or tab: the item itself, who removed it and
//! when, and the arrows, notes and labels that left with it. The list is private to this area: every read of the
//! canvas, its ZIP and its versions leave it out (`without`). A frame's files are never deleted, so bringing it back
//! is only a matter of putting the item back; its comments are stored by frame id and come back with it.

use kb_base::activity;
use kb_db::Session;
use kb_doctext::docs_text::DocsError;
use serde_json::{Map, Value, json};

use super::rows::{get_row, member_role, persist, touch};
use super::*;
use crate::Result;

/// The key of the list in the canvas file.
pub const KEY: &str = "deleted";

/// The lists whose items travel with a deleted frame or page tab.
const WITH: [&str; 4] = ["boards", "notes", "arrows", "labels"];

/// The canvas file without the list of deleted things.
pub fn without(mut doc: Doc) -> Doc {
    doc.shift_remove(KEY);
    doc
}

fn id_of(v: &Value) -> &str {
    v.get("id").and_then(Value::as_str).unwrap_or("")
}

fn str_of<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or("")
}

fn entry(kind: &str, item: &Value) -> Map<String, Value> {
    let mut e = Map::new();
    e.insert("id".into(), json!(new_id("d")));
    e.insert("kind".into(), json!(kind));
    e.insert("item".into(), item.clone());
    e.insert("by".into(), json!(activity::current_actor()));
    e.insert("at".into(), json!(now()));
    for key in WITH {
        e.insert(key.into(), json!([]));
    }
    e
}

fn push_into(e: &mut Map<String, Value>, key: &str, item: &Value) {
    if let Some(Value::Array(items)) = e.get_mut(key) {
        items.push(item.clone());
    }
}

/// Add an entry to `doc` for every frame and page tab of `before` that is no longer in it. `removed` are the ids the
/// save was asked to remove: notes and labels among them leave with the first frame of the same page tab.
pub fn record(doc: &mut Doc, before: &Doc, removed: &[String]) {
    let gone = |key: &str| -> Vec<Value> {
        list(before, key).iter().filter(|i| find(list(doc, key), id_of(i)).is_none()).cloned().collect()
    };
    let (pages, boards, notes, arrows, labels) =
        (gone("pages"), gone("boards"), gone("notes"), gone("arrows"), gone("labels"));
    let mut entries: Vec<Map<String, Value>> = Vec::new();
    for p in &pages {
        let mut e = entry("page", p);
        if let Some(at) = find(list(before, "pages"), id_of(p)) {
            e.insert("index".into(), json!(at));
        }
        for (key, items) in [("boards", &boards), ("notes", &notes), ("arrows", &arrows), ("labels", &labels)] {
            for i in items.iter().filter(|i| str_of(i, "page") == id_of(p)) {
                push_into(&mut e, key, i);
            }
        }
        entries.push(e);
    }
    let paged = |i: &Value| pages.iter().any(|p| str_of(i, "page") == id_of(p));
    let first_board_entry = entries.len();
    for b in boards.iter().filter(|b| !paged(b)) {
        let mut e = entry("board", b);
        for a in arrows.iter().filter(|a| str_of(a, "from") == id_of(b) || str_of(a, "to") == id_of(b)) {
            push_into(&mut e, "arrows", a);
        }
        // the notes already lying on it: they do not push it elsewhere when it comes back
        let under: Vec<&str> = list(before, "notes")
            .iter()
            .filter(|n| n.get("page") == b.get("page") && overlaps(n, b))
            .map(id_of)
            .collect();
        e.insert("under".into(), json!(under));
        entries.push(e);
    }
    for (key, items) in [("notes", &notes), ("labels", &labels)] {
        for i in items.iter().filter(|i| !paged(i) && removed.iter().any(|r| r == id_of(i))) {
            let home = entries
                .iter_mut()
                .skip(first_board_entry)
                .find(|e| e.get("item").is_some_and(|b| str_of(b, "page") == str_of(i, "page")));
            if let Some(e) = home {
                push_into(e, key, i);
            }
        }
    }
    // an arrow of a note that leaves goes with it, whatever it joins the note to
    for e in entries.iter_mut().skip(first_board_entry) {
        let notes: Vec<String> =
            e.get("notes").and_then(Value::as_array).into_iter().flatten().map(|n| id_of(n).to_string()).collect();
        if let Some(Value::Array(held)) = e.get_mut("arrows") {
            for a in arrows.iter().filter(|a| notes.iter().any(|n| str_of(a, "from") == n || str_of(a, "to") == n)) {
                if find(held, id_of(a)).is_none() {
                    held.push(a.clone());
                }
            }
        }
    }
    if !entries.is_empty() {
        list_mut(doc, KEY).extend(entries.into_iter().map(Value::Object));
    }
}

/// Take the deleted frame or page tab `item_id` out of the list and return it, so that a save that names it again
/// (undoing the delete) gets it back with its content. `key` is `boards` or `pages`.
pub fn take(doc: &mut Doc, key: &str, item_id: &str) -> Option<Taken> {
    let kind = if key == "boards" { "board" } else { "page" };
    let mut found: Option<Value> = None;
    let mut at_index: Option<usize> = None;
    let mut arrows: Vec<Value> = Vec::new();
    list_mut(doc, KEY).retain_mut(|e| {
        if found.is_some() {
            return true;
        }
        if str_of(e, "kind") == kind && e.get("item").map(id_of) == Some(item_id) {
            found = e.get("item").cloned();
            at_index = place(e);
            if kind == "board" {
                arrows = e.get("arrows").and_then(Value::as_array).cloned().unwrap_or_default();
            }
            // a page tab's frames stay listed until they are asked for too: see `settle`
            return kind == "page";
        }
        if key == "boards" {
            if let Some(Value::Array(boards)) = e.get_mut("boards") {
                if let Some(at) = find(boards, item_id) {
                    found = Some(boards.remove(at));
                }
            }
        }
        true
    });
    found.and_then(|v| v.as_object().cloned()).map(|item| Taken { item, place: at_index, arrows })
}

/// A frame or page tab taken back out of the list.
pub struct Taken {
    /// The item as it was deleted.
    pub item: Map<String, Value>,
    /// Where it stood in its list, when that was noted.
    pub place: Option<usize>,
    /// The arrows that left with a frame: a save that names the frame may not name them all, see `hold_arrow`.
    pub arrows: Vec<Value>,
}

/// The frames of a page tab's entry that `doc` does not have, each as an entry of its own, so that dropping the tab's
/// entry (the tab is back) loses none of them. With `leftovers`, the notes, labels and arrows of the tab's entry that
/// `doc` does not have go with the first of those frames.
pub fn unpack(doc: &Doc, tab: &Value, leftovers: Leftovers) -> Vec<Value> {
    let mut out: Vec<Map<String, Value>> = Vec::new();
    for b in tab.get("boards").and_then(Value::as_array).into_iter().flatten() {
        if find(list(doc, "boards"), id_of(b)).is_none() {
            let mut own = entry("board", b);
            own.insert("by".into(), tab.get("by").cloned().unwrap_or(Value::Null));
            own.insert("at".into(), tab.get("at").cloned().unwrap_or(Value::Null));
            out.push(own);
        }
    }
    if let (Leftovers::WithFirstFrame, Some(first)) = (leftovers, out.first_mut()) {
        for key in ["notes", "labels", "arrows"] {
            for i in tab.get(key).and_then(Value::as_array).into_iter().flatten() {
                if find(list(doc, key), id_of(i)).is_none() {
                    push_into(first, key, i);
                }
            }
        }
    }
    out.into_iter().map(Value::Object).collect()
}

/// What `unpack` does with the notes, labels and arrows of a page tab's entry.
#[derive(Clone, Copy)]
pub enum Leftovers {
    /// The caller puts them back on the canvas itself.
    PutBackByCaller,
    /// They wait with the first frame that stays deleted.
    WithFirstFrame,
}

/// Where the entry's item stood in its list, when that was noted (page tabs, whose order is their place).
fn place(e: &Value) -> Option<usize> {
    e.get("index").and_then(Value::as_u64).and_then(|i| usize::try_from(i).ok())
}

/// The ids of the frames and notes on the canvas: what an arrow can join.
fn ends(doc: &Doc) -> Vec<String> {
    ["boards", "notes"].iter().flat_map(|k| list(doc, k).iter().map(|i| id_of(i).to_string())).collect()
}

/// Whether the entry holds the frame or note `id`.
fn holds(e: &Value, id: &str) -> bool {
    e.get("item").is_some_and(|i| id_of(i) == id)
        || ["boards", "notes"]
            .iter()
            .any(|k| e.get(*k).and_then(Value::as_array).is_some_and(|items| find(items, id).is_some()))
}

/// Keep an arrow with the deleted frame it still waits for, so that bringing that frame back brings the arrow too.
/// Returns `false`, changing nothing, when both ends are on the canvas or a missing end is not in the list.
pub fn hold_arrow(doc: &mut Doc, arrow: &Value) -> bool {
    let here = ends(doc);
    let missing: Vec<&str> =
        ["from", "to"].iter().map(|k| str_of(arrow, k)).filter(|end| !here.iter().any(|id| id == end)).collect();
    let entries = list(doc, KEY);
    if missing.is_empty() || !missing.iter().all(|end| entries.iter().any(|e| holds(e, end))) {
        return false;
    }
    let Some(home) = entries.iter().position(|e| holds(e, missing[0])) else { return false };
    if let Some(e) = list_mut(doc, KEY)[home].as_object_mut() {
        if let Value::Array(held) = e.entry("arrows").or_insert_with(|| json!([])) {
            if find(held, id_of(arrow)).is_none() {
                held.push(arrow.clone());
            }
        }
    }
    true
}

/// After a save that brought page tabs back: drop their entries, put back the notes, labels and arrows the save did
/// not name (somebody else added them before the tab went), and list each frame it did not name on its own. `rev` is
/// the revision the save gives what it changes.
pub fn settle(doc: &mut Doc, rev: i64) {
    let back: Vec<String> = list(doc, "pages").iter().map(|p| id_of(p).to_string()).collect();
    let mut loose: Vec<Value> = Vec::new();
    let mut unnamed: Vec<(&str, Value)> = Vec::new();
    if !doc.contains_key(KEY) {
        return;
    }
    let now = doc.clone();
    list_mut(doc, KEY).retain(|e| {
        let page_back =
            str_of(e, "kind") == "page" && e.get("item").is_some_and(|p| back.iter().any(|id| id == id_of(p)));
        if !page_back {
            return true;
        }
        loose.extend(unpack(&now, e, Leftovers::PutBackByCaller));
        for key in ["notes", "labels", "arrows"] {
            unnamed.extend(e.get(key).and_then(Value::as_array).into_iter().flatten().map(|i| (key, i.clone())));
        }
        false
    });
    list_mut(doc, KEY).extend(loose);
    // notes before arrows: an arrow may join one of them
    for (key, item) in unnamed.iter().filter(|(key, _)| *key != "arrows") {
        put_back(doc, key, item, rev, None, &[]);
    }
    for (_, arrow) in unnamed.iter().filter(|(key, _)| *key == "arrows") {
        rejoin(doc, arrow, rev);
    }
}

/// Put an arrow back when both of its ends are on the canvas, else keep it with the deleted frame it waits for.
pub fn rejoin(doc: &mut Doc, arrow: &Value, rev: i64) {
    if hold_arrow(doc, arrow) {
        return;
    }
    let here = ends(doc);
    if ["from", "to"].iter().all(|k| here.iter().any(|id| id == str_of(arrow, k))) {
        put_back(doc, "arrows", arrow, rev, None, &[]);
    }
}

/// Put back the notes, labels and arrows of an entry whose frame or page tab is on the canvas again, when no entry is
/// left to keep them.
pub fn put_back_leftovers(doc: &mut Doc, entry: &Value, rev: i64) {
    for key in ["notes", "labels", "arrows"] {
        for i in entry.get(key).and_then(Value::as_array).into_iter().flatten() {
            if key == "arrows" {
                rejoin(doc, i, rev);
            } else {
                put_back(doc, key, i, rev, None, &[]);
            }
        }
    }
}

fn summary_of(e: &Value) -> Map<String, Value> {
    let item = e.get("item").cloned().unwrap_or(Value::Null);
    let mut out = Map::new();
    out.insert("id".into(), json!(id_of(e)));
    out.insert("kind".into(), json!(str_of(e, "kind")));
    out.insert("item_id".into(), json!(id_of(&item)));
    out.insert("name".into(), json!(str_of(&item, "name")));
    out.insert("by".into(), json!(str_of(e, "by")));
    out.insert("at".into(), json!(str_of(e, "at")));
    let frames = e.get("boards").and_then(Value::as_array).map_or(&[][..], Vec::as_slice);
    out.insert("frames".into(), json!(frames.len()));
    // a link can lead to a frame that left with its page, so a page says which frames it holds
    if str_of(e, "kind") == "page" {
        let inside: Vec<Value> = frames.iter().map(|b| json!({"id": id_of(b), "name": str_of(b, "name")})).collect();
        out.insert("inside".into(), json!(inside));
    }
    out
}

/// What was deleted from a canvas, the newest first: `[{id, kind, item_id, name, by, at, frames}]`, and for a page
/// also `inside: [{id, name}]`, the frames that left with it.
pub async fn list_deleted(session: &Session, canvas_id: &str) -> Result<Vec<Map<String, Value>>> {
    let c = get_row(session, canvas_id, false).await?;
    let doc = read_doc(&c.id)?;
    Ok(list(&doc, KEY).iter().rev().map(summary_of).collect())
}

fn overlaps(a: &Value, b: &Value) -> bool {
    let f = |v: &Value, k: &str| v.get(k).and_then(Value::as_f64).unwrap_or(0.0);
    f(a, "x") < f(b, "x") + f(b, "w")
        && f(a, "x") + f(a, "w") > f(b, "x")
        && f(a, "y") < f(b, "y") + f(b, "h")
        && f(a, "y") + f(a, "h") > f(b, "y")
}

/// Put one item back (at `place` in its list, when known), if nothing with its id is there. A frame whose old spot on
/// the plane is taken goes to the nearest free one.
fn put_back(doc: &mut Doc, key: &str, item: &Value, rev: i64, place: Option<usize>, under: &[Value]) -> Option<String> {
    if find(list(doc, key), id_of(item)).is_some() {
        return None;
    }
    let mut item = item.as_object().cloned().unwrap_or_default();
    if key == "boards" {
        let as_value = Value::Object(item.clone());
        let page = item.get("page").cloned().unwrap_or(Value::Null);
        // neither on another frame nor under a note
        let taken = |at: &Value| {
            ["boards", "notes"].iter().flat_map(|k| list(doc, k)).any(|o| {
                o.get("page") == Some(&page) && overlaps(o, at) && !under.iter().any(|id| id.as_str() == Some(id_of(o)))
            })
        };
        if taken(&as_value) {
            let size = |k: &str| item.get(k).and_then(Value::as_f64).unwrap_or(0.0);
            let (w, h) = (size("w"), size("h"));
            let (mut x, y) = content::free_spot(doc, &page, w, h);
            while taken(&json!({"x": x, "y": y, "w": w, "h": h})) {
                x += 80.0;
            }
            item.insert("x".into(), json!(x));
            item.insert("y".into(), json!(y));
        }
    }
    item.insert("rev".into(), json!(rev));
    let id = id_of(&Value::Object(item.clone())).to_string();
    let end = list(doc, key).len();
    list_mut(doc, key).insert(place.map_or(end, |p| p.min(end)), Value::Object(item));
    Some(id)
}

/// Bring one deleted frame or page tab back, with the arrows, notes and labels that left with it. A frame whose page
/// tab is deleted too brings the tab back with it. Returns `{rev, name, kind, restored: [ids]}`.
///
/// # Errors
///
/// 403 for viewers, 404 `deleted_not_found` for an entry that is not listed. A canvas has no limit of frames or page
/// tabs, so restoring never fails for being full.
pub async fn restore(session: &Session, canvas_id: &str, entry_id: &str) -> Result<Map<String, Value>> {
    let _guard = serial(canvas_id).await;
    let mut c = get_row(session, canvas_id, false).await?;
    let read = c.clone();
    member_role(session, &c).await?;
    let mut doc = read_doc(&c.id)?;
    let gone = || DocsError::new(404, "deleted_not_found", "That is not in Recently deleted any more.");
    let at = find(list(&doc, KEY), entry_id).ok_or_else(gone)?;
    let wanted = list_mut(&mut doc, KEY).remove(at);
    let rev = i64::from(c.rev) + 1;

    let mut entries = vec![wanted.clone()];
    if str_of(&wanted, "kind") == "board" {
        let page = wanted.get("item").map_or("", |i| str_of(i, "page")).to_string();
        if find(list(&doc, "pages"), &page).is_none() {
            let tab = list(&doc, KEY)
                .iter()
                .position(|e| str_of(e, "kind") == "page" && e.get("item").map(id_of) == Some(page.as_str()));
            if let Some(tab) = tab {
                entries.insert(0, list_mut(&mut doc, KEY).remove(tab));
            }
        }
    }

    let mut restored: Vec<String> = Vec::new();
    for e in &entries {
        let item = e.get("item").cloned().unwrap_or(Value::Null);
        let key = if str_of(e, "kind") == "page" { "pages" } else { "boards" };
        let under = e.get("under").and_then(Value::as_array).cloned().unwrap_or_default();
        restored.extend(put_back(&mut doc, key, &item, rev, place(e), &under));
        for key in WITH {
            for i in e.get(key).and_then(Value::as_array).into_iter().flatten() {
                restored.extend(put_back(&mut doc, key, i, rev, None, &[]));
            }
        }
    }
    // an arrow comes back only when both of its ends are here; until then it waits with the missing one
    let here = ends(&doc);
    let joined = |a: &Value| ["from", "to"].iter().all(|k| here.iter().any(|id| id == str_of(a, k)));
    let waiting: Vec<Value> = list(&doc, "arrows").iter().filter(|a| !joined(a)).cloned().collect();
    list_mut(&mut doc, "arrows").retain(joined);
    for arrow in &waiting {
        restored.retain(|id| id != id_of(arrow));
        hold_arrow(&mut doc, arrow);
    }
    save::check_doc(&mut doc)?;

    c.rev = (rev - 1) as i32;
    touch(&mut c, &doc);
    write_doc(&c.id, &doc)?;
    let mut c = persist(session, &read, &c).await?;
    session.commit().await?;
    versions::auto_version(session, &mut c).await?;
    rows::reindex(session, &c).await?;

    let item = wanted.get("item").cloned().unwrap_or(Value::Null);
    let mut out = Map::new();
    out.insert("rev".into(), json!(c.rev));
    out.insert("kind".into(), json!(str_of(&wanted, "kind")));
    out.insert("item_id".into(), json!(id_of(&item)));
    out.insert("name".into(), json!(str_of(&item, "name")));
    out.insert("restored".into(), json!(restored));
    Ok(out)
}
