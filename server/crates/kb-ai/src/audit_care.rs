//! What looks after the log (issue #539): the check of its chain, the emptying of old texts and the days a project
//! confirmed for them. It reports a wrong entry and never repairs one.

use std::collections::HashMap;

use chrono::{DateTime, Days, Duration, Local, NaiveDate, TimeZone, Timelike, Utc};
use kb_base::{pyjson, time};
use kb_db::Session;
use kb_db::database;
use kb_db::entities::ai_audit_state::Removed;
use kb_db::entities::{ai_audit, ai_audit_state, ai_project_settings};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{
    ColumnTrait, Condition, DbErr, EntityTrait, PaginatorTrait, QueryFilter, QueryOrder, QuerySelect,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::audit::{self, Entry, LOG_EMPTIED, content_digest, digest};
use crate::store;

/// The numbers of days an admin may choose; besides them "keep everything", which is 0.
pub const DAYS: [i32; 4] = [30, 90, 180, 365];
/// Refusals keep their text at least this long.
pub const PROTECTED_DAYS: i64 = 365;
/// The `state` of `ai_audit_state` once a check found a wrong entry.
pub const BROKEN: &str = "broken";
const PROTECTED_RESULTS: [&str; 2] = ["blocked", "denied"];
const INJECTION: &str = "injection_detected";
/// The text of an emptied entry.
const EMPTY: &str = "{}";
/// The check reads this many entries at a time, and the emptying writes this many at a time.
const BATCH: u64 = 1000;
/// A check that says it runs for longer than this was cut off with its process.
const STALE_RUN_MINUTES: i64 = 10;
/// The hour of the server's clock at which the daily check is due.
pub const CHECK_HOUR: u32 = 8;
/// The hour of the server's clock at which old texts are emptied.
pub const EMPTY_HOUR: u32 = 3;

/// What is wrong with an entry.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Fault {
    /// Its hash does not fit what is written in it, or its text does not fit its hash.
    Changed,
    /// Its number is not there.
    Missing,
    /// It does not follow the entry before it.
    Swapped,
    /// The last entries are gone.
    End,
}

/// The first wrong place of the chain.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Broken {
    /// The number of the entry, or the first number that is not there.
    pub seq: i32,
    /// When that entry was written; for one that is not there, when the entry before it was.
    pub at: Option<String>,
    /// Its project; for one that is not there, the project of the entry before it.
    pub project_id: Option<String>,
    pub fault: Fault,
    /// Of a missing entry: when the entry after it was written.
    pub until: Option<String>,
    /// Of a lost end: the number the log ended with before.
    pub ended_with: Option<i32>,
    /// Of a lost end: when the check before this one ran.
    pub since: Option<String>,
}

impl Broken {
    /// What tells one wrong place from another, so that its admins are told once.
    pub fn key(&self) -> String {
        // a lost end that more was written after shows as a gap: the same place
        let kind = match self.fault {
            Fault::Changed => "changed",
            Fault::Swapped => "swapped",
            Fault::Missing | Fault::End => "gone",
        };
        format!("{}:{kind}", self.seq)
    }
}

/// What a check found.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Verdict {
    /// `None`: all in order.
    pub broken: Option<Broken>,
    /// The entries after the baseline.
    pub entries: u64,
    /// The last entry found right, and its hash.
    good: (i32, String),
}

/// Where a check starts.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum From {
    /// Everything after the baseline ("Check the log now").
    Baseline,
    /// What came after the last entry found right (the daily check).
    LastGood,
}

/// The state row as it is, or the row a new log starts with.
///
/// # Errors
///
/// When the database fails.
pub async fn state(session: &Session) -> Result<ai_audit_state::Model, DbErr> {
    let stored = ai_audit_state::Entity::find_by_id(ai_audit_state::ROW_ID).one(session).await?;
    Ok(stored.unwrap_or_else(empty_state))
}

