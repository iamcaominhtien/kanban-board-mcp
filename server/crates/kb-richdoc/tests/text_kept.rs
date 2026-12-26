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

#[test]
fn words_written_against_marks_are_kept() {
    let cases: [&[&[&str]]; 4] = [
        // a highlight ending in `=` right before words that start with one
        &[&["a=", "highlight"], &["=b"]],
        // the same with italic running over both, and ending in the highlight
        &[&["t ", "highlight"], &["a=", "italic", "highlight"], &["=b", "italic"]],
        &[&["a=", "italic", "highlight"], &["=b"]],
        // italic on part of inline code
        &[&["ab", "code"], &["cd", "italic", "code"]],
    ];
    for runs in cases {
        let content: Vec<Value> = runs
            .iter()
            .map(|run| {
                let marks: Vec<Value> = run[1..].iter().map(|t| serde_json::json!({ "type": t })).collect();
                serde_json::json!({ "type": "text", "text": run[0], "marks": marks })
            })
            .collect();
        let doc = serde_json::json!({ "type": "doc", "content": [{ "type": "paragraph", "content": content }] });
        let md = doc_to_markdown(&doc);
        let read = markdown_to_doc(&md, &mut SeqIds(0));
        let words: String =
            read["content"][0]["content"].as_array().into_iter().flatten().filter_map(|n| n["text"].as_str()).collect();
        let typed: String = runs.iter().map(|run| run[0]).collect();
        assert_eq!(words, typed, "{md:?}");
    }
}
