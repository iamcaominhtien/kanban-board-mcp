//! The weekly digest of an Idea Space: what is stale, repeated or stuck, counted on this computer. When the project's
//! AI may answer, it adds one sentence. `digest_loop` writes one on Mondays from 9:00 local time to every project that
//! turned weekly grooming on. A digest is not a notification: nobody is pinged.

use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};

use chrono::{DateTime, Datelike, Days, NaiveDate, NaiveTime, TimeZone, Utc};
use kb_ai::store::loads;
use kb_base::{events, pyjson, time};
use kb_db::Session;
use kb_db::entities::{idea_ai_settings, idea_digest, idea_ticket, project, ticket};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ActiveModelTrait, ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect};
use kb_ideas::idea_similarity::pairs_that_look_the_same;
use kb_ideas::idea_space::{ListFilter, STALE_DAYS, WAITING_DAYS, list_ideas, warnings};
use kb_ideas::model::Idea;
use serde_json::{Map, Value, json};

use super::ideas::{Error, OPEN_STAGES_OFF, get_settings, require_for, turn};

/// The hour of Monday, local time, from which the week's digest is written.
const HOUR: u32 = 9;
/// How often the loop looks for a digest that is due.
const CHECK_EVERY: Duration = Duration::from_secs(3600);
/// How many titles or keys a finding names; the others are counted.
const NAMED: usize = 6;
/// The longest sentence kept of the AI's answer, in characters.
const NOTE_MAX: usize = 400;

/// A digest as the API shows it.
pub fn digest_out(d: &idea_digest::Model) -> Map<String, Value> {
    let mut out = Map::new();
    out.insert("id".into(), json!(d.id));
    out.insert("project_id".into(), if d.project_id.is_empty() { Value::Null } else { json!(d.project_id) });
    out.insert("text".into(), json!(d.text));
    out.insert("items".into(), loads(Some(if d.items.is_empty() { "[]" } else { d.items.as_str() }), json!([])));
    out.insert("ai".into(), json!(d.ai));
    out.insert("cost".into(), json!(d.cost));
    out.insert("ideas_read".into(), json!(d.ideas_read));
    out.insert("created_at".into(), json!(d.created_at));
    out
}

/// Takes out of a digest what there is nothing left to open: ideas deleted since it was written, their names too.
///
/// # Errors
/// When the database cannot be read.
pub async fn drop_gone_targets(session: &Session, digest: &mut Map<String, Value>) -> Result<(), DbErr> {
    let mut names: Vec<String> = Vec::new();
    if let Some(items) = digest.get_mut("items").and_then(Value::as_array_mut) {
        for item in items {
            let mut gone_here: Vec<String> = Vec::new();
            let Some(targets) = item.get_mut("targets").and_then(Value::as_array_mut) else { continue };
            let mut kept = Vec::with_capacity(targets.len());
            for target in targets.drain(..) {
                let gone = target["type"] == "idea"
                    && idea_ticket::Entity::find_by_id(target["id"].as_str().unwrap_or(""))
                        .one(session)
                        .await?
                        .is_none();
                if gone {
                    gone_here.extend(target["title"].as_str().filter(|t| !t.is_empty()).map(str::to_string));
                } else {
                    kept.push(target);
                }
            }
            *targets = kept;
            if let Some(text) = item.get("text").and_then(Value::as_str) {
                item["text"] = json!(unnamed(text, &gone_here));
            }
            names.extend(gone_here);
        }
    }
    if let Some(text) = digest.get("text").and_then(Value::as_str) {
        let text = unnamed(text, &names);
        digest.insert("text".into(), json!(text));
    }
    Ok(())
}

/// `text` with each of `titles` said as "a deleted idea", where it stands as a name in one of the findings' lists.
fn unnamed(text: &str, titles: &[String]) -> String {
    let mut out = text.to_string();
    for title in titles {
        for before in [": ", ", ", "; ", " / "] {
            for after in [",", ";", " / ", "."] {
                out = out.replace(&format!("{before}{title}{after}"), &format!("{before}a deleted idea{after}"));
            }
            // " and " ends a name only before the count of the rest: "Dark and light" is one title
            out = and_more(&out, &format!("{before}{title} and "), &format!("{before}a deleted idea and "));
        }
    }
    out
}

