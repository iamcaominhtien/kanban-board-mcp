// @vitest-environment jsdom
// Numbered lists in the editor: a box typed with `[ ] `, a code block typed on an item's line, ticking.
import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import { docToMarkdown, markdownToDoc } from '../../../../richdoc';
import { docToKept, keptSchema, keptToDoc } from '../../../../richdoc/kept';
import { buildExtensions } from '.';

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

const make = () =>
  (editor = new Editor({
    // in the page, or a click on a box raises no change event
    element: document.body.appendChild(document.createElement('div')),
    extensions: buildExtensions({ isTicket: () => false, onLink: () => {} }),
  }));

/** Types `text` a character at a time, so that input rules see it. */
function type(text: string) {
  const { view } = editor!;
  for (const ch of text) {
    const { from, to } = view.state.selection;
    const insert = () => view.state.tr.insertText(ch, from, to);
    if (!view.someProp('handleTextInput', (f) => f(view, from, to, ch, insert))) view.dispatch(insert());
  }
}
const press = (key: string) =>
  editor!.view.someProp('handleKeyDown', (f) => f(editor!.view, new KeyboardEvent('keydown', { key })));
const written = () => docToMarkdown(editor!.getJSON()).trimEnd();
/** A list of one numbered item holding `text`, the caret at its end. */
function numberedItem() {
  make().commands.setContent({
    type: 'doc',
    content: [{ type: 'orderedList', content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }] }],
  });
  editor!.commands.setTextSelection(3);
}

describe('numbered tasks in the editor', () => {
  it('makes a box of `[ ] ` typed in a numbered item, and the next item gets one too', () => {
    numberedItem();
    type('[ ] one');
    press('Enter');
    type('two');
    expect(written()).toBe('1. [ ] one\n2. [ ] two');
  });

  it('ticks the box that is clicked, and keeps the number', () => {
    make().commands.setContent(markdownToDoc('3. [ ] c\n4. [ ] d'));
    const boxes = editor!.view.dom.querySelectorAll<HTMLInputElement>('li.dk-numtask > input');
    expect(boxes).toHaveLength(2);
    boxes[1].click();
    expect(written()).toBe('3. [ ] c\n4. [x] d');
  });

  it.each(['1. ', '1. [ ] ', '- [ ] '])('puts a code block typed on the line of `%s` into that item', (marker) => {
    make().commands.setContent(markdownToDoc(`${marker}x`));
    editor!.commands.setTextSelection({ from: 3, to: 4 });
    editor!.commands.deleteSelection();
    type('```js ');
    type('a = 1');
    const item = editor!.getJSON().content![0].content![0];
    expect(item.content!.map((c) => c.type)).toEqual(['paragraph', 'codeBlock']);
    expect(item.content![1].content![0].text).toBe('a = 1');
    // the marker, then the block under it: `1. ` alone would start no list
    expect(written()).toContain(marker === '1. ' ? '1.\n' : `${marker}\n`);
    expect(markdownToDoc(written()).content![0].content![0].content![1].type).toBe('codeBlock');
  });

  it.each(['1. ', '1. [ ] ', '- [ ] '])('opens a code block with Enter after a fence on the line of `%s`', (marker) => {
    make().commands.setContent(markdownToDoc(`${marker}x`));
    editor!.commands.setTextSelection({ from: 3, to: 4 });
    editor!.commands.deleteSelection();
    type('```js');
    press('Enter');
    type('a = 1');
    const item = editor!.getJSON().content![0].content![0];
    expect(item.content!.map((c) => c.type)).toEqual(['paragraph', 'codeBlock']);
    expect(item.content![1].content![0].text).toBe('a = 1');
  });

  it('makes a task, not a list inside a bullet, of `[ ] ` typed in a bulleted item', () => {
    make().commands.setContent(markdownToDoc('- a\n- x'));
    const end = editor!.state.doc.content.size - 5;
    editor!.commands.setTextSelection({ from: end - 1, to: end });
    editor!.commands.deleteSelection();
    type('[ ] b');
    expect(written()).toContain('- [ ] b');
    expect(written()).not.toContain('- - [ ]');
    expect(
      editor!
        .getJSON()
        .content!.map((c) => c.type)
        .slice(0, 2),
    ).toEqual(['bulletList', 'taskList']);
  });

  it('reads and writes them the same way on an idea page', () => {
    const md = '1. [ ] alpha\n2. [x] beta';
    expect(docToKept(keptSchema().nodeFromJSON(keptToDoc(md)))).toBe(md);
    expect(keptToDoc(md).content![0].content![1].attrs).toMatchObject({ checked: true });
  });
});
