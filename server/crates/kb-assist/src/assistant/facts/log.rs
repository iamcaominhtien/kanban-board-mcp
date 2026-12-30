//! What every AI and person did: the entries of the log (#538) and the changes written on the tickets.

use std::collections::HashMap;

use chrono::{DateTime, Local, Utc};
use kb_ai::audit::{self, Filters};
use kb_ai::audit_log::{self, Ending};
use kb_base::time;
use kb_db::Session;
use kb_db::entities::{ai_audit, ai_run, board_action, ticket};
use kb_db::sea_orm::sea_query::{Expr, ExprTrait};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect};
use serde_json::{Map, Value, json};

use super::rows::{change, cut, cut_texts, within};
use super::{LIMIT_MAX, when};
use crate::assistant::tidy::board::Board;

/// The entries given when there are more than [`LIMIT_MAX`].
const COUNTED_ENTRIES: usize = 50;
/// The most changes of tickets one answer gives.
const CHANGES_MAX: usize = 100;
/// The words for a time in which nothing happened.
const NOTHING: &str = "No run and no change since";

/// The part of the log that is asked for.
#[derive(Debug, Clone, Copy)]
pub(super) struct Range {
    /// From this moment; None: since yesterday 18:00, or the whole story of one ticket.
    pub since: Option<DateTime<Utc>>,
    /// Before this moment.
    pub until: Option<DateTime<Utc>>,
    /// The most entries; None: [`LIMIT_MAX`].
    pub limit: Option<usize>,
}

/// How many entries each member has, with how many of them were refused.
async fn counts_by_member(session: &Session, project_id: &str, filters: &Filters) -> Result<Vec<Value>, DbErr> {
    let mut stmt = ai_audit::Entity::find().filter(ai_audit::Column::ProjectId.eq(project_id));
    if let Some(since) = &filters.since {
        stmt = stmt.filter(ai_audit::Column::CreatedAt.gte(since.as_str()));
    }
    if let Some(until) = &filters.until {
        stmt = stmt.filter(ai_audit::Column::CreatedAt.lt(until.as_str()));
    }
    if let Some(target) = &filters.target {
        stmt = stmt.filter(ai_audit::Column::Target.eq(target.as_str()));
    }
    let rows: Vec<(String, String, i64)> = stmt
        .select_only()
        .column(ai_audit::Column::MemberName)
        .column(ai_audit::Column::Result)
        .column_as(Expr::col(ai_audit::Column::Id).count(), "n")
        .group_by(ai_audit::Column::MemberName)
        .group_by(ai_audit::Column::Result)
        .into_tuple()
        .all(session)
        .await?;
    let mut by: HashMap<String, (i64, i64)> = HashMap::new();
    for (name, result, n) in rows {
        let held = by.entry(name).or_default();
        held.0 += n;
        if matches!(result.as_str(), "denied" | "blocked") {
            held.1 += n;
        }
    }
    let mut by: Vec<(String, (i64, i64))> = by.into_iter().collect();
    by.sort_by(|a, b| b.1.0.cmp(&a.1.0).then_with(|| a.0.cmp(&b.0)));
    Ok(by
        .into_iter()
        .map(|(who, (entries, refused))| {
            let who = if who.is_empty() { "A person".to_string() } else { who };
            json!({"who": who, "entries": entries, "refused": refused})
        })
        .collect())
}

/// The runs the entries belong to, by id.
async fn runs_of(session: &Session, rows: &[ai_audit::Model]) -> Result<HashMap<String, ai_run::Model>, DbErr> {
    let ids: Vec<&str> = rows.iter().filter_map(|row| row.run_id.as_deref()).filter(|id| !id.is_empty()).collect();
    let runs = ai_run::Entity::find().filter(ai_run::Column::Id.is_in(ids)).all(session).await?;
    Ok(runs.into_iter().map(|run| (run.id.clone(), run)).collect())
}

/// The changes of Board AI the entries name, by id.
async fn changes_of(
    session: &Session,
    rows: &[ai_audit::Model],
) -> Result<HashMap<String, board_action::Model>, DbErr> {
    let ids: Vec<String> = rows.iter().filter_map(action_id).collect();
    let found = board_action::Entity::find().filter(board_action::Column::Id.is_in(ids)).all(session).await?;
    Ok(found.into_iter().map(|row| (row.id.clone(), row)).collect())
}

fn detail_of(row: &ai_audit::Model) -> Value {
    serde_json::from_str(&row.detail).unwrap_or_else(|_| json!({}))
}

fn action_id(row: &ai_audit::Model) -> Option<String> {
    detail_of(row).get("action_id").and_then(Value::as_str).map(str::to_string)
}

/// What one answer about entries is made from.
struct Around {
    runs: HashMap<String, ai_run::Model>,
    changes: HashMap<String, board_action::Model>,
    board: Board,
    now: DateTime<Local>,
}