/// `text` with `from` replaced by `to` wherever a number and " more" follow it.
fn and_more(text: &str, from: &str, to: &str) -> String {
    let mut parts = text.split(from);
    let mut out = parts.next().unwrap_or_default().to_string();
    for part in parts {
        let rest = part.trim_start_matches(|c: char| c.is_ascii_digit());
        let counted = rest.len() < part.len() && rest.starts_with(" more");
        out += if counted { to } else { from };
        out += part;
    }
    out
}

/// The newest digest of a project (or of the ideas with no project).
pub async fn latest_digest(session: &Session, project_id: Option<&str>) -> Result<Option<idea_digest::Model>, DbErr> {
    let newest = || {
        idea_digest::Entity::find()
            .filter(idea_digest::Column::ProjectId.eq(project_id.unwrap_or("")))
            .order_by_desc(idea_digest::Column::CreatedAt)
            .limit(1)
    };
    // one dated ahead of the clock was written before the clock was set back: it must not hide the newer ones
    let soon = time::iso(&(kb_base::time::now() + chrono::Duration::minutes(5)));
    match newest().filter(idea_digest::Column::CreatedAt.lte(soon)).one(session).await? {
        Some(digest) => Ok(Some(digest)),
        None => newest().one(session).await,
    }
}

// --------------------------------------------------------------------------- the findings

/// "A, B and 3 more" of names, with `sep` between them.
fn named(names: &[String], sep: &str) -> String {
    let shown = names.iter().take(NAMED).cloned().collect::<Vec<_>>().join(sep);
    match names.len().saturating_sub(NAMED) {
        0 => shown,
        more => format!("{shown} and {more} more"),
    }
}

/// One finding: its kind, the ideas it is about, its line, and what its Review opens.
fn finding(kind: &str, idea_ids: &[&str], text: String, targets: Vec<Value>) -> Value {
    json!({"kind": kind, "idea_ids": idea_ids, "text": text, "targets": targets})
}

fn idea_target(idea: &Idea) -> Value {
    json!({"type": "idea", "id": idea.row.id, "title": idea.row.title})
}

/// A finding about whole ideas: `text` is given their count and their names.
fn about_ideas(kind: &str, found: &[&Idea], text: impl Fn(usize, String) -> String) -> Option<Value> {
    if found.is_empty() {
        return None;
    }
    let ids: Vec<&str> = found.iter().map(|i| i.row.id.as_str()).collect();
    let titles: Vec<String> = found.iter().map(|i| i.row.title.clone()).collect();
    Some(finding(kind, &ids, text(found.len(), named(&titles, ", ")), found.iter().map(|i| idea_target(i)).collect()))
}

/// Whether the idea carries a warning of this kind ("stale:38").
fn warned(idea: &Idea, kind: &str) -> bool {
    warnings(idea).iter().any(|w| w.split(':').next() == Some(kind))
}

/// Whether an idea of the Inbox came back because its park-until date came (Triage marks it "Back from parked").
fn back_from_parked(idea: &Idea) -> bool {
    let trail: Value = loads(Some(idea.row.activity_trail.as_str()), json!([]));
    trail.as_array().is_some_and(|entries| {
        entries.iter().any(|e| e["label"].as_str().is_some_and(|label| label.starts_with("Back in the Inbox")))
    })
}

