/**
 * Kept Markdown: how an idea's page is stored. It is the plain Markdown of the Docs editor (README.md, "The two
 * Markdown flavours") plus what plain Markdown has no syntax for, so nothing the editor offers is lost on save:
 *
 * - marks as HTML tags in the text: `H<sub>2</sub>O`, `<u>text</u>`, `<span data-color="red">text</span>`;
 * - a block's other attributes in a comment line before it, named as in the annotated flavour:
 *   `<!-- align=center -->`, `<!-- pullQuote source=Ann -->`;
 * - columns between `<!-- columns ratio=1:2 -->`, `<!-- column -->` and `<!-- /columns -->`;
 * - any block these cannot hold (an aligned paragraph in a list, a table with merged cells, a video…) as JSON in a
 *   comment, followed by its plain Markdown and `<!-- /block -->`. The JSON counts only while that Markdown is
 *   unchanged: after an edit made outside the editor, the Markdown is what is read.
 *
 * An empty line between blocks is `&nbsp;`, and `<!-- -->` stands between two lists that follow each other.
 *
 * A comment somebody wrote themselves is shown as text in the editor, so a save keeps it; an invisible
 * {@link COMMENT_MARK} before it tells it from the same characters typed on the page.
 *
 * A page that needs none of this is written exactly as plain Markdown. Every block is read back when it is written
 * and compared with the original, so a block that a simpler form would damage takes the next one.
 */

import type { JSONContent, MarkdownToken, MarkdownTokenizer } from '@tiptap/core';
import { Extension, getSchema } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import type { Node as PMNode, Schema } from '@tiptap/pm/model';
import { Lexer, Marked, type MarkedOptions, type marked } from 'marked';
import { compactMarkdown } from '../components/docs/editor/compactMarkdown';
import { CALLOUT_STYLE, type CalloutKind } from '../components/docs/editor/constants';
import { CalloutMarker } from '../components/docs/editor/extensions/CalloutMarker';
import { buildExtensions } from '../components/docs/editor/extensions';
import { BulletList, OrderedList } from '@tiptap/extension-list';
import { resolveOrigin } from '../api/resolveOrigin';
import { cleanEditorMarkdown } from '../utils/docsMarkdown';
import { markdownAddress } from '../utils/linkAddress';
import { canonicalDoc, editorSchema } from '.';
import { stripBlockIds } from './ids';

type Attrs = Record<string, unknown>;
type JSONMark = NonNullable<JSONContent['marks']>[number];

// ── marks as HTML tags ──

/** The tag of each mark that is written as HTML. */
const MARK_TAG: Record<string, string> = {
  bold: 'b',
  italic: 'i',
  strike: 's',
  underline: 'u',
  superscript: 'sup',
  subscript: 'sub',
  highlight: 'mark',
  textStyle: 'span',
};
const TAG_MARK: Record<string, string> = {
  ...Object.fromEntries(Object.entries(MARK_TAG).map(([mark, tag]) => [tag, mark])),
  strong: 'bold',
  em: 'italic',
  del: 'strike',
};
const MARK_ATTRS: Record<string, Record<string, string>> = {
  highlight: { color: 'data-color' },
  textStyle: { color: 'data-color', fontFamily: 'data-font-family', fontSize: 'data-font-size' },
};

const quoteAttr = (v: unknown) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const unquoteAttr = (v: string) =>
  v
    .replace(/&lt;/g, '<')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');

/** The opening and closing tag of a mark. */
function markTags(mark: { type: string; attrs?: Attrs }): [string, string] {
  const tag = MARK_TAG[mark.type];
  const attrs = Object.entries(MARK_ATTRS[mark.type] ?? {})
    .filter(([name]) => mark.attrs?.[name] != null)
    .map(([name, html]) => ` ${html}="${quoteAttr(mark.attrs?.[name])}"`);
  return [`<${tag}${attrs.join('')}>`, `</${tag}>`];
}

const OPEN_TAG = /^<(u|sup|sub|b|strong|i|em|s|del|mark|span)((?:\s+data-[a-z-]+="[^"<>]*")*)\s*>/;

/** The end of the text inside a tag opened before `from` (tags of the same name nest, code spans are skipped), or -1. */
function closeOf(src: string, tag: string, from: number): number {
  if (!src.includes(`</${tag}`, from)) return -1;
  let depth = 1;
  const next = new RegExp(`\\\\.|(\`+)|<(/?)${tag}(?=[\\s>])[^>]*>`, 'g');
  next.lastIndex = from;
  for (let m = next.exec(src); m; m = next.exec(src)) {
    if (m[1]) {
      const end = new RegExp(`(?<!\`)${m[1]}(?!\`)`, 'g');
      end.lastIndex = next.lastIndex;
      if (end.exec(src)) next.lastIndex = end.lastIndex;
    } else if (m[2] !== undefined) {
      depth += m[2] ? -1 : 1;
      if (depth === 0) return m.index;
    }
  }
  return -1;
}

/** Reads the tags of {@link MARK_TAG} as marks, with the Markdown inside them (the editor's own reading takes it as text). */
const KeptTags = Extension.create({
  name: 'keptTags',
  markdownTokenName: 'keptTag',
  markdownTokenizer: {
    name: 'keptTag',
    level: 'inline',
    start: (src: string) => src.search(/<\/?(?:u|sup|sub|b|strong|i|em|s|del|mark|span)[\s>]/),
    tokenize(src, _tokens, lexer) {
      const open = OPEN_TAG.exec(src);
      const end = open && !(open[1] === 'span' && !open[2]) ? closeOf(src, open[1], open[0].length) : -1;
      if (!open || end < 0) {
        // a tag with no partner is text somebody wrote: read as HTML it would be dropped
        const lone = /^<\/?(?:u|sup|sub|b|strong|i|em|s|del|mark|span)(?:\s[^<>]*)?\/?>/.exec(src);
        return lone ? { type: 'keptTag', raw: lone[0], literal: true } : undefined;
      }
      const raw = src.slice(0, src.indexOf('>', end) + 1);
      const mark = TAG_MARK[open[1]];
      const names = Object.entries(MARK_ATTRS[mark] ?? {});
      const attrs: Attrs = {};
      for (const [, html, value] of open[2].matchAll(/([a-z-]+)="([^"]*)"/g)) {
        const name = names.find(([, h]) => h === html)?.[0];
        if (name === 'fontSize') {
          if (/^\d+(?:\.\d+)?$/.test(value)) attrs[name] = Number(value);
        } else if (name) attrs[name] = unquoteAttr(value);
      }
      return { type: 'keptTag', raw, mark, attrs, tokens: lexer.inlineTokens(src.slice(open[0].length, end)) };
    },
  },
  parseMarkdown(token, h) {
    const { mark, attrs, literal } = token as unknown as { mark: string; attrs: Attrs; literal?: boolean };
    if (literal) return { type: 'text', text: token.raw ?? '' };
    const own: JSONMark = Object.keys(attrs).length ? { type: mark, attrs } : { type: mark };
    // on every inline node, chips and formulas too
    return h
      .parseInline((token.tokens ?? []) as MarkdownToken[])
      .map((n) => ({ ...n, marks: [...(n.marks ?? []).filter((m) => m.type !== mark), own] }));
  },
});

