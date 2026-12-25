// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyTracked } from './live';
import { backInLine, dropAt, movedFreely, stepPlace, writtenIndex } from './drop';
import { nameOf } from './names';
import { kindWords } from './tree';
import { holdOn, snap } from './place';
import { runIn, typeOver } from './runs';
import { SIZES, followParts, placeOf, sizeAt, sizedParts, withSize } from './sizes';
import {
  annotate,
  applyEdits,
  duplicate,
  elementsWith,
  headBlock,
  invertEdits,
  readHeadBlock,
  readPage,
  reorder,
  type Change,
} from './source';

const load = (source: string) => new DOMParser().parseFromString(annotate(source), 'text/html');
const ids = (source: string, id: string) => elementsWith(source, 'id').get(id)!;
const after = (s: string, c: Change) => applyEdits(s, c.edits);

/** A page's elements with their attributes in one order. The sizes block needs no number: nobody can point at it. */
function shape(doc: Document): string {
  const copy = doc.documentElement.cloneNode(true) as Element;
  copy.querySelector(`[${SIZES}]`)?.removeAttribute('data-kb-id');
  [copy, ...copy.querySelectorAll('*')].forEach((el) => {
    const all = Array.from(el.attributes, (a) => [a.name, a.value]).sort();
    all.forEach(([n]) => el.removeAttribute(n));
    all.forEach(([n, v]) => el.setAttribute(n, v));
  });
  return copy.outerHTML;
}

/** The change gives the page that reading the new text gives, and both ways back give the old one. */
function holds(source: string, c: Change): string {
  const doc = load(source);
  const was = shape(doc);
  const undo = applyTracked(doc, c.live);
  const text = after(source, c);
  expect(shape(doc)).toBe(shape(load(text)));
  undo();
  expect(shape(doc)).toBe(was);
  expect(applyEdits(text, invertEdits(c.edits))).toBe(source);
  return text;
}

const CARDS = `<!doctype html>
<html><head><title>x</title></head><body>
<div class="list">
  <!-- one -->
  <div class="card" id="c1"><b>A</b></div>
  <!-- two -->
  <div class="card"   id="c2"><b>B</b></div>

  <!-- three -->
  <div class="card" id="c3"><b>C</b></div>
</div>
</body></html>`;

describe('things in a row or a column change places', () => {
  it('swaps only the two elements: comments and indentation stay where they were', () => {
    const text = holds(CARDS, reorder(CARDS, ids(CARDS, 'c2'), 0));
    const [a, b] = ['<div class="card" id="c1"><b>A</b></div>', '<div class="card"   id="c2"><b>B</b></div>'];
    expect(text).toBe(CARDS.replace(a, '@').replace(b, a).replace('@', b));
  });
  it('moves over several, and back', () => {
    const text = holds(CARDS, reorder(CARDS, ids(CARDS, 'c1'), 2));
    expect([...text.matchAll(/id="(c\d)"/g)].map((m) => m[1])).toEqual(['c2', 'c3', 'c1']);
    expect(holds(text, reorder(text, ids(text, 'c1'), 0))).toBe(CARDS);
  });
  it('moves only the element when loose words stand between', () => {
    const page = '<p>one <b id="x">X</b> two <i id="y">Y</i> three</p>';
    const text = holds(page, reorder(page, ids(page, 'y'), 0));
    expect(text).toBe('<p>one <i id="y">Y</i><b id="x">X</b> two  three</p>');
  });
  it('does nothing for the place it already has', () => {
    expect(reorder(CARDS, ids(CARDS, 'c2'), 1).edits).toEqual([]);
  });
});

describe('a copy of a part', () => {
  it('comes right after it and goes without the name nothing asks for', () => {
    const text = holds(CARDS, duplicate(CARDS, ids(CARDS, 'c3')));
    expect(text).toMatch(/id="c3"><b>C<\/b><\/div>\s*<div class="card"><b>C<\/b><\/div>\s*<\/div>/);
  });
  it('keeps a name that a rule of the page asks for', () => {
    const page = '<style>#c1 { color: red }</style><body><div id="c1">A</div></body>';
    expect(holds(page, duplicate(page, ids(page, 'c1')))).toContain('<div id="c1">A</div><div id="c1">A</div>');
  });
});

