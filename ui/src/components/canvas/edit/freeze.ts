/**
 * Write down a page as it looks after its scripts ran: the styles they made, what its custom elements drew, what is
 * typed in its fields and what its canvases show. Loaded again with scripts off, it looks the same.
 */

export interface FreezeOptions {
  /**
   * `edit`: the edit copy. Scripts stay where they are, made inert, so that selectors that count children still match.
   * `convert`: the frame as drawn, to be saved. Scripts and the design system's own tags are left out; the server adds
   * the design system again when the frame is opened.
   */
  mode: 'edit' | 'convert';
}

const INERT = 'text/kb-off';

/** What moves by itself stands still while it is edited; a delay long past puts an animation that ends at its end. */
const STILL =
  '*, *::before, *::after { animation-delay: -1000s !important; animation-play-state: paused !important; transition: none !important; }';

/** What the edit copy marks for `convert`, which is made from it: the page never sees these. */
const MARKS = ['id', 'host', 'begin', 'amount', 'empty', 'hollow', 'scroll', 'lifted', 'unread'].map(
  (m) => `data-kb-${m}`,
);

function stillStyle(doc: Document): HTMLStyleElement {
  const el = styleElement(doc, STILL);
  el.setAttribute('data-kb-still', '');
  return el;
}

const rulesText = (sheet: CSSStyleSheet) => Array.from(sheet.cssRules, (r) => r.cssText).join('\n');

/** A style element whose rules were added through the object model has text that says less than its rules. */
function liveCss(style: HTMLStyleElement): string | null {
  const sheet = style.sheet;
  if (!sheet) return null;
  const probe = style.ownerDocument.implementation.createHTMLDocument('');
  const written = probe.createElement('style');
  written.textContent = style.textContent;
  probe.head.appendChild(written);
  const now = rulesText(sheet);
  return written.sheet && rulesText(written.sheet) === now ? null : now;
}

function styleElement(doc: Document, css: string): HTMLStyleElement {
  const el = doc.createElement('style');
  el.textContent = css;
  return el;
}