fn empty_state() -> ai_audit_state::Model {
    ai_audit_state::Model {
        id: ai_audit_state::ROW_ID.to_string(),
        baseline_seq: 0,
        last_seq: 0,
        last_hash: String::new(),
        good_seq: 0,
        good_hash: String::new(),
        state: "never".to_string(),
        checked_at: None,
        checked_entries: None,
        failed_at: None,
        broken: None,
        notified: None,
        running_at: None,
        check_day: None,
        empty_day: None,
        removed: "[]".to_string(),
    }
}

/// The runs of entries that went with deleted projects, in order.
async fn removed_runs(session: &Session) -> Result<Vec<Removed>, DbErr> {
    let row = ai_audit_state::Entity::find_by_id(ai_audit_state::REMOVED_ID).one(session).await?;
    Ok(row.and_then(|row| serde_json::from_str(&row.removed).ok()).unwrap_or_default())
}

/// The end of a removed run that holds `seq`.
fn removed_at(removed: &[Removed], seq: i32) -> Option<(i32, &str)> {
    let at = removed.partition_point(|(_, last, _)| *last < seq);
    removed.get(at).filter(|(first, ..)| *first <= seq).map(|(_, last, hash)| (*last, hash.as_str()))
}

/// The nightly entry that says up to which day texts were emptied.
struct Cover {
    seq: i32,
    project_id: String,
    before: String,
    refusals_before: String,
}

/// The nightly entries by their stamp.
type Covers = HashMap<String, Vec<Cover>>;

async fn covers(session: &Session) -> Result<Covers, DbErr> {
    let rows = ai_audit::Entity::find().filter(ai_audit::Column::Action.eq(LOG_EMPTIED)).all(session).await?;
    let mut covers = Covers::new();
    for row in rows {
        let Ok(detail) = serde_json::from_str::<Value>(&row.detail) else { continue };
        let text = |key: &str| detail.get(key).and_then(Value::as_str).map(str::to_string);
        let (Some(stamp), Some(before), Some(refusals_before)) =
            (text("stamp"), text("before"), text("refusals_before"))
        else {
            continue;
        };
        let cover = Cover { seq: row.seq, project_id: row.project_id, before, refusals_before };
        covers.entry(stamp).or_default().push(cover);
    }
    Ok(covers)
}

fn is_protected(row: &ai_audit::Model) -> bool {
    PROTECTED_RESULTS.contains(&row.result.as_str()) || row.action == INJECTION
}

/// Whether the nightly job emptied this entry: it is older than the days that were confirmed for it.
fn stub_is_right(row: &ai_audit::Model, stamp: &str, covers: &Covers) -> bool {
    row.detail == EMPTY
        && covers.get(stamp).into_iter().flatten().any(|c| {
            let before = if is_protected(row) { &c.refusals_before } else { &c.before };
            c.project_id == row.project_id && c.seq > row.seq && row.created_at < *before
        })
}

/// The walk along the chain.
struct Walk {
    seq: i32,
    hash: String,
    /// Time and project of the last entry passed, for a fault that has no entry of its own.
    last: (Option<String>, Option<String>),
    removed: Vec<Removed>,
    covers: Covers,
    /// Whether `seq` is an entry that is there, and not the start of the log or the end of a removed run.
    on_entry: bool,
}

impl Walk {
    fn broken(&self, seq: i32, fault: Fault) -> Broken {
        let (at, project_id) = self.last.clone();
        Broken { seq, at, project_id, fault, until: None, ended_with: None, since: None }
    }

    /// Steps over the entries of deleted projects up to `seq`.
    fn skip_removed(&mut self, seq: i32) {
        while self.seq + 1 < seq {
            let Some((last, hash)) = removed_at(&self.removed, self.seq + 1) else { return };
            self.hash = hash.to_string();
            self.seq = last;
            self.on_entry = false;
        }
    }

