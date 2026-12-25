// @vitest-environment jsdom
/** Kept Markdown (an idea's page): every format survives write and read, and plain pages stay as they were. */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { JSONContent } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { canonicalDoc, docToMarkdown, editorSchema, markdownToDoc } from '.';
import { docToKept, keptSchema, keptToDoc, COMMENT_MARK } from './kept';
import { stripBlockIds } from './ids';

const ROOT = join(__dirname, '../../../server/contract/richdoc/fixtures');
const write = (doc: JSONContent) => docToKept(editorSchema().nodeFromJSON(doc));
/** Canonical blocks, without the empty paragraph the editor keeps after a last block of another kind. */
const canon = (doc: JSONContent) => {
  const blocks = canonicalDoc(stripBlockIds(doc)).content ?? [];
  const last = blocks[blocks.length - 1];
  return last?.type === 'paragraph' && !last.content ? blocks.slice(0, -1) : blocks;
};
const page = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content });
const text = (value: string, ...marks: (string | NonNullable<JSONContent['marks']>[number])[]): JSONContent => ({
  type: 'text',
  text: value,
  ...(marks.length ? { marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)) } : {}),
});
const p = (...content: (JSONContent | string)[]): JSONContent => ({
  type: 'paragraph',
  content: content.map((c) => (typeof c === 'string' ? text(c) : c)),
});
const node = (type: string, attrs: Record<string, unknown>, ...content: JSONContent[]): JSONContent => ({
  type,
  attrs,
  ...(content.length ? { content } : {}),
});
const item = (...content: JSONContent[]) => node('listItem', {}, ...content);
const cell = (type: string, ...content: JSONContent[]) => node(type, {}, ...content);
const row = (...content: JSONContent[]) => node('tableRow', {}, ...content);
const math = (latex: string) => node('mathBlock', { latex });
const inlineMath = (latex: string) => node('mathInline', { latex });

/** The words the editor shows for a stored page. */
const words = (md: string) =>
  JSON.stringify(keptToDoc(md))
    .match(/"text":"[^"]*"/g)
    ?.join() ?? '';

/** Saves and opens the page: the same blocks, and a second save writes the same text. */
function survives(doc: JSONContent): string {
  const md = write(doc);
  const back = keptToDoc(md);
  expect(canon(back), md).toEqual(canon(doc));
  expect(write(back)).toBe(md);
  return md;
}

