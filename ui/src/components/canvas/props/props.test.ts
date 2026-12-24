// @vitest-environment jsdom
import { describe, expect, test } from 'vitest';
import { annotate, applyEdits, putWords, type Change } from '../edit/source';
import { colourNumber, fromHsv, readColour, sameColour, toHsv, writeColour } from './colour';
import { colourWords } from './ColourPicker';
import { findIcons } from './icons';
import {
  addColumn,
  addLike,
  addRow,
  choicesOf,
  choose,
  chosenIn,
  putTo,
  redraw,
  removeColumn,
  retag,
  rewrite,
  shapeOf,
} from './parts';
import { borderTo, wayOf } from './values';

describe('colours', () => {
  test('what a person may type', () => {
    for (const s of ['#e2793d', 'e2793d', ' E2793D ', 'rgb(226, 121, 61)', 'rgb(226 121 61 / 100%)'])
      expect(colourNumber(readColour(s)!)).toBe('#E2793D');
    expect(colourNumber(readColour('#abc')!)).toBe('#AABBCC');
    for (const s of ['12G', '', '#12', 'red-ish', '#1234567']) expect(readColour(s)).toBeNull();
  });
  test('opacity is kept, and the box of the picker gives back the same colour', () => {
    expect(writeColour(readColour('#2E6F4080')!)).toBe('rgba(46, 111, 64, 0.5)');
    for (const c of ['#2E6F40', '#000000', '#FFFFFF', '#FF00AA', '#123456'])
      expect(colourNumber(fromHsv(toHsv(readColour(c)!)))).toBe(c);
    expect(sameColour('#fff', 'rgb(255,255,255)')).toBe(true);
    expect(sameColour('#fff', 'nothing')).toBe(false);
  });
});

const page = (body: string) => `<!doctype html>\n<html>\n<body>\n${body}\n</body>\n</html>`;
/** Make a change of a page that is open, and give the body it leaves. */
const done = (body: string, make: (doc: Document) => (s: string) => Change) => {
  const source = page(body);
  const doc = new DOMParser().parseFromString(annotate(source), 'text/html');
  const out = applyEdits(source, make(doc)(source).edits);
  return out.slice(out.indexOf('<body>\n') + 7, out.indexOf('\n</body>'));
};
const q = <T extends Element = HTMLElement>(d: Document, s: string) => d.querySelector<T>(s)!;

