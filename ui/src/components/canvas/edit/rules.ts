/**
 * What a frame is (static, runtime-styled, script-rendered) and when a hand edit has to ask first.
 *
 * The question is asked for a thing that is not written in the page as it is seen: something a script made, words or a
 * drawing a script put there, or a box a script filled. Anything else is edited in the page's own text, and the
 * frame's movement and buttons keep working.
 */
import { annotate } from './source';
import { byText } from './order';

/** How much of a frame its scripts make. */
export type FrameKind = 'static' | 'runtime-styled' | 'script-rendered';

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const ownText = (el: Element) =>
  squash(
    Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent)
      .join(' '),
  );

const NOT_SEEN = 'head, head *, script, style, template, noscript, [data-kb-ghost], [data-kb-ghost] *';

/** The page as written, with the same ids the edit copy carries. */
export function written(source: string): Document {
  return new DOMParser().parseFromString(annotate(source), 'text/html');
}

function drawn(el: Element): boolean {
  return el.localName === 'canvas' && !!(el as { __kbDrawn?: boolean }).__kbDrawn;
}

/** Elements the parser puts around written content by itself. */
const IMPLIED = 'tbody, colgroup';

/** An element's own style as the browser reads it: `margin:0` and `margin: 0px` are one style, in any order. */
const styleOf = (el: Element) => (el as HTMLElement).style?.cssText.split(/;\s*/).sort(byText).join(';') ?? '';
const sameStyle = (a: Element, b: Element) =>
  (a.getAttribute('style') ?? '').trim() === (b.getAttribute('style') ?? '').trim() || styleOf(a) === styleOf(b);

const attributes = (el: Element) =>
  JSON.stringify(
    Array.from(el.attributes)
      .filter((a) => !a.name.startsWith('data-kb-'))
      // An empty style is what a passing change leaves behind
      .filter((a) => a.name !== 'style' || a.value.trim())
      .map((a) => [a.name, a.value])
      .sort(([a], [b]) => byText(a, b)),
  );

/**
 * How the element, as the running page shows it, differs from what is written for it: it was `made` by a script, its
 * `words` or drawing were, or only its attributes (`look`) changed. `null` when it is as written.
 */
function difference(el: Element, source: Document): 'made' | 'words' | 'look' | null {
  if (el.matches(NOT_SEEN)) return null;
  const doc = el.ownerDocument;
  const id = el.getAttribute('data-kb-id');
  if (id === null) return el.matches(IMPLIED) && el.querySelector(':scope [data-kb-id]') ? null : 'made';
  const same = `[data-kb-id="${id}"]`;
  const copies = Array.from(doc.querySelectorAll(same));
  const writtenCopies = source.querySelectorAll(same);
  // More copies than the page text gives (the parser makes its own for bad nesting): a script copied it
  if (copies.length > writtenCopies.length) return 'made';
  const was = writtenCopies[copies.indexOf(el)];
  if (!was) return 'made';
  if (drawn(el) || ownText(el) !== ownText(was)) return 'words';
  // Only what a hand edit writes over: an element's own style, or how a drawing is drawn. A script adding a class (a
  // reveal on scroll, the active tab) does so again after an edit, so nothing is lost.
  const look = el.closest('svg') ? attributes(el) !== attributes(was) : !sameStyle(el, was);
  return look ? 'look' : null;
}

/**
 * Whether changing `el` by hand means keeping the frame as it looks now.
 * @param el - The clicked element of the running (or frozen) page, which carries `data-kb-id`.
 * @param source - `written()` of the page's text.
 */
export function mustAsk(el: Element, source: Document): boolean {
  if (difference(el, source)) return true;
  // A box written empty that a script filled: the click lands on the box
  const id = el.getAttribute('data-kb-id');
  const was = id === null ? null : source.querySelector(`[data-kb-id="${id}"]`);
  const writtenNothing = was && was.children.length === 0 && !ownText(was);
  return !!writtenNothing && Array.from(el.querySelectorAll('*')).some((c) => difference(c, source));
}

/**
 * Whether the written things in a box stand in another order than the page has them (a script sorted a list, or put
 * something in or took it out): a place on screen then says nothing about a place in the page.
 */
export function rearranged(box: Element, source: Document): boolean {
  const ids = (el: Element) =>
    Array.from(el.children)
      .map((c) => c.getAttribute('data-kb-id'))
      .filter((id) => id !== null);
  const id = box.getAttribute('data-kb-id');
  const was = box.localName === 'body' ? source.body : id && source.querySelector(`[data-kb-id="${id}"]`);
  return !!was && ids(box).join() !== ids(was).join();
}

/** The elements of a page a person could click on. */
export function clickable(doc: Document): Element[] {
  return Array.from(doc.body?.querySelectorAll('*') ?? []).filter((el) => {
    if (el.matches(NOT_SEEN)) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}

/**
 * Whether scripts made words or a drawing a person can see (what a design-system component draws inside itself does
 * not count). Only meaningful when the frame looks different with its scripts off.
 */
export function makesContent(doc: Document, source: Document): boolean {
  return clickable(doc).some((el) => {
    const how = difference(el, source);
    // A drawing changed by its attributes (a <path> redrawn) counts; a class set on a box does not
    return how === 'made' || how === 'words' || (how === 'look' && !!el.closest('svg'));
  });
}

/**
 * What a frame is.
 * @param looksSame - Whether it looks the same with its scripts off.
 */
export function kindOf(looksSame: boolean, doc: Document, source: Document): FrameKind {
  if (looksSame) return 'static';
  return makesContent(doc, source) ? 'script-rendered' : 'runtime-styled';
}

/** What a person is told about a frame that is not static; no word of how it is built. */
export const WHY: Record<FrameKind, string> = {
  static: '',
  'runtime-styled':
    'This frame finishes its look each time it opens, so while you edit it you see it as it looked when you started.',
  'script-rendered':
    'Part of this frame is made while it runs. If you edit that part by hand, the frame stays as it looks now: its movement and buttons stop working.',
};