describe('kept Markdown: each format an idea page offers', () => {
  it.each([
    ['superscript', page(p('mc', text('2', 'superscript'))), 'mc<sup>2</sup>'],
    ['subscript', page(p('H', text('2', 'subscript'), 'O')), 'H<sub>2</sub>O'],
    ['underline', page(p('keep ', text('this', 'underline'))), 'keep <u>this</u>'],
    [
      'alignment',
      page(
        { ...p('Middle'), attrs: { textAlign: 'center' } },
        node('heading', { level: 2, textAlign: 'right' }, text('R')),
      ),
      '<!-- align=center -->\nMiddle\n\n<!-- align=right -->\n## R',
    ],
    [
      'columns',
      page(node('columns', { ratio: '1:2' }, node('column', {}, p('left')), node('column', {}, p('right')))),
      '<!-- columns ratio="1:2" -->\n\n<!-- column -->\n\nleft\n\n<!-- column -->\n\nright\n\n<!-- /columns -->',
    ],
    [
      'pull quote',
      page(node('pullQuote', { source: 'Ann Lee' }, text('Ship'))),
      '<!-- pullQuote source="Ann Lee" -->\n> Ship',
    ],
    [
      'custom callout',
      page(node('callout', { kind: 'custom', color: 'violet', icon: 'bulb', title: 'Watch out' }, p('Budget'))),
      '<!-- titled color=violet icon=bulb kind=custom -->\n> [!INFO] Watch out\n> Budget',
    ],
    ['formula', page(math('\\int_0^1 x < y\n\n\\frac{a}{b}')), '$$\n\\int_0^1 x < y\n\n\\frac{a}{b}\n$$'],
    ['scene break', page(node('horizontalRule', { style: 'stars' }), p('a')), '<!-- style=stars -->\n---\n\na'],
    [
      'colours',
      page(
        p(
          text('red', { type: 'textStyle', attrs: { color: 'red' } }),
          text('pink', { type: 'highlight', attrs: { color: 'pink' } }),
        ),
      ),
      '<span data-color="red">red</span><mark data-color="pink">pink</mark>',
    ],
  ])('%s', (_name, doc, md) => {
    expect(survives(doc)).toBe(md);
  });

  it('keeps formats inside lists, tables and callouts', () => {
    const centred = { ...p('mid'), attrs: { textAlign: 'center' } };
    survives(page(node('bulletList', {}, item(p('H', text('2', 'subscript'))), item(centred))));
    survives(
      page(
        node(
          'table',
          {},
          row(cell('tableHeader', p('E', text('2', 'superscript'))), cell('tableHeader', p('b'))),
          row(cell('tableCell', p(text('u', 'bold', 'underline'))), cell('tableCell', p(inlineMath('a|b^2')))),
        ),
      ),
    );
    const list = node('bulletList', {}, item(p('a')), item(p('b')));
    expect(
      survives(page(node('table', {}, row(cell('tableCell', list), cell('tableCell', p('x'), p('y')))))),
    ).toContain('| - a<br>- b | x<br>y |');
    survives(
      page(node('callout', { kind: 'custom', title: '*x* <b> $y$' }, p('H', text('2', 'subscript')), list, math('x'))),
    );
    const inner = node('columns', {}, node('column', {}, centred), node('column', {}, list));
    survives(page(node('columns', {}, node('column', {}, inner), node('column', {}, p('r'))), p('after')));
  });

  it('keeps every cell of a table with merged cells, and shows them all in the Markdown', () => {
    const wide = { ...cell('tableHeader', p('Plan')), attrs: { colspan: 2 } };
    const tall = { ...cell('tableCell', p('Q1')), attrs: { rowspan: 2 } };
    const c = (t: string) => cell('tableCell', p(t));
    const md = survives(
      page(
        node(
          'table',
          {},
          row(cell('tableHeader', p('When')), wide),
          row(tall, c('Hire'), c('Ship')),
          row(c('Train'), c('Review')),
        ),
      ),
    );
    expect(md).toContain('| When | Plan |  |\n| --- | --- | --- |\n| Q1 | Hire | Ship |\n|  | Train | Review |');
  });

  it('keeps two formats on the same text, also in the middle of a word or on a chip', () => {
    survives(page(p('x', text('a', 'bold', 'underline'), text('b', 'bold'), 'y')));
    survives(page(p('ab', text('cd', 'bold'), text('ef', 'bold', 'italic'), text('gh', 'italic'), 'ij')));
    survives(page(p('a', text('link', 'underline', { type: 'link', attrs: { href: 'https://x.com/a_b' } }), 'b')));
    survives(
      page(
        p(
          text('see ', 'bold'),
          { ...node('ticketRef', { key: 'KAN-1' }), marks: [{ type: 'bold' }] },
          text(' now', 'bold'),
        ),
      ),
    );
    survives(page(p('Tiế', text('ng Việt', 'underline'), '日本', text('語', 'bold', 'subscript'))));
    survives(page(p(text('a<u>`b', 'code'), text('c', 'code', 'underline'))));
  });

  it('keeps text that looks like Markdown as text', () => {
    for (const t of [
      '# a',
      '1. a',
      '- a',
      '> a',
      '+ a',
      '---',
      '```',
      '$x$ and ==y==',
      '<!-- align=center -->',
      '<u>a</u>',
      '&lt; &amp;',
      '~a~ *b*',
      'C:\\temp',
    ])
      survives(page(p(t)));
  });

  it('keeps formulas side by side, empty ones and code that shows the page syntax', () => {
    survives(page(p(inlineMath('\\alpha'), inlineMath('b'), '5'), math(''), math('\\text{a -- b}')));
    const code = node('codeBlock', { language: 'md' }, text('```\nx\n```\n<!-- /columns -->\n<!-- /block -->\n\n\nq'));
    survives(page(code, { ...p('mid'), attrs: { textAlign: 'center' } }));
    survives(page(node('blockquote', {}, code), p('after')));
  });

  it('keeps empty lines and two lists that follow each other', () => {
    const list = (t: string) => node('bulletList', {}, item(p(t)));
    expect(survives(page(p('a'), { type: 'paragraph' }, { type: 'paragraph' }, p('b')))).toBe(
      'a\n\n&nbsp;\n\n&nbsp;\n\nb',
    );
    survives(page(list('a'), list('b')));
    survives(page(node('bulletList', { listStyle: 'dash' }, item(p('a'))), list('b')));
  });
});

