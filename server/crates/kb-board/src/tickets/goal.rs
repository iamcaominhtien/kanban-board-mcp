//! The goal page of a release (issue #495): the goal and its six other parts, what the PM of the team said about it,
//! and the points the PM cannot decide. Both are kept as JSON on the row of the release, and every change goes through
//! this file, in one transaction that holds that row.
//!
//! A person writes one field at a time and says what was there before, so nobody overwrites what somebody else wrote
//! meanwhile. An AI writes a whole page, only while the release is a draft, and never replaces a field a person wrote.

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
    pub done_when: Vec<String>,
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
            Field::DoneWhen => Content::Lines(self.done_when.clone()),
            Field::NotThisTime => Content::Lines(self.not_this_time.clone()),
            Field::RejectIf => Content::Lines(self.reject_if.clone()),
            Field::MustNotBreak => Content::Lines(self.must_not_break.clone()),
        }
    }

    fn set(&mut self, field: Field, content: Content) {
        match (field, content) {
            (Field::Goal, Content::Text(text)) => self.goal = text,
            (Field::ForWhom, Content::Text(text)) => self.for_whom = text,
            (Field::Example, Content::Text(text)) => self.example = text,
            (Field::DoneWhen, Content::Lines(lines)) => self.done_when = lines,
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
            "done_when": self.done_when,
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
    /// The line this answer put into "Done when", empty when it put none.
    pub line: String,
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
    held.goal.set(field, wanted);
    held.goal.by.insert(field.name().into(), Writer { name: by.into(), person: true });
    let state = held.before.state.clone();
    if held.save().await? {
        tell_of_change(release_id, &state).await;
    }
    Ok(())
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
fn merge_points(have: &[Point], wanted: Vec<Point>) -> Result<Vec<Point>, GoalError> {
    let mut next = have.iter().filter_map(|p| p.id.strip_prefix('p')?.parse::<u32>().ok()).max().unwrap_or(0);
    let mut out: Vec<Point> = have.iter().filter(|point| point.answer.is_some()).cloned().collect();
    for mut point in wanted {
        let question = same_question(&point.text);
        if out.iter().any(|other| same_question(&other.text) == question) {
            continue;
        }
        point.id = match have.iter().find(|old| same_question(&old.text) == question) {
            Some(old) => old.id.clone(),
            None => {
                next += 1;
                format!("p{next}")
            }
        };
        out.push(point);
    }
    if out.len() > MAX_POINTS {
        return Err(GoalError::Invalid(format!("A goal has at most {MAX_POINTS} points.")));
    }
    Ok(out)
}

/// An AI writes the goal page of a draft. A field a person wrote keeps what the person wrote; the names of those are
/// returned.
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
    for (field, mut content) in fields {
        // the lines the answers put there stay
        if let (Field::DoneWhen, Content::Lines(lines)) = (field, &mut content) {
            let answered = held.points.points.iter().filter_map(|p| p.answer.as_ref()).map(|a| &a.line);
            let kept: Vec<String> = answered
                .filter(|line| held.goal.done_when.contains(*line) && !lines.contains(*line))
                .cloned()
                .collect();
            lines.truncate(MAX_LINES.saturating_sub(kept.len()));
            lines.extend(kept);
        }
        if held.goal.get(field) == content {
            continue;
        }
        if held.goal.by.get(field.name()).is_some_and(|writer| writer.person) {
            kept.push(field.name());
            continue;
        }
        held.goal.set(field, content);
        held.goal.by.insert(field.name().into(), Writer { name: by.into(), person: false });
    }
    if let Some(said) = said {
        held.points.said = said;
    }
    if let Some(points) = points {
        held.points.points = merge_points(&held.points.points, points)?;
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
    let added = !line.is_empty() && !goal.done_when.contains(&line);
    if added {
        if goal.done_when.len() >= MAX_LINES {
            return Err(GoalError::Refused(format!("\"Done when\" has {MAX_LINES} lines already. Delete one first.")));
        }
        goal.done_when.push(line.clone());
        goal.by.insert(Field::DoneWhen.name().into(), Writer { name: by.into(), person: true });
    }
    let line = if added { line } else { String::new() };
    point.answer = Some(Answer { key, text, by: by.into(), at: time::now_iso(), line });
    Ok(())
}

/// A person answers a point.
///
/// # Errors
/// An unknown release or point, a release that is not a draft, an answer the point does not offer, or
/// `Refused("Changed by <name>")` when somebody answered it differently.
pub async fn answer(release_id: &str, point_id: &str, pick: Pick, by: &str) -> Result<(), GoalError> {
    let mut held = Held::open(release_id).await?;
    held.may_answer()?;
    give(&mut held, point_id, &pick, by)?;
    held.save().await?;
    Ok(())
}

/// A person takes the suggested answer of every open point; one without a suggestion stays open.
///
/// # Errors
/// An unknown release, or a release that is not a draft.
pub async fn take_suggestions(release_id: &str, by: &str) -> Result<(), GoalError> {
    let mut held = Held::open(release_id).await?;
    held.may_answer()?;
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

/// A person takes the answer of a point back to give another.
///
/// # Errors
/// An unknown release or point, or a release that is not a draft.
pub async fn reopen(release_id: &str, point_id: &str, by: &str) -> Result<(), GoalError> {
    let mut held = Held::open(release_id).await?;
    held.may_answer()?;
    let point = held.points.points.iter_mut().find(|point| point.id == point_id);
    let Some(point) = point else { return Err(GoalError::NotFound(format!("Point {point_id} not found"))) };
    if let Some(answer) = point.answer.take().filter(|answer| !answer.line.is_empty()) {
        take_line_back(&mut held, &answer.line, by);
    }
    held.save().await?;
    Ok(())
}

/// Takes the line of a withdrawn answer out of "Done when", unless another answer asks for the same line.
fn take_line_back(held: &mut Held, line: &str, by: &str) {
    let other = held.points.points.iter_mut().find(|point| {
        point.answer.as_ref().is_some_and(|answer| {
            let chosen = point.options.iter().find(|choice| answer.key.as_ref() == Some(&choice.key));
            chosen.map_or(answer.text.as_str(), |choice| choice.line.as_str()) == line
        })
    });
    if let Some(answer) = other.and_then(|point| point.answer.as_mut()) {
        answer.line = line.to_string();
        return;
    }
    if let Some(at) = held.goal.done_when.iter().position(|kept| kept == line) {
        held.goal.done_when.remove(at);
        held.goal.by.insert(Field::DoneWhen.name().into(), Writer { name: by.into(), person: true });
    }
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
