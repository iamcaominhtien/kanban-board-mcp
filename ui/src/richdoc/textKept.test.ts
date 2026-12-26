// @vitest-environment jsdom
/** Markdown that once lost or broke words; `server/contract/richdoc/text-kept.json` is shared with `kb-richdoc`. */
import { describe, expect, it } from 'vitest';
import { docToMarkdown, markdownToDoc, seqIds } from '.';
import cases from '../../../server/contract/richdoc/text-kept.json';

const again = (md: string) => docToMarkdown(markdownToDoc(md, seqIds())).replace(/\n+$/, '');

describe('words are kept through saves', () => {
  it.each(cases)('$name', ({ in: md, out }) => {
    expect(again(md)).toBe(out);
    expect(again(again(md))).toBe(out);
    expect(again(again(again(md)))).toBe(out);
  });
});

it('gives up on a highlight that never closes without trying every reading of its links', () => {
  const md = `==${'[a](b) '.repeat(40)}end`;
  const started = performance.now();
  expect(again(md)).toContain('end');
  expect(performance.now() - started).toBeLessThan(5000);
});

it.each([
  ['a highlight ending in = right before words that start with one', [['a=', 'highlight'], ['=b']]],
  [
    'the same with italic running over both',
    [
      ['t ', 'highlight'],
      ['a=', 'italic', 'highlight'],
      ['=b', 'italic'],
    ],
  ],
  ['the same with italic ending in the highlight', [['a=', 'italic', 'highlight'], ['=b']]],
  [
    'italic on part of inline code',
    [
      ['ab', 'code'],
      ['cd', 'italic', 'code'],
    ],
  ],
])('%s keeps its words', (_name, runs) => {
  const content = runs.map(([text, ...marks]) => ({ type: 'text', text, marks: marks.map((type) => ({ type })) }));
  const md = docToMarkdown({ type: 'doc', content: [{ type: 'paragraph', content }] });
  const words = (markdownToDoc(md, seqIds()).content![0].content ?? []).map((n) => n.text).join('');
  expect(words).toBe(runs.map(([text]) => text).join(''));
});
