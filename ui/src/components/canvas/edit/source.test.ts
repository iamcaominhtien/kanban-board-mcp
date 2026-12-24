// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyLive } from './live';
import {
  annotate,
  applyEdits,
  EditError,
  History,
  invertEdits,
  insert,
  move,
  readPage,
  remove,
  setStyle,
  setText,
  together,
  type Change,
  wrap,
} from './source';

const fixture = (name: string) => readFileSync(`src/components/canvas/edit/spike/fixtures/${name}`, 'utf8');

/** The fixtures the spike labels static (run.mjs measures and prints the labels). */
const STATIC = [
  'Canvas.dc.html',
  'AiTeam.dc.html',
  'TicketCard.dc.html',
  'foundations.html',
  'states.html',
  'multi-file/index.html',
  'malformed.html',
  'kb-edits.html',
  'responsive.html',
];

const idOf = (source: string, test: (tag: string, attrs: Record<string, string>) => boolean) =>
  readPage(source).elements.findIndex((el) =>
    test(el.tagName, Object.fromEntries(el.attrs.map((a) => [a.name, a.value]))),
  );
const tag = (source: string, name: string) => idOf(source, (t) => t === name);
const after = (source: string, c: Change) => applyEdits(source, c.edits);

/** A seeded random number, so a failing run can be repeated. */
function random(seed: number) {
  let s = seed;
  return (n: number) => {
    s = (s * 48271) % 2147483647;
    return s % n;
  };
}

/** One random operation that the page accepts and that changes it. */
function randomChange(source: string, next: (n: number) => number, kind: number): Change {
  const page = readPage(source);
  for (let attempt = 0; attempt < 500; attempt++) {
    const id = next(page.elements.length);
    const other = next(page.elements.length);
    try {
      const c =
        kind === 0
          ? setText(source, id, `Chữ mới ${attempt} <&>`, page.elements[id].childNodes.length > 1 ? 0 : null)
          : kind === 1
            ? setStyle(source, id, ['color', 'margin-top', 'width'][next(3)], `${next(200)}px`)
            : kind === 2
              ? insert(source, id, 0, `<div class="n">mới ${attempt}</div>`)
              : kind === 3
                ? move(source, id, other, 0)
                : remove(source, id);
      if (c.edits.length && after(source, c) !== source) return c;
    } catch (e) {
      if (!(e instanceof EditError)) throw e;
    }
  }
  throw new Error(`no operation of kind ${kind} was accepted`);
}

