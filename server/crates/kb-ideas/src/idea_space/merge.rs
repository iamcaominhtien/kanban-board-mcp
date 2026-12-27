//! `services/idea_space.py`, lines 635-783: merging an idea into another, undoing a merge, and votes.

use chrono::Duration;
use kb_base::{pyjson, pytext, time};
use kb_db::Session;
use kb_db::entities::{idea_ticket, idea_vote};
use kb_db::sea_orm::{ActiveModelTrait, ActiveValue::Set, ModelTrait};
use kb_doctext::pystr::rstrip;
use serde_json::{Map, Value, json};

use super::stages::{close_advice, snapshot};
use super::{get, get_for_edit, get_or_raise, json_or, legacy_status_for_stage, now, save, write_body};
use crate::error::{Error, rule_error, value_error};
use crate::idea_tickets::{add_trail, reload};
use crate::model::Idea;

/// How long a merge can be undone (`MERGE_UNDO_MINUTES`).
pub const MERGE_UNDO_MINUTES: i64 = 10;

/// Merge an idea into another: its text and source are added to the target, the votes carry over, and the source is
/// archived as merged. The merge can be undone for `MERGE_UNDO_MINUTES`, also when others follow it into the same
/// target. Returns the target idea.
///
/// `from`: the stage the source was in when it was decided, or None to merge it from wherever it is now.
///
/// Fails with `IdeaRuleError`: `moved_since`, `merge_self`, `not_allowed` (the source is Building, or either idea is Shipped or
/// Archived). A Building idea can take another one in: its page stays open while the ticket is worked on.
pub async fn merge(
    session: &Session,
    source_id: &str,
    target_id: &str,
    from: Option<&str>,
    author: Option<&str>,
) -> Result<Idea, Error> {
    if source_id == target_id {
        return rule_error("merge_self", "An idea cannot be merged into itself");
    }
    // both rows, in id order, so two merges the other way round cannot wait for each other
    let mut ids = [source_id, target_id];
    ids.sort_unstable();
    for id in ids {
        session.read_for_edit::<idea_ticket::Entity, _>(id).await?;
    }
    let mut source = get_or_raise(session, source_id).await?;
    let mut target = get_or_raise(session, target_id).await?;
    super::stages::expect_stage(&source.row.stage, from)?;
    for (idea, takes) in [(&source, false), (&target, true)] {
        let stage = idea.row.stage.as_str();
        let open = super::OPEN_STAGES.contains(&stage) || (takes && stage == "building");
        if !open {
            return rule_error("not_allowed", format!("{} is {} and cannot be merged", idea.row.id, idea.row.stage));
        }
    }
    let now = now();
    let existing: Vec<&str> = target.vote_records.iter().map(|v| v.voter.as_str()).collect();
    let mut added: Vec<String> =
        source.vote_records.iter().filter(|v| !existing.contains(&v.voter.as_str())).map(|v| v.voter.clone()).collect();
    if let Some(author) = author.filter(|a| !a.is_empty()) {
        if !existing.contains(&author) && !added.iter().any(|a| a == author) {
            added.push(author.to_string());
        }
    }
    let source_snapshot = snapshot(&source.row);
    let mut undo = Map::new();
    undo.insert("source".into(), json!(source.row.id));
    undo.insert("source_snapshot".into(), Value::Object(source_snapshot.clone()));
    undo.insert("target_body".into(), json!(target.row.body));
    undo.insert("votes".into(), json!(added));
    // who came with this merge but had a vote here already: with several merges open, their vote may be an earlier one's
    let also: Vec<&str> = source
        .vote_records
        .iter()
        .map(|v| v.voter.as_str())
        .chain(author.filter(|a| !a.is_empty() && !source.vote_records.iter().any(|v| v.voter == *a)))
        .filter(|voter| !added.iter().any(|a| a == voter))
        .collect();
    if !also.is_empty() {
        undo.insert("votes_also".into(), json!(also));
    }
    undo.insert("at".into(), json!(now));
    let text = if source.row.body.is_empty() { &source.row.description } else { &source.row.body };
    let mut piece =
        rstrip(&format!("\n\n---\n**Merged from {}: {}**\n\n{}", source.row.id, source.row.title, text)).to_string();
    if !source.row.source_ref.is_empty() && source.row.source_ref != "{}" {
        let reference = json_or(&source.row.source_ref, json!({}));
        let quote = get(&reference, "quote");
        if pyjson::truthy(quote) {
            // the page of an idea made from a highlight already starts with it
            let quote = format!("> {}", pyjson::py_str(quote).replace('\n', "\n> "));
            if !piece.contains(&quote) {
                piece.push_str(&format!("\n\n{quote}"));
            }
        }
    }
    if let Some(line) = super::source::source_line(session, &source.row).await? {
        piece.push_str(&format!("\n\n{line}"));
    }
    let merged = pytext::strip(&format!("{}{piece}", target.row.body)).to_string();
    undo.insert("piece".into(), json!(pytext::strip(&piece)));
    let earlier = still_undoable(&target.row.merge_undo);
    if !earlier.is_empty() {
        undo.insert("earlier".into(), json!(earlier));
    }
    write_body(&mut target.row, merged, author);
    undo.insert("rev".into(), json!(target.row.body_rev));
    for voter in &added {
        let mut vote = idea_vote::new();
        vote.idea_id = Set(target.row.id.clone());
        vote.voter = Set(voter.clone());
        vote.created_at = Set(now.clone());
        vote.insert(session).await?;
    }
    target.row.merge_undo = super::dumps_map(&undo);
    let label = format!("Merged {} “{}” into this idea", source.row.id, source.row.title);
    let mut meta = Map::new();
    meta.insert("source".into(), json!(source.row.id));
    add_trail(&mut target.row, &label, &now, author, Some("merge"), Some(meta), false);
    save(session, &mut target).await?;

    source.row.stage = "archived".to_string();
    source.row.idea_status = "dropped".to_string();
    source.row.stage_changed_at = Some(now.clone());
    source.row.archive_reason = Some("already_exists".to_string());
    source.row.archive_note = Some(format!("Merged into {}", target.row.id));
    source.row.merged_into_id = Some(target.row.id.clone());
    source.row.merged_at = Some(now.clone());
    source.row.park_until = None;
    let label = format!("Merged into {} “{}”", target.row.id, target.row.title);
    let mut meta = Map::new();
    meta.insert("target".into(), json!(target.row.id));
    meta.insert("from".into(), source_snapshot["stage"].clone());
    add_trail(&mut source.row, &label, &now, author, Some("merge"), Some(meta), false);
    save(session, &mut source).await?;
    close_advice(session, &source.row.id, Some("merge")).await?;
    reload(session, &target.row.id).await
}

