//! Board AI tidies tickets (issue #536): in a full round it makes the small changes itself and suggests the rest, and
//! a person says Yes or No, or takes a change back. Every change is one row of `board_action`. What it may do is in
//! [`may::may_act`].

use std::collections::{BTreeMap, HashSet};

use chrono::{DateTime, Utc};
use kb_ai::audit;
use kb_ai::store::{get_settings, loads, now_iso};
use kb_base::{ApiError, activity, ctx, events, pyjson, time};
use kb_db::entities::{ai_insight, board_action};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{ActiveModelTrait, ColumnTrait, Condition, DbErr, EntityTrait, QueryFilter, QueryOrder};
use kb_db::{Session, database};
use serde_json::{Map, Value, json};

pub mod apply;
pub mod board;
pub mod holds;
pub mod may;
pub mod plan;
pub mod view;

use self::board::{Board, when};
use self::may::{Choice, Kind, Refused};
use self::plan::Candidate;
use super::round::{config, rules};
use rules::BOARD_AI;

/// The most changes one full round makes by itself for a project.
const DONE_MAX: usize = 10;
/// The most new suggestions of one round.
const NEW_MAX: usize = 5;
/// The most suggestions that wait for an answer.
const OPEN_MAX: usize = 20;
/// How long a No or an Undo keeps the same kind away from the ticket, in days.
const QUIET_DAYS: i64 = 30;
/// How long after a comment no other one is written or suggested on the ticket, in days.
const COMMENT_DAYS: i64 = 7;
/// How long a priority Board AI changed stays before it may change it again.
const PRIORITY_DAYS: i64 = 7;
/// So many Undo of one kind...
const UNDOS: usize = 3;
/// ...in so many days take the kind back to "Asks me".
const UNDO_DAYS: i64 = 14;
/// A Yes that has not finished after this many seconds is dead: another one may be given.
const CLAIM_DEAD: i64 = 60;

/// The states of a row.
pub mod state {
    /// Waits for a Yes or a No.
    pub const SUGGESTED: &str = "suggested";
    /// The ticket was changed.
    pub const DONE: &str = "done";
    /// It was changed and taken back.
    pub const UNDONE: &str = "undone";
    /// A person said No.
    pub const REFUSED: &str = "refused";
    /// The ticket changed so that the suggestion no longer fits.
    pub const GONE: &str = "gone";
}

/// The project's choices as they are now.
async fn choices(session: &Session, project_id: &str) -> Result<BTreeMap<Kind, Choice>, DbErr> {
    let stored = config::stored(session, project_id).await?;
    Ok(config::may_of(&stored))
}

/// Says that a row changed, so that an open page follows.
async fn tell(project_id: &str, id: &str) {
    let mut event = Map::new();
    event.insert("project_id".into(), json!(project_id));
    event.insert("id".into(), json!(id));
    events::publish_typed("board_ai.action", &event).await;
    events::publish(events::INVALIDATE, &[]).await;
}

/// Writes the change into the log of the AI team, with what the log needs to say why: the reason, who proposed it,
/// its round and, for a member, the names behind the ids.
async fn note(row: &board_action::Model, result: &str, undoer: Option<&str>) -> Result<(), DbErr> {
    let change = loads(Some(&row.change), json!({}));
    let session = database::session();
    let board = Board::load(&session, &row.project_id).await?;
    let mut detail = Map::new();
    detail.insert("action_id".into(), json!(row.id));
    detail.insert("reason".into(), json!(view::sentence(&loads(Some(&row.reason), Value::Null), &board)));
    detail.insert("by".into(), json!(row.by));
    detail.insert("round_id".into(), json!(row.round_id));
    if matches!(Kind::of(&row.kind), Some(Kind::Assign | Kind::Start)) {
        for (key, field) in [("old_name", "old"), ("new_name", "new")] {
            let name = change.get(field).and_then(Value::as_str).and_then(|id| board.members.get(id));
            detail.insert(key.into(), json!(name.map(|m| m.name.as_str())));
        }
    }
    detail.insert("change".into(), change);
    let entry = audit::Entry {
        member_name: BOARD_AI.to_string(),
        // an Undo is its own person's entry, not the one of who said yes
        on_behalf_of: undoer.map(str::to_string).or_else(|| row.decided_by.clone()),
        target: Some(row.ticket_id.clone()),
        detail,
        member_id: None,
        run_id: None,
    };
    audit::record(&row.project_id, &format!("board_ai_{}", row.kind), result, entry).await?;
    Ok(())
}

