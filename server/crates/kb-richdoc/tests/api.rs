//! The public functions of `kb-richdoc` outside the fixtures: the schema table, block ids, validation, the top-level
//! blocks and the annotated flavour's errors and inline syntax.

use std::collections::HashSet;
use std::path::Path;

use kb_richdoc::schema::{MARK_ORDER, schema};
use kb_richdoc::{
    FORMAT_VERSION, IdSource, RandomIds, RichDocError, SeqIds, annotated_to_doc, doc_to_annotated, doc_to_markdown,
    doc_to_text, ensure_block_ids, is_block_id, markdown_to_doc, top_level_blocks, validate,
};
use serde_json::{Value, json};

fn schema_file() -> Value {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../contract/richdoc/schema.json");
    serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
}

/// The embedded table is schema.json: every node, attribute, default and mark, in both directions.
#[test]
fn schema_table_agrees_with_schema_json() {
    let file = schema_file();
    let s = schema();
    assert_eq!(file["formatVersion"].as_u64(), Some(s.format_version));
    assert_eq!(u64::from(FORMAT_VERSION), s.format_version);
    let nodes = file["nodes"].as_object().unwrap();
    assert_eq!(nodes.len(), s.nodes.len());
    for (name, spec) in nodes {
        let table = s.nodes.get(name).unwrap_or_else(|| panic!("node {name} missing"));
        assert_eq!(spec.get("content").and_then(Value::as_str), table.content.as_deref(), "{name} content");
        let attrs = match &spec["attrs"] {
            Value::String(other) => nodes[other.trim_start_matches("same as ").trim()]["attrs"].clone(),
            a => a.clone(),
        };
        let attrs = attrs.as_object().cloned().unwrap_or_default();
        assert_eq!(attrs.len(), table.attrs.len(), "{name} attrs");
        for (k, a) in &attrs {
            let t = table.attrs.get(k).unwrap_or_else(|| panic!("{name}.{k} missing"));
            assert_eq!(a.get("default").cloned().unwrap_or(Value::Null), t.default, "{name}.{k} default");
        }
    }
    let marks = file["marks"].as_object().unwrap();
    let names: Vec<&str> = marks.keys().map(String::as_str).collect();
    assert_eq!(names, MARK_ORDER, "the canonical mark order is schema.json's");
    for (name, spec) in marks {
        let table = s.marks.get(name).unwrap();
        let attrs = spec.get("attrs").and_then(Value::as_object).cloned().unwrap_or_default();
        assert_eq!(attrs.len(), table.len(), "{name} attrs");
    }
    // the inline nodes (no block id) are the schema's inline group
    let inline: HashSet<&str> = nodes
        .iter()
        .filter(|(_, v)| {
            v.get("group").and_then(Value::as_str).is_some_and(|g| g.split_whitespace().any(|x| x == "inline"))
        })
        .map(|(k, _)| k.as_str())
        .collect();
    let crate_inline: HashSet<&str> = kb_richdoc::schema::INLINE_NODES.iter().copied().collect();
    assert_eq!(inline, crate_inline);
    for n in nodes.keys() {
        assert_eq!(kb_richdoc::carries_block_id(n), n != "doc" && !inline.contains(n.as_str()), "{n}");
    }
}

/// A page holding one node of every block type (and every inline node and mark) writes without panicking.
#[test]
fn every_node_type_writes() {
    let s = schema();
    for (name, spec) in &s.nodes {
        if name == "doc" || spec.groups.iter().any(|g| g == "inline") {
            continue;
        }
        let node = match name.as_str() {
            "listItem" | "taskItem" | "column" | "tableRow" | "tableCell" | "tableHeader" => continue,
            _ => json!({"type": name, "attrs": {"blockId": "b-000001"}}),
        };
        let doc = json!({"type": "doc", "content": [node]});
        let _ = doc_to_markdown(&doc);
        let _ = doc_to_text(&doc);
        let _ = doc_to_annotated(&doc);
    }
    let marks: Vec<Value> = MARK_ORDER.iter().map(|m| json!({"type": m})).collect();
    let doc = json!({"type": "doc", "content": [{"type": "paragraph", "content": [
        {"type": "text", "text": "all", "marks": marks},
        {"type": "hardBreak"}, {"type": "docRef", "attrs": {"page": "P"}},
        {"type": "ticketRef", "attrs": {"key": "KAN-1"}}, {"type": "mathInline", "attrs": {"latex": "x"}}
    ]}]});
    assert!(!doc_to_markdown(&doc).is_empty());
}

