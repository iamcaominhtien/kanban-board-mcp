//! The findings of a review on a ticket: what has to be mended, and what can wait.

use kb_base::{activity as act, pyjson, time};
use kb_db::Session;
use kb_db::entities::{review_finding, ticket};
use kb_db::sea_orm::{ActiveModelTrait, ColumnTrait, EntityTrait, IntoActiveModel, QueryFilter, QueryOrder};
use serde_json::{Value, json};

use super::validate::{MAX_AC_NOTE, clean_text};
use super::{Error, for_edit, save};

/// Where a finding stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FindingState {
    /// Still to do.
    Open,
    /// Mended.
    Fixed,
    /// Not going to be done.
    Declined,
}

impl FindingState {
    /// Returns the state named `open`, `fixed` or `declined`.
    ///
    /// # Errors
    ///
    /// The refusal that names the three allowed values.
    pub fn parse(value: &str) -> Result<Self, String> {
        match value {
            "open" => Ok(Self::Open),
            "fixed" => Ok(Self::Fixed),
            "declined" => Ok(Self::Declined),
            other => Err(format!("state must be 'open', 'fixed' or 'declined', not '{other}'.")),
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::Open => "open",
            Self::Fixed => "fixed",
            Self::Declined => "declined",
        }
    }
}

/// The refusal a run gets when it declines a finding that must be fixed.
pub const DECLINE_REFUSED: &str =
    "403: only a person can decline a finding that must be fixed. Fix it, or ask a person to decline it.";

/// What changing a finding did.
#[derive(Debug)]
pub enum FindingChange {
    /// The finding as it is now.
    Done(Value),
    /// The ticket has no such finding.
    Missing,
    /// A run may not do this.
    Forbidden,
}

/// A finding as the API and the tool show it.
fn view(row: &review_finding::Model) -> Value {
    json!({
        "id": row.id,
        "text": row.text,
        "must_fix": row.must_fix,
        "state": row.state,
        "by": row.by_name,
        "run_id": row.run_id,
        "at": row.at,
    })
}

fn current_run_id() -> Option<String> {
    act::current_ai().and_then(|ai| ai.get("run_id").and_then(Value::as_str).map(str::to_string))
}

/// The findings of a ticket, open ones first, then in the order they were last changed. None when the ticket does not
/// exist.
pub async fn list_findings(session: &Session, ticket_id: &str) -> Result<Option<Vec<Value>>, Error> {
    if ticket::Entity::find_by_id(ticket_id).one(session).await?.is_none() {
        return Ok(None);
    }
    let mut rows = review_finding::Entity::find()
        .filter(review_finding::Column::TicketId.eq(ticket_id))
        .order_by_asc(review_finding::Column::At)
        .order_by_asc(review_finding::Column::Id)
        .all(session)
        .await?;
    rows.sort_by_key(|r| r.state != "open");
    Ok(Some(rows.iter().map(view).collect()))
}

/// Writes the ticket's activity entry and its time, so that open windows read it again. `stored` is the ticket as
/// `for_edit` returned it: its lock is held, so what was read under it cannot change before the commit.
async fn touch(session: &Session, stored: &ticket::Model, from: Value, to: Value, text: &str) -> Result<(), Error> {
    let mut ticket = stored.clone();
    act::record(&mut ticket.activity_log, "review_finding", from, to, Some(text), None);
    ticket.updated_at = time::now_iso();
    save(session, stored, ticket).await?;
    Ok(())
}

/// Record a finding. None when the ticket does not exist.
pub async fn add_finding(
    session: &Session,
    ticket_id: &str,
    text: &str,
    must_fix: bool,
) -> Result<Option<Value>, Error> {
    let text = clean_text(Some(text), "Finding", MAX_AC_NOTE)?;
    let Some(stored) = for_edit(session, ticket_id).await? else {
        return Ok(None);
    };
    touch(session, &stored, Value::Null, json!("open"), &text).await?;
    let row = review_finding::Model {
        id: time::uuid4(),
        ticket_id: ticket_id.to_string(),
        text,
        must_fix,
        state: FindingState::Open.name().to_string(),
        by_name: act::current_actor(),
        run_id: current_run_id(),
        at: time::now_iso(),
    };
    row.clone().into_active_model().insert(session).await?;
    session.commit().await?;
    Ok(Some(view(&row)))
}

/// Change the state of a finding (its words and weight stay).
pub async fn update_finding(
    session: &Session,
    ticket_id: &str,
    finding_id: &str,
    state: FindingState,
) -> Result<FindingChange, Error> {
    // the ticket first: a person's decline must not land between reading the finding and writing it
    let Some(stored) = for_edit(session, ticket_id).await? else {
        return Ok(FindingChange::Missing);
    };
    let found = review_finding::Entity::find_by_id(finding_id).one(session).await?;
    let Some(row) = found.filter(|r| r.ticket_id == ticket_id) else {
        return Ok(FindingChange::Missing);
    };
    // a run may neither decline it nor take back a person's decline, which would say the run decided it
    let by_run = act::current_ai().as_ref().is_some_and(pyjson::truthy);
    let declines = state == FindingState::Declined || row.state == FindingState::Declined.name();
    if by_run && row.must_fix && declines {
        return Ok(FindingChange::Forbidden);
    }
    touch(session, &stored, json!(row.state), json!(state.name()), &row.text).await?;
    let mut active = row.clone().into_active_model();
    active.state = kb_db::sea_orm::Set(state.name().to_string());
    active.by_name = kb_db::sea_orm::Set(act::current_actor());
    active.run_id = kb_db::sea_orm::Set(current_run_id());
    active.at = kb_db::sea_orm::Set(time::now_iso());
    let row = active.update(session).await?;
    session.commit().await?;
    Ok(FindingChange::Done(view(&row)))
}