// ── comments somebody wrote ──

/** Invisible; stands before the text of a comment that was in the stored page. */
export const COMMENT_MARK = '\u2063';
const COMMENT_TEXT = /\u2063(<!--[\s\S]*?-->)/;
const COMMENT = /^<!--[\s\S]*?-->/;
/** `<!--` that never ends, `<!DOCTYPE…>`, `<![CDATA[…`, `<?php`: read as HTML all of it would be dropped. */
const STRAY = /^<(?:!(?!--[\s\S]*?-->)|\?)/;

/** Reads a comment inside a line as text (the editor's own reading drops it). */
const KeptComment = Extension.create({
  name: 'keptComment',
  markdownTokenName: 'keptComment',
  markdownTokenizer: {
    name: 'keptComment',
    level: 'inline',
    start: (src: string) => src.indexOf('<!--'),
    tokenize(src) {
      const m = COMMENT.exec(src);
      return m ? { type: 'keptComment', raw: m[0] } : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: 'text', text: `${COMMENT_MARK}${token.raw ?? ''}` }),
});

/** Keeps a {@link STRAY} inside a line as the text it is. */
const KeptStray = Extension.create({
  name: 'keptStray',
  markdownTokenName: 'keptStray',
  markdownTokenizer: {
    name: 'keptStray',
    level: 'inline',
    start: (src: string) => src.search(/<[!?]/),
    tokenize(src) {
      const m = STRAY.exec(src);
      return m ? { type: 'keptStray', raw: m[0] } : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: 'text', text: token.raw ?? '' }),
});

/** And one that starts a line: only that line, so what follows is read as it always is. */
const KeptStrayLine = Extension.create({
  name: 'keptStrayLine',
  markdownTokenName: 'keptStrayLine',
  markdownTokenizer: {
    name: 'keptStrayLine',
    level: 'block',
    start: (src: string) => src.search(/\n {0,3}<[!?]/),
    tokenize(src, _tokens, lexer) {
      const m = /^ {0,3}([^\n]*)(?:\n+|$)/.exec(src);
      // a comment that does end is one, wherever its end is
      if (!m || !STRAY.test(src.trimStart())) return undefined;
      return { type: 'keptStrayLine', raw: m[0], tokens: lexer.inlineTokens(m[1]) };
    },
  },
  parseMarkdown: (token, h) => h.createNode('paragraph', {}, h.parseInline(token.tokens ?? [])),
});

/** A comment that starts a line: a paragraph of its own, with what follows it on that line. */
const KeptCommentLine = Extension.create({
  name: 'keptCommentLine',
  markdownTokenName: 'keptCommentLine',
  markdownTokenizer: {
    name: 'keptCommentLine',
    level: 'block',
    // only a line of its own: `^` would also match where a paragraph is cut in the middle of a line
    start: (src: string) => src.search(/\n {0,3}<!--/),
    tokenize(src, _tokens, lexer) {
      const m = /^ {0,3}(<!--[\s\S]*?-->[^\n]*)(?:\n+|$)/.exec(src);
      return m ? { type: 'keptCommentLine', raw: m[0], tokens: lexer.inlineTokens(m[1]) } : undefined;
    },
  },
  parseMarkdown: (token, h) => h.createNode('paragraph', {}, h.parseInline(token.tokens ?? [])),
});

/**
 * The block without the marks that stand before no whole comment: a comment that was edited, cut apart or made code is
 * text now, and the invisible sign must not be stored with it.
 */
function strayMarks(node: JSONContent, code = node.type === 'codeBlock'): JSONContent {
  if (!node.content) return node;
  const content = node.content.flatMap((child): JSONContent[] => {
    if (!child.text?.includes(COMMENT_MARK)) return [strayMarks(child, code || child.type === 'codeBlock')];
    const plain = code || child.marks?.some((m) => m.type === 'code');
    const text = child.text.replace(plain ? /\u2063/g : /\u2063(?!<!--[\s\S]*?-->)/g, '');
    return text ? [{ ...child, text }] : [];
  });
  return { ...node, content };
}

/** The block with each comment from the stored page as a node that is written as it is. */
function rawComments(node: JSONContent): JSONContent {
  if (node.type === 'codeBlock' || !node.content) return node;
  const content = node.content.flatMap((child) => {
    if (!child.text?.includes(COMMENT_MARK) || child.marks?.some((m) => m.type === 'code')) return [rawComments(child)];
    return child.text
      .split(new RegExp(COMMENT_TEXT, 'g'))
      .map((part, i): JSONContent =>
        i % 2 ? { type: 'keptRaw', attrs: { md: part }, marks: child.marks } : { ...child, text: part },
      )
      .filter((n: JSONContent) => n.type === 'keptRaw' || n.text);
  });
  return { ...node, content };
}

/** A callout keeps the word it was written with (`[!IMPORTANT]`), though the editor draws it as one of its kinds. */
function keptCallout(ext: ReturnType<typeof buildExtensions>[number]) {
  const read = ext.config.parseMarkdown as (token: unknown, h: unknown) => JSONContent;
  return ext.extend({
    parseMarkdown(token: { marker?: string }, h: unknown) {
      const node = read(token, h);
      const usual = CALLOUT_STYLE[node.attrs?.kind as CalloutKind]?.marker;
      return token.marker && token.marker !== usual
        ? { ...node, attrs: { ...node.attrs, marker: token.marker } }
        : node;
    },
  } as never);
}

/** `$HOME/$USER` is two shell names: on an idea's page a formula does not close against a letter. */
function noNameAfterMath(ext: ReturnType<typeof buildExtensions>[number]) {
  const usual = ext.config.markdownTokenizer as MarkdownTokenizer;
  return ext.extend({
    markdownTokenizer: {
      ...usual,
      tokenize(src: string, tokens: MarkdownToken[], lexer: Parameters<MarkdownTokenizer['tokenize']>[2]) {
        const found = usual.tokenize(src, tokens, lexer);
        return found && /^[\p{L}_]/u.test(src.slice(found.raw?.length ?? 0)) ? undefined : found;
      },
    },
  } as never);
}

/** An inline node that writes its text as it is: a text block already written by {@link inlineAsTags}. */
const KeptRaw = Extension.create({
  name: 'keptRaw',
  renderMarkdown: (node: JSONContent) => String(node.attrs?.md ?? ''),
});

/** A check box in a numbered list is words, as the editor has no numbered task list. */
function boxAsWords(item: MarkdownToken & { task?: boolean; checked?: boolean }): MarkdownToken {
  if (!item.task) return item;
  // `marked` puts the box before the item's words, or inside their paragraph in a list with empty lines
  const bare = (tokens: MarkdownToken[] = []): MarkdownToken[] =>
    tokens.filter((t) => t.type !== 'checkbox').map((t) => (t.tokens ? { ...t, tokens: bare(t.tokens) } : t));
  const [first, ...rest] = bare(item.tokens);
  const raw = item.checked ? '[x] ' : '[ ] ';
  const box = { type: 'text', raw, text: raw };
  const words = first?.type === 'paragraph' || first?.type === 'text';
  const led = words
    ? [{ ...first, tokens: [box, ...(first.tokens ?? [])] }]
    : [{ type: 'paragraph', raw, text: raw, tokens: [box] }, ...(first ? [first] : [])];
  return { ...item, tokens: [...led, ...rest] };
}

