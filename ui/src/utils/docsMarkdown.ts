/** Markdown helpers for the Docs space: slug anchors, [[reference]] parsing, callouts. Mirrors server/services/docs.py. */

import type { DocsHeading, DocsRefRequest } from '../types/docs';

/** Lower-case, spaces to dashes, punctuation dropped ("Example request" -> "example-request"). */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_\s-]/gu, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const ANCHOR_PREFIX = 'docs-';

const FENCE_RE = /^\s*(```|~~~)/;
const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const REF_RE = /\[\[([^\]|#]+?)(?:#([^\]|]+?))?(?:\|([^\]]+?))?\]\]/g;

function stripInline(text: string): string {
  return text
    .replace(/\[\[([^\]|#]+?)(?:#[^\]|]+?)?(?:\|([^\]]+?))?\]\]/g, (_m, t, label) => label || t)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .trim();
}

/** Headings with unique slug anchors (duplicates get -2, -3…), skipping code fences. */
export function headingAnchors(markdown: string): DocsHeading[] {
  const out: DocsHeading[] = [];
  const seen = new Map<string, number>();
  let inFence = false;
  for (const line of markdown.split('\n')) {
    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = line.match(HEADING_RE);
    if (!m) continue;
    const text = stripInline(m[2]);
    const base = slugify(text) || 'section';
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    out.push({ level: m[1].length, text, slug: n === 1 ? base : `${base}-${n}` });
  }
  return out;
}

export const REF_SCHEME = 'docref:';
export const TICKET_SCHEME = 'dockey:';

/**
 * Whether a ticket-shaped key found in plain text should be drawn as a ticket chip.
 *
 * Text like `MH-005` (a screen id, a spec number) has the shape of a ticket key but is not one, so a key in text is
 * a chip only when it is a real ticket, or when its prefix belongs to a project (a ticket that is gone or mistyped:
 * the chip then shows "not found"). Any other key stays text.
 * @param key - The key as written, e.g. `KAN-12`.
 * @param status - What the server says about the key (`ok`, `missing`…); undefined until it has answered.
 * @param prefixes - The prefix of every project; undefined until the projects are loaded.
 */
export function isDetectedTicket(
  key: string,
  status: string | undefined,
  prefixes: Pick<ReadonlySet<string>, 'has'> | undefined,
) {
  if (status === 'ok') return true;
  return status !== undefined && !!prefixes?.has(key.slice(0, key.lastIndexOf('-')));
}

/** Marks a `docref:` written from a Markdown link, which may name the page by slug or id as well as by title. */
const LINK_MARK = '?link';

/**
 * The page a Markdown link points at when it stays inside the space: `[Overview](tong-quan)`,
 * `[Spec](/docs/spec#fields)`, `[API](./api.md)`. Null for web and mail links, other schemes, `#section`
 * links and uploads. The last path segment is the page (its slug, title or id), `.md` dropped.
 */
export function internalPageLink(href: string): { title: string; anchor: string | null } | null {
  const url = href.trim();
  if (!url || url.startsWith('#') || url.startsWith('//')) return null;
  // files of the board, not pages
  if (url.includes('/uploads/') || url.includes('/workspace/file?')) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return null;
  const hash = url.indexOf('#');
  const path = (hash < 0 ? url : url.slice(0, hash)).split('?')[0];
  const segment = path
    .split('/')
    .filter((s) => s && s !== '.' && s !== '..')
    .pop();
  if (!segment) return null;
  const decode = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  const title = decode(segment)
    .replace(/\.(md|markdown)$/i, '')
    .trim();
  const anchor = hash < 0 ? '' : decode(url.slice(hash + 1)).trim();
  return title ? { title, anchor: anchor || null } : null;
}

/**
 * The key a page reference's resolve result is kept under (a Markdown link and a [[Title]] resolve apart, and a
 * rich page's link that stores its page and block ids apart from both).
 */
export function pageRefKey(ref: {
  title: string;
  anchor?: string | null;
  bySlug?: boolean;
  pageId?: string | null;
  blockId?: string | null;
}): string {
  const ids = ref.pageId ? `@${ref.pageId}${ref.blockId ? `/${ref.blockId}` : ''}` : '';
  return `${ref.bySlug ? 'link:' : ''}${ref.title}#${ref.anchor ?? ''}${ids}`;
}

/**
 * Turn [[Page#Section|label]] and ticket keys into markdown links with the docref:/dockey: schemes
 * (code spans and fences are left alone) and list the references so they can be resolved in one call.
 * With `pageLinks`, a Markdown link that points inside the space (`[Overview](tong-quan)`, see
 * {@link internalPageLink}) becomes a page reference too, resolved by slug, title or id: in the desktop app such a
 * link would otherwise open nothing.
 */
export function linkifyDocs(
  markdown: string,
  { pageLinks = false }: { pageLinks?: boolean } = {},
): { markdown: string; refs: DocsRefRequest[] } {
  const refs: DocsRefRequest[] = [];
  const seen = new Set<string>();
  const add = (r: DocsRefRequest) => {
    const key = r.kind === 'page' ? `p:${pageRefKey(r)}` : `t:${r.key}`;
    if (!seen.has(key)) {
      seen.add(key);
      refs.push(r);
    }
  };
  let inFence = false;
  const lines = markdown.split('\n').map((line) => {
    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      return line;
    }
    if (inFence) return line;
    // split on inline code and existing links so only plain prose is rewritten
    return line
      .split(/(`[^`\n]*`|\[[^\]]*\]\([^)]*\))/g)
      .map((part, i, parts) => {
        if (i % 2 === 1) {
          // an existing Markdown link (not an image) to a page of the space
          const m = pageLinks && !parts[i - 1]?.endsWith('!') ? part.match(/^\[([^\]]*)\]\(([^)]*)\)$/) : null;
          const target = m ? internalPageLink(m[2].trim().split(/\s+/)[0] ?? '') : null;
          if (!m || !target) return part;
          add({ kind: 'page', title: target.title, anchor: target.anchor, bySlug: true });
          const text = m[1] || (target.anchor ? `${target.title} › ${target.anchor}` : target.title);
          return `[${text}](${REF_SCHEME}${encodeURIComponent(`${target.title}#${target.anchor ?? ''}`)}${LINK_MARK})`;
        }
        let out = part.replace(REF_RE, (_m, title: string, anchor?: string, label?: string) => {
          add({ kind: 'page', title: title.trim(), anchor: anchor?.trim() || null });
          const text = (label || (anchor ? `${title} › ${anchor}` : title)).replace(/[[\]]/g, '');
          const target = encodeURIComponent(`${title.trim()}#${anchor?.trim() ?? ''}`);
          return `[${text}](${REF_SCHEME}${target})`;
        });
        out = out.replace(/(?<!\]\()\b([A-Z][A-Z0-9]{1,5}-\d+)\b(?![^[]*\])/g, (_m, key: string) => {
          add({ kind: 'ticket', key });
          return `[${key}](${TICKET_SCHEME}${key})`;
        });
        return out;
      })
      .join('');
  });
  return { markdown: lines.join('\n'), refs };
}

