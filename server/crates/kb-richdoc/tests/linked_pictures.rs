//! A picture with a link keeps its address, and a typed `<` stays `<`: the same cases as `ui/src/richdoc/linkedPicture.test.ts`.

use kb_richdoc::{SeqIds, annotated_to_doc, doc_to_annotated, doc_to_markdown, markdown_to_doc};
use serde_json::{Value, json};

fn read(md: &str) -> Value {
    markdown_to_doc(md, &mut SeqIds(1))
}

const LINKED: &str = "[![a](/uploads/x.png)](https://e.com/p)";

#[test]
fn a_linked_picture_is_a_picture_block_with_the_address() {
    let doc = read(LINKED);
    assert_eq!(doc["content"][0]["type"], "image");
    assert_eq!(doc["content"][0]["attrs"]["href"], "https://e.com/p");
    for md in [
        LINKED,
        "> [![a](/uploads/x.png)](https://e.com/p)",
        "[![q](/uploads/p.png)](https://example.com/wiki/A_(b))",
        "[![s](/uploads/p.png)](https://example.com/a%20b?x=1&y=%26z#frag)",
        "[![Ảnh chụp 標題](/uploads/p.png \"Ghi chú\")](https://e.com/g)",
        "[![x|200](/uploads/p.png)](javascript:window.__pwn=1)",
        "see [![a](/uploads/x.png)](https://e.com/p) here",
        "- item [![a](/uploads/x.png)](https://e.com/p) tail",
    ] {
        assert_eq!(doc_to_markdown(&read(md)).trim(), md);
    }
    let titled = read("[![t](/uploads/p.png)](https://e.com/t \"Tiêu đề\")");
    assert_eq!(doc_to_markdown(&titled).trim(), "[![t](/uploads/p.png \"Tiêu đề\")](https://e.com/t)");
}

#[test]
fn an_address_is_written_so_that_it_reads_back() {
    let image = json!({"type": "image", "attrs": {"src": "/x.png", "alt": "a", "href": "https://e.com/a b)"}});
    let doc = json!({"type": "doc", "content": [image]});
    assert_eq!(doc_to_markdown(&doc).trim(), "[![a](/x.png)](https://e.com/a%20b%29)");
    let angle = json!({"type": "image", "attrs": {"src": "/x.png", "alt": "a", "href": "<x>"}});
    let doc = json!({"type": "doc", "content": [angle]});
    assert_eq!(doc_to_markdown(&doc).trim(), "[![a](/x.png)](%3Cx%3E)");
}

#[test]
fn the_annotated_view_keeps_and_changes_the_address_of_a_picture_in_a_list() {
    let page = read("- item\n  [![a](/uploads/x.png)](https://e.com/p)");
    let md = doc_to_annotated(&page);
    assert!(md.contains(LINKED), "{md}");
    let same = annotated_to_doc(&md, Some(&page), &mut SeqIds(50)).expect("reads");
    assert_eq!(doc_to_markdown(&same), doc_to_markdown(&page));
    let edited = md.replace("https://e.com/p", "https://e.com/q");
    let changed = annotated_to_doc(&edited, Some(&page), &mut SeqIds(50)).expect("reads");
    assert!(doc_to_markdown(&changed).contains("](https://e.com/q)"));
}

fn written(text: &str) -> String {
    let p = json!({"type": "paragraph", "content": [{"type": "text", "text": text}]});
    doc_to_markdown(&json!({"type": "doc", "content": [p]})).trim().to_string()
}

#[test]
fn a_typed_angle_bracket_stays_unless_it_would_be_read_as_html() {
    for text in ["a < b", "x<5", "<-", "x<y", "if x<y then", "nhỏ hơn <5, 価格<100", "n<m"] {
        assert_eq!(written(text), text);
        assert_eq!(read(text)["content"][0]["content"][0]["text"], text);
    }
    for text in [
        "List<String> ok",
        "if x<y then, a>b",
        "a </ b",
        "<div> here",
        "a <b>x</b>",
        "</p>",
        "see <https://e.com>",
        "a<!-- open",
        "<img src=x onerror=alert(1)>",
        "<div class=\"a",
        "mail <a@b.com>",
    ] {
        assert!(written(text).contains("&lt;"), "{text}: {}", written(text));
    }
}

