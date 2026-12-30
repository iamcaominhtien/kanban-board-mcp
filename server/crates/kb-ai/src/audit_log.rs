//! The log page's reading of the audit: one page of entries under the page's filters, how each ended, the counts of
//! the endings, and what stands around one entry. It only reads.

use std::collections::{HashMap, HashSet};

use kb_db::Session;
use kb_db::entities::{ai_audit, ai_run, docs_page};
use kb_db::sea_orm::sea_query::{Expr, ExprTrait, Func, SelectStatement};
use kb_db::sea_orm::{
    ColumnTrait, Condition, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect, QueryTrait, Select,
};
use serde_json::{Map, Value, json};

use crate::audit::{self, Filters};

/// The states of a run that still goes.
const ACTIVE: [&str; 4] = ["queued", "starting", "running", "needs_input"];
/// The stored results that mean the board said no.
const REFUSALS: [&str; 2] = ["denied", "blocked"];
const QUEUED: &str = "run_queued";
const FAILED: &str = "run_failed";

/// How an entry ended, as the page says it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Ending {
    /// Every entry that is none of the others.
    Done,
    /// The board refused it.
    Refused,
    /// A run that failed.
    Failed,
    /// What was done was taken back.
    Undone,
    /// The start of a run that still goes.
    AtWork,
}

impl Ending {
    /// Every ending.
    pub const ALL: [Self; 5] = [Self::Done, Self::Refused, Self::Failed, Self::Undone, Self::AtWork];

    /// The word of the route and of `counts`.
    pub fn word(self) -> &'static str {
        match self {
            Self::Done => "done",
            Self::Refused => "refused",
            Self::Failed => "failed",
            Self::Undone => "undone",
            Self::AtWork => "at_work",
        }
    }

    /// The ending of a word.
    pub fn of_word(word: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|ending| ending.word() == word)
    }

    /// The ending of one entry. `at_work`: it is the start of a run that still goes.
    pub fn of(entry: &ai_audit::Model, at_work: bool) -> Self {
        if entry.reverted_at.is_some() {
            Self::Undone
        } else if REFUSALS.contains(&entry.result.as_str()) {
            Self::Refused
        } else if entry.action == FAILED {
            Self::Failed
        } else if at_work {
            Self::AtWork
        } else {
            Self::Done
        }
    }
}

/// The ids of the runs that go on.
fn going() -> SelectStatement {
    ai_run::Entity::find()
        .select_only()
        .column(ai_run::Column::Id)
        .filter(ai_run::Column::State.is_in(ACTIVE))
        .into_query()
}

/// The entries that are the start of a run that still goes.
fn at_work() -> Condition {
    Condition::all()
        .add(ai_audit::Column::Action.eq(QUEUED))
        .add(ai_audit::Column::RunId.is_not_null())
        .add(ai_audit::Column::RunId.in_subquery(going()))
}

/// The same split as [`Ending::of`], as a condition.
fn ended(ending: Ending) -> Condition {
    let kept = Condition::all().add(ai_audit::Column::RevertedAt.is_null());
    let allowed = ai_audit::Column::Result.is_not_in(REFUSALS);
    match ending {
        Ending::Undone => Condition::all().add(ai_audit::Column::RevertedAt.is_not_null()),
        Ending::Refused => kept.add(ai_audit::Column::Result.is_in(REFUSALS)),
        Ending::Failed => kept.add(allowed).add(ai_audit::Column::Action.eq(FAILED)),
        Ending::AtWork => kept.add(allowed).add(at_work()),
        Ending::Done => kept.add(allowed).add(ai_audit::Column::Action.ne(FAILED)).add(at_work().not()),
    }
}

fn of_project(project_id: &str, filters: &Filters) -> Select<ai_audit::Entity> {
    audit::filtered(ai_audit::Entity::find().filter(ai_audit::Column::ProjectId.eq(project_id)), filters)
}

/// How far back in the whole log a page is first looked for. See [`page`].
const WINDOW: i64 = 2000;

