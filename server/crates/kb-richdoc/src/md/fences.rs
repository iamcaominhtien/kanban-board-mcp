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

/// The columns of the list items open at this line's quote depth, one stack for the page and one for each quote inside
/// it.
fn columns_at<'s>(stacks: &'s mut Vec<Vec<usize>>, marks: &str) -> &'s mut Vec<usize> {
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
    &mut stacks[depth]
}

/// The list items a line opens.
struct Opened<'a> {
    /// The line's words, after the markers.
    words: &'a str,
    /// The column of the words.
    column: usize,
    /// Where the marker of the item read last starts.
    start: usize,
    /// The marker's length of the item read last, and whether it has a box; `None` when the line opens no item.
    last: Option<(usize, bool)>,
}

/// What stands around a line, which decides whether a marker alone on it starts an item.
struct Around {
    /// A paragraph's line is above, so such a marker starts no item.
    under_text: bool,
    /// A fence that is set in is below, so a bullet alone is an item: that is how code under it is written.
    fence_below: bool,
}

/// Reads the markers `rest` starts with and adds the column of each item to `columns`, whose last is `base`.
fn open_items<'a>(rest: &'a str, columns: &mut Vec<usize>, base: usize, around: &Around) -> Opened<'a> {
    let indent = indent_of(rest);
    let mut opened = Opened { words: rest.trim_start_matches(SPACE), column: base, start: indent, last: None };
    // `1. - a` opens two items on one line
    let mut source = (indent - base < 4 && !thematic_break(opened.words)).then_some(rest);
    // a number alone on its line starts an item too (a bullet there is left as it was: it may underline a heading)
    while let Some((text, found)) = source.and_then(|text| ITEM.captures(text).map(|found| (text, found))) {
        let after = &text[found.get(0).map_or(0, |m| m.end())..];
        let nothing = after.trim_matches(SPACE).is_empty();
        let underline = found[2].is_empty() && !found[1].ends_with(['.', ')']) && !around.fence_below;
        if underline || (nothing && around.under_text) {
            break;
        }
        if opened.last.is_some() {
            opened.start = opened.column;
        }
        let (marker, spaces) = (found[1].len(), found[2].len());
        opened.last = Some((marker, found.get(3).is_some()));
        opened.words = after;
        // five or more spaces after a marker are one space and code
        opened.column = opened.start + marker + if (1..5).contains(&spaces) { spaces } else { 1 };
        columns.push(opened.column);
        source = (spaces < 5).then_some(opened.words);
    }
    opened
}

/// Whether line `i`, a marker and nothing else, loses its spaces: `marked` starts no item at `- ` or `1. ` and nothing
/// else when a fence stands under it.
fn bare_marker(lines: &[&str], i: usize, in_code: bool, numbers: Numbers) -> bool {
    let line = lines[i].trim_end();
    let bullet = !in_code && line.ends_with(['-', '*', '+']);
    let mut under = lines.iter().skip(i + 1).map(|next| quoted(next).1);
    let next = if bullet { under.find(|u| !u.trim_matches(SPACE).is_empty()) } else { under.next() };
    (bullet || (numbers == Numbers::ByMarked && line.ends_with(['.', ')']))) && next.is_some_and(set_in_fence)
}

/// Line `i` without the spaces after its marker; `at_words`: it is at or past the words of the item above.
fn without_spaces(lines: &[&str], i: usize, at_words: bool) -> String {
    let line = lines[i].trim_end();
    // `-` at or past the words above would underline them as a heading: `*` cannot
    let underlines = at_words && i.checked_sub(1).is_some_and(|j| !quoted(lines[j]).1.trim_matches(SPACE).is_empty());
    match line.strip_suffix('-') {
        Some(head) if underlines => format!("{head}*"),
        _ => line.to_string(),
    }
}

/// How much further in than `column` the code of the block on lines `open..=end` was set, under a box.
fn set_in_under_box(lines: &[&str], open: usize, end: usize, column: usize) -> usize {
    let least = lines[open + 1..end]
        .iter()
        .map(|l| quoted(l).1)
        .filter(|b| !b.trim_matches(SPACE).is_empty())
        .map(indent_of)
        .min();
    // under a box the closing fence says how far the code was set in, never past its least indented line
    let closer = indent_of(quoted(lines[end]).1);
    least.map_or(closer, |least| least.min(closer)).saturating_sub(column)
}

/// A fenced block of a list item, and where it goes.
struct Block<'a> {
    /// The line of the opening fence.
    open: usize,
    /// The line of the closing fence.
    end: usize,
    /// The column of the item's words.
    column: usize,
    /// How much further in than the column its code was set.
    extra: usize,
    /// The opening fence, when it stands after a task box and moves to a line of its own.
    boxed: Option<&'a str>,
}

