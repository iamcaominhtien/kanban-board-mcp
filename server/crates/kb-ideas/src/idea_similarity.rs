//! `services/idea_similarity.py`: duplicate and related-work search for ideas: a plain local similarity search, no
//! model, works offline.
//!
//! Texts are cut into lowercase words, common words are dropped, and each candidate is scored against the query with
//! TF-IDF cosine similarity over all candidates, so words that appear everywhere count for little. The scores are
//! what Python computes bit for bit: the sums are `sum()` of Python 3.12 (Neumaier's compensated sum) and the words
//! are cut with Python's `\w`.

use std::collections::{HashMap, HashSet};

use kb_db::Session;
use kb_db::entities::{docs_page, docs_version, idea_ticket, ticket};
use kb_db::sea_orm::{ColumnTrait, EntityTrait, QueryFilter, QueryOrder, Select};
use kb_doctext::pystr::is_word;
use serde_json::{Map, Value, json};

use crate::error::Error;
use crate::model::{Idea, idea_readiness, load_many};

/// Score from which two ideas are called a possible duplicate: Triage shows the card, and its rows the "Similar" chip.
pub const DUPLICATE_SCORE: f64 = 0.4;

/// The words that carry no meaning (`_STOP`).
const STOP: &str = "the and for are but not you all can her was one our out has have had this that with from they will \
would there their what about which when your how why who its into than then them been were being \
should could may might must also just like more most some such only over very";

/// The lowest score of a Doc whose title is in the text.
pub const NAMED_SCORE: f64 = 0.5;

/// Whether `text` says `title` as whole words, both in lower case. "log" is not in "dialog"; scripts written without
/// spaces (CJK) have no word borders to look at.
fn says(text: &str, title: &str) -> bool {
    let joined = |a: Option<char>, b: Option<char>| matches!((a, b), (Some(a), Some(b)) if letter_of_word(a) && letter_of_word(b));
    text.match_indices(title).any(|(at, _)| {
        !joined(text[..at].chars().next_back(), title.chars().next())
            && !joined(title.chars().next_back(), text[at + title.len()..].chars().next())
    })
}

/// A letter or digit of a script that puts spaces between words.
fn letter_of_word(c: char) -> bool {
    c.is_alphanumeric() && !matches!(c, '\u{2e80}'..='\u{d7ff}' | '\u{f900}'..='\u{faff}' | '\u{20000}'..='\u{3ffff}')
}

/// Lowest score worth showing (`MIN_SCORE`).
pub const MIN_SCORE: f64 = 0.2;

/// The words of a text that carry meaning: lowercase, at least 3 letters, no common words.
pub fn words(text: &str) -> Vec<String> {
    let lower = kb_base::kept::page_words(text).to_lowercase();
    let mut out = Vec::new();
    let mut run = String::new();
    let flush = |run: &mut String, out: &mut Vec<String>| {
        // `[^\W_]{3,}`: a run of letters and digits of at least three characters
        if run.chars().count() >= 3 && !STOP.split_whitespace().any(|stop| stop == run.as_str()) {
            out.push(std::mem::take(run));
        } else {
            run.clear();
        }
    };
    for c in lower.chars() {
        if is_word(c) && c != '_' {
            run.push(c);
        } else {
            flush(&mut run, &mut out);
        }
    }
    flush(&mut run, &mut out);
    out
}

/// `sum(values)` of floats in Python 3.12: Neumaier's improved Kahan-Babuska summation.
fn py_sum(values: impl IntoIterator<Item = f64>) -> f64 {
    let mut total = 0.0_f64;
    let mut compensation = 0.0_f64;
    for x in values {
        let t = total + x;
        if total.abs() >= x.abs() {
            compensation += (total - t) + x;
        } else {
            compensation += (x - t) + total;
        }
        total = t;
    }
    if compensation != 0.0 && compensation.is_finite() {
        total += compensation;
    }
    total
}

/// A term vector: the words in the order they first appear (a Python dict's order), with their weights.
struct Vector {
    order: Vec<String>,
    weights: HashMap<String, f64>,
}

/// `_vector(tokens, idf)`.
fn vector(tokens: &[String], idf: &HashMap<String, f64>) -> Vector {
    let mut order: Vec<String> = Vec::new();
    let mut counts: HashMap<&str, u64> = HashMap::new();
    for token in tokens {
        let n = counts.entry(token.as_str()).or_insert(0);
        if *n == 0 {
            order.push(token.clone());
        }
        *n += 1;
    }
    let weights = order
        .iter()
        .map(|w| {
            let c = counts[w.as_str()];
            (w.clone(), (1.0 + (c as f64).ln()) * idf.get(w).copied().unwrap_or(1.0))
        })
        .collect();
    Vector { order, weights }
}