/// The test tickets of `ideas` still to do that nobody has: (key, title), each once.
async fn tests_with_no_owner(session: &Session, ideas: &[Idea]) -> Result<Vec<(String, String)>, DbErr> {
    let mut seen = HashSet::new();
    let mut ids: Vec<String> = ideas
        .iter()
        .flat_map(Idea::assumptions)
        .filter(|a| matches!(a.status.as_str(), "untested" | "testing"))
        .filter_map(|a| a.test_ticket_id.clone())
        .filter(|id| !id.is_empty() && seen.insert(id.clone()))
        .collect();
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    // KAN-9 before KAN-12
    ids.sort_by(|a, b| (a.len(), a).cmp(&(b.len(), b)));
    let rows = ticket::Entity::find().filter(ticket::Column::Id.is_in(ids.clone())).all(session).await?;
    let free: HashMap<String, String> = rows
        .into_iter()
        .filter(|t| t.assignee.as_deref().is_none_or(str::is_empty) && !matches!(t.status.as_str(), "done" | "wont_do"))
        .map(|t| (t.id, t.title))
        .collect();
    Ok(ids.into_iter().filter_map(|id| free.get(&id).map(|title| (id.clone(), title.clone()))).collect())
}

/// What the digest points out about the open `ideas`, with no model: stale ones, pairs that look the same, tests with
/// no owner, parked ideas whose date has come, and ideas waiting too long in the Inbox. Each is
/// `{kind, idea_ids, text, targets}`.
async fn findings(session: &Session, ideas: &[Idea]) -> Result<Vec<Value>, Error> {
    let by_id: HashMap<&str, &Idea> = ideas.iter().map(|i| (i.row.id.as_str(), i)).collect();
    let mut out = Vec::new();

    let stale: Vec<&Idea> = ideas.iter().filter(|i| warned(i, "stale")).collect();
    out.extend(about_ideas("stale", &stale, |n, names| {
        let what = if n == 1 { "idea is" } else { "ideas are" };
        format!("{n} {what} stale (no change for {STALE_DAYS} days or more): {names}.")
    }));

    let shaping: Vec<Idea> =
        ideas.iter().filter(|i| matches!(i.row.stage.as_str(), "inbox" | "exploring" | "ready")).cloned().collect();
    let same = pairs_that_look_the_same(session, &shaping).await.map_err(|e| Error::Other(e.to_string()))?;
    let pairs: Vec<(&Idea, &Idea)> =
        same.iter().filter_map(|(a, b)| Some((*by_id.get(a.as_str())?, *by_id.get(b.as_str())?))).collect();
    if !pairs.is_empty() {
        let names: Vec<String> = pairs.iter().map(|(a, b)| format!("{} / {}", a.row.title, b.row.title)).collect();
        let what = if pairs.len() == 1 { "pair looks" } else { "pairs look" };
        let mut seen = HashSet::new();
        let both: Vec<&Idea> =
            pairs.iter().flat_map(|(a, b)| [*a, *b]).filter(|i| seen.insert(i.row.id.as_str())).collect();
        let ids: Vec<&str> = both.iter().map(|i| i.row.id.as_str()).collect();
        let text = format!("{} {what} the same: {}.", pairs.len(), named(&names, "; "));
        out.push(finding("merge", &ids, text, both.iter().map(|i| idea_target(i)).collect()));
    }

    let tests = tests_with_no_owner(session, ideas).await?;
    if !tests.is_empty() {
        let keys: Vec<String> = tests.iter().map(|(id, _)| id.clone()).collect();
        let what = if tests.len() == 1 { "test has" } else { "tests have" };
        let targets = tests.iter().map(|(id, title)| json!({"type": "ticket", "id": id, "title": title})).collect();
        out.push(finding("tests", &[], format!("{} {what} no owner: {}.", tests.len(), named(&keys, ", ")), targets));
    }

    let (due, inbox): (Vec<&Idea>, Vec<&Idea>) =
        ideas.iter().filter(|i| i.row.stage == "inbox").partition(|i| back_from_parked(i));
    out.extend(about_ideas("parked", &due, |n, names| {
        let what = if n == 1 { "parked idea is" } else { "parked ideas are" };
        format!("{n} {what} due: {names}.")
    }));
    let waiting: Vec<&Idea> = inbox.into_iter().filter(|i| warned(i, "waiting")).collect();
    out.extend(about_ideas("waiting", &waiting, |n, names| {
        let what = if n == 1 { "idea has" } else { "ideas have" };
        format!("{n} {what} waited in the Inbox for {WAITING_DAYS} days or more: {names}.")
    }));
    Ok(out)
}

