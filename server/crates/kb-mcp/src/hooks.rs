//! Calls into the AI team (`services/ai/guard.py`), which the Python tools import late, inside a function. The AI
//! crate registers itself at startup (`kb-app/src/hooks.rs`); while the hook is not set a call acts as one from
//! outside any board run, which is what the guard does for a request without a run's token.
//!
//! The other calls into the AI team that tools make (`ai_runs.before_ticket_change`, `note_person_edit`,
//! `wake_new_assignee`, `ai_worktrees.on_status`) are already declared by the board: use
//! `kb_board::hooks::ai_runs()` for them, do not declare them again here (`before_ticket_change` and
//! `wake_new_assignee` below are the two calls the MCP operations make, with the `by` they pass).
//!
//! What a ticket read shows an AI run (`comment_view.for_caller`, `worktrees.brief`) has no hook in the board: it is
//! [`AiTicketViewHook`], declared here.

use std::sync::OnceLock;

use async_trait::async_trait;
use futures::future::BoxFuture;
use serde_json::{Map, Value};

use crate::common::{ToolError, ToolResult};
use kb_board::hooks::NewAssignee;

/// `services.ai.context.RunContext`: who is acting while a run's tool calls are handled.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct RunContext {
    pub run_id: String,
    pub member_id: String,
    pub member_name: String,
    pub project_id: String,
    /// None for a run that is not on a ticket
    pub ticket_id: Option<String>,
    pub on_behalf_of: String,
    /// work | ask
    pub mode: String,
    pub trigger: String,
    /// AI-to-AI hand-offs behind this run
    pub depth: i64,
    /// A Board AI chat answer that acts by risk tier: its board tools only read
    pub acts_by_tier: bool,
}

impl RunContext {
    /// Refuses a change for a run that may only read (mode `ask`), for the tools that do not go through the guard.
    ///
    /// # Errors
    /// The run only reads.
    pub fn may_write(&self) -> Result<(), ToolError> {
        if self.mode == "ask" && self.trigger != "assistant" {
            return Err(ToolError::Value(kb_ai::guard::ONLY_READS.to_string()));
        }
        Ok(())
    }
}

/// The operation a guarded call runs, given the arguments the guard settled on.
pub type GuardedCall = Box<dyn FnOnce(Map<String, Value>) -> BoxFuture<'static, ToolResult> + Send>;

/// The guard of the AI team: who an MCP call acts for.
#[async_trait]
pub trait AiGuardHook: Send + Sync {
    /// `guard.resolve()`: the run of the current MCP request, or the one already entered. `authorization` is the
    /// `Authorization` header of the request being handled (`None` over stdio or without one); a board run sends
    /// `Bearer kbr_…` (`common::request_token_of` reads the token). The error is the message of `AiActionError`
    /// (the run has ended).
    async fn resolve(&self, authorization: Option<&str>) -> Result<Option<RunContext>, String>;

    /// `guard.guarded(tool, action, given, call)`: run `call(given)` for an MCP tool, attributed to the AI run it
    /// comes from (and skipped when the run repeats a write it made right before it was resumed). Outside a run
    /// it is `call(given)`.
    async fn guarded(
        &self,
        tool: &str,
        action: &str,
        given: Map<String, Value>,
        authorization: Option<&str>,
        call: GuardedCall,
    ) -> ToolResult;
}

static AI_GUARD: OnceLock<Box<dyn AiGuardHook>> = OnceLock::new();

/// Register the AI team's guard (once, at startup; a second call is ignored).
pub fn set_ai_guard_hook(hook: Box<dyn AiGuardHook>) {
    let _ = AI_GUARD.set(hook);
}

/// The AI team's guard, when its crate has registered itself.
pub fn ai_guard() -> Option<&'static dyn AiGuardHook> {
    AI_GUARD.get().map(|hook| hook.as_ref())
}

/// What `get_ticket` shows of the AI team (`services/ai/comment_view.py`, `services/ai/worktrees.py`).
#[async_trait]
pub trait AiTicketViewHook: Send + Sync {
    /// `comment_view.for_caller(session, project_id, raw)`: for a call that carries an AI run's token, the comments
    /// as the run's prompt shows them (secrets redacted, other AIs' and outsiders' texts fenced as data, outsiders'
    /// comments held back) and how many were held back; `None` when the caller is not an AI run. The error is the
    /// message of the guard (the run has ended).
    async fn comments_for_caller(
        &self,
        project_id: &str,
        raw: Vec<Value>,
        authorization: Option<&str>,
    ) -> Result<Option<(Vec<Value>, i64)>, String>;

