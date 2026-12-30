//! The AI part of a full round: one read-only turn over the findings of the look, which orders them, says which
//! belong together and writes the two sentences of the day. It is left out, and the round still counts, when AI is
//! off, not ready, held by a limit, or has nothing new to read.

use std::collections::{BTreeSet, HashMap, HashSet};
use std::sync::PoisonError;
use std::time::Duration;

use chrono::Utc;
use kb_ai::quota;
use kb_base::secrets::redact;
use kb_db::entities::{ai_account, ai_insight, ai_run, ai_team, ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use kb_db::{Session, database};
use serde_json::{Map, Value, json};

use super::config::Config;
use super::rules::{Facts, Finding};
use crate::assistant::engine::{self, Access, Schema, TurnOpts};
use crate::assistant::errors::{AssistError, Error};
use crate::assistant::tidy::board;
use crate::assistant::{health, sessions, settings as svc_settings, skills};

/// The longest the whole AI part may take.
const LIMIT: Duration = Duration::from_secs(300);
/// How long the turn may say nothing, in seconds.
const SILENT_S: f64 = 180.0;
/// The most tickets the turn is told about.
const TICKETS: usize = 40;
/// The most changes read from one answer.
const ACTIONS: usize = 50;
/// The longest description of a ticket the turn reads, in characters.
const DESCRIPTION_MAX: usize = 500;
/// The longest summary kept, in characters.
const SUMMARY_MAX: usize = 400;

/// Why a round has no AI part.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Skip {
    /// AI help is off, or the project is paused.
    Off,
    /// No Claude Code, team or signed-in account can take it.
    NotReady,
    /// Nothing changed since the AI last read the board.
    NothingNew,
    /// The person's limit on the account is reached.
    Limit,
}

impl Skip {
    /// The word `board_round.ai` keeps.
    pub fn word(self) -> &'static str {
        match self {
            Self::Off => "off",
            Self::NotReady => "not_ready",
            Self::NothingNew => "nothing_new",
            Self::Limit => "limit",
        }
    }
}

/// What the AI answered.
#[derive(Debug, Default)]
pub struct Answer {
    /// Finding ids, the most urgent first.
    pub order: Vec<String>,
    /// Finding ids that belong together.
    pub groups: Vec<Vec<String>>,
    /// What it saw beyond the rules, on tickets it was told about.
    pub added: Vec<Finding>,
    /// The two sentences of the day.
    pub summary: String,
    /// The changes it proposes, as it wrote them: [`crate::assistant::tidy`] checks each one.
    pub actions: Vec<Value>,
    /// What the turn cost.
    pub cost: f64,
    /// The tokens of the turn.
    pub tokens: i64,
}

/// The run of the turn, when one was started, and the answer or why there is none (a sentence for people).
#[derive(Debug)]
pub struct Outcome {
    /// The turn's run.
    pub run_id: Option<String>,
    /// The answer, or why the AI part failed.
    pub answer: Result<Answer, String>,
}

/// Why nobody can take the AI part.
#[derive(Debug)]
pub struct Nobody {
    /// A sentence for people.
    pub why: String,
    /// Whether signing an account in helps.
    pub account: bool,
}

/// Why nobody can take the AI part of a round of this project now; None when somebody can.
pub async fn nobody(project_id: &str) -> Result<Option<Nobody>, DbErr> {
    let info = engine::ready(project_id, "health").await?;
    if info.get("state").and_then(Value::as_str) != Some("ready") {
        let why = info.get("message").and_then(Value::as_str).unwrap_or_default().to_string();
        return Ok(Some(Nobody { why, account: false }));
    }
    let session = database::session();
    let team = svc_settings::first_team(&session, project_id).await?;
    let account_id = team.and_then(|(_, profile)| profile.account_id).filter(|id| !id.is_empty());
    if let Some(account_id) = account_id {
        let account = ai_account::Entity::find_by_id(account_id.as_str()).one(&session).await?;
        if account.is_some_and(|a| a.status != "signed_in") {
            let why = "The Claude account of the team is signed out.".to_string();
            return Ok(Some(Nobody { why, account: true }));
        }
    }
    Ok(None)
}

/// Why the AI part is left out before anything is compared: off, or nobody to ask.
pub async fn unready(project_id: &str, cfg: &Config, paused: bool) -> Result<Option<Skip>, DbErr> {
    if !cfg.ai || paused {
        return Ok(Some(Skip::Off));
    }
    Ok(nobody(project_id).await?.map(|_| Skip::NotReady))
}

/// Whether the person's limit keeps the board from starting work of its own on the account a round would use.
pub async fn limited(project_id: &str) -> Result<bool, DbErr> {
    let session = database::session();
    let team: Option<ai_team::Model> = svc_settings::first_team(&session, project_id).await?.map(|(_, p)| p);
    Ok(limit_of(&session, team.as_ref(), None).await?.is_some())
}

