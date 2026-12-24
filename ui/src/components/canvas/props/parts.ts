/** Changes of what is written in lists, dropdowns, tables and icons, as the Properties tab makes them. */
import {
  EditError,
  following,
  insert,
  insertBeside,
  remove,
  reorder,
  setAttribute,
  setStyle,
  setText,
  textOf,
  together,
  type Change,
  type Step,
} from '../edit/source';
import { idOf } from '../edit/session';
import type { IconChoice } from './icons';

type Make = (source: string) => Change;
const escaped = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** A copy of an element as markup, without the marks of the editor, and with other words. */
export function likeIt(el: Element, words: string): string {
  const copy = el.cloneNode(false) as Element;
  for (const a of Array.from(copy.attributes))
    if (/^(data-kb-|id$|selected$|for$)/.test(a.name)) copy.removeAttribute(a.name);
  const [open] = copy.outerHTML.split(/<\/[a-z0-9]+>$/i);
  return `${open}${escaped(words)}</${el.localName}>`;
}

/** The place of a child among what is written in its parent. */
const placeOf = (el: Element) => Array.from(el.parentElement!.children).indexOf(el);

/** Another element after `el` (or at the end of `box`), like it, on a line of its own when `el` stands on one. */
export function addLike(box: Element, el: Element | null, tag: string, words: string): Make {
  return (s) => {
    if (!el) return insert(s, idOf(box), box.children.length, `<${tag}>${escaped(words)}</${tag}>`);
    const own = /\n[ \t]*$/.test(el.previousSibling?.textContent ?? '');
    return insert(s, idOf(el.parentElement!), placeOf(el) + 1, `${own ? '\n' : ''}${likeIt(el, words)}`);
  };
}
/** Takes some elements out of the page. */
export const takeOut =
  (el: Element): Make =>
  (s) =>
    remove(s, idOf(el));
/** Put a child at place `to` among its neighbours, counted without it. */
export const putTo =
  (el: Element, to: number): Make =>
  (s) =>
    reorder(s, idOf(el), to);

/** Write other words in a row that holds only words. */
export const rewrite =
  (el: Element, words: string): Make =>
  (s) => {
    const texts = Array.from(el.childNodes).filter((n) => n.nodeType === 3);
    const at = texts.findIndex((n) => n.textContent?.trim());
    return setText(s, idOf(el), words, el.children.length || texts.length > 1 ? Math.max(0, at) : null);
  };

const BLANK = 'option[value=""][hidden]';
/** The choices of a dropdown, without the empty one that stands for "Nothing". */
export const choicesOf = (el: HTMLElement): HTMLOptionElement[] =>
  Array.from(el.querySelectorAll('option')).filter((o) => !o.matches(BLANK));

/** Which choice a dropdown shows first; `null` for nothing. */
export function chosenIn(el: HTMLElement): HTMLOptionElement | null {
  const all = Array.from(el.querySelectorAll('option'));
  const marked = all.filter((o) => o.hasAttribute('selected')).pop() ?? all[0];
  return marked && !marked.matches(BLANK) ? marked : null;
}
/** Makes `to` the one choice of a dropdown that is chosen; `null` chooses none. */
export function choose(el: HTMLElement, to: HTMLOptionElement | null): Make {
  const all = Array.from(el.querySelectorAll('option'));
  const blank = el.querySelector(BLANK);
  return (s) => {
    const list = [el, ...all, ...(blank ? [blank] : [])];
    const steps: Step[] = [];
    all.forEach((o, i) => {
      if (o.hasAttribute('selected') && o !== to) steps.push((x, at) => setAttribute(x, at(i + 1), 'selected', null));
    });
    if (to) steps.push((x, at) => setAttribute(x, at(all.indexOf(to) + 1), 'selected', ''));
    if (to && blank) steps.push((x, at) => remove(x, at(all.length + 1)));
    if (!to) {
      if (blank) steps.push((x, at) => setAttribute(x, at(all.length + 1), 'selected', ''));
      else steps.push((x, at) => insert(x, at(0), 0, '<option value="" selected disabled hidden></option>'));
    }
    return following(s, list.map(idOf), steps);
  };
}

const rowsOf = (table: Element) =>
  Array.from(table.querySelectorAll('tr')).filter((r) => r.closest('table') === table) as HTMLTableRowElement[];
/** The rows and columns of a table, and whether cells of it are joined. */
export function shapeOf(table: Element) {
  const rows = rowsOf(table);
  return {
    rows,
    columns: Math.max(0, ...rows.map((r) => r.cells.length)),
    joined: rows.some((r) => Array.from(r.cells).some((c) => c.colSpan > 1 || c.rowSpan > 1)),
  };
}