describe('lists, dropdowns and tables', () => {
  test('a new item is like the one before it, without what must be the only one', () => {
    const list = '<ul>\n  <li class="x" id="one">A</li>\n  <li>B</li>\n</ul>';
    expect(done(list, (d) => addLike(q(d, 'ul'), q(d, '#one'), 'li', 'C < D'))).toMatch(
      /<li class="x" id="one">A<\/li>\s*<li class="x">C &lt; D<\/li>\s*<li>B<\/li>/,
    );
    expect(done('<ul></ul>', (d) => addLike(q(d, 'ul'), null, 'li', 'A'))).toBe('<ul><li>A</li></ul>');
    expect(done(list, (d) => putTo(q(d, '#one'), 1))).toMatch(/B<\/li>[\s\S]*id="one"/);
    expect(done(list, (d) => rewrite(q(d, '#one'), 'Mới'))).toContain('id="one">Mới</li>');
  });

  test('a row goes into a table whose body is not written, and into the body under a heading', () => {
    const plain = '<table><tr><th>A</th></tr><tr><td>1</td></tr></table>';
    const rows = (d: Document) => Array.from(d.querySelectorAll('tr'));
    const last = done(plain, (d) => addRow(q(d, 'table'), rows(d)[1]));
    expect(last).toBe('<table><tr><th>A</th></tr><tr><td>1</td></tr>\n<tr><td>Cell</td></tr></table>');
    expect(done(plain, (d) => addRow(q(d, 'table'), rows(d)[0]))).toMatch(
      /<\/th><\/tr>\s*<tr><td>Cell<\/td><\/tr><tr>/,
    );
    const headed = '<table><thead><tr><th>A</th></tr></thead><tr><td>1</td></tr></table>';
    expect(done(headed, (d) => addRow(q(d, 'table'), rows(d)[0]))).toMatch(/<\/thead><tr><td>Cell<\/td><\/tr><tr>/);
  });

  test('words that were all deleted can be typed again beside an icon', () => {
    const id = (d: Document) => Number(q(d, 'button').getAttribute('data-kb-id'));
    const type = (body: string, w: string) => done(body, (d) => (s) => putWords(s, id(d), w, 0, 1));
    const none = type('<button><svg></svg>Save</button>', '');
    expect(none).toBe('<button><svg></svg></button>');
    expect(type(none, '')).toBe(none);
    expect(type(none, 'Lưu <')).toBe('<button><svg></svg>Lưu &lt;</button>');
    // other words after it are not taken for those that were deleted
    const first = (body: string, w: string) => done(body, (d) => (s) => putWords(s, id(d), w, 0, 0));
    const left = first('<button>Save <kbd>S</kbd> now</button>', '');
    expect(left).toBe('<button><kbd>S</kbd> now</button>');
    expect(first(left, 'N')).toBe('<button>N<kbd>S</kbd> now</button>');
  });

  test('an icon gets another drawing, whatever box it was drawn in', () => {
    const star = findIcons('star')[0];
    for (const box of ['0 0 24 24', '0 0 16 16']) {
      const out = done(`<b><svg viewBox="${box}" stroke="red" fill="none"><path d="M5 12h14"/></svg></b>`, (d) => {
        Object.defineProperty(d, 'defaultView', { value: window });
        return redraw(q(d, 'svg'), star, 'red');
      });
      expect(out).toContain(`d="${star.path}"`);
      expect(out.match(/viewbox/gi)).toHaveLength(1);
      expect(out).toContain('viewBox="0 0 24 24"');
    }
  });

  test('one choice is chosen, or none', () => {
    const menu = '<select><option selected="">A</option><option>B</option></select>';
    const b = done(menu, (d) => choose(q(d, 'select'), choicesOf(q(d, 'select'))[1]));
    expect(b).toBe('<select><option>A</option><option selected="">B</option></select>');
    const none = done(menu, (d) => choose(q(d, 'select'), null));
    const doc = new DOMParser().parseFromString(none, 'text/html');
    expect(chosenIn(q(doc, 'select'))).toBeNull();
    expect(choicesOf(q(doc, 'select')).map((o) => o.text)).toEqual(['A', 'B']);
    // and back: the empty one goes again
    expect(done(none, (d) => choose(q(d, 'select'), choicesOf(q(d, 'select'))[0]))).toBe(menu);
  });

  test('rows and columns', () => {
    const table =
      '<table><thead><tr><th>Tên</th><th>Số</th></tr></thead><tbody><tr><td>An</td><td>3</td></tr></tbody></table>';
    const size = (s: string) => {
      const { rows } = shapeOf(q(new DOMParser().parseFromString(s, 'text/html'), 'table'));
      return rows.map((r) =>
        Array.from(r.cells)
          .map((c) => c.localName)
          .join(),
      );
    };
    expect(size(done(table, (d) => addRow(q(d, 'table'), null)))).toEqual(['th,th', 'td,td', 'td,td']);
    // under the heading it is a row of the body
    const under = done(table, (d) => addRow(q(d, 'table'), q<HTMLTableRowElement>(d, 'thead tr')));
    expect(under).toMatch(/<tbody><tr><td>Cell<\/td><td>Cell<\/td><\/tr>/);
    expect(size(done(table, (d) => addColumn(q(d, 'table'), 0)))).toEqual(['th,th,th', 'td,td,td']);
    expect(done(table, (d) => removeColumn(q(d, 'table'), 0))).toBe(
      '<table><thead><tr><th>Số</th></tr></thead><tbody><tr><td>3</td></tr></tbody></table>',
    );
    expect(done('<ul>\n<li>A</li>\n</ul>', (d) => retag([q(d, 'ul')], 'ol'))).toContain('<ol>\n<li>A</li>\n</ol>');
  });
});

describe('what the panel reads', () => {
  const part = (style: string) => {
    document.body.innerHTML = `<p style="${style}">x</p>`;
    return document.querySelector<HTMLElement>('p')!;
  };
  test('a border is changed only on the sides that have one', () => {
    const two = part('border-top:4px solid red;border-left:1px dashed blue');
    expect(borderTo(two, 'width', '8px')).toEqual({ 'border-top-width': '8px', 'border-left-width': '8px' });
    expect(borderTo(part('border-bottom:0 solid red'), 'width', '2px')).toEqual({ 'border-bottom-width': '2px' });
    expect(borderTo(part('border:1px solid red'), 'color', 'blue')).toEqual({ 'border-color': 'blue' });
    expect(borderTo(part('color:red'), 'width', '1px')).toEqual({ 'border-width': '1px' });
  });

  test('a colour that lets through says so', () => {
    expect(colourWords({ seen: 'rgba(64, 191, 64, 0.5)', shared: null }, [])).toBe('#40BF40 · 50%');
    expect(colourWords({ seen: 'rgb(64, 191, 64)', shared: null }, [])).toBe('#40BF40');
  });

  test('a picture has the size of its file unless somebody gave one', () => {
    document.body.innerHTML =
      '<img id="plain" src="a.png"><img id="said" width="40" src="a.png"><img id="set" style="height:30px">';
    const way = (id: string, side: 'width' | 'height') => wayOf(document.getElementById(id)!, side, []);
    expect([way('plain', 'width'), way('plain', 'height')]).toEqual(['fit', 'fit']);
    expect(way('said', 'width')).toBe('fixed');
    expect(way('set', 'height')).toBe('fixed');
  });
});