/// `_cosine(a, b)`.
fn cosine(a: &Vector, b: &Vector) -> f64 {
    if a.order.is_empty() || b.order.is_empty() {
        return 0.0;
    }
    let dot = py_sum(a.order.iter().map(|w| a.weights[w] * b.weights.get(w).copied().unwrap_or(0.0)));
    let na = py_sum(a.order.iter().map(|w| a.weights[w] * a.weights[w])).sqrt();
    let nb = py_sum(b.order.iter().map(|w| b.weights[w] * b.weights[w])).sqrt();
    if na != 0.0 && nb != 0.0 { dot / (na * nb) } else { 0.0 }
}

/// `round(value, 2)`: the float nearest to the value rounded half to even on its exact decimal expansion.
pub fn round2(value: f64) -> f64 {
    format!("{value:.2}").parse().unwrap_or(value)
}

/// A candidate of `rank`: the text to score, and what the result carries besides its score.
#[derive(Debug, Clone)]
pub struct Candidate {
    /// The text that is scored (`candidate["text"]`).
    pub text: String,
    /// The other keys of the candidate dict, in order.
    pub fields: Map<String, Value>,
}

/// The cosine score of every candidate against the query, unrounded and unfiltered, in the order of `candidates`.
pub fn scores(query: &str, candidates: &[Candidate]) -> Vec<f64> {
    let docs: Vec<Vec<String>> = candidates.iter().map(|c| words(&c.text)).collect();
    let q_tokens = words(query);
    let n = docs.len() + 1;
    let mut df: HashMap<&str, u64> = HashMap::new();
    for tokens in std::iter::once(&q_tokens).chain(docs.iter()) {
        let unique: HashSet<&str> = tokens.iter().map(String::as_str).collect();
        for w in unique {
            *df.entry(w).or_insert(0) += 1;
        }
    }
    let idf: HashMap<String, f64> =
        df.iter().map(|(w, c)| ((*w).to_string(), (1.0 + n as f64 / *c as f64).ln())).collect();
    let qv = vector(&q_tokens, &idf);
    docs.iter().map(|tokens| cosine(&qv, &vector(tokens, &idf))).collect()
}

/// Score `candidates` against `query`; best first, without those below `min_score`.
///
/// Each result is the candidate's fields plus `score` (0 to 1, rounded to 2 places).
pub fn rank(query: &str, candidates: &[Candidate], min_score: f64) -> Vec<Map<String, Value>> {
    let mut out: Vec<(f64, Map<String, Value>)> = Vec::new();
    for (cand, score) in candidates.iter().zip(scores(query, candidates)) {
        if score >= min_score {
            let mut item = cand.fields.clone();
            let rounded = round2(score);
            item.insert("score".into(), json!(rounded));
            out.push((rounded, item));
        }
    }
    // `sorted(out, key=lambda i: -i["score"])`: stable, best first
    out.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    out.into_iter().map(|(_, item)| item).collect()
}

/// `select(Ticket)`, in the order SQLite gives a scan (the other engines, creation order).
fn select_tickets(session: &Session) -> Select<ticket::Entity> {
    let stmt = ticket::Entity::find();
    if session.dialect() == "sqlite" {
        stmt
    } else {
        stmt.order_by_asc(ticket::Column::CreatedAt).order_by_asc(ticket::Column::Id)
    }
}

/// The text of an idea's page: its body, or the description of an idea that has no body yet.
fn page_text(idea: &Idea) -> &str {
    if idea.row.body.is_empty() { &idea.row.description } else { &idea.row.body }
}

/// The text an idea is found by: the title (twice, so it weighs more), the page and the assumptions.
fn searched_text(idea: &Idea) -> String {
    let assumptions: Vec<&str> = idea.assumptions().map(|a| a.text.as_str()).collect();
    format!("{} {} {} {}", idea.row.title, idea.row.title, page_text(idea), assumptions.join(" "))
}

/// Whether an idea lives on in another one, so it is no match of its own.
fn is_merged(idea: &Idea) -> bool {
    idea.row.merged_into_id.as_deref().is_some_and(|m| !m.is_empty())
}

/// An idea of the search index: its id and the words it is found by.
type Indexed = (String, Vec<String>);