#[test]
fn seq_ids_count_in_hex_and_random_ids_have_the_format() {
    let mut s = SeqIds(1);
    assert_eq!(s.next_id(), "b-000001");
    let mut s = SeqIds(9);
    assert_eq!(s.next_id(), "b-000009");
    assert_eq!(s.next_id(), "b-00000a");
    let mut r = RandomIds;
    let ids: HashSet<String> = (0..200).map(|_| r.next_id()).collect();
    assert!(ids.iter().all(|i| is_block_id(i)));
    assert!(ids.len() > 190, "random ids repeat too often");
    assert!(is_block_id("b-3f2a9c"));
    for bad in ["b-3F2A9C", "b-3f2a9", "b-3f2a9c0", "x-3f2a9c", "b_3f2a9c", ""] {
        assert!(!is_block_id(bad), "{bad}");
    }
}

#[test]
fn ensure_block_ids_fills_fixes_and_keeps() {
    let mut doc = json!({"type": "doc", "content": [
        {"type": "paragraph", "attrs": {"blockId": "b-00000a"}},
        {"type": "paragraph"},
        {"type": "paragraph", "attrs": {"blockId": "nope"}},
        {"type": "paragraph", "attrs": {"blockId": "b-00000a"}},
        {"type": "bulletList", "content": [{"type": "listItem", "content": [{"type": "paragraph",
            "content": [{"type": "text", "text": "x"}, {"type": "hardBreak"}]}]}]}
    ]});
    assert!(ensure_block_ids(&mut doc, &mut SeqIds(10)));
    let ids: Vec<&str> = top_level_blocks(&doc).iter().map(|b| b["attrs"]["blockId"].as_str().unwrap()).collect();
    // the first holder of b-00000a keeps it; SeqIds(10) would give b-00000a, which is taken, so b-00000b comes next
    assert_eq!(ids, ["b-00000a", "b-00000b", "b-00000c", "b-00000d", "b-00000e"]);
    let li = &doc["content"][4]["content"][0];
    assert!(is_block_id(li["attrs"]["blockId"].as_str().unwrap()));
    assert!(li["content"][0]["content"][0].get("attrs").is_none(), "text carries no id");
    assert!(li["content"][0]["content"][1].get("attrs").is_none(), "hard break carries no id");
    let before = doc.clone();
    assert!(!ensure_block_ids(&mut doc, &mut SeqIds(1)), "nothing to change");
    assert_eq!(doc, before);
}

#[test]
fn top_level_blocks_read_columns_in_order() {
    let doc = json!({"type": "doc", "content": [
        {"type": "paragraph", "attrs": {"blockId": "b-000001"}},
        {"type": "columns", "attrs": {"blockId": "b-000002"}, "content": [
            {"type": "column", "attrs": {"blockId": "b-000003"}, "content": [{"type": "paragraph", "attrs": {"blockId": "b-000004"}}]},
            {"type": "column", "attrs": {"blockId": "b-000005"}, "content": [{"type": "paragraph", "attrs": {"blockId": "b-000006"}}, {"type": "paragraph", "attrs": {"blockId": "b-000007"}}]}
        ]},
        {"type": "paragraph", "attrs": {"blockId": "b-000008"}}
    ]});
    let ids: Vec<&str> = top_level_blocks(&doc).iter().map(|b| b["attrs"]["blockId"].as_str().unwrap()).collect();
    assert_eq!(ids, ["b-000001", "b-000002", "b-000004", "b-000006", "b-000007", "b-000008"]);
}