    /// Takes the next entry, or says what is wrong with it.
    async fn step(&mut self, session: &Session, row: ai_audit::Model) -> Result<Option<Broken>, DbErr> {
        self.skip_removed(row.seq);
        if row.seq != self.seq + 1 {
            // a project may have been deleted while the check runs
            self.removed = removed_runs(session).await?;
            self.skip_removed(row.seq);
        }
        if row.seq != self.seq + 1 {
            let until = Some(row.created_at);
            return Ok(Some(Broken { until, ..self.broken(self.seq + 1, Fault::Missing) }));
        }
        if row.prev_hash != self.hash {
            return Ok(Some(self.link_fault(session, &row).await?));
        }
        let mut fault = self.fault_of(&row);
        if fault == Some(Fault::Changed) && row.emptied_at.is_some() {
            // the nightly job may have run since the check started
            self.covers = covers(session).await?;
            fault = self.fault_of(&row);
        }
        if let Some(fault) = fault {
            let (seq, at, project_id) = (row.seq, Some(row.created_at), Some(row.project_id));
            return Ok(Some(Broken { seq, at, project_id, fault, until: None, ended_with: None, since: None }));
        }
        self.seq = row.seq;
        self.hash = row.hash;
        self.last = (Some(row.created_at), Some(row.project_id));
        self.on_entry = true;
        Ok(None)
    }

    /// What is wrong when an entry does not follow the one before it. An entry that is whole in itself says that the one
    /// before was changed and hashed again; two neighbours that changed places are each other's missing link.
    async fn link_fault(&self, session: &Session, row: &ai_audit::Model) -> Result<Broken, DbErr> {
        if self.on_entry && digest(&row.prev_hash, row) == row.hash {
            return Ok(self.broken(self.seq, Fault::Changed));
        }
        let next = entry_at(session, row.seq.saturating_add(1)).await?;
        let fault = if next.is_some_and(|next| next.prev_hash == self.hash) { Fault::Swapped } else { Fault::Changed };
        let (seq, at, project_id) = (row.seq, Some(row.created_at.clone()), Some(row.project_id.clone()));
        Ok(Broken { seq, at, project_id, fault, until: None, ended_with: None, since: None })
    }

    fn fault_of(&self, row: &ai_audit::Model) -> Option<Fault> {
        if digest(&self.hash, row) != row.hash {
            return Some(Fault::Changed);
        }
        let content_right = match (&row.content_hash, &row.emptied_at) {
            (Some(content), None) => content_digest(&row.detail) == *content,
            (Some(_), Some(stamp)) => stub_is_right(row, stamp, &self.covers),
            // the old form covers the text itself, and no such entry is emptied after the baseline
            (None, emptied) => emptied.is_none(),
        };
        (!content_right).then_some(Fault::Changed)
    }
}

async fn entry_at(session: &Session, seq: i32) -> Result<Option<ai_audit::Model>, DbErr> {
    ai_audit::Entity::find().filter(ai_audit::Column::Seq.eq(seq)).one(session).await
}

/// The walk as it stands before its first entry, or what is already wrong there.
async fn start(session: &Session, stored: &ai_audit_state::Model, from: From) -> Result<(Walk, Option<Broken>), DbErr> {
    let good = from == From::LastGood && stored.good_seq > stored.baseline_seq;
    let mut seq = if good { stored.good_seq } else { stored.baseline_seq };
    let at = entry_at(session, seq).await?;
    // read after the entry: a project deleted meanwhile is in the list then
    let removed = removed_runs(session).await?;
    let last = at.as_ref().map_or((None, None), |row| (Some(row.created_at.clone()), Some(row.project_id.clone())));
    let mut on_entry = at.is_some();
    let mut fault = None;
    let hash = match (&at, removed_at(&removed, seq)) {
        // the daily check holds the last good entry against what was noted of it
        (Some(row), _) if good => {
            fault = (row.hash != stored.good_hash).then_some(Fault::Changed);
            stored.good_hash.clone()
        }
        // the entry at the baseline is only the link: it is not checked itself
        (Some(row), _) if seq > 0 => row.hash.clone(),
        // it went with its project: the walk goes on after the whole run
        (None, Some((end, hash))) if seq > 0 => {
            seq = end;
            on_entry = false;
            hash.to_string()
        }
        _ => {
            fault = good.then_some(Fault::Missing);
            if good { stored.good_hash.clone() } else { String::new() }
        }
    };
    let broken = fault.map(|fault| {
        let (at, project_id) = last.clone();
        Broken { seq, at, project_id, fault, until: None, ended_with: None, since: None }
    });
    let walk = Walk { seq, hash, last, removed, covers: covers(session).await?, on_entry };
    Ok((walk, broken))
}

