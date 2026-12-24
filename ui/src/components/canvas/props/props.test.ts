// @vitest-environment jsdom
import { describe, expect, test } from 'vitest';
import { annotate, applyEdits, type Change } from '../edit/source';
import { colourNumber, fromHsv, readColour, sameColour, toHsv, writeColour } from './colour';
import {
  addColumn,
  addLike,
  addRow,
  choicesOf,
  choose,
  chosenIn,
  putTo,
  removeColumn,
  retag,
  rewrite,
  shapeOf,
} from './parts';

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