describe('1. an operation changes only its own range', () => {
  const page = `<!doctype html>\r\n<body>\r\n  <h1 class="t">Sign in</h1>\r\n  <ul><li>a<li>b</ul>\r\n</body>`;

  it('sets a style, as in the ticket', () => {
    const source = '<h1 class="t">Sign in</h1>';
    expect(after(source, setStyle(source, tag(source, 'h1'), 'color', '#2e6f40'))).toBe(
      '<h1 class="t" style="color: #2e6f40">Sign in</h1>',
    );
  });

  it('replaces only the words', () => {
    expect(after(page, setText(page, tag(page, 'h1'), 'Đăng nhập 😀'))).toBe(
      page.replace('>Sign in<', '>Đăng nhập 😀<'),
    );
  });

  it('keeps <b> and <a> around the run of text that changes', () => {
    const source = '<p>Read <b>this</b> and <a href="#x">that</a> now</p>';
    const id = tag(source, 'p');
    expect(after(source, setText(source, id, ' or <that> ', 1))).toBe(source.replace(' and ', ' or &lt;that&gt; '));
    expect(() => setText(source, id, 'all of it')).toThrow(EditError);
  });

  it('keeps emoji and a byte order mark before the change', () => {
    const source = '﻿<p>😀😀 Việt</p>\r\n<h1>Old</h1>';
    expect(after(source, setText(source, tag(source, 'h1'), 'New'))).toBe(source.replace('Old', 'New'));
  });

  it.each([
    ['<p style="color:red; margin : 0">x</p>', 'color', 'blue', '<p style="color:blue; margin : 0">x</p>'],
    ["<p style='a: 1'>x</p>", 'font-family', "'Inter'", "<p style='a: 1; font-family: &#39;Inter&#39;'>x</p>"],
    [
      '<p style="background: url(&quot;a;b.png&quot;); color: red">x</p>',
      'color',
      'blue',
      '<p style="background: url(&quot;a;b.png&quot;); color: blue">x</p>',
    ],
    ['<p style=color:red>x</p>', 'color', 'blue', '<p style="color:blue">x</p>'],
    ['<p style="color: red !important">x</p>', 'color', 'blue', '<p style="color: blue !important">x</p>'],
    [
      '<p style="margin-left: 1px; margin: 0">x</p>',
      'margin-left',
      '4px',
      '<p style="margin-left: 1px; margin: 0; margin-left: 4px">x</p>',
    ],
    ['<p id="a" style="color: red">x</p>', 'color', null, '<p id="a">x</p>'],
    ['<br data-x />', 'width', '1px', '<br data-x style="width: 1px" />'],
  ])('%s: %s = %s', (source, prop, value, expected) => {
    expect(after(source, setStyle(source, readPage(source).elements.length - 1, prop, value))).toBe(expected);
  });

  it('refuses a value that would start another declaration', () => {
    expect(() => setStyle('<p>x</p>', 0, 'color', 'red; display: none')).toThrow(EditError);
    expect(() => setStyle('<p>x</p>', 0, 'color;x', 'red')).toThrow(EditError);
  });

  it('inserts, moves and removes without touching the rest', () => {
    const list = tag(page, 'ul');
    const li = tag(page, 'li');
    expect(after(page, insert(page, list, 1, '<li>mid</li>'))).toBe(page.replace('<li>b', '<li>mid</li><li>b'));
    // <li> written without its end tag gets one, so that it can stand elsewhere
    expect(after(page, move(page, li, list, 1))).toBe(page.replace('<li>a<li>b', '<li>b<li>a</li>'));
    expect(after(page, remove(page, li))).toBe(page.replace('<li>a', ''));
  });

  it('keeps the bytes of a malformed page outside the edited element', () => {
    const source = fixture('malformed.html');
    const id = tag(source, 'span');
    const out = after(source, setStyle(source, id, 'color', 'blue'));
    expect(out).toBe(source.replace("style='color:#a33;'", "style='color:blue;'"));
  });

  it('refuses a change that would rearrange the page around it', () => {
    const source = '<body><p>text</p></body>';
    expect(() => insert(source, tag(source, 'p'), 0, '<div>block</div>')).toThrow(EditError);
    const tangled = '<b>1<i>2</b>3</i>';
    expect(() => remove(tangled, tag(tangled, 'b'))).toThrow(EditError);
  });

  it('refuses to move an element into itself', () => {
    const source = '<div><section><p>x</p></section></div>';
    expect(() => move(source, tag(source, 'div'), tag(source, 'section'), 0)).toThrow(EditError);
  });
});

/** The page as a tree of tags, attributes and words; blank text and split text do not count, nor do the edit ids. */
function dom(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? '';
  const el = node as Element;
  const attrs = Array.from(el.attributes ?? [])
    .filter((a) => !a.name.startsWith('data-kb-'))
    .map((a) => `${a.name}=${a.value}`)
    .sort();
  const kids: string[] = [];
  let text = '';
  for (const child of Array.from((el as HTMLTemplateElement).content?.childNodes ?? el.childNodes)) {
    if (child.nodeType === 3) text += child.textContent;
    else if (child.nodeType === 1) {
      if (text.trim()) kids.push(JSON.stringify(text.trim()));
      text = '';
      kids.push(dom(child));
    }
  }
  if (text.trim()) kids.push(JSON.stringify(text.trim()));
  return `<${el.localName} ${attrs}>${kids.join('')}</>`;
}