describe('kept Markdown: edited outside the editor', () => {
  const aligned = page(node('bulletList', {}, item({ ...p('one'), attrs: { textAlign: 'center' } })), p('end'));

  it('reads the Markdown of a block whose Markdown was changed, not its old JSON', () => {
    const md = write(aligned);
    expect(md).toContain('<!-- block ');
    const back = canon(keptToDoc(md.replace('- one', '- one\n- two')));
    expect(back).toEqual(canon(page(node('bulletList', {}, item(p('one')), item(p('two'))), p('end'))));
  });

  it('loses no text when a marker is broken', () => {
    for (const md of [
      '<!-- columns -->\n\nabove\n\n<!-- column -->\n\none',
      '<!-- columns -->\n\nabove\n\none\n\n<!-- /columns -->',
      '<!-- column -->\nabove\n\n<!-- /columns -->\n\none',
      '<!-- block lines=9 hash=0 {"type":"nope"} -->\nabove\n\none',
      '<!-- pullQuote -->\n# above\n\none',
      '<!-- titled -->\nabove\n\none',
    ]) {
      expect(words(md), md).toContain('above');
      expect(words(md), md).toContain('one');
    }
  });

  it('finds the address of a link whose definition is in another part of the page', () => {
    const md = 'see [docs][1]\n\n<!-- align=center -->\nTitle\n\n[1]: http://x.com/a';
    const back = keptToDoc(md);
    expect(canon(back)).toEqual(
      canon(
        page(p('see ', text('docs', { type: 'link', attrs: { href: 'http://x.com/a' } })), {
          ...p('Title'),
          attrs: { textAlign: 'center' },
        }),
      ),
    );
    expect(survives(back)).toContain('[docs](http://x.com/a)');
  });

  it.each([
    [
      'a column',
      '<!-- columns -->\n\n<!-- column -->\n\nsee [d][1]\n\n<!-- column -->\n\nb\n\n<!-- /columns -->\n\n[1]: http://x.com/a',
    ],
    [
      'the text after a block',
      '[1]: http://x.com/a\n\n<!-- block lines=1 hash=0 {} -->\nx\n<!-- /block -->\n\nsee [d][1]',
    ],
    [
      'the body of an edited block',
      '[1]: http://x.com/a\n\n<!-- block lines=1 hash=0 {} -->\nsee [d][1]\n<!-- /block -->',
    ],
    [
      'a page with the definition in a quote',
      '<!-- align=center -->\nT\n\nsee [d][1]\n\n<!-- align=center -->\nU\n\n> [1]: http://x.com/a',
    ],
    ['a page with the address on the next line', '[1]:\nhttp://x.com/a\n\n<!-- align=center -->\nT\n\nsee [d][1]'],
    ['the lines under a task', '- [ ] a\n\n  see [d][1]\n\n[1]: http://x.com/a'],
    ['a page whose name is __proto__', 'see [d][__proto__]\n\n<!-- align=center -->\nT\n\n[__proto__]: http://x.com/a'],
    ['a tag', '<!-- align=center -->\n<u>see [d][1]</u>\n\n[1]: http://x.com/a'],
  ])('finds the address of a link in %s', (_name, md) => {
    const saved = write(keptToDoc(md));
    expect(write(keptToDoc(saved)).trim()).toContain('[d](http://x.com/a)');
    expect(saved).toContain('[d](http://x.com/a)');
    expect(saved).not.toContain('[1]');
  });

  it('takes the first of two addresses with one name, and forgets it on the next page', () => {
    const md = '[1]: http://x.com/a\n\n<!-- align=center -->\nT\n\n[1]: http://x.com/b\n\n[d][1]';
    expect(survives(keptToDoc(md))).toContain('[d](http://x.com/a)');
    expect(words('<!-- align=center -->\nT\n\n[d][1]')).toContain('[d][1]');
  });

  it('reads no text twice that only looks like a link definition', () => {
    for (const line of ['[Ann]: hello there all', '[^1]: See the long report']) {
      const md = `${line}\n\n<!-- align=center -->\nT\n\nask [Bob] now`;
      expect(words(md).split(line.slice(-8)).length, md).toBe(2);
    }
    const code = '[1]: http://x.com/a\n\n<!-- align=center -->\nT\n\n```\na[0]';
    expect(words(code)).not.toContain('http');
  });

  it('reads a long comment that is not a marker at once', () => {
    const start = performance.now();
    keptToDoc(`<!-- src=https://a.com/?${'utm_source=abc&'.repeat(60)} copied here -->\n\ntext`);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('leaves out a marker that does not fit its block', () => {
    const list = canon(keptToDoc('<!-- pullQuote source=A -->\n> a\n>\n> - b\n> - c'));
    expect(list).toEqual(canon(markdownToDoc('> a\n>\n> - b\n> - c')));
    expect(canon(keptToDoc('<!-- level=9 -->\n# x'))).toEqual(canon(markdownToDoc('# x')));
    expect(canon(keptToDoc('<!-- align=center foo=1 -->\nx'))).toEqual(canon(page(p('x'))));
    expect(canon(keptToDoc('<!-- src=/b.png -->\n![a](/a.png)'))).toEqual(canon(markdownToDoc('![a](/a.png)')));
  });

  it('takes only known alignments, and leaves the syntax alone in code', () => {
    expect(keptToDoc('<!-- align="left; color: red" -->\na').content?.[0].attrs?.textAlign).toBeNull();
    const code = '```html\n<!-- align=center -->\n<!-- columns -->\n```\n\nend';
    expect(canon(keptToDoc(code))).toEqual(canon(markdownToDoc(code)));
  });
});

describe('kept Markdown: pages of the rich format', () => {
  const dir = join(ROOT, 'json');
  /** A reference is stored by name, as before. */
  const byName = (doc: string) =>
    doc.replace(/,?\s*"(?:pageId|targetBlockId|targetLabel)": "[^"]*"/g, '').replace(/\{\s*,/g, '{');
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    it(name, () => {
      survives(JSON.parse(byName(readFileSync(join(dir, name), 'utf8'))) as JSONContent);
    });
  }
});

describe('kept Markdown: plain pages', () => {
  const dir = join(ROOT, 'md');
  /** What the plain flavour loses in these, and the page now keeps. */
  const kept: Record<string, string> = {
    'code-fence-tilde.md': '````md',
    // a comment that did not come through the idea page's own reader is words there: written so it stays visible
    'html-comments.md': '&lt;!-- keep me -->',
    'html-comments-edges.md': '&lt;!-- x\\|y -->',
    'html-inline.md': '<u>underline</u>',
    'lists-bullet.md': '<!-- -->',
    'math-dollars.md': 'Escaped \\$x\\$ stays.',
    'paragraphs.md': '&nbsp;',
  };
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.md') && !f.endsWith('.out.md'))) {
    it(name, () => {
      const md = readFileSync(join(dir, name), 'utf8');
      const doc = markdownToDoc(md);
      // the idea page marks a comment it read with an invisible sign, so that it is written back raw
      const unmarked = JSON.parse(JSON.stringify(keptToDoc(md)).replaceAll(COMMENT_MARK, '')) as JSONContent;
      expect(canon(unmarked)).toEqual(canon(doc));
      if (kept[name]) expect(write(doc)).toContain(kept[name]);
      else expect(write(doc)).toBe(docToMarkdown(doc));
    });
  }
});