/// The merges into an idea that its `merge_undo` holds, newest first, each as one record without the ones before it.
fn records(merge_undo: &str) -> Vec<Value> {
    let mut newest = json_or(merge_undo, json!({}));
    if !pyjson::truthy(&newest) {
        return Vec::new();
    }
    let earlier = newest.as_object_mut().and_then(|record| record.remove("earlier"));
    let mut out = vec![newest];
    if let Some(Value::Array(earlier)) = earlier {
        out.extend(earlier);
    }
    out
}

/// `records` that are young enough to be undone. The target's whole text is kept with the newest merge only: an older
/// one is taken out of the text by its own piece.
fn still_undoable(merge_undo: &str) -> Vec<Value> {
    let mut out = records(merge_undo);
    out.retain(|record| merged_at(record).is_ok_and(|at| !is_expired(at)));
    for record in out.iter_mut().filter_map(Value::as_object_mut) {
        record.remove("target_body");
    }
    out
}

/// When a recorded merge was made.
fn merged_at(record: &Value) -> Result<chrono::DateTime<chrono::Utc>, Error> {
    let Some(text) = get(record, "at").as_str() else {
        return Err(Error::Other("KeyError: 'at'".to_string()));
    };
    match time::parse_iso(text) {
        None => value_error(format!("Invalid isoformat string: {}", pytext::repr(text))),
        Some(time::Parsed::Aware(at)) => Ok(at.with_timezone(&chrono::Utc)),
        Some(_) => Err(Error::Other("can't subtract offset-naive and offset-aware datetimes".to_string())),
    }
}