// --------------------------------------------------------------------------- writing one

/// The one sentence the AI adds under `found`, with what it cost; None when the AI may not or could not answer.
async fn sentence(
    session: &Session,
    project_id: Option<&str>,
    found: &[Value],
    person: &str,
    run_kind: &str,
) -> Result<(Option<String>, f64), Error> {
    let booking = require_for(session, project_id, Some("weekly_grooming"), run_kind).await?;
    let mut inputs = Map::new();
    let lines: Vec<Value> = found.iter().map(|f| json!({"kind": f["kind"], "text": f["text"]})).collect();
    inputs.insert("findings".into(), Value::Array(lines));
    let name = format!("idea-digest:{}", project_id.unwrap_or("none"));
    let out = turn(&booking, project_id, &name, "idea-digest", inputs, person, false).await?;
    // an answer that is not the JSON that was asked for says nothing a person can use
    let data = out.data();
    let text = data.get("text").and_then(Value::as_str).unwrap_or("");
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let text: String = text.trim_start_matches(['-', '*', '#', ' ']).chars().take(NOTE_MAX).collect();
    Ok(((!text.is_empty()).then_some(text), out.cost))
}

/// Writes a digest as of `now`. The findings are kept first, so a turn that fails or is cut short neither loses the
/// digest nor makes it come twice. `id` is the row's id (None: a fresh one).
async fn write<Tz: TimeZone>(
    session: &Session,
    project_id: Option<&str>,
    person: &str,
    run_kind: &str,
    now: &DateTime<Tz>,
    id: Option<String>,
) -> Result<idea_digest::Model, Error> {
    let project_id = project_id.filter(|p| !p.is_empty());
    let scope = if project_id.is_some() { "project" } else { "none" };
    let filter = ListFilter { project_id, scope, sort: "updated", ..ListFilter::default() };
    let mut ideas = list_ideas(session, &filter).await.map_err(|e| Error::Other(e.to_string()))?;
    ideas.retain(|i| !OPEN_STAGES_OFF.contains(&i.row.stage.as_str()));
    let found = findings(session, &ideas).await?;

    let what = if ideas.len() == 1 { "idea" } else { "ideas" };
    let mut text = format!("**Weekly digest** · read {} {what}\n", ideas.len());
    if found.is_empty() {
        text.push_str("\n- Nothing needs attention this week.");
    }
    for f in &found {
        text.push_str(&format!("\n- {}", f["text"].as_str().unwrap_or("")));
    }
    let mut row = idea_digest::new();
    if let Some(id) = id {
        row.id = Set(id);
    }
    row.project_id = Set(project_id.unwrap_or("").to_string());
    row.text = Set(text.clone());
    row.items = Set(pyjson::dumps(&found));
    row.ideas_read = Set(i32::try_from(ideas.len()).unwrap_or(i32::MAX));
    row.created_at = Set(time::iso(&now.with_timezone(&Utc)));
    let row = row.insert(session).await?;
    session.commit().await?;
    if found.is_empty() {
        return Ok(row);
    }
    let (note, cost) = match sentence(session, project_id, &found, person, run_kind).await {
        Ok(said) => said,
        Err(err) => {
            tracing::info!(target: "kanban.ai.ideas", "The weekly digest has no AI sentence: {err}");
            return Ok(row);
        }
    };
    let mut changed = kb_db::edit(row);
    changed.cost = Set(cost.into());
    if let Some(note) = note {
        changed.ai = Set(true);
        changed.text = Set(format!("{text}\n\n{note}"));
    }
    let row = changed.update(session).await?;
    session.commit().await?;
    Ok(row)
}

