/**
 * Components made from a selection, and their copies.
 *
 * A component is kept in the design system as self-contained markup with a `<slot>` for each run of words. A copy on a
 * frame is ordinary markup that carries two attributes: which component it is a copy of, and what it looked like when
 * it was last made equal. So a copy is edited like anything else, and "Update copies" can still find every one.
 * A component an AI wrote (with its own style rules) is used as `<ds-tag>` instead; the served script draws it.
 */
import type { DesignComponent } from '../../../api/canvases';
import { clip, dressed, FONT } from './clipboard';
import { toComponent } from './component';
import { LINK, linkOf } from '../links';
import { insertBeside, readPage, remove, setAttribute, textOf, applyEdits } from './source';
import { mergeStates, statesFrom, statesOf } from './states';
import { byText } from './order';

export const COMPONENT = 'data-kb-component';
export const SYNC = 'data-kb-sync';
/** Names one element of a component, the same in the component and in every copy of it. */
export const PART = 'data-kb-part';
/** A stamp of the words an element was last given by its component: any other words are the person's. */
const WAS = 'data-kb-was';
/** The same stamp for the link or picture an element was last given. */
const GIVEN = 'data-kb-given';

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

/** What a person fills in: it is the copy's own, like its words. */
const CONTENT = ['href', 'src', 'alt', 'value', 'placeholder'];

/** An element written the one way, its words, its place and the editor's marks aside. */
function shape(el: Element, without: string[]): string {
  const copy = parsed(el.outerHTML);
  if (!copy) return '';
  for (const t of runs(copy)) t.data = '·';
  for (const p of PLACED) copy.style?.removeProperty(p);
  for (const x of [copy, ...Array.from(copy.querySelectorAll<HTMLElement>('*'))]) {
    for (const a of Array.from(x.attributes))
      if (a.name.startsWith('data-kb-') || without.includes(a.name)) x.removeAttribute(a.name);
    // written the one way, whoever wrote it last
    const style = x.style?.cssText;
    if (style) x.setAttribute('style', style);
    else x.removeAttribute('style');
  }
  return hash(copy.outerHTML);
}

/** What an element holds apart from its words and its place: its look and what was filled in. */
export const formOf = (el: Element): string => shape(el, []);

/** What an element looks like: what was filled in does not count. */
const lookOf = (el: Element): string => shape(el, CONTENT);

const syncOf = (c: DesignComponent, el: Element) => `${stampOf(c)}:${lookOf(el)}:${formOf(el)}`;

/** The words written directly in an element, those of the elements in it aside. */
const said = (el: Element): string =>
  Array.from(el.childNodes, (n) => (n.nodeType === 3 ? (n.textContent ?? '') : ''))
    .join('')
    .trim();

const all = (root: Element): Element[] => [root, ...Array.from(root.querySelectorAll('*'))];

/** Whether an element holds words its component did not give it. */
const wrote = (el: Element): boolean => said(el) !== '' && el.getAttribute(WAS) !== hash(said(el));

/** The link, picture or other value filled into an element. */
const filledWith = (el: Element): string =>
  CONTENT.filter((a) => el.hasAttribute(a))
    .map((a) => `${a}=${el.getAttribute(a)}`)
    .join('\n');

/** Whether an element holds a link or a picture its component did not give it. */
const chose = (el: Element): boolean => filledWith(el) !== '' && el.getAttribute(GIVEN) !== hash(filledWith(el));

/** Note on an element the words, link and picture it has now. */
function note(el: Element) {
  if (said(el)) el.setAttribute(WAS, hash(said(el)));
  if (filledWith(el)) el.setAttribute(GIVEN, hash(filledWith(el)));
}

/**
 * Whether an element is, or is in, a copy that stands inside this one: a component made of components. Its names and
 * stamps are that copy's own, and this one leaves them alone.
 */
function tied(root: Element, el: Element): boolean {
  for (let x: Element | null = el; x && x !== root; x = x.parentElement) if (x.hasAttribute(COMPONENT)) return true;
  return false;
}

/** Give every element of a component a name of its own; a name it already has stays. */
function nameParts(root: Element) {
  const taken = new Set<string>();
  const walk = (x: Element) => {
    if (x !== root) {
      let part = x.getAttribute(PART) ?? '';
      while (!part || taken.has(part)) part = Math.random().toString(36).slice(2, 8);
      taken.add(part);
      x.setAttribute(PART, part);
    }
    // a drawing is one thing, however many shapes it has; a copy inside has its own names
    if (x.localName !== 'svg' && (x === root || !x.hasAttribute(COMPONENT)))
      for (const child of Array.from(x.children)) walk(child);
  };
  walk(root);
}

