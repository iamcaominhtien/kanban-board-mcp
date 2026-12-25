// @vitest-environment jsdom
// A closing fence typed by hand ends the code block; fence lines that close nothing stay code.
import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import { buildExtensions } from '.';

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

function press(key: string) {
  const { view } = editor!;
  return view.someProp('handleKeyDown', (f) => f(view, new KeyboardEvent('keydown', { key })));
}
/** Types `text` as a person does: input rules see each character, and `\n` is the Enter key. */
function type(text: string) {
  const { view } = editor!;
  for (const ch of text) {
    const { from, to } = view.state.selection;
    if (ch === '\n') {
      // in a code block Enter that nobody takes adds a line, as the editor's base keymap does
      if (!press('Enter')) view.dispatch(view.state.tr.insertText('\n', from, to));
      continue;
    }
    const insert = () => view.state.tr.insertText(ch, from, to);
    if (!view.someProp('handleTextInput', (f) => f(view, from, to, ch, insert))) view.dispatch(insert());
  }
}
function start() {
  editor = new Editor({ extensions: buildExtensions({ isTicket: () => false, onLink: () => {} }) });
}
/** `[type, text]` of every block with words. */
const blocks = () =>
  editor!
    .getJSON()
    .content!.filter((n) => n.content)
    .map((n) => [n.type, n.content!.map((c) => c.text).join('')]);

describe('a typed closing fence', () => {
  it.each(['```', '~~~'])('ends a block opened with %s', (fence) => {
    start();
    type(`${fence} one\n${fence}\nafter`);
    expect(blocks()).toEqual([
      ['codeBlock', 'one'],
      ['paragraph', 'after'],
    ]);
  });

  it('leaves the lines that close nothing in the code', () => {
    start();
    type('``` ~~~\n```js\n    ```\ntext\n```\nafter');
    expect(blocks()).toEqual([
      ['codeBlock', '~~~\n```js\n    ```\ntext'],
      ['paragraph', 'after'],
    ]);
  });

  it('keeps the closing fence of an example in a block of Markdown', () => {
    start();
    type('```markdown ```js\nx\n```\n```\nafter');
    expect(blocks()).toEqual([
      ['codeBlock', '```js\nx\n```'],
      ['paragraph', 'after'],
    ]);
  });

  it('keeps a three-backtick example inside a block opened with four', () => {
    start();
    type('```` ```js\nx\n```\n````\nafter');
    expect(blocks()).toEqual([
      ['codeBlock', '```js\nx\n```'],
      ['paragraph', 'after'],
    ]);
  });
});
