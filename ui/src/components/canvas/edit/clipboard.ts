/** Parts of a frame that were copied, and how they are written into another frame so that they look the same there. */
import { originOf, rulesIn, type Rule } from './cascade';
import { isFree } from './drop';
import { textOf } from './source';

/** How one element looked where it was copied. */
interface Look {
  /** What the browser made of it. */
  seen: Record<string, string>;
  /** Sizes and places as somebody wrote them; a side nobody set is left out. */
  written: Record<string, string>;
  /** Values taken from a shared style. */
  shared: Record<string, string>;
  /** A shared text style that is the whole of the font. */
  font?: string;
}

/** What a `font` value says at once. */
export const FONT = ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height'];

/** One copied part. */
export interface Clip {
  /** As it is written in its page. */
  text: string | null;
  /** The part as it stood on screen, with nothing of the editor in it. */
  html: string;
  looks: Look[];
  free: boolean;
  /** Its pictures that are files of the frame, by how the page names them; read when it is copied. */
  pictures: Map<string, Promise<File | null>>;
}

/** What was copied last, in any frame of this window. */
export interface Clipboard {
  canvasId: string;
  boardId: string;
  clips: Clip[];
  words: string;
}

let held: Clipboard | null = null;
/** What was copied last inside a frame. */
export const clipboard = () => held;
/** Keep what was copied; `null` forgets it. */
export const hold = (next: Clipboard | null) => {
  held = next;
};

/** What one element hands on to those in it, first: a part inside is compared once its parent is right. */
const SEEN = (
  'color font-family font-size font-weight font-style font-variant-caps font-stretch letter-spacing word-spacing ' +
  'line-height text-align text-indent text-transform text-shadow white-space word-break overflow-wrap hyphens direction ' +
  'list-style-type list-style-position list-style-image border-collapse border-spacing caption-side visibility cursor ' +
  'text-decoration-line text-decoration-style text-decoration-color text-decoration-thickness text-underline-offset ' +
  'display position float clear box-sizing overflow-x overflow-y vertical-align z-index opacity order resize appearance ' +
  'flex-direction flex-wrap flex-grow flex-shrink justify-content align-items align-content align-self justify-items ' +
  'justify-self row-gap column-gap grid-auto-flow table-layout object-fit object-position aspect-ratio ' +
  'padding-top padding-right padding-bottom padding-left ' +
  'border-top-style border-right-style border-bottom-style border-left-style ' +
  'border-top-width border-right-width border-bottom-width border-left-width ' +
  'border-top-color border-right-color border-bottom-color border-left-color ' +
  'border-top-left-radius border-top-right-radius border-bottom-right-radius border-bottom-left-radius ' +
  'background-color background-image background-size background-position background-repeat background-clip ' +
  'box-shadow outline-width outline-style outline-color outline-offset transform transform-origin filter ' +
  'backdrop-filter mix-blend-mode clip-path accent-color fill stroke stroke-width stroke-linecap stroke-linejoin ' +
  'stroke-dasharray fill-opacity stroke-opacity -webkit-line-clamp -webkit-box-orient text-overflow'
).split(' ');
/** For these the browser gives what they came to, in pixels: what somebody wrote is what is kept. */
const WRITTEN: Record<string, string> = {
  width: 'auto',
  height: 'auto',
  'min-width': 'auto',
  'min-height': 'auto',
  'max-width': 'none',
  'max-height': 'none',
  'flex-basis': 'auto',
  'margin-top': '0px',
  'margin-right': '0px',
  'margin-bottom': '0px',
  'margin-left': '0px',
  top: 'auto',
  right: 'auto',
  bottom: 'auto',
  left: 'auto',
  'grid-template-columns': 'none',
  'grid-template-rows': 'none',
  'grid-column-start': 'auto',
  'grid-column-end': 'auto',
  'grid-row-start': 'auto',
  'grid-row-end': 'auto',
};
const MARGINS = /^margin-/;
const SHARED = /^var\(--[\w-]+\)$/;