impl Block<'_> {
    /// A line of the block, `extra` columns to the left.
    fn moved(&self, line: &str) -> String {
        let (marks, body) = quoted(line);
        if body.trim_matches(SPACE).is_empty() || self.extra == 0 {
            return line.to_string();
        }
        format!("{marks}{}{}", " ".repeat(self.column), outdent(&outdent(body, self.column), self.extra))
    }

    /// Writes the block's lines at its column.
    fn write(&self, lines: &[&str], out: &mut Vec<String>) {
        let pad = " ".repeat(self.column);
        if let Some(words) = self.boxed {
            let (marks, rest) = quoted(lines[self.open]);
            out.push(format!("{marks}{} ", rest[..rest.len() - words.len()].trim_end_matches(SPACE)));
            out.push(format!("{marks}{pad}{words}"));
        } else {
            out.push(self.moved(lines[self.open]));
        }
        out.extend(lines[self.open + 1..self.end].iter().map(|l| self.moved(l)));
        // the closing fence at the item's words: further in than three columns it would close nothing
        let (end_marks, closing) = quoted(lines[self.end]);
        out.push(if self.extra > 0 {
            format!("{end_marks}{pad}{}", closing.trim_start_matches(SPACE))
        } else {
            lines[self.end].to_string()
        });
    }
}

/// What the reading of a page's lines has seen so far.
struct Page<'a> {
    lines: Vec<&'a str>,
    numbers: Numbers,
    out: Vec<String>,
    /// The columns of the open list items, for the page and for each quote inside it.
    stacks: Vec<Vec<usize>>,
    comment: bool,
    /// The column of a fence in an item that nothing closes: what is at or past it is code.
    open_at: Option<usize>,
    /// The last line with the end of a comment.
    last_close: Option<usize>,
}

impl Page<'_> {
    /// Writes what starts on line `i` and returns the line to read next.
    fn read(&mut self, i: usize) -> usize {
        let line = self.lines[i];
        let (marks, rest) = quoted(line);
        if self.comment || rest.trim_matches(SPACE).is_empty() {
            self.comment = self.comment && !rest.contains("-->");
            self.out.push(line.to_string());
            return i + 1;
        }
        let depth = depth_of(marks);
        let columns = columns_at(&mut self.stacks, marks);
        let indent = indent_of(rest);
        let in_list = !columns.is_empty();
        let deepest = columns.last().copied();
        if self.open_at.is_some_and(|column| indent < column) {
            self.open_at = None;
        }
        let in_code = self.open_at.is_some();
        while columns.last().is_some_and(|column| indent < *column) {
            columns.pop();
        }
        let base = columns.last().copied().unwrap_or(0);
        // under a paragraph's line a marker with nothing after it starts no item: a fence below is the page's own
        let under_text = !in_list
            && i.checked_sub(1).is_some_and(|j| {
                let above = quoted(self.lines[j]).1;
                !above.trim_matches(SPACE).is_empty() && !ITEM.is_match(above)
            });
        let fence_below = !in_code && self.lines.get(i + 1).is_some_and(|next| set_in_fence(quoted(next).1));
        let item = open_items(rest, columns, base, &Around { under_text, fence_below });
        let words = item.words;
        // a comment nothing closes is words
        if item.last.is_none() && words.starts_with("<!--") && !words.contains("-->") {
            self.comment = self.last_close.is_some_and(|close| close > i);
        }
        // a fence in a quote on the line of an item: the block is the quote's, and stays as it is
        let (inner, under) = quoted(words);
        let quote_end = opener(under)
            .filter(|_| !inner.is_empty())
            .and_then(|fence| quoted_closer(&self.lines, i, depth + depth_of(inner), fence));
        if let Some(end) = quote_end {
            self.out.extend(self.lines[i..=end].iter().copied().map(str::to_string));
            return end + 1;
        }
        let boxed = item.last.is_some_and(|(_, has_box)| has_box) && BOX_OPENER.is_match(words);
        let fence = if item.last.is_some() || indent - base < 4 { opener(words) } else { None };
        let Some(fence) = fence else {
            let bare = item.last.is_some()
                && words.trim_matches(SPACE).is_empty()
                && bare_marker(&self.lines, i, in_code, self.numbers);
            let at_words = deepest.is_some_and(|column| indent >= column);
            self.out.push(if bare { without_spaces(&self.lines, i, at_words) } else { line.to_string() });
            return i + 1;
        };
        // under a box the block stands where the item's words would without the box
        let column = match item.last.filter(|_| boxed) {
            Some((marker, _)) => item.start + marker + 1,
            None => item.column,
        };
        let Some(end) = closer_of(&self.lines, i, depth, column, fence) else {
            self.out.push(line.to_string());
            // at the top, everything under an unclosed fence is code
            if columns.is_empty() {
                self.out.extend(self.lines[i + 1..].iter().copied().map(str::to_string));
                return self.lines.len();
            }
            self.open_at = Some(column);
            return i + 1;
        };
        let extra = if boxed {
            set_in_under_box(&self.lines, i, end, column)
        } else if item.last.is_some() {
            0
        } else {
            indent.saturating_sub(column)
        };
        let block = Block { open: i, end, column, extra, boxed: boxed.then_some(words) };
        block.write(&self.lines, &mut self.out);
        end + 1
    }
}

/// `md` with every code block of a list item at the column of the item's words.
pub(super) fn list_fences(md: &str, numbers: Numbers) -> String {
    let lines: Vec<&str> = md.split('\n').collect();
    let mut page = Page {
        numbers,
        out: Vec::with_capacity(lines.len()),
        stacks: vec![Vec::new()],
        comment: false,
        open_at: None,
        last_close: lines.iter().rposition(|line| line.contains("-->")),
        lines,
    };
    let mut i = 0;
    while i < page.lines.len() {
        i = page.read(i);
    }
    page.out.join("\n")
}