/// Whether a merge made at `at` is too old to undo.
fn is_expired(at: chrono::DateTime<chrono::Utc>) -> bool {
    kb_base::time::now() - at > Duration::minutes(MERGE_UNDO_MINUTES)
}

/// The characters of a page that say something, each with its byte offset. The page editor lays a text out again when it
/// saves (blank lines, line breaks, escapes, where bold starts, which sign a list or a line across uses), so what only
/// does that is left out: spaces, backslashes, `*`, `_`, a list sign at the start of
/// a line, a `---` line, the line under a table's head, and the second half of an address linked to itself.
fn said(text: &str) -> Vec<(usize, char)> {
    let mut out = Vec::new();
    let mut at = 0;
    for line in text.split_inclusive('\n') {
        let trimmed = line.trim();
        let across = trimmed.contains("--") && trimmed.bytes().all(|b| matches!(b, b'-' | b'|' | b':' | b' '));
        let indent = line.len() - line.trim_start().len();
        let listed = ["- ", "+ "].iter().any(|sign| line[indent..].starts_with(sign));
        let from = if across { line.len() } else { indent + usize::from(listed) };
        out.extend(
            line[from..]
                .char_indices()
                .filter(|(_, c)| !c.is_whitespace() && !matches!(c, '\\' | '*' | '_'))
                .map(|(i, c)| (at + from + i, c)),
        );
        at += line.len();
    }
    without_self_links(out)
}

/// `[https://a.com](https://a.com)`, which the editor makes of a bare address, as that address.
fn without_self_links(text: Vec<(usize, char)>) -> Vec<(usize, char)> {
    let mut out = Vec::with_capacity(text.len());
    let mut i = 0;
    while i < text.len() {
        let label = (text[i].1 == '[').then(|| text[i + 1..].iter().position(|(_, c)| *c == ']')).flatten();
        if let Some(n) = label.filter(|n| *n > 0) {
            let (from, to) = (i + 1, i + 1 + n);
            let target = text.get(to + 1..to + 3 + n);
            if target.is_some_and(|t| {
                t[0].1 == '('
                    && t[n + 1].1 == ')'
                    && t[1..=n].iter().map(|c| c.1).eq(text[from..to].iter().map(|c| c.1))
            }) {
                out.extend_from_slice(&text[from..to]);
                i = to + 3 + n;
                continue;
            }
        }
        out.push(text[i]);
        i += 1;
    }
    out
}

/// Where `wanted` stands in `have`, both as `said` gives them: the position of each place in `have`.
fn places(have: &[(usize, char)], wanted: &[(usize, char)]) -> Vec<usize> {
    if wanted.is_empty() {
        return Vec::new();
    }
    let same = |part: &[(usize, char)]| part.iter().map(|(_, c)| c).eq(wanted.iter().map(|(_, c)| c));
    have.windows(wanted.len()).enumerate().filter(|(_, part)| same(part)).map(|(at, _)| at).collect()
}

/// `body` without the `piece` a merge added to it, and the text that was taken out; None when the piece is not there as
/// it was written: the two are compared by what they say (`said`). The piece has to fill whole lines: words typed into
/// it or at the end of it make it another text. A copy inside one of the `others`, the pieces of the merges that stay,
/// is theirs.
fn without_piece(body: &str, piece: &str, others: &[&str]) -> Option<(String, String)> {
    let wanted = said(piece);
    let have = said(body);
    let theirs: Vec<_> = others
        .iter()
        .map(|other| said(other))
        .filter(|other| other.len() > wanted.len())
        .flat_map(|other| places(&have, &other).into_iter().map(move |at| at..at + other.len()))
        .collect();
    let at = places(&have, &wanted).into_iter().rfind(|at| !theirs.iter().any(|range| range.contains(at)))?;
    let start = body[..have[at].0].rfind('\n').map_or(0, |line| line + 1);
    let end = have[at + wanted.len() - 1].0;
    let end = body[end..].find('\n').map_or(body.len(), |line| end + line + 1);
    // nothing else is said on the first and the last line
    if have[..at].last().is_some_and(|(i, _)| *i >= start) || have.get(at + wanted.len()).is_some_and(|(i, _)| *i < end)
    {
        return None;
    }
    // the line across that the merge put above it goes with it
    let before = body[..start].trim_end();
    let before = before.strip_suffix("---").filter(|b| b.is_empty() || b.ends_with('\n')).unwrap_or(before).trim_end();
    let rest = body[end..].trim_start_matches(['\n', '\r']);
    let left = match (before.is_empty(), rest.trim().is_empty()) {
        (_, true) => before.to_string(),
        (true, false) => rest.to_string(),
        (false, false) => format!("{before}\n\n{rest}"),
    };
    Some((left, body[start..end].trim_end().to_string()))
}

