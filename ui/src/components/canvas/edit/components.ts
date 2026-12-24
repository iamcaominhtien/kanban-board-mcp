/**
 * Components made from a selection, and their copies.
 *
 * A component is kept in the design system as self-contained markup with a `<slot>` for each run of words. A copy on a
 * frame is ordinary markup that carries two attributes: which component it is a copy of, and what it looked like when
 * it was last made equal. So a copy is edited like anything else, and "Update copies" can still find every one.
 * A component an AI wrote (with its own style rules) is used as `<ds-tag>` instead; the served script draws it.
 */
import type { DesignComponent } from '../../../api/canvases';
import { clip, dressed } from './clipboard';
import { toComponent } from './component';
import { insertBeside, readPage, remove, setAttribute, textOf, applyEdits } from './source';

export const COMPONENT = 'data-kb-component';
export const SYNC = 'data-kb-sync';

/** The server cuts a longer component short, so a selection that does not fit is refused. */
export const MAX_COMPONENT_HTML = 60_000;

/** Marks a component made here: its look is all in its markup, so a copy is plain markup. */
const MADE = '/*kb*/';

/** Where a copy stands is its own affair and stays when it is made equal. */
const PLACED = [
  'position',
  'inset',
  'left',
  'top',
  'right',
  'bottom',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'z-index',
  'order',
  'align-self',
  'justify-self',
  'grid-column-start',
  'grid-column-end',
  'grid-row-start',
  'grid-row-end',
];
/** What an element would take from the page it is put in: written on the copy, so that it looks the same anywhere. */
const INHERITED = [
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-transform',
];
/** Names a person gave the layer itself; a copy keeps them. */
const OWN = ['data-kb-name', 'data-kb-locked', 'data-kb-hidden', 'data-kb-group'];
const NO_WORDS = new Set(['style', 'script', 'svg', 'option', 'textarea', 'title', 'template']);

/** Whether the component was made from a selection, so that a copy of it is plain markup. */
export const isMadeHere = (c: Pick<DesignComponent, 'css'>): boolean => c.css.startsWith(MADE);

/** A short stamp of some text; equal texts have equal stamps. */
function hash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** Names one version of a component's look. */
export const stampOf = (c: Pick<DesignComponent, 'html' | 'css'>): string => hash(`${c.html}\n${c.css}`);

/** The one element some markup stands for, in a document that draws nothing. */
function parsed(markup: string): HTMLElement | null {
  const holder = document.implementation.createHTMLDocument('').createElement('template');
  holder.innerHTML = markup;
  return holder.content.firstElementChild as HTMLElement | null;
}

/** The runs of words of an element, in the order they are written. */
function runs(el: Node, into: Text[] = []): Text[] {
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === 3 && child.textContent?.trim()) into.push(child as Text);
    else if (child.nodeType === 1 && !NO_WORDS.has((child as Element).localName)) runs(child, into);
  }
  return into;
}

/** The runs of words of an element. */
export const wordsOf = (el: Element): string[] => runs(el).map((t) => t.data);

/** What an element looks like, its words and its place aside. */
export function formOf(el: Element): string {
  const copy = parsed(el.outerHTML);
  if (!copy) return '';
  for (const t of runs(copy)) t.data = '·';
  for (const p of PLACED) copy.style?.removeProperty(p);
  for (const x of [copy, ...Array.from(copy.querySelectorAll<HTMLElement>('*'))]) {
    for (const a of Array.from(x.attributes)) if (a.name.startsWith('data-kb-')) x.removeAttribute(a.name);
    // written the one way, whoever wrote it last
    const style = x.style?.cssText;
    if (style) x.setAttribute('style', style);
    else x.removeAttribute('style');
  }
  return hash(copy.outerHTML);
}

const syncOf = (c: DesignComponent, el: Element) => `${stampOf(c)}:${formOf(el)}`;

/** A component's markup with the given words; a run without one keeps the component's. */
function filled(c: DesignComponent, words: string[]): HTMLElement | null {
  const el = parsed(c.html);
  if (!el) return null;
  const slots = [...(el.matches('slot') ? [el] : []), ...Array.from(el.querySelectorAll('slot'))];
  slots.forEach((slot, i) => {
    const n = /^t(\d+)$/.exec(slot.getAttribute('name') ?? '');
    const said = words[n ? Number(n[1]) - 1 : i];
    slot.replaceWith(said ?? slot.textContent ?? '');
  });
  return el;
}

/**
 * The page text of a new copy.
 * @param margin - The margin the place needs, when it needs one.
 */
