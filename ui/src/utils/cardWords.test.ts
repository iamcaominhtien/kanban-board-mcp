import { describe, expect, it } from 'vitest';
import { withEscapesRead } from './cardWords';

const read = (markdown: string) => withEscapesRead(markdown, (held) => held.replace(/[*_`]/g, ''));

describe('withEscapesRead', () => {
  it.each([
    ['\\*sao\\* *đậm*', '*sao* đậm'],
    ['`a\\*b` \\_', 'a\\b _'],
    ['``a`\\*`` 中\\=文', 'a\\', ' 中=文'],
    // half a run or less cannot be closed by the one after it
    ['````x`` \\*', 'x *'],
    ['``\\*', '*'],
    ['&amp;lt; &amp;#65; &amp; [[Trang\\|tên]]', '&lt; &#65; &amp; [[Trang\\|tên]]'],
  ])('reads %j', (markdown, ...words) => {
    expect(read(markdown)).toBe(words.join(''));
  });

  it('does not stall on long runs of backticks', () => {
    const start = performance.now();
    read('`'.repeat(200_000));
    read(Array.from({ length: 600 }, (_, i) => '`'.repeat(600 - i)).join('a'));
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
