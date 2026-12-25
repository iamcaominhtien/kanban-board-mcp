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
    for text in ["a < b", "x<5", "<-", "x<y", "if x<y then, a>b", "nhỏ hơn <5, 価格<100", "a </ b", "n<m"] {
        assert_eq!(written(text), text);
        assert_eq!(read(text)["content"][0]["content"][0]["text"], text);
    }
    for text in [
        "List<String> ok",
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
