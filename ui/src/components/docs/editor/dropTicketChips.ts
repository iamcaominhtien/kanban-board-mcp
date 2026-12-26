import type { Editor } from '@tiptap/core';

/** Takes the chips of these tickets out of the editor, each with the space written before it. */
export function dropTicketChips(editor: Editor | null | undefined, keys: readonly string[]): void {
  if (!editor || editor.isDestroyed || keys.length === 0) return;
  const found: { from: number; to: number }[] = [];
  editor.state.doc.descendants((node, pos, parent, index) => {
    if (node.type.name !== 'ticketRef' || !keys.includes(node.attrs.key as string)) return;
    const before = index > 0 ? parent?.child(index - 1) : undefined;
    const space = before?.isText && before.text?.endsWith(' ') ? 1 : 0;
    found.push({ from: pos - space, to: pos + node.nodeSize });
  });
  if (found.length === 0) return;
  const tr = editor.state.tr;
  // from the end, so that the places still to go do not move
  for (const at of found.reverse()) tr.delete(at.from, at.to);
  editor.view.dispatch(tr);
}