/// Puts one suggestion of a check-in beside those of the rounds. `why` is its sentence.
///
/// # Errors
///
/// When the database fails.
pub(super) async fn suggest(
    project_id: &str,
    kind: Kind,
    ticket_id: &str,
    change: &Value,
    why: &str,
) -> Result<(), DbErr> {
    let candidate = Candidate {
        kind,
        ticket_id: ticket_id.to_string(),
        change: change.clone(),
        reason: json!(why),
        by_ai: false,
        finding_id: None,
        evidence: Vec::new(),
        checked: Vec::new(),
        score: 100.0,
    };
    let mut row = row_of(project_id, "", &candidate, state::SUGGESTED, change);
    row.round_id = None;
    let row = insert(row).await?;
    tell(project_id, &row.id).await;
    Ok(())
}

/// Marks a suggestion that no longer fits, and says so.
///
/// # Errors
///
/// When the database fails.
pub(super) async fn gone(row: &board_action::Model) -> Result<(), DbErr> {
    set_state(row, state::GONE, None).await?;
    tell(&row.project_id, &row.id).await;
    Ok(())
}

// --------------------------------------------------------------------------- the round

fn since(days: i64) -> DateTime<Utc> {
    (time::now() - chrono::Duration::days(days)).with_timezone(&Utc)
}

fn after(stored: Option<&String>, moment: DateTime<Utc>) -> bool {
    when(stored.map(String::as_str)).is_some_and(|at| at > moment)
}

/// The two tickets of a link or a duplicate, whichever way round.
fn pair(kind: &str, ticket_id: &str, change: &Value) -> (String, String) {
    let other = match kind {
        "link" => change.get("link").and_then(|l| l.get("ticket_id")),
        "duplicate" => change.get("duplicate_of"),
        _ => None,
    };
    let other = other.and_then(Value::as_str).unwrap_or_default().to_string();
    let one = ticket_id.to_string();
    if !other.is_empty() && other < one { (other, one) } else { (one, other) }
}

/// Whether the rows say to leave the candidate out: it waits already, a person said No or took it back lately, or
/// (for a comment) one was written or asked about lately.
fn held_back(candidate: &Candidate, rows: &[board_action::Model]) -> bool {
    let kind = candidate.kind.word();
    let wanted = pair(kind, &candidate.ticket_id, &candidate.change);
    rows.iter().filter(|row| row.kind == kind).any(|row| {
        let change = loads(Some(&row.change), json!({}));
        let theirs = pair(kind, &row.ticket_id, &change);
        let same_pair = theirs == wanted;
        let same_ticket = row.ticket_id == candidate.ticket_id;
        let related = if matches!(candidate.kind, Kind::Link | Kind::Duplicate) { same_pair } else { same_ticket };
        if !related {
            return false;
        }
        // one that went before anybody answered wrote nothing
        if candidate.kind == Kind::Comment
            && row.state != state::GONE
            && after(Some(&row.created_at), since(COMMENT_DAYS))
        {
            return true;
        }
        let quiet = since(QUIET_DAYS);
        match row.state.as_str() {
            state::SUGGESTED => true,
            state::REFUSED => after(row.decided_at.as_ref(), quiet),
            state::UNDONE => after(row.undone_at.as_ref(), quiet),
            // one step a week: a rule does not raise in the next round what it just raised
            state::DONE
                if candidate.kind == Kind::Priority
                    && after(row.decided_at.as_ref().or(Some(&row.created_at)), since(PRIORITY_DAYS)) =>
            {
                true
            }
            // done, and changed back by hand since: that is a No too
            state::DONE => {
                let new = |c: &Value| c.get("new").or_else(|| c.get("tag")).cloned();
                candidate.kind != Kind::Comment
                    && after(Some(&row.created_at), quiet)
                    && new(&change) == new(&candidate.change)
            }
            _ => false,
        }
    })
}

/// Whether a person took the tag off the ticket in the last 30 days.
fn taken_off(board: &Board, candidate: &Candidate) -> bool {
    let Some(t) = board.ticket(&candidate.ticket_id).filter(|_| candidate.kind == Kind::Tag) else { return false };
    let Some(tag) = candidate.change.get("tag") else { return false };
    let has = |value: Option<&Value>| value.and_then(Value::as_array).is_some_and(|tags| tags.contains(tag));
    board::list(&t.activity_log).iter().any(|entry| {
        entry.get("field").and_then(Value::as_str) == Some("tags")
            && entry.get("actor").and_then(Value::as_str) != Some(BOARD_AI)
            && has(entry.get("from"))
            && !has(entry.get("to"))
            && when(entry.get("at").and_then(Value::as_str)).is_some_and(|at| at > since(QUIET_DAYS))
    })
}

