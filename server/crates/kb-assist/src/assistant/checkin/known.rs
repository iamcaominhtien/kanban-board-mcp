//! What the board already knows about a run that is quiet: it looks here before it asks the team anything
//! (issue #537, step 3).

use kb_ai::store::{loads, parse_iso};
use kb_base::time;
use kb_db::Session;
use kb_db::entities::{ai_question, ai_run, ai_run_step, ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder, QuerySelect};
use serde_json::{Value, json};

use crate::assistant::tidy::board;

/// No step for this long, in minutes, and a run counts as quiet.
pub const QUIET_MINUTES: i64 = 25;
/// Work for this long, in hours, without a ticked sub-task or criterion counts as quiet too.
pub const UNTICKED_HOURS: i64 = 3;
/// How many of the newest steps are read to find a command that still runs.
const STEPS_READ: u64 = 200;

/// Why nobody has to be asked, or why the question did not get there.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reason {
    /// A command is still running: a build or a test is work, not quiet.
    Command,
    /// The team asked a person something and the question is open.
    Question,
    /// The run is paused.
    Paused,
    /// The run is over.
    Ended,
    /// The question did not reach the run.
    NotLive,
}

impl Reason {
    /// The stored word.
    pub fn word(self) -> &'static str {
        match self {
            Self::Command => "command",
            Self::Question => "question",
            Self::Paused => "paused",
            Self::Ended => "ended",
            Self::NotLive => "not_live",
        }
    }
}

/// How many sub-tasks or criteria of a ticket are ticked.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Ticked {
    /// The ticked ones.
    pub done: usize,
    /// All of them.
    pub total: usize,
    /// "sub-tasks" when the ticket has any, else "criteria".
    pub of: &'static str,
}

/// What the board knows about one run at one moment.
#[derive(Debug, Clone, PartialEq)]
pub struct Known {
    /// The last thing the run did and when; None before its first step.
    pub last_step: Option<(String, String)>,
    /// How long ago the run showed its last sign of life, in seconds.
    pub quiet_seconds: i64,
    /// The command that still runs and since when.
    pub command: Option<(String, String)>,
    /// None for a ticket without sub-tasks and criteria.
    pub ticked: Option<Ticked>,
    /// The state of the run.
    pub state: String,
    /// Whether a question of the run waits for a person.
    pub question_open: bool,
    /// Whether the run is paused.
    pub paused: bool,
}

impl Known {
    /// What explains the quiet, so that the team is not asked.
    pub fn explains(&self) -> Option<Reason> {
        if !matches!(self.state.as_str(), "queued" | "starting" | "running" | "needs_input") {
            Some(Reason::Ended)
        } else if self.question_open || self.state == "needs_input" {
            Some(Reason::Question)
        } else if self.paused {
            Some(Reason::Paused)
        } else if self.command.is_some() {
            Some(Reason::Command)
        } else {
            None
        }
    }

    /// The JSON a check-in keeps: what was known when it was made.
    pub fn value(&self) -> Value {
        json!({
            "last_step": self.last_step.as_ref().map(|(text, at)| json!({"text": text, "at": at})),
            "quiet_seconds": self.quiet_seconds,
            "command": self.command.as_ref().map(|(name, since)| json!({"name": name, "since": since})),
            "tasks": self.ticked.map(|t| format!("{} of {}", t.done, t.total)),
            "tasks_of": self.ticked.map(|t| t.of),
            "run": {"state": self.state, "question_open": self.question_open, "paused": self.paused},
        })
    }
}

/// Seconds from the stored time to now; 0 for a time that says nothing.
fn seconds_since(at: Option<&str>) -> i64 {
    parse_iso(at).map_or(0, |at| (time::now() - at.to_utc()).num_seconds().max(0))
}

/// How many sub-tasks, or when it has none criteria, of the ticket are ticked.
pub fn ticked(ticket: &ticket::Model) -> Option<Ticked> {
    let count = |list: Vec<Value>, of| {
        let done = list.iter().filter(|item| item.get("done").and_then(Value::as_bool) == Some(true)).count();
        (!list.is_empty()).then_some(Ticked { done, total: list.len(), of })
    };
    count(board::list(&ticket.sub_tasks), "sub-tasks")
        .or_else(|| count(board::list(&ticket.acceptance_criteria), "criteria"))
}

