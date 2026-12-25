// @vitest-environment jsdom
import { Editor, type JSONContent } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { buildExtensions } from '../components/docs/editor/extensions';
import { fitEditor } from './fitEditor';
import { docToMarkdown, editorSchema, markdownToDoc } from './index';
import { keptToDoc } from './kept';

const valid = (doc: JSONContent) => editorSchema().nodeFromJSON(doc).check();
const open = (md: string) => {
  const doc = fitEditor(markdownToDoc(md));
  valid(doc);
  return new Editor({ extensions: buildExtensions({ isTicket: () => true, onLink: () => {} }), content: doc });
};

describe('what the editor cannot hold (gh-390)', () => {
  it.each(['> ', '>', 'a\n\n> \n\nb', '- > \n', '> > '])('reads an empty quote into a page it can save: %j', (md) => {
    valid(markdownToDoc(md));
  });

  it.each([
    'text ![x](u.png) more',
    '# h ![x](u.png)',
    '- item ![x](u.png)',
    '1. ![x](u.png) after',
    '| a |\n|---|\n| t ![x](u.png) |',
    '- [ ] t ![x](u.png) z',
    '> q ![x](u.png)',
    '**a ![x](u.png) b**',
    'ảnh 图 ![x](u.png)![y](v.png) hết',
  ])('puts a picture inside a line on a line of its own: %j', (md) => {
    const editor = open(md);
    const json = JSON.stringify(editor.getJSON());
    expect(json).toContain('u.png');
    // typing in the line before the picture, and making it a heading, keep the picture
    editor.chain().setTextSelection(2).insertContent('Z').run();
    editor.chain().setTextSelection(2).setHeading({ level: 2 }).run();
    expect(JSON.stringify(editor.getJSON())).toContain('u.png');
    editor.state.doc.check();
    editor.destroy();
  });

  it('keeps the words, and the address of a linked picture', () => {
    const link = [{ type: 'link', attrs: { href: 'http://l.example' } }];
    const image = { type: 'image', attrs: { src: 'u.png' }, marks: link };
    const doc = fitEditor({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'see ' }, image, { type: 'text', text: ' now' }] },
      ],
    });
    valid(doc);
    for (const word of ['see', 'now', 'u.png', 'http://l.example']) expect(JSON.stringify(doc)).toContain(word);
  });

  it('leaves no stray space where the picture was taken out', () => {
    const doc = fitEditor(markdownToDoc('see ![x](u.png) now'));
    const lines = (doc.content ?? []).map((b) => (b.content ?? []).map((n) => n.text ?? '').join(''));
    expect(lines).toEqual(['see', '', 'now']);
  });

  it('leaves a page it can hold as it is', () => {
    const doc = markdownToDoc('# T\n\n![x](u.png)\n\n> q\n\n- a');
    expect(fitEditor(doc)).toBe(doc);
  });
});

describe('a linked picture read from Markdown keeps its address', () => {
  const readers = { 'the Docs reader': markdownToDoc, 'the page reader': keptToDoc };
  for (const [name, read] of Object.entries(readers)) {
    it(`${name}: alone, in a sentence, in a list and in bold`, () => {
      for (const md of ['[![a](/uploads/b.png)](https://x.io)', '- [![a](/uploads/b.png)](https://x.io)']) {
        const written = docToMarkdown(fitEditor(read(md)));
        expect(written).toContain('![a](/uploads/b.png)');
        expect(written).toContain('(https://x.io)');
      }
      const inLine = docToMarkdown(fitEditor(read('see **[![a](/uploads/b.png)](https://x.io)** now')));
      expect(inLine).toContain('https://x.io');
      expect(inLine).toContain('see');
      expect(inLine).toContain('now');
    });
  }

  it('adds nothing to a link that has words of its own', () => {
    const written = docToMarkdown(fitEditor(markdownToDoc('[see ![a](/uploads/b.png)](https://x.io)')));
    // the words keep their link and the picture keeps it too; the address is never added as words
    expect(written.trim()).toBe('[see](https://x.io)\n\n[![a](/uploads/b.png)](https://x.io)');
  });
});
