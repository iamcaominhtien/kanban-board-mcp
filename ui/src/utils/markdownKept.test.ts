// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { docToMarkdown, editorSchema, markdownToDoc, seqIds } from '../richdoc';
import { docToKept, keptSchema, keptToDoc } from '../richdoc/kept';
import { htmlToMarkdown, markdownToHtml } from './markdownWysiwyg';

/** What a save of a ticket description writes after its editor read `md`. */
function ticket(md: string): string {
  const box = document.createElement('div');
  box.innerHTML = markdownToHtml(md);
  return htmlToMarkdown(box);
}

/** What a save of an idea's page writes after its editor read `md`. */
const page = (md: string) => docToKept(keptSchema().nodeFromJSON(keptToDoc(md)));

describe('a save of a ticket description keeps what was written', () => {
  it.each(['> [!NOTE]\n> x', '> [!IMPORTANT]\n> x', '5. five\n6. six', '````\n```\nx\n```\n````', 'a\nb'])('%j', (md) =>
    expect(ticket(md)).toBe(md),
  );

  it('keeps a wrapped list item one item', () => {
    expect(ticket('- one item\n  wrapped\n- two')).toBe('- one item wrapped\n- two');
  });
});

describe("a save of an idea's page keeps text that looks like a tag", () => {
  it.each(['press <u> key', 'a <sub> b', 'end </u> alone', 'if a<u and b>c'])('%j', (md) => {
    const saved = page(md);
    expect(saved).toBe(md.replace(/<(?=\/?[us])/g, '&lt;'));
    expect(page(saved)).toBe(saved);
  });
});

describe("a picture on an idea's page", () => {
  it("leaves a link to another local app's uploads as written", () => {
    const md = '[log](http://localhost:4173/uploads/x.txt)';
    expect(page(md)).toBe(md);
  });

  it('is stored without the host and port it was added through', () => {
    for (const host of ['http://127.0.0.1:8123', 'http://localhost:5001', window.location.origin])
      expect(page(`![a](${host}/uploads/a-0123456789ab.png)`)).toBe('![a](/uploads/a-0123456789ab.png)');
    expect(page('![a](https://example.com/uploads/a.png)')).toBe('![a](https://example.com/uploads/a.png)');
  });
});

describe('an address typed on an idea page, in a ticket description', () => {
  it.each(['https://x.example/a_b_c', 'https://x.example/?q=[1]&r=*2*'])('%j', (href) => {
    const md = docToKept(
      editorSchema().nodeFromJSON({
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }] },
        ],
      }),
    );
    const box = document.createElement('div');
    box.innerHTML = markdownToHtml(md);
    expect(box.querySelector('a')?.textContent).toBe(href);
    expect(htmlToMarkdown(box)).toBe(md);
  });
});

describe("a save of an idea's page keeps what somebody wrote", () => {
  it.each([
    'a\n\n<!-- keep me -->\n\nb',
    'a <!-- in line --> b',
    '<!-- multi\nline -->\n\nb',
    '- x\n\n  <!-- in a list -->',
    '> <!-- in a quote -->',
    '<!-- todo=fix -->\n\nb',
    '<!-- first --> then text',
    '**bold <!-- c --> text**',
    '<!-- align=center -->\ncentred\n\n<!-- note -->',
    '> [!IMPORTANT]\n> x',
    '> [!NOTE]\n> x',
    '> [!TIP]\n> x',
  ])('%j', (md) => {
    const saved = page(md);
    for (const part of md.match(/<!--[\s\S]*?-->|\[!\w+\]/g) ?? []) expect(saved).toContain(part);
    expect(page(saved)).toBe(saved);
  });

  it('writes plain ones byte for byte', () => {
    for (const md of ['a\n\n<!-- keep me -->\n\nb', 'a <!-- in line --> b', '> [!IMPORTANT]\n> x'])
      expect(page(md)).toBe(md);
  });

  it('writes a comment typed on the page as text', () => {
    const doc = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a <!-- typed --> b' }] }],
    };
    expect(docToKept(keptSchema().nodeFromJSON(doc))).toBe('a &lt;!-- typed --> b');
  });

  it('keeps an address with a lone parenthesis whole through the page and a ticket description', () => {
    for (const href of ['https://x.example/a)b', 'https://x.example/a(b']) {
      const text = { type: 'text', text: 'here', marks: [{ type: 'link', attrs: { href } }] };
      const doc = { type: 'doc', content: [{ type: 'paragraph', content: [text] }] };
      const saved = docToKept(keptSchema().nodeFromJSON(doc));
      const box = document.createElement('div');
      box.innerHTML = markdownToHtml(saved);
      expect(box.querySelector('a')?.getAttribute('href')).toBe(href.replace(/\(/g, '%28').replace(/\)/g, '%29'));
      expect(htmlToMarkdown(box)).toBe(saved);
    }
  });
});

describe('a callout with a title (gh-428)', () => {
  it('keeps the title on the marker line through a ticket description', () => {
    for (const md of ['> [!WARNING] Watch out\n> the bill', '> [!NOTE] Title only']) expect(ticket(md)).toBe(md);
    expect(ticket('> [!NOTE]\n> x')).toBe('> [!NOTE]\n> x');
  });
});

describe('dollars on an idea page (gh-428)', () => {
  it('leaves shell names as text and formulas as formulas', () => {
    const kinds = (md: string) => (keptToDoc(md).content?.[0].content ?? []).map((n) => n.type);
    expect(kinds('cd $HOME/$USER now')).not.toContain('mathInline');
    expect(kinds('area $x^2$, and $a$.')).toContain('mathInline');
    expect(page('cd $HOME/$USER now')).toBe('cd $HOME/$USER now');
  });
});