const all = (el: Element): Element[] => [el, ...Array.from(el.querySelectorAll('*'))];
/** What a copied part does not bring along: it would change the page it is pasted into. */
const LEFT = 'script, style, link, meta, base, [data-kb-ghost]';
const view = (el: Element) => el.ownerDocument.defaultView!;

function lookOf(el: Element, rules: Rule[]): Look {
  const css = view(el).getComputedStyle(el);
  const look: Look = { seen: {}, written: {}, shared: {} };
  for (const p of SEEN) {
    // it is told in pixels of the box it was in, and does nothing on a part that is not turned
    if (p === 'transform-origin' && css.getPropertyValue('transform') === 'none') continue;
    look.seen[p] = css.getPropertyValue(p);
    if (!/color|fill|stroke|font|shadow/.test(p)) continue;
    const from = originOf(el, p, rules)?.value;
    if (from && SHARED.test(from)) look.shared[p] = from;
  }
  const whole = originOf(el, 'font', rules)?.value;
  if (whole && SHARED.test(whole)) {
    const apart = FONT.some((p) => (originOf(el, p, rules)?.value ?? whole) !== whole);
    // the style's name stands for the whole font only: for one part of it, it would be nothing
    for (const p of FONT) if (look.shared[p] === whole) delete look.shared[p];
    if (!apart) look.font = whole;
  }
  for (const p of Object.keys(WRITTEN)) {
    if (MARGINS.test(p)) look.written[p] = css.getPropertyValue(p);
    const from = originOf(el, p, rules)?.value;
    if (from && !/^(inherit|unset|revert)/.test(from) && !from.includes('var(')) {
      // a shorthand says several things at once: what it came to is taken then
      const alone = css.getPropertyValue(p);
      look.written[p] = /\s(?![^(]*\))/.test(from) || from === '0' ? alone : from;
      if (p === 'flex-basis') look.written[p] = alone;
    } else if (from?.includes('var(')) look.written[p] = css.getPropertyValue(p);
  }
  return look;
}

/** An element as markup, without what the editor put on it. */
export function clean(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  for (const x of all(copy)) {
    for (const a of Array.from(x.attributes))
      // a copy of a component stays one, wherever it is pasted
      if (
        /^data-kb-(?!name$|locked$|hidden$|group$|link$|component$|sync$|part$|was$|given$)/.test(a.name) ||
        /^on/i.test(a.name)
      )
        x.removeAttribute(a.name);
    if (x.matches('script, [data-kb-ghost]')) x.remove();
  }
  return copy.outerHTML;
}

/** Whether an address is a file of the frame. */
const own = (src: string) => !!src && !/^(data:|blob:|https?:|\/\/|\/)/i.test(src);

/**
 * Remember some parts of a frame.
 * @param page - The page text, for parts written in it.
 * @param read - Reads a file of the frame.
 */
export function clip(
  els: Element[],
  page: string,
  read: (address: string, name: string) => Promise<File | null>,
): Clip[] {
  const rules = els.length ? rulesIn(els[0].ownerDocument) : [];
  return els.map((el) => {
    const id = el.getAttribute('data-kb-id');
    let text: string | null = null;
    try {
      text = id === null ? null : textOf(page, Number(id));
    } catch {
      // tangled with its neighbours: only its look is known
    }
    const pictures: Clip['pictures'] = new Map();
    for (const x of all(el)) {
      const src = x.localName === 'img' ? (x.getAttribute('src') ?? '') : '';
      if (own(src) && !pictures.has(src))
        pictures.set(src, read((x as HTMLImageElement).src, src.split('/').pop() ?? 'picture'));
    }
    const html = clean(el);
    return {
      text,
      html,
      looks: all(el)
        .filter((x) => !x.closest(LEFT))
        .map((x) => lookOf(x, rules)),
      free: isFree(el),
      pictures,
    };
  });
}

/**
 * The markup of a copied part for a place in another page: whatever that page would make different is written on the
 * element itself. The page is left as it was.
 * @param srcs - What the pictures of the part are called in this frame.
 */
