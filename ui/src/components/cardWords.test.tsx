import { describe, expect, it } from 'vitest';
import { excerptOf } from './docs/RefChip';
import { firstLines } from './docs/tree/treeParts';

describe('the words of a page card', () => {
  it.each([
    ['a task box', '- [ ] mua sữa\n- [x] done', 'mua sữa done'],
    ['a stored entity', 'x &lt;y&gt; &quot;z&quot;', 'x <y> "z"'],
    ['an entity typed as words', 'write &amp;lt; here', 'write &lt; here'],
    ['an entity in code', '`a &lt; b`', 'a &lt; b'],
  ])('shows %s as a reader sees it', (_name, markdown, words) => {
    expect(excerptOf(markdown)).toBe(words);
    expect(firstLines(markdown)).toBe(words);
  });
});
