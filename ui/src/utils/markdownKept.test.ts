// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { editorSchema } from '../richdoc';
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
      expect(box.querySelector('a')?.getAttribute('href')).toBe(href.replace('(', '%28').replace(')', '%29'));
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
