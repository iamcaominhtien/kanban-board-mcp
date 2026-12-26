// @vitest-environment jsdom
/** What the readers that go over a page once give: the same words as before, however long or unfinished the input. */
import { describe, expect, it } from 'vitest';
import { markdownToDoc, seqIds } from '.';
import { quotedTitle } from './extensions/link';
import { hideComments } from './htmlComments';
import { docToKept, keptSchema, keptToDoc } from './kept';
import { listFences } from './listFences';

/** The words of the first paragraph with the marks of each run, as `words:mark+mark`. */
const runs = (md: string) =>
  (markdownToDoc(md, seqIds()).content![0].content ?? []).map(
    (n) => `${n.text}:${(n.marks ?? []).map((m) => m.type).join('+')}`,
  );

describe('code in a highlight', () => {
  it.each([
    ['==a `=` b==', ['a :highlight', '=:code+highlight', ' b:highlight']],
    ['==Việt `a=b` 中文==', ['Việt :highlight', 'a=b:code+highlight', ' 中文:highlight']],
    ['==a ``=`=`` b==', ['a :highlight', '=`=:code+highlight', ' b:highlight']],
    ['==a `b== c', ['a `b:highlight', ' c:']],
    ['==a ` b==', ['a ` b:highlight']],
    ['==a \\`=\\` b==', ['==a `=` b==:']],
    ['==[x](http://a.co/?q=1) y==', ['x:link+highlight', ' y:highlight']],
  ])('reads %s', (md, expected) => {
    expect(runs(md)).toEqual(expected);
  });
});

describe('code blocks in lists', () => {
  it.each([
    [
      ['10. Việt', '   ```', '   中文', '   ```'],
      ['10. Việt', '```', '中文', '```'],
    ],
    [
      ['> 10. a', '>    ```js', '>    x   ', '>    ```'],
      ['> 10. a', '> ```js', '> x   ', '> ```'],
    ],
    [
      ['- a', ' ```', ' x', ' ```'],
      ['- a', '```', 'x', '```'],
    ],
  ])('moves %j', (lines, expected) => {
    expect(listFences(lines)).toEqual(expected);
  });

  it.each([
    [['1. a', '  ```', '  chưa đóng']],
    [['- [ ] ```', '  x', '```']],
    [['100. a', '    ~~~', '', '    b', '    ~~~', 'c']],
    [['-   ', '```', '']],
  ])('leaves %j', (lines) => {
    expect(listFences(lines)).toEqual(lines);
  });

  it('reads long runs of spaces and quote marks at once', () => {
    const lines = ['- a', '  ```', `x${' '.repeat(100_000)}y`, `${'> '.repeat(50_000)}z`];
    const started = performance.now();
    expect(listFences(lines)).toHaveLength(lines.length);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('comments held aside', () => {
  const held = (n: number) => `\u2E00\uE000${n}\u2E01`;

  it.each([
    ['Việt <!-- ghi chú --> 中文', `Việt ${held(0)} 中文`],
    // an unclosed one is left as words: a sign between its marks keeps it from being read as a tag
    ['a <!-- chưa đóng', 'a <!\uE000-- chưa đóng'],
    ['`<!-- c -->` x <!-- d -->', `\`${held(0)}\` x ${held(1)}`],
    ['- <!-- a\n  b --> c', `- ${held(0)} c`],
    ['> <!-- a\n> b --> c\n\n| x <!-- y -->', `> ${held(0)} c\n\n| x ${held(1)}`],
  ])('holds those of %j', (md, expected) => {
    expect(hideComments(md).md).toBe(expected);
  });
});

describe('kept Markdown', () => {
  it('reads every attribute of a tag', () => {
    const md = '<span data-color="red" data-font-size="12" data-font-family="serif">Việt 中文</span>';
    expect(keptToDoc(md).content![0].content![0].marks).toEqual([
      { type: 'textStyle', attrs: { color: 'red', fontSize: 12, fontFamily: 'serif' } },
    ]);
  });

  it('writes the stored hash of a block with characters outside the first plane', () => {
    const cell = (type: string, text: string, colspan = 1) => ({
      type,
      attrs: { colspan },
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    });
    const doc = keptSchema().nodeFromJSON({
      type: 'doc',
      content: [
        {
          type: 'table',
          content: [
            { type: 'tableRow', content: [cell('tableHeader', 'Việt 😀 中文 𠮷', 2)] },
            { type: 'tableRow', content: [cell('tableCell', 'a'), cell('tableCell', 'b')] },
          ],
        },
      ],
    });
    const md = docToKept(doc);
    expect(md).toContain('<!-- block lines=3 hash=3dcfb90 ');
    expect(keptToDoc(md).content![0].content![0].content![0].attrs).toEqual({ colspan: 2 });
  });

  it('drops the blank lines before and the white space after a page', () => {
    const paragraphs = keptToDoc('\n \n\t\nchữ   \n\n \u3000').content!.map((p) => p.content![0].text);
    expect(paragraphs).toEqual(['chữ   ', ' \u3000']);
  });
});

describe('a link title', () => {
  it.each([
    ['Việt', '"Việt"'],
    ['nói "a"', `'nói "a"'`],
    [`it's "a"`, String.raw`"it's \"a\""`],
    // one before punctuation and one at the end are written twice
    ['a\\. b\\', '"a\\\\. b\\\\"'],
  ])('quotes %s', (title, expected) => {
    expect(quotedTitle(title)).toBe(expected);
  });
});
