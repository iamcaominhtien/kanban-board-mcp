// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyLive } from './live';
import {
  annotate,
  applyEdits,
  EditError,
  History,
  insert,
  move,
  readPage,
  remove,
  setStyle,
  setText,
  type Change,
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
