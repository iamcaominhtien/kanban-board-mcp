/** Where a dragged part lands: which box takes it, between which two things, and the mark that says so. */
import { dropIndex, screenOrder, type Box } from './geometry';

export interface Drop {
  parent: HTMLElement;
  /** The child it goes before; `null` at the end. */
  before: Element | null;
  /** Letting go here changes nothing: it is where it already was. */
  same: boolean;
  /** The line between two things, in the frame's pixels. */
  line: (Box & { across: boolean }) | null;
  /** The box that takes it, drawn when it is empty or not the one it comes from. */
  box: Box | null;
}

const NO_CHILDREN = new Set(
  (
    'area base br button canvas col dl embed h1 h2 h3 h4 h5 h6 hr iframe img input label link math meta noscript object ' +
    'option p picture pre script select source style summary svg table template textarea track video wbr'
  ).split(' '),
);

const NOT_SHOWN = new Set(['script', 'style', 'link', 'template', 'noscript', 'meta', 'title', 'base']);
const HTML = 'http://www.w3.org/1999/xhtml';

const css = (el: Element) => el.ownerDocument.defaultView!.getComputedStyle(el);
/** Whether a part is placed freely, out of the row or column around it. */
export const isFree = (el: Element) => /absolute|fixed/.test(css(el).position);
/**
 * Whether a part was placed freely by hand or in its own style; a part that only its page's rules place was never
 * moved, however often it is resized.
 */
export const movedFreely = (el: Element) => isFree(el) && !!(el as HTMLElement).style.position;
/** Whether a box holds loose words of its own. */
export const hasWords = (el: Element) =>
  Array.from(el.childNodes).some((n) => n.nodeType === 3 && !!n.nodeValue && !!n.nodeValue.trim());

/** Which parts only stand inside certain others. */
function fits(parent: Element, el: Element): boolean {
  const [p, c] = [parent.localName, el.localName];
  if (/^(ul|ol|menu)$/.test(p) || c === 'li') return /^(ul|ol|menu)$/.test(p) && c === 'li';
  if (/^(tbody|thead|tfoot)$/.test(p) || c === 'tr') return /^(tbody|thead|tfoot)$/.test(p) && c === 'tr';
  if (p === 'tr' || c === 'td' || c === 'th') return p === 'tr' && (c === 'td' || c === 'th');
  return true;
}

/** In these a new thing would break the page, or a control: it goes beside them. */
export const CLOSED =
  'a, button, label, legend, summary, p, h1, h2, h3, h4, h5, h6, pre, svg, math, select, table, ul, ol, menu, dl, ' +
  'picture, video, audio, object, iframe, canvas, [role="img"]';

/** Whether a box can take `el` as one more thing in it. An `el` that stands nowhere yet is a new thing. */
export function takes(box: Element, el: Element | null): boolean {
  if (!el?.parentElement && box.closest(CLOSED)) return false;
  if (box.namespaceURI !== HTML || NO_CHILDREN.has(box.localName) || box.localName.includes('-')) return false;
  if ((el && !fits(box, el)) || hasWords(box)) return false;
  const style = css(box);
  if (style.display === 'inline' || style.display === 'contents') return false;
  // A dot or a coloured bar is a box without things too, but nobody means to put a card in it
  if (!things(box, el).length && box.localName !== 'body' && !box.hasAttribute('data-kb-hollow')) {
    const r = box.getBoundingClientRect();
    return r.width >= 40 && r.height >= 24;
  }
  return true;
}

/** What stands in a box in its flow, without the dragged part. */
export function things(box: Element, el: Element | null): Element[] {
  return Array.from(box.children).filter((c) => {
    if (c === el || NOT_SHOWN.has(c.localName) || isFree(c)) return false;
    const r = c.getBoundingClientRect();
    return r.width > 0 || r.height > 0;
  });
}

/** Whether the things of a box stand side by side. `undefined` when only their places can tell. */
export function sideBySide(box: Element, kids: Element[]): boolean | undefined {
  const s = css(box);
  if (s.display.includes('flex')) return !s.flexDirection.startsWith('column');
  if (s.display.includes('grid'))
    return s.gridTemplateColumns.split(' ').length > 1 || s.gridAutoFlow.startsWith('column');
  if (s.display === 'table-row') return true;
  if (kids.length && kids.every((k) => css(k).display.startsWith('inline'))) return true;
  return undefined;
}