fn invalid(doc: Value) -> String {
    match validate(&doc) {
        Err(RichDocError::Invalid(m)) => m,
        other => panic!("expected Invalid, got {other:?} for {doc}"),
    }
}

#[test]
fn columns_hold_two_to_six_columns() {
    let cols = |n: usize| {
        let col = json!({"type": "column", "content": [{"type": "paragraph"}]});
        json!({"type": "doc", "content": [{"type": "columns", "content": vec![col; n]}]})
    };
    for n in 2..=6 {
        assert!(validate(&cols(n)).is_ok(), "{n} columns");
    }
    assert!(matches!(validate(&cols(7)), Err(RichDocError::Invalid(m)) if m.contains("column{2,6}")));
}

#[test]
fn validate_accepts_pages_and_names_the_first_problem() {
    let ok = markdown_to_doc("# T\n\n- a\n- [ ] b\n\n| x |\n|---|\n| y |\n\n> [!INFO]\n> z", &mut SeqIds(1));
    validate(&ok).unwrap();
    let p = |c: Value| json!({"type": "doc", "content": [c]});
    assert!(invalid(json!({"type": "paragraph"})).contains("not a doc"));
    assert!(invalid(json!({"type": "doc", "content": []})).contains("content"));
    assert!(invalid(p(json!({"type": "nope"}))).contains("nope"));
    assert!(
        invalid(json!({"type": "doc", "content": [{"type": "blockquote", "content": [{"type": "nope"}]}]}))
            .contains("nope")
    );
    assert!(invalid(p(json!({"type": "paragraph", "attrs": {"colour": "red"}}))).contains("unknown attribute colour"));
    assert!(invalid(p(json!({"type": "paragraph", "attrs": {"indent": 9}}))).contains("indent"));
    assert!(invalid(p(json!({"type": "paragraph", "attrs": {"textAlign": "middle"}}))).contains("textAlign"));
    assert!(invalid(p(json!({"type": "heading", "attrs": {"level": 7}}))).contains("level"));
    assert!(invalid(p(json!({"type": "listItem"}))).contains("not allowed"));
    assert!(invalid(p(json!({"type": "horizontalRule", "content": [{"type": "paragraph"}]}))).contains("leaf"));
    assert!(invalid(p(json!({"type": "paragraph", "content": [{"type": "text", "text": ""}]}))).contains("empty text"));
    assert!(
        invalid(p(
            json!({"type": "paragraph", "content": [{"type": "text", "text": "a", "marks": [{"type": "blink"}]}]})
        ))
        .contains("unknown mark")
    );
    assert!(
        invalid(p(json!({"type": "paragraph", "content": [{"type": "text", "text": "a",
        "marks": [{"type": "textStyle", "attrs": {"fontFamily": "comic"}}]}]})))
        .contains("fontFamily")
    );
    assert!(
        invalid(p(json!({"type": "columns", "content": [{"type": "column", "content": [{"type": "paragraph"}]}]})))
            .contains("column{2,6}")
    );
    assert!(invalid(p(json!({"type": "codeBlock", "content": [{"type": "hardBreak"}]}))).contains("hardBreak"));
    // too deep
    let mut deep = json!({"type": "paragraph"});
    for _ in 0..200 {
        deep = json!({"type": "blockquote", "content": [deep]});
    }
    assert!(invalid(p(deep)).contains("deeper"));
}

#[test]
fn markdown_reads_with_a_trailing_paragraph() {
    let doc = markdown_to_doc("# Title", &mut SeqIds(1));
    assert_eq!(
        doc,
        json!({"type": "doc", "content": [
            {"type": "heading", "attrs": {"blockId": "b-000001"}, "content": [{"type": "text", "text": "Title"}]},
            {"type": "paragraph", "attrs": {"blockId": "b-000002"}}
        ]})
    );
    assert_eq!(doc_to_markdown(&doc), "# Title\n");
    assert_eq!(doc_to_text(&doc), "Title");
    let empty = markdown_to_doc("", &mut SeqIds(1));
    assert_eq!(empty, json!({"type": "doc", "content": [{"type": "paragraph", "attrs": {"blockId": "b-000001"}}]}));
    assert_eq!(doc_to_markdown(&empty), "");
}

