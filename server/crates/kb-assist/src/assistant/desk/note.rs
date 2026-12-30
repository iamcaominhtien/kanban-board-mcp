//! Board AI's block of the morning note (issue #540): one note in the morning, not two. When a release already has its
//! note today, the block is added to it; without one Board AI writes its own. Its time is the project's `morning_note`;
//! empty means no note.

use chrono::{DateTime, FixedOffset, NaiveTime, Timelike};
use kb_base::time;
use kb_db::entities::{ai_project_settings, notification, project, release};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect};
use kb_db::{Session, database};
use serde_json::{Map, Value, json};

use super::super::round::{self, config};
use super::words;

/// How long the note waits for the round or for the release's note that are due at about the same time, in minutes.
const WAIT_MINUTES: i64 = 10;
/// The newest notes looked at for today's.
const NOTES_READ: u64 = 100;
/// What the block of Board AI is called inside the note's `blocks`.
const BLOCK: &str = "board-ai";

/// Writes the block of every project that is due, one project after the other.
///
/// # Errors
/// A database error.
pub async fn sweep() -> Result<(), DbErr> {
    let ids: Vec<String> = project::Entity::find()
        .select_only()
        .column(project::Column::Id)
        .order_by_asc(project::Column::Id)
        .into_tuple()
        .all(&database::session())
        .await?;
    for project_id in ids {
        if let Err(err) = write_for(&project_id).await {
            tracing::warn!(target: "kanban.ai.round", "The morning note of {project_id} was not written: {err}");
        }
    }
    Ok(())
}

fn mark_key(project_id: &str) -> String {
    format!("board_note:{project_id}")
}

/// Why nothing was written, when the database or the notifications fail.
fn other(err: impl std::fmt::Display) -> DbErr {
    DbErr::Custom(err.to_string())
}

async fn global(session: &Session, key: &str) -> Result<Value, DbErr> {
    let all = kb_notify::global(session).await.map_err(other)?;
    Ok(all.get(key).cloned().unwrap_or(Value::Null))
}

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value.get(key).and_then(Value::as_str).unwrap_or_default()
}

/// The time of the note as minutes of the day; `None`: no note.
fn note_minutes(settings: Option<&ai_project_settings::Model>) -> Option<i64> {
    let ops = kb_ai::ops::get(settings);
    let (hour, minute) = ops.get("morning_note").and_then(Value::as_str).and_then(kb_ai::ops::note_time)?;
    Some(i64::from(hour * 60 + minute))
}

fn minutes_of(at: NaiveTime) -> i64 {
    i64::from(at.hour() * 60 + at.minute())
}

/// Whether the release's note of today is still to come: a release is past its draft and nobody has looked today.
async fn release_to_come(session: &Session, project_id: &str, today: &str) -> Result<bool, DbErr> {
    let going = release::Entity::find()
        .filter(release::Column::ProjectId.eq(project_id))
        .filter(release::Column::State.ne("draft"))
        .one(session)
        .await?;
    if going.is_none() {
        return Ok(false);
    }
    Ok(text(&global(session, &format!("morning_note:{project_id}")).await?, "day") != today)
}

/// Whether today's full round is due at about the time of the note and has not ended.
async fn round_to_come(
    session: &Session,
    project_id: &str,
    cfg: &config::Config,
    note: i64,
    local: &DateTime<FixedOffset>,
) -> Result<bool, DbErr> {
    let today = local.date_naive();
    if !cfg.works_on(today) || (minutes_of(cfg.time) - note).abs() > WAIT_MINUTES {
        return Ok(false);
    }
    let last = round::last_full(session, project_id).await?;
    let done = last.is_some_and(|r| {
        r.ended_at.is_some() && kb_ai::store::parse_iso(Some(&r.started_at)).is_some_and(|at| at.date_naive() >= today)
    });
    Ok(!done)
}

/// The release's note written today, for each person who has it.
async fn todays_notes(
    session: &Session,
    project_id: &str,
    local: &DateTime<FixedOffset>,
) -> Result<Vec<notification::Model>, DbErr> {
    let rows = notification::Entity::find()
        .filter(notification::Column::ProjectId.eq(project_id))
        .filter(notification::Column::Kind.eq("morning_note"))
        .order_by_desc(notification::Column::CreatedAt)
        .limit(NOTES_READ)
        .all(session)
        .await?;
    let today = local.date_naive();
    Ok(rows
        .into_iter()
        .filter(|r| {
            let at = kb_notify::helpers::local_of_iso(&r.created_at);
            at.is_some_and(|at| at.date_naive() == today)
        })
        .collect())
}

