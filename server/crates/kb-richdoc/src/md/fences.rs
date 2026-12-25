//! Code blocks under list items, put at the column of the item's words before the Markdown is read: the list reader
//! drops a block that is indented further, with its code, and takes a fence after a task box for words. Mirrors
//! `ui/src/richdoc/listFences.ts`; `contract/richdoc/fixtures/md/code-in-list.md` holds the two together.

use std::sync::LazyLock;

use regex::Regex;

use super::block::Numbers;

fn re(pattern: &str) -> Regex {
    Regex::new(pattern).expect("a fixed pattern")
}

/// A line's quote marks, and (after the match) what follows them.
static QUOTE: LazyLock<Regex> = LazyLock::new(|| re(r"^(?: {0,3}>[ \t]?)*"));
/// A list item's marker, the spaces after it and its task box.
static ITEM: LazyLock<Regex> = LazyLock::new(|| re(r"^[ \t]*([-*+]|[0-9]{1,9}[.)])( +|$)(\[[ xX]\] +)?"));
/// A fence that is safe to move under its box: at most one word after it, so that it is not words about code.
static BOX_OPENER: LazyLock<Regex> = LazyLock::new(|| re(r"^(?:`{3,}|~{3,})[0-9A-Za-z_#+.-]* *$"));

/// White space here is these three alone, as in the browser: `str::trim` differs from it on U+FEFF and U+0085.
const SPACE: [char; 3] = [' ', '\t', '\r'];

/// The quote marks a line starts with, and the rest of it.
fn quoted(line: &str) -> (&str, &str) {
    line.split_at(QUOTE.find(line).map_or(0, |m| m.end()))
}

fn depth_of(marks: &str) -> usize {
    marks.matches('>').count()
}

/// The fence a line's words open: three or more backticks with none after them, or three or more tildes.
fn opener(words: &str) -> Option<&str> {
    let mark = words.chars().next().filter(|c| matches!(c, '`' | '~'))?;
    let run = words.len() - words.trim_start_matches(mark).len();
    let fence = &words[..run];
    (run >= 3 && !(mark == '`' && words[run..].contains('`'))).then_some(fence)
}

/// Whether the line ends a block opened by `fence`.
fn closes(rest: &str, fence: &str) -> bool {
    let end = rest.trim_matches(SPACE);
    end.starts_with(fence) && fence.chars().next().is_some_and(|mark| end.chars().all(|c| c == mark))
}

/// The columns of the white space a line starts with (a tab goes to the next fourth column).
fn indent_of(line: &str) -> usize {
    let mut width = 0;
    for c in line.chars() {
        match c {
            ' ' => width += 1,
            '\t' => width += 4 - width % 4,
            _ => break,
        }
    }
    width
}

/// The line without the first `columns` columns of its white space.
fn outdent(line: &str, columns: usize) -> String {
    let (mut width, mut at) = (0, 0);
    for c in line.chars() {
        if width >= columns || !matches!(c, ' ' | '\t') {
            break;
        }
        width += if c == ' ' { 1 } else { 4 - width % 4 };
        at += 1;
    }
    format!("{}{}", " ".repeat(width.saturating_sub(columns)), &line[at..])
}

/// A fence with two spaces or more before it.
fn set_in_fence(under: &str) -> bool {
    let code = under.trim_start_matches(' ');
    under.len() - code.len() >= 2 && (code.starts_with("```") || code.starts_with("~~~"))
}

/// A line of three or more of one of `-`, `*`, `_`, with spaces between them.
fn thematic_break(words: &str) -> bool {
    let Some(mark) = words.chars().next().filter(|c| matches!(c, '-' | '*' | '_')) else { return false };
    words.chars().all(|c| c == mark || c == ' ') && words.matches(mark).count() >= 3
}

/// The line that closes the fence opened on line `from`, under the same quote depth and at least `column` in. A line
/// at most three columns further in is taken before one that is deeper.
fn closer_of(lines: &[&str], from: usize, depth: usize, column: usize, fence: &str) -> Option<usize> {
    let mut deeper = None;
    for (i, line) in lines.iter().enumerate().skip(from + 1) {
        let (marks, rest) = quoted(line);
        if rest.trim_matches(SPACE).is_empty() {
            continue;
        }
        if depth_of(marks) != depth || indent_of(rest) < column {
            break;
        }
        if closes(rest, fence) {
            if indent_of(rest) - column <= 3 {
                return Some(i);
            }
            deeper = deeper.or(Some(i));
        }
    }
    deeper
}

