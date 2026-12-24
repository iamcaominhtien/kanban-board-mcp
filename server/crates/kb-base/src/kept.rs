//! An idea's page as its readers want it. The editor stores the page as Markdown that keeps every format
//! (`ui/src/richdoc/kept.ts`): comment lines before a block (`<!-- align=center -->`, `<!-- columns -->`, a block's
//! JSON) and tags in the text (`H<sub>2</sub>O`). Search, a promoted ticket and the AI prompts need the text, not
//! these marks; the stored page and what the API and MCP return keep them.

use std::borrow::Cow;

/// The tags the editor writes in the text of a page.
const TAGS: [&str; 8] = ["u", "sup", "sub", "b", "i", "s", "mark", "span"];
/// Whether a line is one of the editor's own comment lines (any other comment is part of the page).
fn is_marker(line: &str) -> bool {
    let Some(inner) = line.trim_end().strip_prefix("<!-- ").and_then(|l| l.strip_suffix("-->")) else {
        return false;
    };
    let is_pair = |word: &str| {
        word.split_once('=').is_some_and(|(key, value)| {
            !key.is_empty() && !value.is_empty() && key.chars().all(|c| c.is_ascii_alphabetic() || c == '-')
        })
    };
    let mut words = inner.split_whitespace();
    match (words.next(), words.next()) {
        (None | Some("/block" | "column" | "/columns" | "columns" | "pullQuote" | "titled"), None) => true,
        (Some("block"), Some(second)) => second.starts_with("lines="),
        (Some("columns" | "pullQuote" | "titled"), Some(second)) => is_pair(second),
        (Some(first), None) => is_pair(first),
        (Some(first), Some(second)) => is_pair(first) && is_pair(second),
        (None, Some(_)) => false,
    }
}

/// The length of the tag at the start of `text` when it is one of `names` (opening or closing), or `None`.
fn tag_len(text: &str, names: &[&str]) -> Option<usize> {
    let end = text.find('>')?;
    let inner = text.get(1..end)?;
    let name = inner.strip_prefix('/').unwrap_or(inner);
    let (name, attrs) = name.split_once(' ').unwrap_or((name, ""));
    (names.contains(&name) && (attrs.is_empty() || attrs.trim_start().starts_with("data-"))).then_some(end + 1)
}

/// The line without the tags in `names`; inline code stays as it is.
fn without_tags(line: &str, names: &[&str], out: &mut String) {
    let mut rest = line;
    while let Some(at) = rest.find(['<', '`']) {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        let ticks = rest.len() - rest.trim_start_matches('`').len();
        let take = if ticks > 0 {
            rest[ticks..].find(&rest[..ticks]).map_or(ticks, |close| ticks + close + ticks)
        } else if let Some(len) = tag_len(rest, names) {
            rest = &rest[len..];
            continue;
        } else {
            1
        };
        out.push_str(&rest[..take]);
        rest = &rest[take..];
    }
    out.push_str(rest);
}

fn clean<'a>(page: &'a str, names: &[&str]) -> Cow<'a, str> {
    if !page.contains('<') && !page.contains("&nbsp;") {
        return Cow::Borrowed(page);
    }
    let mut out = String::with_capacity(page.len());
    let mut fence: Option<String> = None;
    let mut skipped = false;
    for line in page.split('\n') {
        let bare = line.trim_start();
        if let Some(open) = &fence {
            if bare.starts_with(open.as_str()) && bare.trim_end().chars().all(|c| open.starts_with(c)) {
                fence = None;
            }
        } else if is_marker(line) || line.trim() == "&nbsp;" {
            skipped = true;
            continue;
        } else if skipped && bare.is_empty() && (out.is_empty() || out.ends_with("\n\n")) {
            // the blank line that followed the line left out
            continue;
        } else if let Some(c) = bare.chars().next().filter(|c| matches!(c, '`' | '~')) {
            let run: String = bare.chars().take_while(|x| *x == c).collect();
            if run.len() >= 3 {
                fence = Some(run);
            }
        }
        skipped = false;
        if fence.is_some() {
            out.push_str(line);
        } else {
            without_tags(line, names, &mut out);
        }
        out.push('\n');
    }
    out.pop();
    Cow::Owned(out)
}

/// Returns the page as clean Markdown for another reader (a ticket, a prompt): no comment lines, no colour `<span>`;
/// `<sub>`, `<u>` and the other tags that say something about the text stay.
pub fn page_markdown(page: &str) -> Cow<'_, str> {
    clean(page, &["span"])
}

/// Returns the page's words for searching and comparing: as [`page_markdown`], without any of the editor's tags, so
/// `H<sub>2</sub>O` is found by "H2O".
pub fn page_words(page: &str) -> Cow<'_, str> {
    clean(page, &TAGS)
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: &str = "<!-- align=center -->\n# Title\n\n<!-- columns ratio=\"1:2\" -->\n\n<!-- column -->\n\nH<sub>2</sub>O\n\n<!-- column -->\n\n<span data-color=\"red\">right</span> `<sub>`\n\n<!-- /columns -->\n\n&nbsp;\n\n<!-- block lines=1 hash=1f {\"type\":\"bulletList\"} -->\n- a\n<!-- /block -->";

    #[test]
    fn a_ticket_and_a_prompt_get_clean_markdown() {
        assert_eq!(page_markdown(PAGE), "# Title\n\nH<sub>2</sub>O\n\nright `<sub>`\n\n- a");
    }

    #[test]
    fn search_gets_the_words() {
        assert_eq!(page_words(PAGE), "# Title\n\nH2O\n\nright `<sub>`\n\n- a");
        assert_eq!(page_words("<mark data-color=\"pink\">Tiếng</mark> <u>Việt</u>"), "Tiếng Việt");
    }

    #[test]
    fn everything_else_stays() {
        for page in [
            "a < b and c > d",
            "```html\n<!-- align=center -->\n<span data-x=\"1\">\n&nbsp;\n```\nend",
            "<!-- a note -->\n\ntext",
            "<!-- TODO: x=1 -->",
            "<!-- block the release until QA signs -->",
            "<!-- columns are wrong here -->",
            "a ` <title> `` b",
            "<div>x</div>",
            "a\n\n\n<b",
            "日本<語",
        ] {
            assert_eq!(page_markdown(page), page);
        }
        assert!(matches!(page_words("plain"), Cow::Borrowed(_)));
    }
}
