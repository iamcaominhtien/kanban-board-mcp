import type { Editor, JSONContent } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';

/** A block without its id, which the editor gives it and a stored text does not have. */
const bare = (node: PMNode) =>
  JSON.stringify(node.toJSON(), (key, value: unknown) => (key === 'blockId' ? undefined : value));

/**
 * Show `doc` in the editor by replacing only the blocks that differ: the caret and the selection stay on the words
 * they were on. The change is not reported as an edit.
 */
export function replaceChanged(editor: Editor, doc: JSONContent) {
  let next: PMNode;
  try {
    next = editor.schema.nodeFromJSON(doc);
  } catch {
    // not a page this schema holds: the editor makes of it what it can
    editor.commands.setContent(doc, { emitUpdate: false });
    return;
  }
  const now = editor.state.doc;
  const was = Array.from({ length: now.childCount }, (_, i) => bare(now.child(i)));
  const is = Array.from({ length: next.childCount }, (_, i) => bare(next.child(i)));
  const most = Math.min(was.length, is.length);
  let head = 0;
  while (head < most && was[head] === is[head]) head += 1;
  let tail = 0;
  while (tail < most - head && was[was.length - 1 - tail] === is[is.length - 1 - tail]) tail += 1;
  if (head + tail === was.length && was.length === is.length) return;
  /** The position before block `n`. */
  const before = (node: PMNode, n: number) => {
    let pos = 0;
    for (let i = 0; i < n; i += 1) pos += node.child(i).nodeSize;
    return pos;
  };
  const changed = next.content.cut(before(next, head), before(next, is.length - tail));
  editor.view.dispatch(
    editor.state.tr
      .replaceWith(before(now, head), before(now, was.length - tail), changed)
      .setMeta('preventUpdate', true)
      // somebody else's text: Undo must not take it out again
      .setMeta('addToHistory', false),
  );
}