/**
 * An item that holds a list starting on its own line (`1. 1. a`, then `2. b` under it) is read as that list: the
 * editor's reader makes one paragraph of its source. A list of one item stays words (`1. 2024. The year`).
 */
function listAsList(item: MarkdownToken): MarkdownToken {
  const [only, ...more] = item.tokens ?? [];
  const list = !more.length && only?.type === 'list' && (only.items?.length ?? 0) > 1;
  return list ? { ...item, text: '' } : item;
}

/**
 * A numbered list is read by `marked` itself, as a bulleted one is: the editor's own reader gives code under an item one
 * more space at every save, and loses code under a bullet inside it. That reader stays for letters and roman numbers,
 * which `marked` does not know.
 */
function numbersByMarked() {
  const usual = OrderedList.config.markdownTokenizer as MarkdownTokenizer;
  const read = OrderedList.config.parseMarkdown as (token: unknown, h: unknown) => JSONContent;
  const write = OrderedList.config.renderMarkdown as (...args: unknown[]) => string;
  return OrderedList.extend({
    // a box of a numbered item is words to this editor (see `boxAsWords`), and stays a box for every other reader of
    // the page. Only an item's own line starts at column 0 here: what is under an item is indented.
    renderMarkdown(...args: unknown[]) {
      return write(...args).replace(/^(\d+[.)] +)\\\[([ xX])\\\](?= )/gm, '$1[$2]');
    },
    markdownTokenizer: {
      ...usual,
      tokenize(src: string, tokens: MarkdownToken[], lexer: Parameters<MarkdownTokenizer['tokenize']>[2]) {
        return /^\s*\d+[.)]/.test(src) ? undefined : usual.tokenize(src, tokens, lexer);
      },
    },
    parseMarkdown(token: MarkdownToken, h: { parseChildren: (t: MarkdownToken[]) => JSONContent[] }) {
      // only the items `marked` read say whether they are tasks
      const items = token.items as (MarkdownToken & { task?: boolean })[] | undefined;
      if (!token.ordered || items?.[0]?.task === undefined) return read(token, h);
      const attrs = token.start && token.start !== 1 ? { attrs: { start: token.start } } : {};
      return { type: 'orderedList', ...attrs, content: h.parseChildren(items.map((i) => listAsList(boxAsWords(i)))) };
    },
  } as never);
}

/** A bulleted item holding a numbered list on its own line (`- 1. a`, then `2. b` under it) is read the same way. */
function bulletsKeepingLists() {
  const read = BulletList.config.parseMarkdown as (token: unknown, h: unknown) => JSONContent;
  return BulletList.extend({
    parseMarkdown(token: MarkdownToken, h: unknown) {
      return read({ ...token, items: token.items?.map(listAsList) }, h);
    },
  } as never);
}

const extensions = () => [
  numbersByMarked(),
  bulletsKeepingLists(),
  ...buildExtensions({ isTicket: () => true, onLink: () => {} }).map((ext) => {
    if (ext.name === 'starterKit') return ext.configure({ orderedList: false, bulletList: false });
    if (ext.name === 'callout') return keptCallout(ext);
    if (ext.name === 'mathInline') return noNameAfterMath(ext);
    if (ext.name === 'link') {
      const write = ext.config.renderMarkdown as (node: JSONContent, h: unknown) => string;
      return ext.extend({
        renderMarkdown(node: JSONContent, h: unknown) {
          const href = markdownAddress(String(node.attrs?.href ?? ''));
          return write({ ...node, attrs: { ...node.attrs, href } }, h);
        },
      } as never);
    }
    if (!['underline', 'superscript', 'subscript', 'textStyle', 'highlight'].includes(ext.name)) return ext;
    return ext.extend({
      renderMarkdown(node: JSONContent, h: { renderChildren: (n: JSONContent[]) => string }) {
        const text = h.renderChildren(node.content ?? []);
        if (ext.name === 'highlight' && node.attrs?.color == null) return `==${text}==`;
        const [open, close] = markTags({ type: ext.name, attrs: node.attrs });
        return `${open}${text}${close}`;
      },
    } as never);
  }),
  CalloutMarker,
  KeptTags,
  KeptCommentLine,
  KeptComment,
  KeptStrayLine,
  KeptStray,
  KeptRaw,
];

let pageSchema: Schema | null = null;

/** The schema of an idea's page: the editor's, and the attribute that keeps a callout's written word. */
export function keptSchema(): Schema {
  pageSchema ??= getSchema([...buildExtensions({ isTicket: () => true, onLink: () => {} }), CalloutMarker]);
  return pageSchema;
}

let manager: MarkdownManager | null = null;

type Links = Lexer['tokens']['links'];

/** The addresses of the page's reference links (`[1]: https://…`): a link can stand in another part than its address. */
let links: Links = {};
/** While a page is read the first time: the addresses that `marked` found in each part. */
let found: Links[] | null = null;

class PageLexer<P = string, R = string> extends Lexer<P, R> {
  constructor(options?: MarkedOptions<P, R>) {
    super(options);
    Object.assign(this.tokens.links, links);
    found?.push(this.tokens.links);
  }
}

/** The Markdown reader and writer of this flavour, with a `marked` of its own so the Docs editor's stays as it is. */
function md(): MarkdownManager {
  if (!manager) {
    const own = new Marked();
    own.Lexer = PageLexer;
    // the lines under a task item are read through this one
    own.lexer = (src, options) => new PageLexer(options ?? own.defaults).lex(src);
    manager = new MarkdownManager({
      extensions: extensions(),
      marked: own as unknown as typeof marked,
      markedOptions: { gfm: true, breaks: false },
    });
  }
  return manager;
}

const plainOf = (blocks: JSONContent[]) =>
  compactMarkdown(cleanEditorMarkdown(md().serialize(rawComments({ type: 'doc', content: blocks }))));

/**
 * The blocks with an empty first line in each list item that starts with something else (code, a list): the editor's
 * item starts with a paragraph, and without one the next save writes its code as words.
 */
function ledItems(node: JSONContent): JSONContent {
  if (!node.content || node.type === 'codeBlock') return node;
  const content = node.content.map(ledItems);
  const bare = (node.type === 'listItem' || node.type === 'taskItem') && content[0]?.type !== 'paragraph';
  return { ...node, content: bare ? [{ type: 'paragraph' }, ...content] : content };
}

/** Stands for a tab of a code line while `marked` reads the page: it makes four spaces of every tab under a list item. */
const TAB = '\uE000';