describe('kept Markdown: code and words in lists (gh-428)', () => {
  const trip = (md: string) => docToKept(keptSchema().nodeFromJSON(keptToDoc(md)));
  /** The words of every code block, in order. */
  const code = (n: JSONContent): string[] =>
    n.type === 'codeBlock' ? [(n.content ?? []).map((c) => c.text ?? '').join('')] : (n.content ?? []).flatMap(code);

  it.each([
    ['under a numbered item', '1. a\n   ```\n   k:\n     v\n   ```', 'k:\n  v'],
    ['under a bullet in a numbered list', '1. a\n   - b\n     ```\n     x\n     ```', 'x'],
    ['under a bullet in a list from 10', '10. a\n    - b\n\n      ```\n      x\n      ```', 'x'],
    ['first in a numbered item', '1. ```\n   k:\n     v\n   ```', 'k:\n  v'],
    ['first in a bullet, wide marker', '-   ```\n    x\n      y\n    ```', 'x\n  y'],
    ['first in a bullet of a bullet', '- - ```\n    x\n    ```', 'x'],
    ['first in a quoted bullet', '> - ```\n>   x\n>   ```', 'x'],
  ])('stays as written %s, save after save', (_, md, words) => {
    let text = md;
    for (let i = 0; i < 3; i += 1) {
      expect(code(keptToDoc(text))).toEqual([words]);
      text = trip(text);
    }
  });

  it('keeps inline code at the start of an item on its line', () => {
    expect(trip('- ```inline``` words')).toBe('- `inline` words');
  });

  it('keeps the formatting of a numbered item, and a box in it as words', () => {
    expect(trip('1. **a** `b`\n2. c')).toBe('1. **a** `b`\n2. c');
    expect(keptToDoc('1. [ ] x').content?.[0].type).toBe('orderedList');
    expect(trip('1. [ ] x')).toContain('x');
    expect(trip('1. [ ] x')).toContain('[');
  });

  it('keeps the formatting of the words after a stray "<!"', () => {
    expect(trip('if a <!b then **bold** stays')).toContain('**bold**');
  });

  it.each([
    ['with empty lines between', '1. [ ] a\n\n2. [x] b', 2],
    ['nested', '1. a\n   1. [ ] x\n\n   2. [x] y', 2],
    ['with a second paragraph', '1. [ ] a\n\n   more\n2. [x] b', 2],
  ])('keeps every box of a numbered list %s', (_, md, boxes) => {
    // still a box for every other reader of the page, not the escaped words of one
    expect(trip(trip(md)).match(/\d\. \[[ x]\]/g)).toHaveLength(boxes);
  });

  it('keeps a numbered list that starts on the line of a bullet', () => {
    const saved = trip(trip('- 1. a\n  2. b\n- c'));
    expect(saved).toContain('2. b');
    expect(saved).not.toContain('\\.');
  });

  it.each([['1. 1. a\n   2. b'], ['1. x\n2. 1. a\n   2. b']])('keeps a list that starts on its number: %j', (md) => {
    const items = (n: JSONContent): number =>
      (n.type === 'listItem' ? 1 : 0) + (n.content ?? []).reduce((sum, c) => sum + items(c), 0);
    expect(items(keptToDoc(trip(md)))).toBe(md.match(/\d\. /g)!.length);
  });
});

