/**
 * Which parts of an edit copy an undo or a redo changed, so they can be selected and shown: a change that is taken back
 * where nothing is selected looks as if the key did nothing.
 */
import { placeOf } from './sizes';
import { byText } from './order';

/** What the editor itself puts on the elements of the edit copy; no change of the page. */
const OURS = /^data-kb-(id|empty|lifted|coming)$/;
const UNSEEN = 'script, style, template, noscript, link, meta, base, br, wbr, [data-kb-ghost], [data-kb-ghost] *';

interface Seen {
  el: Element;
  own: string;
  parent: Element | null;
  kids: Element[];
}

/** The parts of one edit copy as they were at one moment. */
export interface Picture {
  doc: Document;
  seen: Seen[];
}

/** A drawing is one part: its insides are not looked at one by one. */
const inDrawing = (el: Element) => !!el.parentElement?.closest('svg');

function partsOf(doc: Document): Element[] {
  const body = doc.body;
  if (!body) return [];
  return [body, ...Array.from(body.querySelectorAll('*'))].filter((el) => !el.matches(UNSEEN) && !inDrawing(el));
}

function ownOf(el: Element): string {
  if (el.localName === 'svg') return el.outerHTML.replace(/\sdata-kb-(id|empty|lifted|coming)="[^"]*"/g, '');
  const attributes = Array.from(el.attributes)
    .filter((a) => !OURS.test(a.name))
    .map((a) => `${a.name}=${a.value}`)
    .sort(byText);
  const words = Array.from(el.childNodes)
    .filter((n) => n.nodeType === 3)
    .map((n) => n.nodeValue)
    .join('');
  return JSON.stringify([el.localName, attributes, words.trim()]);
}

/** Note how the parts of the copy are now, to tell later what changed. */
export function pictureOf(doc: Document): Picture {
  return {
    doc,
    seen: partsOf(doc).map((el) => ({
      el,
      own: ownOf(el),
      parent: el.parentElement,
      kids: Array.from(el.children).filter((c) => !c.matches(UNSEEN)),
    })),
  };
}

/**
 * In a copy made anew nothing is the same element, and what is added or taken out moves everything after it to another
 * place: a part is as it was when one written the same was there, at its place or elsewhere.
 */
function notThere(before: Picture, now: Element[]): Element[] {
  const places = new Map(before.seen.map((s) => [placeOf(s.el), s.own]));
  const left = new Map<string, number>();
  for (const s of before.seen) left.set(s.own, (left.get(s.own) ?? 0) + 1);
  const take = (own: string) => {
    const n = left.get(own) ?? 0;
    if (n) left.set(own, n - 1);
    return n > 0;
  };
  // those still at their place first, so that of two written alike the one that did not move is the one that was
  const rest = now.filter((el) => !(places.get(placeOf(el)) === ownOf(el) && take(ownOf(el))));
  return rest.filter((el) => !take(ownOf(el)));
}

/**
 * The parts that are not as they were in `before`: written differently, new, or put somewhere else.
 * @param doc - The copy now; it may be the one of `before`, or one made anew, in which parts are matched by how they
 * are written.
 * @returns The changed parts in the order of the page, without the page itself. Empty when nothing can be shown, such
 * as after something was only taken out.
 */
export function changedSince(before: Picture, doc: Document): Element[] {
  const same = before.doc === doc;
  const now = partsOf(doc);
  const was = new Map(before.seen.map((s) => [s.el, s]));
  const changed = same
    ? now.filter((el) => {
        const old = was.get(el);
        return !old || old.own !== ownOf(el) || old.parent !== el.parentElement;
      })
    : notThere(before, now);
  if (!changed.length && same) {
    // nothing is written differently: things changed places
    for (const old of before.seen) {
      const kids = Array.from(old.el.children).filter((c) => !c.matches(UNSEEN));
      if (!old.el.isConnected || kids.length !== old.kids.length) continue;
      let moved: Element | null = null;
      let far = 0;
      old.kids.forEach((kid, i) => {
        const step = Math.abs(kids.indexOf(kid) - i);
        if (kids.includes(kid) && step > far) [moved, far] = [kid, step];
      });
      if (moved) changed.push(moved);
    }
  }
  return changed.filter((el) => el !== doc.body);
}