fn syntax(md: &str, existing: Option<&Value>) -> String {
    match annotated_to_doc(md, existing, &mut SeqIds(1)) {
        Err(RichDocError::Syntax(m)) => m,
        other => panic!("expected Syntax for {md:?}, got {other:?}"),
    }
}

#[test]
fn annotated_reads_markers_spans_and_page_reference_ids() {
    let md = "<!-- #b-00abcd align=center indent=2 -->\n[Big]{.underline color=teal size=24} and [up]{.sup}, ==plain==, [pink]{highlight=pink}.\n\n<!-- -->\n\n<!-- dropcap=3 -->\nNo id yet.\n\nNo marker either: [[Spec#Fields]]{page-id=pg_9 target=b-00ab12}\n\n<!-- #b-00abce codeBlock file=\"src/a b.rs\" numbers=true -->\n```rs\nfn main() {}\n```";
    let doc = annotated_to_doc(md, None, &mut SeqIds(1)).unwrap();
    validate(&doc).unwrap();
    let c = doc["content"].as_array().unwrap();
    assert_eq!(c[0]["attrs"], json!({"blockId": "b-00abcd", "indent": 2, "textAlign": "center"}));
    assert_eq!(
        c[0]["content"][0],
        json!({"type": "text", "marks": [{"type": "underline"}, {"type": "textStyle", "attrs": {"color": "teal", "fontSize": 24}}], "text": "Big"})
    );
    assert_eq!(c[0]["content"][2]["marks"], json!([{"type": "superscript"}]));
    assert_eq!(c[0]["content"][4]["marks"], json!([{"type": "highlight"}]));
    assert_eq!(c[0]["content"][6]["marks"], json!([{"type": "highlight", "attrs": {"color": "pink"}}]));
    // a plain comment is a block of its own (as in plain Markdown): an empty paragraph
    assert_eq!(c[1]["type"], "paragraph");
    assert_eq!(c[2]["attrs"]["dropCap"], 3);
    assert!(is_block_id(c[2]["attrs"]["blockId"].as_str().unwrap()), "a marker without id gets one");
    assert_eq!(
        c[3]["content"][1]["attrs"],
        json!({"page": "Spec", "pageId": "pg_9", "section": "Fields", "targetBlockId": "b-00ab12"})
    );
    assert_eq!(
        c[4]["attrs"],
        json!({"blockId": "b-00abce", "filename": "src/a b.rs", "language": "rs", "lineNumbers": true})
    );
    // and writes them back the same way
    let again = annotated_to_doc(&doc_to_annotated(&doc), Some(&doc), &mut SeqIds(0xe00000)).unwrap();
    assert_eq!(again, doc);
}

#[test]
fn annotated_errors() {
    assert!(syntax("<!-- #b-12 -->\nx", None).contains("not a block id"));
    assert!(syntax("<!-- #b-000001 colour=red -->\nx", None).contains("no attribute colour"));
    assert!(syntax("<!-- #b-000001 indent=lots -->\nx", None).contains("indent=lots"));
    assert!(syntax("<!-- #b-000001 indent=9 -->\nx", None).contains("indent=9"));
    assert!(syntax("<!-- #b-000001 gizmo -->\nx", None).contains("unknown block type gizmo"));
    assert!(syntax("<!-- #b-000001 title=\"open -->\nx", None).contains("not closed"));
    assert!(syntax("<!-- column -->\nx", None).contains("outside"));
    assert!(syntax("<!-- /columns -->", None).contains("without"));
    assert!(syntax("[x]{.blink}", None).contains("blink"));
    assert!(syntax("[x]{font=comic}", None).contains("comic"));
    assert!(syntax("[x]{size=big}", None).contains("size"));
    // a placeholder needs its block in the page
    match annotated_to_doc("<!-- #b-000009 video -->\n[embed: video · Demo]", None, &mut SeqIds(1)) {
        Err(RichDocError::NoBlock(id)) => assert_eq!(id, "b-000009"),
        other => panic!("{other:?}"),
    }
    // a video has no Markdown form
    match annotated_to_doc("<!-- #b-000009 video -->\nSome text", None, &mut SeqIds(1)) {
        Err(RichDocError::Placeholder(_)) => {}
        other => panic!("{other:?}"),
    }
    // markers inside fenced code are code; prose comments are not markers
    let doc = annotated_to_doc("```\n<!-- #b-zz -->\n```\n\n<!-- just a note -->", None, &mut SeqIds(1)).unwrap();
    assert_eq!(doc["content"][0]["content"][0]["text"], "<!-- #b-zz -->");
}