describe('a code block opened on the line of a task box (gh-428)', () => {
  const codeOf = (n: JSONContent): string[] => [
    ...(n.type === 'codeBlock' ? [`${n.attrs?.language ?? ''}:${(n.content ?? []).map((t) => t.text).join('')}`] : []),
    ...(n.content ?? []).flatMap(codeOf),
  ];

  it.each([
    ['numbered', '1. [ ] ```js\n   const a = 1;\n   ```\n2. [x] two', 'js:const a = 1;'],
    ['bulleted', '- [ ] ```js\n  const a = 1;\n  ```', 'js:const a = 1;'],
    ['nested, with tildes', '- a\n  - [x] ~~~\n    x\n    ~~~', ':x'],
    ['quoted', '> - [ ] ```js\n>   x\n>   ```', 'js:x'],
  ])('is one code block: %s', (_, md, code) => {
    expect(codeOf(keptToDoc(md))).toEqual([code]);
    const saved = write(keptToDoc(md));
    expect(codeOf(keptToDoc(saved))).toEqual([code]);
    expect(saved).not.toContain('\\`');
    expect(write(keptToDoc(saved))).toBe(saved);
  });

  it.each([
    ['a box under a marker with three spaces', '*   [x] ```\n    x\n    ```\n*   [ ] two', ':x'],
    ['a marker with three spaces', '-   [ ]\n    ```\n    x\n    ```', ':x'],
    ['a marker with two spaces', '-  [ ] ```\n    x\n    ```', ':x'],
    ['code further in than its fence', '1. [ ] ```js\n       x\n           y\n       ```\n2. two', 'js:x\n    y'],
    ['a fence further in than the words', '- a\n    ```\n    x\n    ```\n- b', ':x'],
    ['a fence behind a tab', '- a\n\t```\n\tx\n\t```\n- b', ':x'],
    ['a fence far under a number', '1. a\n      ```\n      x\n      ```', ':x'],
    ['a fence further in, quoted', '> - a\n>     ```\n>     x\n>     ```', ':x'],
    ['a fence under an empty line', '*   a\n\n    ```\n    x\n    ```', ':x'],
  ])('keeps the code of %s', (_, md, code) => {
    expect(codeOf(keptToDoc(md))).toEqual([code]);
    const saved = write(keptToDoc(md));
    expect(codeOf(keptToDoc(saved))).toEqual([code]);
    expect(write(keptToDoc(saved))).toBe(saved);
  });

  it.each([
    ['a struck word between tildes', '- [ ] ~~~old~~~ new\n\n<!-- align=center -->\nx', 'old'],
    ['words that name a fence', '- [ ] ``` is how a block starts\n\n<!-- align=center -->\nx', 'is how a block starts'],
  ])('leaves %s as words', (_, md, words) => {
    const doc = keptToDoc(md);
    expect(codeOf(doc)).toEqual([]);
    expect(JSON.stringify(doc)).toContain(words);
    expect(JSON.stringify(doc)).toContain('"textAlign":"center"');
  });

  it('leaves such a line alone inside a code block', () => {
    const md = '````md\n1. [ ] ```js\n   x\n   ```\n````';
    expect(write(keptToDoc(md))).toBe(md);
  });

  const F = '```';
  it.each([
    ['a quote in the item', `- step\n  > note\n\n  ${F}\n  x\n  ${F}\n- next`],
    ['a quote in a numbered item', `1. step\n   > note\n\n   ${F}\n   x\n   ${F}\n2. next`],
    ['a quote in a task', `- [ ] step\n  > note\n\n  ${F}\n  x\n  ${F}\n- [ ] next`],
    ['two markers on a number', `1. - a\n     ${F}\n     x\n     ${F}\n   - b\n2. c`],
    ['two bullets', `- - a\n    ${F}\n    x\n    ${F}\n  - b`],
  ])('leaves the code in its item after %s', (_, md) => {
    expect(codeOf(keptToDoc(md))).toEqual([':x']);
    const items = (n: JSONContent): boolean => n.type === 'codeBlock' || (n.content ?? []).some(items);
    // one list still holds everything, with the code inside it
    const blocks = keptToDoc(md).content!.filter((b) => b.type !== 'paragraph');
    expect(blocks).toHaveLength(1);
    expect(items(blocks[0])).toBe(true);
    const saved = write(keptToDoc(md));
    expect(keptToDoc(saved)).toEqual(keptToDoc(md));
  });

  it('keeps the levels of code whose closing fence is set in further', () => {
    expect(codeOf(keptToDoc(`- [ ] ${F}py\n    if a:\n        b\n        ${F}`))).toEqual(['py:if a:\n    b']);
  });

  it('takes fences shown in a quoted example for words of the example', () => {
    const md = `- > ${F}\`md\n  > - a\n  >     ${F}\n  >     q\n  >     ${F}\n  > ${F}\``;
    expect(codeOf(keptToDoc(md))).toEqual([`md:- a\n    ${F}\n    q\n    ${F}`]);
  });

  it('keeps a list nested after an unclosed block in an item', () => {
    const saved = write(keptToDoc('- a\n  ```\n  x\n\nafter\n\n- p\n\t- q'));
    expect(saved).toContain('- p\n  - q');
  });
});

