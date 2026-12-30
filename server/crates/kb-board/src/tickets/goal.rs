//! The goal page of a release (issue #495): the goal and its six other parts, what the PM of the team said about it,
//! and the points the PM cannot decide. Both are kept as JSON on the row of the release, and every change goes through
//! this file, in one transaction that holds that row.
//!
//! A person writes one field at a time and says what was there before, so nobody overwrites what somebody else wrote
//! meanwhile. "Done when" is written line by line: each line has an id that stays with it, so a change always reaches
//! the line it was made for, however the list moved meanwhile. An AI writes a whole page, only while the release is a
//! draft, and never replaces a field, or a line of "Done when", that a person wrote.

use std::collections::BTreeMap;

use kb_base::pytext;
use kb_base::time;
use kb_db::entities::release;
use kb_db::sea_orm::DbErr;
use kb_db::{Session, save_model};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::hooks;

/// The longest text of a field, a line or an answer, in characters.
pub const MAX_TEXT: usize = 4000;
/// The most lines a list of the goal holds.
pub const MAX_LINES: usize = 50;
/// The most points the PM can ask at once, answered ones included.
pub const MAX_POINTS: usize = 20;
/// The most answers one point offers.
pub const MAX_OPTIONS: usize = 6;

/// The longest id of a line, in characters.
const MAX_LINE_ID: usize = 40;
/// How many removed lines are remembered.
const MAX_GONE: usize = 100;

/// How the instruction of "Ask the PM" begins: a run, or a retry of it, is told by these words.
pub const ASK_LEAD: &str = "Make the goal of release";

/// What a person is told whose answer was meant for another question.
const POINT_CHANGED: &str = "The PM changed this question meanwhile. Read it again.";

const POINTS_CHANGED: &str = "The PM changed the points meanwhile. Read them again.";

/// What an AI is told when the release is not a draft.
pub const NOT_FOR_AI: &str = "Only the goal of a release that is not approved yet can be written by AI.";

/// Why something with a goal is refused.
#[derive(Debug)]
pub enum GoalError {
    /// No release or point with that name.
    NotFound(String),
    /// Not for this writer.
    Forbidden(String),
    /// It cannot be done as things are now.
    Refused(String),
    /// What was sent is not a goal.
    Invalid(String),
    /// The database call failed.
    Db(DbErr),
}

impl From<DbErr> for GoalError {
    fn from(err: DbErr) -> Self {
        GoalError::Db(err)
    }
}

impl std::fmt::Display for GoalError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            GoalError::NotFound(text)
            | GoalError::Forbidden(text)
            | GoalError::Refused(text)
            | GoalError::Invalid(text) => f.write_str(text),
            GoalError::Db(err) => write!(f, "{err}"),
        }
    }
}

impl std::error::Error for GoalError {}

/// A part of the goal page.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Field {
    /// The goal, one sentence.
    Goal,
    /// Who it is for.
    ForWhom,
    /// One example of it.
    Example,
    /// The lines that say when it is done.
    DoneWhen,
    /// What is left out this time.
    NotThisTime,
    /// What would make the owner say no.
    RejectIf,
    /// What must not break.
    MustNotBreak,
}

impl Field {
    /// Every field, in the order of the page.
    pub const ALL: &[Field] = &[
        Field::Goal,
        Field::ForWhom,
        Field::Example,
        Field::DoneWhen,
        Field::NotThisTime,
        Field::RejectIf,
        Field::MustNotBreak,
    ];

    /// The name in the JSON of the page.
    pub fn name(self) -> &'static str {
        match self {
            Field::Goal => "goal",
            Field::ForWhom => "for_whom",
            Field::Example => "example",
            Field::DoneWhen => "done_when",
            Field::NotThisTime => "not_this_time",
            Field::RejectIf => "reject_if",
            Field::MustNotBreak => "must_not_break",
        }
    }

    /// The words above it on the page.
    pub fn label(self) -> &'static str {
        match self {
            Field::Goal => "The goal",
            Field::ForWhom => "For whom",
            Field::Example => "For example",
            Field::DoneWhen => "Done when",
            Field::NotThisTime => "Not this time",
            Field::RejectIf => "What would make you say no",
            Field::MustNotBreak => "What must not break",
        }
    }

    /// The field with that name.
    pub fn parse(name: &str) -> Option<Field> {
        Field::ALL.iter().copied().find(|field| field.name() == name)
    }

    /// Whether it is a list of lines, and not one text.
    pub fn is_list(self) -> bool {
        !matches!(self, Field::Goal | Field::ForWhom | Field::Example)
    }
}

/// What one field holds.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Content {
    Text(String),
    Lines(Vec<String>),
}

fn too_long(text: &str) -> bool {
    text.chars().count() > MAX_TEXT
}

fn clean_text(value: &Value, name: &str) -> Result<String, GoalError> {
    let text = match value {
        Value::Null => String::new(),
        Value::String(text) => pytext::strip(text).to_string(),
        _ => return Err(GoalError::Invalid(format!("{name} is a text."))),
    };
    if too_long(&text) {
        return Err(GoalError::Invalid(format!("{name} has at most {MAX_TEXT} characters.")));
    }
    Ok(text)
}