#[test]
fn annotated_keeps_placeholders_and_unchanged_blocks() {
    let page = json!({"type": "doc", "content": [
        {"type": "video", "attrs": {"blockId": "b-000001", "src": "/v.mp4", "title": "Demo", "loop": true}},
        {"type": "paragraph", "attrs": {"blockId": "b-000002"}, "content": [
            {"type": "text", "text": "word", "marks": [{"type": "bold"}]},
            {"type": "text", "text": " ", "marks": [{"type": "bold"}, {"type": "italic"}]},
            {"type": "text", "text": "next"}]}
    ]});
    let md = doc_to_annotated(&page);
    assert!(md.starts_with("<!-- #b-000001 video -->\n[embed: video · Demo]"), "{md}");
    assert_eq!(annotated_to_doc(&md, Some(&page), &mut SeqIds(9)).unwrap(), page);
    // the marked space cannot be written, but the unchanged block keeps it
    assert!(md.contains("**word** next"), "{md}");
    // an edited block takes the edit
    let edited = md.replace("**word** next", "**word** later");
    let doc = annotated_to_doc(&edited, Some(&page), &mut SeqIds(9)).unwrap();
    assert_eq!(doc["content"][1]["content"][1]["text"], " later");
    assert_eq!(doc["content"][0], page["content"][0]);
}

/// An HTML embed showing a site (`src`) is its marker alone, read and written; what follows it is the next block.
#[test]
fn annotated_html_embed_with_src() {
    let md = "<!-- htmlEmbed src=\"/docs/sites/ab12cd34ef56/index.html\" title=\"Globe\" height=600 -->\nText right under it.\n\n<!-- htmlEmbed src=/docs/sites/ab12cd34ef56/b.html -->\n```html\n<p>a code block, not the embed's page</p>\n```\n\n<!-- htmlEmbed -->\n```html\n<p>inline</p>\n```";
    let doc = annotated_to_doc(md, None, &mut SeqIds(1)).unwrap();
    validate(&doc).unwrap();
    let c = doc["content"].as_array().unwrap();
    assert_eq!(c.len(), 5, "{doc:#}");
    assert_eq!(
        c[0]["attrs"],
        json!({"blockId": "b-000001", "height": 600, "src": "/docs/sites/ab12cd34ef56/index.html", "title": "Globe"})
    );
    assert_eq!(c[1]["type"], "paragraph");
    assert_eq!(c[2]["attrs"]["src"], "/docs/sites/ab12cd34ef56/b.html");
    assert!(c[2]["attrs"].get("html").is_none());
    assert_eq!(c[3]["type"], "codeBlock");
    assert_eq!(c[4]["attrs"]["html"], "<p>inline</p>");
    assert!(c[4]["attrs"].get("src").is_none());
    // written: the marker line only for a site, the placeholder for inline HTML; plain Markdown has placeholders
    let written = doc_to_annotated(&doc);
    assert!(
        written.starts_with(
            "<!-- #b-000001 htmlEmbed height=600 src=/docs/sites/ab12cd34ef56/index.html title=Globe -->\n\n<!-- #b-"
        ),
        "{written}"
    );
    assert!(written.contains("htmlEmbed -->\n[embed: HTML embed]"), "{written}");
    assert!(doc_to_markdown(&doc).starts_with("[embed: HTML embed · Globe]\n\nText right under it."));
    assert_eq!(annotated_to_doc(&written, Some(&doc), &mut SeqIds(0xe00000)).unwrap(), doc);
    // a page's inline embed given a site keeps its inline HTML; `src=null` takes the site off again
    let site = "<!-- #b-000005 htmlEmbed src=/docs/sites/ab12cd34ef56/index.html -->";
    let moved = annotated_to_doc(site, Some(&doc), &mut SeqIds(9)).unwrap();
    assert_eq!(
        moved["content"][0]["attrs"],
        json!({"blockId": "b-000005", "html": "<p>inline</p>", "src": "/docs/sites/ab12cd34ef56/index.html"})
    );
    let back =
        annotated_to_doc("<!-- #b-000005 htmlEmbed src=null -->\n[embed: HTML embed]", Some(&moved), &mut SeqIds(9))
            .unwrap();
    assert_eq!(back["content"][0]["attrs"], json!({"blockId": "b-000005", "html": "<p>inline</p>"}));
}