/// For each of `queries` that scores `DUPLICATE_SCORE` or more against an entry of `all` other than itself: its id and
/// the id of the entry it looks most like. `among` keeps the entries it may be paired with (None: any).
///
/// The score is `scores` over the ideas alone, except that word weights are counted once for all queries, so an entry
/// counts its own text too; that only moves the weight of words that no query has. One pass over the shared words
/// instead of one over every text keeps a full Inbox fast.
fn best_duplicates(queries: &[Indexed], all: &[Indexed], among: Option<&HashSet<String>>) -> Vec<(String, String)> {
    let n = all.len() as f64;
    let mut df: HashMap<&str, usize> = HashMap::new();
    for (_, tokens) in all {
        for w in tokens.iter().map(String::as_str).collect::<HashSet<_>>() {
            *df.entry(w).or_insert(0) += 1;
        }
    }
    // a text as unit vector: the cosine is the sum over the words two texts share
    let unit = |tokens: &[String]| -> Vec<(String, f64)> {
        let mut counts: HashMap<&str, u64> = HashMap::new();
        for w in tokens {
            *counts.entry(w.as_str()).or_insert(0) += 1;
        }
        let mut weights: Vec<(String, f64)> = counts
            .into_iter()
            .map(|(w, c)| {
                let idf = (1.0 + n / df.get(w).copied().unwrap_or(1) as f64).ln();
                (w.to_string(), (1.0 + (c as f64).ln()) * idf)
            })
            .collect();
        let norm = weights.iter().map(|(_, x)| x * x).sum::<f64>().sqrt();
        weights.iter_mut().for_each(|(_, x)| *x /= norm);
        weights
    };
    let mut holders: HashMap<String, Vec<(usize, f64)>> = HashMap::new();
    for (i, (_, tokens)) in all.iter().enumerate() {
        for (w, x) in unit(tokens) {
            holders.entry(w).or_default().push((i, x));
        }
    }
    let best = |(id, tokens): &Indexed| {
        let mut scores = vec![0.0_f64; all.len()];
        for (w, x) in unit(tokens) {
            for (i, y) in holders.get(&w).into_iter().flatten() {
                scores[*i] += x * y;
            }
        }
        scores
            .iter()
            .zip(all)
            .filter(|(score, (other, _))| {
                other != id && round2(**score) >= DUPLICATE_SCORE && among.is_none_or(|ids| ids.contains(other))
            })
            .max_by(|(a, _), (b, _)| a.total_cmp(b))
            .map(|(_, (other, _))| (id.clone(), other.clone()))
    };
    queries.iter().filter_map(best).collect()
}

/// The ids of those of `ideas` that look like another idea of any project, at `DUPLICATE_SCORE` or above: the rows
/// that Triage marks "Similar".
pub async fn ideas_with_a_duplicate(session: &Session, ideas: &[Idea]) -> Result<HashSet<String>, Error> {
    Ok(duplicates_of(session, ideas, None).await?.into_iter().map(|(id, _)| id).collect())
}

/// The pairs among `ideas` that look the same, by the measure of Triage's "Similar": each idea with the one it looks
/// most like, every pair once.
pub async fn pairs_that_look_the_same(session: &Session, ideas: &[Idea]) -> Result<Vec<(String, String)>, Error> {
    let among = ideas.iter().map(|idea| idea.row.id.clone()).collect();
    let mut seen = HashSet::new();
    let mut pairs = duplicates_of(session, ideas, Some(among)).await?;
    pairs.retain(|(a, b)| seen.insert(if a < b { (a.clone(), b.clone()) } else { (b.clone(), a.clone()) }));
    Ok(pairs)
}

/// `best_duplicates` of `ideas` over every idea of the board.
async fn duplicates_of(
    session: &Session,
    ideas: &[Idea],
    among: Option<HashSet<String>>,
) -> Result<Vec<(String, String)>, Error> {
    if ideas.is_empty() {
        return Ok(Vec::new());
    }
    let rows = crate::idea_tickets::select_ideas(session).all(session).await?;
    let all: Vec<(String, String)> = load_many(session, rows)
        .await?
        .iter()
        .filter(|other| !is_merged(other))
        .map(|other| (other.row.id.clone(), searched_text(other)))
        .collect();
    let queries: Vec<(String, String)> =
        ideas.iter().map(|idea| (idea.row.id.clone(), format!("{} {}", idea.row.title, page_text(idea)))).collect();
    let cut = |texts: Vec<(String, String)>| -> Vec<Indexed> {
        texts.into_iter().map(|(id, text)| (id, words(&text))).collect()
    };
    let found = tokio::task::spawn_blocking(move || best_duplicates(&cut(queries), &cut(all), among.as_ref()));
    found.await.map_err(|e| Error::Other(e.to_string()))
}

