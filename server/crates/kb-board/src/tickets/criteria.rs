//! `services/tickets.py`, lines 995-1082: the acceptance criteria of a ticket, and since 5.13 the check of each and the
//! result of running it.

use kb_base::{activity as act, time};
use kb_db::Session;
use kb_db::entities::ticket;
use serde_json::{Value, json};

use super::validate::{MAX_AC_CHECK, MAX_AC_NOTE, MAX_AC_TEXT, clean_text};
use super::{Error, commit, dumps, field, for_edit, loads, put};
use kb_base::pyjson::truthy;

/// How a check ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CheckStatus {
    /// The criterion holds: it is ticked.
    Pass,
    /// It does not: it is unticked.
    Fail,
}

impl CheckStatus {
    /// Returns the status named `pass` or `fail`.
    ///
    /// # Errors
    ///
    /// The refusal that names the two allowed values.
    pub fn parse(value: &str) -> Result<Self, String> {
        match value {
            "pass" => Ok(Self::Pass),
            "fail" => Ok(Self::Fail),
            other => Err(format!("status must be 'pass' or 'fail', not '{other}'.")),
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::Pass => "pass",
            Self::Fail => "fail",
        }
    }
}

/// What to record on a criterion.
#[derive(Debug, Clone, Copy)]
pub struct NewResult<'a> {
    /// How the check ended.
    pub status: CheckStatus,
    /// What was seen; cut at 2,000 characters.
    pub note: Option<&'a str>,
    /// The commit that was checked, 7 to 40 hex characters.
    pub commit: Option<&'a str>,
}

/// The note as stored: trimmed, at most 2,000 characters (the last one an ellipsis when cut), None when empty.
fn clean_note(note: Option<&str>) -> Option<String> {
    let note = note.map(kb_base::pytext::strip).filter(|n| !n.is_empty())?;
    if note.chars().count() <= MAX_AC_NOTE {
        return Some(note.to_string());
    }
    // never between a letter and the marks written on it (decomposed Vietnamese)
    let marks = '\u{300}'..='\u{36f}';
    let mut end = MAX_AC_NOTE - 1;
    while end > 0 && note.chars().nth(end).is_some_and(|c| marks.contains(&c)) {
        end -= 1;
    }
    let mut cut: String = note.chars().take(end).collect();
    cut.push('…');
    Some(cut)
}

/// The commit id as stored, None when none is given.
///
/// # Errors
///
/// A value that is not 7 to 40 hex characters.
pub fn clean_commit(commit: Option<&str>) -> Result<Option<String>, String> {
    let Some(commit) = commit.map(kb_base::pytext::strip).filter(|c| !c.is_empty()) else {
        return Ok(None);
    };
    if (7..=40).contains(&commit.len()) && commit.bytes().all(|b| b.is_ascii_hexdigit()) {
        Ok(Some(commit.to_ascii_lowercase()))
    } else {
        Err("commit must be 7 to 40 hex characters.".to_string())
    }
}

/// The check as stored: None when it is empty.
fn clean_check(check: Option<&str>) -> Result<Option<String>, Error> {
    match check.map(kb_base::pytext::strip).filter(|c| !c.is_empty()) {
        Some(check) => Ok(Some(clean_text(Some(check), "How to check it", MAX_AC_CHECK)?)),
        None => Ok(None),
    }
}

/// Append a acceptance criterion, with how to check it when `check` says so.
///
/// Returns the updated ticket, or None if it does not exist.
pub async fn add_acceptance_criterion(
    session: &Session,
    ticket_id: &str,
    text: &str,
    check: Option<&str>,
) -> Result<Option<ticket::Model>, Error> {
    let Some(stored) = for_edit(session, ticket_id).await? else {
        return Ok(None);
    };
    super::releases::keep_approved(session, ticket_id).await?;
    let mut ticket = stored.clone();
    let text = clean_text(Some(text), "Acceptance criterion", MAX_AC_TEXT)?;
    let mut acs = loads(&ticket.acceptance_criteria)?;
    let mut item = json!({"id": time::uuid4(), "text": text, "done": false});
    if let Some(check) = clean_check(check)? {
        put(&mut item, "check", json!(check));
    }
    acs.push(item);
    act::record(&mut ticket.activity_log, "acceptance_criterion", Value::Null, json!(text), None, None);
    ticket.acceptance_criteria = dumps(&acs);
    ticket.updated_at = time::now_iso();
    Ok(Some(commit(session, &stored, ticket).await?))
}

/// Flip an acceptance criterion's done state.
///
/// Returns the updated ticket (also when no criterion has this id), or None if the ticket does not exist.
pub async fn toggle_acceptance_criterion(
    session: &Session,
    ticket_id: &str,
    criterion_id: &str,
) -> Result<Option<ticket::Model>, Error> {
    let Some(stored) = for_edit(session, ticket_id).await? else {
        return Ok(None);
    };
    let mut ticket = stored.clone();
    let mut acs = loads(&ticket.acceptance_criteria)?;
    for ac in &mut acs {
        if field(ac, "id").as_str() == Some(criterion_id) {
            let done = !truthy(field(ac, "done"));
            put(ac, "done", json!(done));
            let (from, to) = if done { ("open", "done") } else { ("done", "open") };
            act::record(
                &mut ticket.activity_log,
                "acceptance_criterion",
                json!(from),
                json!(to),
                field(ac, "text").as_str(),
                None,
            );
            break;
        }
    }
    ticket.acceptance_criteria = dumps(&acs);
    ticket.updated_at = time::now_iso();
    Ok(Some(commit(session, &stored, ticket).await?))
}