/// What the person's limit holds on the account of `run`, or without one of `team`: `None` when nothing, else until
/// when, if that is known.
///
/// # Errors
///
/// When the database cannot be read.
pub async fn limit_of(
    session: &Session,
    team: Option<&ai_team::Model>,
    run: Option<&ai_run::Model>,
) -> Result<Option<Option<String>>, DbErr> {
    let state = quota::state_or_default(session, &quota::key_for(team, run)).await?;
    let now = kb_base::time::now().with_timezone(&Utc);
    let held = quota::held(Some(&state), Some(now)).map(Some);
    Ok(held.or_else(|| quota::rests(&state, now).map(|rest| rest.until)))
}

/// One ticket as the turn reads it.
fn told(t: &ticket::Model, facts: &Facts) -> Value {
    let who = t.assignee.as_deref().and_then(|id| facts.members.get(id)).map(|m| m.name.as_str());
    let description: String = t.description.chars().take(DESCRIPTION_MAX).collect();
    json!({
        "id": t.id, "title": t.title, "status": t.status, "priority": t.priority,
        "due_date": t.due_date, "assignee": who, "description": description,
        "tags": board::tags_of(t),
        "links": board::list(&t.links).iter().filter_map(|l| l.get("target_id").cloned()).collect::<Vec<_>>(),
        "criteria": board::list(&t.acceptance_criteria).len(),
    })
}

/// The findings and the tickets the turn reads: the strongest findings, naming at most [`TICKETS`] tickets, then other
/// open tickets up to that number.
fn inputs(project_id: &str, rows: &[ai_insight::Model], facts: &Facts) -> (Map<String, Value>, HashSet<String>) {
    let by_id: HashMap<&str, _> = facts.tickets.iter().map(|t| (t.id.as_str(), t)).collect();
    let mut named: HashSet<String> = HashSet::new();
    let mut findings = Vec::new();
    let mut tickets = Vec::new();
    for row in rows {
        if let Some(t) = row.ticket_id.as_deref().and_then(|id| by_id.get(id)) {
            if !named.contains(&t.id) {
                if named.len() == TICKETS {
                    continue;
                }
                named.insert(t.id.clone());
                tickets.push(told(t, facts));
            }
        }
        findings.push(json!({
            "id": row.id, "kind": row.kind, "ticket_id": row.ticket_id, "title": row.title,
            "detail": row.detail, "score": f64::from(row.score).round() as i64,
        }));
    }
    let rest = facts.tickets.iter().filter(|t| board::is_open(t) && !named.contains(&t.id));
    let rest: Vec<&ticket::Model> = rest.take(TICKETS.saturating_sub(named.len())).collect();
    for t in rest {
        named.insert(t.id.clone());
        tickets.push(told(t, facts));
    }
    let tags: BTreeSet<String> = facts.tickets.iter().flat_map(board::tags_of).collect();
    let mut members: Vec<_> = facts.members.values().collect();
    members.sort_by(|a, b| a.id.cmp(&b.id));
    let members: Vec<Value> = members.iter().map(|m| json!({"id": m.id, "name": m.name, "kind": m.kind})).collect();
    let mut inputs = Map::new();
    inputs.insert("project_id".into(), json!(project_id));
    inputs.insert("tags".into(), json!(tags));
    inputs.insert("members".into(), Value::Array(members));
    inputs.insert("findings".into(), Value::Array(findings));
    inputs.insert("tickets".into(), Value::Array(tickets));
    (inputs, named)
}

fn strings(value: Option<&Value>) -> Vec<String> {
    let list = value.and_then(Value::as_array).map(Vec::as_slice).unwrap_or_default();
    list.iter().filter_map(|v| v.as_str().map(str::to_string)).collect()
}

/// A finding the AI added, when it is of a known kind and about a ticket it was told about.
fn added(item: &Value, named: &HashSet<String>, have: &[ai_insight::Model]) -> Option<Finding> {
    let text = |key: &str, limit: usize| -> String {
        item.get(key).and_then(Value::as_str).unwrap_or_default().chars().take(limit).collect()
    };
    let kind = health::KINDS.iter().copied().find(|k| item.get("kind").and_then(Value::as_str) == Some(k))?;
    let ticket = item.get("ticket_id").and_then(Value::as_str).filter(|t| named.contains(*t))?;
    let title = text("title", 200);
    let rules_have_it = have
        .iter()
        .any(|row| row.kind == kind && row.ticket_id.as_deref() == Some(ticket) && !super::store::by_ai(row));
    if title.is_empty() || rules_have_it {
        return None;
    }
    let detail = text("detail", 300);
    let mut data = Map::new();
    data.insert("by".into(), json!("ai"));
    data.insert("why".into(), json!(detail));
    Some(Finding {
        kind,
        ticket_id: Some(ticket.to_string()),
        subject: ticket.to_string(),
        title,
        detail,
        score: item.get("score").and_then(Value::as_f64).unwrap_or(50.0).clamp(1.0, 100.0),
        data,
    })
}

