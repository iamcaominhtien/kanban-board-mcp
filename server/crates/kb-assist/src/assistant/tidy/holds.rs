//! Whether a change that waits for a Yes still holds: what it was suggested for is still so, and what it says can be
//! read today. The page, the chat, the note's count and the Yes all ask [`judge`], so none of them shows or makes a
//! change for words that are no longer true.

use std::collections::{HashMap, HashSet};

use chrono::{DateTime, Local, Utc};
use kb_ai::store::loads;
use kb_base::{pyjson, time};
use kb_db::entities::{ai_insight, board_action, ticket};
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter};
use kb_db::{Session, database};
use serde_json::{Value, json};

use super::board::{self, Board, when};
use super::may::Kind;
use super::plan::{self, Candidate, Found};
use super::{change_of, state};
use crate::assistant::round::rules::{self, BOARD_AI};
use crate::assistant::round::{self, config, store};

/// The facts of a ticket an AI's sentence can speak of, as the history of the ticket names them: what the AI reads.
const SPOKEN_OF: [&str; 12] = [
    "title",
    "description",
    "status",
    "priority",
    "due_date",
    "start_date",
    "assignee",
    "tags",
    "link",
    "blocks",
    "blocked_by",
    CRITERION,
];
/// The history's name of a criterion; only one that came or went counts, not one that was ticked.
const CRITERION: &str = "acceptance_criterion";
/// The same for the second ticket of a link or a duplicate, of which only what it is and where it stands counts.
const SPOKEN_OF_OTHER: [&str; 3] = ["title", "description", "status"];
/// The words that are true only on the day they were written.
const DAY_WORDS: [&str; 4] = ["today", "tonight", "tomorrow", "yesterday"];

/// One waiting row, and the same row as it reads today; `None` when it no longer holds.
pub type Judged = (board_action::Model, Option<board_action::Model>);

/// What the rules would suggest for the project now. Read only when a rule's row waits.
async fn by_rules_now(session: &Session, board: &Board, project_id: &str) -> Result<Vec<Candidate>, DbErr> {
    let cfg = config::load(session, project_id).await?;
    let facts = rules::load(session, project_id).await?;
    let (facts, _, mut found) = round::find_now(facts, cfg).await?;
    // a round suggests nothing for a finding somebody dismissed or put off
    let aside = set_aside(session, project_id).await?;
    found.retain(|f| !aside.contains(&(f.kind.to_string(), f.subject.clone())));
    found.sort_by(|a, b| b.score.total_cmp(&a.score));
    let found: Vec<Found<'_>> = found
        .iter()
        .map(|f| Found { kind: f.kind, ticket_id: f.ticket_id.as_deref(), id: None, detail: &f.detail, score: f.score })
        .collect();
    Ok(plan::from_rules(board, &facts, &found))
}

/// The kind and subject of each finding that is dismissed, or still asleep.
async fn set_aside(session: &Session, project_id: &str) -> Result<HashSet<(String, String)>, DbErr> {
    let rows = ai_insight::Entity::find()
        .filter(ai_insight::Column::ProjectId.eq(project_id))
        .filter(ai_insight::Column::State.is_in(["dismissed", "snoozed"]))
        .all(session)
        .await?;
    let now = time::now().with_timezone(&Utc);
    let asleep = |row: &ai_insight::Model| when(row.snoozed_until.as_deref()).is_some_and(|until| until > now);
    Ok(rows
        .into_iter()
        .filter(|row| row.state == "dismissed" || asleep(row))
        .map(|row| (row.kind.clone(), store::subject_of(&row)))
        .collect())
}

fn by_a_rule(row: &board_action::Model) -> bool {
    row.by == "rule" && !Kind::of(&row.kind).is_some_and(Kind::of_a_check_in)
}

/// Each of the `waiting` rows of one project with what it reads today. Marks nothing.
///
/// # Errors
///
/// When the database fails.
pub async fn judge(
    session: &Session,
    board: &Board,
    project_id: &str,
    waiting: Vec<board_action::Model>,
) -> Result<Vec<Judged>, DbErr> {
    let rules =
        if waiting.iter().any(by_a_rule) { by_rules_now(session, board, project_id).await? } else { Vec::new() };
    let mut out = Vec::with_capacity(waiting.len());
    for row in waiting {
        let today = today(board, &rules, &row).await?;
        out.push((row, today));
    }
    Ok(out)
}

/// Marks `gone` what no longer holds among the suggestions of a project nobody has answered, and gives the others as
/// they read today, by id.
///
/// # Errors
///
/// When the database fails.
pub async fn sweep(
    session: &Session,
    board: &Board,
    project_id: &str,
) -> Result<HashMap<String, board_action::Model>, DbErr> {
    let waiting = board_action::Entity::find()
        .filter(board_action::Column::ProjectId.eq(project_id))
        .filter(board_action::Column::State.eq(state::SUGGESTED))
        .filter(board_action::Column::DecidedAt.is_null())
        .all(session)
        .await?;
    let mut held = HashMap::new();
    for (row, read) in judge(session, board, project_id, waiting).await? {
        match read {
            Some(read) => {
                held.insert(read.id.clone(), read);
            }
            None => outdate(&row).await?,
        }
    }
    Ok(held)
}

