//! A wish for Home in words: Claude answers with a layout, and only one Home can draw is passed on. Nothing is stored
//! here: the person looks at the preview and keeps it in their own window.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// The longest wish that is sent.
pub const WISH_MAX: usize = 500;

/// The widgets that may stand more than once, about another ticket or column.
const REPEATABLE: [&str; 2] = ["ticket", "one_column"];

/// The squares of the person's screen.
#[derive(Debug, Clone, Copy, Deserialize, Serialize)]
pub struct Grid {
    /// Squares across.
    pub cols: u32,
    /// Squares high.
    pub rows: u32,
}

/// One widget Home can draw, as its registry names it.
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Widget {
    /// The id a place names.
    pub id: String,
    /// The name a person reads.
    pub name: String,
    /// The sizes it can be drawn in, as "2x1".
    pub sizes: Vec<String>,
}

/// A widget's place: its column from the left and its row from the bottom, both from 0.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
pub struct Place {
    /// The widget.
    pub id: String,
    /// One of the widget's sizes.
    pub size: String,
    /// The first column it covers.
    pub col: u32,
    /// The lowest row it covers.
    pub row: u32,
    /// The ticket a Ticket widget is about.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ticket: Option<String>,
    /// The status of the column a One column widget is about.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub column: Option<String>,
    /// That column's name.
    #[serde(default, rename = "columnName", skip_serializing_if = "Option::is_none")]
    pub column_name: Option<String>,
}

/// A layout that can be drawn, and what Claude says it changed.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Proposal {
    /// Where each widget stands.
    pub places: Vec<Place>,
    /// What was changed, in words.
    pub note: String,
}

/// What a wish is checked against.
#[derive(Debug, Clone, Copy)]
pub struct Screen<'a> {
    /// The squares.
    pub grid: Grid,
    /// The registry.
    pub widgets: &'a [Widget],
    /// Where the widgets stand now.
    pub current: &'a [Place],
    /// How many questions wait for the person.
    pub waiting: u32,
}

/// The most squares across and high a screen is asked about.
const MOST_SQUARES: (u32, u32) = (16, 12);

/// The most widgets the registry or the screen may name.
const MOST_WIDGETS: usize = 64;

/// The longest id, name or key, in characters.
const MOST_TEXT: usize = 80;

/// The size of a widget as squares across and high, each 1 to 6.
fn squares(size: &str) -> Option<(u32, u32)> {
    let (wide, tall) = size.split_once('x')?;
    let side = |text: &str| text.parse().ok().filter(|n| (1..=6).contains(n));
    Some((side(wide)?, side(tall)?))
}

fn short(text: &str) -> bool {
    text.chars().count() <= MOST_TEXT
}

fn short_or_none(text: Option<&String>) -> bool {
    text.is_none_or(|t| short(t))
}

/// Whether the screen is small enough to be asked about: all of it goes into what Claude reads.
pub fn within_limits(screen: &Screen<'_>) -> bool {
    let Grid { cols, rows } = screen.grid;
    let widget = |w: &Widget| {
        short(&w.id) && short(&w.name) && w.sizes.len() <= 8 && w.sizes.iter().all(|s| squares(s).is_some())
    };
    let place = |p: &Place| {
        short(&p.id)
            && squares(&p.size).is_some()
            && short_or_none(p.ticket.as_ref())
            && short_or_none(p.column.as_ref())
            && short_or_none(p.column_name.as_ref())
    };
    (1..=MOST_SQUARES.0).contains(&cols)
        && (1..=MOST_SQUARES.1).contains(&rows)
        && screen.widgets.len() <= MOST_WIDGETS
        && screen.current.len() <= MOST_WIDGETS
        && screen.widgets.iter().all(widget)
        && screen.current.iter().all(place)
}

/// Whether two places share a square.
fn overlap(a: &Place, b: &Place) -> bool {
    let (Some((aw, ah)), Some((bw, bh))) = (squares(&a.size), squares(&b.size)) else { return false };
    a.col < b.col.saturating_add(bw)
        && b.col < a.col.saturating_add(aw)
        && a.row < b.row.saturating_add(bh)
        && b.row < a.row.saturating_add(ah)
}

fn inside(grid: Grid, place: &Place) -> bool {
    squares(&place.size).is_some_and(|(wide, tall)| {
        place.col.checked_add(wide).is_some_and(|end| end <= grid.cols)
            && place.row.checked_add(tall).is_some_and(|end| end <= grid.rows)
    })
}