/// The value of a field as the page keeps it: trimmed, and without empty lines.
fn clean(field: Field, value: &Value) -> Result<Content, GoalError> {
    let name = field.label();
    if !field.is_list() {
        return Ok(Content::Text(clean_text(value, name)?));
    }
    let items = match value {
        Value::Null => return Ok(Content::Lines(Vec::new())),
        Value::Array(items) => items,
        _ => return Err(GoalError::Invalid(format!("{name} is a list of lines."))),
    };
    let mut lines = Vec::new();
    for item in items {
        let line = clean_text(item, name)?;
        if !line.is_empty() {
            lines.push(line);
        }
    }
    if lines.len() > MAX_LINES {
        return Err(GoalError::Invalid(format!("{name} has at most {MAX_LINES} lines.")));
    }
    Ok(Content::Lines(lines))
}

/// Who wrote a field last.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Writer {
    /// The name as the board shows it.
    pub name: String,
    /// A person, and not an AI: an AI does not replace what a person wrote.
    pub person: bool,
}

/// One line of "Done when".
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Line {
    /// Names the line as long as it is there; an id is not given to another line.
    pub id: String,
    /// What it says.
    pub text: String,
    /// Who wrote it, or asked for it with an answer.
    pub by: Writer,
}

/// A line, or an earlier wording of one, that is not in "Done when" any more.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GoneLine {
    /// The id it had.
    pub id: String,
    /// What it said.
    pub text: String,
    /// Who had written it: a line that is put back is theirs again.
    pub owner: Writer,
    /// Who took it away. An AI does not bring back what a person removed.
    pub by: Writer,
}

/// The goal page.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Goal {
    /// The goal, one sentence.
    pub goal: String,
    /// Who it is for.
    pub for_whom: String,
    /// One example of it.
    pub example: String,
    /// The lines that say when it is done.
    pub done_when: Vec<Line>,
    /// What was removed from `done_when`, the newest last.
    pub gone: Vec<GoneLine>,
    /// The number of the last id that was made here for a line.
    pub last_line: u32,
    /// What is left out this time.
    pub not_this_time: Vec<String>,
    /// What would make the owner say no.
    pub reject_if: Vec<String>,
    /// What must not break.
    pub must_not_break: Vec<String>,
    /// Field name to who wrote it last.
    pub by: BTreeMap<String, Writer>,
}

impl Goal {
    fn get(&self, field: Field) -> Content {
        match field {
            Field::Goal => Content::Text(self.goal.clone()),
            Field::ForWhom => Content::Text(self.for_whom.clone()),
            Field::Example => Content::Text(self.example.clone()),
            Field::DoneWhen => Content::Lines(self.line_texts()),
            Field::NotThisTime => Content::Lines(self.not_this_time.clone()),
            Field::RejectIf => Content::Lines(self.reject_if.clone()),
            Field::MustNotBreak => Content::Lines(self.must_not_break.clone()),
        }
    }

    /// The lines of "Done when" as texts.
    fn line_texts(&self) -> Vec<String> {
        self.done_when.iter().map(|line| line.text.clone()).collect()
    }

    /// A line that is new, with an id no other line has or had.
    fn new_line(&mut self, text: String, by: Writer) -> Line {
        loop {
            self.last_line += 1;
            let id = format!("l{}", self.last_line);
            // a window names the lines it adds itself, and may have used this one
            if !self.done_when.iter().any(|line| line.id == id) {
                return Line { id, text, by };
            }
        }
    }

    fn has_line(&self, text: &str) -> bool {
        self.done_when.iter().any(|line| line.text == text)
    }

    /// Remembers a line, or its wording, that `by` took away.
    fn forget(&mut self, line: Line, by: &Writer) {
        self.gone.push(GoneLine { id: line.id, text: line.text, owner: line.by, by: by.clone() });
        if self.gone.len() > MAX_GONE {
            // what a person removed is remembered longest
            let oldest = self.gone.iter().position(|gone| !gone.by.person).unwrap_or(0);
            self.gone.remove(oldest);
        }
    }

    /// Whether a person removed this text and nobody put it back.
    fn removed_by_person(&self, text: &str) -> bool {
        self.gone.iter().any(|gone| gone.by.person && gone.text == text) && !self.has_line(text)
    }

    /// The person `by` has the whole list as they want it. A line that says the same stays the same line.
    fn set_lines(&mut self, wanted: Vec<String>, by: &Writer) {
        let mut before = std::mem::take(&mut self.done_when);
        for text in wanted {
            let line = match before.iter().position(|line| line.text == text) {
                Some(at) => before.remove(at),
                None => self.new_line(text, by.clone()),
            };
            self.done_when.push(line);
        }
        for line in before {
            self.forget(line, by);
        }
    }

