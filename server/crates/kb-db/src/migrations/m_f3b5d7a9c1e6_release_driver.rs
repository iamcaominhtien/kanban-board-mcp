//! The board starts the tickets of a release by itself (issue #497): what a person keeps of a Claude account for
//! themselves (`ai_account_state.keep_five_hour` and `keep_week`, whole percent) and `release_driver`, the row that says
//! which server drives the releases now.
//!
//! Up to here a person started every run. A release that runs already is paused, so that bringing the board up to date
//! starts no work and spends nothing.

use sea_orm::ConnectionTrait;

use super::ops::Kind::{S, T};
use super::ops::{self, StepResult, Types};

/// Why a release that was running is paused now, as `release.pause_reason` keeps it.
const PAUSED: &str = r#"{"code":"updated","by":"","text":"The board starts the tickets of a release by itself now. Go on when it may start."}"#;

/// `upgrade()` of revision `f3b5d7a9c1e6`.
pub(super) async fn upgrade<C: ConnectionTrait>(conn: &C) -> StepResult {
    let types = Types::of(conn);
    let five_hour = format!("INTEGER {}", types.not_null_default("25"));
    let week = format!("INTEGER {}", types.not_null_default("10"));
    ops::add_missing_columns(conn, "ai_account_state", &[("keep_five_hour", &five_hour), ("keep_week", &week)]).await?;
    ops::create_table_if_missing(
        conn,
        "release_driver",
        &[("id", S, false), ("owner", T, false), ("expires_at", T, false)],
        "id",
    )
    .await?;
    let table = types.spell("release");
    let pause = format!("UPDATE {table} SET state = 'paused', pause_reason = '{PAUSED}' WHERE state = 'running'");
    ops::exec(conn, &pause).await?;
    Ok(())
}
