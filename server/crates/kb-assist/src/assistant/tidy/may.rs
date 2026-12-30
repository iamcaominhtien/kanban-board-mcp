//! What Board AI may do to a ticket (issue #536, step 4). The two lists are here and nowhere else: what it never
//! does, not even with a Yes, and what it never does by itself. [`may_act`] is asked when a change is made and again
//! at the Yes.

use std::collections::BTreeMap;

use serde_json::{Map, Value, json};

/// The kinds of change Board AI makes or asks for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Kind {
    /// Adds a tag the project already uses.
    Tag,
    /// Links two tickets.
    Link,
    /// Writes one comment that says what is missing.
    Comment,
    /// Raises or lowers a priority.
    Priority,
    /// Sets or moves a date.
    DueDate,
    /// Gives the ticket to a person or a team.
    Assign,
    /// Moves it between Backlog, To do and In progress.
    Status,
    /// Closes one of two equal tickets as Won't do.
    Duplicate,
    /// Writes the criteria a ticket lacks.
    Criteria,
    /// Starts a team on it.
    Start,
    /// A team that was asked says it cannot go on: a person answers it on the ticket.
    Answer,
    /// Stops a run that did not answer and lets it go on in the same conversation.
    Restart,
}

impl Kind {
    /// Every kind.
    pub const ALL: [Self; 12] = [
        Self::Tag,
        Self::Link,
        Self::Comment,
        Self::Priority,
        Self::DueDate,
        Self::Assign,
        Self::Status,
        Self::Criteria,
        Self::Duplicate,
        Self::Start,
        Self::Restart,
        Self::Answer,
    ];

    /// The stored word.
    pub fn word(self) -> &'static str {
        match self {
            Self::Tag => "tag",
            Self::Link => "link",
            Self::Comment => "comment",
            Self::Priority => "priority",
            Self::DueDate => "due_date",
            Self::Assign => "assign",
            Self::Status => "status",
            Self::Duplicate => "duplicate",
            Self::Criteria => "criteria",
            Self::Start => "start",
            Self::Answer => "answer",
            Self::Restart => "restart",
        }
    }

    /// The kind of a stored word.
    pub fn of(word: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|kind| kind.word() == word)
    }

    /// Whether the owner sets what Board AI does about it. An answer of a team is always shown.
    pub fn is_setting(self) -> bool {
        self != Self::Answer
    }

    /// Whether it comes from a question to a team and not from a round: no Undo, and no place in the round's limits.
    pub fn of_a_check_in(self) -> bool {
        matches!(self, Self::Answer | Self::Restart)
    }

    /// Whether the owner can at most be asked about it: it cannot be set to "Does it".
    pub fn asks_at_most(self) -> bool {
        !matches!(self, Self::Tag | Self::Link | Self::Comment | Self::Priority)
    }

    /// Whether a change the AI proposed may be made without a Yes. Every other one is always a suggestion, so a text
    /// on a ticket cannot move a priority, a date or a status.
    pub fn ai_may_do(self) -> bool {
        matches!(self, Self::Tag | Self::Link)
    }
}

/// What the owner chose for a kind.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Choice {
    /// "Does it".
    Does,
    /// "Asks me".
    Asks,
    /// "Leaves it".
    Leaves,
}

impl Choice {
    /// The stored word.
    pub fn word(self) -> &'static str {
        match self {
            Self::Does => "does",
            Self::Asks => "asks",
            Self::Leaves => "leaves",
        }
    }

    /// The choice of a stored word.
    pub fn of(word: &str) -> Option<Self> {
        [Self::Does, Self::Asks, Self::Leaves].into_iter().find(|choice| choice.word() == word)
    }

    fn unset(kind: Kind) -> Self {
        if matches!(kind, Kind::Tag | Kind::Link | Kind::Comment) { Self::Does } else { Self::Asks }
    }
}

