// @vitest-environment jsdom
import { describe, expect, test } from 'vitest';
import { aligned, around, spread } from './arrange';
import { clip, dressed } from './clipboard';
import { originOf, pageRules, sharedColourIn, sharedIn, usersOf, weightOf } from './cascade';
import { landing, pasting } from './landing';
import { annotate, applyEdits, following, move, remove, textOf, unwrap, wrap } from './source';
import { automaticName, kindOf, layerName, layersOf, outermost, rowAbove, underLock } from './tree';

const boxes = [
  { x: 24, y: 100, width: 80, height: 40 },
  { x: 60, y: 170, width: 120, height: 30 },
  { x: 300, y: 260, width: 33, height: 40 },
];
const page = (body: string, css = '') =>
  `<!doctype html><html><head><style>${css}</style></head><body>${body}</body></html>`;
const read = (source: string) => new DOMParser().parseFromString(source, 'text/html');
const id = (doc: Document, q: string) => Number(doc.querySelector(q)!.getAttribute('data-kb-id'));

describe('lining up', () => {
  test('every side ends on one line, and nothing moves the other way', () => {
    const all = around(boxes);
    const at = (side: Parameters<typeof aligned>[1]) => aligned(boxes, side);
    expect(at('left').map((b) => b.x)).toEqual([24, 24, 24]);
    expect(at('right').map((b, i) => b.x + boxes[i].width)).toEqual([333, 333, 333]);
    expect(new Set(at('centre').map((b, i) => b.x + boxes[i].width / 2)).size).toBe(1);
    expect(at('top').map((b) => b.y)).toEqual([100, 100, 100]);
    expect(at('bottom').map((b, i) => b.y + boxes[i].height)).toEqual([300, 300, 300]);
    expect(new Set(at('middle').map((b, i) => b.y + boxes[i].height / 2)).size).toBe(1);
    expect(at('left').map((b) => b.y)).toEqual(boxes.map((b) => b.y));
    expect(all).toEqual({ x: 24, y: 100, width: 309, height: 200 });
  });

  test('gaps are equal, whatever order the parts were selected in; the first and the last stay', () => {
    const mixed = [boxes[1], boxes[2], boxes[0]];
    const out = spread(mixed, true);
    const [mid, last, first] = out.map((b, i) => ({ from: b.x, to: b.x + mixed[i].width }));
    expect(first.from).toBe(24);
    expect(last.from).toBe(300);
    expect(mid.from - first.to).toBeCloseTo(last.from - mid.to, 6);
    expect(out.map((b) => b.y)).toEqual(mixed.map((b) => b.y));
  });
});

describe('where a value comes from', () => {
  const css =
    ':root{--color-accent:#2e6f40} .cta{background:var(--color-accent)} #x{background:#fff} p{color:red !important} a:is(.on, #y){color:blue}';
  const { doc, rules } = pageRules(
    page('<button class="cta"></button><button class="cta" id="x"></button><p style="color: green">a</p>', css),
    390,
  );
  const [one, two] = Array.from(doc.querySelectorAll('button'));

  test('the heavier rule wins, and a forced one over the element itself', () => {
    expect(sharedIn(originOf(one, 'background-color', rules)?.value)).toBe('--color-accent');
    expect(sharedIn(originOf(two, 'background-color', rules)?.value)).toBeNull();
    expect(originOf(doc.querySelector('p')!, 'color', rules)).toEqual({ value: 'red', own: false });
    expect(weightOf('a:is(.on, #y)')).toEqual([1, 0, 1]);
    expect(weightOf(':where(#a) .b')).toEqual([0, 1, 0]);
  });

  test('only what really shows the shared colour counts as using it', () => {
    expect(usersOf(doc, '--color-accent', ['background-color'], rules)).toEqual([one]);
    two.style.setProperty('background-color', 'var(--color-accent)');
    expect(usersOf(doc, '--color-accent', ['background-color'], rules)).toHaveLength(2);
    // another name that begins the same is another one
    expect(usersOf(doc, '--color-acc', ['background-color'], rules)).toHaveLength(0);
  });
  test('a shared size counts wherever it is used, not only in one property', () => {
    const { doc, rules } = pageRules(
      '<style>p{padding:var(--space)} div{gap:var(--space);display:flex} i{padding:var(--space)} i{padding:0}</style><p>a</p><div>b</div><i>c</i><b style="margin-left: var(--space)">d</b><u>e</u>',
      400,
    );
    expect(usersOf(doc, '--space', [], rules).map((x) => x.localName)).toEqual(['p', 'div', 'b']);
    const of = (el: string, prop: string) => sharedIn(originOf(doc.querySelector(el)!, prop, rules)?.value);
    for (const side of ['top', 'right', 'bottom', 'left']) expect(of('p', `padding-${side}`)).toBe('--space');
    expect(of('div', 'column-gap')).toBe('--space');
  });
});

test('a value is taken from a shared style only when that style is all of it', () => {
  for (const v of ['var(--a)', ' var( --a , 4px )', 'var(--a, var(--b))']) expect(sharedIn(v)).toBe('--a');
  for (const v of ['var(--a) var(--b)', 'calc(var(--a) * 2)', 'color-mix(in srgb, var(--a) 20%, white)', '4px', null])
    expect(sharedIn(v)).toBeNull();
  // a border or a background may say more than its colour
  expect(sharedColourIn('1px solid var(--line, rgb(1, 2, 3))')).toBe('--line');
  expect(sharedColourIn('linear-gradient(var(--a), var(--b))')).toBeNull();
  expect(sharedColourIn('var(--width) solid var(--line)')).toBeNull();
});