/// The line that ends the fence opened on line `from` inside a quote.
fn quoted_closer(lines: &[&str], from: usize, depth: usize, fence: &str) -> Option<usize> {
    for (i, line) in lines.iter().enumerate().skip(from + 1) {
        let (marks, rest) = quoted(line);
        if depth_of(marks) < depth {
            return None;
        }
        if closes(rest, fence) {
            return Some(i);
        }
    }
    None
}

/// `md` with every code block of a list item at the column of the item's words.
pub(super) fn list_fences(md: &str, numbers: Numbers) -> String {
    let lines: Vec<&str> = md.split('\n').collect();
    let mut out: Vec<String> = Vec::with_capacity(lines.len());
    // the columns of the open list items, for the page and for each quote inside it
    let mut stacks: Vec<Vec<usize>> = vec![Vec::new()];
    let mut comment = false;
    // the column of a fence in an item that nothing closes: what is at or past it is code
    let mut open_at: Option<usize> = None;
    let last_close = lines.iter().rposition(|line| line.contains("-->"));
    let mut i = 0;
    while i < lines.len() {
        let line = lines[i];
        let (marks, rest) = quoted(line);
        if comment || rest.trim_matches(SPACE).is_empty() {
            comment = comment && !rest.contains("-->");
            out.push(line.to_string());
            i += 1;
            continue;
        }
        let depth = depth_of(marks);
        if depth >= stacks.len() {
            // a quote left of an item's words ends the item
            if stacks.len() == 1 {
                let outer = &mut stacks[0];
                while outer.last().is_some_and(|column| indent_of(marks) < *column) {
                    outer.pop();
                }
            }
            stacks.resize(depth + 1, Vec::new());
        } else {
            stacks.truncate(depth + 1);
        }
        let columns = &mut stacks[depth];
        let indent = indent_of(rest);
        let in_list = !columns.is_empty();
        let deepest = columns.last().copied();
        if open_at.is_some_and(|column| indent < column) {
            open_at = None;
        }
        let in_code = open_at.is_some();
        while columns.last().is_some_and(|column| indent < *column) {
            columns.pop();
        }
        let base = columns.last().copied().unwrap_or(0);
        let mut words = rest.trim_start_matches(SPACE);
        let mut column = base;
        // where the marker of the item read last starts, and whether it has a box
        let mut start = indent;
        let mut item: Option<(usize, bool)> = None;
        // `1. - a` opens two items on one line
        let mut source = (indent - base < 4 && !thematic_break(words)).then_some(rest);
        // under a paragraph's line a marker with nothing after it starts no item: a fence below is the page's own
        let under_text = !in_list
            && i.checked_sub(1).is_some_and(|j| {
                let above = quoted(lines[j]).1;
                !above.trim_matches(SPACE).is_empty() && !ITEM.is_match(above)
            });
        // a number alone on its line starts an item too (a bullet there is left as it was: it may underline a heading)
        // a bullet alone on its line is an item when a fence under it is set in: that is how code under it is written
        let fence_below = !in_code && lines.get(i + 1).is_some_and(|next| set_in_fence(quoted(next).1));
        while let Some((text, found)) = source.and_then(|text| ITEM.captures(text).map(|found| (text, found))) {
            let nothing = text[found.get(0).map_or(0, |m| m.end())..].trim_matches(SPACE).is_empty();
            if (found[2].is_empty() && !found[1].ends_with(['.', ')']) && !fence_below) || (nothing && under_text) {
                break;
            }
            if item.is_some() {
                start = column;
            }
            let (marker, spaces) = (found[1].len(), found[2].len());
            item = Some((marker, found.get(3).is_some()));
            words = &text[found.get(0).map_or(0, |m| m.end())..];
            // five or more spaces after a marker are one space and code
            column = start + marker + if (1..5).contains(&spaces) { spaces } else { 1 };
            columns.push(column);
            source = (spaces < 5).then_some(words);
        }
        // a comment nothing closes is words
        if item.is_none() && words.starts_with("<!--") && !words.contains("-->") {
            comment = last_close.is_some_and(|close| close > i);
        }
        // a fence in a quote on the line of an item: the block is the quote's, and stays as it is
        let (inner, under) = quoted(words);
        let quote_end = opener(under)
            .filter(|_| !inner.is_empty())
            .and_then(|fence| quoted_closer(&lines, i, depth + depth_of(inner), fence));
        if let Some(end) = quote_end {
            out.extend(lines[i..=end].iter().map(|l| l.to_string()));
            i = end + 1;
            continue;
        }
        let boxed = item.is_some_and(|(_, has_box)| has_box) && BOX_OPENER.is_match(words);
        let fence = if item.is_some() || indent - base < 4 { opener(words) } else { None };
        let Some(fence) = fence else {
            // `marked` starts no item at `- ` or `1. ` and nothing else when a fence stands under it: the spaces go
            let bare = item.is_some() && words.trim_matches(SPACE).is_empty() && {
                let bullet = !in_code && line.trim_end().ends_with(['-', '*', '+']);
                let mut under = lines.iter().skip(i + 1).map(|next| quoted(next).1);
                let next = if bullet { under.find(|u| !u.trim_matches(SPACE).is_empty()) } else { under.next() };
                (bullet || (numbers == Numbers::ByMarked && line.trim_end().ends_with(['.', ')'])))
                    && next.is_some_and(set_in_fence)
            };
            // `-` at or past the words above would underline them as a heading: `*` cannot
            let underlines = bare
                && deepest.is_some_and(|column| indent >= column)
                && i.checked_sub(1).is_some_and(|j| !quoted(lines[j]).1.trim_matches(SPACE).is_empty());
            out.push(match (bare, line.trim_end().strip_suffix('-')) {
                (true, Some(head)) if underlines => format!("{head}*"),
                (true, _) => line.trim_end().to_string(),
                _ => line.to_string(),
            });
            i += 1;
            continue;
        };
        // under a box the block stands where the item's words would without the box
        if let Some((marker, _)) = item.filter(|_| boxed) {
            column = start + marker + 1;
        }
        let Some(end) = closer_of(&lines, i, depth, column, fence) else {
            out.push(line.to_string());
            i += 1;
            // at the top, everything under an unclosed fence is code
            if columns.is_empty() {
                out.extend(lines[i..].iter().map(|l| l.to_string()));
                break;
            }
            open_at = Some(column);
            continue;
        };
        let least = lines[i + 1..end]
            .iter()
            .map(|l| quoted(l).1)
            .filter(|b| !b.trim_matches(SPACE).is_empty())
            .map(indent_of)
            .min();
        // under a box the closing fence says how far the code was set in, never past its least indented line
        let extra = if boxed {
            let closer = indent_of(quoted(lines[end]).1);
            least.map_or(closer, |least| least.min(closer)).saturating_sub(column)
        } else if item.is_some() {
            0
        } else {
            indent.saturating_sub(column)
        };
        let moved = |line: &str| {
            let (marks, body) = quoted(line);
            if body.trim_matches(SPACE).is_empty() || extra == 0 {
                return line.to_string();
            }
            format!("{marks}{}{}", " ".repeat(column), outdent(&outdent(body, column), extra))
        };
        if boxed {
            out.push(format!("{marks}{} ", rest[..rest.len() - words.len()].trim_end_matches(SPACE)));
            out.push(format!("{marks}{}{words}", " ".repeat(column)));
        } else {
            out.push(moved(line));
        }
        out.extend(lines[i + 1..end].iter().map(|l| moved(l)));
        // the closing fence at the item's words: further in than three columns it would close nothing
        let (end_marks, closing) = quoted(lines[end]);
        out.push(if extra > 0 {
            format!("{end_marks}{}{}", " ".repeat(column), closing.trim_start_matches(SPACE))
        } else {
            lines[end].to_string()
        });
        i = end + 1;
    }
    out.join("\n")
}