#[test]
fn a_bracket_never_costs_formatting_or_words_and_a_long_line_takes_one_pass() {
    let bold = |t: &str| json!({"type": "text", "text": t, "marks": [{"type": "bold"}]});
    let plain = |t: &str| json!({"type": "text", "text": t});
    let br = || json!({"type": "hardBreak"});
    let words = |doc: &Value| -> Vec<(String, bool)> {
        let nodes = doc["content"][0]["content"].as_array().expect("inline nodes");
        nodes
            .iter()
            .filter(|n| n["type"] == "text")
            .map(|n| (n["text"].as_str().unwrap_or("").to_string(), n["marks"][0]["type"] == "bold"))
            .collect()
    };
    for content in [
        vec![bold("a<b"), plain(" and c>d")],
        vec![plain("x<y "), bold("bold"), plain(" z>w")],
        vec![bold("q <a"), br(), plain("b>c")],
        vec![plain("<a href="), br(), plain("\"x\">w")],
        vec![plain("<a title=\"x>y"), br(), plain("z\">w")],
    ] {
        let doc = json!({"type": "doc", "content": [{"type": "paragraph", "content": content}]});
        assert_eq!(words(&read(&doc_to_markdown(&doc))), words(&doc), "{}", doc_to_markdown(&doc));
    }
    let p = json!({"type": "paragraph", "content": [plain("<div here")]});
    let list = json!({"type": "bulletList", "content": [{"type": "listItem", "content": [p]}]});
    let quote = json!({"type": "doc", "content": [{"type": "blockquote", "content": [list]}]});
    assert_eq!(doc_to_markdown(&quote).trim(), "> - &lt;div here");
    let line = format!("x {}", "a<b ".repeat(20_000));
    let started = std::time::Instant::now();
    assert_eq!(written(&line), line.trim_end());
    assert!(started.elapsed().as_secs() < 5, "{:?}", started.elapsed());
}

#[test]
fn a_list_item_holding_words_and_a_picture_is_shown_as_a_list_to_an_agent() {
    let p = |t: &str| json!({"type": "paragraph", "content": [{"type": "text", "text": t}]});
    let empty = json!({"type": "paragraph"});
    let pic = json!({"type": "image", "attrs": {"src": "/x.png", "alt": "a", "href": "https://e.com/p"}});
    let item = |kids: Vec<Value>| json!({"type": "listItem", "content": kids});
    for kids in [
        vec![p("item"), pic.clone()],
        vec![empty.clone(), pic.clone()],
        vec![pic.clone(), p("tail")],
        vec![p("item"), pic.clone(), p("tail")],
    ] {
        let list = json!({"type": "bulletList", "content": [item(kids), item(vec![p("two")])]});
        let page =
            annotated_to_doc(&doc_to_annotated(&json!({"type": "doc", "content": [p("x")]})), None, &mut SeqIds(1))
                .expect("reads");
        let mut doc = page.clone();
        doc["content"] = json!([list]);
        kb_richdoc::ensure_block_ids(&mut doc, &mut SeqIds(100));
        let md = doc_to_annotated(&doc);
        assert!(!md.contains("[embed:") && md.contains("](https://e.com/p)"), "{md}");
        let back = annotated_to_doc(&md, Some(&doc), &mut SeqIds(200)).expect("reads");
        assert_eq!(doc_to_markdown(&back), doc_to_markdown(&doc), "{md}");
    }
}

#[test]
fn an_agent_edit_in_a_list_item_without_a_picture_is_never_taken_for_no_edit() {
    let text = |t: &str| json!({"type": "text", "text": t});
    let code = |t: &str| json!({"type": "text", "text": t, "marks": [{"type": "code"}]});
    let br = || json!({"type": "hardBreak"});
    let page = |inline: Vec<Value>| {
        let p = json!({"type": "paragraph", "attrs": {"blockId": "b-000003"}, "content": inline});
        let item = json!({"type": "listItem", "attrs": {"blockId": "b-000002"}, "content": [p]});
        let list = json!({"type": "bulletList", "attrs": {"blockId": "b-000001"}, "content": [item]});
        json!({"type": "doc", "content": [list]})
    };
    for (old, new) in [
        (vec![text("a"), br()], vec![text("a")]),
        (vec![text("a")], vec![text("a"), br(), br()]),
        (vec![text("run "), code("a ")], vec![text("run "), code("a")]),
    ] {
        let old = page(old);
        let edited = doc_to_annotated(&page(new));
        assert_ne!(edited, doc_to_annotated(&old), "the edit does not show in Markdown");
        let back = annotated_to_doc(&edited, Some(&old), &mut SeqIds(50)).expect("reads");
        assert_eq!(doc_to_annotated(&back), edited);
    }
}

/// A comment typed over in the editor comes back with a hard break where its new line was.
#[test]
fn a_comment_split_by_a_hard_break_stays_a_comment() {
    let doc = |second: &str| {
        serde_json::json!({"type": "doc", "content": [{"type": "paragraph", "content": [
            {"type": "text", "text": "alpha <!-- one"}, {"type": "hardBreak"}, {"type": "text", "text": second}]}]})
    };
    assert_eq!(doc_to_markdown(&doc("two --> beta")).trim(), "alpha <!-- one\ntwo --> beta");
    // a later line that would start a list leaves the text as it was written before
    assert!(doc_to_markdown(&doc("- two --> beta")).contains("&lt;!--"));
}

#[test]
fn a_picture_standing_between_the_words_of_a_table_cell_is_written() {
    let para = |t: &str| json!({"type": "paragraph", "content": [{"type": "text", "text": t}]});
    let picture = json!({"type": "image", "attrs": {"src": "/uploads/a.png", "alt": "p"}});
    let cell = |content: Value| json!({"type": "tableCell", "content": content});
    let doc = json!({"type": "doc", "content": [{"type": "table", "content": [
        {"type": "tableRow", "content": [cell(json!([para("before"), picture, para("after")]))]}
    ]}]});
    let md = doc_to_markdown(&doc);
    assert!(md.contains("before<br>![p](/uploads/a.png)<br>after"), "{md}");
}
