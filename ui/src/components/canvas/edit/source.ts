/**
 * Hand edits written straight into a frame's page text.
 *
 * The page is read with parse5 only to find where each element sits in the text. A change replaces that range and
 * nothing else: the document is never serialised again, so every other byte stays as its author wrote it.
 * An element is addressed by its id: its position, in document order, among the elements written in the text.
 */
import { html as parse5Html, parse, parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { editStyleValue, type AttributeEdit } from './styleAttribute';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
type ParentNode = DefaultTreeAdapterMap['parentNode'];
type TextNode = DefaultTreeAdapterMap['textNode'];

/** One replacement in the text: at `at`, `remove` gives way to `insert`. */
export interface Edit {
  at: number;
  remove: string;
  insert: string;
}

/** Where each element that stays was and is now numbered, after the page's structure changed. */
export type Renumbering = [number, number][];

/** The same change as the edit copy applies it to its own page, with ids as they were before the change. */
export type Live =
  | { kind: 'attribute'; id: number; name: string; value: string | null }
  | { kind: 'text'; id: number; child: number | null; text: string }
  | { kind: 'insert'; parent: number; before: number | null; html: string; ids: Renumbering }
  /** The same beside the element `by`, whose parent may be one the browser made. */
  | { kind: 'beside'; by: number; after: boolean; html: string; ids: Renumbering }
  | { kind: 'move'; id: number; parent: number; before: number | null; ids: Renumbering }
  /** The elements `slots`, which stand in a row, change places among themselves into the order `order`. */
  | { kind: 'order'; slots: number[]; order: number[]; ids: Renumbering }
  | { kind: 'wrap'; id: number; html: string; ids: Renumbering }
  /** The element goes and what is in it stays in its place. */
  | { kind: 'unwrap'; id: number; ids: Renumbering }
  | { kind: 'remove'; id: number; ids: Renumbering }
  /** The editor's own `<style name>` in the head. `ids` is `null` when no element changed its number. */
  | { kind: 'block'; name: string; css: string | null; ids: Renumbering | null };

/** One undoable step. */
export interface Change {
  edits: Edit[];
  live: Live[];
}

/** A change that cannot be made without touching something else in the page. */
export class EditError extends Error {}

const element = (n: Node): n is Element => 'tagName' in n;
const textNode = (n: Node): n is TextNode => n.nodeName === '#text';
const childrenOf = (n: Node): Node[] => ('childNodes' in n ? n.childNodes : []);

/**
 * A picture box that waits for its file carries this, with a name no other box has. It finds the box again in every page
 * the history holds and in every copy, wherever it was moved and however many boxes look the same.
 */
export const COMING = 'data-kb-coming';
/** A page without these marks: nothing is on its way in it. */
export const unmarked = (page: string) => page.replace(new RegExp(`\\s${COMING}="[^"]*"`, 'g'), '');
/** The page read once: the elements that are written in the text, by id. */
export interface Page {
  source: string;
  tree: ParentNode;
  elements: Element[];
  ids: Map<Element, number>;
}

let lastRead: Page | null = null;

/** Read a page. Elements the parser adds by itself (a missing `<tbody>`) have no id. */
export function readPage(source: string): Page {
  // A change asks for the same page several times, and a large one takes tens of milliseconds to parse
  if (lastRead?.source === source) return lastRead;
  // Browsers drop a byte order mark while decoding; the parser would take it for a word. A space keeps every place.
  const tree = parse(source.replace(/^\uFEFF/, ' '), { sourceCodeLocationInfo: true });
  const elements: Element[] = [];
  const ids = new Map<Element, number>();
  const starts = new Set<number>();
  const walk = (n: Node) => {
    // A copy the parser makes while mending bad nesting shares its original's place in the text: only one gets an id
    if (element(n) && n.sourceCodeLocation?.startTag) {
      const at = n.sourceCodeLocation.startTag.startOffset;
      if (!starts.has(at)) {
        starts.add(at);
        ids.set(n, elements.length);
        elements.push(n);
      }
    }
    childrenOf(n).forEach(walk);
  };
  walk(tree);
  lastRead = { source, tree, elements, ids };
  return lastRead;
}

function get(page: Page, id: number): Element {
  const el = page.elements[id];
  if (!el) throw new EditError('that part of the page is not written in it');
  return el;
}

const tagEnd = (source: string, start: number) => start + /^<[^\s/>]+/.exec(source.slice(start))![0].length;

/** The page with `data-kb-id` on every element written in it: what the edit copy is made from. */
export function annotate(source: string): string {
  const page = readPage(source);
  const points = page.elements.map((el, id) => ({
    id,
    at: tagEnd(source, el.sourceCodeLocation!.startTag!.startOffset),
  }));
  points.sort((a, b) => a.at - b.at);
  let out = '';
  let from = 0;
  for (const p of points) {
    out += `${source.slice(from, p.at)} data-kb-id="${p.id}"`;
    from = p.at;
  }
  return out + source.slice(from);
}

/** Make the replacements, each counted in the text the one before it left. */
export function applyEdits(source: string, edits: Edit[]): string {
  return edits.reduce((s, e) => {
    if (s.slice(e.at, e.at + e.remove.length) !== e.remove) throw new EditError('the page is not the one edited');
    return s.slice(0, e.at) + e.insert + s.slice(e.at + e.remove.length);
  }, source);
}

/** The replacements that put the text back. */
export function invertEdits(edits: Edit[]): Edit[] {
  return edits.map((e) => ({ at: e.at, remove: e.insert, insert: e.remove })).reverse();
}

// ---- Shape of a tree, to prove a change did nothing elsewhere ----

interface Shape {
  tag: string;
  attrs: string;
  kids: (Shape | string)[];
}

function shape(n: Node): Shape {
  const kids: (Shape | string)[] = [];
  const list = element(n) && n.tagName === 'template' && 'content' in n ? n.content.childNodes : childrenOf(n);
  for (const c of list) {
    if (element(c)) kids.push(shape(c));
    else if (textNode(c)) kids.push(c.value);
  }
  return {
    // An svg <rect> is not an HTML <rect>: moving one out of its drawing is a change
    tag: element(n) ? `${n.namespaceURI === parse5Html.NS.HTML ? '' : n.namespaceURI}${n.tagName}` : '#root',
    attrs: element(n) ? JSON.stringify(n.attrs.map((a) => [a.name, a.value])) : '',
    kids,
  };
}

/** A node's children as a reload would see them: adjacent text joined and blank text dropped. */
function settled(s: Shape): (Shape | string)[] {
  const out: (Shape | string)[] = [];
  let text = '';
  const flush = () => {
    const words = text.trim();
    if (words) out.push(words);
    text = '';
  };
  for (const k of s.kids) {
    if (typeof k === 'string') text += k;
    else {
      flush();
      out.push(k);
    }
  }
  flush();
  return out;
}

function alike(a: Shape, b: Shape): boolean {
  if (a.tag !== b.tag || a.attrs !== b.attrs) return false;
  const [x, y] = [settled(a), settled(b)];
  return (
    x.length === y.length &&
    x.every((k, i) => (typeof k === 'string' ? k === y[i] : typeof y[i] !== 'string' && alike(k, y[i] as Shape)))
  );
}

/** The shapes of a page's elements by id, with their parents, ready to be changed the way the text was. */
function model(page: Page) {
  const root = shape(page.tree);
  const byId: Shape[] = [];
  const parents = new Map<Shape, Shape>();
  const walk = (n: Node, s: Shape) => {
    const id = element(n) ? page.ids.get(n) : undefined;
    if (id !== undefined) byId[id] = s;
    const list = element(n) && n.tagName === 'template' && 'content' in n ? n.content.childNodes : childrenOf(n);
    let i = 0;
    for (const c of list) {
      if (!element(c) && !textNode(c)) continue;
      const k = s.kids[i++];
      if (element(c) && typeof k !== 'string') {
        parents.set(k, s);
        walk(c, k);
      }
    }
  };
  walk(page.tree, root);
  return { root, byId, parents };
}

function sameElsewhere(expected: Shape, source: string): void {
  if (!alike(expected, shape(readPage(source).tree)))
    throw new EditError('this change would also change another part of the page');
}

// ---- Numbering after a change of structure ----

const startOf = (el: Element) => el.sourceCodeLocation!.startTag!.startOffset;

/**
 * Old and new id of every element that stays, found by where its text went, never by counting the live page (which
 * also holds what the parser and scripts made).
 * @param goes - Where the character at an old place is now, or `null` when it was taken out.
 */
function renumbering(before: Page, after: Page, goes: (at: number) => number | null): Renumbering {
  const byStart = new Map(after.elements.map((el, id) => [startOf(el), id]));
  return before.elements.flatMap((el, id): Renumbering => {
    const at = goes(startOf(el));
    const now = at === null ? undefined : byStart.get(at);
    return now === undefined ? [] : [[id, now]];
  });
}

// ---- Ranges ----

/** Where a node's text ends, counting what is inside an element whose end tag was left out. */
function endOf(n: Node): number {
  const loc = (n as Element).sourceCodeLocation;
  if (!element(n)) return loc?.endOffset ?? 0;
  if (loc?.endTag) return loc.endTag.endOffset;
  return childrenOf(n).reduce((max, c) => Math.max(max, endOf(c)), loc?.startTag?.endOffset ?? 0);
}

/**
 * Where an element's text ends, stopping before `</body>` or `</html>`: an element left open there holds, for the
 * parser, the words around those tags too.
 */
function closeOf(source: string, el: Element): number {
  const start = el.sourceCodeLocation!.startTag!.startOffset;
  const end = endOf(el);
  if (el.sourceCodeLocation!.endTag || FIXED.has(el.tagName)) return end;
  const tag = /<\/(body|html)[\s>]/i.exec(source.slice(start, end));
  return tag ? start + tag.index : end;
}

/** The whole of an element in the text, refused when something that is not inside it sits in the same range. */
function range(page: Page, el: Element): { start: number; end: number } {
  const start = el.sourceCodeLocation!.startTag!.startOffset;
  const end = closeOf(page.source, el);
  const inside = new Set<Node>();
  const collect = (n: Node) => {
    inside.add(n);
    childrenOf(n).forEach(collect);
  };
  collect(el);
  const check = (n: Node) => {
    const at = (n as Element).sourceCodeLocation?.startOffset;
    if (at !== undefined && at >= start && at < end && !inside.has(n))
      throw new EditError('this element is tangled with its neighbours in the page');
    childrenOf(n).forEach(check);
  };
  check(page.tree);
  return { start, end };
}

const VOID = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));
const RAW = new Set('script style noscript template iframe xmp noembed noframes plaintext'.split(' '));