/// A row for the candidate, not yet written.
fn row_of(project_id: &str, round_id: &str, candidate: &Candidate, state: &str, change: &Value) -> board_action::Model {
    board_action::Model {
        id: time::prefixed_id("ba", 10),
        project_id: project_id.to_string(),
        round_id: Some(round_id.to_string()),
        finding_id: candidate.finding_id.clone(),
        kind: candidate.kind.word().to_string(),
        ticket_id: candidate.ticket_id.clone(),
        change: pyjson::dumps(change),
        reason: pyjson::dumps(&candidate.reason),
        by: if candidate.by_ai { "ai" } else { "rule" }.to_string(),
        evidence: pyjson::dumps(&Value::Array(candidate.evidence.clone())),
        checked: pyjson::dumps(&json!(candidate.checked)),
        state: state.to_string(),
        decided_by: None,
        created_at: now_iso(),
        decided_at: None,
        undone_at: None,
    }
}

async fn insert(row: board_action::Model) -> Result<board_action::Model, DbErr> {
    let session = database::session();
    let active: board_action::ActiveModel = row.clone().into();
    active.insert(&session).await?;
    session.commit().await?;
    Ok(row)
}

/// Makes one change as Board AI, with its reason in the Activity of the ticket.
async fn by_itself(candidate: &Candidate, reason: &str) -> Result<Value, ApiError> {
    let (candidate, reason) = (candidate.clone(), reason.to_string());
    ctx::scope(async move {
        let _ = activity::set_actor(Some(BOARD_AI));
        let _ = activity::set_reason(Some(&reason));
        let _ = activity::set_ai(None);
        let _ = activity::set_suggested(None);
        let _ = activity::set_origin(None);
        let _ = activity::set_client(None);
        apply::apply(candidate.kind, &candidate.ticket_id, &candidate.change).await
    })
    .await
}

/// What a full round does with the findings of the rules and with what the AI proposed (`actions`). A paused project
/// changes nothing by itself.
///
/// # Errors
///
/// When the database fails; a change that is refused is left out, with a line in the log.
pub async fn round(project_id: &str, round_id: &str, actions: &[Value], paused: bool) -> Result<(), DbErr> {
    let session = database::session();
    let board = Board::load(&session, project_id).await?;
    let facts = rules::load(&session, project_id).await?;
    // one that no longer holds must not hold its replacement back, or take a place
    holds::sweep(&session, &board, project_id).await?;
    let findings = ai_insight::Entity::find()
        .filter(ai_insight::Column::ProjectId.eq(project_id))
        .filter(ai_insight::Column::State.eq("open"))
        .order_by_desc(ai_insight::Column::Score)
        .order_by_asc(ai_insight::Column::Id)
        .all(&session)
        .await?;
    let findings: Vec<_> =
        findings.iter().filter(|row| !super::round::store::by_ai(row)).map(plan::Found::from).collect();
    let choices = choices(&session, project_id).await?;
    let rows =
        board_action::Entity::find().filter(board_action::Column::ProjectId.eq(project_id)).all(&session).await?;
    drop(session);

    let mut candidates = plan::from_rules(&board, &facts, &findings);
    candidates.extend(plan::from_ai(&board, actions));
    candidates.sort_by(|a, b| b.score.total_cmp(&a.score).then_with(|| a.by_ai.cmp(&b.by_ai)));

    let mut taken: HashSet<(Kind, (String, String))> = HashSet::new();
    // what a check-in suggests takes no place of the round's suggestions
    let of_a_check_in = |r: &board_action::Model| Kind::of(&r.kind).is_some_and(Kind::of_a_check_in);
    let mut open = rows.iter().filter(|r| r.state == state::SUGGESTED && !of_a_check_in(r)).count();
    let (mut done, mut new) = (0, 0);
    let mut made = Vec::new();
    for candidate in candidates {
        let kind = candidate.kind;
        let choice = choices.get(&kind).copied().unwrap_or(Choice::Asks);
        if choice == Choice::Leaves || held_back(&candidate, &rows) || taken_off(&board, &candidate) {
            continue;
        }
        if matches!(plan::verdict(&board, kind, &candidate.ticket_id, &candidate.change, false), Err(Refused::Never(_)))
        {
            continue;
        }
        let key = (kind, pair(kind.word(), &candidate.ticket_id, &candidate.change));
        if !taken.insert(key) {
            continue;
        }
        let may_alone = choice == Choice::Does && (!candidate.by_ai || kind.ai_may_do()) && !paused;
        if may_alone && done < DONE_MAX {
            match on_its_own(project_id, round_id, &candidate).await? {
                Alone::Done(id) => {
                    made.push(id);
                    done += 1;
                    continue;
                }
                Alone::Dropped => continue,
                Alone::Ask => {}
            }
        }
        if new < NEW_MAX && open < OPEN_MAX {
            let row = insert(row_of(project_id, round_id, &candidate, state::SUGGESTED, &candidate.change)).await?;
            made.push(row.id);
            new += 1;
            open += 1;
        }
    }
    for id in made {
        tell(project_id, &id).await;
    }
    Ok(())
}