/** The text with the tabs of its code lines set aside, but those that indent the line up to its fence. */
function tabsAside(text: string): string {
  if (!text.includes('\t') || text.includes(TAB)) return text;
  const lines = text.split('\n');
  const free = outsideCode(lines);
  let indent = 0;
  return lines
    .map((line, i) => {
      if (free[i]) {
        indent = line.search(/`{3}|~{3}/);
        return line;
      }
      const lead = /^ */.exec(line)![0].slice(0, Math.max(indent, 0));
      return lead + line.slice(lead.length).replace(/\t/g, TAB);
    })
    .join('\n');
}

function tabsBack(node: JSONContent, code = node.type === 'codeBlock'): JSONContent {
  if (code && node.text?.includes(TAB)) return { ...node, text: node.text.split(TAB).join('\t') };
  return node.content
    ? { ...node, content: node.content.map((c) => tabsBack(c, code || c.type === 'codeBlock')) }
    : node;
}

function parsePlain(text: string): JSONContent[] {
  const read = (source: string): JSONContent[] => (md().parse(source).content ?? []).map(ledItems);
  const aside = tabsAside(text);
  if (aside === text) return read(text);
  const blocks = read(aside).map((block) => tabsBack(block));
  // one left anywhere but in code means a line was taken for code that is not: the page as written is safer
  return JSON.stringify(blocks).includes(TAB) ? read(text) : blocks;
}

// ── is it the same block? ──

const isWhite = (s: string) => /^\s*$/.test(s);

const isEmptyLine = (n?: JSONContent) =>
  n?.type === 'paragraph' && !n.content?.length && !Object.values(canonical([n])[0].attrs ?? {}).length;

/** Blocks without the empty lines after the last of them (the editor adds one there by itself). */
function withoutTrailing(blocks: JSONContent[]): JSONContent[] {
  let end = blocks.length;
  while (end > 0 && isEmptyLine(blocks[end - 1])) end -= 1;
  return blocks.slice(0, end);
}

/** Whether a link only repeats its own text (`www.a.com`, `a@b.com`), which plain Markdown reads as a link anyway. */
const isBareLink = (m: JSONMark, text: string) =>
  String(m.attrs?.href ?? '').replace(/^(?:https?:\/\/|mailto:)|\/$/g, '') ===
  text.trim().replace(/^https?:\/\/|\/$/g, '');

/** A page reference as `[[Page#Section|label]]` holds it: the ids are looked up again from the names. */
function pageRef(node: JSONContent): JSONContent {
  const { pageId: _page, targetBlockId, targetLabel, ...names } = node.attrs ?? {};
  // a reference to a block without a name of its own is only its id
  return { ...node, attrs: targetBlockId && !names.section ? { ...names, targetBlockId, targetLabel } : names };
}

/** A block's canonical form for comparing: white space at the edges and the marks on it do not count. */
function normal(node: JSONContent): unknown {
  const content = node.content ?? [];
  const inline = content.some((c) => c.type === 'text' || c.type === 'hardBreak' || c.marks);
  const attrs = node.attrs ? Object.fromEntries(Object.entries(node.attrs).filter(([, v]) => v != null)) : {};
  const own = { type: node.type, attrs, marks: node.marks };
  // every space of code counts
  if (node.type === 'codeBlock') return { ...own, content: content.map((c) => c.text ?? '').join('') };
  if (!inline) return { ...own, content: withoutTrailing(content).map(normal) };
  const runs: { marks: string; text: string }[] = [];
  const add = (marks: string, text: string) => {
    const last = runs[runs.length - 1];
    if (last?.marks === marks) last.text += text;
    else runs.push({ marks, text });
  };
  for (const c of content) {
    // a ticket key reads as a chip, and a bare address as a link, whether or not it was one when it was typed
    const text = c.type === 'ticketRef' ? String(c.attrs?.key ?? '') : c.type === 'text' ? (c.text ?? '') : null;
    if (text === null) runs.push({ marks: 'node', text: JSON.stringify(c.type === 'docRef' ? pageRef(c) : c) });
    else {
      const marks = JSON.stringify(
        (c.marks ?? [])
          .filter((m) => !(m.type === 'link' && isBareLink(m, text)))
          // an address as it is written is the same address
          .map((m) =>
            m.type === 'link' ? { ...m, attrs: { ...m.attrs, href: markdownAddress(String(m.attrs?.href ?? '')) } } : m,
          ),
      );
      for (const piece of text.split(/(\s+)/))
        if (piece) add(isWhite(piece) ? '' : marks, isWhite(piece) ? ' ' : piece);
    }
  }
  const isBreak = (r?: { marks: string; text: string }) => r?.marks === 'node' && r.text === '{"type":"hardBreak"}';
  const out = runs
    .map((r) => (r.marks === '' ? { ...r, text: ' ' } : r))
    .filter((r, i) => r.marks !== '' || !(isBreak(runs[i - 1]) || isBreak(runs[i + 1])));
  while (out.length && isWhite(out[0].text)) out.shift();
  while (out.length && isWhite(out[out.length - 1].text)) out.pop();
  return { ...own, content: out };
}

const canonical = (blocks: JSONContent[]) =>
  canonicalDoc(stripBlockIds({ type: 'doc', content: blocks })).content ?? [];
const sameBlocks = (a: JSONContent[], b: JSONContent[]) =>
  JSON.stringify(canonical(a).map(normal)) === JSON.stringify(canonical(b).map(normal));

// ── marker lines ──

const NAME: Record<string, string> = {
  textAlign: 'align',
  lineHeight: 'line-height',
  spaceBefore: 'before',
  spaceAfter: 'after',
  dropCap: 'dropcap',
  listStyle: 'style',
  filename: 'file',
  lineNumbers: 'numbers',
  highlightLines: 'lines',
  widthPct: 'width',
  wrapGap: 'gap',
};

/** The name of an attribute in a marker (README.md, "Annotated attribute names"). */
const nameOf = (type: string, attr: string) => (type === 'image' && attr === 'width' ? 'px' : (NAME[attr] ?? attr));

/** What the Markdown under a marker always says itself, so a marker cannot change it. */
const IN_MARKDOWN = new Set(['blockId', 'level', 'src', 'latex', 'checked', 'key', 'page']);

/** The attribute a marker's name stands for on this node type, or null. */
function attrOf(type: string, name: string): string | null {
  const known = Object.keys(editorSchema().nodes[type]?.spec.attrs ?? {});
  return known.find((attr) => !IN_MARKDOWN.has(attr) && nameOf(type, attr) === name) ?? null;
}

const noCommentEnd = (json: string) => json.replace(/--/g, '-\\u002d');

function writeValue(v: unknown): string {
  if (typeof v !== 'string')
    return typeof v === 'object' && v ? noCommentEnd(JSON.stringify(JSON.stringify(v))) : String(v);
  const bare = /^[\w#./:%+-]+$/.test(v) && !v.includes('--') && !/^(?:true|false|null|[-+.\d].*)$/.test(v);
  return bare ? v : noCommentEnd(JSON.stringify(v));
}

function readValue(raw: string): unknown {
  try {
    const v = JSON.parse(raw) as unknown;
    return typeof v === 'string' && /^[[{]/.test(v) ? (JSON.parse(v) as unknown) : v;
  } catch {
    return raw;
  }
}

/** `<!-- type key=value … -->`; the type or the pairs may be missing. */
function marker(type: string | null, node: string, attrs: Attrs): string {
  const pairs = Object.keys(attrs)
    .sort()
    .map((k) => `${nameOf(node, k)}=${writeValue(attrs[k])}`);
  return `<!-- ${[...(type ? [type] : []), ...pairs].join(' ')} -->`;
}

const VALUE = String.raw`(?:"(?:\\.|[^"\\])*"|[^\s"]+)`;
const PAIR = String.raw`[a-zA-Z-]+=${VALUE}`;
// exactly one space between the pairs, so a long value is read in one way only
const MARKER = new RegExp(
  String.raw`^<!-- (?:(pullQuote|columns|titled)(?: (${PAIR}(?: ${PAIR})*))?|(${PAIR}(?: ${PAIR})*)) -->\s*$`,
);
const BLOCK = /^<!-- block lines=(\d+) hash=([0-9a-f]+) (\{.*\}) -->\s*$/;
const COLUMN = /^<!-- column -->\s*$/;
const COLUMNS_END = /^<!-- \/columns -->\s*$/;
const BLOCK_END = /^<!-- \/block -->\s*$/;

interface Marker {
  line: string;
  type: string | null;
  pairs: [string, unknown][];
}

function readMarker(line: string): Marker | null {
  const m = MARKER.exec(line);
  if (!m) return null;
  const pairs = [...(m[2] ?? m[3] ?? '').matchAll(new RegExp(`([a-zA-Z-]+)=(${VALUE})`, 'g'))];
  return { line, type: m[1] ?? null, pairs: pairs.map(([, k, v]) => [k, readValue(v)]) };
}

/** Whether a marker's name stands for an attribute of this node type. */
const hasAttr = (type: string, name: string) =>
  Object.keys(editorSchema().nodes[type]?.spec.attrs ?? {}).some((attr) => nameOf(type, attr) === name);

/** The attributes of a marker for a node type, or null when one of them is not an attribute of it. */
function attrsFor(type: string, pairs: Marker['pairs']): Attrs | null {
  const out: Attrs = {};
  for (const [name, value] of pairs) {
    const attr = attrOf(type, name);
    if (!attr) return null;
    out[attr] = value;
  }
  return out;
}

/** FNV-1a, enough to tell that a block's Markdown was edited. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16);
}

// ── writing ──

/** A text block's content with every mark as a tag, which holds any mix of marks anywhere in a word. */
function inlineAsTags(content: JSONContent[]): string {
  let out = '';
  const open: { key: string; close: string }[] = [];
  const closeTo = (n: number) => {
    while (open.length > n) out += open.pop()?.close ?? '';
  };
  // links outside, then the tags; inline code is written with its text
  const rank = (m: JSONMark) => (m.type === 'link' ? -1 : Object.keys(MARK_TAG).indexOf(m.type));
  for (const node of content) {
    const marks = (node.marks ?? []).filter((m) => m.type === 'link' || MARK_TAG[m.type]);
    marks.sort((a, b) => rank(a) - rank(b));
    const keys = marks.map((m) => JSON.stringify([m.type, m.attrs ?? null]));
    let same = 0;
    while (same < open.length && open[same].key === keys[same]) same += 1;
    closeTo(same);
    for (const [i, m] of marks.entries()) {
      if (i < same) continue;
      const [start, close] =
        m.type === 'link'
          ? md()
              .renderNodes([{ type: 'text', text: '\uE000', marks: [m] }])
              .split('\uE000')
          : markTags(m as { type: string; attrs?: Attrs });
      out += start;
      open.push({ key: keys[i], close });
    }
    const code = (node.marks ?? []).filter((m) => m.type === 'code');
    const text = md().renderNodes([{ ...node, marks: code }]);
    // `$` and `==` typed as text would be read as a formula or a highlight
    out += node.type === 'text' && !code.length ? text.replace(/\$/g, '\\$').replace(/==/g, '\\=\\=') : text;
  }
  closeTo(0);
  // and so would `# `, `- `, `> ` or `1. ` typed at the start of a line
  return out.replace(
    /^([ \t]*)(?:([#+-]|&gt;|=)|(\d+)([.)]))/gm,
    (_m, sp: string, sign?: string, n?: string, dot?: string) => (sign ? `${sp}\\${sign}` : `${sp}${n}\\${dot}`),
  );
}

const mapTextBlocks = (node: JSONContent, fn: (n: JSONContent) => JSONContent): JSONContent => {
  if (node.type === 'codeBlock' || !node.content) return node;
  if (node.content.some((c) => c.type === 'text' || c.marks?.length)) return fn(node);
  return { ...node, content: node.content.map((c) => mapTextBlocks(c, fn)) };
};

/** The block with every text block's marks written as tags. */
const withTags = (node: JSONContent) =>
  mapTextBlocks(node, (n) => ({
    ...n,
    content: [{ type: 'keptRaw', attrs: { md: inlineAsTags(rawComments(n).content ?? []) } }],
  }));

/** A table whose merged cells are laid out on the grid, each text once and the cells it covers empty (GFM has no merge). */
function unmerged(node: JSONContent): JSONContent {
  if (node.type !== 'table') return node.content ? { ...node, content: node.content.map(unmerged) } : node;
  const grid: (JSONContent | undefined)[][] = (node.content ?? []).map(() => []);
  (node.content ?? []).forEach((row, y) => {
    let x = 0;
    for (const cell of row.content ?? []) {
      while (grid[y][x]) x += 1;
      const cols = Number(cell.attrs?.colspan ?? 1);
      const rows = Math.min(Number(cell.attrs?.rowspan ?? 1), grid.length - y);
      const attrs = { ...cell.attrs, colspan: 1, rowspan: 1 };
      for (let dy = 0; dy < rows; dy += 1)
        for (let dx = 0; dx < cols; dx += 1)
          grid[y + dy][x + dx] =
            dx || dy ? { type: cell.type, attrs, content: [{ type: 'paragraph' }] } : { ...cell, attrs };
      x += cols;
    }
  });
  return {
    ...node,
    content: grid.map((cells) => ({
      type: 'tableRow',
      content: Array.from(cells, (c) => c ?? { type: 'tableCell', content: [{ type: 'paragraph' }] }),
    })),
  };
}

const trimLines = (text: string) => text.replace(/^(?:[ \t]*\n)+|\s+$/g, '');

/** What a written block reads back as, by the reader that opens pages. */
const reread = (text: string) => readBlocks(listFences(text.split('\n')));

/** The marker that gives back what `text` alone does not, with the text; null when that cannot be read back. */
function withMarker(block: JSONContent, text: string): string | null {
  const back = canonical(parsePlain(text));
  const own = canonical([block])[0];
  if (back.length !== 1) return null;
  const attrs: Attrs = {};
  const from = back[0].type === own.type ? (back[0].attrs ?? {}) : {};
  for (const k of new Set([...Object.keys(own.attrs ?? {}), ...Object.keys(from)]))
    if (JSON.stringify(own.attrs?.[k]) !== JSON.stringify(from[k])) attrs[k] = own.attrs?.[k] ?? null;
  const type = own.type === 'pullQuote' ? 'pullQuote' : null;
  const out = Object.keys(attrs).length || type ? `${marker(type, own.type ?? '', attrs)}\n${text}` : text;
  return sameBlocks(reread(out), [block]) ? out : null;
}

/** A callout's title stays on the `> [!KIND]` line, where every reader sees it; `titled` tells it from the first line of the text. */
function writeTitled(block: JSONContent, text: string): string | null {
  const title = block.attrs?.title;
  if (block.type !== 'callout' || typeof title !== 'string' || !title) return null;
  const rest = withMarker({ ...block, attrs: { ...block.attrs, title: null } }, text);
  if (rest === null) return null;
  const [head, ...lines] = rest.split('\n');
  const m = readMarker(head);
  const body = m ? lines : [head, ...lines];
  const out = [
    m ? head.replace('<!-- ', '<!-- titled ') : '<!-- titled -->',
    `${body[0]} ${title}`,
    ...body.slice(1),
  ].join('\n');
  return sameBlocks(reread(out), [block]) ? out : null;
}

/** An empty line between two blocks, which Markdown would drop. */
const EMPTY_LINE = '&nbsp;';
/** Between two lists of the same kind, which Markdown would read as one. */
const LIST_BREAK = '<!-- -->';

/** A code block in a fence longer than any run of backticks in it. */
function longFence(block: JSONContent): string {
  const code = (block.content ?? []).map((t) => t.text ?? '').join('');
  const runs = [...code.matchAll(/`+/g)].map((m) => m[0].length);
  const fence = '`'.repeat(Math.max(3, ...runs.map((n) => n + 1)));
  return `${fence}${String(block.attrs?.language ?? '')}\n${code}\n${fence}`;
}

/**
 * The block with a zero-width space after every "!" that stands right before a link: written as they are, the two
 * would read as a picture, and a picture from another host is loaded without a click.
 */
function partedBang(node: JSONContent): JSONContent {
  if (node.type === 'codeBlock' || !node.content) return node;
  const content = node.content.map((child, i, all) => {
    const linked = all[i + 1]?.marks?.some((m) => m.type === 'link');
    return linked && child.text?.endsWith('!') ? { ...child, text: `${child.text}\u200B` } : partedBang(child);
  });
  return { ...node, content };
}

/** `to`, a canonical form of `from`, with the written words of its callouts, which the canonical form leaves out. */
function withCalloutWords(from: JSONContent, to: JSONContent): JSONContent {
  const word = from.attrs?.marker as string | undefined;
  return {
    ...to,
    ...(word ? { attrs: { ...to.attrs, marker: word } } : {}),
    ...(to.content ? { content: to.content.map((c, i) => withCalloutWords(from.content?.[i] ?? c, c)) } : {}),
  };
}

/** One block, in the simplest form that reads back the same. `plain`: it needs nothing beyond plain Markdown. */
function writeBlock(block: JSONContent): { text: string; plain: boolean } {
  if (isEmptyLine(block)) return { text: EMPTY_LINE, plain: false };
  if (block.type === 'columns') {
    const attrs = canonical([block])[0].attrs ?? {};
    const text = [
      marker('columns', 'columns', attrs),
      ...(block.content ?? []).flatMap((c) => ['<!-- column -->', trimLines(writeBlocks(c.content ?? []))]),
      '<!-- /columns -->',
    ]
      .filter(Boolean)
      .join('\n\n');
    if (sameBlocks(reread(text), [block])) return { text, plain: false };
  }
  const untitled = block.type === 'callout' ? { ...block, attrs: { ...block.attrs, title: null } } : block;
  const text = trimLines(plainOf([untitled])) || (block.type === 'paragraph' ? EMPTY_LINE : '');
  const second = block.type === 'codeBlock' ? longFence(block) : trimLines(plainOf([withTags(untitled)]));
  // `1. # h` and `- 1. a` as they are written by hand, where that reads back the same
  const joined = text.replace(/^([ >]*(?:[-*+]|\d+[.)]) )\n[ >]+(?=(?:#{1,6}|[-*+]|\d+[.)]) )/gm, '$1');
  for (const candidate of new Set([joined, text, second])) {
    const out = writeTitled(block, candidate) ?? withMarker(block, candidate);
    if (out !== null) return { text: out, plain: out === text };
  }
  const body = trimLines(plainOf([unmerged(block)]));
  const json = noCommentEnd(JSON.stringify(withCalloutWords(block, canonical([block])[0])));
  return {
    text: [`<!-- block lines=${body.split('\n').length} hash=${hash(body)} ${json} -->`, body, '<!-- /block -->'].join(
      '\n',
    ),
    plain: false,
  };
}

/** Blocks as text: the plain ones that follow each other are written together, as the Docs editor writes them. */
function writeBlocks(all: JSONContent[], write = writeBlock): string {
  const parts: string[] = [];
  let run: JSONContent[] = [];
  const flush = () => {
    const text = run.length ? trimLines(plainOf(run)) : '';
    if (text) parts.push(text);
    run = [];
  };
  const blocks = withoutTrailing(all);
  for (const [i, block] of blocks.entries()) {
    const w = write(block);
    if (block.type?.endsWith('List') && blocks[i - 1]?.type === block.type) {
      flush();
      parts.push(LIST_BREAK);
    }
    if (w.plain) run.push(block);
    else {
      flush();
      parts.push(w.text);
    }
  }
  // nothing to add: the page is plain Markdown, byte for byte
  if (!parts.length) return run.length ? plainOf(all.slice(0, run.length + 1)) : '';
  flush();
  return parts.join('\n\n');
}

// ── reading ──

const FENCE = /^(?:[ >]|[-*+] |\d+[.)] )*(`{3,}|~{3,})/;

/** Whether each line is outside fenced code (also inside a list or a quote) and outside a comment of several lines. */
function outsideCode(lines: string[]): boolean[] {
  let fence: string | null = null;
  let comment = false;
  const lastEnd = lines.map((l) => l.includes('-->')).lastIndexOf(true);
  return lines.map((line, i) => {
    if (comment) {
      comment = !line.includes('-->');
      return false;
    }
    // what stands in a comment opens no fence; one that never ends is only text
    if (!fence && /^ {0,3}<!--/.test(line) && !line.includes('-->') && i < lastEnd) {
      comment = true;
      return true;
    }
    const f = FENCE.exec(line)?.[1];
    if (!fence) {
      if (f) fence = f;
      return true;
    }
    if (f && f[0] === fence[0] && f.length >= fence.length && line.trim().replace(/^[> ]+/, '') === f) fence = null;
    return false;
  });
}

// ── code blocks under list items, put where the list reader looks for them ──

/** A line's quote marks, and what follows them. */
const QUOTED = /^((?: {0,3}>[ \t]?)*)([\s\S]*)$/;
/** A list item's marker, the spaces after it and its task box. */
const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])( +)(\[[ xX]\] +)?/;
const OPENER = /^(`{3,}(?=[^`]*$)|~{3,})/;
/** A fence that is safe to move under its box: at most one word after it, so that it is not words about code. */
const BOX_OPENER = /^(`{3,}|~{3,})[\w#+.-]* *$/;

/** The columns of the white space a line starts with (a tab goes to the next fourth column). */
function indentOf(line: string): number {
  let width = 0;
  for (const c of line) {
    if (c === ' ') width += 1;
    else if (c === '\t') width += 4 - (width % 4);
    else break;
  }
  return width;
}

/** The line without the first `columns` columns of its white space. */
function outdent(line: string, columns: number): string {
  let width = 0;
  let at = 0;
  while (width < columns && (line[at] === ' ' || line[at] === '\t')) {
    width += line[at] === ' ' ? 1 : 4 - (width % 4);
    at += 1;
  }
  return ' '.repeat(Math.max(width - columns, 0)) + line.slice(at);
}

/**
 * The line that closes the fence opened on line `from`, under the same quote marks and at least `column` in; -1 when
 * the block is not closed there. A line at most three columns further in is taken before one that is deeper.
 */
function closerOf(lines: string[], from: number, quote: string, column: number, fence: string): number {
  let deeper = -1;
  for (let i = from + 1; i < lines.length; i += 1) {
    const [, q, rest] = QUOTED.exec(lines[i])!;
    if (!rest.trim()) continue;
    if (q.replace(/[^>]/g, '') !== quote || indentOf(rest) < column) break;
    const end = rest.trim();
    if (end.startsWith(fence) && end === fence[0].repeat(end.length)) {
      if (indentOf(rest) - column <= 3) return i;
      if (deeper < 0) deeper = i;
    }
  }
  return deeper;
}

/** The line that ends the fence opened on line `from` inside a quote, or -1. */
function quotedCloser(lines: string[], from: number, depth: number, fence: string): number {
  for (let i = from + 1; i < lines.length; i += 1) {
    const [, q, rest] = QUOTED.exec(lines[i])!;
    if (q.replace(/[^>]/g, '').length < depth) return -1;
    const end = rest.trim();
    if (end.startsWith(fence) && end === fence[0].repeat(end.length)) return i;
  }
  return -1;
}

/** The last line of the block marker on line `i` whose body is as it was written, or -1. */
function markedEnd(lines: string[], i: number): number {
  const block = lines[i].startsWith('<!-- block ') ? BLOCK.exec(lines[i]) : null;
  if (!block) return -1;
  const last = i + Number(block[1]);
  return hash(lines.slice(i + 1, last + 1).join('\n')) === block[2] ? last : -1;
}

/**
 * The lines with every code block of a list item at the column of the item's words. The list reader drops a block
 * that is indented further, with its code, and takes a fence after a task box for words.
 */
function listFences(lines: string[]): string[] {
  const out: string[] = [];
  /** The columns of the open list items, for the page and for each quote inside it. */
  const stacks: number[][] = [[]];
  let comment = false;
  for (let i = 0; i < lines.length; i += 1) {
    const [, q, rest] = QUOTED.exec(lines[i])!;
    const marks = q.replace(/[^>]/g, '');
    if (comment || !rest.trim()) {
      if (comment) comment = !rest.includes('-->');
      out.push(lines[i]);
      continue;
    }
    // what a marker names is checked against its own bytes, and stays them
    const marked = markedEnd(lines, i);
    if (marked >= 0) {
      out.push(...lines.slice(i, marked + 1));
      i = marked;
      continue;
    }
    const depth = marks.length;
    if (depth >= stacks.length) {
      // a quote left of an item's words ends the item
      const outer = stacks[stacks.length - 1];
      while (stacks.length === 1 && outer.length && indentOf(q) < outer[outer.length - 1]) outer.pop();
      while (stacks.length <= depth) stacks.push([]);
    } else stacks.length = depth + 1;
    const columns = stacks[depth];
    const indent = indentOf(rest);
    while (columns.length && indent < columns[columns.length - 1]) columns.pop();
    const base = columns[columns.length - 1] ?? 0;
    let words = rest.trimStart();
    let column = base;
    let item: RegExpExecArray | null = null;
    /** Where the marker of the item read last starts. */
    let start = indent;
    // `1. - a` opens two items on one line
    let next = indent - base < 4 && !/^([-*_])( *\1){2,} *$/.test(words) ? ITEM.exec(rest) : null;
    while (next) {
      if (item) start = column;
      item = next;
      words = (item.input ?? '').slice(item[0].length);
      // five or more spaces after a marker are one space and code
      column = start + item[2].length + (item[3].length < 5 ? item[3].length : 1);
      columns.push(column);
      next = item[3].length < 5 ? ITEM.exec(words) : null;
    }
    if (!item && words.startsWith('<!--') && !words.includes('-->')) comment = true;
    // a fence in a quote on the line of an item: the block is the quote's, and stays as it is
    const [, inner, quoted] = QUOTED.exec(words)!;
    const example = inner && OPENER.exec(quoted)?.[1];
    const quoteEnd = example ? quotedCloser(lines, i, depth + inner.replace(/[^>]/g, '').length, example) : -1;
    if (quoteEnd >= 0) {
      out.push(...lines.slice(i, quoteEnd + 1));
      i = quoteEnd;
      continue;
    }
    const boxed = !!item?.[4] && BOX_OPENER.test(words);
    const fence = (item || indent - base < 4) && OPENER.exec(words)?.[1];
    if (!fence) {
      out.push(lines[i]);
      continue;
    }
    // under a box the block stands where the item's words would without the box
    if (boxed) column = start + item![2].length + 1;
    const end = closerOf(lines, i, marks, column, fence);
    if (end < 0) {
      out.push(lines[i]);
      // at the top, everything under an unclosed fence is code
      if (!columns.length) return [...out, ...lines.slice(i + 1)];
      continue;
    }
    const inside = lines.slice(i + 1, end).map((line) => QUOTED.exec(line)![2]);
    const least = Math.min(...inside.filter((body) => body.trim()).map(indentOf));
    // under a box the closing fence says how far the code was set in, never past its least indented line
    const extra = boxed ? Math.min(indentOf(QUOTED.exec(lines[end])![2]), least) - column : item ? 0 : indent - column;
    const moved = (line: string) => {
      const [, m, body] = QUOTED.exec(line)!;
      if (!body.trim() || extra <= 0) return line;
      return m + ' '.repeat(column) + outdent(outdent(body, column), extra);
    };
    if (boxed) out.push(`${q}${rest.slice(0, rest.length - words.length).trimEnd()} `, q + ' '.repeat(column) + words);
    else out.push(moved(lines[i]));
    out.push(...lines.slice(i + 1, end).map(moved));
    // the closing fence at the item's words: further in than three columns it would close nothing
    const [, endMarks, closing] = QUOTED.exec(lines[end])!;
    out.push(extra > 0 ? endMarks + ' '.repeat(column) + closing.trimStart() : lines[end]);
    i = end;
  }
  return out;
}

/** Whether the editor can hold this block. */
function fits(node: JSONContent): boolean {
  try {
    editorSchema()
      .nodeFromJSON({ type: 'doc', content: [node] })
      .check();
    return true;
  } catch {
    return false;
  }
}

function pullQuoteOf(quote: JSONContent): JSONContent {
  const content = (quote.content ?? []).flatMap((p, i) => [
    ...(i ? [{ type: 'hardBreak' }] : []),
    ...(p.content ?? []),
  ]);
  return { type: 'pullQuote', ...(content.length ? { content } : {}) };
}

/** The blocks under a marker line, or null when the marker does not fit them (they are then read without it). */
function applyMarker(m: Marker, lines: string[]): JSONContent[] | null {
  let title: string | null = null;
  let source = lines;
  if (m.type === 'titled') {
    const at = lines.findIndex((l) => l.trim());
    const head = /^(> \[!\w+\]) (.*)$/.exec(lines[at] ?? '');
    if (!head) return null;
    title = head[2];
    source = [...lines.slice(0, at), head[1], ...lines.slice(at + 1)];
  }
  const blocks = parsePlain(trimLines(source.join('\n')));
  let first = blocks[0];
  if (m.type === 'pullQuote') {
    if (first?.type === 'blockquote') first = pullQuoteOf(first);
    else if (!first) first = { type: 'pullQuote' };
    else return null;
  }
  const attrs = first ? attrsFor(first.type ?? '', m.pairs) : null;
  if (!first || !attrs) return null;
  const node = { ...first, attrs: { ...first.attrs, ...attrs, ...(title === null ? {} : { title }) } };
  return fits(node) ? [node, ...blocks.slice(1)] : null;
}

/** The node of a `block` comment, when it is one this editor can hold. */
function blockJson(json: string): JSONContent | null {
  try {
    const node = JSON.parse(json) as JSONContent;
    return fits(node) ? node : null;
  } catch {
    return null;
  }
}

function readBlocks(lines: string[]): JSONContent[] {
  const free = outsideCode(lines);
  const out: JSONContent[] = [];
  let buffer: string[] = [];
  let pending: Marker | null = null;
  let marked = false;
  const flush = () => {
    const applied: JSONContent[] | null = pending ? applyMarker(pending, buffer) : null;
    if (applied) out.push(...applied);
    else {
      // a line shaped like a marker that names nothing of the block under it is a comment somebody wrote
      // (`<!-- todo=fix -->`, `<!-- title=Plan -->`)
      const under = pending && !pending.type ? parsePlain(trimLines(buffer.join('\n')))[0]?.type : undefined;
      const theirs = pending && !pending.type && !pending.pairs.some(([name]) => hasAttr(under ?? '', name));
      const text = (pending && theirs ? [pending.line, '', ...buffer] : buffer).join('\n');
      if (text.trim()) out.push(...parsePlain(trimLines(text)));
    }
    buffer = [];
    pending = null;
    marked = true;
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!free[i] || !line.startsWith('<!-- ')) {
      buffer.push(line);
      continue;
    }
    const block = BLOCK.exec(line);
    if (block) {
      flush();
      const last = i + Number(block[1]);
      const body = lines.slice(i + 1, last + 1);
      // the JSON counts only when its Markdown is all there is up to the end line
      const same = hash(body.join('\n')) === block[2] && BLOCK_END.test(lines[last + 1] ?? '');
      const node = same ? blockJson(block[3]) : null;
      const end = node ? last + 1 : lines.findIndex((l, n) => n > i && BLOCK_END.test(l));
      if (node) out.push(node);
      else if (end > i) out.push(...readBlocks(lines.slice(i + 1, end)));
      // the fences of the skipped lines must not hide the markers after them
      return [...out, ...readBlocks(lines.slice(end < 0 ? i + 1 : end + 1))];
    }
    // a column or end line with nothing to end stays, as any other comment somebody typed
    if (line.trim() === LIST_BREAK) {
      flush();
      continue;
    }
    const m = readMarker(line);
    if (!m) {
      buffer.push(line);
      continue;
    }
    flush();
    if (m.type !== 'columns') {
      pending = m;
      continue;
    }
    // to its own end, over the columns blocks inside it
    const starts: number[] = [];
    let depth = 1;
    let end = i + 1;
    for (; end < lines.length; end += 1) {
      if (!free[end]) continue;
      if (/^<!-- columns[ ]/.test(lines[end])) depth += 1;
      else if (COLUMNS_END.test(lines[end])) depth -= 1;
      else if (depth === 1 && COLUMN.test(lines[end])) starts.push(end);
      if (depth === 0) break;
    }
    const columns = starts.map((s, n) => {
      const content = readBlocks(lines.slice(s + 1, starts[n + 1] ?? end));
      return { type: 'column', content: content.length ? content : [{ type: 'paragraph' }] };
    });
    const attrs = attrsFor('columns', m.pairs);
    // text put before the first column from outside is kept, above the columns
    out.push(...readBlocks(lines.slice(i + 1, starts[0] ?? end)));
    if (columns.length >= 2 && columns.length <= 6) out.push({ type: 'columns', attrs: attrs ?? {}, content: columns });
    else out.push(...columns.flatMap((c) => c.content));
    i = end;
  }
  // no marker at all: read exactly as the Docs editor reads it
  if (!marked) return parsePlain(lines.join('\n'));
  flush();
  return out;
}

const ALIGN = new Set(['left', 'center', 'right', 'justify']);

/** The page can come from outside: alignment goes into a style as it is and a heading has six levels, so only those. */
function safe(node: JSONContent): JSONContent {
  const attrs = { ...node.attrs };
  if (attrs.textAlign != null && !ALIGN.has(String(attrs.textAlign))) attrs.textAlign = null;
  if (node.type === 'heading' && ![1, 2, 3, 4, 5, 6].includes(attrs.level as number)) attrs.level = 1;
  return { ...node, ...(node.attrs ? { attrs } : {}), ...(node.content ? { content: node.content.map(safe) } : {}) };
}

const written = new WeakMap<PMNode, { text: string; plain: boolean }>();

/**
 * Write a page as kept Markdown.
 * @param doc - The editor's document; a block that did not change since the last call is not written again.
 */
export function docToKept(doc: PMNode): string {
  return withoutBoardHost(writeKept(doc));
}

/** An upload's address with the host it was added through: the board may answer on another port tomorrow. */
const BOARD_UPLOAD =
  // only what the board itself names (`name-<12 hex>.ext`, drawings, canvases): another local app's uploads stay
  /(\]\(|src=")https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\/uploads\/(?=sketches\/|canvases\/|[^\s"/)]*-[0-9a-f]{12}(?:\.\w+)?[\s")])/g;

/** The page with its uploads named without a host, as it is stored. */
function withoutBoardHost(text: string): string {
  const here = typeof window === 'undefined' ? '' : window.location.origin;
  const own = here.startsWith('http') ? text.split(`${here}/uploads/`).join('/uploads/') : text;
  return own.replace(BOARD_UPLOAD, '$1/uploads/');
}

/** The page as it is shown: the desktop window is a file, so an upload needs the server's address there. */
function withBoardHost(text: string): string {
  const stored = withoutBoardHost(text);
  if (typeof window === 'undefined' || window.location.protocol !== 'file:') return stored;
  return stored.replace(/(\]\(|src=")\/uploads\//g, `$1${resolveOrigin()}/uploads/`);
}

function writeKept(doc: PMNode): string {
  const nodes = new Map<JSONContent, PMNode>();
  const blocks: JSONContent[] = [];
  doc.forEach((n) => {
    const json = partedBang(strayMarks(n.toJSON() as JSONContent));
    nodes.set(json, n);
    blocks.push(json);
  });
  return writeBlocks(blocks, (json) => {
    const node = nodes.get(json) as PMNode;
    const known = written.get(node) ?? writeBlock(json);
    written.set(node, known);
    return known;
  });
}

/**
 * Read kept Markdown (or any plain Markdown) into a page for the editor.
 * @param text - The stored page.
 */
export function keptToDoc(text: string): JSONContent {
  const lines = listFences(withBoardHost(text).split('\n'));
  links = {};
  found = [];
  try {
    let content = readBlocks(lines);
    // the first definition of a name counts, as in one piece of Markdown
    const all: Links = Object.assign(Object.create(null), ...found.reverse());
    found = null;
    if (Object.keys(all).length) {
      links = all;
      content = readBlocks(lines);
    }
    return safe({ type: 'doc', content });
  } finally {
    links = {};
    found = null;
  }
}
