// @vitest-environment jsdom
import { cleanEditorMarkdown } from '../utils/docsMarkdown';
import { describe, expect, it } from 'vitest';
import { docToMarkdown, markdownToDoc, seqIds } from '.';
import { fitEditor } from './fitEditor';
import { docToKept, keptSchema, keptToDoc } from './kept';

/** An idea page opened in the editor and saved: what is stored afterwards. */
const save = (md: string) => docToKept(keptSchema().nodeFromJSON(fitEditor(keptToDoc(md))));

const LINKED = '[![a](/uploads/x.png)](https://e.com/p)';

describe('a picture with a link keeps its address (K19)', () => {
  it('is a picture block that holds the address, in a Docs page', () => {
    const doc = markdownToDoc(LINKED, seqIds());
    expect(doc.content?.[0]).toMatchObject({ type: 'image', attrs: { href: 'https://e.com/p' } });
    expect(docToMarkdown(doc).trim()).toBe(LINKED);
  });

  it.each([
    LINKED,
    '> [![a](/uploads/x.png)](https://e.com/p)',
    '| h |\n| --- |\n| [![a](/uploads/x.png)](https://e.com/p) |',
    '[![q](/uploads/p.png)](https://example.com/wiki/A_(b))',
    '[![s](/uploads/p.png)](https://example.com/a%20b?x=1&y=%26z#frag)',
    '[![Ảnh chụp 標題](/uploads/p.png "Ghi chú")](https://e.com/g)',
    '[![x|200](/uploads/p.png)](javascript:window.__pwn=1)',
  ])('is stored as written after an edit of its idea page: %s', (md) => {
    expect(save(md).trim()).toBe(md);
    expect(save(`${md}\n\nmore`)).toContain(md.split('\n').at(-1));
  });

  it('keeps the address of a picture inside a line or a list item', () => {
    expect(save(`see ${LINKED} here`)).toBe(`see\n\n${LINKED}\n\nhere`);
    const list = save(`- item ${LINKED} tail\n- two`);
    expect(list).toBe(`- item\n  ${LINKED}\n\n  tail\n- two`);
    expect(save(list)).toBe(list);
    expect(docToMarkdown(markdownToDoc(`see ${LINKED} here`, seqIds()))).toBe(`see ${LINKED} here`);
  });

  it("moves the link's title to the picture, which has none", () => {
    expect(save('[![t](/uploads/p.png)](https://e.com/t "Tiêu đề (1)")')).toBe(
      '[![t](/uploads/p.png "Tiêu đề (1)")](https://e.com/t)',
    );
  });

  it('writes an address set in the editor so that it reads back', () => {
    const image = { type: 'image', attrs: { src: '/uploads/x.png', alt: 'a', href: 'https://e.com/a b)' } };
    const md = docToKept(keptSchema().nodeFromJSON({ type: 'doc', content: [image] }));
    expect(md).toBe('[![a](/uploads/x.png)](https://e.com/a%20b%29)');
  });

  it('still reads the address a marker line holds, as pages saved before wrote it', () => {
    expect(save('<!-- href="https://e.com/p" -->\n![a](/uploads/x.png)')).toBe(LINKED);
  });
});

describe('pictures in a list item are stored as plain Markdown', () => {
  it.each([
    '- ![a](/uploads/x.png)',
    '- item\n  ![a](/uploads/x.png)',
    '1. x\n   ![a](/uploads/x.png)',
    '- ![a](/uploads/x.png)\n  ![b](/uploads/y.png)',
    '- item\n  ![a](/uploads/x.png)\n\n  tail\n- two',
  ])('%s', (md) => {
    expect(save(md)).toBe(md);
  });
});

describe('a typed `<` is stored as `<` unless it would be read as HTML', () => {
  const stored = (text: string) =>
    docToKept(
      keptSchema().nodeFromJSON({
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
      }),
    );

  it.each(['a < b', 'x<5', '<-', 'x<y', 'if x<y then', 'nhỏ hơn <5, 価格<100', 'n<m'])('%s', (text) => {
    expect(stored(text)).toBe(text);
    expect(keptToDoc(text).content?.[0]?.content?.[0]?.text).toBe(text);
  });

  it.each([
    'List<String> ok',
    'if x<y then, a>b',
    'a </ b',
    '<div> here',
    'a <b>x</b>',
    '</p>',
    'see <https://e.com>',
    'a<!-- open',
    '<img src=x onerror=alert(1)>',
    '<div class="a',
    'mail <a@b.com>',
  ])('stays escaped and reads back as typed: %s', (text) => {
    const md = stored(text);
    expect(md).toContain('&lt;');
    expect(
      keptToDoc(md)
        .content?.[0]?.content?.map((n) => n.text)
        .join(''),
    ).toBe(text);
  });
});

describe('a `<` never costs the formatting or the words around it', () => {
  const bold = (text: string) => ({ type: 'text', text, marks: [{ type: 'bold' }] });
  const plain = (text: string) => ({ type: 'text', text });
  const br = { type: 'hardBreak' };
  const words = (nodes: { type?: string; text?: string; marks?: { type: string }[] }[] = []) =>
    nodes.filter((n) => n.type === 'text').map((n) => [n.text, n.marks?.map((m) => m.type) ?? []]);

  it.each([
    [[bold('a<b'), plain(' and c>d')]],
    [[plain('x<y '), bold('bold'), plain(' z>w')]],
    [[bold('q <a'), br, plain('b>c')]],
    [[bold('<a title="it\'s'), br, bold('ok">z')]],
    [[plain('<a href='), br, plain('"x">w')]],
    [[plain('<a title="x>y'), br, plain('z">w')]],
  ])('%j', (content) => {
    const md = docToKept(keptSchema().nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph', content }] }));
    expect(words(keptToDoc(md).content?.[0]?.content as never)).toEqual(words(content));
  });

  it.each(['- - &lt;div here', '- > &lt;div here', '> 1. > &lt;script', '- [ ] &lt;table x', '## &lt;pre'])(
    'stays escaped where it would start a block: %s',
    (md) => {
      expect(cleanEditorMarkdown(md)).toBe(md);
    },
  );

  it('takes a long line of them in one pass', () => {
    const line = `x ${'a&lt;b '.repeat(20000)}`;
    const started = performance.now();
    expect(cleanEditorMarkdown(line)).toBe(line.replace(/&lt;/g, '<'));
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
