/** Where a new thing goes when nobody points at a place: inside or after what is selected, and the words for that. */
import { CLOSED, hasWords, sideBySide, takes, things } from './drop';
import type { Room } from './elements';
import type { Box } from './geometry';
import { nameOf } from './names';

export interface Place {
  parent: HTMLElement;
  /** The child it goes before; `null` at the end. */
  before: Element | null;
  /** What it goes after, when that is how the place was found. */
  after?: Element;
}

const css = (el: Element) => el.ownerDocument.defaultView!.getComputedStyle(el);
const inWords = (el: Element) => /^(inline|contents)/.test(css(el).display);
/** The space a new thing keeps to its neighbours where the page gives none. */
const SPACE = 16;

/**
 * The place for a new thing: in the selected box, else after the selected part; after the whole of a list, a table,
 * a paragraph or a control, never in it. Nothing selected: at the end of the page.
 */
export function landing(selected: Element | null, doc: Document): Place {
  const { body } = doc;
  if (!selected || selected === body || !body.contains(selected)) return { parent: body, before: null };
  let at = selected;
  for (let e: Element | null = selected; e && e !== body; e = e.parentElement)
    if (e.matches(CLOSED) || e.localName.includes('-')) at = e;
  if (at === selected && takes(at, null)) return { parent: at as HTMLElement, before: null };
  // a word in a sentence that stands loose in a box: after the box
  while (at.parentElement && at.parentElement !== body) {
    const holder = at.parentElement;
    if (!inWords(holder) && !(hasWords(holder) && inWords(at))) break;
    at = holder;
  }
  return { parent: (at.parentElement ?? body) as HTMLElement, before: at.nextElementSibling, after: at };
}

/** What only stands in a list, a table or a dropdown. */
const HELD = 'li, tr, td, th, option, thead, tbody, tfoot';

/**
 * The place for copied parts: as for a new thing, but beside the copied part itself or a copy of it, never in it.
 * @param clips - The copied parts, as they stood in their page.
 * @param beside - What is selected is one of them, or was just pasted.
 * @returns `null` when they only stand in a list or a table and none is selected.
 */
export function pasting(clips: Element[], selected: Element | null, beside: boolean, doc: Document): Place | null {
  const after = (el: Element): Place => ({
    parent: el.parentElement as HTMLElement,
    before: el.nextElementSibling,
    after: el,
  });
  const held = clips.find((c) => c.matches(HELD));
  if (held) {
    const twin = selected?.closest(held.localName);
    if (twin) return after(twin);
    if (held.localName !== 'li') return null;
  }
  const place = beside && selected && selected !== doc.body ? after(selected) : landing(selected, doc);
  // a form in a form is not kept by a page
  const form = clips.some((c) => c.matches('form') || c.querySelector('form')) ? place.parent.closest('form') : null;
  return form ? after(form) : place;
}

/** The first thing a person sees at or after a place. */
const nextSeen = (p: Place) => {
  const seen = things(p.parent, null);
  for (let e = p.before; e; e = e.nextElementSibling) if (seen.includes(e)) return e;
  return null;
};

/** A place in words, for the foot of the insert list and the badge of a drag. */
export function placeWords(p: Place): string {
  if (p.after) return `Goes after: ${nameOf(p.after)}`;
  const next = nextSeen(p);
  if (next) return `Goes before: ${nameOf(next)}`;
  return p.parent.localName === 'body'
    ? 'Goes into: Whole frame, at the end'
    : `Goes inside: ${nameOf(p.parent)}, at the end`;
}

/** What the place asks of the thing put there. */
export function roomAt(p: Place): Room {
  const s = css(p.parent);
  const kids = things(p.parent, null);
  const next = nextSeen(p);
  const follows = kids.length > (next ? kids.length - kids.indexOf(next) : 0);
  if (/grid/.test(s.display)) return {};
  const flex = /flex/.test(s.display);
  const row = flex && !s.flexDirection.startsWith('column');
  if (flex && parseFloat(row ? s.columnGap : s.rowGap) > 0) return { row };
  const [before, after] = [follows ? SPACE : 0, next ? SPACE : 0];
  return { row, space: row ? { left: before, right: after } : { top: before, bottom: after } };
}

/** The mark that shows a place, in the frame's pixels: a line between two things, or the box when it is empty. */
export function markAt(p: Place): { line: (Box & { across: boolean }) | null; box: Box | null } {
  const boxOf = (el: Element): Box => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return { x, y, width, height };
  };
  const kids = things(p.parent, null);
  const whole = boxOf(p.parent);
  if (!kids.length) {
    const s = css(p.parent);
    const top = whole.y + parseFloat(s.paddingTop || '0');
    const left = parseFloat(s.paddingLeft || '0');
    const inner = whole.width - left - parseFloat(s.paddingRight || '0');
    if (p.parent.localName !== 'body') return { line: null, box: whole };
    return { line: { x: whole.x + left, y: top, width: inner, height: 0, across: false }, box: null };
  }
  const nextEl = nextSeen(p);
  const next = nextEl && boxOf(nextEl);
  const i = nextEl ? kids.indexOf(nextEl) : kids.length;
  const prev = i > 0 ? boxOf(kids[i - 1]) : null;
  const near = (prev ?? next)!;
  if (sideBySide(p.parent, kids)) {
    const x = prev && next ? (prev.x + prev.width + next.x) / 2 : prev ? prev.x + prev.width + 6 : next!.x - 6;
    return { line: { x, y: near.y, width: 0, height: near.height, across: true }, box: null };
  }
  const y = prev && next ? (prev.y + prev.height + next.y) / 2 : prev ? prev.y + prev.height + 8 : next!.y - 8;
  return { line: { x: near.x, y, width: Math.max(near.width, 60), height: 0, across: false }, box: null };
}