/** Parse a `docref:` href into page title and anchor (and whether a Markdown link wrote it), or null. */
export function parseDocRef(href: string): { title: string; anchor: string | null; bySlug: boolean } | null {
  if (!href.startsWith(REF_SCHEME)) return null;
  const bySlug = href.endsWith(LINK_MARK);
  const body = href.slice(REF_SCHEME.length, bySlug ? -LINK_MARK.length : undefined);
  const [title, anchor] = decodeURIComponent(body).split('#');
  return { title, anchor: anchor || null, bySlug };
}

// ── remark plugin: callouts (> [!WARNING]) and heading anchors ──

interface MdNode {
  type: string;
  value?: string;
  depth?: number;
  children?: MdNode[];
  data?: { hProperties?: Record<string, unknown>; hName?: string; literal?: boolean };
}

interface PlacedNode {
  type: string;
  value?: string;
  data?: { literal?: boolean };
  position?: { start: { line?: number; offset?: number }; end?: { line?: number; offset?: number } };
  children?: PlacedNode[];
}

/**
 * Where the first opener starts that would take text out of sight: a comment with no `-->`, or `<?`, `<!X` and
 * `<![CDATA[`, which the Docs converters keep as words; -1 when there is none.
 */
function openCommentAt(node: PlacedNode, source: string): number {
  const value = node.value?.trimStart() ?? '';
  const hides = value.startsWith('<!--') ? !value.includes('-->', 2) : /^<(?:\?|![A-Za-z[])/.test(value);
  if (node.type === 'html' && hides) return source.indexOf('<', node.position?.start.offset ?? source.length);
  for (const child of node.children ?? []) {
    const at = openCommentAt(child, source);
    if (at >= 0) return at;
  }
  return -1;
}

/** The closed comments a line starts with: the parser takes the whole line, words and all, as hidden HTML. */
const LEADING_COMMENTS = /^[ \t]*(?:<!--(?:>|->|[\s\S]*?-->)[ \t]*)+/;

/** Where a block of HTML may stand; anywhere else an `html` node is inside a line and hides only itself. */
const BLOCK_PARENTS = new Set(['root', 'blockquote', 'listItem']);

/** Reads the words after the comments that start a line as Markdown, as the editor shows them. */
function showWordsAfterComments(node: PlacedNode, source: string, parse: (part: string) => PlacedNode): void {
  if (!node.children) return;
  node.children = node.children.flatMap((child) => {
    showWordsAfterComments(child, source, parse);
    const value = child.type === 'html' && BLOCK_PARENTS.has(node.type) ? (child.value ?? '') : '';
    const comments = LEADING_COMMENTS.exec(value)?.[0];
    const words = comments ? value.slice(comments.length).trim() : '';
    // another tag after the comment stays HTML, as typed
    if (!words || words.startsWith('<')) return [child];
    const read = parse(words).children ?? [];
    // the words were read on their own, from line 1: what changed is marked by the line they have on the page
    const above = value.slice(0, value.indexOf(words, comments!.length)).split('\n').length - 1;
    // and by where they stand in the text: past the ends of the comments before them
    let at = child.position?.start.offset ?? 0;
    for (let ends = comments!.split('-->').length - 1; ends > 0; ends -= 1) at = source.indexOf('-->', at) + 3;
    at = source.indexOf(words.split('\n')[0], at);
    for (const part of read) moveDown(part, (child.position?.start.line ?? 1) - 1 + above, at);
    return read;
  });
}

function moveDown(node: PlacedNode, lines: number, chars: number): void {
  const { start, end } = node.position ?? {};
  if (start?.line != null) start.line += lines;
  if (end?.line != null) end.line += lines;
  if (start?.offset != null) start.offset += chars;
  if (end?.offset != null) end.offset += chars;
  node.children?.forEach((child) => moveDown(child, lines, chars));
}

/** How many of `sorted` are below `limit`. */
function countBelow(sorted: number[], limit: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (sorted[mid] < limit) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** Takes the stand-ins out of the offsets too: every node then points into the text as it was typed. */
function placeInSource(node: PlacedNode, standIns: number[]): void {
  for (const point of [node.position?.start, node.position?.end]) {
    const offset = point?.offset;
    if (point && offset != null) point.offset = offset - countBelow(standIns, offset);
  }
  node.children?.forEach((child) => placeInSource(child, standIns));
}

/** Sets each `\=` apart as its own literal text, so a highlight is never made of a sign that was escaped. */
function keepEscapedEquals(node: PlacedNode, source: string): void {
  if (!node.children) return;
  node.children = node.children.flatMap((child) => {
    keepEscapedEquals(child, source);
    const { start, end } = child.position ?? {};
    if (child.type !== 'text' || start?.offset == null || end?.offset == null) return [child];
    const raw = source.slice(start.offset, end.offset);
    if (!raw.includes(String.raw`\=`)) return [child];
    // the n-th `=` of the source is the n-th `=` read, unless an entity wrote one. The writers put `\` before the first
    // `=` of a typed pair, so the one right after an escaped one is words too
    const found = [...raw.matchAll(/\\+=?|=/g)]
      .filter((m) => m[0].endsWith('='))
      .map((m) => ({ slashes: m[0].length - 1, index: m.index }));
    const odd = found.map((m) => m.slashes % 2 === 1);
    // except in `\===`, where the two after the escaped one close a highlight
    const closes = (at: number) => raw[at + 1] === '=' && raw[at + 2] !== '=';
    const escaped = odd.map((own, i) => own || (odd[i - 1] === true && !found[i].slashes && !closes(found[i].index)));
    const parts = (child.value ?? '').split('=');
    if (parts.length - 1 !== escaped.length) return [child];
    const out: PlacedNode[] = [];
    let text = parts[0];
    escaped.forEach((literal, i) => {
      if (!literal) {
        text += `=${parts[i + 1]}`;
        return;
      }
      if (text) out.push({ type: 'text', value: text });
      out.push({ type: 'text', value: '=', data: { literal: true } });
      text = parts[i + 1];
    });
    if (text) out.push({ type: 'text', value: text });
    return out;
  });
}

/** Put between `<!` and `--` so the parser reads words; never shown, `dropStandIn` takes it out again. */
const STAND_IN = '\uE000';

function dropStandIn(node: object): void {
  const fields = node as Record<string, unknown>;
  for (const key of ['value', 'alt', 'title', 'url', 'lang', 'meta', 'label', 'identifier']) {
    const v = fields[key];
    if (typeof v === 'string') fields[key] = v.split(STAND_IN).join('');
  }
  for (const child of (fields.children as object[] | undefined) ?? []) dropStandIn(child);
}

/**
 * Remark plugin for the read views: what was typed stays in sight. A comment left open (no `-->`), `<?` and `<!X` are
 * words, not a block that runs to the end of the text; the words after a comment that starts a line are shown; an
 * escaped `=` makes no highlight. The Docs converters keep the same rules (`richdoc/htmlComments.ts`).
 */
export function remarkOpenCommentStaysWords(this: unknown) {
  const processor = this as { parser: (source: string, file: unknown) => PlacedNode };
  const parse = processor.parser;
  processor.parser = (source, file) => {
    // after the last `-->` no comment is closed, so each is words: said before the first read, which otherwise looks
    // for the end of every one of them to the end of the text (20 000 of them held the page for two minutes)
    const closed = source.lastIndexOf('-->') + 3;
    const last = closed > 2 ? closed : 0;
    let text = source.slice(0, last) + source.slice(last).replace(/<!--/g, `<!${STAND_IN}--`);
    let tree = parse(text, file);
    for (let pass = 0, at = openCommentAt(tree, text); at >= 0; pass++, at = openCommentAt(tree, text)) {
      // after the last `-->` every `<!--` is open: all are read as words at once (one pass each froze the page on a
      // few hundred of them). Before it, one left open in a quote or a list item ends with that block, so a hidden
      // comment further down stays hidden; a page with very many of those gets the rest as words.
      const rest = pass < 20 ? Math.max(at + 4, text.lastIndexOf('-->') + 1) : at + 4;
      const words = (part: string) =>
        part.replace(/<!--|<(?=\?|![A-Za-z[])/g, (m) => (m === '<' ? `<${STAND_IN}` : `<!${STAND_IN}--`));
      text = text.slice(0, at) + words(text.slice(at, at + 4)) + text.slice(at + 4, rest) + words(text.slice(rest));
      tree = parse(text, file);
    }
    keepEscapedEquals(tree, text);
    showWordsAfterComments(tree, text, (part) => {
      const read = parse(part, file);
      keepEscapedEquals(read, part);
      return read;
    });
    if (text !== source) {
      dropStandIn(tree);
      // where the stand-ins were put, in the units offsets are counted in
      const standIns: number[] = [];
      for (let at = text.indexOf(STAND_IN); at >= 0; at = text.indexOf(STAND_IN, at + 1)) standIns.push(at);
      placeInSource(tree, standIns);
    }
    return tree;
  };
}

function nodeText(node: MdNode): string {
  if (node.value != null) return node.value;
  return (node.children ?? []).map(nodeText).join('');
}

const CALLOUT_KINDS: Record<string, 'info' | 'warning' | 'danger' | 'tip'> = {
  note: 'info',
  info: 'info',
  important: 'info',
  tip: 'tip',
  success: 'tip',
  ok: 'tip',
  warn: 'warning',
  warning: 'warning',
  caution: 'warning',
  danger: 'danger',
};

/** Nodes whose text is code or math: `==` inside them is literal. */
const LITERAL = new Set(['code', 'inlineCode', 'math', 'inlineMath', 'html']);

/**
 * Turn `==text==` into a `<mark>` (the editor's highlight, @tiptap/extension-highlight): the same rule as its
 * tokenizer, `==` + text without `=` + `==`, which may hold bold, links or chips; never inside code or math. An `==`
 * without its pair stays as typed.
 * @param tree - The mdast tree, changed in place.
 */
export function markHighlights(tree: MdNode): void {
  const OPEN = '\u0000mark';
  const walk = (node: MdNode) => {
    if (LITERAL.has(node.type) || !node.children) return;
    node.children.forEach(walk);
    if (!node.children.some((c) => c.type === 'text' && (c.data?.literal || c.value?.includes('==')))) return;
    const out: MdNode[] = [];
    let open = -1; // index in `out` of the opening marker, or -1
    const close = () => {
      const inner = out.splice(open);
      inner.shift();
      const ok =
        inner.length > 0 && inner.every((n) => n.type !== 'text' || n.data?.literal || !n.value?.includes('='));
      if (ok) out.push({ type: 'mark', data: { hName: 'mark' }, children: inner } as MdNode);
      else out.push({ type: 'text', value: '==' }, ...inner, { type: 'text', value: '==' });
      open = -1;
    };
    for (const child of node.children) {
      if (child.type !== 'text' || child.data?.literal || !child.value?.includes('==')) {
        out.push(child);
        continue;
      }
      child.value.split('==').forEach((seg, i) => {
        if (i > 0) {
          if (open >= 0) close();
          else {
            open = out.length;
            out.push({ type: 'text', value: OPEN });
          }
        }
        if (seg) out.push({ type: 'text', value: seg });
      });
    }
    if (open >= 0) out[open] = { type: 'text', value: '==' };
    // join the text runs again
    const merged: MdNode[] = [];
    for (const n of out) {
      const last = merged[merged.length - 1];
      if (n.type === 'text' && last?.type === 'text') last.value = (last.value ?? '') + n.value;
      else merged.push(n.type === 'text' ? { ...n } : n);
    }
    node.children = merged;
  };
  walk(tree);
}

/** The tags an idea's page keeps formatting in (richdoc/kept.ts); a colour's `<span>` has no look here. */
const TEXT_TAGS = new Set(['b', 'i', 's', 'u', 'sup', 'sub', 'mark']);

/**
 * Remark plugin: draw `H<sub>2</sub>O`, `<u>text</u>` and the other tags of {@link TEXT_TAGS} that open and close in
 * one paragraph; any other HTML stays dropped. A `<sub>` around a whole paragraph is small print, not a subscript,
 * and is left to the caller.
 */
export function remarkTextTags() {
  return (tree: MdNode) => {
    const walk = (node: MdNode) => {
      node.children?.forEach(walk);
      if (!node.children?.some((c) => c.type === 'html')) return;
      const out: MdNode[] = [];
      const open: { tag: string; at: number }[] = [];
      for (const child of node.children) {
        const m = child.type === 'html' ? /^<(\/?)([a-z]+)(?:\s[^<>]*)?>$/.exec(child.value ?? '') : null;
        if (m && !m[1] && TEXT_TAGS.has(m[2])) open.push({ tag: m[2], at: out.length });
        const from = m?.[1] ? open.map((o) => o.tag).lastIndexOf(m[2]) : -1;
        if (from < 0) {
          out.push(child);
          continue;
        }
        const { tag, at } = open[from];
        open.length = from;
        const whole = tag === 'sub' && at === 0 && child === node.children[node.children.length - 1];
        const [start, ...inner] = out.splice(at);
        if (whole) out.push(start, ...inner, child);
        else out.push({ type: 'textTag', data: { hName: tag }, children: inner });
      }
      node.children = out;
    };
    walk(tree);
  };
}

/** Where a piece of a page starts numbering its heading ids, and where it tells how far it got (DocsMarkdown). */
export interface RemarkDocsOptions {
  /** How many times each heading slug was used before this piece; a repeated one goes on with `-2`, `-3`… */
  seen?: ReadonlyMap<string, number>;
  /** Called with the counts after this piece, for the next one. */
  done?: (seen: Map<string, number>) => void;
}

/** Splits the first paragraph of a quote at its first soft line break. */
function partAtFirstBreak(quote: MdNode) {
  const para = quote.children?.[0];
  const parts = para?.children;
  const at = parts?.findIndex((c) => c.type === 'text' && c.value?.includes('\n')) ?? -1;
  if (!para || !parts || at < 0) return;
  const text = parts[at].value ?? '';
  const cut = text.indexOf('\n');
  const title = [...parts.slice(0, at), { type: 'text', value: text.slice(0, cut) } as MdNode];
  const body = [{ type: 'text', value: text.slice(cut + 1) } as MdNode, ...parts.slice(at + 1)];
  quote.children = [
    { ...para, children: title },
    { type: 'paragraph', children: body },
    ...(quote.children ?? []).slice(1),
  ] as MdNode[];
}

/** Gives a heading an id from its words, numbered when the page has it already (`seen`). */
function addHeadingId(node: MdNode, seen: Map<string, number>) {
  const base = slugify(nodeText(node).replace(/[*_`~]/g, '')) || 'section';
  const n = (seen.get(base) ?? 0) + 1;
  seen.set(base, n);
  node.data = {
    ...node.data,
    hProperties: { ...node.data?.hProperties, id: n === 1 ? base : `${base}-${n}` },
  };
}

/** Takes the `[!KIND]` marker off a quote that starts with one and marks the quote as that callout. */
function markCallout(node: MdNode) {
  const para = node.children?.[0];
  const first = para?.type === 'paragraph' ? para.children?.[0] : undefined;
  const m = first?.type === 'text' ? /^\[!(\w+)\][ \t]*/.exec(first.value ?? '') : null;
  if (!m || !para || !first || !CALLOUT_KINDS[m[1].toLowerCase()]) return;
  const titled = !/^(?:\n|$)/.test((first.value ?? '').slice(m[0].length));
  first.value = (first.value ?? '').slice(m[0].length).replace(/^\n/, '');
  if (!first.value && para.children) para.children.shift();
  // a title on the marker line stands on a line of its own
  if (titled) partAtFirstBreak(node);
  node.data = {
    ...node.data,
    hProperties: { ...node.data?.hProperties, dataCallout: CALLOUT_KINDS[m[1].toLowerCase()] },
  };
}

/** Remark plugin: mark `> [!KIND]` callouts, add heading ids and render `==highlights==`. */
export function remarkDocs(options?: RemarkDocsOptions) {
  return (tree: MdNode) => {
    markHighlights(tree);
    const seen = new Map<string, number>(options?.seen ?? []);
    const walk = (node: MdNode) => {
      if (node.type === 'heading') addHeadingId(node, seen);
      else if (node.type === 'blockquote') markCallout(node);
      node.children?.forEach(walk);
    };
    walk(tree);
    options?.done?.(seen);
  };
}

// marked's (CommonMark's) inline tag and `<address>` rules
/** A line so far holding only the markers of quotes, list items, tasks or headings: HTML can start a block there. */
const ONLY_MARKERS = /^(?:[\s>]|(?:[-*+]|\d+[.)]|#{1,6}|\[[ xX]\])\s)*$/;

// an `&amp;` that may be written `&`: not before what a reader decodes, which would change the typed `&lt;` to `<`
const TYPED_AMP = /&amp;(?!(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|lt|gt|quot|amp);)/g;

/**
 * Undo the HTML escaping the editor's Markdown serializer applies to text: `&` comes out as `&amp;` (and `<`, `>`
 * as `&lt;`, `&gt;`), which would end up in the stored page and change heading slugs. Code spans and fenced code
 * are left as they are. A `<` stays `&lt;` when raw it could be read as HTML: before `!`, `?` or `/`, and before a
 * letter that starts a block or has a `>` somewhere after it in its paragraph. Anything narrower has to follow what
 * each Markdown reader takes for a tag, and getting that wrong loses text or formatting.
 * @param md - Markdown from `editor.getMarkdown()`.
 */
export function cleanEditorMarkdown(md: string): string {
  const lines = md.split('\n');
  // for each line, whether a later line of its paragraph holds a `>` (a quote's own markers aside)
  const closedLater = new Array<boolean>(lines.length).fill(false);
  for (let i = lines.length - 2; i >= 0; i -= 1) {
    const next = lines[i + 1].replace(/^[\s>]*/, '');
    closedLater[i] = next !== '' && (closedLater[i + 1] || /&gt;|>/.test(next));
  }
  const unescape = (s: string, line: string, at: number, later: boolean, lastGt: number) =>
    s
      .replace(/&lt;/g, (entity, i: number) => {
        const lt = at + i;
        const next = line.charAt(lt + entity.length);
        if (next === '!' || next === '?' || next === '/') return entity;
        if (!/[A-Za-z]/.test(next)) return '<';
        return later || lastGt > lt || ONLY_MARKERS.test(line.slice(0, lt)) ? entity : '<';
      })
      .replace(/&gt;/g, '>')
      .replace(TYPED_AMP, '&');
  const out: string[] = [];
  let fenced = false;
  for (const [n, line] of lines.entries()) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      out.push(line);
    } else if (fenced) out.push(line);
    else {
      let at = 0;
      const lastGt = Math.max(line.lastIndexOf('>'), line.lastIndexOf('&gt;'));
      const parts = line.split(/(`[^`]*`)/).map((part, i) => {
        const from = at;
        at += part.length;
        return i % 2 ? part : unescape(part, line, from, closedLater[n], lastGt);
      });
      out.push(parts.join(''));
    }
  }
  return out.join('\n');
}
