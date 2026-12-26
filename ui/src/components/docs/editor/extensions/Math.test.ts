// @vitest-environment jsdom
// What the reader takes as a display formula: `$$`, the formula, and a `$$` that ends its line.
import type { MarkdownTokenizer } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { MathBlock } from './Math';

const tokenizer = MathBlock.config.markdownTokenizer as MarkdownTokenizer;
/** `[what was taken, the formula]`, or null when `src` starts no display formula. */
function read(src: string) {
  const token = tokenizer.tokenize(src, [], {} as never) as { raw: string; latex: string } | undefined;
  return token ? [token.raw, token.latex] : null;
}

describe('a display formula', () => {
  it.each([
    ['$$x$$', '$$x$$', 'x'],
    ['$$\nx\n$$\nmore', '$$\nx\n$$\n', 'x'],
    ['$$ \t\n  a + b\n  $$ \t\nz', '$$ \t\n  a + b\n  $$ \t\n', 'a + b'],
    ['$$ a $$ b $$\nz', '$$ a $$ b $$\n', 'a $$ b'],
    ['$$x\n\n$$', '$$x\n\n$$', 'x'],
    ['$$\n\nx$$', '$$\n\nx$$', 'x'],
    ['$$$$$', '$$$$$', '$'],
    // a `$$` right after the opening one is the formula when a later one closes it
    ['$$\n$$\nx\n$$', '$$\n$$\nx\n$$', '$$\nx'],
    // nothing but a blank or a line break between the two: an empty formula
    ['$$\n$$', '$$\n$$', ''],
    ['$$\n$$ \nx', '$$\n$$ \n', ''],
    ['$$ $$', '$$ $$', ''],
    ['$$  $$\n', '$$  $$\n', ''],
    ['$$ \n$$', '$$ \n$$', ''],
  ])('reads %j', (src, raw, latex) => {
    expect(read(src)).toEqual([raw, latex]);
  });

  it.each(['$$', '$$$', '$$$$', '$$x', '$$x$', '$$x$$y', '$$\nx\n$$ y', 'a $$x$$', ' $$x$$', '$x$'])(
    'leaves %j as words',
    (src) => {
      expect(read(src)).toBeNull();
    },
  );
});
