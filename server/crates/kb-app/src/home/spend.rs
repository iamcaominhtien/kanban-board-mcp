//! What the teams spent and when they worked: the usage limits, the tokens of each day, and today's timeline.

use std::collections::{BTreeMap, HashMap, HashSet};

use chrono::{DateTime, Days, Duration, DurationRound, Local, NaiveDate, Timelike, Utc};
use serde_json::{Value, json};

use kb_base::ApiResult;
use kb_db::Session;
use kb_db::entities::{ai_account_state, ai_question, ai_usage, member};
use kb_db::sea_orm::{ColumnTrait, Condition, EntityTrait, QueryFilter, QuerySelect};

use super::board::{Board, Person, Run, hit_the_limit, local_hour, stamp, time};

/// The hour today's timeline starts at unless somebody worked before it.
const DAY_STARTS: u32 = 8;

/// The last reading of each account's usage limits, as `GET /ai/usage` gives it; an account never read is left out.
pub async fn usage(session: &Session, board: &Board) -> ApiResult<Vec<Value>> {
    let mut out = Vec::new();
    for account in kb_ai::quota::known(session).await? {
        let state = kb_ai::quota::state_or_default(session, &account.key).await?;
        let read = kb_ai::quota::usage(&state, board.now);
        if read.read_at.is_some() {
            // a window that has opened again reads as unused with no time: say when it opened
            let opened = read.five_hour.as_ref().is_some_and(|w| w.used == 0 && w.resets_at.is_none());
            let mut row = json!({"account": account.name, "five_hour": read.five_hour, "seven_day": read.seven_day,
                                 "read_at": read.read_at});
            if let Some(at) = state.five_hour_resets_at.as_deref().filter(|_| opened).and_then(time) {
                row["opened_at"] = json!(stamp(at));
            }
            out.push(row);
        }
    }
    Ok(out)
}

fn local_day(at: DateTime<Utc>) -> NaiveDate {
    at.with_timezone(&Local).date_naive()
}

/// Tokens read and written on each of the last `days` local days, today last; a run's cached tokens are left out (a
/// usage row of Board AI does not say how many of its tokens were cached).
///
/// An assistant's turn is written both as a usage row and as a run, so runs of assistants are not counted again.
pub async fn tokens_by_day(session: &Session, board: &Board, days: i64) -> ApiResult<Vec<Value>> {
    let today = local_day(board.now);
    let days = u64::try_from(days).unwrap_or(1);
    let mut totals: BTreeMap<NaiveDate, i64> =
        (0..days).filter_map(|back| today.checked_sub_days(Days::new(back))).map(|day| (day, 0)).collect();
    let visible: HashSet<&str> = board.projects.iter().map(|p| p.id.as_str()).collect();
    let mut add = |when: &str, tokens: i64| {
        if let Some(total) = time(when).and_then(|at| totals.get_mut(&local_day(at))) {
            *total += tokens;
        }
    };
    // a day more than asked, so that no zone of a stored time can cut a row off
    let earliest = (board.now - Duration::days(i64::try_from(days).unwrap_or(1) + 1)).format("%Y-%m-%d").to_string();
    let used: Vec<(String, i32, i32, String)> = ai_usage::Entity::find()
        .select_only()
        .columns([
            ai_usage::Column::ProjectId,
            ai_usage::Column::TokensIn,
            ai_usage::Column::TokensOut,
            ai_usage::Column::CreatedAt,
        ])
        .filter(ai_usage::Column::CreatedAt.gte(earliest))
        .into_tuple()
        .all(session)
        .await?;
    for (project, read, written, at) in used {
        if board.person == Person::Owner || visible.contains(project.as_str()) {
            add(&at, i64::from(read) + i64::from(written));
        }
    }
    for run in &board.runs {
        let at = run.started_at.as_deref().unwrap_or(&run.queued_at);
        // what came from the cache is in `tokens_in` and does not count
        let fresh = (run.tokens_in - run.tokens_cached.unwrap_or(0)).max(0);
        add(at, i64::from(fresh) + i64::from(run.tokens_out));
    }
    Ok(totals.into_iter().map(|(day, tokens)| json!({"day": day.to_string(), "tokens": tokens})).collect())
}