/// What is wrong with the end of the chain: fewer entries than were written, or another last one.
async fn end_fault(
    session: &Session,
    walk: &mut Walk,
    stored: &ai_audit_state::Model,
) -> Result<Option<Broken>, DbErr> {
    if stored.last_seq <= stored.baseline_seq {
        return Ok(None);
    }
    walk.removed = removed_runs(session).await?;
    walk.skip_removed(stored.last_seq + 1);
    if walk.seq < stored.last_seq {
        let ended_with = Some(stored.last_seq);
        let since = stored.checked_at.clone();
        return Ok(Some(Broken { ended_with, since, ..walk.broken(walk.seq + 1, Fault::End) }));
    }
    let rewritten = entry_at(session, stored.last_seq).await?.is_some_and(|row| row.hash != stored.last_hash);
    Ok(rewritten.then(|| walk.broken(stored.last_seq, Fault::End)))
}

/// Follows the chain and reports the first wrong place. Writes nothing.
///
/// # Errors
///
/// When the database fails.
pub async fn verify(session: &Session, from: From) -> Result<Verdict, DbErr> {
    let stored = state(session).await?;
    let (mut walk, mut broken) = start(session, &stored, from).await?;
    while broken.is_none() {
        let rows = ai_audit::Entity::find()
            .filter(ai_audit::Column::Seq.gt(walk.seq))
            .order_by_asc(ai_audit::Column::Seq)
            .limit(BATCH)
            .all(session)
            .await?;
        if rows.is_empty() {
            broken = end_fault(session, &mut walk, &stored).await?;
            break;
        }
        for row in rows {
            broken = walk.step(session, row).await?;
            if broken.is_some() {
                break;
            }
        }
        // the rest of the board gets its turn between two batches
        tokio::task::yield_now().await;
    }
    let entries = ai_audit::Entity::find().filter(ai_audit::Column::Seq.gt(stored.baseline_seq)).count(session).await?;
    Ok(Verdict { broken, entries, good: (walk.seq, walk.hash) })
}

/// Whether the state says that a check runs now.
pub fn is_running(state: &ai_audit_state::Model, now: DateTime<Utc>) -> bool {
    let stale = time::iso(&(now - Duration::minutes(STALE_RUN_MINUTES)));
    state.running_at.as_ref().is_some_and(|at| *at > stale)
}

/// Writes down that a check starts. `false` when one runs already.
///
/// # Errors
///
/// When the database fails.
pub async fn begin_check() -> Result<bool, DbErr> {
    let session = database::session();
    let stored = audit::lock_state(&session).await?;
    let now = time::now();
    if is_running(&stored, now) {
        session.commit().await?;
        return Ok(false);
    }
    let mut row = kb_db::edit(stored);
    row.running_at = Set(Some(time::iso(&now)));
    row.update(&session).await?;
    session.commit().await?;
    Ok(true)
}

/// What a finished check leaves to do.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Checked {
    /// A wrong place nobody was told of yet.
    pub to_tell: Option<Broken>,
}

/// Runs the check [`begin_check`] announced and writes down what it found.
///
/// # Errors
///
/// When the database fails; the state then says that the check could not be finished.
pub async fn finish_check(from: From) -> Result<Checked, DbErr> {
    let session = database::session();
    let verdict = verify(&session, from).await;
    let session = database::session();
    let stored = audit::lock_state(&session).await?;
    let told = stored.notified.clone();
    let mut row = kb_db::edit(stored);
    row.running_at = Set(None);
    let out = match verdict {
        Ok(verdict) => {
            row.state = Set(if verdict.broken.is_some() { BROKEN } else { "ok" }.to_string());
            row.checked_at = Set(Some(time::now_iso()));
            row.failed_at = Set(None);
            row.checked_entries = Set(Some(i32::try_from(verdict.entries).unwrap_or(i32::MAX)));
            row.broken = Set(verdict.broken.as_ref().map(|b| pyjson::dumps(&json!(b))));
            row.good_seq = Set(verdict.good.0);
            row.good_hash = Set(verdict.good.1);
            if verdict.broken.is_none() {
                // the same place may go wrong again, and is news then
                row.notified = Set(None);
            }
            let to_tell = verdict.broken.filter(|b| told.as_deref() != Some(b.key().as_str()));
            Ok(Checked { to_tell })
        }
        // what the check before found still stands
        Err(why) => {
            row.failed_at = Set(Some(time::now_iso()));
            Err(why)
        }
    };
    row.update(&session).await?;
    session.commit().await?;
    out
}