/** Where to put something so that it becomes child number `index` (among element children) of `parent`. */
function insertionPoint(page: Page, parent: Element, index: number, skip?: Element) {
  if (VOID.has(parent.tagName) || RAW.has(parent.tagName))
    throw new EditError(`nothing can be put in <${parent.tagName}>`);
  const kids = parent.childNodes.filter((c): c is Element => element(c) && c !== skip);
  if (index < 0 || index > kids.length) throw new EditError(`there is no place ${index}`);
  const next = kids[index];
  if (next) {
    const before = page.ids.get(next);
    if (before === undefined) throw new EditError('that place is not written in the page');
    return { at: next.sourceCodeLocation!.startTag!.startOffset, before };
  }
  const endTag = parent.sourceCodeLocation!.endTag;
  return { at: endTag ? endTag.startOffset : closeOf(page.source, parent), before: null };
}

// ---- Operations ----

const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Change words. `child` picks one of the element's own runs of text (0 is the first), so that `<b>` and `<a>` around it
 * stay; without it the element must hold text only.
 * @throws {EditError} When the element holds other elements and no `child` is given.
 */
export function setText(source: string, id: number, typed: string, child: number | null = null): Change {
  // A browser reads every line break as \n, whatever was pasted
  const text = typed.replace(/\r\n?/g, '\n');
  const page = readPage(source);
  const el = get(page, id);
  if (RAW.has(el.tagName) || VOID.has(el.tagName)) throw new EditError(`<${el.tagName}> has no words to edit`);
  const texts = el.childNodes.filter(textNode);
  let at: number;
  let end: number;
  if (child === null) {
    if (el.childNodes.some(element)) throw new EditError('this holds other things; pick one run of text');
    if (texts.length > 1) throw new EditError('this has more than one run of text; pick one');
  }
  const node = texts[child ?? 0];
  if (node) {
    const loc = node.sourceCodeLocation;
    if (!loc) throw new EditError('this text is not written in the page');
    [at, end] = [loc.startOffset, loc.endOffset];
  } else {
    if (child !== null) throw new EditError(`there is no run of text ${child}`);
    at = end = el.sourceCodeLocation!.endTag?.startOffset ?? el.sourceCodeLocation!.startTag!.endOffset;
  }
  const remove = source.slice(at, end);
  if (/<\/(body|html)/i.test(remove)) throw new EditError('this text runs past the end of the page');
  // A first line break right after <pre> or <textarea> is dropped by every browser
  const keepBreak = /^(pre|textarea|listing)$/.test(el.tagName) && /^\n/.test(text);
  const change: Change = {
    edits: [{ at, remove, insert: (keepBreak ? '\n' : '') + escapeText(text) }],
    live: [{ kind: 'text', id, child, text }],
  };
  // Escaped words put in place of other words cannot change the tree, so a large page need not be read again.
  // Tables and the page's outer elements move loose words elsewhere, so those are checked.
  // A range that holds markup means the parser gathered these words from around it (loose words in a table)
  if (
    node &&
    text.trim() &&
    !/<[a-z!/?]/i.test(remove) &&
    !TEXT_MOVES.has(el.tagName) &&
    !keepBreak &&
    !/^\n/.test(text)
  ) {
    rememberText(page, node, text, change.edits[0]);
    return change;
  }
  const m = model(page);
  const s = m.byId[id];
  const slots = s.kids.map((k, i) => (typeof k === 'string' ? i : -1)).filter((i) => i >= 0);
  if (slots.length) s.kids[slots[child ?? 0]] = text;
  else s.kids.push(text);
  sameElsewhere(m.root, applyEdits(source, change.edits));
  return change;
}