const boxOf = (el: Element): Box => {
  const { x, y, width, height } = el.getBoundingClientRect();
  return { x, y, width, height };
};
const sharesLine = (a: Box, b: Box) => a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;

/** Two parts made alike (cards in a list): one goes beside the other, not into it. */
const alike = (a: Element, b: Element) =>
  a.parentElement === b.parentElement && a.localName === b.localName && a.className === b.className;

/**
 * Where `el` lands when it is let go at a point.
 * @param point - In the frame's pixels.
 * @returns `null` when nothing there can take it.
 */
export function dropAt(el: HTMLElement, point: { x: number; y: number }): Drop | null {
  const doc = el.ownerDocument;
  const view = doc.defaultView!;
  if (point.x < 0 || point.y < 0 || point.x > view.innerWidth || point.y > view.innerHeight) return null;
  let hit: Element | null = doc.elementsFromPoint(point.x, point.y).find((e) => !el.contains(e)) ?? null;
  if (!hit) return null;
  if (hit === doc.documentElement) hit = doc.body;
  let box: Element | null = hit;
  while (box && !takes(box, el)) box = box.parentElement;
  // The outer edges of a box mean beside it
  while (box && box !== doc.body && box !== el.parentElement) {
    const r = box.getBoundingClientRect();
    const parent: Element | null = box.parentElement;
    if (!parent) break;
    const holder = Array.from(parent.children).find((c) => alike(c, el) && c.contains(box!));
    if (holder && takes(holder.parentElement!, el)) {
      box = holder.parentElement;
      break;
    }
    if (!takes(parent, el)) break;
    const across = sideBySide(parent, things(parent, el)) ?? false;
    const edge = Math.min(16, (across ? r.width : r.height) * 0.2);
    const near = across
      ? point.x < r.left + edge || point.x > r.right - edge
      : point.y < r.top + edge || point.y > r.bottom - edge;
    if (!near) break;
    box = parent;
  }
  return box ? placeIn(box as HTMLElement, el, point) : null;
}

/**
 * Where a part that was placed freely goes in line again.
 * @param el - The part, already back in the flow where the page has it.
 * @param at - The middle of where it stood, in the frame's pixels.
 * @returns `null` when it stays where the page has it.
 */
export function backInLine(
  el: HTMLElement,
  at: { x: number; y: number },
): { parent: HTMLElement; before: Element | null } | null {
  const home = el.parentElement;
  // Among words (a badge in a card) no place can be pointed at: it goes where it was, or as far from the end in a
  // box made alike
  if (home && !takes(home, el)) {
    const over = el.ownerDocument.elementsFromPoint(at.x, at.y);
    if (over.includes(home)) return null;
    const twin = over.find((e) => alike(e, home)) as HTMLElement | undefined;
    if (twin) {
      const behind = home.children.length - 1 - Array.from(home.children).indexOf(el);
      return { parent: twin, before: twin.children[twin.children.length - behind] ?? null };
    }
  }
  const d = dropAt(el, at);
  return d && !d.same ? d : null;
}