/// Notes that the admins were told of a wrong place.
///
/// # Errors
///
/// When the database fails.
pub async fn mark_told(broken: &Broken) -> Result<(), DbErr> {
    let session = database::session();
    let mut row = kb_db::edit(audit::lock_state(&session).await?);
    row.notified = Set(Some(broken.key()));
    row.update(&session).await?;
    session.commit().await
}

/// The day whose turn at `hour` has come last, on the clock of this computer.
pub fn due_day(now: DateTime<Local>, hour: u32) -> NaiveDate {
    let today = now.date_naive();
    if now.hour() >= hour { today } else { today - Days::new(1) }
}

/// The next time `hour` comes, as the board stores times.
pub fn next_at(now: DateTime<Local>, hour: u32) -> String {
    let day = due_day(now, hour) + Days::new(1);
    let naive = day.and_hms_opt(hour, 0, 0).unwrap_or_default();
    // an hour a clock change skips: the hour after it
    let local = Local
        .from_local_datetime(&naive)
        .earliest()
        .or_else(|| Local.from_local_datetime(&(naive + Duration::hours(1))).earliest());
    time::iso(&local.map_or_else(time::now, |t| t.with_timezone(&Utc)))
}

/// One of the two daily jobs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Job {
    /// The check of the chain, at [`CHECK_HOUR`].
    Check,
    /// The emptying of old texts, at [`EMPTY_HOUR`].
    Empty,
}

/// Takes today's turn of a job for this process. `false` when it was taken, and on the very first look of a new log,
/// which only notes the day, so that the first turn comes at the job's hour.
///
/// # Errors
///
/// When the database fails.
pub async fn claim(job: Job) -> Result<bool, DbErr> {
    let hour = match job {
        Job::Check => CHECK_HOUR,
        Job::Empty => EMPTY_HOUR,
    };
    let day = due_day(time::local_now(), hour).to_string();
    let taken = |stored: &ai_audit_state::Model| match job {
        Job::Check => stored.check_day.clone(),
        Job::Empty => stored.empty_day.clone(),
    };
    // a day further ahead than tomorrow was noted by a clock that was wrong: it does not count
    let latest = due_day(time::local_now(), hour).checked_add_days(Days::new(1)).map(|d| d.to_string());
    let done = |d: &String| *d >= day && latest.as_ref().is_none_or(|latest| d <= latest);
    // a look without the lock first: this is asked many times a day
    if taken(&state(&database::session()).await?).is_some_and(|d| done(&d)) {
        return Ok(false);
    }
    let session = database::session();
    let stored = audit::lock_state(&session).await?;
    let before = taken(&stored);
    if before.as_ref().is_some_and(done) {
        session.commit().await?;
        return Ok(false);
    }
    let mut row = kb_db::edit(stored);
    match job {
        Job::Check => row.check_day = Set(Some(day)),
        Job::Empty => row.empty_day = Set(Some(day)),
    }
    row.update(&session).await?;
    session.commit().await?;
    Ok(before.is_some())
}

/// The days a project confirmed for the texts of its log; `None` when nobody did, so nothing is emptied.
pub fn confirmed_days(settings: &ai_project_settings::Model) -> Option<i32> {
    settings.audit_retention_confirmed.as_ref().map(|_| settings.audit_retention_days.unwrap_or(0))
}

/// Who confirmed the days, and when.
pub fn confirmed_by(settings: &ai_project_settings::Model) -> Option<Map<String, Value>> {
    serde_json::from_str(settings.audit_retention_confirmed.as_deref()?).ok()
}