#[test]
fn comments_somebody_wrote_are_kept_as_written() {
    let md = "Type <!-- column --> to start and <!-- /block --> to end.\n\nPrice <!-- check_me *now* & <b> --> is final.\n\n<!-- column -->\n\n<!-- keep me -->\n\n<!--\ntwo lines\n-->\n\n- item <!-- a -->\n\n| h |\n| --- |\n| c <!-- cell --> |\n\n<!-- n --> then **bold**\n\n`<!-- code -->` and `&lt;!-- x -->`\n\ntail";
    let doc = markdown_to_doc(md, &mut SeqIds(1));
    let out = doc_to_markdown(&doc);
    for kept in [
        "Type <!-- column --> to start and <!-- /block --> to end.",
        "Price <!-- check_me *now* & <b> --> is final.",
        "\n\n<!-- column -->\n\n",
        "\n\n<!-- keep me -->\n\n",
        "<!--\ntwo lines\n-->",
        "- item <!-- a -->",
        "| c <!-- cell --> |",
        "<!-- n --> then **bold**",
        "`<!-- code -->` and `&lt;!-- x -->`",
    ] {
        assert!(out.contains(kept), "{kept:?} in {out:?}");
    }
    assert_eq!(doc_to_markdown(&markdown_to_doc(&out, &mut SeqIds(1))), out, "a second trip changes nothing");
    // two lists that follow each other are still told apart by the empty comment, which is not text
    let two = doc_to_markdown(&markdown_to_doc("- a\n\n<!-- -->\n\n- b", &mut SeqIds(1)));
    assert!(!two.contains("&lt;"), "{two}");
}

#[test]
fn the_annotated_view_keeps_a_comment_readable_without_turning_it_into_a_marker() {
    let doc = markdown_to_doc(
        "Type <!-- column --> now <!-- n_1 -->.\n\n<!-- column -->\n\n<!-- keep me -->",
        &mut SeqIds(1),
    );
    let view = doc_to_annotated(&doc);
    assert!(view.contains("Type <!-- column --> now <!-- n_1 -->."), "{view}");
    assert!(view.contains("\\<!-- column -->"), "alone on its line it would be a marker: {view}");
    assert!(view.contains("\n<!-- keep me -->"), "{view}");
    let back = annotated_to_doc(&view, Some(&doc), &mut SeqIds(9)).unwrap();
    assert_eq!(doc_to_markdown(&back), doc_to_markdown(&doc));
}

#[test]
fn code_under_a_number_with_nothing_but_a_space_after_it_is_kept() {
    let doc = markdown_to_doc("1. \n   ```\n   code\n   ```\n2. c", &mut SeqIds(1));
    assert!(doc_to_markdown(&doc).contains("code\n"));
    validate(&doc).unwrap();
}

#[test]
fn a_numbered_list_marked_reads_short_loses_no_code() {
    for md in [
        "text\n1. \n   ```\n   c0\n   ```",
        "1.  ~~~\n   c0\n   ~~~\n- c1",
        "text\n1) [ ] a\n> 1. 1. b\n2) d\n\n   ```\n   c0\n   ```",
        "text\n1.\n   ```\n   c0\n   ```\n\nend",
    ] {
        let doc = markdown_to_doc(md, &mut SeqIds(1));
        assert!(doc_to_markdown(&doc).contains("c0"), "{md:?}");
    }
}

