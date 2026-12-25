import type { Editor } from '@tiptap/core';
import { NodeSelection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';

/**
 * Puts the caret on an empty line after the selected drawing, picture or other block, which a typed letter would
 * otherwise replace. The line is made when the next one is not empty.
 * @param state - The editor's state.
 * @returns The transaction, or null when no such block is selected.
 */
export function pastBlock(state: EditorState): Transaction | null {
  const { selection, schema, tr } = state;
  if (!(selection instanceof NodeSelection) || !selection.node.isBlock || !selection.node.isAtom) return null;
  const pos = selection.to;
  const next = tr.doc.resolve(pos).nodeAfter;
  if (next?.type !== schema.nodes.paragraph || next.content.size > 0) tr.insert(pos, schema.nodes.paragraph.create());
  return tr.setSelection(TextSelection.create(tr.doc, pos + 1));
}

const DRAWINGS = new Set(['sketch', 'diagram', 'canvas']);

/**
 * `pastBlock` before a paste: a selected drawing stays and what is pasted goes under it. In a bare page so does any
 * other selected block, as for typing.
 * @param state - The editor's state.
 * @param bare - Whether the editor is a bare page (the idea page).
 * @returns The transaction, or null when the paste may go where the selection is.
 */
export function pastePast(state: EditorState, bare: boolean): Transaction | null {
  const { selection } = state;
  if (!(selection instanceof NodeSelection) || (!bare && !DRAWINGS.has(selection.node.type.name))) return null;
  return pastBlock(state);
}

/** Moves the caret past the selected block (`pastBlock`), if there is one. */
export function stepPast(editor: Pick<Editor, 'state' | 'view'>): void {
  const tr = pastBlock(editor.state);
  if (tr) editor.view.dispatch(tr);
}
