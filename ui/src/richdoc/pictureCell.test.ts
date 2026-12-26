// @vitest-environment jsdom
/** A table cell holding a picture and text gains no line break when its page is published from the editor. */
import { describe, expect, it } from 'vitest';
import { docToMarkdown, markdownToDoc, seqIds } from '.';
import { fitEditor } from './fitEditor';
import { docToKept, keptSchema, keptToDoc } from './kept';

const table = (cell: string) => `| h |\n| --- |\n| ${cell} |`;

/** The cell of a written table, without its pipes and padding. */
const cellOf = (md: string) =>
  md
    .trim()
    .split('\n')
    .at(-1)!
    .slice(2, -2)
    .trimEnd();

/** What a Docs page stores after the editor has published it. */
const publish = (cell: string) => cellOf(docToMarkdown(fitEditor(markdownToDoc(table(cell), seqIds()))));

/** The same for an idea page. */
const save = (cell: string) => docToKept(keptSchema().nodeFromJSON(fitEditor(keptToDoc(table(cell)))));

const AS_WRITTEN = [
  'before ![a](/uploads/a.png) after',
  '![a](/uploads/a.png) after',
  'before ![a](/uploads/a.png)',
  '![a](/uploads/a.png) ![b](/uploads/b.png)',
  '**bold** ![a](/uploads/a.png) **more**',
  '[![a](/uploads/a.png)](https://e.com/p) after',
  // a break that was typed stays one, and is not doubled
  'before<br>![a](/uploads/a.png)<br>after',
  'before<br><br>![a](/uploads/a.png)',
  '![a](/uploads/a.png)<br>![b](/uploads/b.png)',
  '![a](/uploads/a.png)<br>',
  '<br>![a](/uploads/a.png)',
];

describe('a picture beside text in a table cell', () => {
  it.each(AS_WRITTEN)('is published as written: %s', (cell) => {
    expect(publish(cell)).toBe(cell);
  });

  it.each(AS_WRITTEN)('is stored as written on an idea page, with no block wrapper: %s', (cell) => {
    const out = save(cell);
    expect(out).not.toContain('<!--');
    expect(cellOf(out)).toBe(cell);
  });

  it('gets a space, never a break, where none was typed', () => {
    expect(publish('a![p](/uploads/p.png)b')).toBe('a ![p](/uploads/p.png) b');
  });

  it('leaves two paragraphs of a cell, and an empty one beside a picture, on lines of their own', () => {
    const p = (text?: string) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : undefined });
    const cell = (...content: object[]) => ({
      type: 'doc',
      content: [{ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableHeader', content }] }] }],
    });
    const image = { type: 'image', attrs: { src: '/uploads/p.png', alt: 'p' } };
    const written = (doc: object) => docToMarkdown(doc).trim().split('\n')[0].slice(2, -2).trimEnd();
    expect(written(cell(p('one'), p('two')))).toBe('one<br>two');
    expect(written(cell(image, p()))).toBe('![p](/uploads/p.png)<br>');
  });
});