fn block(line: &str) -> Value {
    json!({"release": BLOCK, "team": "Board AI", "lines": [line]})
}

/// Adds the block to a note that is there, and points the note at the desk.
async fn add_to(session: &Session, row: notification::Model, project_id: &str, line: &str) -> Result<(), DbErr> {
    let mut data: Map<String, Value> = serde_json::from_str(&row.data).unwrap_or_default();
    let mut blocks = data.get("blocks").and_then(Value::as_array).cloned().unwrap_or_default();
    if blocks.iter().any(|b| text(b, "release") == BLOCK) {
        return Ok(());
    }
    blocks.push(block(line));
    data.insert("blocks".into(), Value::Array(blocks));
    data.insert("board".into(), json!(true));
    let body = format!("{}\n{line}", row.body);
    let mut changed = kb_db::edit(row);
    changed.data = Set(serde_json::to_string(&data).map_err(other)?);
    changed.body = Set(body);
    changed.target_kind = Set(Some("board_ai".into()));
    changed.target_id = Set(Some(project_id.to_string()));
    changed.updated_at = Set(time::now_iso());
    changed.update(session).await?;
    Ok(())
}

/// Board AI's own note.
async fn send(session: &Session, project_id: &str, line: &str, local: &DateTime<FixedOffset>) -> Result<(), DbErr> {
    let head = format!("Board AI, {}", words::head_of(local));
    let mut data = Map::new();
    data.insert("head".into(), json!(head));
    data.insert("board".into(), json!(true));
    data.insert("blocks".into(), json!([block(line)]));
    let fields = kb_notify::EmitFields {
        project_id: Some(project_id.to_string()),
        recipients: kb_notify::people(session).await.map_err(other)?,
        title: head,
        body: Some(line.to_string()),
        target_kind: Some("board_ai".into()),
        target_id: Some(project_id.to_string()),
        data: Some(data),
        ..Default::default()
    };
    kb_notify::emit("morning_note", Some(session), fields).await.map_err(other)?;
    Ok(())
}

/// The block of one project, when its time has come and nothing it waits for is still to come.
async fn write_for(project_id: &str) -> Result<(), DbErr> {
    let session = database::session();
    let local = kb_notify::local(&time::now());
    let today = local.date_naive().to_string();
    let mark = global(&session, &mark_key(project_id)).await?;
    if text(&mark, "day") == today {
        return Ok(());
    }
    let stored = config::stored(&session, project_id).await?;
    let cfg = config::Config::from_map(&stored);
    // nothing before the owner chose how much Board AI may do, and nothing after "Not here"
    if !cfg.on || stored.get("chosen").is_none_or(Value::is_null) {
        return Ok(());
    }
    let settings = ai_project_settings::Entity::find_by_id(project_id).one(&session).await?;
    let Some(note) = note_minutes(settings.as_ref()) else { return Ok(()) };
    let past = minutes_of(local.time()) - note;
    if past < 0 {
        return Ok(());
    }
    if past < WAIT_MINUTES
        && (round_to_come(&session, project_id, &cfg, note, &local).await?
            || release_to_come(&session, project_id, &today).await?)
    {
        return Ok(());
    }
    let counts = super::counts(&session, project_id).await?;
    let line = words::note_line(counts);
    // the same words as last time are nothing new
    let new = line.as_deref().filter(|line| *line != text(&mark, "line"));
    // the day is claimed before the note is told: a failure never writes it twice
    let value = json!({"day": today, "line": line.clone().unwrap_or_default()});
    kb_notify::set_global(&session, &[(mark_key(project_id).as_str(), value)]).await.map_err(other)?;
    session.commit().await?;
    let notes = todays_notes(&session, project_id, &local).await?;
    if notes.is_empty() {
        let Some(line) = new else { return Ok(()) };
        send(&session, project_id, line, &local).await?;
    } else {
        let Some(line) = line.as_deref() else { return Ok(()) };
        for row in notes {
            add_to(&session, row, project_id, line).await?;
        }
        session.commit().await?;
        kb_base::events::publish(kb_base::events::INVALIDATE, &[]).await;
    }
    session.commit().await
}
