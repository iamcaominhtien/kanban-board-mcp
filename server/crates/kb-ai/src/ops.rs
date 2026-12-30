//! Project settings of the AI team v2 (docs/specs/ai-v2.md), in one JSON column (`AiProjectSettings.ops`) merged over
//! defaults, so a project that never touched them reads the defaults.

use kb_base::pyjson;
use kb_db::entities::ai_project_settings;
use serde_json::{Map, Value, json};

/// What the AI decides and tells, until a person writes other sentences.
pub const DECIDES: [&str; 4] = [
    "Names in the code, the order of the work",
    "Which role to call, and how often",
    "Wording, spacing, a colour from the design",
    "Joining a ticket into the release branch, after the Done check",
];
/// What the AI decides by default and marks, after the line made from the waiting time.
pub const DEFAULTS_MARKED: [&str; 3] =
    [GOES_ON, "Every ticket built on it carries the mark", "These choices come first in the demo"];
/// The line that says nothing when the waiting time is 0: the AI waits for an answer then.
pub const GOES_ON: &str = "Then it goes on with the suggestion";
/// The things that always wait for a person. The first and the last are stopped by the board; the rest is asked of
/// the AI.
pub const ALWAYS_WAITS: [&str; 5] = [
    "Joining the release into the base branch",
    "Publishing, sending or posting anything",
    "Deleting data, or changing how it is stored",
    "Spending money",
    "Changing the goal or a criterion after approval",
];
/// The most sentences of one list, and the most characters of one.
const MOST_SENTENCES: usize = 20;
const LONGEST_SENTENCE: usize = 300;

/// `DEFAULTS`: every key a project may set, with its default. The comments are the Python ones.
pub fn defaults() -> Map<String, Value> {
    let value = json!({
        // at most this many kept lessons go into a run's prompt
        "lessons_in_prompt": 20,
        // A run keeps its own notes across runs (its role's, and on its ticket) and reads them back (issue #274)
        "ai_notes": true,
        // Start Claude Code with its input open (stream-json), so a message reaches a running AI at its next turn (D20,
        // spike S6). Off: a message rides on the AI's next board call.
        "live_messages": true,
        // The share (%) of a session's context window at which Claude Code compacts it by itself, while the AI keeps
        // working (it pauses a few seconds between two steps). None: Claude Code's own level.
        "auto_compact_pct": null,
        // The board's own skills (services/ai/board_skills.py) switched off for every member or for one (issue #277):
        // [{skill, on, members_on, members_off}]; a skill not listed is on for everyone. A list, as above.
        "board_skills": [],
        // Phase 4: worktrees and hand-over
        "worktrees": {
            "on": false,
            // the main checkout; None: the member's working folder
            "repo": null,
            // e.g. "npm ci" or "uv sync", run once in a new worktree
            "prepare": "",
            "base_port": 5180,
            // auto | pr | local | branch
            "handover": "auto",
            // None: the repository's current branch
            "base_branch": null,
        },
        // the project's checks (the Checks step, the scan)
        "commands": {"test": "", "lint": "", "build": ""},
        // the most minutes one command of a ticket's checks may run (issue #493)
        "check_minutes": 30,
        // Commands saved but not run as checks yet (a repository whose own tests already fail would otherwise send every
        // ticket back to Dev): names out of test, lint, build (design/screens/ai-repo-commands.md, D2/D5)
        "checks_off": [],
        // Extra folders put in front of the PATH for everything this project runs: the wizard's trial, a ticket's prepare,
        // the checks and the AI members' runs (services/ai/project_env.py). An app opened from the Dock does not see
        // Homebrew or nvm without them.
        "env_path": [],
        // also search the shared store
        "knowledge_shared": false,
        // auto: red CI the PR's own change caused, and review comments on it, go to the ticket's Dev by themselves (D21)
        "github": {"on": false, "poll_min": 5, "auto": true},
        // After so many minutes a question that stops the work, can be undone and has a suggestion is answered with
        // the suggestion (ai_question). 0: never.
        "question_wait_minutes": 10,
        // how many tickets of one release the board works on at a time: 1 or 2
        "max_tickets": 1,
        // what the AI decides without asking, in plain sentences; they go into the lead's prompt (issue #498). The
        // first line of the second list is made from `question_wait_minutes` and is not stored.
        "may_decide": {
            "decides": DECIDES,
            "defaults": DEFAULTS_MARKED,
        },
        // the local time (HH:MM) of the morning note; empty: none
        "morning_note": "08:00",
    });
    match value {
        Value::Object(map) => map,
        _ => Map::new(),
    }
}