test('a part pasted into another frame leaves its own rules behind, and names in it stay apart', () => {
  const from = read(page('<div id="w"><style>h1{color:red}</style><b>Hi</b></div><table><tr><td>1</td></tr></table>'));
  const to = read(page('<svg id="g"></svg><section></section>'));
  // these pages are not on screen: only what is written counts here
  const see = (d: Document) => Object.defineProperty(d, 'defaultView', { value: window, configurable: true });
  [from, to].forEach(see);
  const paste = (q: string) => {
    const [c] = clip([from.querySelector(q)!], '', async () => null);
    return dressed(c, to.querySelector('section')!, null, new Map());
  };
  expect(paste('#w')).toMatch(/^<div id="w"[^>]*><b[^>]*>Hi<\/b><\/div>$/);
  expect(paste('tr')).toMatch(/^<tr[^>]*><td[^>]*>1<\/td><\/tr>$/);
  from.querySelector('#w')!.innerHTML = '<i id="g"></i><u fill="url(#g)" style="mask: url(#g)"></u>';
  from.querySelector('#w')!.id = 'g';
  expect(paste('#g')).toContain('fill="url(#g-2)"');
});

describe('the rows of a frame', () => {
  const doc = read(
    page(
      '<h1>Chào <b>bạn</b></h1><form data-kb-name="Khung"><input placeholder="Email"><button data-kb-locked=""><i>Đăng nhập</i></button></form><table><tbody><tr><td>An</td></tr></tbody></table><div data-kb-group=""><p>a</p></div><script></script>',
    ),
  );
  const rows = layersOf(doc.body);

  test('names, kinds and what holds what', () => {
    expect(rows.map(layerName)).toEqual(['Chào bạn', 'Khung', 'Table', 'Group']);
    expect(rows.map(kindOf)).toEqual(['text', 'container', 'table', 'container']);
    expect(layersOf(rows[1]).map(layerName)).toEqual(['Email', 'Đăng nhập']);
    // the part of a table nobody sees is no row
    expect(rowAbove(doc.querySelector('tr')!)).toBe(rows[2]);
    expect(layersOf(rows[0])).toEqual([]);
    expect(automaticName(doc.body)).toBe('Screen');
  });

  test('a lock holds for what is inside, and several are taken without those they hold', () => {
    expect(underLock(doc.querySelector('i')!)).toBe(true);
    expect(underLock(doc.querySelector('input')!)).toBe(false);
    expect(outermost([doc.querySelector('i')!, rows[1], rows[0]])).toEqual([rows[0], rows[1]]);
  });
});

describe('where copied parts go', () => {
  // this one is on screen: what stands beside what is read from its look
  const doc = document;
  doc.body.innerHTML =
    '<form><input></form><div id="box" data-kb-hollow="" style="display:flex"></div><ul><li>a</li></ul>';
  const part = (html: string) => Array.from(read(html).body.children);
  const form = doc.querySelector('form')!;
  const box = doc.querySelector('#box')!;

  test('into the selected box, but beside the part that was copied', () => {
    const p = part('<p>x</p>');
    expect(pasting(p, box, false, doc)).toEqual(landing(box, doc));
    expect(pasting(p, box, true, doc)).toMatchObject({ parent: doc.body, after: box });
    expect(pasting(p, null, false, doc)).toEqual({ parent: doc.body, before: null });
  });

  test('a form never into a form; a row only beside a row', () => {
    expect(pasting(part('<form></form>'), form, false, doc)).toMatchObject({ parent: doc.body, after: form });
    const li = doc.querySelector('li')!;
    const row = Array.from(read('<ul><li>b</li></ul>').querySelectorAll('li'));
    expect(pasting(row, li, false, doc)).toMatchObject({ parent: li.parentElement, after: li });
    const td = Array.from(read('<table><tr><td>1</td></tr></table>').querySelectorAll('td'));
    expect(pasting(td, box, false, doc)).toBeNull();
  });
});

describe('several changes of the page in a row', () => {
  const source = page('\n<h1>A</h1>\n<form>\n  <input>\n  <button>B</button>\n</form>\n<p>C</p>\n');

  test('a box taken away leaves what it held; wrapping and unwrapping gives the same page', () => {
    const doc = read(annotate(source));
    const out = applyEdits(source, unwrap(source, id(doc, 'form')).edits);
    expect(out).toContain('<h1>A</h1>\n\n  <input>\n  <button>B</button>\n\n<p>C</p>');
    const wrapped = applyEdits(source, wrap(source, id(doc, 'p'), '<div>').edits);
    const again = read(annotate(wrapped));
    expect(applyEdits(wrapped, unwrap(wrapped, id(again, 'div')).edits)).toBe(source);
  });

  test('each step finds its element although the numbers moved', () => {
    const doc = read(annotate(source));
    const ids = ['h1', 'form', 'p'].map((q) => id(doc, q));
    const c = following(source, ids, [(s, at) => move(s, at(0), at(1), 0), (s, at) => remove(s, at(2))]);
    const out = read(applyEdits(source, c.edits));
    expect(out.querySelector('form')!.firstElementChild!.localName).toBe('h1');
    expect(out.querySelector('p')).toBeNull();
    expect(() => following(source, ids, [(s, at) => remove(s, at(0)), (s, at) => remove(s, at(0))])).toThrow();
    expect(textOf(source, ids[2])).toBe('<p>C</p>');
  });
});