/// The answer in the skill's shape; None when it is something else.
fn read(structured: &Map<String, Value>, named: &HashSet<String>, have: &[ai_insight::Model]) -> Option<Answer> {
    let order = structured.get("order").filter(|v| v.is_array())?;
    let summary = structured.get("summary").and_then(Value::as_str)?;
    let groups = structured.get("groups").and_then(Value::as_array).map(Vec::as_slice).unwrap_or_default();
    let items = structured.get("insights").and_then(Value::as_array).map(Vec::as_slice).unwrap_or_default();
    Some(Answer {
        order: strings(Some(order)),
        groups: groups.iter().map(|g| strings(Some(g))).collect(),
        added: items.iter().filter_map(|item| added(item, named, have)).collect(),
        summary: summary.chars().take(SUMMARY_MAX).collect(),
        actions: structured
            .get("actions")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .take(ACTIONS)
            .cloned()
            .collect(),
        cost: 0.0,
        tokens: 0,
    })
}

/// Words for a turn that did not give an answer: no token, path or trace. What a CLI that died wrote stays in the
/// run, which the round names.
fn failure(why: &str) -> String {
    let line = redact(why).lines().next().unwrap_or_default().to_string();
    let kept = match line.split_once("exited with code ") {
        Some((before, after)) => {
            let code: String = after.chars().take_while(char::is_ascii_digit).collect();
            format!("{before}exited with code {code}.")
        }
        None => line.chars().take(200).collect(),
    };
    if kept.is_empty() { "The AI could not finish.".to_string() } else { format!("The AI could not finish: {kept}") }
}

/// Runs the turn. `by`: who asked for the round. `on_run`: told the run's id as soon as there is one.
///
/// Returns `Ok(Err(Skip))` when it turns out that nobody can take the turn.
pub async fn ask(
    project_id: &str,
    cfg: &Config,
    facts: &Facts,
    by: &str,
    on_run: engine::OnRun,
) -> Result<Result<Outcome, Skip>, DbErr> {
    let session = database::session();
    let mut rows = ai_insight::Entity::find()
        .filter(ai_insight::Column::ProjectId.eq(project_id))
        .filter(ai_insight::Column::State.eq("open"))
        .order_by_desc(ai_insight::Column::Score)
        .all(&session)
        .await?;
    rows.sort_by(|a, b| f64::from(b.score).total_cmp(&f64::from(a.score)).then_with(|| a.id.cmp(&b.id)));
    drop(session);
    let (inputs, named) = inputs(project_id, &rows, facts);
    let name = format!("{}:health", sessions::board_name(project_id));
    let started = std::sync::Arc::new(std::sync::Mutex::new(None::<String>));
    let seen = started.clone();
    let mut opts = TurnOpts::new(&name, "board-health", inputs, by);
    opts.feature = "health";
    opts.schema = skills::schema_for("board-health").cloned().map_or(Schema::Skill, Schema::Given);
    opts.access = Access::ReadOnly { list_files: false };
    opts.fresh = true;
    opts.timeout_s = SILENT_S;
    opts.model = Some(&cfg.model);
    opts.effort = Some(&cfg.effort);
    opts.on_run = Some(Box::new(move |run_id| {
        *seen.lock().unwrap_or_else(PoisonError::into_inner) = Some(run_id.to_string());
        on_run(run_id);
    }));
    let turn = tokio::time::timeout(LIMIT, engine::turn(project_id, opts)).await;
    let run_id = started.lock().unwrap_or_else(PoisonError::into_inner).clone();
    let answer = match turn {
        Err(_) => Err("The AI took too long and was stopped.".to_string()),
        Ok(Err(Error::Db(err))) => return Err(err),
        Ok(Err(Error::Assist(AssistError { .. }))) => return Ok(Err(Skip::NotReady)),
        Ok(Err(other)) => Err(failure(&other.to_string())),
        Ok(Ok(out)) if out.state != "finished" => {
            let why = out.error.unwrap_or_default();
            if why.starts_with(engine::SIGNED_OUT) {
                return Ok(Err(Skip::NotReady));
            }
            Err(failure(&why))
        }
        Ok(Ok(out)) => {
            let structured = out.structured.clone().unwrap_or_default();
            match read(&structured, &named, &rows) {
                Some(mut answer) => {
                    answer.cost = out.cost;
                    answer.tokens = out.tokens_in + out.tokens_out;
                    Ok(answer)
                }
                None => Err("The AI's answer could not be read.".to_string()),
            }
        }
    };
    Ok(Ok(Outcome { run_id, answer }))
}

#[cfg(test)]
mod tests {
    use super::failure;

    #[test]
    fn a_failure_is_told_without_what_the_cli_printed() {
        let why = "Claude Code exited with code 1: Traceback (most recent call last): at /tmp/x.py";
        assert_eq!(failure(why), "The AI could not finish: Claude Code exited with code 1.");
        assert_eq!(failure("Overloaded"), "The AI could not finish: Overloaded");
        assert_eq!(failure(""), "The AI could not finish.");
    }
}