/// Whether the text taken out is the `piece` as it was written, but for spaces, line breaks and escapes. When it is
/// not, what differs can be the page editor's layout or somebody's small edit (a `*` in a command).
fn is_as_written(taken: &str, piece: &str) -> bool {
    let bare = |text: &str| -> String { text.chars().filter(|c| !c.is_whitespace() && *c != '\\').collect() };
    bare(taken).trim_start_matches('-') == bare(piece).trim_start_matches('-')
}

/// Leaves a vote to another merge in `records` that brought the same voter, which then takes it back when it is undone.
/// False when no other merge brought them.
fn hand_over_vote(records: &mut [Value], voter: &str) -> bool {
    for record in records.iter_mut().filter_map(Value::as_object_mut) {
        let Some(Value::Array(also)) = record.get_mut("votes_also") else { continue };
        let Some(at) = also.iter().position(|v| v.as_str() == Some(voter)) else { continue };
        let vote = also.remove(at);
        if let Some(Value::Array(votes)) = record.get_mut("votes") {
            votes.push(vote);
        }
        return true;
    }
    false
}

/// Undo a merge into `target_id`, within `MERGE_UNDO_MINUTES` of it: the last one, or the one of `source_id` when it is
/// given. What was written in the target since stays: only the text the merge added is taken out, and when somebody has
/// changed that text it stays too. A source that was brought back by hand in the meantime keeps its stage.
///
/// Fails with `IdeaRuleError`: `nothing_to_undo` or `undo_expired`. Nothing is changed when it fails.
pub async fn undo_merge(
    session: &Session,
    target_id: &str,
    source_id: Option<&str>,
    author: Option<&str>,
) -> Result<Idea, Error> {
    let find = |merge_undo: &str| {
        let records = records(merge_undo);
        let at = records.iter().position(|r| source_id.is_none_or(|id| get(r, "source").as_str() == Some(id)))?;
        Some((records, at))
    };
    // both rows, in id order like `merge`, so a merge and an undo on one pair cannot wait for each other
    let seen = get_or_raise(session, target_id).await?;
    let mut ids = vec![target_id.to_string()];
    ids.extend(find(&seen.row.merge_undo).and_then(|(all, at)| get(&all[at], "source").as_str().map(str::to_string)));
    ids.sort_unstable();
    for id in &ids {
        session.read_for_edit::<idea_ticket::Entity, _>(id.as_str()).await?;
    }
    let mut target = get_for_edit(session, target_id).await?;
    let Some((mut records, position)) = find(&target.row.merge_undo) else {
        return rule_error("nothing_to_undo", "There is no merge to undo");
    };
    let undo = records.remove(position);
    if is_expired(merged_at(&undo)?) {
        return rule_error(
            "undo_expired",
            format!("A merge can be undone for {MERGE_UNDO_MINUTES} minutes; after that, split it by hand"),
        );
    }
    let now = now();
    let key = |name: &str| -> Result<&Value, Error> {
        undo.get(name).ok_or_else(|| Error::Other(format!("KeyError: '{name}'")))
    };
    let source_id = key("source")?.as_str().unwrap_or("").to_string();
    let snap = key("source_snapshot")?;
    let Some(stage) = get(snap, "stage").as_str() else {
        return Err(Error::Other("KeyError: 'stage'".to_string()));
    };
    // read before anything is written: with the source gone, the target holds the only copy of its text
    let mut source = get_for_edit(session, &source_id).await?;

    let as_merged = undo.get("rev").and_then(Value::as_i64) == Some(i64::from(target.row.body_rev));
    let piece = get(&undo, "piece").as_str().unwrap_or("");
    let restored = match get(&undo, "target_body").as_str().filter(|_| as_merged) {
        Some(body) => Some((body.to_string(), None)),
        None => {
            let others: Vec<&str> = records.iter().filter_map(|record| get(record, "piece").as_str()).collect();
            without_piece(&target.row.body, piece, &others)
                .map(|(body, taken)| (body, (!is_as_written(&taken, piece)).then_some(taken)))
        }
    };
    // by what it says: the page editor writes the heading of the merged text again too
    let heading = said(&format!("Merged from {source_id}:"));
    let stays = restored.is_none() && !places(&said(&target.row.body), &heading).is_empty();
    if let Some((body, taken)) = restored {
        if let Some(taken) = taken {
            super::record_set_aside(&mut target.row, &taken, &now, author);
        }
        write_body(&mut target.row, body, author);
    }
    let voters: Vec<&str> =
        key("votes")?.as_array().map(|v| v.iter().filter_map(Value::as_str).collect()).unwrap_or_default();
    for vote in target.vote_records.clone() {
        if voters.contains(&vote.voter.as_str()) && !hand_over_vote(&mut records, &vote.voter) {
            vote.delete(session).await?;
        }
    }
    target.row.merge_undo = joined(records);
    let mut label = format!("Undid the merge of {source_id}");
    if stays {
        label.push_str("; its text was changed here, so it stays");
    }
    let mut meta = Map::new();
    meta.insert("source".into(), json!(source_id));
    meta.insert("undo".into(), json!(true));
    add_trail(&mut target.row, &label, &now, author, Some("merge"), Some(meta), false);
    save(session, &mut target).await?;

    let still_merged = source.row.stage == "archived" && source.row.merged_into_id.as_deref() == Some(target_id);
    if still_merged {
        source.row.stage = stage.to_string();
        source.row.idea_status = match get(snap, "idea_status").as_str().filter(|s| !s.is_empty()) {
            Some(status) => status.to_string(),
            None => legacy_status_for_stage(stage)?.to_string(),
        };
        let text = |name: &str| get(snap, name).as_str().map(str::to_string);
        source.row.park_until = text("park_until");
        source.row.archive_reason = text("archive_reason");
        source.row.archive_note = text("archive_note");
        // back where it was: in the Inbox it stands at its old place, not among what came in today
        source.row.stage_changed_at = text("stage_changed_at").or_else(|| Some(now.clone()));
    }
    source.row.merged_into_id = None;
    source.row.merged_at = None;
    let label = format!("Merge into {} undone", target.row.id);
    let mut meta = Map::new();
    meta.insert("target".into(), json!(target.row.id));
    meta.insert("undo".into(), json!(true));
    add_trail(&mut source.row, &label, &now, author, Some("merge"), Some(meta), false);
    save(session, &mut source).await?;
    reload(session, &target.row.id).await
}

