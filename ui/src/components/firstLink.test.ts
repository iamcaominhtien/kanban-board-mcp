// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { firstLink } from './MarkdownEditor';

describe('the first link of a Markdown text', () => {
  it.each([
    ['[a.txt](/uploads/a)', ['a.txt', '/uploads/a']],
    ['see [a [1].txt](u) and [b](v)', ['a [1].txt', 'u']],
    ['![pic](u)', ['pic', 'u']],
    ['[a\n[b](u)', ['b', 'u']],
    ['[a](u\n)', null],
    ['no link [here] (u)', null],
  ])('reads %j', (markdown, link) => {
    expect(firstLink(markdown)).toEqual(link);
  });

  it('agrees with the pattern it replaced', () => {
    const atoms = ['[', ']', '(', ')', '](', 'a', '\n', ' ', '!'];
    let seed = 1;
    for (let i = 0; i < 20000; i += 1) {
      let text = '';
      for (let j = 0; j < 8; j += 1) {
        seed = (seed * 48271) % 2147483647;
        text += atoms[seed % atoms.length];
      }
      const old = /\[(.*?)\]\((.*?)\)/.exec(text);
      expect(firstLink(text), JSON.stringify(text)).toEqual(old && [old[1], old[2]]);
    }
  });
});