const parsed = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('2. a live edit gives the page that reloading the patched text gives', () => {
  it.each(STATIC)('%s', (name) => {
    const source = fixture(name);
    const next = random(7);
    for (let kind = 0; kind < 5; kind++) {
      const change = randomChange(source, next, kind);
      const live = parsed(annotate(source));
      applyLive(live, change.live);
      expect(dom(live.documentElement), `kind ${kind}`).toBe(dom(parsed(after(source, change)).documentElement));
    }
  });
});

/** Where every element of a page sits, and what its attributes are. */
const places = (source: string) =>
  readPage(source).elements.map((el) => {
    const loc = el.sourceCodeLocation!;
    const at = (l?: { startOffset: number; endOffset: number } | null) => (l ? [l.startOffset, l.endOffset] : null);
    const attrs = Object.entries(loc.attrs ?? {}).map(([k, v]) => [k, ...at(v)!]);
    return JSON.stringify([el.tagName, el.attrs, at(loc.startTag), at(loc.endTag), attrs.sort()]);
  });

describe('a page kept after a style change is the page read again', () => {
  it.each(['multi-file/index.html', 'malformed.html', 'TicketCard.dc.html', 'kb-edits.html', 'states.html'])(
    '%s',
    (name) => {
      let source = fixture(name);
      const next = random(99);
      for (let i = 0; i < 30; i++) {
        const id = next(readPage(source).elements.length);
        // A new declaration, a longer and a shorter value, and the removal of the whole attribute
        for (const [prop, value] of [
          ['width', '1px'],
          ['width', '1234px'],
          ['width', '2px'],
          ['width', null],
        ] as const) {
          source = after(source, setStyle(source, id, prop, value));
          const kept = places(source);
          readPage(' '); // forget it
          expect(kept).toEqual(places(source));
        }
      }
    },
    60_000,
  );
});

/** The page with its ids, adjacent text joined: what the edit copy must still be after many changes. */
function numbered(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? '';
  const el = node as Element;
  const kids: string[] = [];
  let text = '';
  for (const child of Array.from((el as HTMLTemplateElement).content?.childNodes ?? el.childNodes)) {
    if (child.nodeType === 3) text += child.textContent;
    else if (child.nodeType === 1) {
      if (text.trim()) kids.push(JSON.stringify(text.trim()));
      text = '';
      kids.push(numbered(child));
    }
  }
  if (text.trim()) kids.push(JSON.stringify(text.trim()));
  return `<${el.localName}#${el.getAttribute('data-kb-id')}>${kids.join('')}</>`;
}

/** Make changes one after another on one live page and on the text, and compare ids and words after each. */
function follow(source: string, changes: ((s: string) => Change)[]) {
  const live = parsed(annotate(source));
  let current = source;
  changes.forEach((make, step) => {
    const change = make(current);
    current = after(current, change);
    applyLive(live, change.live);
    expect(numbered(live.documentElement), `step ${step}`).toBe(numbered(parsed(annotate(current)).documentElement));
  });
  return { current, live };
}