/// Write the digest now, because `person` asked for it.
pub async fn groom(session: &Session, project_id: Option<&str>, person: &str) -> Result<idea_digest::Model, Error> {
    write(session, project_id, person, "person", &kb_base::time::local_now(), None).await
}

// --------------------------------------------------------------------------- Mondays at 9:00

/// `HOUR` o'clock of `day` in the time zone of `now` (the first moment after it on a day whose clock skips it).
fn at_hour<Tz: TimeZone>(now: &DateTime<Tz>, day: NaiveDate) -> Option<DateTime<Tz>> {
    let wanted = day.and_time(NaiveTime::from_hms_opt(HOUR, 0, 0)?);
    let zone = now.timezone();
    zone.from_local_datetime(&wanted)
        .earliest()
        .or_else(|| zone.from_local_datetime(&(wanted + chrono::Duration::hours(1))).earliest())
}

/// The last Monday 9:00 that has come by `now`, in the time zone of `now`.
fn last_due<Tz: TimeZone>(now: &DateTime<Tz>) -> Option<DateTime<Tz>> {
    let today = now.date_naive();
    let monday = today.checked_sub_days(Days::new(u64::from(today.weekday().num_days_from_monday())))?;
    let due = at_hour(now, monday)?;
    if due <= *now { Some(due) } else { at_hour(now, monday.checked_sub_days(Days::new(7))?) }
}

/// How long the loop waits after `now`: an hour, or less when Monday 9:00 comes sooner.
fn next_check<Tz: TimeZone>(now: &DateTime<Tz>) -> Duration {
    let next = last_due(now)
        .and_then(|due| at_hour(now, due.date_naive().checked_add_days(Days::new(7))?))
        .and_then(|next| (next - now.clone()).to_std().ok());
    // a second later, so the clock has surely passed it
    next.map_or(CHECK_EVERY, |left| CHECK_EVERY.min(left + Duration::from_secs(1)))
}

/// Writes the digest of the week to every project that has weekly grooming and AI help on and has none yet, as of
/// `now` (its time zone says when it is Monday 9:00). A Monday that passed while the board was off is made up for once;
/// one from before grooming was turned on is not. Returns how many were written.
pub async fn run_due_digests<Tz: TimeZone>(now: DateTime<Tz>) -> Result<usize, Error> {
    let Some(due) = last_due(&now) else { return Ok(0) };
    let started = Instant::now();
    let session = kb_db::session();
    let settings = idea_ai_settings::Entity::find()
        .filter(idea_ai_settings::Column::Enabled.eq(true))
        .filter(idea_ai_settings::Column::WeeklyGrooming.eq(true))
        .order_by_asc(idea_ai_settings::Column::ProjectId)
        .all(&session)
        .await?;
    let mut written = 0;
    for row in settings {
        // the turns of the projects before this one took their time, and somebody may have used it
        let passed = chrono::Duration::from_std(started.elapsed()).unwrap_or_default();
        let project_id = Some(row.project_id.as_str()).filter(|p| !p.is_empty());
        match write_due(project_id, &(now.clone() + passed), &due).await {
            Ok(true) => {
                written += 1;
                events::publish(events::INVALIDATE, &[]).await;
            }
            Ok(false) => {}
            // the other projects still get theirs, and this one is tried again at the next check
            Err(err) => {
                tracing::error!(target: "kanban.ai.ideas", "The weekly digest of '{}' failed: {err}", row.project_id);
            }
        }
    }
    Ok(written)
}