function sourceList(root: Document | ShadowRoot): CSSStyleSheet[] {
  return Array.from((root as { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets ?? []);
}

/** On what stands for a drawing that could not be read. */
export const UNREAD = 'data-kb-unread';
const NOTHING = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/** A picture in place of a canvas, taking the same room. */
function picture(canvas: HTMLCanvasElement, copy: Element): Element {
  const img = canvas.ownerDocument.createElement('img');
  for (const a of Array.from(copy.attributes)) img.setAttribute(a.name, a.value);
  try {
    img.src = canvas.toDataURL();
  } catch {
    // a browser gives nobody a drawing that holds a picture from another site
    img.src = NOTHING;
    img.setAttribute(UNREAD, '');
  }
  img.alt = canvas.getAttribute('aria-label') ?? '';
  const css = canvas.ownerDocument.defaultView!.getComputedStyle(canvas);
  // A rule written for `canvas` no longer matches, so what gave it its box goes on the picture itself
  for (const prop of [
    'display',
    'width',
    'height',
    'box-sizing',
    'margin',
    'padding',
    'border',
    'border-radius',
    'background',
    'box-shadow',
    'vertical-align',
    'position',
    'top',
    'left',
  ]) {
    img.style.setProperty(prop, css.getPropertyValue(prop));
  }
  return img;
}

/** Walk the page and its copy side by side, writing into the copy what only the running page knows. */
function settle(live: Element, copy: Element, opts: FreezeOptions): void {
  const liveKids = Array.from(live.children);
  const copyKids = Array.from(copy.children);
  liveKids.forEach((child, i) => settle(child, copyKids[i], opts));

  const tag = live.localName;
  for (const a of Array.from(copy.attributes)) {
    if (/^on/i.test(a.name) || (/^(href|src|action|formaction)$/i.test(a.name) && /^\s*javascript:/i.test(a.value)))
      copy.removeAttribute(a.name);
  }
  if (opts.mode === 'edit') {
    const still = (name: string, mark: string, value: string) => {
      copy.setAttribute(mark, copy.getAttribute(name) ?? '');
      copy.setAttribute(name, value);
    };
    if (/^animate/i.test(tag)) still('begin', 'data-kb-begin', 'indefinite');
    if (tag === 'marquee') still('scrollamount', 'data-kb-amount', '0');
    if (customElementFromDesignSystem(live)) copy.setAttribute('data-kb-host', '');
  } else {
    // Made from an edit copy: what was held still there moves again
    for (const [name, mark] of [
      ['begin', 'data-kb-begin'],
      ['scrollamount', 'data-kb-amount'],
    ]) {
      const was = live.getAttribute(mark);
      if (was) copy.setAttribute(name, was);
      else if (was !== null) copy.removeAttribute(name);
    }
  }
  // With scripts off a browser shows what is inside, which the running page never did
  if (tag === 'noscript') copy.textContent = '';
  else if (tag === 'style') {
    const css = liveCss(live as HTMLStyleElement);
    if (css !== null) copy.textContent = css;
  } else if (tag === 'input') {
    const input = live as HTMLInputElement;
    if (input.type === 'checkbox' || input.type === 'radio') copy.toggleAttribute('checked', input.checked);
    else if (input.type !== 'file' && input.value !== input.defaultValue) copy.setAttribute('value', input.value);
  } else if (tag === 'textarea') {
    copy.textContent = (live as HTMLTextAreaElement).value;
  } else if (tag === 'option') {
    copy.toggleAttribute('selected', (live as HTMLOptionElement).selected);
  }

  const shadow = live.shadowRoot;
  const designSystem = opts.mode === 'convert' && customElementFromDesignSystem(live);
  if (shadow && !designSystem) {
    const template = live.ownerDocument.createElement('template');
    template.setAttribute('shadowrootmode', 'open');
    const holder = live.ownerDocument.createElement('div');
    const own = (n: Node) => !(n instanceof live.ownerDocument.defaultView!.Element && n.hasAttribute('data-kb-still'));
    for (const node of Array.from(shadow.childNodes).filter(own)) holder.appendChild(node.cloneNode(true));
    const liveInside = Array.from(shadow.children).filter(own);
    Array.from(holder.children).forEach((c, i) => settle(liveInside[i], c, opts));
    for (const sheet of sourceList(shadow)) holder.appendChild(styleElement(live.ownerDocument, rulesText(sheet)));
    if (opts.mode === 'edit') holder.appendChild(stillStyle(live.ownerDocument));
    template.content.append(...Array.from(holder.childNodes));
    copy.prepend(template);
  }

  if (tag === 'canvas') copy.replaceWith(picture(live as HTMLCanvasElement, copy));
  else if (tag === 'script') {
    const type = (live.getAttribute('type') ?? '').toLowerCase();
    if (/json|text\/template|text\/x-/.test(type)) return;
    if (opts.mode === 'convert') copy.remove();
    else {
      copy.setAttribute('type', INERT);
      copy.removeAttribute('src');
    }
  } else if (tag === 'meta' && /refresh/i.test(live.getAttribute('http-equiv') ?? '')) copy.remove();
  else if (
    opts.mode === 'convert' &&
    ['data-kb-ds', 'data-kb-still', 'data-kb-sizes'].some((a) => live.hasAttribute(a))
  )
    copy.remove();
}

/** A custom element drawn by the canvas's design system: the server's script draws it again wherever it is. */
function customElementFromDesignSystem(el: Element): boolean {
  if (el.hasAttribute('data-kb-host')) return true;
  const win = el.ownerDocument.defaultView as (Window & { customElements: CustomElementRegistry }) | null;
  const made = win?.customElements.get(el.localName);
  return made?.name === 'KbDsElement';
}

/** The page as it stands, as text. */
export function freeze(doc: Document, opts: FreezeOptions): string {
  const root = doc.documentElement;
  const copy = root.cloneNode(true) as Element;
  settle(root, copy, opts);
  const head = copy.querySelector('head') ?? copy;
  for (const sheet of sourceList(doc)) head.appendChild(styleElement(doc, rulesText(sheet)));
  if (opts.mode === 'edit') head.appendChild(stillStyle(doc));
  if (opts.mode === 'convert') {
    // Shadow roots are inside templates by now, so each of those is walked too
    const clean = (root: ParentNode) => {
      for (const mark of MARKS) root.querySelectorAll(`[${mark}]`).forEach((el) => el.removeAttribute(mark));
      root.querySelectorAll('template').forEach((t) => clean(t.content));
    };
    MARKS.forEach((mark) => copy.removeAttribute(mark));
    clean(copy);
  }
  const doctype = doc.doctype ? `${new XMLSerializer().serializeToString(doc.doctype)}\n` : '';
  return doctype + copy.outerHTML;
}

/**
 * Run in a page before its own scripts, so that a 3D drawing can still be read after it was painted: without this a
 * WebGL canvas reads back empty.
 */
export const KEEP_DRAWINGS = `(() => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    this.__kbDrawn = true;
    return get.call(this, type, /webgl/.test(type) ? { ...options, preserveDrawingBuffer: true } : options);
  };
})();`;