/// A stretch of time, start before end.
type Span = (DateTime<Utc>, DateTime<Utc>);

/// `span` without what `cuts` cover.
fn without(span: Span, cuts: &[Span]) -> Vec<Span> {
    let mut left = vec![span];
    for (from, to) in cuts {
        left = left
            .into_iter()
            .flat_map(|(start, end)| [(start, end.min(*from)), (start.max(*to), end)])
            .filter(|(start, end)| start < end)
            .collect();
    }
    left
}

/// Spans that overlap or touch as one.
fn joined(mut spans: Vec<Span>) -> Vec<Span> {
    spans.sort();
    let mut out: Vec<Span> = Vec::new();
    for span in spans {
        match out.last_mut() {
            Some(last) if span.0 <= last.1 => last.1 = last.1.max(span.1),
            _ => out.push(span),
        }
    }
    out
}

/// What one team did today, before it is cut to the timeline.
#[derive(Default)]
struct Team {
    ran: Vec<Span>,
    waited: Vec<Span>,
}

/// The teams by name, then member: two projects may each have a team of the same name.
type Teams = BTreeMap<(String, String), Team>;

fn row_of(member: &member::Model) -> (String, String) {
    (member.name.clone(), member.id.clone())
}

fn spans_of_runs(board: &Board, held: &[ai_account_state::Model], teams: &mut Teams) {
    // when each team began on each ticket: asked for every run the limit ended
    let mut began: HashMap<(&str, Option<&str>), Vec<DateTime<Utc>>> = HashMap::new();
    for run in &board.runs {
        if let Some(at) = run.started_at.as_deref().and_then(time) {
            began.entry((&run.member_id, run.ticket_id.as_deref())).or_default().push(at);
        }
    }
    for starts in began.values_mut() {
        starts.sort_unstable();
    }
    for run in &board.runs {
        let Some(row) = board.member(Some(&run.member_id)).map(row_of) else { continue };
        let started = run.started_at.as_deref().and_then(time);
        let ended = run.ended_at.as_deref().and_then(time);
        let last_output = run.last_output_at.as_deref().and_then(time);
        if let Some(started) = started {
            // a run that is back in the queue, or paused, worked only up to its last words
            let until = ended.or_else(|| Some(if at_it(run) { board.now } else { last_output? }));
            if let Some(until) = until {
                teams.entry(row.clone()).or_default().ran.push((started, until));
            }
        }
        let on_hold = board.window_of(run).is_some_and(|key| {
            held.iter().any(|state| state.key == key && kb_ai::quota::held(Some(state), None).is_some())
        });
        if run.state == "queued" && on_hold {
            let queued = time(&run.queued_at);
            if let Some(since) = started.and(last_output).max(queued) {
                teams.entry(row).or_default().waited.push((since, board.now));
            }
        } else if hit_the_limit(run) {
            let Some(ended) = ended else { continue };
            // until the same team went on with the same ticket
            let starts = began.get(&(run.member_id.as_str(), run.ticket_id.as_deref()));
            let next = starts.and_then(|starts| starts.get(starts.partition_point(|at| *at < ended)).copied());
            // without a next run it still waits only while the account is held: else nobody knows when it ended
            if let Some(until) = next.or_else(|| on_hold.then_some(board.now)) {
                teams.entry(row).or_default().waited.push((ended, until));
            }
        }
    }
}

/// Whether the run's CLI is on it now, or waits for an answer in the middle of it.
fn at_it(run: &Run) -> bool {
    matches!(run.state.as_str(), "starting" | "running" | "needs_input") && !run.paused
}