const TEXT_MOVES = new Set(
  'html head body frameset table thead tbody tfoot tr colgroup pre textarea listing'.split(' '),
);

/** Move every place of the page read that lies behind one edit inside a tag or a run of text. */
function shiftPlaces(page: Page, edit: Edit): void {
  const cut = edit.at + edit.remove.length;
  const delta = edit.insert.length - edit.remove.length;
  const moved = new Set<object>();
  // The parser shares some of these objects, so each is moved once
  const shift = (loc: { startOffset: number; endOffset: number } | null | undefined) => {
    if (!loc || moved.has(loc)) return;
    moved.add(loc);
    if (loc.startOffset >= cut && loc.startOffset > edit.at) loc.startOffset += delta;
    // What ends exactly where something is put in (the attribute before it) stays
    if (loc.endOffset > edit.at && loc.endOffset >= cut) loc.endOffset += delta;
  };
  const walk = (n: Node) => {
    const loc = (n as Element).sourceCodeLocation;
    if (loc) {
      shift(loc);
      shift(loc.startTag);
      shift(loc.endTag);
      Object.values(loc.attrs ?? {}).forEach(shift);
      Object.values((loc.startTag as typeof loc | undefined)?.attrs ?? {}).forEach(shift);
    }
    if ('content' in n) walk(n.content);
    childrenOf(n).forEach(walk);
  };
  walk(page.tree);
}

