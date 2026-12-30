//! The button under an answer. The skill names it in a marked last line; the server takes the line out, checks what it
//! names and leaves out what is not possible.

use kb_ai::store::loads;
use kb_db::Session;
use kb_db::entities::{ai_audit, board_action, ticket};
use kb_db::sea_orm::{ColumnTrait, DbErr, EntityTrait, QueryFilter, QueryOrder};
use kb_doctext::docs_access::{has_access, members_of, role_in};
use serde_json::{Value, json};

use crate::assistant::checkin::view as checkins;
use crate::assistant::tidy::may::Kind;
use crate::assistant::tidy::state;

/// How the marked line starts.
const START: &str = "[[offer:";
/// How the marked line ends.
const END: &str = "]]";
/// Why a person who may only read cannot press the button.
const READ_ONLY: &str = "You can read this project, not change it.";

/// What the answer offers to do.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Wish {
    /// Ask the team of this ticket how it goes.
    AskTeam(String),
    /// Take back the change of Board AI with this id.
    Undo(String),
}

impl Wish {
    /// The ticket key or change id the button would act on.
    #[must_use]
    pub fn names(&self) -> &str {
        match self {
            Self::AskTeam(what) | Self::Undo(what) => what,
        }
    }
}

/// What is inside a marked line, when `line` is one.
fn marked(line: &str) -> Option<&str> {
    line.trim().trim_matches('`').strip_prefix(START)?.strip_suffix(END).map(str::trim)
}

/// The answer without its marked lines at the end, and what the last of them offers.
///
/// A marked line that names nothing this board offers is taken out all the same.
#[must_use]
pub fn take(text: &str) -> (String, Option<Wish>) {
    let mut lines: Vec<&str> = text.lines().collect();
    let mut wish = None;
    while let Some(last) = lines.last() {
        if last.trim().is_empty() {
            lines.pop();
            continue;
        }
        let Some(inside) = marked(last) else {
            // a marked line that was not finished is no button, and nothing to read either
            if !last.trim().trim_start_matches('`').starts_with(START) {
                break;
            }
            lines.pop();
            continue;
        };
        if wish.is_none() {
            wish = inside.split_once(' ').and_then(|(word, what)| {
                let what = what.trim().to_string();
                match word {
                    "ask_team" => Some(Wish::AskTeam(what)),
                    "undo" => Some(Wish::Undo(what)),
                    _ => None,
                }
            });
        }
        lines.pop();
    }
    (lines.join("\n"), wish)
}

/// The role of `by` in a project, when they have access to it at all.
async fn role_of(session: &Session, project_id: &str, by: &str) -> Result<Option<String>, DbErr> {
    let members = members_of(session, project_id).await?;
    Ok(has_access(&members, by).then(|| role_in(&members, by)))
}

/// The entry of the log that says the change was made.
async fn entry_of(session: &Session, row: &board_action::Model) -> Result<Option<String>, DbErr> {
    let rows = ai_audit::Entity::find()
        .filter(ai_audit::Column::ProjectId.eq(row.project_id.as_str()))
        .filter(ai_audit::Column::Target.eq(row.ticket_id.as_str()))
        .order_by_desc(ai_audit::Column::Seq)
        .all(session)
        .await?;
    let named = |entry: &ai_audit::Model| {
        loads(Some(&entry.detail), json!({})).get("action_id").and_then(Value::as_str) == Some(row.id.as_str())
    };
    Ok(rows.iter().find(|entry| named(entry)).map(|entry| entry.id.clone()))
}

/// The offer as the turn holds it: `{ask_team, project_id}` or `{undo, entry_id, project_id}`; `refused` says why the
/// person cannot press it. None: there is nothing to offer.
///
/// # Errors
///
/// When the database fails.
pub async fn check(session: &Session, by: &str, wish: &Wish) -> Result<Option<Value>, DbErr> {
    match wish {
        Wish::AskTeam(ticket_id) => {
            let Some(ticket) = ticket::Entity::find_by_id(ticket_id.as_str()).one(session).await? else {
                return Ok(None);
            };
            let Some(role) = role_of(session, &ticket.project_id, by).await? else { return Ok(None) };
            let line = checkins::line(session, &ticket.id).await?;
            // no button when it cannot be pressed, or when pressing it would ask nobody: the board knows already
            let none = |line: &Value, key: &str| line.get(key).is_none_or(Value::is_null);
            if line.is_none_or(|line| !none(&line, "off") || !none(&line, "explains")) {
                return Ok(None);
            }
            let mut offer = json!({"ask_team": ticket.id, "project_id": ticket.project_id});
            if role == "viewer" {
                offer["refused"] = json!(READ_ONLY);
            }
            Ok(Some(offer))
        }
        Wish::Undo(action_id) => {
            let Some(row) = board_action::Entity::find_by_id(action_id.as_str()).one(session).await? else {
                return Ok(None);
            };
            let role = role_of(session, &row.project_id, by).await?;
            // what a check-in did has nothing to take back
            let kept = Kind::of(&row.kind).is_none_or(Kind::of_a_check_in);
            if row.state != state::DONE || kept || role.is_none_or(|role| role == "viewer") {
                return Ok(None);
            }
            let entry = entry_of(session, &row).await?;
            Ok(entry.map(|entry| json!({"undo": row.id, "entry_id": entry, "project_id": row.project_id})))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Wish, take};

    #[test]
    fn the_marked_last_line_is_taken_out() {
        let (text, wish) = take("KAN-1 goes well.\n\n[[offer: ask_team KAN-1]]\n");
        assert_eq!(text, "KAN-1 goes well.");
        assert_eq!(wish, Some(Wish::AskTeam("KAN-1".into())));
        let (text, wish) = take("It was raised.\n`[[offer: undo 4f2a]]`");
        assert_eq!(text, "It was raised.");
        assert_eq!(wish, Some(Wish::Undo("4f2a".into())));
    }

    #[test]
    fn a_line_that_offers_nothing_known_is_taken_out_too() {
        let (text, wish) = take("That takes a goal.\n[[offer: new_request every week]]");
        assert_eq!(text, "That takes a goal.");
        assert_eq!(wish, None);
    }

    #[test]
    fn a_marked_line_that_was_not_finished_is_taken_out() {
        assert_eq!(take("Done.\n[[offer: ask_team KAN-1"), ("Done.".to_string(), None));
    }

    #[test]
    fn a_marker_in_the_middle_is_text() {
        let text = "[[offer: ask_team KAN-1]] is how the marker looks.\nMore.";
        assert_eq!(take(text), (text.to_string(), None));
    }
}
