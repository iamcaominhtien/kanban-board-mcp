// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { docToMarkdown, markdownToDoc, seqIds } from '.';
import { docToKept, keptSchema, keptToDoc } from './kept';

const PAGES = [
  '> a) one\nx',
  '> a) \nx\n\n~~~',
  '- > a) one\nx',
  '> > iv. one\nx',
  '> a) one\nx\n> b) two\ny',
  '> 2. \nx',
];

describe('a line with no quote mark under a numbered list in a quote', () => {
  it.each(PAGES)('is read, with no word lost: %j', (md) => {
    const words = md.match(/\b(one|two|x|y)\b/g)!;
    const docs = docToMarkdown(markdownToDoc(md, seqIds()));
    const idea = docToKept(keptSchema().nodeFromJSON(keptToDoc(md)));
    for (const word of words) {
      expect(docs).toContain(word);
      expect(idea).toContain(word);
    }
  });
});