impl Around {
    fn entry(&self, row: &ai_audit::Model) -> Value {
        let run = row.run_id.as_ref().and_then(|id| self.runs.get(id));
        let mut out = Map::new();
        out.insert("entry_id".into(), json!(row.id));
        out.insert("at".into(), json!(when::stored(&row.created_at, self.now)));
        let who = if row.member_name.is_empty() { "A person" } else { row.member_name.as_str() };
        out.insert("who".into(), json!(who));
        out.insert("for".into(), json!(row.on_behalf_of));
        out.insert("action".into(), json!(row.action));
        out.insert("ticket".into(), json!(row.target));
        out.insert("title".into(), json!(row.target.as_deref().and_then(|t| self.board.ticket(t)).map(|t| &t.title)));
        let at_work = audit_log::still_at_work(row, |_| run.is_some_and(|run| audit_log::goes_on(&run.state)));
        out.insert("ending".into(), json!(Ending::of(row, at_work).word()));
        if let Some(by) = &row.reverted_by {
            let at = row.reverted_at.as_deref().map(|at| when::stored(at, self.now));
            out.insert("undone".into(), json!({"by": by, "at": at}));
        }
        out.insert("detail".into(), cut_texts(detail_of(row)));
        if let Some(run) = run {
            let said = run.summary.as_deref().or(run.ended_reason.as_deref()).filter(|s| !s.is_empty());
            out.insert("run".into(), json!({"number": run.number, "state": run.state, "said": said.map(cut)}));
        }
        if let Some(made) = action_id(row).and_then(|id| self.changes.get(&id)) {
            out.insert("board_ai".into(), change(made, &self.board, self.now));
        }
        Value::Object(out)
    }
}

/// The changes written on tickets in the range: of one ticket, or of every ticket of the project that moved.
async fn ticket_changes(
    session: &Session,
    project_id: &str,
    one: Option<&ticket::Model>,
    since: Option<DateTime<Utc>>,
    until: Option<DateTime<Utc>>,
    now: DateTime<Local>,
) -> Result<(usize, Vec<Value>), DbErr> {
    let tickets = match one {
        Some(one) => vec![one.clone()],
        None => {
            let mut query = ticket::Entity::find().filter(ticket::Column::ProjectId.eq(project_id));
            if let Some(since) = since {
                // a day of room: stored times may carry another offset, and each entry is read again below
                let from = since - chrono::Duration::days(1);
                query = query.filter(ticket::Column::UpdatedAt.gte(time::iso(&from)));
            }
            query.order_by_desc(ticket::Column::UpdatedAt).all(session).await?
        }
    };
    let mut found: Vec<(DateTime<Utc>, Value)> = Vec::new();
    for ticket in &tickets {
        let entries: Vec<Value> = serde_json::from_str(&ticket.activity_log).unwrap_or_default();
        for entry in entries {
            let Some(at) = entry.get("at").and_then(Value::as_str) else { continue };
            let Some(moment) = when::moment(at).filter(|_| within(at, since, until)) else { continue };
            let mut entry = cut_texts(entry);
            entry["at"] = json!(when::words(moment, now));
            entry["ticket"] = json!(ticket.id);
            entry["title"] = json!(ticket.title);
            found.push((moment, entry));
        }
    }
    found.sort_by_key(|(moment, _)| std::cmp::Reverse(*moment));
    let total = found.len();
    Ok((total, found.into_iter().take(CHANGES_MAX).map(|(_, entry)| entry).collect()))
}

/// The log of a project, newest first.
pub(super) async fn read(
    session: &Session,
    project_id: &str,
    ticket: Option<&ticket::Model>,
    range: Range,
    now: DateTime<Local>,
) -> Result<Value, DbErr> {
    // "everything before" has no start of its own: the usual one would leave it empty
    let usual = ticket.is_none() && range.until.is_none();
    let since = range.since.or_else(|| usual.then(|| when::yesterday_evening(now)));
    let filters = Filters {
        target: ticket.map(|t| t.id.clone()),
        since: since.map(|since| time::iso(&since)),
        until: range.until.map(|until| time::iso(&until)),
        ..Filters::default()
    };
    let counts = audit_log::counts(project_id, &filters, None).await?;
    let total = counts.get("total").and_then(Value::as_u64).unwrap_or(0);
    let too_many = total > LIMIT_MAX as u64;
    let wanted = if too_many { COUNTED_ENTRIES } else { LIMIT_MAX };
    let wanted = range.limit.map_or(wanted, |limit| limit.min(wanted));
    let limit = i64::try_from(wanted).unwrap_or(i64::MAX);
    let rows = audit::list_entries(session, project_id, &filters, limit, None).await?;
    let around = Around {
        runs: runs_of(session, &rows).await?,
        changes: changes_of(session, &rows).await?,
        board: Board::load(session, project_id).await?,
        now,
    };
    let entries: Vec<Value> = rows.iter().map(|row| around.entry(row)).collect();
    let (changed, changes) = ticket_changes(session, project_id, ticket, since, range.until, now).await?;
    let from = since.map_or_else(|| "the start".to_string(), |since| since_words(since, now));
    let mut out = json!({
        "since": from,
        "since_time": since.map(|since| time::iso(&since)),
        "total": total,
        "entries": entries,
        "ticket_changes_total": changed,
        "ticket_changes": changes,
    });
    if too_many {
        out["counts_by_member"] = Value::Array(counts_by_member(session, project_id, &filters).await?);
    }
    if total == 0 && changed == 0 && ticket.is_none() {
        out["nothing"] = json!(format!("{NOTHING} {from}."));
    }
    Ok(out)
}

/// "yesterday 18:00", as the sentence of the ticket writes it.
fn since_words(since: DateTime<Utc>, now: DateTime<Local>) -> String {
    when::words(since, now).replace(',', "")
}