/** The page read becomes the page after one run of its words was replaced. */
function rememberText(page: Page, node: TextNode, text: string, edit: Edit): void {
  shiftPlaces(page, edit);
  node.value = text;
  node.sourceCodeLocation!.endOffset = edit.at + edit.insert.length;
  page.source = applyEdits(page.source, [edit]);
}

/** Where the attribute `name` sits, or where to add it. */
function attributeEdit(
  page: Page,
  el: Element,
  name: string,
  make: (raw: string | null) => AttributeEdit,
): Edit | null {
  const loc = el.sourceCodeLocation!;
  // a drawing's `viewBox` is kept under its small letters
  const found = loc.attrs?.[name.toLowerCase()];
  if (found) {
    const raw = page.source.slice(found.startOffset, found.endOffset);
    const made = make(raw);
    if (made === null) {
      // Take the one space before it along
      const at = /\s/.test(page.source[found.startOffset - 1] ?? '') ? found.startOffset - 1 : found.startOffset;
      // What follows must not run into what comes before (`<p style="…"class=a>`)
      const glued = !/^[\s/>]/.test(page.source.slice(found.endOffset));
      return { at, remove: page.source.slice(at, found.endOffset), insert: glued ? ' ' : '' };
    }
    return made === raw ? null : { at: found.startOffset, remove: raw, insert: made };
  }
  const made = make(null);
  if (made === null) return null;
  const start = loc.startTag!.startOffset;
  const attrs = Object.values(loc.attrs ?? {});
  const at = attrs.reduce((max, a) => Math.max(max, a.endOffset), tagEnd(page.source, start));
  return { at, remove: '', insert: ` ${made}` };
}

/**
 * Turn the page just read into the page after one attribute edit, by moving every place behind it. An attribute cannot
 * change the tree, and reading a large page again takes longer than a commit may (check 9).
 */
function rememberAttribute(page: Page, el: Element, name: string, value: string | null, edit: Edit): void {
  shiftPlaces(page, edit);

  const loc = el.sourceCodeLocation!;
  const attrs = (loc.attrs ??= {});
  const key = name.toLowerCase();
  const space = edit.insert.length - edit.insert.trimStart().length;
  if (value === null) {
    delete attrs[key];
    el.attrs = el.attrs.filter((a) => a.name !== name);
  } else {
    attrs[key] = {
      ...loc.startTag!,
      startOffset: edit.at + space,
      endOffset: edit.at + edit.insert.length,
    };
    const had = el.attrs.find((a) => a.name === name);
    if (had) had.value = value;
    else el.attrs.push({ name, value });
  }
  const startTag = loc.startTag as typeof loc;
  if (startTag.attrs && startTag.attrs !== attrs) startTag.attrs = attrs;
  page.source = applyEdits(page.source, [edit]);
}

/** Read the new start tag alone and refuse the change unless only the attribute `changed` is different in it. */
function checkStartTag(page: Page, el: Element, changed: string, value: string | null, edit: Edit): void {
  const loc = el.sourceCodeLocation!.startTag!;
  const delta = edit.insert.length - edit.remove.length;
  const was = page.source.slice(loc.startOffset, loc.endOffset);
  const tag = applyEdits(page.source, [edit]).slice(loc.startOffset, loc.endOffset + delta);
  const name = page.source.slice(loc.startOffset, tagEnd(page.source, loc.startOffset));
  // Both read the same way, under a name the parser has no rules for
  const read = (t: string) => {
    const probe = parseFragment(`<x-probe${t.slice(name.length)}`).childNodes[0] as Element | undefined;
    return probe?.tagName === 'x-probe' ? probe.attrs : null;
  };
  const small = changed.toLowerCase();
  const others = (attrs: Element['attrs']) =>
    JSON.stringify(attrs.filter((a) => a.name !== small).map((a) => [a.name, a.value]));
  const before = read(was);
  const after = read(tag);
  const same =
    tag.startsWith(name) &&
    /^[\s/>]/.test(tag.slice(name.length)) &&
    tag.endsWith('>') &&
    before &&
    after &&
    others(before) === others(after) &&
    (after.find((a) => a.name === small)?.value ?? null) === value;
  if (!same) throw new EditError('this element is written in a way that cannot be changed safely');
}

/**
 * Set or (with `null`) remove one declaration of an element's own style. A value may end in `!important`.
 * @throws {EditError} When the value would end the declaration and start another.
 */
export function setStyle(source: string, id: number, prop: string, value: string | null): Change {
  const page = readPage(source);
  const el = get(page, id);
  const edit = attributeEdit(page, el, 'style', (raw) => {
    try {
      return editStyleValue(raw, prop, value);
    } catch (e) {
      throw new EditError((e as Error).message);
    }
  });
  if (!edit) return { edits: [], live: [] };
  // What the browser will read from the new attribute, without reading the whole page again
  const made = parseFragment(`<p ${edit.insert.trim()}></p>`).childNodes[0] as Element | undefined;
  const now = made?.attrs.find((a) => a.name === 'style')?.value ?? null;
  checkStartTag(page, el, 'style', now, edit);
  rememberAttribute(page, el, 'style', now, edit);
  return { edits: [edit], live: [{ kind: 'attribute', id, name: 'style', value: now }] };
}