/// What is in force for each kind. `stored`: `ops.board_ai.may`. `chosen`: whether the owner ever chose; until then
/// no kind is more than "Asks me", so an update never starts to write into tickets by itself.
pub fn choices(stored: Option<&Value>, chosen: bool) -> BTreeMap<Kind, Choice> {
    Kind::ALL
        .into_iter()
        .filter(|kind| kind.is_setting())
        .map(|kind| {
            let set = stored.and_then(|may| may.get(kind.word())).and_then(Value::as_str).and_then(Choice::of);
            let mut choice = set.unwrap_or_else(|| Choice::unset(kind));
            if choice == Choice::Does && (!chosen || kind.asks_at_most()) {
                choice = Choice::Asks;
            }
            (kind, choice)
        })
        .collect()
}

/// [`choices`] as the JSON the settings keep and show.
pub fn choices_value(choices: &BTreeMap<Kind, Choice>) -> Value {
    let map: Map<String, Value> =
        choices.iter().map(|(kind, choice)| (kind.word().to_string(), json!(choice.word()))).collect();
    Value::Object(map)
}

/// Something that would change a ticket. The last four are never made; they are named so that the rule can refuse
/// them.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Act<'a> {
    /// A change of one of the kinds, but a move.
    Change(Kind),
    /// A move from one status to another.
    Move {
        /// The status the ticket has.
        from: &'a str,
        /// The status it would get.
        to: &'a str,
    },
    /// Deleting a ticket, or anything of it.
    Delete,
    /// Merging tickets or code.
    Merge,
    /// Changing a goal.
    Goal,
    /// Changing or deleting a criterion that exists.
    ChangeCriterion,
}

impl Act<'_> {
    fn kind(self) -> Option<Kind> {
        match self {
            Self::Change(kind) => Some(kind),
            Self::Move { .. } => Some(Kind::Status),
            _ => None,
        }
    }
}

/// What [`may_act`] has to know about the ticket.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Held {
    /// The ticket is in, or is, a release that is approved or runs.
    pub release: Option<Release>,
    /// The ticket is a release: its text and criteria are its goal.
    pub goal: bool,
    /// A run works on it.
    pub run: bool,
    /// A person changed it in the last 30 minutes.
    pub fresh: bool,
}

/// The release that holds a ticket still.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Release {
    /// Approved, not yet running.
    Approved,
    /// Running, or further.
    Runs,
}

/// Why a change is not made.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Refused {
    /// Not even with a Yes. The sentence says why.
    Never(String),
    /// Not by itself: a person has to say Yes.
    NeedsYes,
}