/// The time each question that stops a team waited for its answer.
async fn spans_of_questions(
    session: &Session,
    board: &Board,
    today: DateTime<Utc>,
    teams: &mut Teams,
) -> ApiResult<()> {
    let still_open = ai_question::Column::State.eq("open");
    let answered_today = ai_question::Column::AnsweredAt.gte(today.format("%Y-%m-%d").to_string());
    let rows = ai_question::Entity::find()
        .filter(ai_question::Column::Level.eq("stops"))
        .filter(Condition::any().add(still_open).add(answered_today))
        .all(session)
        .await?;
    let runs: BTreeMap<&str, &Run> = board.runs.iter().map(|r| (r.id.as_str(), r)).collect();
    for question in rows {
        let Some(run) = question.run_id.as_deref().and_then(|id| runs.get(id)) else { continue };
        let Some(team) = board.member(Some(&run.member_id)) else { continue };
        let Some(asked) = time(&question.asked_at) else { continue };
        let answered = question.answered_at.as_deref().and_then(time).unwrap_or(board.now);
        teams.entry(row_of(team)).or_default().waited.push((asked, answered));
    }
    Ok(())
}

/// Today's timeline: for each team, when it worked and when it waited for the person or for the usage limit.
pub async fn day(session: &Session, board: &Board) -> ApiResult<Value> {
    let midnight = local_hour(board.now, 0);
    let held = ai_account_state::Entity::find().all(session).await?;
    let mut teams = Teams::new();
    spans_of_runs(board, &held, &mut teams);
    spans_of_questions(session, board, midnight, &mut teams).await?;
    // what began before midnight and went on is today's from midnight on
    let first = teams
        .values()
        .flat_map(|team| team.ran.iter().chain(&team.waited))
        .filter(|span| span.1 > midnight)
        .map(|span| span.0.max(midnight))
        .min();
    let earliest = first.unwrap_or(board.now).min(board.now);
    // the full hour of the local clock: some zones are half an hour off
    let hour = local_hour(board.now, earliest.with_timezone(&Local).hour());
    let from = local_hour(board.now, DAY_STARTS).min(hour);
    // a span that goes on (it ends now) is drawn to the last full minute: the answer, and with it the `ETag`, then
    // changes once a minute while a team works, not at every asking; one begun since that minute is drawn to now
    let until = board.now.duration_trunc(Duration::minutes(1)).unwrap_or(board.now);
    let end = |start: DateTime<Utc>, end: DateTime<Utc>| match end {
        end if end < board.now => end,
        _ if start < until => until,
        _ => board.now,
    };
    // whole seconds, as the answer writes them: no span that starts where it ends
    let whole = |at: DateTime<Utc>| at.duration_trunc(Duration::seconds(1)).unwrap_or(at);
    let cut = |spans: Vec<Span>| {
        let cut = spans.into_iter().map(|(a, b)| (whole(a.max(from)), whole(end(a, b))));
        cut.filter(|(a, b)| a < b).collect::<Vec<_>>()
    };
    let mut rows = Vec::new();
    for ((name, _), team) in teams {
        let waited = joined(cut(team.waited));
        let worked = joined(cut(team.ran)).into_iter().flat_map(|span| without(span, &waited));
        let mut spans: Vec<(Span, &str)> = worked.map(|span| (span, "work")).collect();
        spans.extend(waited.iter().map(|span| (*span, "waited")));
        spans.sort();
        let spans: Vec<Value> =
            spans.into_iter().map(|((a, b), kind)| json!({"from": stamp(a), "to": stamp(b), "kind": kind})).collect();
        if !spans.is_empty() {
            rows.push(json!({"name": name, "spans": spans}));
        }
    }
    Ok(json!({"from": stamp(from), "rows": rows}))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(minute: i64) -> DateTime<Utc> {
        DateTime::UNIX_EPOCH + Duration::minutes(minute)
    }

    #[test]
    fn a_wait_is_cut_out_of_the_work_around_it() {
        assert_eq!(without((at(0), at(60)), &[(at(10), at(20))]), [(at(0), at(10)), (at(20), at(60))]);
        assert_eq!(without((at(0), at(60)), &[(at(0), at(90))]), []);
        assert_eq!(without((at(0), at(60)), &[(at(70), at(80))]), [(at(0), at(60))]);
    }

    #[test]
    fn spans_that_overlap_become_one() {
        let spans = vec![(at(20), at(30)), (at(0), at(10)), (at(10), at(15)), (at(25), at(40))];
        assert_eq!(joined(spans), [(at(0), at(15)), (at(20), at(40))]);
    }
}