/// One page, newest first: the entries under `before_seq`, and whether older ones exist.
///
/// A page is first looked for in the newest numbers of the whole log, read along the index of `seq`: with
/// `project_id = ?` SQLite reads by the project's index and sorts the whole log of the project, which is slow for a
/// long one. A project with few entries there does not fill the page, and its own index is then the fast way.
///
/// # Errors
///
/// When the database fails.
pub async fn page(
    session: &Session,
    project_id: &str,
    filters: &Filters,
    ending: Option<Ending>,
    before_seq: Option<i64>,
    limit: u64,
) -> Result<(Vec<ai_audit::Model>, bool), DbErr> {
    let narrowed = |mut stmt: Select<ai_audit::Entity>| {
        if let Some(ending) = ending {
            stmt = stmt.filter(ended(ending));
        }
        if let Some(before) = before_seq {
            stmt = stmt.filter(ai_audit::Column::Seq.lt(before));
        }
        stmt.order_by_desc(ai_audit::Column::Seq).limit(limit + 1)
    };
    // the index of the member or of the run is better than either way
    let mut rows = Vec::new();
    if filters.member_id.is_none() && filters.run_id.is_none() {
        let newest: Option<Option<i32>> = ai_audit::Entity::find()
            .select_only()
            .column_as(ai_audit::Column::Seq.max(), "newest")
            .into_tuple()
            .one(session)
            .await?;
        let top = before_seq.unwrap_or_else(|| i64::from(newest.flatten().unwrap_or(0)) + 1);
        let project = Expr::expr(Func::coalesce([Expr::col(ai_audit::Column::ProjectId), Expr::val("")]));
        let near =
            ai_audit::Entity::find().filter(project.eq(project_id)).filter(ai_audit::Column::Seq.gte(top - WINDOW));
        rows = narrowed(audit::filtered(near, filters)).all(session).await?;
    }
    if rows.len() as u64 <= limit {
        rows = narrowed(of_project(project_id, filters)).all(session).await?;
    }
    let more = rows.len() as u64 > limit;
    rows.truncate(usize::try_from(limit).unwrap_or(usize::MAX));
    Ok((rows, more))
}

/// `{total, done, refused, failed, undone, at_work}` of the entries the filters keep.
///
/// # Errors
///
/// When the database fails.
pub async fn counts(project_id: &str, filters: &Filters, ending: Option<Ending>) -> Result<Map<String, Value>, DbErr> {
    // two sessions, so that the long count of the groups does not wait for the two short ones
    let (first, second) = (kb_db::session(), kb_db::session());
    let groups = of_project(project_id, filters)
        .filter(ai_audit::Column::RevertedAt.is_null())
        .select_only()
        .column(ai_audit::Column::Action)
        .column(ai_audit::Column::Result)
        .column_as(Expr::col(ai_audit::Column::Id).count(), "n")
        .group_by(ai_audit::Column::Action)
        .group_by(ai_audit::Column::Result)
        .into_tuple::<(String, String, i64)>();
    let undone = of_project(project_id, filters).filter(ended(Ending::Undone));
    let working = of_project(project_id, filters).filter(ended(Ending::AtWork));
    let others = async { Ok::<_, DbErr>((counted(&second, undone).await?, counted(&second, working).await?)) };
    let (groups, (undone, working)) = tokio::try_join!(groups.all(&first), others)?;
    let mut by: HashMap<Ending, i64> = HashMap::new();
    for (action, result, n) in &groups {
        let key = if REFUSALS.contains(&result.as_str()) {
            Ending::Refused
        } else if action == FAILED {
            Ending::Failed
        } else {
            Ending::Done
        };
        *by.entry(key).or_default() += n;
    }
    by.insert(Ending::Undone, undone);
    by.insert(Ending::AtWork, working);
    *by.entry(Ending::Done).or_default() -= working;
    let mut out = Map::new();
    let mut total = 0;
    for one in Ending::ALL {
        let n = if ending.is_none_or(|wanted| wanted == one) { by.get(&one).copied().unwrap_or(0) } else { 0 };
        total += n;
        out.insert(one.word().into(), json!(n));
    }
    out.insert("total".into(), json!(total));
    Ok(out)
}

async fn counted(session: &Session, stmt: Select<ai_audit::Entity>) -> Result<i64, DbErr> {
    let n: Option<i64> =
        stmt.select_only().column_as(Expr::col(ai_audit::Column::Id).count(), "n").into_tuple().one(session).await?;
    Ok(n.unwrap_or(0))
}

/// Whether the entry's run is still going, so that the entry is not told as done: it is the entry that queued the run,
/// and `goes_on` says so of the run's id.
pub fn still_at_work(row: &ai_audit::Model, goes_on: impl FnOnce(&str) -> bool) -> bool {
    row.action == QUEUED && row.run_id.as_deref().is_some_and(goes_on)
}

/// Whether a run in this state still goes on.
#[must_use]
pub fn goes_on(state: &str) -> bool {
    ACTIVE.contains(&state)
}

