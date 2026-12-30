//! `GET /api/home`: everything the Home screen shows, in one answer. It reads only.
//!
//! The answer has the shape of `design/home/home-snapshot.json`. [`board`] loads the rows once, and the other modules
//! work out one part of the answer each from them.

mod board;
mod cards;
mod lists;
mod release;
mod spend;

use std::collections::HashMap;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::sync::{Arc, LazyLock};
use std::time::{Duration, Instant};

use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use chrono::{DateTime, Datelike, Days, Utc};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::sync::Mutex;

use kb_base::error::Query;
use kb_base::{ApiError, ApiResult};

use board::{Board, Person};

/// The days the board's columns may look back when the request does not say.
const DEFAULT_DAYS: i64 = 7;
/// The days of tokens the answer always holds: the widget "Tokens this week" shows them whatever the period is.
const WEEK: i64 = 7;
/// The longest period a request may ask for.
const MOST_DAYS: i64 = 90;
/// The word that asks for every ticket, however old: what Home's "Show all" reads.
const ALL_DAYS: &str = "all";
/// How long one answer is given again to the same question, so that open pages asking at once cost one reading.
const KEPT_FOR: Duration = Duration::from_secs(1);

/// The query of `GET /api/home`, as text so that a wrong value is named in the 422.
#[derive(Debug, Deserialize)]
pub struct Params {
    project: Option<String>,
    days: Option<String>,
    since: Option<String>,
}

/// How far back a question looks.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
enum Period {
    /// The last so many days, 1 to [`MOST_DAYS`].
    Days(i64),
    /// Every ticket; the counts by day still stop at [`MOST_DAYS`].
    All,
}

impl Period {
    /// The days a count by day goes back.
    fn days(self) -> i64 {
        match self {
            Period::Days(days) => days,
            Period::All => MOST_DAYS,
        }
    }

    /// The oldest change a column still shows.
    fn from(self, now: DateTime<Utc>) -> DateTime<Utc> {
        match self {
            Period::Days(days) => now.checked_sub_days(Days::new(u64::try_from(days).unwrap_or(1))).unwrap_or(now),
            Period::All => DateTime::<Utc>::MIN_UTC,
        }
    }

    /// The period as the answer writes it back: the number, or the word.
    fn value(self) -> Value {
        match self {
            Period::Days(days) => json!(days),
            Period::All => json!(ALL_DAYS),
        }
    }
}

/// What a request asks for, once read.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct Asked {
    person: Person,
    project: Option<String>,
    days: Period,
    since: Option<DateTime<Utc>>,
}

#[derive(Debug)]
struct Answer {
    body: String,
    etag: String,
}

struct Stored {
    made: Instant,
    /// `events::published()` before the rows were read: a change announced since then is not in the answer.
    published: u64,
    answer: Arc<Answer>,
}

/// The place of one question's answer. Whoever asks the same waits on its lock while the answer is being made.
type Slot = Arc<Mutex<Option<Stored>>>;

static STORED: LazyLock<Mutex<HashMap<Asked, Slot>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

fn read(params: Params) -> Result<Asked, ApiError> {
    let days = match params.days.as_deref() {
        None => Period::Days(DEFAULT_DAYS),
        Some(ALL_DAYS) => Period::All,
        Some(text) => {
            let days = text.parse::<i64>().ok().filter(|days| (1..=MOST_DAYS).contains(days));
            Period::Days(days.ok_or_else(|| {
                let msg = format!("Input should be a whole number from 1 to {MOST_DAYS}");
                ApiError::validation(&["query", "days"], msg, "int_range")
            })?)
        }
    };
    let since = match params.since.as_deref() {
        None => None,
        Some(text) => {
            // a year the answer cannot write back is no time either
            let read = kb_base::time::parse_query_datetime(text).map(|t| t.utc());
            Some(read.filter(|at| (1..=9999).contains(&at.year())).ok_or_else(|| {
                ApiError::validation(&["query", "since"], "Input should be a valid datetime", "datetime_parsing")
            })?)
        }
    };
    let project = params.project.filter(|id| !id.is_empty());
    Ok(Asked { person: Person::current(), project, days, since })
}

