/**
 * What a frame is (static, runtime-styled, script-rendered) and when a hand edit has to ask first.
 *
 * The question is asked for a thing that is not written in the page as it is seen: something a script made, words or a
 * drawing a script put there, or a box a script filled. Anything else is edited in the page's own text, and the
 * frame's movement and buttons keep working.
 */
import { annotate } from './source';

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

const DRAWING = 'canvas, svg, img, video';
const NOT_SEEN = 'head, head *, script, style, template, noscript';

/** The page as written, with the same ids the edit copy carries. */
export function written(source: string): Document {
  return new DOMParser().parseFromString(annotate(source), 'text/html');
}

function drawn(el: Element): boolean {
  return el.localName === 'canvas' && !!(el as { __kbDrawn?: boolean }).__kbDrawn;
}

/** Whether the element, as the running page shows it, differs from what is written for it. */
function changedByScript(el: Element, source: Document, doc: Document): boolean {
  if (el.matches(NOT_SEEN)) return false;
  const id = el.getAttribute('data-kb-id');
  if (id === null) return !!ownText(el) || el.matches(DRAWING);
  const same = `[data-kb-id="${id}"]`;
  const copies = Array.from(doc.querySelectorAll(same));
  const writtenCopies = source.querySelectorAll(same);
  // More copies than the page text gives (the parser makes its own for bad nesting): a script copied it
  if (copies.length > writtenCopies.length) return true;
  const was = writtenCopies[copies.indexOf(el)];
  if (!was) return true;
  return (
    drawn(el) || ownText(el) !== ownText(was) || (el.getAttribute('style') ?? '') !== (was.getAttribute('style') ?? '')
  );
}

/**
 * Whether changing `el` by hand means keeping the frame as it looks now.
 * @param el - The clicked element of the running (or frozen) page, which carries `data-kb-id`.
 * @param source - `written()` of the page's text.
 */
export function mustAsk(el: Element, source: Document): boolean {
  const doc = el.ownerDocument;
  if (changedByScript(el, source, doc)) return true;
  // A box written empty (or with other content) that a script filled: the click lands on the box
  const id = el.getAttribute('data-kb-id');
  const was = id === null ? null : source.querySelector(`[data-kb-id="${id}"]`);
  const writtenNothing = was && was.children.length === 0 && !ownText(was);
  return !!writtenNothing && Array.from(el.querySelectorAll('*')).some((c) => changedByScript(c, source, doc));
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
  return clickable(doc).some(
    (el) => changedByScript(el, source, doc) && (!!ownText(el) || el.matches(DRAWING) || !!el.closest('svg')),
  );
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
