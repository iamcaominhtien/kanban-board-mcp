//! A link or picture address holding a space keeps its `<…>` form, the same as the editor's writer
//! (`ui/src/richdoc/spacedAddress.test.ts`), so writing a page does not turn it into words.

use kb_richdoc::{SeqIds, doc_to_markdown, markdown_to_doc};
use serde_json::json;

#[test]
fn an_address_with_a_space_is_written_back_as_it_was_read() {
    for md in
        ["[t](<a b.md>)", "[t](<a b.md> \"title\")", "![p](</uploads/a b.png>)", "![p](</uploads/a (1).png> \"title\")"]
    {
        let doc = markdown_to_doc(md, &mut SeqIds(1));
        assert_eq!(doc_to_markdown(&doc).trim(), md);
    }
}

#[test]
fn an_address_the_brackets_cannot_hold_is_written_as_it_is() {
    for href in ["a b<c", "a b>c", "a b\\"] {
        let text = json!({"type": "text", "text": "t", "marks": [{"type": "link", "attrs": {"href": href}}]});
        let doc = json!({"type": "doc", "content": [{"type": "paragraph", "content": [text]}]});
        assert_eq!(doc_to_markdown(&doc).trim(), format!("[t]({href})"));
    }
}