/** Set one attribute of an element, or take it away with `null`. For its style, use `setStyle`. */
export function setAttribute(source: string, id: number, name: string, value: string | null): Change {
  const page = readPage(source);
  const el = get(page, id);
  const quoted = value?.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const edit = attributeEdit(page, el, name, () => (quoted === undefined ? null : `${name}="${quoted}"`));
  if (!edit) return { edits: [], live: [] };
  checkStartTag(page, el, name, value, edit);
  rememberAttribute(page, el, name, value, edit);
  return { edits: [edit], live: [{ kind: 'attribute', id, name, value }] };
}

/**
 * The page with its `<body>` tag written, when its author left it out: things can only be put in a box that is there.
 * The page as it was when that would change anything in it.
 */
export function withBody(source: string): string {
  const page = readPage(source);
  const html = childrenOf(page.tree).filter(element)[0];
  const body =
    html &&
    childrenOf(html)
      .filter(element)
      .find((e) => e.tagName === 'body');
  if (!body || body.sourceCodeLocation?.startTag) return source;
  const head = childrenOf(html)
    .filter(element)
    .find((e) => e.tagName === 'head');
  const first = childrenOf(body)
    .map((c) => (c as Element).sourceCodeLocation?.startOffset)
    .find((o) => o !== undefined);
  const at = head?.sourceCodeLocation?.endTag?.endOffset ?? first ?? endOf(html);
  const made = `${source.slice(0, at)}<body>${source.slice(at)}`;
  return alike(shape(page.tree), shape(parse(made, { sourceCodeLocationInfo: true }))) ? made : source;
}

/**
 * Put new markup in as child number `index` (counting elements) of `parent`.
 * @throws {EditError} When the markup cannot stand there without changing the page around it.
 */
export function insert(source: string, parent: number, index: number, markup: string): Change {
  const page = readPage(source);
  const p = get(page, parent);
  const { at, before } = insertionPoint(page, p, index);
  if (/<!--(?![\s\S]*-->)/.test(markup)) throw new EditError('the new part has a comment that never ends');
  const edit = { at, remove: '', insert: markup };
  const m = model(page);
  const made = shape(parseFragment<DefaultTreeAdapterMap>(p, markup, {}));
  if (p.namespaceURI !== parse5Html.NS.HTML && made.kids.length === 0) throw new EditError('nothing to put in');
  const s = m.byId[parent];
  const spot = before === null ? s.kids.length : s.kids.indexOf(m.byId[before]);
  s.kids.splice(spot, 0, ...made.kids);
  const { html, ids } = putIn(page, m.root, edit);
  return { edits: [edit], live: [{ kind: 'insert', parent, before, html, ids }] };
}

/**
 * Put new markup right before or after an element, also where its parent is not written in the page (the body the
 * browser gives a table).
 */
export function insertBeside(source: string, id: number, side: 'before' | 'after', markup: string): Change {
  const page = readPage(source);
  const el = get(page, id);
  const { start, end } = range(page, el);
  const after = side === 'after';
  const edit = { at: after ? end : start, remove: '', insert: markup };
  const m = model(page);
  const s = m.byId[id];
  const kids = m.parents.get(s)!.kids;
  const made = shape(parseFragment<DefaultTreeAdapterMap>(el.parentNode as Element, markup, {}));
  kids.splice(kids.indexOf(s) + (after ? 1 : 0), 0, ...made.kids);
  const { html, ids } = putIn(page, m.root, edit);
  return { edits: [edit], live: [{ kind: 'beside', by: id, after, html, ids }] };
}

/**
 * Change the words an element holds beside other elements, also when they were all deleted before.
 * @param child - Which of its runs of words, as for `setText`.
 * @param place - How many of its elements stand before that run; new words go there when it is gone.
 */
export function putWords(source: string, id: number, words: string, child: number | null, place: number): Change {
  const el = get(readPage(source), id);
  if (child === null) return setText(source, id, words, child);
  const run = el.childNodes.filter(textNode)[child];
  // when the run was emptied, the next one has its number: it stands after other elements
  const before = run && el.childNodes.slice(0, el.childNodes.indexOf(run)).filter((n) => 'tagName' in n).length;
  if (before === place) return setText(source, id, words, child);
  return words ? insert(source, id, place, escapeText(words)) : { edits: [], live: [] };
}

/** Check that putting something in changes nothing else; gives it as the edit copy gets it, and the new numbers. */
function putIn(page: Page, expected: Shape, edit: Edit): { html: string; ids: Renumbering } {
  const { at, insert: markup } = edit;
  const next = applyEdits(page.source, [edit]);
  sameElsewhere(expected, next);
  const after = readPage(next);
  const ids = renumbering(page, after, (o) => (o >= at ? o + markup.length : o));
  // The new markup as the edit copy gets it, with the ids its elements have in the page now
  let numbered = '';
  let from = at;
  after.elements.forEach((el, id) => {
    const start = startOf(el);
    if (start < at || start >= at + markup.length) return;
    const here = tagEnd(next, start);
    numbered += `${next.slice(from, here)} data-kb-id="${id}"`;
    from = here;
  });
  numbered += next.slice(from, at + markup.length);
  return { html: numbered, ids };
}