describe('2. the edit copy stays in step over many changes', () => {
  it.each(['multi-file/index.html', 'malformed.html', 'responsive.html', 'kb-edits.html', 'TicketCard.dc.html'])(
    '%s',
    (name) => {
      const next = random(5);
      follow(
        fixture(name),
        Array.from({ length: 30 }, (_v, i) => (s: string) => randomChange(s, next, [2, 3, 0, 4, 1][i % 5])),
      );
    },
    60_000,
  );

  it('keeps the ids right with crossed tags, an added table and a script-removed element', () => {
    const crossed = '<body><p>Second <b>bold <i>both</b> italic</i> done</p><h1>One</h1><h2>Two</h2></body>';
    follow(crossed, [
      (s) => move(s, tag(s, 'h2'), tag(s, 'body'), 1),
      (s) => setText(s, tag(s, 'h1'), 'changed'),
      (s) => insert(s, tag(s, 'body'), 0, '<table><tr><td>c</td></tr></table>'),
      (s) => remove(s, tag(s, 'h1')),
    ]);
    const source = '<body><div>loading</div><h1>Title</h1><p>keep</p></body>';
    const live = parsed(annotate(source));
    live.querySelector('div')!.remove();
    const added = insert(source, tag(source, 'body'), 3, '<span>new</span>');
    applyLive(live, added.live);
    const second = after(source, added);
    applyLive(live, remove(second, tag(second, 'h1')).live);
    expect(live.body.textContent).toBe('keepnew');
  });

  it('counts runs of text as the reloaded page does', () => {
    const source = '<p>One <b>two</b> three <i>four</i> five</p>';
    const { current } = follow(source, [(s) => remove(s, tag(s, 'b')), (s) => setText(s, tag(s, 'p'), ' 3 ', 1)]);
    expect(current).toBe('<p>One  three <i>four</i> 3 </p>');
    follow('<p>a<b></b>c</p>', [(s) => setText(s, tag(s, 'p'), '', 0), (s) => setText(s, tag(s, 'p'), 'C', 0)]);
  });

  it('takes pasted Windows line breaks', () => {
    expect(after('<p>x</p>', setText('<p>x</p>', 0, 'a\r\nb'))).toBe('<p>a\nb</p>');
  });

  it('does not move a drawing out of its svg', () => {
    const source = '<body><svg><rect></rect></svg><div></div></body>';
    expect(() => move(source, tag(source, 'rect'), tag(source, 'div'), 0)).toThrow(EditError);
  });
});

describe('pages a tester broke', () => {
  it('edits a page that starts with a byte order mark', () => {
    const source = '\uFEFF<!doctype html><html><head></head><body><p>a</p></body></html>';
    const out = after(source, insert(source, tag(source, 'body'), 1, '<p>b</p>'));
    expect(out).toBe(source.replace('</body>', '<p>b</p></body>'));
  });

  it('leaves </body> where it is when the last element was never closed', () => {
    const source = '<body>\n<h1>T</h1>\n<p>bye\n</body>\n</html>';
    expect(after(source, remove(source, tag(source, 'p')))).toBe('<body>\n<h1>T</h1>\n</body>\n</html>');
    expect(after(source, move(source, tag(source, 'p'), tag(source, 'body'), 0))).toBe(
      '<body>\n<p>bye\n</p><h1>T</h1>\n</body>\n</html>',
    );
  });

  it('writes a value that shows under an important shorthand', () => {
    const source = '<p style="margin: 0 !important">x</p>';
    expect(after(source, setStyle(source, 0, 'margin-left', '4px'))).toBe(
      '<p style="margin: 0 !important; margin-left: 4px !important">x</p>',
    );
  });

  it.each([
    '<div><h2>Orders</h2>Latest<table>\n<!-- rows --> {{rows}}<tr><td>1</td></tr></table></div>',
    '<div><table>Loose<tr><td>1</td></tr>tail</table></div>',
  ])('never drops a table to change loose words: %s', (source) => {
    const texts = readPage(source).elements[0].childNodes.filter((n) => n.nodeName === '#text').length;
    for (let child = 0; child < texts; child++) {
      try {
        const out = after(source, setText(source, 0, 'new', child));
        expect(out).toContain('<table>');
        expect(out).toContain('<td>1</td>');
      } catch (e) {
        expect(e).toBeInstanceOf(EditError);
      }
    }
  });

  it('refuses markup with a comment that never ends', () => {
    expect(() => insert('<div></div>', 0, 0, '<b>x</b><!--')).toThrow(EditError);
  });

  it('does not take /* inside url() for a comment', () => {
    const source = '<p style="background: url(//x/*.png); color: red">x</p>';
    expect(after(source, setStyle(source, 0, 'background', 'none'))).toBe(
      '<p style="background: none; color: red">x</p>',
    );
  });

  it('makes several changes one step', () => {
    const history = new History('<p>x</p>');
    history.push(together(history.source, [(s) => setStyle(s, 0, 'left', '1px'), (s) => setStyle(s, 0, 'top', '2px')]));
    expect(history.source).toBe('<p style="left: 1px; top: 2px">x</p>');
    history.undo();
    expect(history.source).toBe('<p>x</p>');
  });
});

