// @vitest-environment jsdom
/** A link or picture address holding a space keeps its `<…>` form, so a save does not turn it into words. */
import { describe, expect, it } from 'vitest';
import { docToMarkdown, markdownToDoc, seqIds } from '.';
import { docToKept, keptSchema, keptToDoc } from './kept';

const shapes = [
  '[t](<a b.md>)',
  '[t](<a b.md> "title")',
  '![p](</uploads/a b.png>)',
  '![p](</uploads/a (1).png> "title")',
];

describe('an address holding a space', () => {
  it.each(shapes)('is written back as it was read: %s', (md) => {
    expect(docToMarkdown(markdownToDoc(md, seqIds())).trim()).toBe(md);
  });

  it.each(shapes)('needs no block wrapper on an idea page: %s', (md) => {
    expect(docToKept(keptSchema().nodeFromJSON(keptToDoc(md)))).toBe(md);
  });
});
