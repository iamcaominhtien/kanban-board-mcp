import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { describe, expect, it } from 'vitest';
import { remarkOpenCommentStaysWords } from './docsMarkdown';

const read = (md: string) =>
  JSON.stringify(unified().use(remarkParse).use(remarkGfm).use(remarkOpenCommentStaysWords).parse(md));

describe('many comments left open', () => {
  it('are read at once, their words kept', () => {
    const started = performance.now();
    expect(read(`> "${'<!-- '.repeat(20000)}" tail-a`)).toContain('tail-a');
    expect(performance.now() - started).toBeLessThan(5000);
  }, 20000);

  it('leave a closed comment before them hidden, and code as typed', () => {
    const tree = read('<!-- a -->\n\nbody `<!-- b` and <!-- c');
    expect(tree).toContain('"type":"html","value":"<!-- a -->"');
    expect(tree).toContain('"type":"inlineCode","value":"<!-- b"');
    expect(tree).toContain('<!-- c');
  });
});