/// The words for something of the answer that cannot be drawn.
fn refused(what: &str) -> String {
    format!("{what} Nothing changed.")
}

/// An id as words: "my_calendar" reads "my calendar". Only its first 40 characters are shown.
fn words_of(id: &str) -> String {
    id.replace('_', " ").chars().take(40).collect()
}

/// One entry of the answer as a place Home can draw next to the ones already taken.
fn place_of(entry: &Value, screen: &Screen<'_>, taken: &[Place]) -> Result<Place, String> {
    let mut place: Place =
        serde_json::from_value(entry.clone()).map_err(|_| refused("Claude's answer was not a layout."))?;
    let Some(widget) = screen.widgets.iter().find(|w| w.id == place.id) else {
        return Err(refused(&format!("Home has no {} widget.", words_of(&place.id))));
    };
    if !widget.sizes.contains(&place.size) {
        return Err(refused(&format!("{} has no size {}.", widget.name, words_of(&place.size))));
    }
    if !inside(screen.grid, &place) {
        return Err(refused(&format!("{} would not fit on this screen.", widget.name)));
    }
    if let Some(other) = taken.iter().find(|other| overlap(other, &place)) {
        let name = screen.widgets.iter().find(|w| w.id == other.id).map_or(other.id.as_str(), |w| w.name.as_str());
        return Err(refused(&format!("{} and {name} would cover each other.", widget.name)));
    }
    // what it is about is the person's choice, not Claude's: it stays as it stands now
    let used = |one: &&Place| taken.iter().any(|t| t.id == one.id && t.ticket == one.ticket && t.column == one.column);
    let now = screen.current.iter().filter(|one| one.id == place.id).find(|one| !used(one));
    place.ticket = now.and_then(|one| one.ticket.clone());
    place.column = now.and_then(|one| one.column.clone());
    place.column_name = now.and_then(|one| one.column_name.clone());
    Ok(place)
}

/// Where Your turn can still stand: column by column from the left, from the bottom row up.
fn room_for_your_turn(screen: &Screen<'_>, taken: &[Place]) -> Option<Place> {
    let widget = screen.widgets.iter().find(|w| w.id == "your_turn")?;
    let cells = (0..screen.grid.cols).flat_map(|col| (0..screen.grid.rows).map(move |row| (col, row)));
    widget
        .sizes
        .iter()
        .flat_map(|size| cells.clone().map(move |(col, row)| (size, col, row)))
        .map(|(size, col, row)| Place {
            id: widget.id.clone(),
            size: size.clone(),
            col,
            row,
            ticket: None,
            column: None,
            column_name: None,
        })
        .find(|p| inside(screen.grid, p) && !taken.iter().any(|t| overlap(t, p)))
}

/// Checks Claude's answer against the registry and the grid.
///
/// While a question waits, Your turn stays: an answer that leaves it out gets it on the first free square.
///
/// # Errors
/// The words to show when the answer cannot be drawn: an unknown widget or size, one outside the grid, two on one
/// square, the same widget twice, an empty answer, or no room left for Your turn.
pub fn check(answer: &Value, screen: &Screen<'_>) -> Result<Proposal, String> {
    let note = answer["note"].as_str().unwrap_or("").trim().chars().take(300).collect::<String>();
    let entries = answer["widgets"].as_array().ok_or_else(|| refused("Claude's answer was not a layout."))?;
    if entries.is_empty() {
        let said = if note.is_empty() { "Home can't draw that.".to_string() } else { note };
        return Err(if said.ends_with("Nothing changed.") { said } else { refused(&said) });
    }
    let mut places: Vec<Place> = Vec::new();
    let mut seen = BTreeSet::new();
    for entry in entries {
        let place = place_of(entry, screen, &places)?;
        let about = (place.id.clone(), place.ticket.clone(), place.column.clone());
        if !seen.insert(about) {
            if !REPEATABLE.contains(&place.id.as_str()) {
                return Err(refused(&format!("Home shows {} only once.", words_of(&place.id))));
            }
            // one about the same ticket or column stands there already
            continue;
        }
        places.push(place);
    }
    if screen.waiting > 0 && !places.iter().any(|p| p.id == "your_turn") {
        let place = room_for_your_turn(screen, &places)
            .ok_or_else(|| refused("A question waits and there is no room left for Your turn."))?;
        places.push(place);
    }
    Ok(Proposal { places, note })
}
