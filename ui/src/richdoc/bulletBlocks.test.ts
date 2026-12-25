// @vitest-environment jsdom
/** The Docs reader loses nothing after a comment left open, nor under an empty bullet (kb-richdoc's api.rs). */
import { describe, expect, it } from 'vitest';
import { docToMarkdown, docToText, editorSchema, markdownToDoc, seqIds } from '.';

const read = (md: string) => markdownToDoc(md, seqIds());
const check = (md: string) => editorSchema().nodeFromJSON(read(md)).check();

describe('a comment left open', () => {
  it.each(['<!--\nK1\n\nK2', '- <!--\n- K1\n\nK2', '> <!--\n> K1\n\nK2', '<!--\r\nK1\r\n\r\nK2', 'K0\n<!--\n\nK1 K2'])(
    'takes nothing with it: %j',
    (md) => {
      const written = docToMarkdown(read(md));
      expect(written).toContain('K1');
      expect(written).toContain('K2');
      check(md);
    },
  );
});

describe('code under an empty bullet or set in by a space', () => {
  it.each([
    '- \n  ```\n  c0\n  ```',
    '* \n  ~~~\n  c0\n  ~~~',
    '+ \n\n  ```\n  c0\n  ```',
    '- \r\n  ```\r\n  c0\r\n  ```',
    '- a\n- \n  ```\n  c0\n  ```\n- b',
    '1. x\n\n- \n\n  ```\n  c0\n  ```',
  ])('is kept: %j', (md) => {
    check(md);
    expect(docToMarkdown(read(md))).toContain('c0');
  });
});

describe('a bulleted item that starts with a block', () => {
  it.each([
    '- ```\n  c0\n  ```\n- d',
    '* # c0',
    '- ## c0\n  more',
    '- > c0',
    '- - c0',
    '- |c0|b|\n  |-|-|\n  |1|2|',
    '- top\n  - ```\n    c0\n    ```',
    '1. [ ] ```\n   c0\n   ```',
  ])('can be saved and reads back: %j', (md) => {
    check(md);
    const written = docToMarkdown(read(md));
    expect(written).toContain('c0');
    expect(docToMarkdown(read(written))).toBe(written);
  });
});

/** The same page, block for block, as kb-richdoc's api.rs expects of the server's reader. */
it('reads a page with a comment left open block for block', () => {
  const md = 'Before.\n\n<!--\nAfter.\n\n# Head\n\n- <!--\n- more\n\n> <!--\n> quoted\n\nWith <!-- in a line.';
  const blocks = (read(md).content ?? []).map((b) => `${b.type} ${docToText({ type: 'doc', content: [b] })}`);
  expect(blocks).toEqual([
    'paragraph Before.',
    'paragraph <!--\nAfter.',
    'heading Head',
    'bulletList - <!--\n- more',
    'blockquote <!--\nquoted',
    'paragraph With <!-- in a line.',
  ]);
});

it.each([
  '- - ```\n    c1\n    # c2\n    ```\n\nEND',
  '- > ```\n  > c1\n  > ```\n\nEND',
  '- - n\n    ```\n    c1\n    ```',
  '- ## H\n  ```\n  c1\n  ```',
  '- \n  ```\n  c1\n  ```\n\n```\n&lt;b&gt;\n|x|y|\n\n\nend\n```',
])('reads back the blocks under bullets from what is written: %j', (md) => {
  check(md);
  expect(read(docToMarkdown(read(md)))).toEqual(read(md));
});

it('leaves a dash in code that nothing closes', () => {
  const written = docToMarkdown(read('- a\n  ```js\n  x\n  -\n  ```js\n  y'));
  expect(written).not.toContain('*');
});