export function copyMarkup(c: DesignComponent, margin = ''): string {
  // an AI's component is drawn by the script the canvas serves, with its own words
  if (!isMadeHere(c)) return `<${c.tag}${margin ? ` style="margin:${margin}"` : ''}></${c.tag}>`;
  const el = filled(c, []);
  if (!el) return '';
  if (margin) el.style.margin = margin;
  el.setAttribute(COMPONENT, c.tag);
  el.setAttribute(SYNC, syncOf(c, el));
  return el.outerHTML;
}

/** A tag for a new component: from its name, and no other has it. */
export function tagFor(name: string, taken: string[]): string {
  const slug =
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/gi, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48)
      .replace(/-$/, '') || 'component';
  let tag = `ds-${slug}`;
  for (let i = 2; taken.includes(tag); i++) tag = `ds-${slug}-${i}`;
  return tag;
}

/** A picture of the frame as part of the markup, so that the component shows it in every frame. */
async function inline(src: string): Promise<string | null> {
  try {
    const blob = await (await fetch(src)).blob();
    return await new Promise((done) => {
      const reader = new FileReader();
      reader.onload = () => done(String(reader.result));
      reader.onerror = () => done(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** A page with nothing but the shared values, to see what an element needs written on it to look as it does. */
function blank(vars: string): { body: HTMLElement; done: () => void } {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-10000px;width:800px;height:600px;border:0;visibility:hidden';
  document.body.append(frame);
  const doc = frame.contentDocument!;
  const style = doc.createElement('style');
  style.textContent = `:root { ${vars.replace(/<\/style/gi, '')} }`;
  doc.head.append(style);
  return { body: doc.body, done: () => frame.remove() };
}

export type Made = { component: DesignComponent } | { problem: string };

/**
 * Make a component that looks like an element on screen.
 * @param el - The element, in the frame that draws it.
 * @param vars - The canvas's shared values as `--name: value;` declarations.
 */
export async function componentFrom(el: Element, vars: string, tag: string, name: string): Promise<Made> {
  const win = el.ownerDocument.defaultView!;
  const srcs = new Map<string, string>();
  for (const img of [el, ...Array.from(el.querySelectorAll('*'))].filter((x) => x.localName === 'img')) {
    const src = img.getAttribute('src') ?? '';
    if (!src || /^(data:|https?:)/i.test(src)) continue;
    const data = await inline((img as HTMLImageElement).src);
    if (!data) return { problem: 'A picture in this selection could not be read. Try again.' };
    srcs.set(src, data);
  }
  const [copied] = clip([el], '', () => Promise.resolve(null));
  const page = blank(vars);
  let markup: string;
  try {
    markup = dressed(copied, page.body, null, srcs);
  } finally {
    page.done();
  }
  const root = parsed(markup);
  if (!root) return { problem: 'This cannot be saved as a component.' };
  const css = win.getComputedStyle(el);
  const look = copied.looks[0];
  for (const p of PLACED) {
    if (p === 'position' && !/absolute|fixed|sticky/.test(css.position)) continue;
    root.style.removeProperty(p);
  }
  for (const p of INHERITED) {
    const v = look?.shared[p] ?? look?.seen[p];
    if (v) root.style.setProperty(p, v);
  }
  for (const a of [COMPONENT, SYNC, ...OWN]) root.removeAttribute(a);
  const inner = toComponent(root, tag, '').component.html;
  if (inner.length > MAX_COMPONENT_HTML)
    return { problem: 'This is too big to be a component. Select something smaller, or use smaller pictures.' };
  const display = /^(block|flex|grid|table|list-item)$/.test(css.display) ? 'block' : 'inline-block';
  const slots = Array.from({ length: runs(root).length }, (_, i) => `t${i + 1}`);
  return {
    component: {
      tag,
      name,
      description: '',
      props: [],
      slots,
      html: inner,
      css: `${MADE}:host{display:${display}}`,
    },
  };
}

/** The ids of the copies written in a page, those inside another copy of the same component aside. */
export function copiesIn(source: string, tag: string): number[] {
  if (!source.includes(COMPONENT)) return [];
  const page = readPage(source);
  const mine = new Set(page.elements.filter((e) => e.attrs.some((a) => a.name === COMPONENT && a.value === tag)));
  return page.elements.flatMap((el, id) => {
    if (!mine.has(el)) return [];
    for (let p = el.parentNode; p && 'tagName' in p; p = p.parentNode) if (mine.has(p)) return [];
    return [id];
  });
}

/** The ids of the elements written as `<tag>`. */
export function usesIn(source: string, tag: string): number[] {
  if (!source.toLowerCase().includes(`<${tag}`)) return [];
  return readPage(source).elements.flatMap((el, id) => (el.tagName === tag ? [id] : []));
}

/** How many copies of a component a page has, however they are written. */
export const countIn = (source: string, tag: string): number =>
  copiesIn(source, tag).length + usesIn(source, tag).length;

const writtenAt = (source: string, id: number) => parsed(textOf(source, id));

/** How a copy stands to its component: equal, changed by hand since it was made equal, or the component moved on. */
export function stateOf(source: string, id: number, c: DesignComponent): 'same' | 'changed' | 'behind' {
  const el = writtenAt(source, id);
  if (!el) return 'same';
  const [stamp, form] = (el.getAttribute(SYNC) ?? '').split(':');
  if (form !== formOf(el)) return 'changed';
  return stamp === stampOf(c) ? 'same' : 'behind';
}

/** Put other markup where an element is. */
function swap(source: string, id: number, markup: string): string {
  const added = applyEdits(source, insertBeside(source, id, 'after', markup).edits);
  return applyEdits(added, remove(added, id).edits);
}

/** The page with one copy made equal to its component; its words, its place and its layer name stay. */
function renewed(source: string, id: number, c: DesignComponent): string {
  const was = writtenAt(source, id);
  if (!was) return source;
  const next = filled(c, wordsOf(was));
  if (!next) return source;
  for (const p of PLACED) {
    const v = was.style.getPropertyValue(p);
    if (v) next.style.setProperty(p, v, was.style.getPropertyPriority(p));
  }
  for (const a of OWN) if (was.hasAttribute(a)) next.setAttribute(a, was.getAttribute(a)!);
  next.setAttribute(COMPONENT, c.tag);
  next.setAttribute(SYNC, syncOf(c, next));
  return swap(source, id, next.outerHTML);
}

/** The page with every copy of a component equal to it. */
export function updated(source: string, c: DesignComponent): string {
  // from the last one: replacing an element leaves the numbers of those before it
  return copiesIn(source, c.tag)
    .reverse()
    .reduce((page, id) => renewed(page, id, c), source);
}

/** The page with an element marked as a copy that is equal to the component: the selection it was made from. */
export function marked(source: string, id: number, c: DesignComponent): string {
  const tagged = applyEdits(source, setAttribute(source, id, COMPONENT, c.tag).edits);
  const el = writtenAt(tagged, id);
  return el ? applyEdits(tagged, setAttribute(tagged, id, SYNC, syncOf(c, el)).edits) : source;
}

/** A `<ds-tag>` written out as ordinary markup that looks the same, for when its component goes away. */
function written(source: string, id: number, c: DesignComponent): string {
  const use = writtenAt(source, id);
  const el = parsed(c.html);
  if (!use || !el) return source;
  const holder = use.ownerDocument.createElement('div');
  holder.innerHTML = el.outerHTML;
  for (const slot of Array.from(holder.querySelectorAll('slot'))) {
    const name = slot.getAttribute('name');
    const given = Array.from(use.childNodes).filter((n) =>
      name
        ? n.nodeType === 1 && (n as Element).getAttribute('slot') === name
        : n.nodeType === 3
          ? !!n.textContent?.trim()
          : n.nodeType === 1 && !(n as Element).hasAttribute('slot'),
    );
    slot.replaceWith(...(given.length ? given.map((n) => n.cloneNode(true)) : Array.from(slot.childNodes)));
  }
  let css = '';
  if (!isMadeHere(c) && c.css.trim())
    css = `<style>@scope { ${c.css.replace(/<\/style/gi, '').replace(/:host\b/g, ':scope')} }</style>`;
  const display = /:host\s*\{[^}]*display\s*:\s*block/.test(c.css) ? 'block' : 'inline-block';
  const box = use.ownerDocument.createElement('div');
  const style = use.getAttribute('style');
  box.setAttribute('style', `display:${display}${style ? `;${style}` : ''}`);
  box.innerHTML = css + holder.innerHTML;
  return swap(source, id, box.outerHTML);
}

/** The page with no tie left to a component that is deleted: its copies stay, as ordinary elements. */
export function loosened(source: string, c: DesignComponent): string {
  let page = copiesIn(source, c.tag).reduce((s, id) => {
    const a = applyEdits(s, setAttribute(s, id, COMPONENT, null).edits);
    return applyEdits(a, setAttribute(a, id, SYNC, null).edits);
  }, source);
  for (const id of usesIn(page, c.tag).reverse()) page = written(page, id, c);
  return page;
}
