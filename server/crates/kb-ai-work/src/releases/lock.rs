//! Which server works on the releases: one row in the database with the name of the server and a time. Several servers
//! may use one database; only the one that has the lock starts tickets and puts their code on a release branch. It
//! writes a new time while there is something to do; when it was killed, the time runs out and another one takes the
//! row.

use std::sync::{LazyLock, Mutex, PoisonError};

use chrono::{DateTime, Duration, Utc};
use kb_db::database;
use kb_db::entities::release_driver;
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{ActiveModelTrait, ActiveValue::Set, ColumnTrait, Condition, DbErr, EntityTrait, QueryFilter};

const ROW: &str = "driver";
/// How long the lock of a server that says nothing any more holds the others off.
const HOLDS_SECONDS: i64 = 30;
/// The lock is written again when it holds for less than this.
const RENEW_SECONDS: i64 = 20;

/// The name of this server.
static ME: LazyLock<String> = LazyLock::new(kb_base::time::uuid4_hex);

/// What this server knows of its lock.
#[derive(Default)]
struct Mine {
    /// How long it is ours; `None` when it is not.
    until: Option<DateTime<Utc>>,
    /// How often it was taken: from nobody, or from another server.
    turn: u64,
    /// It was given back for good: the board closes.
    closed: bool,
}

static MINE: LazyLock<Mutex<Mine>> = LazyLock::new(Mutex::default);

fn mine() -> std::sync::MutexGuard<'static, Mine> {
    MINE.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Lets this server take the lock (again).
pub(super) fn open() {
    mine().closed = false;
}

/// Takes the lock for this server, or keeps it. False: another server works on the releases, or this one closes.
///
/// # Errors
/// A database error.
pub async fn hold() -> Result<bool, DbErr> {
    Ok(turn().await?.is_some())
}

/// As [`hold`]; the number is the same for as long as no other server had the lock in between.
pub(super) async fn turn() -> Result<Option<u64>, DbErr> {
    let now = kb_base::time::now();
    {
        let mine = mine();
        if mine.closed {
            return Ok(None);
        }
        if mine.until.is_some_and(|until| until - now > Duration::seconds(RENEW_SECONDS)) {
            return Ok(Some(mine.turn));
        }
    }
    let until = now + Duration::seconds(HOLDS_SECONDS);
    let taken = write(now, until).await?;
    let mut mine = mine();
    mine.until = taken.map(|_| until);
    if taken == Some(Taken::New) {
        mine.turn += 1;
    }
    Ok(taken.map(|_| mine.turn))
}

/// How this server came to have the lock.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Taken {
    /// It had it before.
    Kept,
    New,
}

async fn write(now: DateTime<Utc>, until: DateTime<Utc>) -> Result<Option<Taken>, DbErr> {
    let session = database::session();
    let until = kb_base::time::iso(&until);
    let is_mine = Condition::all().add(release_driver::Column::Owner.eq(ME.as_str()));
    let is_over = Condition::all().add(release_driver::Column::ExpiresAt.lt(kb_base::time::iso(&now)));
    for (free, how) in [(is_mine, Taken::Kept), (is_over, Taken::New)] {
        let taken = release_driver::Entity::update_many()
            .col_expr(release_driver::Column::Owner, Expr::value(ME.as_str()))
            .col_expr(release_driver::Column::ExpiresAt, Expr::value(until.clone()))
            .filter(release_driver::Column::Id.eq(ROW))
            .filter(free)
            .exec(&session)
            .await?;
        session.commit().await?;
        if taken.rows_affected > 0 {
            return Ok(Some(how));
        }
    }
    // MariaDB counts only rows that got another value: one written twice in the same moment is still ours
    if let Some(row) = release_driver::Entity::find_by_id(ROW).one(&session).await? {
        return Ok((row.owner == *ME).then_some(Taken::Kept));
    }
    let row = release_driver::ActiveModel { id: Set(ROW.into()), owner: Set(ME.clone()), expires_at: Set(until) };
    let written = match row.insert(&session).await {
        Ok(_) => session.commit().await,
        Err(err) => Err(err),
    };
    match written {
        Ok(()) => Ok(Some(Taken::New)),
        Err(err) => {
            // another server wrote it first; the next look tells
            tracing::debug!(target: "kanban.ai.releases", "The lock of the releases was taken meanwhile: {err}");
            Ok(None)
        }
    }
}

/// Gives the lock back, so that another server need not wait until it runs out. This one takes it no more.
pub(super) async fn free() -> Result<(), DbErr> {
    {
        let mut mine = mine();
        mine.closed = true;
        mine.until = None;
    }
    let session = database::session();
    release_driver::Entity::delete_many()
        .filter(release_driver::Column::Id.eq(ROW))
        .filter(release_driver::Column::Owner.eq(ME.as_str()))
        .exec(&session)
        .await?;
    session.commit().await
}
