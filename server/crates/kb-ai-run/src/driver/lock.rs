//! Which server drives: one row in the database with the name of the server and a time. The server that drives writes a
//! new time at every look; when it was killed, the time runs out and another one takes the row.

use chrono::Duration;
use kb_db::database;
use kb_db::entities::release_driver;
use kb_db::sea_orm::sea_query::Expr;
use kb_db::sea_orm::{ActiveModelTrait, ActiveValue::Set, ColumnTrait, Condition, DbErr, EntityTrait, QueryFilter};

const ROW: &str = "driver";
/// How long the lock of a server that says nothing any more holds the others off.
const HOLDS_SECONDS: i64 = 30;

/// Takes the lock for the server `me`, or renews it. False: another server drives.
pub(super) async fn hold(me: &str) -> Result<bool, DbErr> {
    let session = database::session();
    let now = kb_base::time::now();
    let until = kb_base::time::iso(&(now + Duration::seconds(HOLDS_SECONDS)));
    let free = Condition::any()
        .add(release_driver::Column::Owner.eq(me))
        .add(release_driver::Column::ExpiresAt.lt(kb_base::time::iso(&now)));
    let taken = release_driver::Entity::update_many()
        .col_expr(release_driver::Column::Owner, Expr::value(me))
        .col_expr(release_driver::Column::ExpiresAt, Expr::value(until.clone()))
        .filter(release_driver::Column::Id.eq(ROW))
        .filter(free)
        .exec(&session)
        .await?;
    session.commit().await?;
    if taken.rows_affected > 0 {
        return Ok(true);
    }
    // MariaDB counts only rows that got another value: one written twice in the same moment is still ours
    if let Some(row) = release_driver::Entity::find_by_id(ROW).one(&session).await? {
        return Ok(row.owner == me);
    }
    let row = release_driver::ActiveModel { id: Set(ROW.into()), owner: Set(me.into()), expires_at: Set(until) };
    let written = match row.insert(&session).await {
        Ok(_) => session.commit().await,
        Err(err) => Err(err),
    };
    match written {
        Ok(()) => Ok(true),
        Err(err) => {
            // another server wrote it first; the next look tells
            tracing::debug!(target: "kanban.ai.releases", "The lock of the driver was taken meanwhile: {err}");
            Ok(false)
        }
    }
}

/// Gives the lock back, so that another server need not wait until it runs out.
pub(super) async fn free(me: &str) -> Result<(), DbErr> {
    let session = database::session();
    release_driver::Entity::delete_many()
        .filter(release_driver::Column::Id.eq(ROW))
        .filter(release_driver::Column::Owner.eq(me))
        .exec(&session)
        .await?;
    session.commit().await
}