    /// An AI writes the list: a person's lines stay where they are, and what a person removed does not come back.
    /// Returns whether that kept anything from being as the AI wanted it.
    fn set_lines_by_ai(&mut self, wanted: &[String], by: &Writer) -> bool {
        let refused = wanted.iter().any(|text| self.removed_by_person(text));
        let mut new: Vec<String> = Vec::new();
        for text in wanted {
            if !self.has_line(text) && !self.removed_by_person(text) && !new.contains(text) {
                new.push(text.clone());
            }
        }
        let before = std::mem::take(&mut self.done_when);
        let stays = |line: &Line| line.by.person || wanted.contains(&line.text);
        let kept = before.iter().any(|line| line.by.person && !wanted.contains(&line.text));
        let room = MAX_LINES.saturating_sub(before.iter().filter(|line| stays(line)).count());
        let full = new.len() > room;
        new.truncate(room);
        let mut new = new.into_iter();
        for line in before {
            if stays(&line) {
                self.done_when.push(line);
                continue;
            }
            // the place of a line that goes is taken by a new one, never its id: the words are about something else
            if let Some(text) = new.next() {
                let line = self.new_line(text, by.clone());
                self.done_when.push(line);
            }
            self.forget(line, by);
        }
        for text in new {
            let line = self.new_line(text, by.clone());
            self.done_when.push(line);
        }
        refused || kept || full
    }

    /// Writes down who changed a field last.
    fn sign(&mut self, field: Field, by: &Writer) {
        self.by.insert(field.name().into(), by.clone());
    }

    /// The lines of "Done when" with their ids, as a window shows and changes them.
    pub fn lines(&self) -> Value {
        self.done_when.iter().map(|line| json!({"id": line.id, "text": line.text})).collect()
    }

    /// The lines of "Done when" that a person wrote or chose.
    pub fn owners_lines(&self) -> Vec<&str> {
        self.done_when.iter().filter(|line| line.by.person).map(|line| line.text.as_str()).collect()
    }

    /// What a person took out of "Done when" or worded differently.
    pub fn removed_lines(&self) -> Vec<&str> {
        let mut out: Vec<&str> = Vec::new();
        for gone in &self.gone {
            if self.removed_by_person(&gone.text) && !out.contains(&gone.text.as_str()) {
                out.push(&gone.text);
            }
        }
        out
    }

    /// Writes a field. "Done when" has its own ways: [`Goal::set_lines`] and [`Goal::set_lines_by_ai`].
    fn set(&mut self, field: Field, content: Content) {
        match (field, content) {
            (Field::Goal, Content::Text(text)) => self.goal = text,
            (Field::ForWhom, Content::Text(text)) => self.for_whom = text,
            (Field::Example, Content::Text(text)) => self.example = text,
            (Field::NotThisTime, Content::Lines(lines)) => self.not_this_time = lines,
            (Field::RejectIf, Content::Lines(lines)) => self.reject_if = lines,
            (Field::MustNotBreak, Content::Lines(lines)) => self.must_not_break = lines,
            _ => {}
        }
    }

    /// The seven fields, without who wrote them.
    pub fn fields(&self) -> Value {
        json!({
            "goal": self.goal,
            "for_whom": self.for_whom,
            "example": self.example,
            "done_when": self.line_texts(),
            "not_this_time": self.not_this_time,
            "reject_if": self.reject_if,
            "must_not_break": self.must_not_break,
        })
    }
}

/// One answer a point offers.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Choice {
    /// Names the answer within its point.
    pub key: String,
    /// What it says.
    pub label: String,
    /// What it costs, or why.
    pub cost: String,
    /// The PM would take it.
    pub suggested: bool,
    /// A line that goes into "Done when" while this is the answer.
    pub line: String,
}

/// How the line of an answer came into "Done when".
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Put {
    /// The answer added it.
    Added,
    /// The PM had written it, and the answer made it the person's.
    Taken(Writer),
    /// A person had it there already.
    There,
}

/// The line of "Done when" that goes with an answer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AnswerLine {
    /// The id of the line.
    pub id: String,
    /// What it said when the answer was given.
    pub text: String,
    /// How it came there.
    pub put: Put,
}

/// What a person answered to a point.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Answer {
    /// The answer that was picked; `None` for words of their own.
    pub key: Option<String>,
    /// What was picked or typed.
    pub text: String,
    /// Who answered.
    pub by: String,
    /// When.
    pub at: String,
    /// The line that goes with this answer; `None` when it has none.
    pub line: Option<AnswerLine>,
}

/// Something the PM cannot decide.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Point {
    /// Names the point within its release.
    pub id: String,
    /// The question.
    pub text: String,
    /// The answers it offers.
    pub options: Vec<Choice>,
    /// What a person answered.
    pub answer: Option<Answer>,
}

/// What the PM said and asks.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Points {
    /// The goal in the PM's own words.
    pub said: String,
    /// What it cannot decide.
    pub points: Vec<Point>,
    /// The run of the last "Ask the PM".
    pub asked: Option<String>,
    /// The runs that wrote the page since that "Ask the PM".
    pub wrote: Vec<String>,
    /// The number of the last point: the id of a point that went is not given to another question.
    pub last_point: u32,
}