/// The value of a decimal digit of any script (`int("٤٥")` is 45): the characters of Unicode category Nd.
fn decimal_digit(c: char) -> Option<u32> {
    const ZEROS: [u32; 65] = [
        0x30, 0x660, 0x6F0, 0x7C0, 0x966, 0x9E6, 0xA66, 0xAE6, 0xB66, 0xBE6, 0xC66, 0xCE6, 0xD66, 0xDE6, 0xE50, 0xED0,
        0xF20, 0x1040, 0x1090, 0x17E0, 0x1810, 0x1946, 0x19D0, 0x1A80, 0x1A90, 0x1B50, 0x1BB0, 0x1C40, 0x1C50, 0xA620,
        0xA8D0, 0xA900, 0xA9D0, 0xA9F0, 0xAA50, 0xABF0, 0xFF10, 0x104A0, 0x10D30, 0x11066, 0x110F0, 0x11136, 0x111D0,
        0x112F0, 0x11450, 0x114D0, 0x11650, 0x116C0, 0x11730, 0x118E0, 0x11950, 0x11C50, 0x11D50, 0x11DA0, 0x16A60,
        0x16AC0, 0x16B50, 0x1D7CE, 0x1D7D8, 0x1D7E2, 0x1D7EC, 0x1D7F6, 0x1E140, 0x1E2F0, 0x1E950,
    ];
    let code = c as u32;
    ZEROS
        .iter()
        .find(|zero| (**zero..**zero + 10).contains(&code))
        .map(|zero| code - zero)
        .or_else(|| (0x1FBF0..0x1FBFA).contains(&code).then(|| code - 0x1FBF0))
}

/// Python's `int(value)` for the JSON values a setting may hold: `None` where Python raises.
pub(crate) fn py_int(value: &Value) -> Option<i128> {
    match value {
        Value::Bool(b) => Some(i128::from(*b)),
        Value::Number(n) => match n.as_i64() {
            Some(i) => Some(i128::from(i)),
            None => match n.as_u64() {
                Some(u) => Some(i128::from(u)),
                None => n.as_f64().filter(|f| f.is_finite()).map(|f| f.trunc() as i128),
            },
        },
        Value::String(s) => {
            let text = kb_base::pytext::strip(s);
            let (sign, digits) = match text.strip_prefix('-') {
                Some(rest) => (-1, rest),
                None => (1, text.strip_prefix('+').unwrap_or(text)),
            };
            // underscores are allowed between digits, as in a Python literal
            let ok = !digits.is_empty()
                && !digits.starts_with('_')
                && !digits.ends_with('_')
                && !digits.contains("__")
                && digits.chars().all(|c| c == '_' || decimal_digit(c).is_some());
            if !ok {
                return None;
            }
            let mut n: i128 = 0;
            for c in digits.chars().filter(|c| *c != '_') {
                n = n.checked_mul(10)?.checked_add(i128::from(decimal_digit(c)?))?;
            }
            Some(sign * n)
        }
        _ => None,
    }
}

/// The auto-compact level of `get()`'s result as a whole percent between 30 and 95, or None for the CLI's own.
pub fn auto_compact_pct(cfg: &Map<String, Value>) -> Option<i64> {
    let raw = cfg.get("auto_compact_pct").cloned().unwrap_or(Value::Null);
    // `int(cfg.get("auto_compact_pct") or 0)`
    let value = if pyjson::truthy(&raw) { py_int(&raw)? } else { 0 };
    if value == 0 { None } else { Some(value.clamp(30, 95) as i64) }
}

fn merge(base: &Map<String, Value>, over: &Map<String, Value>) -> Map<String, Value> {
    let mut out = base.clone();
    for (k, v) in over {
        match (v, out.get(k)) {
            (Value::Object(inner), Some(Value::Object(current))) => {
                let merged = merge(current, inner);
                out.insert(k.clone(), Value::Object(merged));
            }
            _ => {
                out.insert(k.clone(), v.clone());
            }
        }
    }
    out
}

fn stored_of(ops: Option<&str>) -> Map<String, Value> {
    let text = ops.filter(|o| !o.is_empty());
    match text.and_then(|t| serde_json::from_str::<Value>(t).ok()) {
        Some(Value::Object(map)) => map,
        _ => Map::new(),
    }
}

/// The project's settings over the defaults.
pub fn get(settings: Option<&ai_project_settings::Model>) -> Map<String, Value> {
    merge(&defaults(), &stored_of(settings.map(|s| s.ops.as_str())))
}

/// The whole numbers a person sets for a team that works alone: the key, the smallest and the largest value.
const ALONE: [(&str, i64, i64); 2] = [("question_wait_minutes", 0, 240), ("max_tickets", 1, 2)];