/// Change the words or the check of a criterion (a `None` leaves one as it is, an empty check removes it). A change of
/// either takes the result and the tick away. `done` sets the tick when the words and the check stay.
///
/// Returns the updated ticket (also when no criterion has this id), or None if the ticket does not exist.
pub async fn update_acceptance_criterion(
    session: &Session,
    ticket_id: &str,
    criterion_id: &str,
    text: Option<&str>,
    check: Option<&str>,
    done: Option<bool>,
) -> Result<Option<ticket::Model>, Error> {
    let Some(stored) = for_edit(session, ticket_id).await? else {
        return Ok(None);
    };
    if text.is_some() || check.is_some() {
        super::releases::keep_approved(session, ticket_id).await?;
    }
    let text = text.map(|t| clean_text(Some(t), "Acceptance criterion", MAX_AC_TEXT)).transpose()?;
    let check = check.map(|c| clean_check(Some(c))).transpose()?;
    let mut ticket = stored.clone();
    let mut acs = loads(&ticket.acceptance_criteria)?;
    for ac in &mut acs {
        if field(ac, "id").as_str() != Some(criterion_id) {
            continue;
        }
        let old_text = field(ac, "text").clone();
        let mut changed = false;
        if let Some(text) = text.filter(|t| old_text.as_str() != Some(t.as_str())) {
            act::record(&mut ticket.activity_log, "acceptance_criterion", old_text, json!(text), None, None);
            put(ac, "text", json!(text));
            changed = true;
        }
        if let Some(check) = check.filter(|c| field(ac, "check").as_str() != c.as_deref()) {
            let old = field(ac, "check").clone();
            act::record(
                &mut ticket.activity_log,
                "criterion_check",
                old,
                json!(check),
                field(ac, "text").as_str(),
                None,
            );
            put(ac, "check", json!(check));
            changed = true;
        }
        if changed {
            put(ac, "done", json!(false));
            put(ac, "result", Value::Null);
        } else if let Some(done) = done.filter(|d| *d != truthy(field(ac, "done"))) {
            put(ac, "done", json!(done));
            let (from, to) = if done { ("open", "done") } else { ("done", "open") };
            let name = field(ac, "text").as_str();
            act::record(&mut ticket.activity_log, "acceptance_criterion", json!(from), json!(to), name, None);
        }
        break;
    }
    ticket.acceptance_criteria = dumps(&acs);
    ticket.updated_at = time::now_iso();
    Ok(Some(commit(session, &stored, ticket).await?))
}

/// What recording a result did.
#[derive(Debug)]
pub struct Recorded {
    /// The ticket as it is now.
    pub ticket: ticket::Model,
    /// The criterion as it is now.
    pub criterion: Value,
}

/// Record how the check of a criterion ended: `pass` ticks it, `fail` unticks it. Who and in which run is read from the
/// request's context.
///
/// Returns None when the ticket or the criterion does not exist.
///
/// # Errors
///
/// A commit that is not one.
pub async fn record_criterion_result(
    session: &Session,
    ticket_id: &str,
    criterion_id: &str,
    new: NewResult<'_>,
) -> Result<Option<Recorded>, Error> {
    let checked = clean_commit(new.commit).map_err(Error::Value)?;
    let Some(stored) = for_edit(session, ticket_id).await? else {
        return Ok(None);
    };
    let mut ticket = stored.clone();
    let mut acs = loads(&ticket.acceptance_criteria)?;
    let Some(ac) = acs.iter_mut().find(|a| field(a, "id").as_str() == Some(criterion_id)) else {
        return Ok(None);
    };
    let run_id = act::current_ai().and_then(|ai| ai.get("run_id").cloned()).unwrap_or(Value::Null);
    let at = time::now_iso();
    put(ac, "done", json!(new.status == CheckStatus::Pass));
    put(
        ac,
        "result",
        json!({
            "status": new.status.name(),
            "note": clean_note(new.note),
            "commit": checked,
            "by": act::current_actor(),
            "at": at,
            "run_id": run_id,
        }),
    );
    if field(ac, "check").is_null() {
        put(ac, "check", Value::Null);
    }
    act::record(
        &mut ticket.activity_log,
        "criterion_result",
        Value::Null,
        json!(new.status.name()),
        field(ac, "text").as_str(),
        None,
    );
    let criterion = ac.clone();
    ticket.acceptance_criteria = dumps(&acs);
    ticket.updated_at = at;
    Ok(Some(Recorded { ticket: commit(session, &stored, ticket).await?, criterion }))
}

/// Remove an acceptance criterion.
///
/// Returns the updated ticket (also when no criterion has this id), or None if the ticket does not exist.
pub async fn delete_acceptance_criterion(
    session: &Session,
    ticket_id: &str,
    criterion_id: &str,
) -> Result<Option<ticket::Model>, Error> {
    let Some(stored) = for_edit(session, ticket_id).await? else {
        return Ok(None);
    };
    super::releases::keep_approved(session, ticket_id).await?;
    let mut ticket = stored.clone();
    let mut acs = loads(&ticket.acceptance_criteria)?;
    if let Some(removed) = acs.iter().find(|a| field(a, "id").as_str() == Some(criterion_id)) {
        let text = field(removed, "text").clone();
        act::record(&mut ticket.activity_log, "acceptance_criterion", text, Value::Null, None, None);
    }
    acs.retain(|a| field(a, "id").as_str() != Some(criterion_id));
    ticket.acceptance_criteria = dumps(&acs);
    ticket.updated_at = time::now_iso();
    Ok(Some(commit(session, &stored, ticket).await?))
}