impl Points {
    /// How many points nobody answered.
    pub fn open(&self) -> usize {
        self.points.iter().filter(|point| point.answer.is_none()).count()
    }
}

fn stored<T: Default + for<'de> Deserialize<'de>>(text: Option<&str>) -> T {
    text.and_then(|text| serde_json::from_str(text).ok()).unwrap_or_default()
}

fn read_stored<T: Default + for<'de> Deserialize<'de>>(text: Option<&str>) -> Result<T, GoalError> {
    text.map_or_else(
        || Ok(T::default()),
        |text| serde_json::from_str(text).map_err(|err| GoalError::Db(DbErr::Json(err.to_string()))),
    )
}

/// The goal page of a release, as it is kept.
pub fn page_of(row: &release::Model) -> (Goal, Points) {
    (stored(row.goal.as_deref()), stored(row.points.as_deref()))
}

/// Why nobody changes the goal of a release in this state; `None` while it can be changed.
pub fn closed_for_change(state: &str) -> Option<&'static str> {
    match state {
        "ready" | "handed_over" => Some("The goal does not change while the release is ready or handed over."),
        "released" => Some("The goal of a released release does not change."),
        "closed" => Some("The goal of a closed release does not change."),
        _ => None,
    }
}

/// The row of a release that is held until [`Held::save`].
struct Held {
    session: Session,
    before: release::Model,
    goal: Goal,
    points: Points,
}

impl Held {
    async fn open(release_id: &str) -> Result<Held, GoalError> {
        let session = kb_db::session();
        let row = session.read_for_edit::<release::Entity, _>(release_id.to_string()).await?;
        let Some(before) = row else {
            return Err(GoalError::NotFound(format!("Release {release_id} not found")));
        };
        let (goal, points) = (read_stored(before.goal.as_deref())?, read_stored(before.points.as_deref())?);
        Ok(Held { session, before, goal, points })
    }

    /// Refuses a change in a state where nobody changes the goal.
    fn may_change(&self) -> Result<(), GoalError> {
        closed_for_change(&self.before.state).map_or(Ok(()), |why| Err(GoalError::Refused(why.into())))
    }

    /// An answer is given or taken back only while the release is planned.
    fn may_answer(&self) -> Result<(), GoalError> {
        self.may_change()?;
        if self.before.state != "draft" {
            return Err(GoalError::Refused(
                "The points are answered before the release is approved. Change the goal's text instead.".into(),
            ));
        }
        Ok(())
    }

    /// Writes the page, then tells the open windows. `false` when nothing changed.
    async fn save(self) -> Result<bool, GoalError> {
        let Held { session, before, goal, points } = self;
        let empty = |same: bool, text: String| (!same).then_some(text);
        let mut now = before.clone();
        now.goal = empty(goal == Goal::default(), serde_json::to_string(&goal).unwrap_or_default());
        now.points = empty(points == Points::default(), serde_json::to_string(&points).unwrap_or_default());
        if now == before {
            return Ok(false);
        }
        save_model(&session, &before, now).await?;
        session.commit().await?;
        publish(&before.ticket_id).await;
        Ok(true)
    }
}

async fn publish(release_id: &str) {
    let mut event = Map::new();
    event.insert("key".into(), json!(release_id));
    kb_base::events::publish_typed("release", &event).await;
}

/// The goal of an approved release changed: the release stops for it.
async fn tell_of_change(release_id: &str, state: &str) {
    if matches!(state, "running" | "paused") {
        if let Some(ai) = hooks::ai_runs() {
            ai.release_goal_changed(release_id).await;
        }
    }
}

/// A person writes one field. `was` is what the field held when they started; when somebody else changed it
/// meanwhile, nothing is written.
///
/// # Errors
/// An unknown release, a release whose goal does not change, a value that does not fit the field, or
/// `Refused("Changed by <name>")`.
pub async fn write_field(
    release_id: &str,
    field: Field,
    value: &Value,
    was: &Value,
    by: &str,
) -> Result<(), GoalError> {
    let wanted = clean(field, value)?;
    let was = clean(field, was)?;
    let mut held = Held::open(release_id).await?;
    held.may_change()?;
    let now = held.goal.get(field);
    if now == wanted {
        return Ok(());
    }
    if now != was {
        let who = held.goal.by.get(field.name()).map_or("somebody else", |writer| writer.name.as_str());
        return Err(GoalError::Refused(format!("Changed by {who}")));
    }
    let by = person(by);
    match (field, wanted) {
        (Field::DoneWhen, Content::Lines(lines)) => held.goal.set_lines(lines, &by),
        (field, wanted) => held.goal.set(field, wanted),
    }
    held.goal.sign(field, &by);
    save_change(held, release_id).await
}

fn person(name: &str) -> Writer {
    Writer { name: name.into(), person: true }
}

