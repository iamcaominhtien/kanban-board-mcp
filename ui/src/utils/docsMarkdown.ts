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
  data?: { hProperties?: Record<string, unknown>; hName?: string };
}

interface PlacedNode {
  type: string;
  value?: string;
  position?: { start: { offset?: number } };
  children?: PlacedNode[];
}

/** Where the first comment with no `-->` starts that the parser took as a block; -1 when there is none. */
function openCommentAt(node: PlacedNode, source: string): number {
  const value = node.value?.trimStart() ?? '';
  if (node.type === 'html' && value.startsWith('<!--') && value.indexOf('-->', 2) < 0) {
    return source.indexOf('<!--', node.position?.start.offset ?? source.length);
  }
  for (const child of node.children ?? []) {
    const at = openCommentAt(child, source);
    if (at >= 0) return at;
  }
  return -1;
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
 * Remark plugin for the read views: a comment left open (no `-->`) is words, not a block that runs to the end of the
 * text and takes all of it out of sight. The Docs converters keep the same rule (`richdoc/htmlComments.ts`).
 */
export function remarkOpenCommentStaysWords(this: unknown) {
  const processor = this as { parser: (source: string, file: unknown) => PlacedNode };
  const parse = processor.parser;
  processor.parser = (source, file) => {
    let text = source;
    let tree = parse(text, file);
    for (let pass = 0, at = openCommentAt(tree, text); at >= 0; pass++, at = openCommentAt(tree, text)) {
      // after the last `-->` every `<!--` is open: all are read as words at once (one pass each froze the page on a
      // few hundred of them). Before it, one left open in a quote or a list item ends with that block, so a hidden
      // comment further down stays hidden; a page with very many of those gets the rest as words.
      const rest = pass < 20 ? Math.max(at + 4, text.lastIndexOf('-->') + 1) : at + 4;
      const words = (part: string) => part.split('<!--').join(`<!${STAND_IN}--`);
      text = text.slice(0, at) + words(text.slice(at, at + 4)) + text.slice(at + 4, rest) + words(text.slice(rest));
      tree = parse(text, file);
    }
    if (text !== source) dropStandIn(tree);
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
    if (!node.children.some((c) => c.type === 'text' && c.value?.includes('=='))) return;
    const out: MdNode[] = [];
    let open = -1; // index in `out` of the opening marker, or -1
    const close = () => {
      const inner = out.splice(open);
      inner.shift();
      const ok = inner.length > 0 && inner.every((n) => n.type !== 'text' || !n.value?.includes('='));
      if (ok) out.push({ type: 'mark', data: { hName: 'mark' }, children: inner } as MdNode);
      else out.push({ type: 'text', value: '==' }, ...inner, { type: 'text', value: '==' });
      open = -1;
    };
    for (const child of node.children) {
      if (child.type !== 'text' || !child.value?.includes('==')) {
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

/** Remark plugin: mark `> [!KIND]` callouts, add heading ids and render `==highlights==`. */
export function remarkDocs(options?: RemarkDocsOptions) {
  return (tree: MdNode) => {
    markHighlights(tree);
    const seen = new Map<string, number>(options?.seen ?? []);
    const walk = (node: MdNode) => {
      if (node.type === 'heading') {
        const base = slugify(nodeText(node).replace(/[*_`~]/g, '')) || 'section';
        const n = (seen.get(base) ?? 0) + 1;
        seen.set(base, n);
        node.data = {
          ...node.data,
          hProperties: { ...node.data?.hProperties, id: n === 1 ? base : `${base}-${n}` },
        };
      } else if (node.type === 'blockquote') {
        const para = node.children?.[0];
        const first = para?.type === 'paragraph' ? para.children?.[0] : undefined;
        const m = first?.type === 'text' ? first.value?.match(/^\[!(\w+)\][ \t]*/) : null;
        if (m && para && first && CALLOUT_KINDS[m[1].toLowerCase()]) {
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
      }
      node.children?.forEach(walk);
    };
    walk(tree);
    options?.done?.(seen);
  };
}

// marked's (CommonMark's) inline tag and `<address>` rules
const ATTRIBUTE = String.raw`\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>\x60]+))?`;
/** A whole tag or autolink, read from just after its `<`. */
const TAG = new RegExp(
  String.raw`^(?:/[A-Za-z][\w:-]*\s*>|[A-Za-z][\w:-]*(?:${ATTRIBUTE})*\s*/?>|[A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*>|[\w.!#$%&'*+/=?^\x60{|}~-]+@[\w.-]+>)`,
);
/** A tag the line ends in the middle of: it may be closed on a later one. */
const TAG_OPEN = new RegExp(String.raw`^/?[A-Za-z][\w:-]*(?:${ATTRIBUTE})*(?:\s+[\w.:-]+\s*=\s*["'][^"'>]*)?\s*/?$`);
/** What HTML may start a block with at the start of a line, closed or not. */
const BLOCK_START = /^\/?[A-Za-z][\w-]*(?=[\s/>]|$)/;
/** `<!--`, `<!DOCTYPE`, `<![CDATA[` and `<?`, which may take the rest of the page with them. */
const DECLARATION = /^(?:!(?:--|\[CDATA\[|[A-Za-z])|\?)/;
/** A line that so far holds only the markers of a quote, a list item or a heading: HTML can start a block there. */
const ONLY_MARKERS = /^[\s>]*(?:(?:[-*+]|\d+[.)]|#{1,6})\s+)?$/;

const decoded = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/**
 * Whether the `<` written before `after` must stay `&lt;`: raw, it would be read as HTML and not as the text typed.
 * `x<y` with nothing to close it is text to every reader.
 * @param before - The line up to the `<`.
 * @param after - The line after it.
 * @param closedLater - Whether a later line of the same paragraph holds a `>`.
 */
function readsAsTag(before: string, after: string, closedLater: boolean): boolean {
  const rest = decoded(after);
  if (DECLARATION.test(rest) || TAG.test(rest)) return true;
  if (ONLY_MARKERS.test(before) && BLOCK_START.test(rest)) return true;
  return closedLater && TAG_OPEN.test(rest);
}

/**
 * Undo the HTML escaping the editor's Markdown serializer applies to text: `&` comes out as `&amp;` (and `<`, `>`
 * as `&lt;`, `&gt;`), which would end up in the stored page and change heading slugs. Code spans and fenced code
 * are left as they are, and a `<` that would be read as a tag or a comment stays escaped ({@link readsAsTag}).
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
  const unescape = (s: string, line: string, at: number, later: boolean) =>
    s
      .replace(/&lt;/g, (entity, i: number) =>
        readsAsTag(line.slice(0, at + i), line.slice(at + i + entity.length), later) ? entity : '<',
      )
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
  const out: string[] = [];
  let fenced = false;
  for (const [n, line] of lines.entries()) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      out.push(line);
    } else if (fenced) out.push(line);
    else {
      let at = 0;
      const parts = line.split(/(`[^`]*`)/).map((part, i) => {
        const from = at;
        at += part.length;
        return i % 2 ? part : unescape(part, line, from, closedLater[n]);
      });
      out.push(parts.join(''));
    }
  }
  return out.join('\n');
}
