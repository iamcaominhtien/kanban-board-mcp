// @vitest-environment jsdom
import { Editor } from '@tiptap/core';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { keptToDoc } from '../../../richdoc/kept';
import { buildExtensions } from './extensions';
import { replaceChanged } from './replaceChanged';
import { usePageCount } from './ribbon/StatusLine';

describe('a change from outside', () => {
  it('is not taken out again by Undo', () => {
    const editor = new Editor({
      extensions: buildExtensions({ isTicket: () => false, onLink: () => {} }),
      content: keptToDoc('mine\n\nrest'),
    });
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, ' typed');
    replaceChanged(editor, keptToDoc('theirs\n\nrest typed'));
    editor.commands.undo();
    expect(editor.state.doc.textContent).toContain('theirs');
    expect(editor.state.doc.textContent).not.toContain('typed');
    editor.destroy();
  });

  it.each([
    ['one two three', 'one two three\n\nadded under'],
    ['one two three', 'new above\n\none two three'],
    ['aaa\n\none two three', 'aaa\n\naaa\n\none two three'],
  ])('leaves the caret on its word: %j', (before, after) => {
    const editor = new Editor({ extensions: buildExtensions({ isTicket: () => false, onLink: () => {} }) });
    editor.commands.setContent(keptToDoc(before));
    const at = (word: string) => {
      let found = 0;
      editor.state.doc.descendants((node, pos) => {
        if (node.isText && node.text!.includes(word)) found = pos + node.text!.indexOf(word);
      });
      return found;
    };
    editor.commands.setTextSelection(at('two'));
    replaceChanged(editor, keptToDoc(after));
    expect(editor.state.selection.from).toBe(at('two'));
    expect(editor.state.doc.textContent).toBe(editor.schema.nodeFromJSON(keptToDoc(after)).textContent);
    editor.destroy();
  });

  it('shows the words of a block the editor cannot hold, never an empty page', () => {
    const editor = new Editor({ extensions: buildExtensions({ isTicket: () => false, onLink: () => {} }) });
    editor.commands.setContent(keptToDoc('mine'));
    const odd = { type: 'unknownBlock', content: [{ type: 'text', text: 'odd words' }] };
    replaceChanged(editor, { type: 'doc', content: [...keptToDoc('theirs').content!, odd] });
    expect(editor.state.doc.textContent).toBe('theirsodd words');
    editor.destroy();
  });

  it('is counted in the words of the page though it is not an edit', async () => {
    const editor = new Editor({ extensions: buildExtensions({ isTicket: () => false, onLink: () => {} }) });
    editor.commands.setContent(keptToDoc('one two'));
    const count = renderHook(() => usePageCount(editor));
    expect(count.result.current.words).toBe(2);
    replaceChanged(editor, keptToDoc('one two\n\nthree four'));
    await waitFor(() => expect(count.result.current.words).toBe(4));
    count.unmount();
    editor.destroy();
  });
});