#[test]
fn a_comment_left_open_takes_nothing_with_it() {
    for md in
        ["<!--\nK1\n\nK2", "- <!--\n- K1\n\nK2", "> <!--\n> K1\n\nK2", "<!--\r\nK1\r\n\r\nK2", "K0\n<!--\n\nK1 K2"]
    {
        let doc = markdown_to_doc(md, &mut SeqIds(1));
        let written = doc_to_markdown(&doc);
        assert!(written.contains("K1") && written.contains("K2"), "{md:?} {written:?}");
        validate(&doc).unwrap();
    }
    // a list in a list item after it keeps its code
    let doc = markdown_to_doc("<!--\n\n- a\n\n      ```\n      c0\n      ```", &mut SeqIds(1));
    assert!(doc_to_markdown(&doc).contains("c0"));
}

#[test]
fn code_under_an_empty_bullet_or_set_in_by_a_space_is_kept() {
    for md in [
        "- \n  ```\n  c0\n  ```",
        "* \n  ~~~\n  c0\n  ~~~",
        "+ \n\n  ```\n  c0\n  ```",
        "- \r\n  ```\r\n  c0\r\n  ```",
        "- a\n- \n  ```\n  c0\n  ```\n- b",
        "1. x\n\n- \n\n  ```\n  c0\n  ```",
    ] {
        let doc = markdown_to_doc(md, &mut SeqIds(1));
        validate(&doc).unwrap();
        assert!(doc_to_markdown(&doc).contains("c0"), "{md:?}");
    }
}

#[test]
fn a_bulleted_item_that_starts_with_a_block_can_be_saved_and_reads_back() {
    for md in [
        "- ```\n  c0\n  ```\n- d",
        "* # c0",
        "- ## c0\n  more",
        "- > c0",
        "- - c0",
        "- |c0|b|\n  |-|-|\n  |1|2|",
        "- top\n  - ```\n    c0\n    ```",
        "1. [ ] ```\n   c0\n   ```",
    ] {
        let doc = markdown_to_doc(md, &mut SeqIds(1));
        validate(&doc).unwrap_or_else(|e| panic!("{md:?} {e}"));
        let written = doc_to_markdown(&doc);
        assert!(written.contains("c0"), "{md:?} {written:?}");
        assert_eq!(doc_to_markdown(&markdown_to_doc(&written, &mut SeqIds(1))), written, "{md:?}");
    }
}

/// The same page, block for block, as `ui/src/richdoc/bulletBlocks.test.ts` expects of the browser's reader.
#[test]
fn a_page_with_a_comment_left_open_reads_block_for_block() {
    let md = "Before.\n\n<!--\nAfter.\n\n# Head\n\n- <!--\n- more\n\n> <!--\n> quoted\n\nWith <!-- in a line.";
    let doc = markdown_to_doc(md, &mut SeqIds(1));
    let blocks: Vec<_> = top_level_blocks(&doc)
        .iter()
        .map(|b| format!("{} {}", b["type"], doc_to_text(&json!({"type": "doc", "content": [b]}))))
        .collect();
    assert_eq!(
        blocks,
        [
            "\"paragraph\" Before.",
            "\"paragraph\" <!--\nAfter.",
            "\"heading\" Head",
            "\"bulletList\" - <!--\n- more",
            "\"blockquote\" <!--\nquoted",
            "\"paragraph\" With <!-- in a line.",
        ]
    );
}

#[test]
fn blocks_under_bullets_read_back_from_what_is_written() {
    for md in [
        "- - ```\n    c1\n    # c2\n    ```\n\nEND",
        "- > ```\n  > c1\n  > ```\n\nEND",
        "- - n\n    ```\n    c1\n    ```",
        "- ## H\n  ```\n  c1\n  ```",
        "- \n  ```\n  c1\n  ```\n\n```\n&lt;b&gt;\n|x|y|\n\n\nend\n```",
    ] {
        let doc = markdown_to_doc(md, &mut SeqIds(1));
        validate(&doc).unwrap();
        let back = markdown_to_doc(&doc_to_markdown(&doc), &mut SeqIds(1));
        assert_eq!(back, doc, "{md:?}");
    }
}