/// `GET /api/home?project=&days=&since=`: the answer the Home screen is drawn from, with an `ETag`.
///
/// `project` picks the board whose columns are shown (the first with open work when left out), `days` how far back the
/// columns and the token counts look (1 to 90, or `all` for every ticket), `since` the time the person was last here.
///
/// # Errors
/// 404 for a project that does not exist or that the person may not see, 422 for a value that cannot be read.
pub async fn get_home(headers: HeaderMap, Query(params): Query<Params>) -> ApiResult<Response> {
    let answer = answer_to(read(params)?).await?;
    let known = headers
        .get(header::IF_NONE_MATCH)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|sent| sent.split(',').any(|tag| tag.trim().trim_start_matches("W/") == answer.etag));
    let mut response = if known {
        StatusCode::NOT_MODIFIED.into_response()
    } else {
        ([(header::CONTENT_TYPE, "application/json")], answer.body.clone()).into_response()
    };
    if let Ok(value) = HeaderValue::from_str(&answer.etag) {
        response.headers_mut().insert(header::ETAG, value);
    }
    Ok(response)
}

async fn answer_to(asked: Asked) -> ApiResult<Arc<Answer>> {
    let slot = {
        let mut slots = STORED.lock().await;
        // drop the places of old answers that nobody is waiting on
        slots.retain(|_, slot| {
            Arc::strong_count(slot) > 1
                || slot.try_lock().is_ok_and(|stored| stored.as_ref().is_some_and(|s| s.made.elapsed() < KEPT_FOR))
        });
        slots.entry(asked.clone()).or_default().clone()
    };
    // an answer read after everything announced when the request came is complete for it
    let asked_at = kb_base::events::published();
    let mut stored = slot.lock().await;
    let fresh = |stored: &&Stored| stored.published >= asked_at && stored.made.elapsed() < KEPT_FOR;
    if let Some(stored) = stored.as_ref().filter(fresh) {
        return Ok(stored.answer.clone());
    }
    let published = kb_base::events::published();
    let answer = Arc::new(build(&asked).await?);
    *stored = Some(Stored { made: Instant::now(), published, answer: answer.clone() });
    Ok(answer)
}

async fn build(asked: &Asked) -> ApiResult<Answer> {
    let session = kb_db::session();
    let board = Board::load(&session, asked).await?;
    let chosen = board.chosen(asked.project.as_deref());
    let columns = cards::columns(&session, &board, chosen).await?;
    let project = chosen.map(|p| json!({"id": p.id, "name": p.name, "prefix": p.prefix}));
    let (waiting_on, waited) = lists::waiting_on(&board);
    let mut body = json!({
        "project": project,
        "projects": lists::projects(&board),
        "days": asked.days.value(),
        "columns": columns,
        "questions": board.questions,
        "reviews": lists::reviews(&board),
        "overdue": lists::overdue(&board),
        "next_up": lists::next_up(&board),
        "ready_to_close": lists::ready_to_close(&session, &board).await?,
        "waiting_on": waiting_on,
        "queue": release::queue(&session, &board).await?,
        "pulls": lists::pulls(&session, &board).await?,
        "recent": lists::recent(&session, &board).await?,
        "done_today": lists::done_today(&board),
        "people": lists::people(&board),
        "resting_teams": chosen.map_or_else(Vec::new, |p| lists::resting_teams(&board, &p.id)),
        "day": spend::day(&session, &board).await?,
        "usage": spend::usage(&session, &board).await?,
        "tokens_by_day": spend::tokens_by_day(&session, &board, asked.days.days().max(WEEK)).await?,
        "context": lists::context(&board),
        "release": release::current(&session, &board).await?,
        "away": asked.since.map(|since| lists::away(&board, since)),
        "board_ai": release::board_ai(&session, chosen.map(|p| p.id.as_str())).await?,
    });
    // only while there is one: Home loaded during the ten seconds of "Undo" still offers it
    if let Value::Object(fields) = &mut body
        && !board.answering.is_empty()
    {
        fields.insert("answering".into(), json!(board.answering));
    }
    // only when the list is cut, so that an answer without more to say keeps the keys of the sample
    if let Value::Object(fields) = &mut body
        && waited > fields["waiting_on"].as_array().map_or(0, Vec::len)
    {
        fields.insert("waiting_on_total".into(), json!(waited));
    }
    // the tag says whether anything but the time of asking changed
    let mut hasher = DefaultHasher::new();
    body.to_string().hash(&mut hasher);
    let etag = format!("\"home-{:016x}\"", hasher.finish());
    if let Value::Object(fields) = &mut body {
        fields.insert("at".into(), json!(board::stamp(board.now)));
    }
    Ok(Answer { body: body.to_string(), etag })
}