describe('a style change never loses another one or breaks the tag', () => {
  const one = (source: string, prop: string, value: string | null) => after(source, setStyle(source, 0, prop, value));

  it('reads an apostrophe inside quotes written as entities', () => {
    const source = `<p style="background: url(&quot;it's.png&quot;); color: red; font-family: 'Inter'; margin: 0">x</p>`;
    expect(one(source, 'background', 'none')).toBe(
      `<p style="background: none; color: red; font-family: 'Inter'; margin: 0">x</p>`,
    );
  });

  it('keeps the tag a tag', () => {
    expect(one('<p style="color:red"class=a>x</p>', 'color', null)).toBe('<p class=a>x</p>');
    expect(one('<p style=font-family:"Inter">x</p>', 'color', 'blue')).toBe(
      '<p style="font-family:&quot;Inter&quot;; color: blue">x</p>',
    );
  });

  it('writes after a shorthand that would override it', () => {
    expect(one('<p style="left: 1px; inset: 0">x</p>', 'left', '4px')).toBe(
      '<p style="left: 1px; inset: 0; left: 4px">x</p>',
    );
  });

  it.each(['rgb(1,2,3', '"Inter', 'blue /*', 'blue \\', 'red)', 'a; b: c'])('refuses the open value %s', (value) => {
    expect(() => setStyle('<p>x</p>', 0, 'color', value)).toThrow(EditError);
  });
});

describe('3. fifty changes, fifty undos and fifty redos', () => {
  it.each(['multi-file/index.html', 'malformed.html', 'responsive.html', 'kb-edits.html', 'TicketCard.dc.html'])(
    '%s returns the same bytes',
    (name) => {
      const original = fixture(name);
      const history = new History(original);
      const next = random(2024);
      // Every kind in turn; removing is the least frequent so the page does not run out of elements
      for (let i = 0; i < 50; i++) history.push(randomChange(history.source, next, [0, 1, 2, 3, 2, 4, 1][i % 7]));
      const edited = history.source;
      expect(edited).not.toBe(original);
      for (let i = 0; i < 50; i++) expect(history.undo()).toBe(true);
      expect(history.undo()).toBe(false);
      expect(Buffer.from(history.source).equals(Buffer.from(original))).toBe(true);
      for (let i = 0; i < 50; i++) expect(history.redo()).toBe(true);
      expect(history.redo()).toBe(false);
      expect(Buffer.from(history.source).equals(Buffer.from(edited))).toBe(true);
    },
    60_000,
  );
});

describe('wrap puts an element inside a new one', () => {
  it('only the two tags are added, the edit copy matches a reload, and it can be undone', () => {
    const source = '<main>\n  <h1 class="t">Sign in</h1>\n  <p>Welcome</p>\n</main>';
    const change = wrap(source, tag(source, 'h1'), '<div style="display:flex">');
    const next = after(source, change);
    expect(next).toBe(
      '<main>\n  <div style="display:flex"><h1 class="t">Sign in</h1></div>\n  <p>Welcome</p>\n</main>',
    );
    expect(applyEdits(next, invertEdits(change.edits))).toBe(source);
    const copy = new DOMParser().parseFromString(annotate(source), 'text/html');
    applyLive(copy, change.live);
    const reloaded = new DOMParser().parseFromString(annotate(next), 'text/html');
    expect(dom(copy.body)).toBe(dom(reloaded.body));
  });

  it('a wrapper that would break the page apart is refused', () => {
    const source = '<p>Read <b>this</b></p>';
    expect(() => wrap(source, tag(source, 'b'), '<div>')).toThrow(EditError);
    expect(() => wrap(source, tag(source, 'b'), '<br>')).toThrow(EditError);
  });
});

describe('a style written with a great many comments', () => {
  it('is read at once', () => {
    // nothing after the comments is a declaration: a comment that could end at a later "*/" tried every split
    const source = `<p style="${'/**/'.repeat(40)} red">x</p>`;
    const started = performance.now();
    const { edits } = setStyle(source, 0, 'color', 'blue');
    expect(applyEdits(source, edits)).toContain('color: blue');
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