async fn save_change(held: Held, release_id: &str) -> Result<(), GoalError> {
    let state = held.before.state.clone();
    if held.save().await? {
        tell_of_change(release_id, &state).await;
    }
    Ok(())
}

/// What a person does with one line of "Done when".
#[derive(Debug, Clone, Default)]
pub struct LineEdit {
    /// The line: one that is there, or the id a window made for a line it adds.
    pub id: String,
    /// What the line says from now on; empty takes it away.
    pub text: String,
    /// What it said when the person started; `None` for a line that was not there.
    pub was: Option<String>,
    /// Where a new line goes, counted from 0; `None` puts it last.
    pub at: Option<usize>,
    /// The person knows that the line was removed and puts it back. Without it a new line whose id was removed
    /// meanwhile is refused: it is the late retry of an add.
    pub back: bool,
}

fn is_line_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= MAX_LINE_ID
        && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// A person changes, adds or removes one line of "Done when"; every other line stays as it is, whatever happened to the
/// list meanwhile. The same edit sent again changes nothing.
///
/// # Errors
/// An unknown release, a release whose goal does not change, a line that does not fit, or `Refused("Changed by
/// <name>")` when the line does not say `was` any more or is gone.
pub async fn write_line(release_id: &str, edit: LineEdit, by: &str) -> Result<(), GoalError> {
    let name = Field::DoneWhen.label();
    if !is_line_id(&edit.id) {
        return Err(GoalError::Invalid("The id of a line has small letters, digits and hyphens only.".into()));
    }
    let text = clean_text(&Value::String(edit.text), name)?;
    let was = edit.was.map(|was| clean_text(&Value::String(was), name)).transpose()?;
    let by = person(by);
    let mut held = Held::open(release_id).await?;
    held.may_change()?;
    let goal = &mut held.goal;
    let changed_by = |who: Option<&Writer>| {
        GoalError::Refused(format!("Changed by {}", who.map_or("somebody else", |who| who.name.as_str())))
    };
    let place = goal.done_when.iter().position(|line| line.id == edit.id);
    match place {
        Some(at) => {
            let line = &goal.done_when[at];
            if line.text == text {
                return Ok(());
            }
            if was.as_ref() != Some(&line.text) {
                return Err(changed_by(Some(&line.by)));
            }
            let before = if text.is_empty() {
                goal.done_when.remove(at)
            } else {
                std::mem::replace(&mut goal.done_when[at], Line { id: edit.id, text, by: by.clone() })
            };
            goal.forget(before, &by);
        }
        // it is gone already, as this person wants it
        None if text.is_empty() => return Ok(()),
        None if was.is_some() || (!edit.back && goal.gone.iter().any(|gone| gone.id == edit.id)) => {
            return Err(changed_by(goal.gone.iter().rev().find(|gone| gone.id == edit.id).map(|gone| &gone.by)));
        }
        None => {
            if goal.done_when.len() >= MAX_LINES {
                return Err(GoalError::Invalid(format!("{name} has at most {MAX_LINES} lines.")));
            }
            let at = edit.at.unwrap_or(usize::MAX).min(goal.done_when.len());
            // the same words put back are whose they were, and nobody removed them after all
            let gone = goal.gone.iter().rposition(|gone| gone.id == edit.id).filter(|&i| goal.gone[i].text == text);
            let owner = gone.map_or_else(|| by.clone(), |i| goal.gone.remove(i).owner);
            goal.done_when.insert(at, Line { id: edit.id, text, by: owner });
        }
    }
    goal.sign(Field::DoneWhen, &by);
    save_change(held, release_id).await
}

/// What an AI writes: any of the fields, the PM's words and the points.
#[derive(Debug, Default)]
pub struct Draft {
    /// Field name to value.
    pub fields: Map<String, Value>,
    /// The goal in the PM's own words.
    pub said: Option<String>,
    /// The points it cannot decide, replacing the open ones.
    pub points: Option<Vec<Value>>,
}

/// The words of a question, for telling whether two are the same.
fn same_question(text: &str) -> String {
    text.to_lowercase().split_whitespace().collect::<Vec<_>>().join(" ")
}

fn choice_of(number: usize, value: &Value) -> Result<Choice, GoalError> {
    let Some(given) = value.as_object() else {
        return Err(GoalError::Invalid("An answer of a point is an object with a label.".into()));
    };
    let text = |name: &str| clean_text(given.get(name).unwrap_or(&Value::Null), name);
    let label = text("label")?;
    if label.is_empty() {
        return Err(GoalError::Invalid("An answer of a point needs a label.".into()));
    }
    let key = text("key")?;
    Ok(Choice {
        key: if key.is_empty() { number.to_string() } else { key },
        label,
        cost: text("cost")?,
        suggested: given.get("suggested").and_then(Value::as_bool).unwrap_or(false),
        line: text("line")?,
    })
}