/// Whether the run is quiet enough to look at: no sign of life for [`QUIET_MINUTES`], or [`UNTICKED_HOURS`] of work in
/// which nothing was ticked.
pub fn is_quiet(run: &ai_run::Model, ticket: &ticket::Model) -> bool {
    let began = run.started_at.as_deref();
    if seconds_since(run.last_output_at.as_deref().or(began)) >= QUIET_MINUTES * 60 {
        return true;
    }
    let since_tick = board::list(&ticket.activity_log)
        .iter()
        .filter(|entry| {
            matches!(entry.get("field").and_then(Value::as_str), Some("sub_task" | "acceptance_criterion"))
                && entry.get("to").and_then(Value::as_str) == Some("done")
        })
        .map(|entry| seconds_since(entry.get("at").and_then(Value::as_str)))
        .min();
    let worked = seconds_since(began);
    since_tick.map_or(worked, |tick| tick.min(worked)) >= UNTICKED_HOURS * 3600
}

/// Whether the step is something the run did: not a role's marker and not a line somebody sent to it.
fn of_the_run(step: &ai_run_step::Model) -> bool {
    let sent_in =
        step.kind == "message" && loads(Some(&step.detail), json!({})).get("direction").is_some_and(|d| d == "in");
    step.kind != "role" && !sent_in
}

/// Whether the command step has no result yet.
fn unfinished(step: &ai_run_step::Model) -> bool {
    let detail = loads(Some(&step.detail), json!({}));
    step.output.is_none() && detail.get("exit_code").is_none() && detail.get("is_error").is_none()
}

/// What the board knows about `run` now.
///
/// # Errors
///
/// The database could not be read.
pub async fn gather(session: &Session, run: &ai_run::Model, ticket: &ticket::Model) -> Result<Known, DbErr> {
    let mut steps = ai_run_step::Entity::find()
        .filter(ai_run_step::Column::RunId.eq(run.id.as_str()))
        .order_by_desc(ai_run_step::Column::Seq)
        .limit(STEPS_READ)
        .all(session)
        .await?;
    steps.retain(of_the_run);
    // a command of before a restart never got its result: the process that ran it is gone
    let restarted = kb_ai_run::resources::restarts_of(run)
        .iter()
        .filter_map(|r| parse_iso(r.get("at").and_then(Value::as_str)))
        .map(|at| at.to_utc())
        .max();
    // the newest one without a result, also when a shorter command ran and ended after it
    let command = steps
        .iter()
        .filter(|step| step.kind == "command" && unfinished(step))
        .find(|step| restarted.is_none_or(|r| parse_iso(Some(&step.at)).is_some_and(|at| at.to_utc() > r)));
    let asked = ai_question::Entity::find()
        .filter(ai_question::Column::RunId.eq(run.id.as_str()))
        .filter(ai_question::Column::State.eq("open"))
        .one(session)
        .await?;
    Ok(Known {
        last_step: steps.first().map(|step| (step.title.clone(), step.at.clone())),
        quiet_seconds: seconds_since(run.last_output_at.as_deref().or(run.started_at.as_deref())),
        command: command.map(|step| (step.title.clone(), step.at.clone())),
        ticked: ticked(ticket),
        state: run.state.clone(),
        question_open: asked.is_some(),
        paused: run.paused,
    })
}

#[cfg(test)]
mod tests {
    use super::{Known, Reason};

    fn known() -> Known {
        Known {
            last_step: None,
            quiet_seconds: 1600,
            command: None,
            ticked: None,
            state: "running".to_string(),
            question_open: false,
            paused: false,
        }
    }

    #[test]
    fn a_question_a_pause_a_command_and_an_end_explain_the_quiet() {
        assert_eq!(known().explains(), None);
        let command = Some(("cargo build".to_string(), "2026-10-14T14:22:00Z".to_string()));
        assert_eq!(Known { command: command.clone(), ..known() }.explains(), Some(Reason::Command));
        assert_eq!(Known { paused: true, command, ..known() }.explains(), Some(Reason::Paused));
        assert_eq!(Known { question_open: true, paused: true, ..known() }.explains(), Some(Reason::Question));
        assert_eq!(Known { state: "needs_input".to_string(), ..known() }.explains(), Some(Reason::Question));
        assert_eq!(
            Known { state: "finished".to_string(), question_open: true, ..known() }.explains(),
            Some(Reason::Ended)
        );
    }
}