/// What became of a change Board AI might make by itself.
enum Alone {
    /// It was made; the id of its row.
    Done(String),
    /// Nothing is made and nothing is asked: the owner leaves this kind, the ticket no longer fits, or the board
    /// refused the change.
    Dropped,
    /// It waits for a Yes.
    Ask,
}

/// Makes the candidate's change by itself, if that is still allowed now.
async fn on_its_own(project_id: &str, round_id: &str, candidate: &Candidate) -> Result<Alone, DbErr> {
    let kind = candidate.kind;
    // somebody may have paused, or changed the setting, while the AI was answering
    let (paused, choice) = now_allowed(project_id, kind).await?;
    if choice == Choice::Leaves {
        return Ok(Alone::Dropped);
    }
    // the changes made before this one count
    let board = Board::load(&database::session(), project_id).await?;
    if !plan::fits(&board, kind, &candidate.ticket_id, &candidate.change) {
        return Ok(Alone::Dropped);
    }
    let alone = choice == Choice::Does && !paused;
    if !alone || plan::verdict(&board, kind, &candidate.ticket_id, &candidate.change, true).is_err() {
        return Ok(Alone::Ask);
    }
    let reason = view::sentence(&candidate.reason, &board);
    match by_itself(candidate, &reason).await {
        Ok(change) => {
            let row = insert(row_of(project_id, round_id, candidate, state::DONE, &change)).await?;
            note(&row, "done", None).await?;
            Ok(Alone::Done(row.id))
        }
        Err(err) => {
            tracing::warn!(
                target: "kanban.ai.tidy",
                "Board AI could not change {} ({}): {err}", candidate.ticket_id, kind.word()
            );
            Ok(Alone::Dropped)
        }
    }
}

/// Whether everything AI of the project is paused right now, and its choice for this kind of change.
async fn now_allowed(project_id: &str, kind: Kind) -> Result<(bool, Choice), DbErr> {
    let session = database::session();
    let paused = get_settings(&session, project_id).await?.paused_all;
    let choice = choices(&session, project_id).await?.get(&kind).copied().unwrap_or(Choice::Asks);
    Ok((paused, choice))
}

// --------------------------------------------------------------------------- what a person answers

/// Why a Yes, a No or an Undo did not happen.
#[derive(Debug)]
pub enum Failed {
    /// The 409 with what the page says.
    Taken(Value),
    /// What a change by hand would answer, or the database.
    Api(ApiError),
}

impl From<ApiError> for Failed {
    fn from(err: ApiError) -> Self {
        Self::Api(err)
    }
}

impl From<DbErr> for Failed {
    fn from(err: DbErr) -> Self {
        Self::Api(err.into())
    }
}

/// The row `id`.
///
/// # Errors
///
/// 404 when there is none.
pub async fn row(id: &str) -> Result<board_action::Model, ApiError> {
    let session = database::session();
    let found = board_action::Entity::find_by_id(id).one(&session).await?;
    found.ok_or_else(|| ApiError::not_found("Board AI has no such change."))
}

/// `{state, decided_by, decided_at}` of a row somebody answered first.
fn answered(row: &board_action::Model) -> Failed {
    Failed::Taken(json!({"state": row.state, "decided_by": row.decided_by, "decided_at": row.decided_at}))
}

