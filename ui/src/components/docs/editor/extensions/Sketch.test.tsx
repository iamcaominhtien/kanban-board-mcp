// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Editor } from '@tiptap/core';
import { EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Sketch as Saved } from '../../../../api/sketches';
import { Sketch } from './Sketch';

vi.mock('../../../sketch/SketchEmbed', () => ({
  SketchEmbed: (p: { onChanged: (s: Saved) => void }) => (
    <button type="button" onClick={() => p.onChanged({ title: 'Sketch' } as Saved)}>
      edited
    </button>
  ),
}));

afterEach(cleanup);

// jsdom has no layout; ProseMirror measures the caret to scroll it into view, also after the test has ended
const noRects = () =>
  ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
Range.prototype.getClientRects = noRects;
Range.prototype.getBoundingClientRect = () => document.body.getBoundingClientRect();
(Text.prototype as unknown as { getClientRects: () => DOMRectList }).getClientRects = noRects;

const drawing = { type: 'sketch', attrs: { id: 'sk_00000000', label: 'Sketch' } };
const words = { type: 'paragraph', content: [{ type: 'text', text: 'Q' }] };

describe('back from editing a drawing (gh-428)', () => {
  it.each([
    ['the line under it', [drawing, words], 2],
    // another drawing is no place to type: the next letter would take its place
    ['the line under a drawing that follows', [drawing, drawing, words], 3],
    ['the list that follows', [drawing, { type: 'bulletList', content: [{ type: 'listItem', content: [words] }] }], 4],
  ])('puts the caret in %s', async (_, content, at) => {
    const editor = new Editor({ extensions: [StarterKit, Sketch], content: { type: 'doc', content } });
    render(<EditorContent editor={editor} />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'edited' }))[0]);
    await waitFor(() => expect(editor.state.selection.from).toBe(at));
    editor.destroy();
  });
});