/// The two ages an entry of a project is measured against.
struct Cutoffs {
    before: String,
    refusals_before: String,
}

fn cutoffs(now: DateTime<Utc>, days: i32) -> Cutoffs {
    let days = i64::from(days);
    Cutoffs {
        before: time::iso(&(now - Duration::days(days))),
        refusals_before: time::iso(&(now - Duration::days(days.max(PROTECTED_DAYS)))),
    }
}

/// The entries of a project whose text the job may empty, whatever their age. Entries in the old form of hash after
/// the baseline stay whole, as do the job's own entries.
fn may_empty(project_id: &str, baseline: i32) -> Condition {
    Condition::all()
        .add(ai_audit::Column::ProjectId.eq(project_id))
        .add(ai_audit::Column::EmptiedAt.is_null())
        .add(ai_audit::Column::Action.ne(LOG_EMPTIED))
        .add(ai_audit::Column::Detail.is_not_in([EMPTY, ""]))
        .add(Condition::any().add(ai_audit::Column::ContentHash.is_not_null()).add(ai_audit::Column::Seq.lte(baseline)))
}

fn refusals() -> Condition {
    Condition::any().add(ai_audit::Column::Result.is_in(PROTECTED_RESULTS)).add(ai_audit::Column::Action.eq(INJECTION))
}

fn old_enough(cut: &Cutoffs) -> Condition {
    Condition::any()
        .add(Condition::all().add(refusals().not()).add(ai_audit::Column::CreatedAt.lt(cut.before.as_str())))
        .add(Condition::all().add(refusals()).add(ai_audit::Column::CreatedAt.lt(cut.refusals_before.as_str())))
}

/// What a number of days would empty.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Preview {
    /// The entries that are old enough now.
    pub would_empty: u64,
    /// When none is old enough: when the first one will be.
    pub first_at: Option<String>,
}

/// What `days` would empty in a project (0: keep everything, so nothing).
///
/// # Errors
///
/// When the database fails.
pub async fn preview(session: &Session, project_id: &str, days: i32) -> Result<Preview, DbErr> {
    if days == 0 {
        return Ok(Preview { would_empty: 0, first_at: None });
    }
    let baseline = state(session).await?.baseline_seq;
    let now = time::now();
    let would_empty = ai_audit::Entity::find()
        .filter(may_empty(project_id, baseline))
        .filter(old_enough(&cutoffs(now, days)))
        .count(session)
        .await?;
    if would_empty > 0 {
        return Ok(Preview { would_empty, first_at: None });
    }
    let oldest: Option<String> = ai_audit::Entity::find()
        .filter(may_empty(project_id, baseline))
        .filter(refusals().not())
        .order_by_asc(ai_audit::Column::CreatedAt)
        .select_only()
        .column(ai_audit::Column::CreatedAt)
        .into_tuple()
        .one(session)
        .await?;
    let written = oldest.and_then(|at| DateTime::parse_from_rfc3339(&at).ok()).map_or(now, |at| at.with_timezone(&Utc));
    Ok(Preview { would_empty, first_at: Some(time::iso(&(written + Duration::days(i64::from(days))))) })
}

/// The answer to a choice of days.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Choice {
    /// The days are kept as confirmed.
    Kept,
    /// The number the person agreed to is not the number any more: nothing is saved, and they are asked again.
    Changed(Preview),
}

/// Confirms `days` (0: keep everything) for a project, by `by`, who agreed that `would_empty` entries are old enough.
///
/// Nothing is emptied here: the nightly job does it, at its next turn.
///
/// # Errors
///
/// When the database fails.
pub async fn choose(
    session: &Session,
    project_id: &str,
    days: i32,
    would_empty: u64,
    by: &str,
) -> Result<Choice, DbErr> {
    let now = preview(session, project_id, days).await?;
    if days > 0 && now.would_empty != would_empty {
        return Ok(Choice::Changed(now));
    }
    // tonight's turn has not come yet when nobody took one today: never empty in the minute of the choice
    claim(Job::Empty).await?;
    let confirmed = pyjson::dumps(&json!({"by": by, "at": time::now_iso()}));
    store::change_settings(session, project_id, |settings| {
        settings.audit_retention_days = Some(days);
        settings.audit_retention_confirmed = Some(confirmed);
        Ok::<_, DbErr>(())
    })
    .await?;
    Ok(Choice::Kept)
}

