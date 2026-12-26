//! Request keys: a create sent twice, because the answer to the first was lost or slow, makes one thing.
//!
//! The caller of a create may name it with a key. The first call keeps, in `kanban_request` and in the same
//! transaction as what it makes, what was sent and what was made; a later call with the key finds that and makes
//! nothing. Of two calls at the same moment, the second waits for the first: the key is the table's primary key.
//!
//! The table is not one of the entities, as `kanban_change` is not: it is not data, it is not copied or exported, and
//! it stays outside the migration chain, so an older app still opens the database.

use sea_orm::{ConnectionTrait, DbBackend, DbErr};
use serde_json::Value;

use crate::sql::statement;

/// The table's name.
pub const TABLE: &str = "kanban_request";

/// How long a key is remembered, in seconds, at least: far longer than a dialog stays open.
const KEEP_SECONDS: f64 = 30.0 * 24.0 * 3600.0;

/// The longest key and scope together that are kept (the width of the primary key column).
const MAX_ID: usize = 255;

/// One create as its caller named it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RequestKey {
    id: String,
    content: String,
}

impl RequestKey {
    /// The key `key` of a create of the kind and place `scope` (`"ticket:<project id>"`), sending `content`.
    ///
    /// `None` when no key was sent, or an empty one, or one too long to keep: that create is not guarded.
    pub fn new(scope: &str, key: Option<&str>, content: &Value) -> Option<Self> {
        let key = key.filter(|k| !k.is_empty())?;
        let id = format!("{scope}:{key}");
        (id.chars().count() <= MAX_ID).then(|| Self { id, content: content.to_string() })
    }
}

/// What [`claim`] found.
#[derive(Debug, Clone, PartialEq)]
pub enum Claim {
    /// The key is this caller's: make the thing, then [`keep`] it.
    New,
    /// The same create was done before and made this.
    Same(Value),
    /// The key made this before, from other content.
    Other(Value),
}

/// Make the table when it is missing, and forget the old keys.
///
/// The old ones go here, at startup, and not in [`claim`]: on MySQL a delete by age locks the whole table's ranges, and
/// two creates at once would deadlock.
///
/// # Errors
/// The database call failed.
pub async fn create<C: ConnectionTrait>(conn: &C) -> Result<(), DbErr> {
    let text = if conn.get_database_backend() == DbBackend::MySql { "LONGTEXT" } else { "TEXT" };
    let sql = format!(
        "CREATE TABLE IF NOT EXISTS {TABLE} (id VARCHAR({MAX_ID}) NOT NULL, content {text} NOT NULL, \
         made {text} NOT NULL, at FLOAT NOT NULL, PRIMARY KEY (id))"
    );
    conn.execute_unprepared(&sql).await?;
    let old = format!("DELETE FROM {TABLE} WHERE at < ?");
    let before = kb_base::time::epoch() - KEEP_SECONDS;
    conn.execute_raw(statement(conn.get_database_backend(), &old, [before.into()])).await.map(|_| ())
}

/// Take `key` for this create, as the first write of the caller's transaction. A call that finds the key taken by a
/// transaction still open waits for it to end.
///
/// The caller commits only when it goes on to make something; dropping the session gives the key back.
///
/// # Errors
/// The database call failed.
pub async fn claim<C: ConnectionTrait>(conn: &C, key: &RequestKey) -> Result<Claim, DbErr> {
    let backend = conn.get_database_backend();
    let (ignore, on_conflict) = match backend {
        DbBackend::MySql => ("IGNORE ", ""),
        _ => ("", " ON CONFLICT (id) DO NOTHING"),
    };
    let insert = format!("INSERT {ignore}INTO {TABLE} (id, content, made, at) VALUES (?, ?, ?, ?){on_conflict}");
    let values = [key.id.clone().into(), key.content.clone().into(), "null".into(), kb_base::time::epoch().into()];
    if conn.execute_raw(statement(backend, &insert, values)).await?.rows_affected() > 0 {
        return Ok(Claim::New);
    }
    let read = format!("SELECT content, made FROM {TABLE} WHERE id = ?");
    let Some(row) = conn.query_one_raw(statement(backend, &read, [key.id.clone().into()])).await? else {
        return Ok(Claim::New);
    };
    let content: String = row.try_get_by_index(0)?;
    let made: String = row.try_get_by_index(1)?;
    let made = serde_json::from_str(&made).map_err(|e| DbErr::Custom(format!("{TABLE}: {e}")))?;
    Ok(if content == key.content { Claim::Same(made) } else { Claim::Other(made) })
}

/// Keep what the create under `key` made, in the transaction that made it.
///
/// # Errors
/// The database call failed.
pub async fn keep<C: ConnectionTrait>(conn: &C, key: &RequestKey, made: &Value) -> Result<(), DbErr> {
    let sql = format!("UPDATE {TABLE} SET content = ?, made = ?, at = ? WHERE id = ?");
    let values =
        [key.content.clone().into(), made.to_string().into(), kb_base::time::epoch().into(), key.id.clone().into()];
    conn.execute_raw(statement(conn.get_database_backend(), &sql, values)).await.map(|_| ())
}

/// Give `key` back: the create under it failed, so the same request may be tried again.
///
/// # Errors
/// The database call failed.
pub async fn release<C: ConnectionTrait>(conn: &C, key: &RequestKey) -> Result<(), DbErr> {
    let sql = format!("DELETE FROM {TABLE} WHERE id = ?");
    conn.execute_raw(statement(conn.get_database_backend(), &sql, [key.id.clone().into()])).await.map(|_| ())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn a_create_without_a_key_is_not_guarded() {
        assert!(RequestKey::new("ticket:p", None, &json!([])).is_none());
        assert!(RequestKey::new("ticket:p", Some(""), &json!([])).is_none());
        assert!(RequestKey::new("ticket:p", Some(&"k".repeat(300)), &json!([])).is_none());
        assert!(RequestKey::new("ticket:p", Some("k"), &json!([])).is_some());
    }
}