/// The entries for the API: [`audit::enrich`] with `ending`.
///
/// # Errors
///
/// When the database fails.
pub async fn describe(session: &Session, rows: &[ai_audit::Model]) -> Result<Vec<Map<String, Value>>, DbErr> {
    let ids: Vec<&str> = rows.iter().filter(|e| e.action == QUEUED).filter_map(|e| e.run_id.as_deref()).collect();
    let working: HashSet<String> = if ids.is_empty() {
        HashSet::new()
    } else {
        ai_run::Entity::find()
            .filter(ai_run::Column::Id.is_in(ids))
            .filter(ai_run::Column::State.is_in(ACTIVE))
            .all(session)
            .await?
            .into_iter()
            .map(|run| run.id)
            .collect()
    };
    let titles = page_titles(session, rows).await?;
    let said = emptied_under(session, rows).await?;
    let mut out = audit::enrich(session, rows).await?;
    for (entry, row) in out.iter_mut().zip(rows) {
        let at_work = still_at_work(row, |id| working.contains(id));
        entry.insert("ending".into(), json!(Ending::of(row, at_work).word()));
        if let Some(title) = row.target.as_ref().and_then(|id| titles.get(id)) {
            entry.insert("page_title".into(), json!(title));
        }
        let cover = row.emptied_at.as_ref().and_then(|at| said.get(&(row.project_id.clone(), at.clone())));
        if let Some((days, by)) = cover {
            entry.insert("emptied_days".into(), days.clone());
            entry.insert("emptied_by".into(), by.clone());
        }
    }
    Ok(out)
}

/// The titles of the Docs pages the entries are about, by page id: a page's id says nothing to a person.
async fn page_titles(session: &Session, rows: &[ai_audit::Model]) -> Result<HashMap<String, String>, DbErr> {
    let pages = [audit::PAGE_CREATED, audit::PAGE_CHANGED, audit::PAGE_DELETED];
    let ids: Vec<&str> =
        rows.iter().filter(|e| pages.contains(&e.action.as_str())).filter_map(|e| e.target.as_deref()).collect();
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let found = docs_page::Entity::find().filter(docs_page::Column::Id.is_in(ids)).all(session).await?;
    Ok(found.into_iter().map(|page| (page.id, page.title)).collect())
}

/// How many days, and whose yes, emptied the emptied ones among the entries: by project and the job's time.
async fn emptied_under(
    session: &Session,
    rows: &[ai_audit::Model],
) -> Result<HashMap<(String, String), (Value, Value)>, DbErr> {
    if rows.iter().all(|e| e.emptied_at.is_none()) {
        return Ok(HashMap::new());
    }
    let jobs = ai_audit::Entity::find().filter(ai_audit::Column::Action.eq(audit::LOG_EMPTIED)).all(session).await?;
    Ok(jobs
        .into_iter()
        .filter_map(|job| {
            let mut said = audit::loads_json(Some(&job.detail), None);
            let stamp = said.get("stamp")?.as_str()?.to_string();
            let mut take = |key: &str| said.get_mut(key).map(Value::take).unwrap_or_default();
            Some(((job.project_id, stamp), (take("days"), take("by"))))
        })
        .collect())
}

/// How many entries stand around one, on each side.
const AROUND: u64 = 2;

/// Up to two entries before and two after `entry` that share its ticket, its run or its round, oldest first.
///
/// # Errors
///
/// When the database fails.
pub async fn around(session: &Session, entry: &ai_audit::Model) -> Result<Vec<ai_audit::Model>, DbErr> {
    let mut shared = Condition::any();
    if let Some(target) = entry.target.as_deref().filter(|t| !t.is_empty()) {
        shared = shared.add(ai_audit::Column::Target.eq(target));
    }
    if let Some(run) = entry.run_id.as_deref().filter(|r| !r.is_empty()) {
        shared = shared.add(ai_audit::Column::RunId.eq(run));
    }
    let detail = audit::loads_json(Some(&entry.detail), None);
    if let Some(round) = detail.get("round_id").and_then(Value::as_str) {
        shared = shared.add(ai_audit::Column::Detail.contains(format!("\"round_id\": \"{round}\"")));
    }
    if shared.is_empty() {
        return Ok(Vec::new());
    }
    let near =
        ai_audit::Entity::find().filter(ai_audit::Column::ProjectId.eq(entry.project_id.as_str())).filter(shared);
    let mut rows = near
        .clone()
        .filter(ai_audit::Column::Seq.lt(entry.seq))
        .order_by_desc(ai_audit::Column::Seq)
        .limit(AROUND)
        .all(session)
        .await?;
    rows.reverse();
    let after = near
        .filter(ai_audit::Column::Seq.gt(entry.seq))
        .order_by_asc(ai_audit::Column::Seq)
        .limit(AROUND)
        .all(session)
        .await?;
    rows.extend(after);
    Ok(rows)
}