describe('plain Markdown survives a save (gh-428)', () => {
  const save = (md: string) => write(keptToDoc(md));

  it.each([
    ['tabs in code under a numbered item', '1. step\n   ```\n   a\tb\n   \tc\n   ```'],
    ['tabs in code under a bullet', '- step\n  ```\n  a\tb\n  ```'],
    ['a heading on the line of a number', '1. # h\n2. z'],
    ['a bullet on the line of a number', '1. - a\n2. z'],
    ['numbers on the line of a bullet', '- 1. one\n  2. two'],
    ['the same in a quote', '> - 1. one\n>   2. two'],
    [
      'column and end lines with nothing to end',
      'Type <!-- column --> to start.\n\n<!-- column -->\n\n<!-- /block -->\n\n<!-- /columns -->',
    ],
  ])('keeps %s byte for byte', (_, md) => {
    expect(save(md)).toBe(md);
  });

  it('never leaves a stand-in for a tab outside code', () => {
    const md = 'text\n\n    ```\n\n![a\tb](x.png "t\tu") $a\tb$ words';
    expect(JSON.stringify(keptToDoc(md))).not.toContain('\uE000');
    expect(save(md)).toContain('a\tb');
  });

  it('keeps the level of a list under an empty number', () => {
    const saved = save('1.\n   - child\n2. after');
    expect(saved).toBe('1. - child\n2. after');
    expect(save(saved)).toBe(saved);
  });
});

