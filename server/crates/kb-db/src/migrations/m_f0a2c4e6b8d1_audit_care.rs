//! The log that looks after itself (issue #539): `ai_audit.seq` becomes unique, entries can be emptied, the state of
//! the chain and of its check gets a table of one row, and a project keeps who confirmed its days.

use sea_orm::ConnectionTrait;

use super::ops::Kind::{Int, S, T};
use super::ops::{self, StepResult};

/// The index of `ai_audit.seq`: not unique before this migration, unique after it.
const SEQ_INDEX: &str = "ix_ai_audit_seq";

/// `upgrade()` of revision `f0a2c4e6b8d1`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    ops::create_table_if_missing(
        conn,
        "ai_audit_state",
        &[
            ("id", S, false),
            ("baseline_seq", Int, false),
            ("last_seq", Int, false),
            ("last_hash", S, false),
            ("good_seq", Int, false),
            ("good_hash", S, false),
            ("state", S, false),
            ("checked_at", S, true),
            ("checked_entries", Int, true),
            ("failed_at", S, true),
            ("broken", T, true),
            ("notified", S, true),
            ("running_at", S, true),
            ("check_day", S, true),
            ("empty_day", S, true),
            ("removed", T, false),
        ],
        "id",
    )
    .await?;
    let types = ops::Types::of(conn);
    ops::add_missing_columns(conn, "ai_audit", &[("content_hash", types.s), ("emptied_at", types.s)]).await?;
    ops::add_missing_columns(conn, "ai_project_settings", &[("audit_retention_confirmed", types.t)]).await?;
    renumber(conn).await?;
    make_unique(conn).await?;
    start_state(conn).await
}

/// Gives every doubled number of the old entries (two processes wrote at once) a new one, keeping the order the
/// entries are in. No hash is touched: these entries are before the baseline, so no check reads them.
async fn renumber<C: ConnectionTrait>(conn: &C) -> StepResult {
    let doubled = "SELECT seq FROM ai_audit GROUP BY seq HAVING COUNT(*) > 1 ORDER BY seq";
    let Some(first) = ops::rows(conn, doubled, Vec::new()).await?.first().map(|r| r.try_get::<i32>("", "seq")) else {
        return Ok(());
    };
    let query = "SELECT id, seq FROM ai_audit WHERE seq >= ? ORDER BY seq, created_at, id";
    let mut taken = i32::MIN;
    for row in ops::rows(conn, query, vec![first?.into()]).await? {
        let id: String = row.try_get("", "id")?;
        let seq: i32 = row.try_get("", "seq")?;
        taken = seq.max(taken.saturating_add(1));
        if taken != seq {
            let change = "UPDATE ai_audit SET seq = ? WHERE id = ?";
            ops::exec_with(conn, change, vec![taken.into(), id.into()]).await?;
        }
    }
    Ok(())
}

async fn make_unique<C: ConnectionTrait>(conn: &C) -> StepResult {
    if ops::index_names(conn, "ai_audit").await?.iter().any(|n| n == SEQ_INDEX) {
        let on = if ops::dialect(conn) == "mysql" { " ON ai_audit" } else { "" };
        ops::exec(conn, &format!("DROP INDEX {SEQ_INDEX}{on}")).await?;
    }
    ops::exec(conn, &format!("CREATE UNIQUE INDEX {SEQ_INDEX} ON ai_audit (seq)")).await?;
    Ok(())
}

/// The baseline: the check starts after the last entry there is now, because older ones may be broken by the two
/// writers and not by a person.
async fn start_state<C: ConnectionTrait>(conn: &C) -> StepResult {
    if !ops::rows(conn, "SELECT id FROM ai_audit_state", Vec::new()).await?.is_empty() {
        return Ok(());
    }
    let last = "SELECT seq, hash FROM ai_audit ORDER BY seq DESC LIMIT 1";
    let (seq, hash) = match ops::rows(conn, last, Vec::new()).await?.first() {
        Some(row) => (row.try_get::<i32>("", "seq")?, row.try_get::<String>("", "hash")?),
        None => (0, String::new()),
    };
    let insert = "INSERT INTO ai_audit_state (id, baseline_seq, last_seq, last_hash, good_seq, good_hash, state, \
                  removed) VALUES ('1', ?, ?, ?, ?, ?, 'never', '[]')";
    let values = vec![seq.into(), seq.into(), hash.clone().into(), seq.into(), hash.into()];
    ops::exec_with(conn, insert, values).await?;
    Ok(())
}
