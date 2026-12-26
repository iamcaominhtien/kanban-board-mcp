//! Markdown that once lost or broke words: the cases shared with the UI (`text-kept.json`), three saves each.

use kb_richdoc::{SeqIds, doc_to_markdown, markdown_to_doc};
use serde_json::Value;

fn again(md: &str) -> String {
    doc_to_markdown(&markdown_to_doc(md, &mut SeqIds(0))).trim_end_matches('\n').to_string()
}

#[test]
fn words_are_kept_through_saves() {
    let cases: Value = serde_json::from_str(include_str!("../../../contract/richdoc/text-kept.json")).unwrap();
    for case in cases.as_array().unwrap() {
        let (name, out) = (case["name"].as_str().unwrap(), case["out"].as_str().unwrap());
        let first = again(case["in"].as_str().unwrap());
        assert_eq!(first, out, "{name}");
        assert_eq!(again(&first), out, "{name}: second save");
        assert_eq!(again(&again(&first)), out, "{name}: third save");
    }
}