const FIXED = new Set(['html', 'head', 'body']);

/** An element's text, with the end tag it was written without, so it can stand somewhere else. */
function chunk(page: Page, el: Element) {
  if (FIXED.has(el.tagName)) throw new EditError(`<${el.tagName}> stays where it is`);
  const { start, end } = range(page, el);
  const raw = page.source.slice(start, end);
  const loc = el.sourceCodeLocation!;
  const open =
    !loc.endTag && !VOID.has(el.tagName) && !page.source.slice(start, loc.startTag!.endOffset).endsWith('/>');
  return { start, raw, closed: open ? `${raw}</${el.tagName}>` : raw };
}

/** Take an element out. */
export function remove(source: string, id: number): Change {
  const page = readPage(source);
  const el = get(page, id);
  const c = chunk(page, el);
  const edit = { at: c.start, remove: c.raw, insert: '' };
  const m = model(page);
  const s = m.byId[id];
  const p = m.parents.get(s)!;
  p.kids.splice(p.kids.indexOf(s), 1);
  const next = applyEdits(source, [edit]);
  sameElsewhere(m.root, next);
  const end = c.start + c.raw.length;
  const ids = renumbering(page, readPage(next), (o) => (o < c.start ? o : o < end ? null : o - c.raw.length));
  return { edits: [edit], live: [{ kind: 'remove', id, ids }] };
}

/** Move an element so that it becomes child number `index` of `parent`, counted without the element itself. */
export function move(source: string, id: number, parent: number, index: number): Change {
  const page = readPage(source);
  const el = get(page, id);
  const p = get(page, parent);
  for (let n: Node | null = p; n; n = 'parentNode' in n ? n.parentNode : null) {
    if (n === el) throw new EditError('an element cannot go inside itself');
  }
  const c = chunk(page, el);
  const spot = insertionPoint(page, p, index, el);
  if (spot.at > c.start && spot.at < c.start + c.raw.length) throw new EditError('an element cannot go inside itself');
  const at = spot.at >= c.start + c.raw.length ? spot.at - c.raw.length : spot.at;
  const edits = [
    { at: c.start, remove: c.raw, insert: '' },
    { at, remove: '', insert: c.closed },
  ];
  const m = model(page);
  const s = m.byId[id];
  const from = m.parents.get(s)!;
  from.kids.splice(from.kids.indexOf(s), 1);
  const to = m.byId[parent];
  to.kids.splice(spot.before === null ? to.kids.length : to.kids.indexOf(m.byId[spot.before]), 0, s);
  const next = applyEdits(source, edits);
  sameElsewhere(m.root, next);
  const end = c.start + c.raw.length;
  const ids = renumbering(page, readPage(next), (o) => {
    if (o >= c.start && o < end) return at + (o - c.start);
    const without = o >= end ? o - c.raw.length : o;
    return without >= at ? without + c.closed.length : without;
  });
  return { edits, live: [{ kind: 'move', id, parent, before: spot.before, ids }] };
}

/**
 * Move an element among its neighbours: it becomes child number `index` of the same parent, counted without itself.
 * The elements change places and what is written between them (indentation, comments) stays where it is.
 */
export function reorder(source: string, id: number, index: number): Change {
  const page = readPage(source);
  const el = get(page, id);
  const parent = el.parentNode as Element;
  const kids = parent.childNodes.filter(element);
  const from = kids.indexOf(el);
  if (index < 0 || index >= kids.length) throw new EditError(`there is no place ${index}`);
  if (index === from) return { edits: [], live: [] };
  const [first, last] = [Math.min(from, index), Math.max(from, index)];
  const slots = kids.slice(first, last + 1);
  const between = parent.childNodes.slice(
    parent.childNodes.indexOf(slots[0]),
    parent.childNodes.indexOf(slots[slots.length - 1]),
  );
  const whole = slots.every((k) => page.ids.has(k) && (k.sourceCodeLocation!.endTag || VOID.has(k.tagName)));
  // Loose words between them belong to one of them, nobody can say which: only the element itself moves
  if (!whole || between.some((n) => textNode(n) && n.value.trim()))
    return move(source, id, page.ids.get(parent) ?? -1, index);
  const order = slots.filter((k) => k !== el);
  order.splice(index - first, 0, el);
  const parts = new Map(slots.map((k) => [k, chunk(page, k)]));
  const at = parts.get(slots[0])!.start;
  let made = '';
  let read = at;
  /** Where each element's text starts now. */
  const starts: { was: number; end: number; now: number }[] = [];
  slots.forEach((slot, i) => {
    const old = parts.get(slot)!;
    const now = parts.get(order[i])!;
    made += source.slice(read, old.start);
    starts.push({ was: now.start, end: now.start + now.raw.length, now: at + made.length });
    made += now.raw;
    read = old.start + old.raw.length;
  });
  const edit = { at, remove: source.slice(at, read), insert: made };
  const m = model(page);
  const s = m.byId[page.ids.get(parent) ?? -1] ?? m.parents.get(m.byId[id])!;
  const places = slots.map((k) => s.kids.indexOf(m.byId[page.ids.get(k)!]));
  places.forEach((p, i) => (s.kids[p] = m.byId[page.ids.get(order[i])!]));
  const next = applyEdits(source, [edit]);
  sameElsewhere(m.root, next);
  const ids = renumbering(page, readPage(next), (o) => {
    const part = starts.find((p) => o >= p.was && o < p.end);
    return part ? part.now + (o - part.was) : o;
  });
  const idsOf = (list: Element[]) => list.map((k) => page.ids.get(k)!);
  return { edits: [edit], live: [{ kind: 'order', slots: idsOf(slots), order: idsOf(order), ids }] };
}