/// Writes the digest a project is due since `due`, unless it has one from between `due` and `now` or its weekly run is
/// not on since before `due`. False when there was nothing to write.
async fn write_due<Tz: TimeZone>(
    project_id: Option<&str>,
    now: &DateTime<Tz>,
    due: &DateTime<Tz>,
) -> Result<bool, Error> {
    let session = kb_db::session();
    let (from, until) = (time::iso(&due.with_timezone(&Utc)), time::iso(&now.with_timezone(&Utc)));
    let settings = get_settings(&session, project_id).await?;
    let on = settings.enabled && settings.weekly_grooming;
    if !on || settings.weekly_grooming_at.is_some_and(|since| since > from) {
        return Ok(false);
    }
    if let Some(id) = project_id
        && project::Entity::find_by_id(id).one(&session).await?.is_none()
    {
        return Ok(false);
    }
    // the id names the week, so of two servers on one database only the first writes it
    let id = format!("weekly-{}-{}", due.date_naive(), project_id.unwrap_or("none"));
    let of_this_week = idea_digest::Entity::find()
        .filter(idea_digest::Column::ProjectId.eq(project_id.unwrap_or("")))
        .filter(idea_digest::Column::CreatedAt.between(from, until))
        .limit(1)
        .one(&session)
        .await?;
    if of_this_week.is_some() || idea_digest::Entity::find_by_id(&id).one(&session).await?.is_some() {
        return Ok(false);
    }
    match write(&session, project_id, "system", "schedule", now, Some(id.clone())).await {
        Ok(_) => Ok(true),
        Err(err) => match idea_digest::Entity::find_by_id(&id).one(&kb_db::session()).await? {
            Some(_) => Ok(false),
            None => Err(err),
        },
    }
}

/// Looks for due digests at start, every hour and at Monday 9:00, until the task is aborted.
pub async fn digest_loop() {
    loop {
        if let Err(err) = run_due_digests(kb_base::time::local_now()).await {
            tracing::error!(target: "kanban.ai.ideas", "Looking for due weekly digests failed: {err}");
        }
        tokio::time::sleep(time::nap(next_check(&kb_base::time::local_now()))).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_deleted_idea_is_not_named_and_no_other_name_is_touched() {
        let text = "3 ideas are stale: Dark, Dark mode, Offline. 1 pair looks the same: Dark / Dark mode.";
        assert_eq!(
            unnamed(text, &["Dark".to_string()]),
            "3 ideas are stale: a deleted idea, Dark mode, Offline. 1 pair looks the same: a deleted idea / Dark mode."
        );
        // the last name of a list that is cut
        assert_eq!(
            unnamed("stale: A, Dark and 3 more.", &["Dark".to_string()]),
            "stale: A, a deleted idea and 3 more."
        );
        assert_eq!(unnamed("stale: A, Dark and light.", &["Dark".to_string()]), "stale: A, Dark and light.");
    }

    fn at(text: &str) -> DateTime<chrono::FixedOffset> {
        DateTime::parse_from_rfc3339(text).expect("a time")
    }

    #[test]
    fn a_week_starts_on_monday_at_nine_local_time() {
        // 2026-12-28 is a Monday; 09:05 in Hanoi is still Monday 02:05 in UTC
        for (now, due) in [
            ("2026-12-28T09:05:00+07:00", "2026-12-28T09:00:00+07:00"),
            ("2026-12-28T09:00:00+07:00", "2026-12-28T09:00:00+07:00"),
            ("2026-12-28T08:55:00+07:00", "2026-12-21T09:00:00+07:00"),
            ("2027-01-03T23:59:00+07:00", "2026-12-28T09:00:00+07:00"),
        ] {
            assert_eq!(last_due(&at(now)), Some(at(due)), "{now}");
        }
    }

    #[test]
    fn the_loop_wakes_up_hourly_and_at_monday_nine() {
        assert_eq!(next_check(&at("2026-12-28T08:55:00+07:00")), Duration::from_secs(301));
        assert_eq!(next_check(&at("2026-12-28T09:05:00+07:00")), CHECK_EVERY);
        assert_eq!(next_check(&at("2026-12-24T12:00:00+07:00")), CHECK_EVERY);
    }

    #[test]
    fn a_long_list_of_names_is_cut_and_counted() {
        let names: Vec<String> = (1..=8).map(|n| format!("Ý tưởng {n}")).collect();
        assert!(named(&names, ", ").ends_with("Ý tưởng 6 and 2 more"));
        assert_eq!(named(&names[..2], " / "), "Ý tưởng 1 / Ý tưởng 2");
    }
}