/// Whether Board AI may make `act` on the ticket `ticket_id`. `by_itself`: without a Yes.
///
/// # Errors
///
/// [`Refused::Never`] for the first list, [`Refused::NeedsYes`] for the second when `by_itself`.
pub fn may_act(act: Act<'_>, ticket_id: &str, held: Held, by_itself: bool) -> Result<(), Refused> {
    let never = |why: &str| Err(Refused::Never(why.to_string()));
    match act {
        Act::Delete => return never("Board AI never deletes."),
        Act::Merge => return never("Board AI never merges."),
        Act::Goal => return never("Board AI never changes a goal."),
        Act::ChangeCriterion => return never("Board AI never changes or deletes a criterion."),
        Act::Move { from, to } => {
            if matches!(to, "review" | "testing" | "done") {
                return never("Board AI never moves a ticket to Review or Done.");
            }
            let pairs = [("todo", "in-progress"), ("in-progress", "todo"), ("backlog", "todo"), ("todo", "backlog")];
            if !pairs.contains(&(from, to)) {
                return never("Board AI moves a ticket only between Backlog, To do and In progress.");
            }
        }
        Act::Change(Kind::Status) => return never("Board AI moves a ticket only where the move is named."),
        Act::Change(Kind::Criteria) if held.goal => return never("Board AI never changes a goal."),
        Act::Change(_) => {}
    }
    match held.release {
        Some(Release::Approved) => return never(&format!("{ticket_id} is in a release that is approved.")),
        Some(Release::Runs) => return never(&format!("{ticket_id} is in a release that runs.")),
        None => {}
    }
    let asks = act.kind().is_none_or(Kind::asks_at_most);
    if by_itself && (asks || held.run || held.fresh) {
        return Err(Refused::NeedsYes);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{Act, Choice, Held, Kind, Refused, Release, choices, may_act};

    const FREE: Held = Held { release: None, goal: false, run: false, fresh: false };

    fn never(act: Act<'_>, held: Held) {
        for by_itself in [true, false] {
            let got = may_act(act, "K-1", held, by_itself);
            assert!(matches!(got, Err(Refused::Never(_))), "{act:?} by_itself={by_itself}: {got:?}");
        }
    }

    fn only_with_yes(act: Act<'_>, held: Held) {
        assert_eq!(may_act(act, "K-1", held, true), Err(Refused::NeedsYes), "{act:?} {held:?}");
        assert_eq!(may_act(act, "K-1", held, false), Ok(()), "{act:?} {held:?}");
    }

    #[test]
    fn the_rule_never_deletes() {
        never(Act::Delete, FREE);
    }

    #[test]
    fn the_rule_never_merges() {
        never(Act::Merge, FREE);
    }

    #[test]
    fn the_rule_never_moves_to_review_or_done() {
        for to in ["review", "testing", "done"] {
            never(Act::Move { from: "in-progress", to }, FREE);
        }
        never(Act::Move { from: "done", to: "todo" }, FREE);
        never(Act::Move { from: "backlog", to: "in-progress" }, FREE);
        never(Act::Move { from: "todo", to: "wont_do" }, FREE);
    }

    #[test]
    fn the_rule_never_changes_a_goal() {
        never(Act::Goal, FREE);
        never(Act::Change(Kind::Criteria), Held { goal: true, ..FREE });
    }

    #[test]
    fn the_rule_never_changes_a_criterion_that_exists() {
        never(Act::ChangeCriterion, FREE);
    }

    #[test]
    fn the_rule_never_touches_a_ticket_of_an_approved_or_running_release() {
        for release in [Release::Approved, Release::Runs] {
            for kind in Kind::ALL {
                never(Act::Change(kind), Held { release: Some(release), ..FREE });
            }
        }
    }

    #[test]
    fn the_rule_closes_only_with_a_yes() {
        only_with_yes(Act::Change(Kind::Duplicate), FREE);
    }

    #[test]
    fn the_rule_starts_a_run_only_with_a_yes() {
        only_with_yes(Act::Change(Kind::Start), FREE);
        only_with_yes(Act::Change(Kind::Assign), FREE);
    }

    #[test]
    fn the_rule_changes_a_ticket_with_a_run_only_with_a_yes() {
        for kind in [Kind::Tag, Kind::Link, Kind::Comment, Kind::Priority] {
            only_with_yes(Act::Change(kind), Held { run: true, ..FREE });
        }
    }

    #[test]
    fn the_rule_changes_a_ticket_a_person_just_changed_only_with_a_yes() {
        for kind in [Kind::Tag, Kind::Link, Kind::Comment, Kind::Priority] {
            only_with_yes(Act::Change(kind), Held { fresh: true, ..FREE });
            assert_eq!(may_act(Act::Change(kind), "K-1", FREE, true), Ok(()));
        }
    }

    #[test]
    fn nothing_is_done_by_itself_until_the_owner_chose() {
        let before = choices(None, false);
        assert!(before.values().all(|choice| *choice == Choice::Asks), "{before:?}");
        let after = choices(Some(&json!({"due_date": "does", "tag": "leaves", "priority": "does"})), true);
        assert_eq!(after[&Kind::DueDate], Choice::Asks, "asks at most");
        assert_eq!(after[&Kind::Tag], Choice::Leaves);
        assert_eq!(after[&Kind::Priority], Choice::Does);
        assert_eq!(after[&Kind::Link], Choice::Does);
    }
}