describe('nothing written is dropped by the reading', () => {
  const words = (md: string) => JSON.stringify(keptToDoc(md)).replace(/\u2063/g, '');
  const save = (md: string) => docToKept(keptSchema().nodeFromJSON(keptToDoc(md)));
  const inText = [
    'intro\n\n<!-- open\n\n## Problem\n\nlong text',
    'text\n<!-- never\nmore\n\nrest',
    '- a\n\n<!-- draft\n\nkeep',
    '<?php\necho 1;\n\nrest',
    '<!DOCTYPE html>\n\nx',
    '<![CDATA[x]]>',
    'a <?x?> b',
    'a <!--> b',
    'Vec<i> and <s> x',
    'a </b> c',
    '<!-- title=Plan -->\n\nx',
    '<!-- name=Ann type=note -->',
    '<!-- todo=x width=5 -->\nx',
  ];

  it.each(inText)('%j keeps every word, save after save', (md) => {
    const once = save(md);
    const squash = (t: string) => t.replace(/&lt;/g, '<').replace(/&nbsp;|\\|\s/g, '');
    expect(squash(once)).toBe(squash(md));
    expect(save(once)).toBe(once);
  });

  it('reads no fence or marker inside a comment of several lines', () => {
    const md = '<!--\n```\n-->\n\n<!-- align=center -->\nX';
    const once = save(md);
    expect(once).toBe(md);
    expect(save(once)).toBe(once);
  });

  it('stores no invisible sign once a comment is edited', () => {
    const doc = keptToDoc('a <!-- keep me --> b');
    const text = String(doc.content?.[0].content?.map((n) => n.text).join(''));
    const at = text.indexOf('me');
    const edited = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: text.slice(0, at) },
            { type: 'text', text: 'me', marks: [{ type: 'bold' }] },
            { type: 'text', text: text.slice(at + 2) },
          ],
        },
      ],
    };
    const stored = docToKept(keptSchema().nodeFromJSON(edited));
    expect(stored).not.toContain('\u2063');
    expect(stored.replace(/\\u2063/g, '')).toBe(stored);
    expect(words(stored)).toContain('keep');
  });
});

describe('a list item that starts with code', () => {
  const save = (md: string) => docToKept(keptSchema().nodeFromJSON(keptToDoc(md)));
  it.each(['1. ```bash\n   npm i\n   ```\n2. next', '- ```\n  x\n  ```'])('%j stays code, save after save', (md) => {
    const code = (text: string) => JSON.stringify(keptToDoc(text)).match(/"codeBlock".*?"text":"\s?([^"]*)"/)?.[1];
    const once = save(md);
    expect(code(once)).toBe(code(md));
    expect(code(md)).toMatch(/npm i|x/);
    const twice = save(once);
    expect(code(twice)).toBe(code(md));
    expect(save(twice)).toBe(twice);
  });
});

describe('a callout that only the JSON can hold', () => {
  it('keeps the word it was written with', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'callout',
          attrs: { kind: 'warning', marker: 'CAUTION' },
          content: [{ type: 'paragraph', attrs: { textAlign: 'center' }, content: [{ type: 'text', text: 'hot' }] }],
        },
      ],
    };
    const once = docToKept(keptSchema().nodeFromJSON(doc));
    expect(once).toContain('[!CAUTION]');
    expect(docToKept(keptSchema().nodeFromJSON(keptToDoc(once)))).toBe(once);
  });
});

describe('a comment over several lines is kept on a Docs page (gh-428)', () => {
  const docs = (md: string) => docToMarkdown(markdownToDoc(md, seqIds()));

  // a backtick that opens no code must not let the comment after it be dropped
  it.each(['[x](a`b) words <!-- one\ntwo --> and `code`', 'see http://a.b/` then <!-- one\ntwo --> ` end'])(
    '%j',
    (md) => expect(docs(md)).toContain('<!-- one\ntwo -->'),
  );

  // a comment over several lines is held only where it is part of one paragraph
  it.each([
    'a `<!-- one\n# two -->` b',
    'text `<!-- one\n- two -->` end',
    '1. a `<!-- x\n2. y -->` b',
    'a `<!-- one\n```\ntwo -->` b\n```',
  ])('leaves the blocks of %j as they are read without it', (md) => {
    const read = (text: string) => markdownToDoc(text, seqIds()).content?.map((b) => b.type);
    expect(read(md)).toEqual(read(md.replaceAll('<!--', '<!~~').replaceAll('-->', '~~>')));
  });

  // a comment that starts its line ends the paragraph, so it is no words of a code span
  it('never shows a comment block as code', () => {
    expect(docs('Use ` then\n<!-- one\ntwo -->\nand ` end')).not.toContain('<!-- one two -->');
  });

  // the line after the comment is matched against the shape of a table rule, which must not backtrack
  it('reads quickly a long line that only looks like a table rule', () => {
    const line = `| - ${'|   '.repeat(15)}x`;
    const started = performance.now();
    expect(docs(`[x](a\`b) words <!-- one\ntwo --> and \`code\`\n${line}`)).toContain('one');
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('reads a comment that is code as the code it is', () => {
    expect(docs('a `<!-- one\ntwo -->` b')).toBe('a `<!-- one two -->` b');
    expect(docs('> `<!-- one\n> two -->`')).toBe('> `<!-- one two -->`\n');
  });
});