/// Empties the texts that are older than the days each project confirmed, and returns how many.
///
/// Each project's days and day are written into an entry of its own before a text goes, so that the check can tell a
/// stub of this job from an entry emptied by hand. Nothing is emptied when that entry cannot be written.
///
/// # Errors
///
/// When the database fails.
pub async fn empty_old() -> Result<u64, DbErr> {
    empty_old_at(time::now()).await
}

/// [`empty_old`] as at a given moment.
///
/// # Errors
///
/// When the database fails.
pub async fn empty_old_at(now: DateTime<Utc>) -> Result<u64, DbErr> {
    let session = database::session();
    let settings = ai_project_settings::Entity::find()
        .filter(ai_project_settings::Column::AuditRetentionConfirmed.is_not_null())
        .all(&session)
        .await?;
    let baseline = state(&session).await?.baseline_seq;
    let mut emptied = 0;
    for project in settings {
        let Some(days) = confirmed_days(&project).filter(|d| *d > 0) else { continue };
        let by = confirmed_by(&project).and_then(|said| said.get("by").cloned()).unwrap_or(Value::Null);
        match empty_project(&project.project_id, days, by, baseline, now).await {
            Ok(count) => emptied += count,
            // the other projects still have their turn
            Err(why) => tracing::warn!("The old texts of project {} were not emptied: {why}", project.project_id),
        }
    }
    Ok(emptied)
}

async fn empty_project(
    project_id: &str,
    days: i32,
    by: Value,
    baseline: i32,
    now: DateTime<Utc>,
) -> Result<u64, DbErr> {
    let session = database::session();
    let cut = cutoffs(now, days);
    let old: Vec<(String, String, Option<String>)> = ai_audit::Entity::find()
        .filter(may_empty(project_id, baseline))
        .filter(old_enough(&cut))
        .select_only()
        .column(ai_audit::Column::Id)
        .column(ai_audit::Column::Detail)
        .column(ai_audit::Column::ContentHash)
        .into_tuple()
        .all(&session)
        .await?;
    // a text somebody changed stays as it is, so that the check goes on naming it
    let whole = old.into_iter().filter(|(_, detail, hash)| hash.as_ref().is_none_or(|h| content_digest(detail) == *h));
    let ids: Vec<String> = whole.map(|(id, ..)| id).collect();
    if ids.is_empty() {
        return Ok(0);
    }
    let stamp = time::iso(&now);
    let detail = [
        ("days", json!(days)),
        ("by", by),
        ("day", json!(time::local_now().date_naive().to_string())),
        ("count", json!(ids.len())),
        ("before", json!(cut.before)),
        ("refusals_before", json!(cut.refusals_before)),
        ("stamp", json!(stamp)),
    ];
    let detail = detail.into_iter().map(|(key, value)| (key.to_string(), value)).collect();
    if audit::record(project_id, LOG_EMPTIED, "info", Entry { detail, ..Entry::default() }).await.is_none() {
        return Ok(0);
    }
    for some in ids.chunks(BATCH as usize / 2) {
        let session = database::session();
        ai_audit::Entity::update_many()
            .col_expr(ai_audit::Column::Detail, Expr::value(EMPTY))
            .col_expr(ai_audit::Column::EmptiedAt, Expr::value(stamp.as_str()))
            .filter(ai_audit::Column::Id.is_in(some.iter().map(String::as_str)))
            .exec(&session)
            .await?;
        session.commit().await?;
        tokio::task::yield_now().await;
    }
    Ok(ids.len() as u64)
}

/// The entry at a number, for a wrong place a reader may open.
///
/// # Errors
///
/// When the database fails.
pub async fn id_at(session: &Session, seq: i32) -> Result<Option<String>, DbErr> {
    Ok(entry_at(session, seq).await?.map(|row| row.id))
}