/// Takes the suggestion for `by`: only one caller gets it, the others a 409.
async fn claim(id: &str, by: &str) -> Result<board_action::Model, Failed> {
    let before = row(id).await?;
    let stale = (time::now() - chrono::Duration::seconds(CLAIM_DEAD)).with_timezone(&Utc);
    let dead = before.decided_at.is_some() && !after(before.decided_at.as_ref(), stale);
    if before.state != state::SUGGESTED {
        return Err(answered(&before));
    }
    if before.decided_at.is_some() && !dead {
        return Err(answered(&settled(id).await?));
    }
    let mut free = Condition::any().add(board_action::Column::DecidedAt.is_null());
    if let Some(left) = &before.decided_at {
        free = free.add(board_action::Column::DecidedAt.eq(left.as_str()));
    }
    let session = database::session();
    let taken = board_action::Entity::update_many()
        .col_expr(board_action::Column::DecidedBy, Expr::value(by))
        .col_expr(board_action::Column::DecidedAt, Expr::value(now_iso()))
        .filter(board_action::Column::Id.eq(id))
        .filter(board_action::Column::State.eq(state::SUGGESTED))
        .filter(free)
        .exec(&session)
        .await?;
    session.commit().await?;
    let now = row(id).await?;
    if taken.rows_affected == 0 { Err(answered(&settled(id).await?)) } else { Ok(now) }
}

