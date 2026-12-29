//! What the teams spent and when they worked: the usage limits, the tokens of each day, and today's timeline.

use std::collections::{BTreeMap, HashSet};

use chrono::{DateTime, Days, Duration, DurationRound, Local, NaiveDate, Utc};
use serde_json::{Value, json};

use kb_base::ApiResult;
use kb_db::Session;
use kb_db::entities::{ai_account_state, ai_question, ai_run, ai_usage};
use kb_db::sea_orm::{ColumnTrait, Condition, EntityTrait, QueryFilter, QuerySelect};

use super::board::{Board, Person, local_hour, stamp, time};

/// The hour today's timeline starts at unless somebody worked before it.
const DAY_STARTS: u32 = 8;

/// The last reading of each account's usage limits, as `GET /ai/usage` gives it; an account never read is left out.
pub async fn usage(session: &Session, board: &Board) -> ApiResult<Vec<Value>> {
    let mut out = Vec::new();
    for account in kb_ai::quota::known(session).await? {
        let state = kb_ai::quota::state_or_default(session, &account.key).await?;
        let read = kb_ai::quota::usage(&state, board.now);
        if read.read_at.is_some() {
            out.push(json!({"account": account.name, "five_hour": read.five_hour, "seven_day": read.seven_day,
                            "read_at": read.read_at}));
        }
    }
    Ok(out)
}

fn local_day(at: DateTime<Utc>) -> NaiveDate {
    at.with_timezone(&Local).date_naive()
}

/// Tokens read and written on each of the last `days` local days, today last.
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
        add(at, i64::from(run.tokens_in) + i64::from(run.tokens_out));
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

fn spans_of_runs(board: &Board, held: &[ai_account_state::Model], teams: &mut BTreeMap<String, Team>) {
    let name_of = |run: &ai_run::Model| board.member(Some(&run.member_id)).map(|m| m.name.clone());
    for run in &board.runs {
        let Some(name) = name_of(run) else { continue };
        let started = run.started_at.as_deref().and_then(time);
        let ended = run.ended_at.as_deref().and_then(time);
        if let Some(started) = started {
            teams.entry(name.clone()).or_default().ran.push((started, ended.unwrap_or(board.now)));
        }
        let key = kb_ai::quota::key_for(None, Some(run));
        let on_hold = held.iter().any(|state| state.key == key && kb_ai::quota::held(Some(state), None).is_some());
        if run.state == "queued" && on_hold {
            if let Some(queued) = time(&run.queued_at) {
                teams.entry(name).or_default().waited.push((queued, board.now));
            }
        } else if run.stop_code.as_deref() == Some("rate_limited") {
            let Some(ended) = ended else { continue };
            // until the same team went on with the same ticket
            let next = board
                .runs
                .iter()
                .filter(|other| other.member_id == run.member_id && other.ticket_id == run.ticket_id)
                .filter_map(|other| other.started_at.as_deref().and_then(time))
                .filter(|at| *at >= ended)
                .min();
            // without a next run it still waits only while the account is held: else nobody knows when it ended
            if let Some(until) = next.or_else(|| on_hold.then_some(board.now)) {
                teams.entry(name).or_default().waited.push((ended, until));
            }
        }
    }
}

/// The time each question that stops a team waited for its answer.
async fn spans_of_questions(
    session: &Session,
    board: &Board,
    today: DateTime<Utc>,
    teams: &mut BTreeMap<String, Team>,
) -> ApiResult<()> {
    let still_open = ai_question::Column::State.eq("open");
    let answered_today = ai_question::Column::AnsweredAt.gte(today.format("%Y-%m-%d").to_string());
    let rows = ai_question::Entity::find()
        .filter(ai_question::Column::Level.eq("stops"))
        .filter(Condition::any().add(still_open).add(answered_today))
        .all(session)
        .await?;
    let runs: BTreeMap<&str, &ai_run::Model> = board.runs.iter().map(|r| (r.id.as_str(), r)).collect();
    for question in rows {
        let Some(run) = question.run_id.as_deref().and_then(|id| runs.get(id)) else { continue };
        let Some(team) = board.member(Some(&run.member_id)) else { continue };
        let Some(asked) = time(&question.asked_at) else { continue };
        let answered = question.answered_at.as_deref().and_then(time).unwrap_or(board.now);
        teams.entry(team.name.clone()).or_default().waited.push((asked, answered));
    }
    Ok(())
}

/// Today's timeline: for each team, when it worked and when it waited for the person or for the usage limit.
pub async fn day(session: &Session, board: &Board) -> ApiResult<Value> {
    let midnight = local_hour(board.now, 0);
    let held = ai_account_state::Entity::find().all(session).await?;
    let mut teams: BTreeMap<String, Team> = BTreeMap::new();
    spans_of_runs(board, &held, &mut teams);
    spans_of_questions(session, board, midnight, &mut teams).await?;
    let first = teams
        .values()
        .flat_map(|team| team.ran.iter().chain(&team.waited))
        .map(|span| span.0)
        .filter(|start| *start >= midnight)
        .min();
    let earliest = first.unwrap_or(board.now).min(board.now);
    let hour = earliest.duration_trunc(Duration::hours(1)).unwrap_or(earliest);
    let from = local_hour(board.now, DAY_STARTS).min(hour);
    // a span that goes on ends at the last full minute: the answer, and with it the `ETag`, then changes once a minute
    // while a team works, not at every asking
    let until = board.now.duration_trunc(Duration::minutes(1)).unwrap_or(board.now);
    let cut = |spans: Vec<Span>| {
        spans.into_iter().map(|(a, b)| (a.max(from), b.min(until))).filter(|(a, b)| a < b).collect::<Vec<_>>()
    };
    let mut rows = Vec::new();
    for (name, team) in teams {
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