/// Marks a row `gone` unless somebody took it since it was read: a Yes that came between is not written over.
async fn outdate(row: &board_action::Model) -> Result<(), DbErr> {
    let session = database::session();
    board_action::Entity::update_many()
        .col_expr(board_action::Column::State, Expr::value(state::GONE))
        .filter(board_action::Column::Id.eq(row.id.as_str()))
        .filter(board_action::Column::State.eq(state::SUGGESTED))
        .filter(board_action::Column::DecidedAt.is_null())
        .exec(&session)
        .await?;
    session.commit().await
}

/// The day a row was made, when that was before today.
fn earlier_day(row: &board_action::Model) -> Option<String> {
    let made = when(Some(&row.created_at))?.with_timezone(&Local).date_naive();
    let today = time::local_now().date_naive();
    (made < today).then(|| rules::day_name(made, today))
}

/// Whether somebody other than Board AI changed one of `fields` of the ticket after `made`.
fn changed_since(t: &ticket::Model, made: DateTime<Utc>, fields: &[&str]) -> bool {
    board::list(&t.activity_log).iter().any(|entry| {
        let text = |key: &str| entry.get(key).and_then(Value::as_str);
        // what Board AI changes itself, or a Yes or an Undo of one, is no news to the other suggestions
        let ours = text("actor") == Some(BOARD_AI) || text("suggested_by") == Some(BOARD_AI);
        !ours
            && entry.get("put_back").is_none()
            && text("field").is_some_and(|field| {
                let came_or_went = || ["from", "to"].iter().any(|end| entry.get(end).is_none_or(Value::is_null));
                fields.contains(&field) && (field != CRITERION || came_or_went())
            })
            && when(text("at")).is_some_and(|at| at > made)
    })
}

/// Whether what an AI said when it suggested `row` can still be read as true. Its words cannot be checked, so they go
/// with the facts they could speak of.
fn words_hold(board: &Board, kind: Kind, row: &board_action::Model, change: &Value) -> bool {
    let Some(made) = when(Some(&row.created_at)) else { return true };
    let touched = |id: &str, fields: &[&str]| board.ticket(id).is_some_and(|t| changed_since(t, made, fields));
    if touched(&row.ticket_id, &SPOKEN_OF)
        || plan::other_ticket(kind, change).is_some_and(|other| touched(other, &SPOKEN_OF_OTHER))
    {
        return false;
    }
    let words = loads(Some(&row.reason), Value::Null).as_str().unwrap_or_default().to_lowercase();
    let named_a_day = words.split(|c: char| !c.is_alphabetic()).any(|word| DAY_WORDS.contains(&word));
    !(named_a_day && earlier_day(row).is_some())
}

/// The row as it reads today, or `None` when what it was suggested for no longer holds.
async fn today(
    board: &Board,
    rules: &[Candidate],
    row: &board_action::Model,
) -> Result<Option<board_action::Model>, DbErr> {
    let Some(kind) = Kind::of(&row.kind).filter(|_| row.state == state::SUGGESTED) else { return Ok(None) };
    let change = change_of(row);
    let mut read = row.clone();
    if kind.of_a_check_in() {
        if !super::super::checkin::still_fits(row).await? {
            return Ok(None);
        }
        // "I asked at 09:12" means this morning unless it says which day
        if let (Some(day), Some(words)) = (earlier_day(row), loads(Some(&row.reason), Value::Null).as_str()) {
            read.reason = pyjson::dumps(&json!(format!("{}: {words}", rules::title_case(&day))));
        }
        return Ok(Some(read));
    }
    if !plan::fits(board, kind, &row.ticket_id, &change) {
        return Ok(None);
    }
    if by_a_rule(row) {
        let same = |c: &&Candidate| c.kind == kind && c.ticket_id == row.ticket_id && c.change == change;
        let Some(now) = rules.iter().find(same) else { return Ok(None) };
        read.reason = pyjson::dumps(&now.reason);
        read.evidence = pyjson::dumps(&Value::Array(now.evidence.clone()));
        read.checked = pyjson::dumps(&json!(now.checked));
        return Ok(Some(read));
    }
    if !words_hold(board, kind, row, &change) {
        return Ok(None);
    }
    let Some(t) = board.ticket(&row.ticket_id) else { return Ok(None) };
    let cards = plan::ai_evidence(board, kind, t, &change);
    if !cards.is_empty() {
        read.evidence = pyjson::dumps(&Value::Array(cards));
    }
    Ok(Some(read))
}