/// Add or remove one person's "I want this" (one per person per idea).
pub async fn vote(session: &Session, idea_id: &str, voter: &str, on: bool) -> Result<Idea, Error> {
    let voter = pytext::strip(voter);
    if voter.is_empty() {
        return value_error("voter cannot be empty");
    }
    let mut idea = get_for_edit(session, idea_id).await?;
    // one person is one voter, however their name was typed
    let have = idea.vote_records.iter().find(|v| v.voter.to_lowercase() == voter.to_lowercase()).cloned();
    if on && have.is_none() {
        let mut row = idea_vote::new();
        row.idea_id = Set(idea.row.id.clone());
        row.voter = Set(voter.to_string());
        row.insert(session).await?;
        add_trail(&mut idea.row, &format!("{voter} wants this"), &now(), Some(voter), Some("vote"), None, false);
    } else if let (false, Some(have)) = (on, have) {
        have.delete(session).await?;
        add_trail(
            &mut idea.row,
            &format!("{voter} no longer wants this"),
            &now(),
            Some(voter),
            Some("vote"),
            None,
            false,
        );
    } else {
        return Ok(idea);
    }
    forget_vote(&mut idea.row, voter);
    save(session, &mut idea).await
}

/// Takes a voter out of the merges that can still be undone: they have voted or unvoted here themselves since, and an
/// undo leaves that alone.
fn forget_vote(row: &mut idea_ticket::Model, voter: &str) {
    let mut all = records(&row.merge_undo);
    let mut found = false;
    for record in all.iter_mut().filter_map(Value::as_object_mut) {
        for key in ["votes", "votes_also"] {
            if let Some(Value::Array(voters)) = record.get_mut(key) {
                let before = voters.len();
                voters.retain(|v| v.as_str() != Some(voter));
                found |= voters.len() != before;
            }
        }
    }
    if found {
        row.merge_undo = joined(all);
    }
}

