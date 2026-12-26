//! A picture beside text in a table cell gains no line break: the written side is the fixture
//! `json/table-pictures.json`, shared with `ui/src/richdoc/pictureCell.test.ts`.

use kb_richdoc::{SeqIds, annotated_to_doc, doc_to_annotated, doc_to_markdown};
use serde_json::{Value, json};

/// A one-row table with `cell` as the blocks of its only (header) cell, as the editor holds a page.
fn page(cell: Value) -> Value {
    let header = json!({"type": "tableHeader", "attrs": {"blockId": "b-000010"}, "content": cell});
    let row = json!({"type": "tableRow", "attrs": {"blockId": "b-000011"}, "content": [header]});
    let table = json!({"type": "table", "attrs": {"blockId": "b-000012"}, "content": [row]});
    json!({"type": "doc", "content": [table]})
}

fn words(id: &str, content: Value) -> Value {
    json!({"type": "paragraph", "attrs": {"blockId": id}, "content": content})
}

fn picture() -> Value {
    json!({"type": "image", "attrs": {"blockId": "b-000002", "alt": "a", "src": "/uploads/a.png"}})
}

#[test]
fn the_annotated_view_shows_a_published_picture_cell_and_reads_it_back_unchanged() {
    let text = |t: &str| json!({"type": "text", "text": t});
    let br = json!({"type": "hardBreak"});
    for cell in [
        json!([words("b-000001", json!([text("before")])), picture(), words("b-000003", json!([text("after")]))]),
        json!([
            words("b-000001", json!([text("before"), br])),
            picture(),
            words("b-000003", json!([br, text("after")]))
        ]),
        json!([picture(), words("b-000003", json!([text("after")]))]),
    ] {
        let doc = page(cell);
        let md = doc_to_annotated(&doc);
        assert!(!md.contains("[embed:"), "{md}");
        let same = annotated_to_doc(&md, Some(&doc), &mut SeqIds(50)).expect("reads");
        assert_eq!(same["content"][0], doc["content"][0], "{md}");
    }
}

#[test]
fn a_break_typed_beside_a_picture_in_the_annotated_view_is_an_edit() {
    let doc = page(json!([words("b-000001", json!([{"type": "text", "text": "before"}])), picture()]));
    let md = doc_to_annotated(&doc);
    let edited = md.replace("before !", "before<br>!");
    assert_ne!(edited, md, "{md}");
    let changed = annotated_to_doc(&edited, Some(&doc), &mut SeqIds(50)).expect("reads");
    assert!(doc_to_markdown(&changed).contains("before<br>![a](/uploads/a.png)"));
}