fn point_of(value: &Value) -> Result<Point, GoalError> {
    let Some(given) = value.as_object() else {
        return Err(GoalError::Invalid("A point is an object with a text and options.".into()));
    };
    let text = clean_text(given.get("text").unwrap_or(&Value::Null), "text")?;
    if text.is_empty() {
        return Err(GoalError::Invalid("A point needs its question in `text`.".into()));
    }
    let listed = given.get("options").and_then(Value::as_array).map(Vec::as_slice).unwrap_or_default();
    if !(2..=MAX_OPTIONS).contains(&listed.len()) {
        return Err(GoalError::Invalid(format!("A point has 2 to {MAX_OPTIONS} options.")));
    }
    let mut options: Vec<Choice> = Vec::new();
    for (index, value) in listed.iter().enumerate() {
        let mut choice = choice_of(index + 1, value)?;
        if options.iter().any(|other| other.key == choice.key) {
            return Err(GoalError::Invalid("Two options of a point have the same key.".into()));
        }
        // one suggestion at most
        choice.suggested &= !options.iter().any(|other| other.suggested);
        options.push(choice);
    }
    Ok(Point { id: String::new(), text, options, answer: None })
}

/// The answered points stay; the others are replaced by the new ones that ask something else.
/// `last` is the number of the last id given.
fn merge_points(have: &[Point], wanted: Vec<Point>, last: &mut u32) -> Result<Vec<Point>, GoalError> {
    let mut out: Vec<Point> = have.iter().filter(|point| point.answer.is_some()).cloned().collect();
    for mut point in wanted {
        let question = same_question(&point.text);
        if out.iter().any(|other| same_question(&other.text) == question) {
            continue;
        }
        point.id = match have.iter().find(|old| same_question(&old.text) == question) {
            Some(old) => old.id.clone(),
            None => {
                *last += 1;
                format!("p{last}")
            }
        };
        out.push(point);
    }
    if out.len() > MAX_POINTS {
        return Err(GoalError::Invalid(format!("A goal has at most {MAX_POINTS} points.")));
    }
    Ok(out)
}

/// An AI writes the goal page of a draft. A field a person wrote keeps what the person wrote, and "Done when" keeps the
/// person's lines beside the AI's; the names of the fields where that made a difference are returned.
///
/// # Errors
/// An unknown release, `Forbidden` when it is not a draft, or a part that does not fit.
pub async fn write_by_ai(
    release_id: &str,
    draft: Draft,
    by: &str,
    run_id: Option<&str>,
) -> Result<Vec<&'static str>, GoalError> {
    let mut fields = Vec::new();
    for (name, value) in &draft.fields {
        let field = Field::parse(name).ok_or_else(|| GoalError::Invalid(format!("A goal has no field {name}.")))?;
        fields.push((field, clean(field, value)?));
    }
    let said = draft.said.map(|said| clean_text(&Value::String(said), "said")).transpose()?;
    let points = draft.points.map(|list| list.iter().map(point_of).collect::<Result<Vec<_>, _>>()).transpose()?;
    let mut held = Held::open(release_id).await?;
    if held.before.state != "draft" {
        return Err(GoalError::Forbidden(NOT_FOR_AI.into()));
    }
    let mut kept = Vec::new();
    let by = Writer { name: by.into(), person: false };
    for (field, content) in fields {
        if held.goal.get(field) == content {
            continue;
        }
        if let (Field::DoneWhen, Content::Lines(lines)) = (field, &content) {
            let before = held.goal.get(field);
            if held.goal.set_lines_by_ai(lines, &by) {
                kept.push(field.name());
            }
            if held.goal.get(field) != before {
                held.goal.sign(field, &by);
            }
            continue;
        }
        if held.goal.by.get(field.name()).is_some_and(|writer| writer.person) {
            kept.push(field.name());
            continue;
        }
        held.goal.set(field, content);
        held.goal.sign(field, &by);
    }
    if let Some(said) = said {
        held.points.said = said;
    }
    if let Some(points) = points {
        held.points.points = merge_points(&held.points.points, points, &mut held.points.last_point)?;
    }
    if let Some(run_id) = run_id {
        if !held.points.wrote.iter().any(|wrote| wrote == run_id) {
            held.points.wrote.push(run_id.to_string());
        }
    }
    held.save().await?;
    Ok(kept)
}

/// What a person picks.
#[derive(Debug, Clone)]
pub enum Pick {
    /// One of the answers, by its key.
    Option(String),
    /// Words of their own.
    Words(String),
}

/// The question, and the answer, a person had before them when they picked. The PM may have asked something else since.
#[derive(Debug, Clone, Default)]
pub struct Seen {
    /// The question.
    pub question: Option<String>,
    /// What the picked answer said.
    pub label: Option<String>,
}

impl Seen {
    /// Refuses an answer that was meant for another question, or for another answer to it.
    fn check(&self, point: &Point, key: Option<&str>) -> Result<(), GoalError> {
        let other_question = self.question.as_ref().is_some_and(|question| *question != point.text);
        let choice = point.options.iter().find(|choice| Some(choice.key.as_str()) == key);
        let other_answer = self.label.as_ref().is_some_and(|label| choice.is_none_or(|choice| choice.label != *label));
        if other_question || other_answer {
            return Err(GoalError::Refused(POINT_CHANGED.into()));
        }
        Ok(())
    }
}