export function dressed(clip: Clip, parent: Element, before: Element | null, srcs: Map<string, string>): string {
  const doc = parent.ownerDocument;
  // a row or a cell can stand by itself in a template only
  const holder = doc.createElement('template');
  holder.innerHTML = clip.html;
  holder.content.querySelectorAll(LEFT).forEach((x) => x.remove());
  const el = holder.content.firstElementChild as HTMLElement | null;
  if (!el) return clip.html;
  const parts = all(el);
  for (const x of parts) {
    x.removeAttribute('class');
    if (x.id && doc.getElementById(x.id)) freeId(x, parts);
    const src = x.getAttribute('src');
    if (src !== null && srcs.has(src)) x.setAttribute('src', srcs.get(src)!);
    x.removeAttribute('srcset');
  }
  parent.insertBefore(el, before);
  try {
    const rules = rulesIn(doc);
    const same = clip.looks.length === parts.length;
    parts.forEach((x, i) => {
      if (!same || !('style' in x)) return;
      const { style } = x as HTMLElement;
      const look = clip.looks[i];
      const css = view(x).getComputedStyle(x);
      if (look.font) {
        style.setProperty('font', look.font);
        if (FONT.some((p) => css.getPropertyValue(p) !== look.seen[p])) style.removeProperty('font');
      }
      const differs = Object.entries(look.seen).filter(([p, v]) => css.getPropertyValue(p) !== v);
      for (const [p, v] of differs) {
        if (css.getPropertyValue(p) === v) continue; // set right by one before it
        style.setProperty(p, look.shared[p] ?? v);
        if (css.getPropertyValue(p) !== v) style.setProperty(p, v, 'important');
      }
      for (const [p, none] of Object.entries(WRITTEN)) {
        const want = look.written[p] ?? none;
        const has = MARGINS.test(p) ? css.getPropertyValue(p) : (originOf(x, p, rules)?.value ?? none);
        if (has !== want) style.setProperty(p, want);
      }
    });
    return clean(el);
  } finally {
    el.remove();
  }
}

/** Give a part another `id`, and what points to it inside the copied part the new one. */
function freeId(x: Element, parts: Element[]): void {
  const doc = x.ownerDocument;
  const old = x.id;
  let n = 2;
  while (doc.getElementById(`${old}-${n}`)) n++;
  x.id = `${old}-${n}`;
  for (const p of parts) {
    for (const a of Array.from(p.attributes))
      if (a.value.includes('url(')) p.setAttribute(a.name, a.value.replace(pointer(old), `$1${x.id}$2`));
    for (const a of ['for', 'aria-labelledby', 'aria-describedby', 'href'])
      if (p.getAttribute(a) === (a === 'href' ? `#${old}` : old)) p.setAttribute(a, a === 'href' ? `#${x.id}` : x.id);
  }
}
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Where a style or a drawing points to an element by its name: `url(#name)`. */
const pointer = (id: string) => new RegExp(`(url\\(\\s*["']?#)${literal(id)}(["']?\\s*\\))`, 'g');

/** A copied part for its own page, as it was written there; names that must be the only ones are changed. */
export function sameText(clip: Clip, doc: Document): string {
  if (clip.text === null) return clip.html;
  const ids = [...clip.text.matchAll(/\sid=(?:"([^"]+)"|'([^']+)')/g)].map((m) => m[1] ?? m[2]);
  let out = clip.text;
  for (const id of new Set(ids)) {
    if (!doc.getElementById(id)) continue;
    let n = 2;
    while (doc.getElementById(`${id}-${n}`)) n++;
    out = out
      .replace(
        new RegExp(
          `(\\s(?:(?:id|for|aria-labelledby|aria-describedby)=["']|(?:xlink:)?href=["']#))${literal(id)}(["'])`,
          'g',
        ),
        `$1${id}-${n}$2`,
      )
      .replace(pointer(id), `$1${id}-${n}$2`);
  }
  return out;
}
