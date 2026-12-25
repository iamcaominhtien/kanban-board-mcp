import type { Editor } from '@tiptap/core';

/** What a "Ticket" button wrote to open the picker, per editor. */
const opened = new WeakMap<Editor, { end: number; written: string }>();

/**
 * Remember that a button wrote `[[KEY-`, so that Escape takes it out again. Call it right after the insert.
 *
 * @param written - Everything the button put before the caret, the space included.
 */
export function noteTicketPicker(editor: Editor, written: string) {
  opened.set(editor, { end: editor.state.selection.from, written });
}

/** Remove what a "Ticket" button wrote, if nothing has been added to it since. */
export function dropTicketPicker(editor: Editor) {
  const made = opened.get(editor);
  opened.delete(editor);
  if (!made || editor.state.selection.from !== made.end) return;
  const from = made.end - made.written.length;
  if (from < 0 || editor.state.doc.textBetween(from, made.end) !== made.written) return;
  editor.view.dispatch(editor.state.tr.delete(from, made.end));
}