/** One more row after `row` (the last one without it), its cells like those beside them. */
export function addRow(table: Element, row: HTMLTableRowElement | null): Make {
  const { rows } = shapeOf(table);
  const after = row ?? rows[rows.length - 1];
  // under a heading the new row is one of the table's body
  const body = rows.find((r) => r !== after && !r.closest('thead')) ?? null;
  const heading = !!after.closest('thead') && !!body;
  const like = heading ? body! : after;
  const cells = Array.from(like.cells).map((c) =>
    likeIt(c, 'Cell')
      .replace(/^<th\b/i, '<td')
      .replace(/<\/th>$/i, '</td>'),
  );
  const open = likeIt(like, '').replace(/<\/tr>$/i, '');
  const text = `${open}${cells.join('')}</tr>`;
  return (s) =>
    heading ? insertBeside(s, idOf(like), 'before', text) : insertBeside(s, idOf(after), 'after', `\n${text}`);
}
/** One more column after number `after`. */
export function addColumn(table: Element, after: number): Make {
  const { rows } = shapeOf(table);
  return (s) =>
    following(
      s,
      rows.map(idOf),
      rows.map((r, i) => (x: string, at: (i: number) => number) => {
        const cell = r.cells[Math.min(after, r.cells.length - 1)];
        const text = cell ? likeIt(cell, cell.localName === 'th' ? 'Column' : 'Cell') : '<td>Cell</td>';
        return insert(x, at(i), cell ? placeOf(cell) + 1 : 0, text);
      }),
    );
}
/** Takes a column out of every row of a table. */
export function removeColumn(table: Element, column: number): Make {
  const cells = shapeOf(table).rows.flatMap((r) => (r.cells[column] ? [r.cells[column]] : []));
  return (s) =>
    following(
      s,
      cells.map(idOf),
      cells.map((_, i) => (x: string, at: (i: number) => number) => remove(x, at(i))),
    );
}

/** The same elements under another tag, with everything they hold. */
export function retag(els: Element[], tag: string): Make {
  return (s) =>
    following(
      s,
      els.flatMap((el) => [idOf(el.parentElement!), idOf(el)]),
      els.flatMap((el, i): Step[] => {
        const text = textOf(s, idOf(el));
        const made = text
          .replace(new RegExp(`^<${el.localName}(?=[\\s/>])`, 'i'), `<${tag}`)
          .replace(new RegExp(`</${el.localName}\\s*>$`, 'i'), `</${tag}>`);
        if (made === text) throw new EditError('this element cannot be another kind');
        const place = placeOf(el);
        return [(x, at) => insert(x, at(2 * i), place, made), (x, at) => remove(x, at(2 * i + 1))];
      }),
    );
}

const written = (el: Element, from: Element) => el.hasAttribute('data-kb-id') || el === from;
/** Give an icon another drawing. Its size, colour and place stay. */
export function redraw(svg: Element, icon: IconChoice, colour: string): Make {
  const kids = Array.from(svg.children).filter((k) => written(k, svg));
  // a path with a look of its own would not take that of the icon
  const own = ['fill', 'stroke', 'style', 'transform'];
  const only =
    kids.length === 1 && kids[0].localName === 'path' && !own.some((a) => kids[0].hasAttribute(a)) ? kids[0] : null;
  const css = svg.ownerDocument.defaultView!.getComputedStyle(svg);
  const lines = css.stroke !== 'none' && css.fill === 'none';
  return (s) =>
    together(s, [
      ...(only
        ? [(x: string) => setAttribute(x, idOf(only), 'd', icon.path)]
        : [
            (x: string) =>
              following(
                x,
                [idOf(svg), ...kids.map(idOf)],
                [
                  ...kids.map(
                    (_, i): Step =>
                      (y, at) =>
                        remove(y, at(i + 1)),
                  ),
                  (y, at) => insert(y, at(0), 0, `<path d="${icon.path}"></path>`),
                ],
              ),
          ]),
      (x) => setAttribute(x, idOf(svg), 'viewBox', '0 0 24 24'),
      ...(svg.hasAttribute('aria-label') ? [(x: string) => setAttribute(x, idOf(svg), 'aria-label', icon.name)] : []),
      ...(lines
        ? []
        : Object.entries({ fill: 'none', stroke: colour, 'stroke-width': '1.8' }).map(
            ([p, v]) =>
              (x: string) =>
                setStyle(x, idOf(svg), p, v),
          )),
    ]);
}