    /// `worktrees.brief(session, ticket_id)`: the ticket's worktree for an AI reading the ticket (`{path, branch,
    /// state, exists, uncommitted, outputs, note}`), `None` when the ticket has none.
    async fn worktree_brief(&self, ticket_id: &str) -> Result<Option<Value>, String>;
}

static AI_TICKET_VIEW: OnceLock<Box<dyn AiTicketViewHook>> = OnceLock::new();

/// Register what the AI team shows of a ticket (once, at startup; a second call is ignored).
pub fn set_ai_ticket_view_hook(hook: Box<dyn AiTicketViewHook>) {
    let _ = AI_TICKET_VIEW.set(hook);
}

/// What the AI team shows of a ticket, when its crate has registered itself.
pub fn ai_ticket_view() -> Option<&'static dyn AiTicketViewHook> {
    AI_TICKET_VIEW.get().map(|hook| hook.as_ref())
}

/// `ai_runs.before_ticket_change(ticket_id, status=, assignee=, deleting=)`, called with no `by`: Python then uses
/// `by or "board"`, which is what is passed. Skipped while the AI team has not registered its runs.
pub async fn before_ticket_change(
    ticket_id: &str,
    status: Option<&str>,
    assignee: NewAssignee<'_>,
    deleting: bool,
) -> Result<(), crate::common::ToolError> {
    if let Some(runs) = kb_board::hooks::ai_runs() {
        runs.before_ticket_change(ticket_id, status, assignee, deleting, "board").await.map_err(api_error)?;
    }
    Ok(())
}

/// `ai_runs.wake_new_assignee(ticket_id, assignee_id)`, called with no `by` (Python then starts the run with
/// `started_by="user"`, which is what is passed).
pub async fn wake_new_assignee(ticket_id: &str, assignee_id: &str) -> Result<(), crate::common::ToolError> {
    if let Some(runs) = kb_board::hooks::ai_runs() {
        runs.wake_new_assignee(ticket_id, assignee_id, "user").await.map_err(api_error)?;
    }
    Ok(())
}

/// What a call into the AI team raised as an `HTTPException` (`str(exc)`: `<status>: <detail>`).
fn api_error(err: kb_base::ApiError) -> crate::common::ToolError {
    let detail = match &err.detail {
        Value::String(text) => text.clone(),
        other => kb_base::pyjson::py_str(other),
    };
    crate::common::ToolError::Other(format!("{}: {detail}", err.status.as_u16()))
}

/// Where the board's skills are on this machine (`services/ai/board_skills.py`: `skill_dir`, `examples_dir`), which the
/// guides that name a folder (`docs_read(guides)`, `role_guide`, `design_guide`) print for an agent outside Claude
/// Code. The AI team writes the plugin folder (`plugin_dir()`) as it answers; without the hook the same paths are
/// answered from the data folder and nothing is written.
pub trait BoardSkillsHook: Send + Sync {
    /// `board_skills.skill_dir(name)`: the folder of one skill, with the files it carries.
    fn skill_dir(&self, name: &str) -> String;
    /// `board_skills.examples_dir()`: the design guide's exemplar boards.
    fn examples_dir(&self) -> String;
}

static BOARD_SKILLS: OnceLock<Box<dyn BoardSkillsHook>> = OnceLock::new();

/// Register the AI team's skill folders (once, at startup; a second call is ignored).
pub fn set_board_skills_hook(hook: Box<dyn BoardSkillsHook>) {
    let _ = BOARD_SKILLS.set(hook);
}

/// `str(Path(plugin_dir()) / "skills" / name)`: the plugin folder is `board-skills` beside the database.
fn plugin_skills(name: &str) -> String {
    let root = kb_db::database::get_db_path().parent().map(std::path::Path::to_path_buf).unwrap_or_default();
    root.join("board-skills").join("skills").join(name).to_string_lossy().into_owned()
}

/// `board_skills.skill_dir(name)`.
pub fn skill_dir(name: &str) -> String {
    match BOARD_SKILLS.get() {
        Some(hook) => hook.skill_dir(name),
        None => plugin_skills(name),
    }
}

/// `board_skills.examples_dir()`.
pub fn examples_dir() -> String {
    match BOARD_SKILLS.get() {
        Some(hook) => hook.examples_dir(),
        None => format!("{}/examples", plugin_skills("canvas-design")),
    }
}
