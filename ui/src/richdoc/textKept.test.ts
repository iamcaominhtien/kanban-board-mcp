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