describe('the sizes of parts a frame draws itself', () => {
  it('writes, changes and takes out one block, and leaves nothing behind', () => {
    const one = holds(CARDS, headBlock(CARDS, SIZES, withSize(null, '#app > :nth-child(1)', { width: '80px' })));
    expect(readHeadBlock(one, SIZES)).toBe('\n#app > :nth-child(1) { width: 80px !important; }\n');
    const more = withSize(readHeadBlock(one, SIZES), '#app > :nth-child(2)', { height: '9px' });
    const two = holds(one, headBlock(one, SIZES, more));
    expect(sizeAt(readHeadBlock(two, SIZES), '#app > :nth-child(1)')).toEqual({ width: '80px' });
    expect(sizeAt(readHeadBlock(two, SIZES), '#app > :nth-child(2)')).toEqual({ height: '9px' });
    expect(after(two, headBlock(two, SIZES, null))).toBe(CARDS);
  });
  it('finds a part again after the frame drew it anew, and only by names written in the page', () => {
    const doc = load('<div id="app"></div>');
    const draw = () => (doc.getElementById('app')!.innerHTML = '<p>a</p><div id="made-7"><i>b</i></div>');
    draw();
    const place = placeOf(doc.querySelector('i')!);
    expect(place).toBe('#app > :nth-child(2) > :nth-child(1)');
    draw();
    expect(doc.querySelector(place)?.textContent).toBe('b');
  });
  it('follows its part when something before it moves, and goes away with it', () => {
    const doc = load('<main><p>one</p><section></section></main>');
    const made = doc.createElement('b');
    doc.querySelector('section')!.appendChild(made);
    const parts = sizedParts(doc, withSize(null, placeOf(made), { width: '5px' }));
    doc.querySelector('p')!.remove();
    expect(followParts(parts)).toContain(`${placeOf(made)} { width: 5px !important; }`);
    made.remove();
    expect(followParts(parts)).toBeNull();
  });
});

describe('a thing placed freely', () => {
  it('stays near the side or the centre it was put at, and never leaves a narrower screen', () => {
    expect(holdOn(20, 10, 40, 360).left).toBe('max(0px, min(20px, 100% - 40px))');
    expect(holdOn(300, 10, 40, 360).left).toBe('max(0px, 100% - 60px)');
    expect(holdOn(160, 10, 40, 360).left).toBe('clamp(0px, 50% - 20px, 100% - 40px)');
    expect(holdOn(160, 10, 40, 360)).toMatchObject({ top: '10px', right: 'auto', bottom: 'auto' });
  });
  it('lines up with an edge or the centre that is near, and with nothing that is not', () => {
    const page = { x: 0, y: 0, width: 400, height: 400 };
    const other = [{ name: 'Button', box: { x: 50, y: 200, width: 100, height: 40 } }];
    const at = (x: number, y: number) => snap({ x, y, width: 60, height: 20 }, other, page, 6);
    expect(at(54, 100)).toMatchObject({ dx: -4, dy: 0 });
    expect(at(54, 100).guides[0].label).toBe('Lines up with Button');
    expect(at(173, 100)).toMatchObject({ dx: -3 });
    expect(at(173, 100).guides[0].label).toBe('Centre of the page');
    expect(at(220, 100)).toEqual({ dx: 0, dy: 0, guides: [] });
  });
});

it('names a part in words a person uses', () => {
  document.body.innerHTML =
    '<h1>x</h1><form><h2>Sign in</h2><label>Email<input></label><button>Go</button></form><div><p>a</p></div><div>words</div><section></section><div id="card">Title<p>a</p></div><div id="shape"></div><div id="row" style="display: flex"></div>';
  const q = (s: string) => nameOf(document.querySelector(s)!);
  expect([q('h1'), q('form'), q('input'), q('button'), q('div'), q('div + div')]).toEqual([
    'Heading',
    'Sign in form',
    'Email',
    'Button',
    'Container',
    'Text',
  ]);
  // a box with parts in it is a container, an empty one a shape unless it is made to hold things
  expect([q('#card'), q('#shape'), q('#row')]).toEqual(['Container', 'Rectangle', 'Container']);
  // and the layers and the panel call the card with words what the canvas does
  expect(kindWords(document.querySelector('#card')!).name).toBe('Container');
});

describe('typing in place', () => {
  it('shows the words as they are typed, puts them back, and says which run of words was changed', () => {
    document.body.innerHTML = '<p>Hello <b>you</b> there</p>';
    const p = document.querySelector('p')!;
    const run = runIn(p)!;
    const typing = typeOver(run);
    typing.show('Xin chào ');
    expect(p.textContent).toContain('Xin chào');
    typing.end();
    expect(document.body.innerHTML).toBe('<p>Hello <b>you</b> there</p>');
  });
});