/// Why `patch` cannot be stored: the first of the numbers for a team that works alone that is out of its range or no
/// whole number. `None`: it can.
pub fn refused(patch: &Map<String, Value>) -> Option<String> {
    if let Some(why) = patch.get("may_decide").and_then(refused_lists) {
        return Some(why);
    }
    if let Some(time) = patch.get("morning_note") {
        let fits = time.as_str().is_some_and(|t| t.is_empty() || note_time(t).is_some());
        if !fits {
            return Some("morning_note: a time as HH:MM, or empty for no note.".to_string());
        }
    }
    ALONE.iter().find_map(|(key, least, most)| {
        let value = patch.get(*key)?;
        let fits = value.as_i64().is_some_and(|n| (*least..=*most).contains(&n));
        (!fits).then(|| format!("{key}: type a number from {least} to {most}."))
    })
}

fn refused_lists(value: &Value) -> Option<String> {
    let Some(lists) = value.as_object() else { return Some("may_decide: two lists of sentences.".to_string()) };
    lists.iter().find_map(|(name, list)| {
        if !["decides", "defaults"].contains(&name.as_str()) {
            return Some(format!("may_decide: there is no list {name}."));
        }
        let fits = list.as_array().is_some_and(|sentences| {
            (1..=MOST_SENTENCES).contains(&sentences.len())
                && sentences.iter().all(|s| {
                    s.as_str().is_some_and(|s| {
                        !s.trim().is_empty() && !s.contains(['\n', '\r']) && s.chars().count() <= LONGEST_SENTENCE
                    })
                })
        });
        (!fits).then(|| {
            format!("may_decide.{name}: 1 to {MOST_SENTENCES} sentences of up to {LONGEST_SENTENCE} characters.")
        })
    })
}

/// The hour and minute of `HH:MM`, `None` for any other text.
pub fn note_time(text: &str) -> Option<(u32, u32)> {
    let (hour, minute) = text.split_once(':')?;
    let two = |part: &str| part.len() == 2 && part.bytes().all(|b| b.is_ascii_digit());
    if !two(hour) || !two(minute) {
        return None;
    }
    let (hour, minute) = (hour.parse().ok()?, minute.parse().ok()?);
    (hour < 24 && minute < 60).then_some((hour, minute))
}

/// The lines of the lead's prompt that say what it may do without a person, from the project's settings.
pub fn decide_rules(cfg: &Map<String, Value>) -> Vec<String> {
    let wait = cfg.get("question_wait_minutes").and_then(Value::as_i64).unwrap_or(10);
    let list = |name: &str| -> Vec<String> {
        cfg.get("may_decide")
            .and_then(|m| m.get(name))
            .and_then(Value::as_array)
            .map(|all| all.iter().filter_map(Value::as_str).map(|s| format!("- {s}")).collect())
            .unwrap_or_default()
    };
    let mut lines = vec![
        "What you may do without a person, as this project set it:".to_string(),
        "You decide, and say so in your report:".to_string(),
    ];
    lines.extend(list("decides"));
    lines.push("You take a default, and the board marks it:".to_string());
    if wait > 0 {
        lines.push(format!("- It asks with a suggestion (level='stops', reversible=true) and waits {wait} minutes"));
    } else {
        lines.push("- It asks with a suggestion and waits for the answer".to_string());
    }
    lines.extend(list("defaults").into_iter().filter(|line| wait > 0 || *line != format!("- {GOES_ON}")));
    lines.push("Always wait for a person, never do it yourself:".to_string());
    lines.extend(ALWAYS_WAITS.iter().map(|line| format!("- {line}")));
    lines
}

/// How many tickets of one release the board works on at a time.
pub fn max_tickets(settings: &ai_project_settings::Model) -> usize {
    let raw = get(Some(settings)).get("max_tickets").and_then(Value::as_i64);
    if raw == Some(2) { 2 } else { 1 }
}

/// Merge `patch` into the stored settings (only known keys); returns the full result. The caller saves
/// `settings.ops` with `store::change_settings` (it is changed here, as the Python function changes the row).
pub fn update(settings: &mut ai_project_settings::Model, patch: &Map<String, Value>) -> Map<String, Value> {
    let known = defaults();
    let stored = stored_of(Some(&settings.ops));
    let clean: Map<String, Value> =
        patch.iter().filter(|(k, _)| known.contains_key(*k)).map(|(k, v)| (k.clone(), v.clone())).collect();
    let merged = merge(&stored, &clean);
    settings.ops = pyjson::dumps(&Value::Object(merged.clone()));
    merge(&known, &merged)
}