#[test]
fn a_dash_in_code_that_nothing_closes_stays_a_dash() {
    let doc = markdown_to_doc("- a\n  ```js\n  x\n  -\n  ```js\n  y", &mut SeqIds(1));
    let written = doc_to_markdown(&doc);
    assert!(!written.contains('*') && written.contains("x\n"), "{written:?}");
}

#[test]
fn an_empty_quote_gives_a_page_that_can_be_saved() {
    for md in ["> ", ">", "a\n\n> \n\nb", "- > \n", "> > ", "> <!-- open\n\n> "] {
        let doc = markdown_to_doc(md, &mut SeqIds(1));
        validate(&doc).unwrap_or_else(|e| panic!("{md:?}: {e:?}"));
        assert_eq!(markdown_to_doc(&doc_to_markdown(&doc), &mut SeqIds(1)), doc, "{md:?}");
    }
}

/// A linked picture keeps its address (gh-390): Markdown's link mark goes onto words only.
#[test]
fn a_linked_picture_keeps_its_address() {
    let md = "[![a](/uploads/b.png)](https://x.io)\n\nsee [![a](/uploads/b.png)](https://x.io) now\n";
    let written = doc_to_markdown(&markdown_to_doc(md, &mut SeqIds(1)));
    assert_eq!(written.matches("![a](/uploads/b.png)").count(), 2, "{written}");
    assert_eq!(written.matches("(https://x.io)").count(), 2, "{written}");

    let words = doc_to_markdown(&markdown_to_doc("[see ![a](/uploads/b.png)](https://x.io)", &mut SeqIds(1)));
    // the words keep their link and the picture keeps it too; the address is never added as words
    assert_eq!(words.trim(), "[see](https://x.io) [![a](/uploads/b.png)](https://x.io)", "{words}");
}

/// A typed `\$` or `\==` stays text (gh-390): the signs are not taken for a formula or a highlight.
#[test]
fn typed_signs_after_a_backslash_read_back_as_typed() {
    for typed in [
        r"a \$x$ b",
        r"a \$x\$ b",
        r"a \$$x$$ b",
        r"\$a$ and $b$",
        r"\$x$y$",
        r"\==h== i",
        r"\====h== i",
        r"costs \$5 and $6",
        r"\$==a | b \$ | \==",
        r"| w == $x\==\$ | \==",
    ] {
        let doc =
            json!({"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": typed}]}]});
        let back = markdown_to_doc(&doc_to_markdown(&doc), &mut SeqIds(1));
        assert_eq!(back["content"][0]["content"], doc["content"][0]["content"], "{typed}");
    }
    // the signs reach over formatting, so the whole block is kept; a web address and code stay as they are
    let block = json!([
        {"type": "text", "text": r"a \$x "},
        {"type": "text", "text": "y", "marks": [{"type": "bold"}]},
        {"type": "text", "text": " z$ https://x.io/?c=$d "},
        {"type": "text", "text": r"echo \$HOME", "marks": [{"type": "code"}]},
    ]);
    let doc = json!({"type": "doc", "content": [{"type": "paragraph", "content": block}]});
    assert_eq!(doc_to_markdown(&doc), r"a \\\$x **y** z\$ https://x.io/?c=$d `echo \$HOME`");
    // a block with no sign typed after a backslash is written as before
    let doc = json!({"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": r"costs $5, a == b, C:\ x"}]}]});
    assert_eq!(doc_to_markdown(&doc), r"costs $5, a == b, C:\\ x");
}

#[test]
fn comments_on_one_line_stay_where_they_are() {
    let md = "<!-- x --> w <!-- y --> z\nnext line";
    let written = doc_to_markdown(&markdown_to_doc(md, &mut SeqIds(1)));
    assert_eq!(written, "<!-- x --> w <!-- y --> z\n\nnext line");
}