/// `records` back as one stored `merge_undo`.
fn joined(mut records: Vec<Value>) -> String {
    if records.is_empty() {
        return "{}".to_string();
    }
    let mut newest = records.remove(0).as_object().cloned().unwrap_or_default();
    if !records.is_empty() {
        newest.insert("earlier".into(), json!(records));
    }
    super::dumps_map(&newest)
}

#[cfg(test)]
mod tests {
    use super::is_as_written;

    fn without_piece(body: &str, piece: &str) -> Option<String> {
        super::without_piece(body, piece, &[]).map(|(left, _)| left)
    }

    const PIECE: &str = "---\n**Merged from IDEA-2: snake_case “ghi chú”**\n\none\ntwo\n\nSource: added by An";

    #[test]
    fn only_the_merged_piece_is_taken_out() {
        let page = format!("mine\n\n{PIECE}\n\nwritten after");
        assert_eq!(without_piece(&page, PIECE).as_deref(), Some("mine\n\nwritten after"));
        assert_eq!(without_piece(PIECE, PIECE).as_deref(), Some(""));
        assert_eq!(without_piece(&format!("{PIECE}\n\n    code"), PIECE).as_deref(), Some("    code"));
    }

    #[test]
    fn the_layout_of_the_editor_does_not_hide_the_piece() {
        let saved =
            "mine, longer\n\n---\n\n**Merged from IDEA-2: snake\\_case “ghi chú”**\n\none two\n\nSource: added by An\n";
        assert_eq!(without_piece(saved, PIECE).as_deref(), Some("mine, longer"));
        let list = "---\n**Merged from IDEA-2: List**\n\n* one\n* two";
        let address = "---\n**Merged**\n\nhttps://a.com/x_y\n\n|a|b|\n|---|:-:|\n|1|2|";
        let saved =
            "---\n\n**Merged**\n\n[https://a.com/x\\_y](https://a.com/x_y)\n\n| a | b |\n| --- | :---: |\n| 1 | 2 |";
        assert_eq!(without_piece(saved, address).as_deref(), Some(""));
        let saved = "mine\n\n- one\n\n---\n\n**Merged from** IDEA-2**: List**\n\n- one\n- two\n\n- three";
        assert_eq!(without_piece(saved, list).as_deref(), Some("mine\n\n- one\n\n- three"));
    }

    #[test]
    fn a_piece_somebody_wrote_in_stays() {
        for page in [
            format!("mine\n\n{PIECE} and me"),
            PIECE.replace("---\n", "mine "),
            PIECE.replace("two", "two and a half"),
            PIECE.replace("two", "-two"),
            "mine".to_string(),
        ] {
            assert_eq!(without_piece(&page, PIECE), None, "{page}");
        }
        assert_eq!(without_piece("mine", ""), None);
    }

    #[test]
    fn a_copy_inside_another_merge_is_left_to_it() {
        let other = format!("---\n**Merged from IDEA-3: Three**\n\nfirst\n\n{PIECE}");
        let page = format!("mine\n\n{PIECE}\n\n{other}");
        let (left, taken) = super::without_piece(&page, PIECE, &[&other]).expect("its own copy");
        assert_eq!((left, taken), (format!("mine\n\n{other}"), PIECE.trim_start_matches("---\n").to_string()));
        assert_eq!(super::without_piece(&other, PIECE, &[&other]), None);
    }

    #[test]
    fn a_small_edit_is_told_from_the_text_as_it_was_written() {
        assert!(is_as_written(&PIECE.replace("one\ntwo", "one two").replace("e_c", "e\\_c"), PIECE));
        assert!(!is_as_written("run rm .log and 53", "run rm *.log and 5*3"));
    }
}