/** A component's markup with the given words; a run without one keeps the component's. */
function filled(c: DesignComponent, words: string[]): HTMLElement | null {
  const el = parsed(c.html);
  if (!el) return null;
  const slots = [...(el.matches('slot') ? [el] : []), ...Array.from(el.querySelectorAll('slot'))];
  slots.forEach((slot, i) => {
    const n = /^t(\d+)$/.exec(slot.getAttribute('name') ?? '');
    const given = words[n ? Number(n[1]) - 1 : i];
    slot.replaceWith(given ?? slot.textContent ?? '');
  });
  for (const x of all(el)) if (!tied(el, x)) note(x);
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

/** A background picture of the frame as part of the markup, like any other picture. */
async function backgrounds(root: HTMLElement, base: string): Promise<boolean> {
  for (const x of [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))]) {
    const was = x.style?.backgroundImage ?? '';
    let now = was;
    for (const [whole, , address] of was.matchAll(/url\((["']?)(.*?)\1\)/g)) {
      if (/^data:|^#/i.test(address)) continue;
      const url = new URL(address, base);
      // a picture from somewhere else on the web stays where it is
      if (url.origin !== new URL(base).origin) continue;
      const data = await inline(url.href);
      if (!data) return false;
      now = now.replace(whole, `url("${data}")`);
    }
    if (now !== was) x.style.backgroundImage = now;
  }
  return true;
}

/** A page with nothing but the shared values, to see what an element needs written on it to look as it does. */
function blank(vars: string): { body: HTMLElement; done: () => void } {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  // the markup put in it is never run
  frame.setAttribute('sandbox', 'allow-same-origin');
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
  if (!(await backgrounds(root, el.baseURI)))
    return { problem: 'A picture in this selection could not be read. Try again.' };
  const css = win.getComputedStyle(el);
  const look = copied.looks[0];
  for (const p of PLACED) {
    if (p === 'position' && !/absolute|fixed|sticky/.test(css.position)) continue;
    root.style.removeProperty(p);
  }
  // a shared text style is one value for the whole font: written apart it says nothing
  if (look?.font) root.style.setProperty('font', look.font);
  for (const p of INHERITED) {
    if (look?.font && FONT.includes(p)) continue;
    const v = look?.shared[p] ?? look?.seen[p];
    if (v) root.style.setProperty(p, v);
  }
  // a copy inside the selection stays a copy, with what it was told about its words
  for (const x of all(root)) if (!tied(root, x)) for (const a of [WAS, GIVEN]) x.removeAttribute(a);
  for (const a of [COMPONENT, SYNC, PART, WAS, GIVEN, ...OWN]) root.removeAttribute(a);
  // where an element goes is each copy's own, never the component's
  for (const x of all(root)) x.removeAttribute(LINK);
  nameParts(root);
  const inner = toComponent(root, tag, '').component.html;
  if (inner.length > MAX_COMPONENT_HTML)
    return { problem: 'This is too big to be a component. Select something smaller, or use smaller pictures.' };
  const display = /^(block|flex|grid|table|list-item)$/.test(css.display) ? 'block' : 'inline-block';
  const slots = Array.from({ length: runs(root).length }, (_, i) => `t${i + 1}`);
  const shared = new Set(Array.from(vars.matchAll(/(--[\w-]+)\s*:/g), (m) => m[1]));
  const states = statesFrom(el, root, tag, shared);
  return {
    component: {
      tag,
      name,
      description: '',
      props: [],
      slots,
      html: inner,
      css: `${MADE}:host{display:${display}}${states}`,
    },
  };
}

/**
 * A component taken anew from one of its copies. The frame of that copy may have no rules of its own, or only some,
 * for how it looks when pointed at: the component keeps the rest.
 */
export function retaken(old: DesignComponent, made: DesignComponent): DesignComponent {
  const rest = statesOf(made.css);
  const look = made.css.slice(0, made.css.length - rest.length).trimEnd();
  return {
    ...old,
    ...made,
    css: `${look}${mergeStates(old.css, made.css)}`,
    name: old.name,
    description: old.description,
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

/**
 * Where a copy written exactly like this is now in a page, `undefined` when none is. What is put before a copy changes
 * its id, so `was` (the id it had) is only tried first.
 */
export function copyWritten(source: string, tag: string, written: string, was: number): number | undefined {
  return [was, ...copiesIn(source, tag)].find((id) => {
    try {
      return textOf(source, id) === written;
    } catch {
      return false;
    }
  });
}

/** How a copy stands to its component: equal, changed by hand since it was made equal, or the component moved on. */
export function stateOf(source: string, id: number, c: DesignComponent): 'same' | 'changed' | 'behind' {
  const el = writtenAt(source, id);
  if (!el) return 'same';
  const [stamp, look, form] = (el.getAttribute(SYNC) ?? '').split(':');
  if (look !== lookOf(el)) return 'changed';
  if (stamp !== stampOf(c)) return 'behind';
  return form === formOf(el) ? 'same' : 'changed';
}

/** Put other markup where an element is. */
function swap(source: string, id: number, markup: string): string {
  const added = applyEdits(source, insertBeside(source, id, 'after', markup).edits);
  return applyEdits(added, remove(added, id).edits);
}

/** Where an element stands inside a component: the tags, each with its number among its like, from the top down. */
function pathOf(root: Element, el: Element): string {
  const steps: string[] = [];
  for (let x = el; x !== root && x.parentElement; x = x.parentElement) {
    let n = 0;
    for (let b = x.previousElementSibling; b; b = b.previousElementSibling) if (b.localName === x.localName) n++;
    steps.unshift(`${x.localName}:${n}`);
  }
  return steps.join('/');
}

/** What each element of a component or a copy is called: its name, or where it stands when it has none of its own. */
function keysOf(root: Element): Map<Element, string> {
  const keys = new Map<Element, string>([[root, '']]);
  // names are one component's own: those of a copy inside are read after the name of that copy
  const walk = (x: Element, top: Element, scope: string, taken: Set<string>) => {
    for (const child of Array.from(x.children)) {
      const part = child.getAttribute(PART);
      const key = scope + (part && !taken.has(part) ? part : `?${pathOf(top, child)}`);
      if (part) taken.add(part);
      keys.set(child, key);
      if (child.hasAttribute(COMPONENT)) walk(child, child, `${key}>`, new Set());
      else walk(child, top, scope, taken);
    }
  };
  walk(root, root, '', new Set());
  return keys;
}

interface Run {
  text: Text;
  /** The element the words are written in, and what it is called. */
  el: Element;
  key: string;
  /** What that element and every one around it are called. */
  within: Set<string>;
}

/** The runs of words of an element, each named by the element it is written in. */
function placed(root: Element, keys: Map<Element, string>): Map<string, Run> {
  const at = new Map<string, Run>();
  const seen = new Map<string, number>();
  for (const text of runs(root)) {
    const el = text.parentElement!;
    const key = keys.get(el)!;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    const within = new Set<string>();
    for (let x: Element | null = el; x && keys.has(x); x = x.parentElement) within.add(keys.get(x)!);
    at.set(`${key}#${n}`, { text, el, key, within });
  }
  return at;
}

/** The places for words in an element and in what it holds. */
const under = (at: Map<string, Run>, key: string): string =>
  [...at]
    .filter(([, run]) => run.within.has(key))
    .map(([place]) => place)
    .sort(byText)
    .join();

/**
 * A copy made equal to its component. Its words, links and pictures stay with their own element, wherever the new look
 * has it; `null` when words, a link or a picture of the person's have no place there, so that the copy is better left
 * as it is.
 */
function remade(was: HTMLElement, c: DesignComponent): HTMLElement | null {
  const next = filled(c, []);
  if (!next) return null;
  const mineKeys = keysOf(was);
  const freshKeys = keysOf(next);
  const mine = placed(was, mineKeys);
  const fresh = placed(next, freshKeys);
  const alike = under(mine, '') === under(fresh, '');
  // taken before any word moves
  const own = new Set([...mine.values()].filter((run) => wrote(run.el)).map((run) => run.key));
  if (!alike)
    for (const [place, run] of mine)
      if (own.has(run.key) && (!fresh.has(place) || under(mine, run.key) !== under(fresh, run.key))) return null;
  const now = new Map([...freshKeys].map(([el, key]) => [key, el]));
  for (const [el, key] of mineKeys)
    if ((chose(el) || linkOf(el)) && now.get(key)?.localName !== el.localName) return null;
  for (const [place, run] of fresh) {
    const had = mine.get(place);
    if (had && (alike || own.has(had.key))) run.text.data = had.text.data;
  }
  const at = new Map([...mineKeys].map(([el, key]) => [key, el]));
  for (const [x, key] of freshKeys) {
    const had = at.get(key);
    if (had?.localName !== x.localName) continue;
    const inner = tied(next, x);
    // words that came from the component stay the component's
    if (!inner && !own.has(key)) note(x);
    const carry = (a: string) => (had.hasAttribute(a) ? x.setAttribute(a, had.getAttribute(a)!) : x.removeAttribute(a));
    if (CONTENT.some((a) => had.hasAttribute(a))) {
      for (const a of CONTENT) if (had.hasAttribute(a)) x.setAttribute(a, had.getAttribute(a)!);
      carry(GIVEN);
    }
    carry(LINK);
    // a copy inside keeps its own tie and its own notes
    if (inner) {
      if (alike || own.has(key)) carry(WAS);
      // its stamp stays the new markup's: it says which look is in it, so that its own component can bring it up
      if (x.hasAttribute(COMPONENT) || had.hasAttribute(COMPONENT)) carry(COMPONENT);
      if (!x.hasAttribute(COMPONENT)) x.removeAttribute(SYNC);
    }
    // the page's own rules find it by these: its hover, the space under it
    for (const a of ['class', 'id'])
      if (had.hasAttribute(a) && !x.hasAttribute(a)) x.setAttribute(a, had.getAttribute(a)!);
  }
  return next;
}

/** The page with one copy made equal to its component; its words, its place and its layer name stay. */
function renewed(source: string, id: number, c: DesignComponent): string {
  const was = writtenAt(source, id);
  if (!was) return source;
  const next = remade(was, c);
  if (!next) return source;
  for (const p of PLACED) {
    const v = was.style.getPropertyValue(p);
    if (v) next.style.setProperty(p, v, was.style.getPropertyPriority(p));
  }
  // the name a component around this one knows it by stays too
  for (const a of [...OWN, PART, LINK]) if (was.hasAttribute(a)) next.setAttribute(a, was.getAttribute(a)!);
  next.setAttribute(COMPONENT, c.tag);
  next.setAttribute(SYNC, syncOf(c, next));
  return swap(source, id, next.outerHTML);
}

/** Which copies an update is for: every one, or those nobody changed whose component moved on. */
export type Which = 'every' | 'behind';

const chosen = (source: string, c: DesignComponent, which: Which, skip?: ReadonlySet<number>) =>
  copiesIn(source, c.tag).filter((id) => !skip?.has(id) && (which === 'every' || stateOf(source, id, c) === 'behind'));

/**
 * The page with those copies of a component equal to it, those `leftAlone` aside.
 * @param model - The copy the component's look was taken from: it has that look already, so it is only noted as such.
 * @param skip - Copies to leave exactly as they are, by id.
 */
export function updated(
  source: string,
  c: DesignComponent,
  which: Which = 'every',
  model?: number,
  skip?: ReadonlySet<number>,
): string {
  // from the last one: replacing an element leaves the numbers of those before it
  return chosen(source, c, which, skip)
    .reverse()
    .reduce((page, id) => (id === model ? marked(page, id, c) : renewed(page, id, c)), source);
}

/**
 * How many of those copies of a page hold something of the person's that the new look has no place for. The `model`
 * copy is never one of them: the look is its own.
 */
export function leftAlone(
  source: string,
  c: DesignComponent,
  which: Which = 'every',
  model?: number,
  skip?: ReadonlySet<number>,
): number {
  return chosen(source, c, which, skip).filter((id) => {
    const was = id === model ? null : writtenAt(source, id);
    return !!was && !remade(was, c);
  }).length;
}

/** How many copies an update would change. */
export const reached = (
  source: string,
  c: DesignComponent,
  which: Which = 'every',
  model?: number,
  skip?: ReadonlySet<number>,
): number => chosen(source, c, which, skip).length - leftAlone(source, c, which, model, skip);

/** Whether a copy's look was not changed by hand and the component moved on since: it is the one to follow. */
export function isBehind(el: Element, c: DesignComponent): boolean {
  const [stamp, look] = (el.getAttribute(SYNC) ?? '').split(':');
  return look === lookOf(el) && stamp !== stampOf(c);
}

/** The page with an element marked as a copy that is equal to the component: the selection it was made from. */
export function marked(source: string, id: number, c: DesignComponent): string {
  const like = filled(c, []);
  if (!like) return source;
  // the selection takes the names the component's elements have, each by where it stands
  const names = new Map(all(like).map((x) => [pathOf(like, x), x]));
  const page = readPage(source);
  const wanted: { id: number; name: string; value: string }[] = [];
  const walk = (node: (typeof page.elements)[number], path: string) => {
    const made = names.get(path);
    const at = page.ids.get(node);
    // a copy inside is only named: what is in it is its own
    const inner = !!path && !!made?.hasAttribute(COMPONENT);
    if (made?.localName === node.tagName && at !== undefined)
      for (const name of inner ? [PART] : [PART, WAS, GIVEN]) {
        const value = made.getAttribute(name);
        if (value !== null) wanted.push({ id: at, name, value });
      }
    if (inner) return;
    const seen = new Map<string, number>();
    for (const child of node.childNodes) {
      if (!('tagName' in child)) continue;
      const n = seen.get(child.tagName) ?? 0;
      seen.set(child.tagName, n + 1);
      walk(child, `${path && `${path}/`}${child.tagName}:${n}`);
    }
  };
  if (page.elements[id]) walk(page.elements[id], '');
  wanted.push({ id, name: COMPONENT, value: c.tag });
  const tagged = wanted.reduce((s, w) => applyEdits(s, setAttribute(s, w.id, w.name, w.value).edits), source);
  const el = writtenAt(tagged, id);
  return el ? applyEdits(tagged, setAttribute(tagged, id, SYNC, syncOf(c, el)).edits) : source;
}

/** A component's markup with the copies of a deleted component in it left as ordinary elements. */
export function freed(html: string, tag: string): string {
  if (!html.includes(`${COMPONENT}="${tag}"`)) return html;
  const holder = document.implementation.createHTMLDocument('').createElement('template');
  holder.innerHTML = html;
  for (const copy of Array.from(holder.content.querySelectorAll(`[${COMPONENT}="${tag}"]`)))
    for (const x of all(copy)) for (const a of [COMPONENT, SYNC, PART, WAS, GIVEN]) x.removeAttribute(a);
  return holder.innerHTML;
}

/** Markup with no tie to any component: for a part pasted into a canvas whose components may share names. */
export function untied(markup: string): string {
  const el = parsed(markup);
  if (!el) return markup;
  for (const x of all(el)) for (const a of [COMPONENT, SYNC, PART, WAS, GIVEN]) x.removeAttribute(a);
  return el.outerHTML;
}

/** A `<ds-tag>` written out as ordinary markup that looks the same, for when its component goes away. */
function written(source: string, id: number, c: DesignComponent): string {
  const use = writtenAt(source, id);
  const el = parsed(c.html);
  if (!use || !el) return source;
  for (const x of all(el)) x.removeAttribute(PART);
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
  if (linkOf(use)) box.setAttribute(LINK, linkOf(use));
  box.innerHTML = css + holder.innerHTML;
  return swap(source, id, box.outerHTML);
}

/** The page with no tie left to a component that is deleted: its copies stay, as ordinary elements. */
export function loosened(source: string, c: DesignComponent): string {
  const marks = [COMPONENT, SYNC, PART, WAS, GIVEN];
  let page = copiesIn(source, c.tag).reduce((s, id) => {
    const copy = readPage(s).elements[id];
    const within: number[] = [];
    const walk = (node: typeof copy) => {
      // a copy of another component inside this one keeps its own tie
      if (node !== copy && node.attrs.some((a) => a.name === COMPONENT && a.value !== c.tag)) return;
      const at = readPage(s).ids.get(node);
      if (at !== undefined) within.push(at);
      for (const child of node.childNodes) if ('tagName' in child) walk(child);
    };
    walk(copy);
    return within.reduce(
      (page, at) => marks.reduce((p, name) => applyEdits(p, setAttribute(p, at, name, null).edits), page),
      s,
    );
  }, source);
  for (const id of usesIn(page, c.tag).reverse()) page = written(page, id, c);
  return page;
}