/// The row once whoever claimed it is through, or as it is after three seconds: somebody who answers at the same
/// moment is told what the other did.
async fn settled(id: &str) -> Result<board_action::Model, Failed> {
    let mut now = row(id).await?;
    for _ in 0..30 {
        if now.state != state::SUGGESTED || now.decided_at.is_none() {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        now = row(id).await?;
    }
    Ok(now)
}

/// Gives a claimed suggestion back: the change was refused, so it waits again. A claim somebody else has taken over
/// since stays theirs.
async fn release(claimed: &board_action::Model) -> Result<(), DbErr> {
    let Some(at) = claimed.decided_at.as_deref() else { return Ok(()) };
    let session = database::session();
    board_action::Entity::update_many()
        .col_expr(board_action::Column::DecidedBy, Expr::value(Option::<String>::None))
        .col_expr(board_action::Column::DecidedAt, Expr::value(Option::<String>::None))
        .filter(board_action::Column::Id.eq(claimed.id.as_str()))
        .filter(board_action::Column::State.eq(state::SUGGESTED))
        .filter(board_action::Column::DecidedAt.eq(at))
        .exec(&session)
        .await?;
    session.commit().await
}

async fn set_state(row: &board_action::Model, state: &str, change: Option<&Value>) -> Result<(), DbErr> {
    let session = database::session();
    let mut active = kb_db::edit(row.clone());
    active.state = Set(state.to_string());
    if let Some(change) = change {
        active.change = Set(pyjson::dumps(change));
    }
    if state == self::state::UNDONE {
        active.undone_at = Set(Some(now_iso()));
    }
    active.update(&session).await?;
    session.commit().await
}

/// Keeps on the row the words the person said Yes to.
async fn keep_words(read: &board_action::Model) -> Result<(), DbErr> {
    let session = database::session();
    board_action::Entity::update_many()
        .col_expr(board_action::Column::Reason, Expr::value(read.reason.as_str()))
        .col_expr(board_action::Column::Evidence, Expr::value(read.evidence.as_str()))
        .col_expr(board_action::Column::Checked, Expr::value(read.checked.as_str()))
        .filter(board_action::Column::Id.eq(read.id.as_str()))
        .exec(&session)
        .await?;
    session.commit().await
}

/// The change of a row.
pub fn change_of(row: &board_action::Model) -> Value {
    loads(Some(&row.change), json!({}))
}

/// What a Yes that would start a team answers while everything AI is paused.
const PAUSED: &str = "Everything AI is paused. Resume it, then say Yes.";

/// Whether making the change starts a team's run.
fn starts_a_team(kind: Kind, change: &Value, board: &Board) -> bool {
    let team = || change.get("new").and_then(Value::as_str).and_then(|id| board.members.get(id));
    matches!(kind, Kind::Start | Kind::Assign) && team().is_some_and(|m| m.kind == "ai")
}

/// Whether a Yes to this suggestion starts a team, which is asked once more.
///
/// # Errors
///
/// When the database fails.
pub async fn would_start_a_team(row: &board_action::Model) -> Result<bool, DbErr> {
    let board = Board::load(&database::session(), &row.project_id).await?;
    Ok(Kind::of(&row.kind).is_some_and(|kind| starts_a_team(kind, &change_of(row), &board)))
}

/// Whether answering this stops a team at work, which is asked once more: a Yes that gives the ticket to somebody
/// else, or an Undo of a change that started a run.
///
/// # Errors
///
/// When the database fails.
pub async fn would_stop_a_team(row: &board_action::Model) -> Result<bool, DbErr> {
    let change = change_of(row);
    let ours = change.get("run_id").and_then(Value::as_str);
    let kind = Kind::of(&row.kind);
    let gives_away = row.state == state::SUGGESTED && kind == Some(Kind::Assign);
    let takes_back = row.state == state::DONE && ours.is_some() && !kind.is_some_and(Kind::of_a_check_in);
    if !gives_away && !takes_back {
        return Ok(false);
    }
    let board = Board::load(&database::session(), &row.project_id).await?;
    Ok(ours.filter(|_| takes_back).map_or_else(|| board.has_run(&row.ticket_id), |run| board.goes_on(run)))
}

/// The claimed row with the words of today, which the person who answers it has read.
///
/// # Errors
///
/// 409 when it no longer holds, after marking it `gone`.
async fn as_it_reads(board: &Board, claimed: board_action::Model) -> Result<board_action::Model, Failed> {
    let session = database::session();
    let judged = holds::judge(&session, board, &claimed.project_id, vec![claimed.clone()]).await?;
    session.commit().await?;
    if let Some(read) = judged.into_iter().find_map(|(_, today)| today) {
        return Ok(read);
    }
    gone(&claimed).await?;
    Err(answered(&row(&claimed.id).await?))
}

/// Yes: makes the suggested change as the person who asks. `always`: then set its kind to "Does it".
///
/// # Errors
///
/// 409 when somebody answered first or the ticket no longer fits; what the change by hand would answer.
pub async fn yes(id: &str, by: &str, always: bool) -> Result<board_action::Model, Failed> {
    let claimed = claim(id, by).await?;
    let board = Board::load(&database::session(), &claimed.project_id).await?;
    let claimed = as_it_reads(&board, claimed).await?;
    let Some(kind) = Kind::of(&claimed.kind) else { return Err(answered(&claimed)) };
    let change = change_of(&claimed);
    if let Err(Refused::Never(why)) = plan::verdict(&board, kind, &claimed.ticket_id, &change, false) {
        release(&claimed).await?;
        return Err(ApiError::conflict(why).into());
    }
    if starts_a_team(kind, &change, &board) && get_settings(&database::session(), &claimed.project_id).await?.paused_all
    {
        release(&claimed).await?;
        return Err(ApiError::conflict(PAUSED).into());
    }
    let reason = view::sentence(&loads(Some(&claimed.reason), Value::Null), &board);
    let ticket_id = claimed.ticket_id.clone();
    let made = ctx::scope(async move {
        let _ = activity::set_suggested(Some(BOARD_AI));
        let _ = activity::set_reason(Some(&reason));
        apply::apply(kind, &ticket_id, &change).await
    })
    .await;
    let change = match made {
        Ok(change) => change,
        Err(err) => {
            release(&claimed).await?;
            return Err(err.into());
        }
    };
    keep_words(&claimed).await?;
    set_state(&claimed, state::DONE, Some(&change)).await?;
    if kind == Kind::Restart {
        super::checkin::restarted(&claimed.ticket_id, &change, by).await;
    }
    let done = row(id).await?;
    note(&done, "approved", None).await?;
    if always {
        always_does(&done, kind).await?;
    }
    tell(&done.project_id, id).await;
    Ok(done)
}

/// "Always do this": sets the kind of a change that worked to "Does it". Not for the kinds that ask at most, and for a
/// priority only when a rule made the suggestion.
async fn always_does(row: &board_action::Model, kind: Kind) -> Result<(), DbErr> {
    if kind.asks_at_most() || (row.by == "ai" && !kind.ai_may_do()) {
        return Ok(());
    }
    let may = Map::from_iter([(kind.word().to_string(), json!(Choice::Does.word()))]);
    let session = database::session();
    config::save(&session, &row.project_id, Map::from_iter([("may".to_string(), Value::Object(may))])).await
}

/// No: the ticket stays as it is, and the same kind is not suggested for it for 30 days.
///
/// # Errors
///
/// 409 when somebody answered first.
pub async fn no(id: &str, by: &str) -> Result<board_action::Model, Failed> {
    let claimed = claim(id, by).await?;
    let board = Board::load(&database::session(), &claimed.project_id).await?;
    // a No to what is no longer so would keep its kind away for nothing
    let claimed = as_it_reads(&board, claimed).await?;
    keep_words(&claimed).await?;
    set_state(&claimed, state::REFUSED, None).await?;
    let refused = row(id).await?;
    note(&refused, "refused", None).await?;
    tell(&refused.project_id, id).await;
    Ok(refused)
}

/// 409 when the ticket of the row, or the other one its change touches, is held by a release.
async fn refuse_in_release(row: &board_action::Model, kind: Kind, change: &Value) -> Result<(), Failed> {
    let board = Board::load(&database::session(), &row.project_id).await?;
    for id in std::iter::once(row.ticket_id.as_str()).chain(plan::other_ticket(kind, change)) {
        let why = match board.held(id).release {
            Some(may::Release::Approved) => format!("{id} is in a release that is approved."),
            Some(may::Release::Runs) => format!("{id} is in a release that runs."),
            None => continue,
        };
        return Err(ApiError::conflict(why).into());
    }
    Ok(())
}

/// Undo: takes a change back. Returns the row and, when the kind went back to "Asks me" by this, the kind.
///
/// # Errors
///
/// 409 `{reason, by}` when it cannot be taken back; what the change by hand would answer.
pub async fn undo(id: &str, by: &str) -> Result<(board_action::Model, Option<Kind>), Failed> {
    let before = row(id).await?;
    let taken = |reason: &str, by: Option<&str>| Failed::Taken(json!({"reason": reason, "by": by}));
    if before.state != state::DONE {
        return Err(taken("already", before.decided_by.as_deref()));
    }
    let Some(kind) = Kind::of(&before.kind) else { return Err(taken("already", None)) };
    if kind.of_a_check_in() {
        return Err(ApiError::conflict("There is nothing to take back.").into());
    }
    let _one = UNDO.lock().await;
    if row(id).await?.state != state::DONE {
        return Err(taken("already", None));
    }
    let change = change_of(&before);
    // stopping a team is always possible; a ticket of a release that is approved or runs is not changed, also not back
    if !apply::stops_a_run(&before.ticket_id, &change).await? {
        refuse_in_release(&before, kind, &change).await?;
    }
    // the lines the Activity gets now say that they put something back
    let kept = ctx::scope(async {
        let _ = activity::set_put_back();
        apply::undo(kind, &before.ticket_id, &change).await
    })
    .await?;
    if let Some(kept) = kept {
        return Err(Failed::Taken(kept.body()));
    }
    let mut change = change;
    if let Some(map) = change.as_object_mut() {
        map.insert("undone_by".into(), json!(by));
    }
    set_state(&before, state::UNDONE, Some(&change)).await?;
    let undone = row(id).await?;
    audit::mark_reverted(&undone.project_id, &format!("board_ai_{}", undone.kind), &undone.ticket_id, id, by).await?;
    note(&undone, "undone", Some(by)).await?;
    let learned = learn(&undone, kind).await?;
    tell(&undone.project_id, id).await;
    Ok((undone, learned))
}

/// One Undo at a time, so that two do not take the same change back.
static UNDO: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// After three Undo in 14 days of what Board AI did by itself, the kind goes from "Does it" to "Asks me".
async fn learn(row: &board_action::Model, kind: Kind) -> Result<Option<Kind>, DbErr> {
    if row.decided_by.is_some() {
        return Ok(None);
    }
    let session = database::session();
    let rows = board_action::Entity::find()
        .filter(board_action::Column::ProjectId.eq(row.project_id.as_str()))
        .filter(board_action::Column::Kind.eq(kind.word()))
        .filter(board_action::Column::State.eq(state::UNDONE))
        .filter(board_action::Column::DecidedBy.is_null())
        .all(&session)
        .await?;
    let lately = rows.iter().filter(|r| after(r.undone_at.as_ref(), since(UNDO_DAYS))).count();
    if lately < UNDOS || choices(&session, &row.project_id).await?.get(&kind) != Some(&Choice::Does) {
        return Ok(None);
    }
    Ok(config::learned(&session, &row.project_id, kind).await?.then_some(kind))
}