/// Ideas, tickets and Docs that look like `text`.
///
/// `exclude_idea_id`: an idea to leave out (the one being looked at). `project_id`: look at this project's tickets
/// and Docs (ideas are searched in every project). `kinds`: which of "idea", "ticket" and "doc" to search. `limit`:
/// how many results to return. `min_score`: lowest score (0 to 1) worth showing. Returns `[{kind, id, title, score,
/// stage? (ideas), status? (tickets), project_id}]` best first. An idea also carries `votes`, `assumptions_total` and
/// `assumptions_tested` (validated or disproved), and an archived one `archive_reason` and `archive_note`.
pub async fn find_similar(
    session: &Session,
    text: &str,
    exclude_idea_id: Option<&str>,
    project_id: Option<&str>,
    kinds: &[&str],
    limit: usize,
    min_score: f64,
) -> Result<Vec<Map<String, Value>>, Error> {
    if words(text).is_empty() {
        return Ok(Vec::new());
    }
    let project_id = project_id.filter(|p| !p.is_empty());
    let mut candidates: Vec<Candidate> = Vec::new();
    if kinds.contains(&"idea") {
        let rows = crate::idea_tickets::select_ideas(session).all(session).await?;
        for idea in load_many(session, rows).await? {
            if Some(idea.row.id.as_str()) == exclude_idea_id || is_merged(&idea) {
                continue;
            }
            let readiness = idea_readiness(idea.assumptions());
            let tested = |state: &str| readiness[state].as_u64().unwrap_or(0);
            let mut fields = Map::new();
            fields.insert("kind".into(), json!("idea"));
            fields.insert("id".into(), json!(idea.row.id));
            fields.insert("title".into(), json!(idea.row.title));
            fields.insert("stage".into(), json!(idea.row.stage));
            fields.insert("project_id".into(), json!(idea.row.project_id));
            fields.insert("votes".into(), json!(idea.vote_records.len()));
            fields.insert("assumptions_total".into(), readiness["total"].clone());
            fields.insert("assumptions_tested".into(), json!(tested("validated") + tested("disproved")));
            if idea.row.stage == "archived" {
                fields.insert("archive_reason".into(), json!(idea.row.archive_reason));
                fields.insert("archive_note".into(), json!(idea.row.archive_note));
            }
            candidates.push(Candidate { text: searched_text(&idea), fields });
        }
    }
    if kinds.contains(&"ticket") {
        let mut stmt = select_tickets(session);
        if let Some(project_id) = project_id {
            stmt = stmt.filter(ticket::Column::ProjectId.eq(project_id));
        }
        for t in stmt.all(session).await? {
            let mut fields = Map::new();
            fields.insert("kind".into(), json!("ticket"));
            fields.insert("id".into(), json!(t.id));
            fields.insert("title".into(), json!(t.title));
            fields.insert("status".into(), json!(t.status));
            fields.insert("project_id".into(), json!(t.project_id));
            candidates.push(Candidate { text: format!("{} {} {}", t.title, t.title, t.description), fields });
        }
    }
    if kinds.contains(&"doc") {
        let mut pstmt = docs_page::Entity::find().filter(docs_page::Column::DeletedAt.is_null());
        if session.dialect() != "sqlite" {
            pstmt = pstmt.order_by_asc(docs_page::Column::CreatedAt).order_by_asc(docs_page::Column::Id);
        }
        if let Some(project_id) = project_id {
            pstmt = pstmt.filter(docs_page::Column::ProjectId.eq(project_id));
        }
        for page in pstmt.all(session).await? {
            let version = docs_version::Entity::find()
                .filter(docs_version::Column::PageId.eq(page.id.as_str()))
                .filter(docs_version::Column::Version.eq(page.version))
                .one(session)
                .await?;
            let mut fields = Map::new();
            fields.insert("kind".into(), json!("doc"));
            fields.insert("id".into(), json!(page.id));
            fields.insert("title".into(), json!(page.title));
            fields.insert("project_id".into(), json!(page.project_id));
            let markdown = version.map(|v| v.markdown).unwrap_or_default();
            candidates.push(Candidate { text: format!("{} {} {}", page.title, page.title, markdown), fields });
        }
    }
    let lower = text.to_lowercase();
    // a text that says a Doc's title is about that Doc, however long the Doc is
    let is_named = |item: &Map<String, Value>| {
        let title = item.get("title").and_then(Value::as_str).unwrap_or("").trim().to_lowercase();
        item.get("kind").and_then(Value::as_str) == Some("doc") && !words(&title).is_empty() && says(&lower, &title)
    };
    let score = |item: &Map<String, Value>| item.get("score").and_then(Value::as_f64).unwrap_or(0.0);
    let mut ranked = rank(text, &candidates, 0.0);
    for item in &mut ranked {
        if is_named(item) && score(item) < NAMED_SCORE {
            item.insert("score".into(), json!(NAMED_SCORE));
        }
    }
    ranked.retain(|item| score(item) >= min_score);
    ranked.sort_by(|a, b| score(b).total_cmp(&score(a)));
    ranked.truncate(limit);
    Ok(ranked)
}