/// Gives a point its answer. The same answer again changes nothing.
fn give(held: &mut Held, id: &str, pick: &Pick, by: &str) -> Result<(), GoalError> {
    let goal = &mut held.goal;
    let point = held.points.points.iter_mut().find(|point| point.id == id);
    let Some(point) = point else { return Err(GoalError::NotFound(format!("Point {id} not found"))) };
    let (key, text, line) = match pick {
        Pick::Option(key) => {
            let choice = point.options.iter().find(|choice| &choice.key == key);
            let choice = choice.ok_or_else(|| GoalError::Invalid(format!("This point has no answer {key}.")))?;
            (Some(choice.key.clone()), choice.label.clone(), choice.line.clone())
        }
        Pick::Words(words) => {
            let words = clean_text(&Value::String(words.clone()), "The answer")?;
            if words.is_empty() {
                return Err(GoalError::Invalid("Type an answer first".into()));
            }
            (None, words.clone(), words)
        }
    };
    if let Some(answer) = &point.answer {
        if answer.key == key && answer.text == text {
            return Ok(());
        }
        return Err(GoalError::Refused(format!("Changed by {}", answer.by)));
    }
    let by_person = person(by);
    let line = if line.is_empty() {
        None
    } else if let Some(there) = goal.done_when.iter_mut().find(|there| there.text == line) {
        // the person has chosen it now, so the PM does not take it away; another person's line stays theirs
        let put = if there.by.person { Put::There } else { Put::Taken(std::mem::replace(&mut there.by, by_person)) };
        Some(AnswerLine { id: there.id.clone(), text: line, put })
    } else {
        if goal.done_when.len() >= MAX_LINES {
            return Err(GoalError::Refused(format!("\"Done when\" has {MAX_LINES} lines already. Delete one first.")));
        }
        let new = goal.new_line(line.clone(), by_person.clone());
        let id = new.id.clone();
        goal.done_when.push(new);
        goal.sign(Field::DoneWhen, &by_person);
        Some(AnswerLine { id, text: line, put: Put::Added })
    };
    point.answer = Some(Answer { key, text, by: by.into(), at: time::now_iso(), line });
    Ok(())
}

/// A person answers a point.
///
/// # Errors
/// An unknown release or point, a release that is not a draft, an answer the point does not offer, a point that is not
/// what the person had `seen`, or `Refused("Changed by <name>")` when somebody answered it differently.
pub async fn answer(release_id: &str, point_id: &str, pick: Pick, seen: Seen, by: &str) -> Result<(), GoalError> {
    let mut held = Held::open(release_id).await?;
    held.may_answer()?;
    if let Some(point) = held.points.points.iter().find(|point| point.id == point_id) {
        let key = match &pick {
            Pick::Option(key) => Some(key.as_str()),
            Pick::Words(_) => None,
        };
        seen.check(point, key)?;
    }
    give(&mut held, point_id, &pick, by)?;
    held.save().await?;
    Ok(())
}

/// A person takes the suggested answer of every open point; one without a suggestion stays open. `seen` names the points
/// that person had before them, by id; without it every open point is taken.
///
/// # Errors
/// An unknown release, a release that is not a draft, or an open point that is not what the person had `seen`: then
/// nothing is taken.
pub async fn take_suggestions(release_id: &str, seen: Option<Vec<(String, Seen)>>, by: &str) -> Result<(), GoalError> {
    let mut held = Held::open(release_id).await?;
    held.may_answer()?;
    if let Some(seen) = &seen {
        let open = |point: &&Point| point.answer.is_none() && point.options.iter().any(|choice| choice.suggested);
        for point in held.points.points.iter().filter(open) {
            let suggested = point.options.iter().find(|choice| choice.suggested).map(|choice| choice.key.as_str());
            let known = seen.iter().find(|(id, _)| *id == point.id);
            let (_, seen) = known.ok_or_else(|| GoalError::Refused(POINTS_CHANGED.into()))?;
            seen.check(point, suggested).map_err(|_| GoalError::Refused(POINTS_CHANGED.into()))?;
        }
    }
    let wanted: Vec<(String, String)> = held
        .points
        .points
        .iter()
        .filter(|point| point.answer.is_none())
        .filter_map(|point| {
            point.options.iter().find(|choice| choice.suggested).map(|choice| (point.id.clone(), choice.key.clone()))
        })
        .collect();
    for (id, key) in wanted {
        give(&mut held, &id, &Pick::Option(key), by)?;
    }
    held.save().await?;
    Ok(())
}