/** The place among the things of one box. */
export function placeIn(box: HTMLElement, el: Element, point: { x: number; y: number }): Drop | null {
  const kids = things(box, el);
  const mine = box === el.parentElement;
  const whole = boxOf(box);
  if (!kids.length) return { parent: box, before: null, same: mine, line: null, box: whole };
  const order = screenOrder(box);
  if (!order) return null;
  const known = sideBySide(box, kids);
  const boxes = kids.map(boxOf);
  const across = known ?? boxes.some((a, i) => boxes.some((b, j) => i !== j && sharesLine(a, b)));
  const mirrored = across && css(box).direction === 'rtl';
  const flip = (b: Box): Box => (mirrored ? { ...b, x: -(b.x + b.width) } : b);
  const at = { x: mirrored ? -point.x : point.x, y: point.y };
  // Reversed boxes run the other way on screen, so the places are counted from the other end
  const shown = order === 'reversed' ? [...kids].reverse() : kids;
  const flat = shown.map((k) => flip(boxOf(k)));
  const spot = dropIndex(flat, at, across);
  const index = order === 'reversed' ? kids.length - spot : spot;
  const was = kids.filter((k) => k.compareDocumentPosition(el) & 4).length;
  const last = kids[kids.length - 1];
  const before = kids[index] ?? (last.nextElementSibling === el ? el.nextElementSibling : last.nextElementSibling);

  const prev = flat[spot - 1];
  const next = flat[spot];
  const gapOf = () => {
    for (let i = 1; i < flat.length; i++) {
      const g = across ? flat[i].x - flat[i - 1].x - flat[i - 1].width : flat[i].y - flat[i - 1].y - flat[i - 1].height;
      if (g >= 0) return g;
    }
    return 8;
  };
  // At the end of a wrapped line the mark stays on the line the pointer is on
  const useNext = !!next && (!prev || !across || (sharesLine(prev, next) ? true : at.y >= next.y));
  const beside = useNext ? next : prev;
  let line: Drop['line'];
  if (across) {
    const mid =
      prev && next && sharesLine(prev, next)
        ? (prev.x + prev.width + next.x) / 2
        : useNext
          ? next.x - Math.min(gapOf() / 2, 8)
          : prev.x + prev.width + Math.min(gapOf() / 2, 8);
    line = { x: mirrored ? -mid : mid, y: beside.y, width: 0, height: beside.height, across: true };
  } else {
    const mid =
      prev && next
        ? (prev.y + prev.height + next.y) / 2
        : next
          ? next.y - Math.min(gapOf() / 2, 8)
          : prev.y + prev.height + Math.min(gapOf() / 2, 8);
    line = { x: beside.x, y: mid, width: beside.width, height: 0, across: false };
  }
  const same = mine && index === was;
  return { parent: box, before, same, line: same ? null : line, box: mine ? null : whole };
}

/** The parts to delete, with a table section in place of its rows when no row would be left in it. */
export function withEmptied(els: HTMLElement[]): HTMLElement[] {
  const out = els.map((el) => {
    const section = el.localName === 'tr' ? el.parentElement : null;
    const goes =
      !!section?.matches('thead[data-kb-id], tbody[data-kb-id], tfoot[data-kb-id]') &&
      Array.from(section.children).every((row) => els.includes(row as HTMLElement));
    return goes ? section! : el;
  });
  return [...new Set(out)];
}

/**
 * What is said beside the pointer when nothing under it can take a dragged part.
 * @param outside - Whether the pointer is past the edge of the frame.
 */
export function noDropWords(el: Element, outside: boolean): string {
  if (outside) return 'Cannot drop here: outside the frame';
  if (el.localName === 'li') return 'Cannot drop here: a list item stays in a list';
  if (/^(tr|td|th)$/.test(el.localName)) return 'Cannot drop here: it stays in its table';
  return 'Cannot drop here: nothing there can hold it';
}

/** Which way arrow keys move a part in its box: `x` for a row, `y` for a column, both for a wrapped row or a grid. */
export function axisOf(el: Element): { across: boolean; wraps: boolean } {
  const parent = el.parentElement!;
  const kids = things(parent, el);
  const boxes = [...kids, el].map(boxOf);
  const across = sideBySide(parent, kids) ?? boxes.some((a, i) => boxes.some((b, j) => i !== j && sharesLine(a, b)));
  const wraps = across && boxes.some((a) => boxes.some((b) => !sharesLine(a, b)));
  return { across, wraps };
}

/** One place earlier or later among the visible things of its box, or `null` at either end. */
export function stepPlace(el: Element, by: -1 | 1): { before: Element | null; index: number; of: number } | null {
  const parent = el.parentElement!;
  const order = screenOrder(parent);
  if (!order) return null;
  const kids = things(parent, el);
  const was = kids.filter((k) => k.compareDocumentPosition(el) & 4).length;
  const to = was + (order === 'reversed' ? -by : by);
  if (to < 0 || to > kids.length) return null;
  const last = kids[kids.length - 1];
  return {
    before: kids[to] ?? (last.nextElementSibling === el ? el.nextElementSibling : last.nextElementSibling),
    index: (order === 'reversed' ? kids.length - to : to) + 1,
    of: kids.length + 1,
  };
}

/** The number, among the children written in the page, of the place before `before`. `null` when it cannot be said. */
export function writtenIndex(parent: Element, el: Element | null, before: Element | null): number | null {
  const kids = Array.from(parent.children).filter(
    (c) => c !== el && (c.hasAttribute('data-kb-id') || c.matches('tbody, colgroup')),
  );
  if (!before) return kids.length;
  for (let at: Element | null = before; at; at = at.nextElementSibling) {
    const i = kids.indexOf(at);
    if (i >= 0) return i;
  }
  return kids.length;
}