/** Put a copy of an element right after it. */
export function duplicate(source: string, id: number): Change {
  const page = readPage(source);
  const el = get(page, id);
  const c = chunk(page, el);
  const parent = el.parentNode as Element;
  const at = page.ids.get(parent);
  if (at === undefined) throw new EditError('that place is not written in the page');
  let text = c.closed;
  const loc = el.sourceCodeLocation?.attrs?.id;
  const name = el.attrs.find((a) => a.name === 'id')?.value;
  // Two parts with one name: a copy that nothing asks for by name goes without it
  if (
    loc &&
    name &&
    !new RegExp(`#${name.replace(/[^\w-]/g, '\\$&')}(?![\\w-])|=["']?${name.replace(/[^\w-]/g, '\\$&')}["'\\s>]`).test(
      source.slice(0, loc.startOffset) + source.slice(loc.endOffset),
    )
  )
    text = text.slice(0, loc.startOffset - c.start - 1) + text.slice(loc.endOffset - c.start);
  // a picture on its way comes to the first one
  text = unmarked(text);
  const space = /\s*$/.exec(source.slice(0, c.start))![0];
  const index = parent.childNodes.filter(element).indexOf(el) + 1;
  return insert(source, at, index, text + space);
}

/** The numbers of the elements that carry the attribute `name`, by its value. */
export function elementsWith(source: string, name: string): Map<string, number> {
  const out = new Map<string, number>();
  readPage(source).elements.forEach((el, id) => {
    const a = el.attrs.find((x) => x.name === name);
    if (a) out.set(a.value, id);
  });
  return out;
}

/**
 * Put an element inside a new one (`<div>` unless `open` names another), where it stands.
 * @param open - The new element's start tag, such as `<div style="display:flex">`.
 * @throws {EditError} When the new element cannot stand there without changing the page around it.
 */
export function wrap(source: string, id: number, open = '<div>'): Change {
  const tag = /^<([a-z][a-z0-9-]*)(\s[^<>]*)?>$/i.exec(open)?.[1];
  if (!tag || VOID.has(tag) || RAW.has(tag) || FIXED.has(tag)) throw new EditError('nothing can be put in that');
  const page = readPage(source);
  const el = get(page, id);
  const c = chunk(page, el);
  const close = `</${tag}>`;
  const edit = { at: c.start, remove: c.raw, insert: `${open}${c.closed}${close}` };
  const m = model(page);
  const s = m.byId[id];
  const p = m.parents.get(s)!;
  const made = shape(parseFragment<DefaultTreeAdapterMap>(el.parentNode as Element, `${open}${close}`, {})).kids[0] as
    Shape | undefined;
  if (!made || typeof made === 'string') throw new EditError('nothing can be put in that');
  made.kids.push(s);
  p.kids.splice(p.kids.indexOf(s), 1, made);
  const next = applyEdits(source, [edit]);
  sameElsewhere(m.root, next);
  const after = readPage(next);
  const end = c.start + c.raw.length;
  const grown = edit.insert.length - c.raw.length;
  const ids = renumbering(page, after, (o) => (o < c.start ? o : o < end ? o + open.length : o + grown));
  const wrapper = after.elements.findIndex((x) => startOf(x) === c.start);
  const at = tagEnd(open, 0);
  const html = `${open.slice(0, at)} data-kb-id="${wrapper}"${open.slice(at)}${close}`;
  return { edits: [edit], live: [{ kind: 'wrap', id, html, ids }] };
}

/**
 * Take an element away and leave what is in it where it stands.
 * @throws {EditError} When the page would then read differently elsewhere.
 */
export function unwrap(source: string, id: number): Change {
  const page = readPage(source);
  const el = get(page, id);
  const c = chunk(page, el);
  const loc = el.sourceCodeLocation!;
  if (!loc.endTag) throw new EditError('this element never ends');
  const inner = source.slice(loc.startTag!.endOffset, loc.endTag.startOffset);
  const edit = { at: c.start, remove: c.raw, insert: inner };
  const m = model(page);
  const s = m.byId[id];
  const p = m.parents.get(s)!;
  p.kids.splice(p.kids.indexOf(s), 1, ...s.kids);
  const next = applyEdits(source, [edit]);
  sameElsewhere(m.root, next);
  const [open, end] = [loc.startTag!.endOffset, c.start + c.raw.length];
  const ids = renumbering(page, readPage(next), (o) => {
    if (o < c.start) return o;
    if (o === c.start) return null;
    return o < end ? o - (open - c.start) : o - (c.raw.length - inner.length);
  });
  return { edits: [edit], live: [{ kind: 'unwrap', id, ids }] };
}

/** An element as it is written in the page, whole. */
export function textOf(source: string, id: number): string {
  const page = readPage(source);
  return chunk(page, get(page, id)).closed;
}