describe('spaces and line breaks while typing', () => {
  /** In a page with a window, which knows the styles. */
  const show = (source: string) => {
    document.replaceChildren(document.importNode(load(source).documentElement, true));
    return document.querySelector<HTMLElement>('#p')!;
  };
  it('keeps a space that does not break', () => {
    const t = typeOver(runIn(show('<p id="p">\n  120\u00a0000  VND\n</p>'))!);
    expect(t.first).toBe('120\u00a0000 VND');
  });

  it('a new line shows only where it was typed, not where the page is written over several lines', () => {
    const p = show('<p id="p">Hello\n  there <b>very\n  bold</b> and\n  more</p>');
    const was = p.innerHTML;
    const node = p.firstChild as Text;
    const t = typeOver({ el: p, node, child: 0 });
    t.show('Hello there\nnew');
    expect(p.textContent).toBe('Hello there\nnew very bold and more');
    expect(t.others.map((o) => o.text)).toEqual([' and more', 'very bold']);
    expect(t.written('\n')).toEqual({ text: '', lines: false });
    t.end();
    expect(p.innerHTML).toBe(was);
  });
});

describe('where a dragged thing lands', () => {
  const box = (el: Element, x: number, y: number, width: number, height: number) =>
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(new DOMRect(x, y, width, height));
  beforeEach(() => {
    if (!('DOMRect' in globalThis))
      vi.stubGlobal(
        'DOMRect',
        class {
          constructor(
            readonly x: number,
            readonly y: number,
            readonly width: number,
            readonly height: number,
          ) {}
          get left() {
            return this.x;
          }
          get top() {
            return this.y;
          }
          get right() {
            return this.x + this.width;
          }
          get bottom() {
            return this.y + this.height;
          }
        },
      );
    document.body.innerHTML = annotate(
      '<div id="list" style="display:flex;flex-direction:column"><p id="a">a</p><p id="b">b</p><p id="c">c</p></div>',
    ).replace(/^.*<body[^>]*>|<\/body>.*$/gs, '');
    box(document.getElementById('list')!, 0, 0, 200, 100);
    ['a', 'b', 'c'].forEach((id, i) => box(document.getElementById(id)!, 0, i * 32, 200, 28));
  });
  const over = (...els: string[]) =>
    (document.elementsFromPoint = () => [...els.map((id) => document.getElementById(id)!), document.body]);

  it('goes between two things, with a line there; dropped where it was it changes nothing', () => {
    const c = document.getElementById('c')!;
    over('b', 'list');
    const drop = dropAt(c, { x: 50, y: 35 })!;
    expect((drop.before as HTMLElement).id).toBe('b');
    expect(drop.same).toBe(false);
    expect(drop.line).toMatchObject({ across: false });
    over('c', 'list');
    expect(dropAt(c, { x: 50, y: 90 })!.same).toBe(true);
    expect(dropAt(c, { x: 5000, y: 90 })).toBeNull();
  });
  it('a badge put in line again goes back among its words, or to the same place in a card like its own', () => {
    document.body.innerHTML =
      '<div id="one" class="card"><b>A</b>2 days <span id="badge">New</span></div><div id="two" class="card"><b>B</b>3 days</div>';
    const badge = document.getElementById('badge')!;
    over('one');
    expect(backInLine(badge, { x: 5, y: 5 })).toBeNull();
    over('two');
    expect(backInLine(badge, { x: 5, y: 5 })).toEqual({ parent: document.getElementById('two'), before: null });
  });
  it('steps one place with the arrow keys and stops at the end', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((id) => document.getElementById(id)!);
    expect(stepPlace(b, -1)).toMatchObject({ before: a, index: 1, of: 3 });
    expect(stepPlace(c, 1)).toBeNull();
    expect(writtenIndex(b.parentElement!, b, a)).toBe(0);
    expect(writtenIndex(b.parentElement!, b, null)).toBe(2);
  });
});

it('keeps one number for each written element after every kind of change', () => {
  const text = after(CARDS, duplicate(CARDS, ids(CARDS, 'c1')));
  const doc = load(text);
  expect(doc.querySelectorAll('[data-kb-id]')).toHaveLength(readPage(text).elements.length);
});

describe('a part is “Moved freely” only when its own style says where it is', () => {
  it('not for one its page’s rules place, also after a resize', () => {
    document.body.innerHTML = '<style>b { position: absolute }</style><b></b><i style="position: absolute"></i>';
    const page = document.querySelector('b')!;
    page.style.width = '80px';
    expect(movedFreely(page)).toBe(false);
    expect(movedFreely(document.querySelector('i')!)).toBe(true);
  });
});