/// A person takes the answer of a point back to give another. `at` is when the answer they saw was given: a newer one
/// of somebody else stays.
///
/// # Errors
/// An unknown release or point, a release that is not a draft, or `Refused("Changed by <name>")`.
pub async fn reopen(release_id: &str, point_id: &str, at: Option<&str>, by: &str) -> Result<(), GoalError> {
    let mut held = Held::open(release_id).await?;
    held.may_answer()?;
    let point = held.points.points.iter_mut().find(|point| point.id == point_id);
    let Some(point) = point else { return Err(GoalError::NotFound(format!("Point {point_id} not found"))) };
    if let (Some(at), Some(answer)) = (at, &point.answer) {
        if answer.at != at {
            return Err(GoalError::Refused(format!("Changed by {}", answer.by)));
        }
    }
    if let Some(Answer { line: Some(line), by: giver, .. }) = point.answer.take() {
        take_line_back(&mut held, line, &person(&giver), &person(by));
    }
    held.save().await?;
    Ok(())
}

/// Undoes what a withdrawn answer of `giver` did to its line of "Done when": an added line goes, one of the PM is the
/// PM's again. A line that somebody worded or wrote anew stays, and so does one that another answer asks for.
fn take_line_back(held: &mut Held, line: AnswerLine, giver: &Writer, by: &Writer) {
    let goal = &mut held.goal;
    let there = goal.done_when.iter().position(|kept| kept.id == line.id && kept.text == line.text);
    let Some(at) = there.filter(|&at| line.put != Put::There && goal.done_when[at].by == *giver) else { return };
    let other = held
        .points
        .points
        .iter_mut()
        .filter_map(|point| point.answer.as_mut())
        .find(|answer| answer.line.as_ref().is_some_and(|other| other.id == line.id));
    if let Some(answer) = other {
        goal.done_when[at].by = person(&answer.by);
        answer.line = Some(line);
        return;
    }
    if let Put::Taken(owner) = line.put {
        goal.done_when[at].by = owner;
        return;
    }
    let gone = goal.done_when.remove(at);
    goal.forget(gone, by);
    goal.sign(Field::DoneWhen, by);
}

/// Writes down the run that "Ask the PM" started.
///
/// # Errors
/// An unknown release, or a database error.
pub async fn asked(release_id: &str, run_id: &str) -> Result<(), GoalError> {
    let mut held = Held::open(release_id).await?;
    held.points.asked = Some(run_id.to_string());
    held.points.wrote.clear();
    held.save().await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn texts(list: &[&str]) -> Vec<String> {
        list.iter().map(|text| (*text).to_string()).collect()
    }

    fn pm() -> Writer {
        Writer { name: "PM".into(), person: false }
    }

    #[test]
    fn a_pm_improves_its_own_lines_and_leaves_a_persons_lines_alone() {
        let mut goal = Goal::default();
        assert!(!goal.set_lines_by_ai(&texts(&["One", "Two", "Three"]), &pm()));
        let ids: Vec<String> = goal.done_when.iter().map(|line| line.id.clone()).collect();
        let mine = Line { id: ids[1].clone(), text: "My two".into(), by: person("Ha") };
        let before = std::mem::replace(&mut goal.done_when[1], mine);
        goal.forget(before, &person("Ha"));

        // "Two" was worded differently by a person: it does not come back, and what is new takes the free place
        assert!(goal.set_lines_by_ai(&texts(&["One, better", "Two", "Three", "Four"]), &pm()));
        assert_eq!(goal.line_texts(), ["One, better", "My two", "Three", "Four"]);
        assert_eq!((&goal.done_when[1].id, &goal.done_when[2].id), (&ids[1], &ids[2]));
        assert_ne!(goal.done_when[0].id, ids[0], "other words are another line");
        assert_eq!((goal.owners_lines(), goal.removed_lines()), (vec!["My two"], vec!["Two"]));
    }

    #[test]
    fn a_full_list_keeps_the_persons_lines_and_ids_are_not_given_twice() {
        let mut goal = Goal::default();
        goal.set_lines(texts(&["Mine"]), &person("Ha"));
        let many: Vec<String> = (0..MAX_LINES).map(|n| format!("Line {n}")).collect();
        assert!(goal.set_lines_by_ai(&many, &pm()));
        assert_eq!((goal.done_when.len(), goal.done_when[0].text.as_str()), (MAX_LINES, "Mine"));
        goal.set_lines_by_ai(&[], &pm());
        assert_eq!(goal.line_texts(), ["Mine"]);
        goal.set_lines_by_ai(&texts(&["New"]), &pm());
        assert!(goal.gone.iter().all(|gone| gone.id != goal.done_when[1].id));
    }

    #[test]
    fn a_new_question_never_gets_the_id_of_one_that_went() {
        let ask = |text: &str| Point { text: text.into(), ..Point::default() };
        let mut last = 0;
        let first = merge_points(&[], vec![ask("A?"), ask("B?")], &mut last).expect("points");
        let kept = merge_points(&first, vec![ask("b ?"), ask("B?")], &mut last).expect("points");
        assert_eq!((kept[0].id.as_str(), kept[1].id.as_str()), ("p3", "p2"));
        let none = merge_points(&kept, Vec::new(), &mut last).expect("points");
        assert_eq!(merge_points(&none, vec![ask("C?")], &mut last).expect("points")[0].id, "p4");
    }
}
