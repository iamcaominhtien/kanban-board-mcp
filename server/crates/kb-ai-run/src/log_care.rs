//! The log looks after itself (issue #539): once a day the board empties the old texts a project agreed to and checks
//! the chain, and tells the admins of a wrong entry. The work itself is in `kb_ai::audit_care`; this is its clock.

use std::time::Duration;

use chrono::{DateTime, Local};
use kb_ai::audit_care::{self, Broken, Fault, From, Job};
use kb_base::{events, time};
use kb_db::database;
use kb_db::sea_orm::DbErr;
use serde_json::{Map, json};

/// What the app refetches when a check ended, a number of days changed or texts were emptied.
pub const TOPIC: &str = "log";
const LOOK_EVERY: Duration = Duration::from_secs(60);

/// Looks every minute whether one of the two daily jobs is due, until the server stops.
///
/// A computer that was off takes each job once at its next start.
pub async fn care_loop() {
    loop {
        if let Err(why) = turn().await {
            tracing::warn!(target: "kanban.ai.log", "The daily care of the log did not finish: {why}");
        }
        tokio::time::sleep(time::nap(LOOK_EVERY)).await;
    }
}

/// One look at the clock: the emptying first, so that the check of the same start sees its stubs.
///
/// # Errors
///
/// When the database fails.
pub async fn turn() -> Result<(), DbErr> {
    if audit_care::claim(Job::Empty).await? && audit_care::empty_old().await? > 0 {
        announce().await;
    }
    if audit_care::claim(Job::Check).await? && audit_care::begin_check().await? {
        announce().await;
        finish(From::LastGood).await?;
    }
    Ok(())
}

/// Starts "Check the log now", which reads all from the baseline, and returns at once. A check that runs already is
/// joined.
///
/// # Errors
///
/// When the database fails.
pub async fn start_check() -> Result<(), DbErr> {
    if !audit_care::begin_check().await? {
        return Ok(());
    }
    announce().await;
    tokio::spawn(async {
        if let Err(why) = finish(From::Baseline).await {
            tracing::error!(target: "kanban.ai.log", "The check of the log could not be finished: {why}");
        }
    });
    Ok(())
}

async fn finish(from: From) -> Result<(), DbErr> {
    let checked = audit_care::finish_check(from).await;
    announce().await;
    if let Some(broken) = checked?.to_tell
        && tell(&broken).await
    {
        audit_care::mark_told(&broken).await?;
    }
    Ok(())
}

/// The app refetches what it shows of the log.
pub async fn announce() {
    events::publish(events::INVALIDATE, &[TOPIC]).await;
}

/// `4310` as "4,310".
fn thousands(n: i32) -> String {
    let digits = n.unsigned_abs().to_string();
    let mut out = String::new();
    for (at, digit) in digits.chars().enumerate() {
        if at > 0 && (digits.len() - at).is_multiple_of(3) {
            out.push(',');
        }
        out.push(digit);
    }
    out
}

/// A stored time as "2 October, 02:11" on the clock of this computer.
fn when(at: Option<&str>) -> String {
    let parsed = at.and_then(|at| DateTime::parse_from_rfc3339(at).ok());
    parsed.map_or_else(String::new, |t| t.with_timezone(&Local).format("%-d %B, %H:%M").to_string())
}

/// The headline and the words of the one notification about a wrong place.
fn words(broken: &Broken) -> (String, String) {
    let entry = thousands(broken.seq);
    let title = match broken.fault {
        Fault::Changed => format!("Entry {entry} of the log was changed after it was written"),
        Fault::Missing => format!("Entry {entry} of the log is missing"),
        Fault::Swapped => format!("Entry {entry} of the log changed places with another"),
        Fault::End => "The last entries of the log are missing".to_string(),
    };
    let at = when(broken.at.as_deref());
    let body =
        if at.is_empty() { "Open the log to see it.".to_string() } else { format!("{at}. Open the log to see it.") };
    (title, body)
}

/// Tells the admins of the project of the wrong entry, and says whether that worked. Never stops the check.
async fn tell(broken: &Broken) -> bool {
    let told: Result<(), kb_notify::NotifyError> = async {
        let session = database::session();
        let recipients = kb_notify::owners_and_admins(&session, broken.project_id.as_deref()).await?;
        let (title, body) = words(broken);
        let mut data = Map::new();
        data.insert("seq".into(), json!(broken.seq));
        let fields = kb_notify::EmitFields {
            project_id: broken.project_id.clone(),
            recipients,
            title,
            body: Some(body),
            target_kind: Some("log".to_string()),
            target_id: Some(broken.seq.to_string()),
            data: Some(data),
            ..kb_notify::EmitFields::default()
        };
        kb_notify::emit("log_broken", Some(&session), fields).await?;
        session.commit().await?;
        Ok(())
    }
    .await;
    if let Err(why) = &told {
        tracing::error!(target: "kanban.ai.log", "Could not tell anyone that entry {} is wrong: {why}", broken.seq);
    }
    told.is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_notification_names_the_entry_and_its_time() {
        let broken = Broken {
            seq: 4_310,
            at: None,
            project_id: None,
            fault: Fault::Changed,
            until: None,
            ended_with: None,
            since: None,
        };
        let (title, body) = words(&broken);
        assert_eq!(title, "Entry 4,310 of the log was changed after it was written");
        assert_eq!(body, "Open the log to see it.");
        assert_eq!((thousands(7).as_str(), thousands(1_000_000).as_str()), ("7", "1,000,000"));
    }
}