/// Tags worth suggesting: the ones most used by the ideas and tickets that look like `text`.
pub async fn suggest_tags(session: &Session, text: &str, exclude_idea_id: Option<&str>) -> Result<Vec<String>, Error> {
    let similar = find_similar(session, text, exclude_idea_id, None, &["idea", "ticket"], 8, 0.15).await?;
    // a Counter keeps the order tags were first counted in
    let mut counts: Vec<(String, u64)> = Vec::new();
    for item in similar {
        let id = item.get("id").and_then(Value::as_str).unwrap_or("");
        let raw = if item.get("kind").and_then(Value::as_str) == Some("idea") {
            idea_ticket::Entity::find_by_id(id).one(session).await?.map(|row| row.tags)
        } else {
            ticket::Entity::find_by_id(id).one(session).await?.map(|row| row.tags)
        };
        // `json.loads(row.tags) if row and row.tags else []`, `[]` for JSON that does not parse; a value that is not
        // iterable (`null`) is a `TypeError`
        let tags: Vec<Value> = match raw.as_deref().filter(|t| !t.is_empty()) {
            None => Vec::new(),
            Some(text) if serde_json::from_str::<Value>(text).is_err() => Vec::new(),
            Some(text) => crate::idea_tickets::iterate_json(text)?,
        };
        for tag in tags {
            let tag = kb_base::pyjson::py_str(&tag);
            if tag == "idea-test" {
                continue;
            }
            match counts.iter_mut().find(|(name, _)| *name == tag) {
                Some((_, n)) => *n += 1,
                None => counts.push((tag, 1)),
            }
        }
    }
    counts.sort_by_key(|entry| std::cmp::Reverse(entry.1));
    Ok(counts.into_iter().take(5).map(|(tag, _)| tag).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_title_is_said_only_as_whole_words() {
        assert!(says("what the ai limits say", "ai limits"));
        assert!(says("read the api.", "api"));
        assert!(says("dialog and log", "log"));
        assert!(says("今月の費用を見る", "費用"));
        assert!(!says("rework the dialog buttons", "log"));
        assert!(!says("faster rapid capital import", "api"));
        assert!(!says("các bảng giá", "các bả"));
    }

    #[test]
    fn the_marker_agrees_with_the_search_and_stays_fast_with_many_ideas() {
        let topics = ["offline sync", "dark theme", "voice notes", "export board", "billing seats"];
        let idea = |i: usize| {
            let filler: Vec<String> = (0..200).map(|w| format!("word{}", (i * 31 + w * 7) % 900)).collect();
            let own = if i < 10 { topics[i % 5].repeat(3) } else { String::new() };
            (format!("IDEA-{i}"), words(&format!("{} {own} {}", topics[i % 5], filler.join(" "))))
        };
        let all: Vec<Indexed> = (0..300).map(idea).collect();
        let started = std::time::Instant::now();
        let marked: HashSet<String> = best_duplicates(&all, &all, None).into_iter().map(|(id, _)| id).collect();
        assert!(started.elapsed().as_secs() < 10, "300 ideas took {:?}", started.elapsed());
        for (id, tokens) in all.iter().step_by(60) {
            let others: Vec<Candidate> = all
                .iter()
                .filter(|(other, _)| other != id)
                .map(|(_, w)| Candidate { text: w.join(" "), fields: Map::new() })
                .collect();
            let found = scores(&tokens.join(" "), &others).into_iter().any(|x| round2(x) >= DUPLICATE_SCORE);
            assert_eq!(marked.contains(id), found, "{id}");
        }
    }
}
