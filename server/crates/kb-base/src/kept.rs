//! An idea's page as its readers want it. The editor stores the page as Markdown that keeps every format
//! (`ui/src/richdoc/kept.ts`): comment lines before a block (`<!-- align=center -->`, `<!-- columns -->`, a block's
//! JSON) and tags in the text (`H<sub>2</sub>O`). Search, a promoted ticket and the AI prompts need the text, not
//! these marks; the stored page and what the API and MCP return keep them.

use std::borrow::Cow;

/// The tags the editor writes in the text of a page.
const TAGS: [&str; 8] = ["u", "sup", "sub", "b", "i", "s", "mark", "span"];
/// Whether `text` is only `key=value` pairs, one space between them; a value with spaces is in quotes
/// (`caption="My photo"`, a quote inside it as `\"`).
fn is_pairs(mut text: &str) -> bool {
    loop {
        let Some((key, value)) = text.split_once('=') else {
            return false;
        };
        if key.is_empty() || !key.chars().all(|c| c.is_ascii_alphabetic() || c == '-') {
            return false;
        }
        let end = if let Some(quoted) = value.strip_prefix('"') {
            let mut escaped = false;
            let close = quoted.find(|c| {
                let closes = c == '"' && !escaped;
                escaped = c == '\\' && !escaped;
                closes
            });
            match close {
                Some(at) => at + 2,
                None => return false,
            }
        } else {
            value.find([' ', '"']).unwrap_or(value.len())
        };
        if end == 0 {
            return false;
        }
        match value[end..].strip_prefix(' ') {
            Some(more) => text = more,
            None => return end == value.len(),
        }
    }
}

/// Whether a line is one of the editor's own comment lines (any other comment is part of the page).
fn is_marker(line: &str) -> bool {
    let Some(inner) = line.trim_end().strip_prefix("<!-- ").and_then(|l| l.strip_suffix("-->")) else {
        return false;
    };
    let inner = inner.strip_suffix(' ').unwrap_or(inner);
    match inner.split_once(' ') {
        None if matches!(inner, "" | "/block" | "column" | "/columns" | "columns" | "pullQuote" | "titled") => true,
        Some(("block", rest)) => rest.starts_with("lines="),
        Some(("columns" | "pullQuote" | "titled", rest)) => is_pairs(rest),
        _ => is_pairs(inner),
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
    fn a_marker_whose_value_has_spaces_is_left_out() {
        for marker in [
            r#"<!-- caption="My big photo" -->"#,
            r#"<!-- file="my file.ts" width=40 -->"#,
            r#"<!-- titled kind=custom title="Say \"hi\" = Chào bạn" icon=💡 -->"#,
            "<!-- -->",
        ] {
            assert_eq!(page_markdown(&format!("a\n\n{marker}\nb")), "a\n\nb", "{marker}");
        }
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
            "<!-- caption=\"open -->",
            "<!-- see a=\"b\"c -->",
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
