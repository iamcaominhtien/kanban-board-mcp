// @vitest-environment jsdom
/** The Docs reader loses nothing after a comment left open, nor under an empty bullet (kb-richdoc's api.rs). */
import { describe, expect, it } from 'vitest';
import { docToMarkdown, editorSchema, markdownToDoc, seqIds } from '.';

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