describe('comments stay in place and typed signs stay (gh-428)', () => {
  const plain = (md: string) => docToMarkdown(markdownToDoc(md));
  const kept = (md: string) => write(keptToDoc(md));

  it.each([
    ['two comments on a line', '<!-- x --> w <!-- y --> z'],
    ['three comments on a line', '<!-- x --> w <!-- y --> z <!-- q --> r'],
    ['a comment in code after one', '<!-- x --> `<!-- y -->` z'],
  ])('keeps %s where they are, with a line after it', (_, line) => {
    // a line that starts with a comment is a block of its own, so a blank line follows it
    const saved = `${line}\n\nnext line`;
    for (const save of [plain, kept]) {
      expect(save(`${line}\nnext line`)).toBe(saved);
      expect(save(saved)).toBe(saved);
    }
  });

  it('keeps a comment that runs past the line of the first one', () => {
    expect(plain('<!-- x --> w <!-- y\n--> z\nnext line')).toBe('<!-- x --> w <!-- y\n--> z\n\nnext line');
  });

  it.each([
    'a \\$x$ b',
    'a \\$x\\$ b',
    'a \\$$x$$ b',
    '\\$a$ and $b$',
    '\\$x$y$',
    '\\==h== i',
    '\\====h== i',
    'costs \\$5 and $6',
    '\\$==a | b \\$ | \\==',
    '| w == $x\\==\\$ | \\==',
  ])('reads typed %s back as it was typed', (typed) => {
    const doc = page(p(typed));
    for (const back of [markdownToDoc(docToMarkdown(doc)), keptToDoc(write(doc))])
      expect(canon(back)).toEqual(canon(doc));
  });

  it.each([
    ['bold', p('a \\$x ', text('y', 'bold'), ' z$ b')],
    ['a link', p('\\$x ', text('y', { type: 'link', attrs: { href: 'https://x.io' } }), ' z$')],
    ['a highlight', p('a \\==x ', text('y', 'bold'), ' z== b')],
    ['a backslash before bold', p('\\', text('$x$', 'bold'))],
    ['a formula after', p('\\$5', { type: 'mathInline', attrs: { latex: 'z' } })],
    ['the display form', p('\\$$ x $$')],
  ])('keeps typed signs with %s between them', (_, block) => {
    const doc = page(block);
    expect(canon(markdownToDoc(docToMarkdown(doc)))).toEqual(canon(doc));
  });

  it('leaves a web address written as words, and code, as they are', () => {
    const md = docToMarkdown(page(p('\\==h== https://x.io/?a==b&c=$d ', text('echo \\$HOME', 'code'))));
    expect(md).toContain('https://x.io/?a==b&c=$d `echo \\$HOME`');
  });

  it('writes a block with no sign typed after a backslash as before', () => {
    expect(docToMarkdown(page(p('costs $5, a == b'), p('C:\\ x')))).toBe('costs $5, a == b\n\nC:\\\\ x');
  });

  it.each(['te <!-- c --> | a | b |', 'te<!-- c -->| a | b |', 'text <!-- c --> more <!-- d --> | a | b |'])(
    'keeps the comment of %s, which is no table header',
    (header) => {
      const md = `${header}\n| - | - |\n| 1 | 2 |`;
      for (const saved of [plain(md), kept(md)]) {
        for (const comment of header.match(/<!-- \w -->/g)!) expect(saved.split(comment)).toHaveLength(2);
        expect(saved).not.toMatch(/[\u2E00\u2E01\uE000]/);
      }
    },
  );
});