/** One change of several made in a row: `at(i)` is the number the element `ids[i]` has by then. */
export type Step = (source: string, at: (i: number) => number) => Change;

/**
 * Several changes of structure as one step. Each is made on the page the one before left, where the elements have
 * other numbers: `at` follows them.
 * @throws {EditError} When a change asks for an element an earlier one took out.
 */
export function following(source: string, ids: number[], steps: Step[]): Change {
  const now: (number | undefined)[] = [...ids];
  const at = (i: number) => {
    const id = now[i];
    if (id === undefined) throw new EditError('that part is not in the page any more');
    return id;
  };
  return together(
    source,
    steps.map((step) => (s: string) => {
      const change = step(s, at);
      for (const live of change.live) {
        if (!('ids' in live) || !live.ids) continue;
        const moved = new Map(live.ids);
        now.forEach((id, i) => (now[i] = id === undefined ? undefined : moved.get(id)));
      }
      return change;
    }),
  );
}

/** The rules of the editor's own `<style name>` block, or `null` when the page has none. */
export function readHeadBlock(source: string, name: string): string | null {
  const page = readPage(source);
  const el = page.elements.find((x) => x.tagName === 'style' && x.attrs.some((a) => a.name === name));
  const loc = el?.sourceCodeLocation;
  return loc?.endTag ? source.slice(loc.startTag!.endOffset, loc.endTag.startOffset) : null;
}

/**
 * Write, replace or (with `null`) take out the editor's own `<style name>` block at the end of the page's head.
 * @throws {EditError} When the page has no place for it that leaves everything else as it is.
 */
export function headBlock(source: string, name: string, css: string | null): Change {
  if (css !== null && /<\/?style/i.test(css)) throw new EditError('these rules would end the block');
  const page = readPage(source);
  const at = page.elements.findIndex((x) => x.tagName === 'style' && x.attrs.some((a) => a.name === name));
  if (at >= 0) {
    if (css === null) {
      const gone = remove(source, at);
      const ids = (gone.live[0] as { ids: Renumbering }).ids;
      return { edits: gone.edits, live: [{ kind: 'block', name, css, ids }] };
    }
    const loc = page.elements[at].sourceCodeLocation!;
    if (!loc.endTag) throw new EditError('this block never ends');
    const from = loc.startTag!.endOffset;
    const edit = { at: from, remove: source.slice(from, loc.endTag.startOffset), insert: css };
    return edit.remove === css
      ? { edits: [], live: [] }
      : { edits: [edit], live: [{ kind: 'block', name, css, ids: null }] };
  }
  if (css === null) return { edits: [], live: [] };
  const markup = `<style ${name}>${css}</style>`;
  const head = page.elements.findIndex((x) => x.tagName === 'head');
  if (head >= 0) {
    const kids = page.elements[head].childNodes.filter(element).length;
    const made = insert(source, head, kids, markup);
    return { edits: made.edits, live: [{ kind: 'block', name, css, ids: (made.live[0] as { ids: Renumbering }).ids }] };
  }
  // No head is written: the parser makes one for a style that comes before everything else
  const html = page.elements.find((x) => x.tagName === 'html')?.sourceCodeLocation?.startTag;
  const doctype = page.tree.childNodes.find((n) => n.nodeName === '#documentType') as Element | undefined;
  const spot = html?.endOffset ?? doctype?.sourceCodeLocation?.endOffset ?? (source.startsWith('\uFEFF') ? 1 : 0);
  const m = model(page);
  const made = shape(parseFragment(markup)).kids;
  const inside = (s: Shape, tag: string) => s.kids.find((k): k is Shape => typeof k !== 'string' && k.tag === tag)!;
  inside(inside(m.root, 'html'), 'head').kids.unshift(...made);
  const edit = { at: spot, remove: '', insert: markup };
  const next = applyEdits(source, [edit]);
  sameElsewhere(m.root, next);
  const ids = renumbering(page, readPage(next), (o) => (o >= spot ? o + markup.length : o));
  return { edits: [edit], live: [{ kind: 'block', name, css, ids }] };
}

/** Several changes, each made on the page the one before left, as one step. */
export function together(source: string, makers: ((source: string) => Change)[]): Change {
  const step: Change = { edits: [], live: [] };
  let current = source;
  for (const make of makers) {
    const change = make(current);
    current = applyEdits(current, change.edits);
    step.edits.push(...change.edits);
    step.live.push(...change.live);
  }
  return step;
}

/** A page with its undo and redo steps. */
export class History {
  private done: Change[] = [];
  private undone: Change[] = [];

  constructor(public source: string) {}

  /** Make a change. A change of nothing is not a step. */
  push(change: Change): void {
    if (!change.edits.length) return;
    this.source = applyEdits(this.source, change.edits);
    this.done.push(change);
    this.undone = [];
  }

  /** Take back the last step; false when there is none. */
  undo(): boolean {
    const c = this.done.pop();
    if (!c) return false;
    this.source = applyEdits(this.source, invertEdits(c.edits));
    this.undone.push(c);
    return true;
  }

  /** Make the last undone step again; false when there is none. */
  redo(): boolean {
    const c = this.undone.pop();
    if (!c) return false;
    this.source = applyEdits(this.source, c.edits);
    this.done.push(c);
    return true;
  }
}
