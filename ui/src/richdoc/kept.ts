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
import { holdRawComments, holdTaskComments } from './htmlComments';
import { lazyLineAfterQuotedList } from './quotedList';
import type { Node as PMNode, Schema } from '@tiptap/pm/model';
import { Lexer, Marked, type MarkedOptions, type marked } from 'marked';
import { compactMarkdown } from '../components/docs/editor/compactMarkdown';
import { CALLOUT_STYLE, type CalloutKind } from '../components/docs/editor/constants';
import { CalloutMarker } from '../components/docs/editor/extensions/CalloutMarker';
import { buildExtensions } from '../components/docs/editor/extensions';
import { BulletList } from '@tiptap/extension-list';
import { listAsList } from '../components/docs/editor/extensions/numbered';
import { listFences } from './listFences';
import { escapeHighlighted } from './plain';
import { fitEditor } from './fitEditor';
import { resolveOrigin } from '../api/resolveOrigin';
import { cleanEditorMarkdown } from '../utils/docsMarkdown';
import { markdownAddress, pictureLinkAddress } from '../utils/linkAddress';
import { byCodeUnit, canonicalDoc, editorSchema } from '.';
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
      // the pairs `name="value"` that OPEN_TAG matched; no value holds a quote
      const parts = open[2].split('"');
      for (let i = 1; i < parts.length; i += 2) {
        const html = parts[i - 1].trim().slice(0, -1);
        const value = parts[i];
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

/**
 * The line of a comment that starts it, with the lines that a later comment opened on it runs over (none of them
 * blank). The Rust reader does the same.
 */
function commentLine(src: string): { raw: string; words: string } | null {
  const first = /^ {0,3}<!--[\s\S]*?-->/.exec(src);
  if (!first) return null;
  const lineEnd = (at: number) => {
    const end = src.indexOf('\n', at);
    return end < 0 ? src.length : end;
  };
  let end = first[0].length;
  for (let open = src.indexOf('<!--', end); open >= 0 && open < lineEnd(end); open = src.indexOf('<!--', end)) {
    const close = src.indexOf('-->', open + 4);
    if (close < 0 || /\n[ \t>]*\n/.test(src.slice(open, close))) break;
    end = close + 3;
  }
  end = lineEnd(end);
  const after = /^\n*/.exec(src.slice(end))![0].length;
  return { raw: src.slice(0, end + after), words: src.slice(0, end).replace(/^ {0,3}/, '') };
}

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
      const line = commentLine(src);
      return line ? { type: 'keptCommentLine', raw: line.raw, tokens: lexer.inlineTokens(line.words) } : undefined;
    },
  },
  parseMarkdown: (token, h) => h.createNode('paragraph', {}, h.parseInline(token.tokens ?? [])),
});

const STARTS_COMMENT = /^<!--[\s\S]*?-->/;

/**
 * The block without the marks that stand before no whole comment: a comment that was edited, cut apart or made code is
 * text now, and the invisible sign must not be stored with it.
 */
function strayMarks(node: JSONContent, code = node.type === 'codeBlock'): JSONContent {
  if (!node.content) return node;
  const content = node.content.flatMap((child): JSONContent[] => {
    if (!child.text?.includes(COMMENT_MARK)) return [strayMarks(child, code || child.type === 'codeBlock')];
    const plain = code || child.marks?.some((m) => m.type === 'code');
    // a mark stays only before a whole comment, and never in code
    const text = child.text.replace(/\u2063/g, (mark, at: number, all: string) =>
      !plain && STARTS_COMMENT.test(all.slice(at + 1)) ? mark : '',
    );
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
  bulletsKeepingLists(),
  ...buildExtensions({ isTicket: () => true, onLink: () => {} }).map((ext) => {
    if (ext.name === 'starterKit') return ext.configure({ orderedList: false, bulletList: false, listItem: false });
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
    const own = new Marked(lazyLineAfterQuotedList);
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

const plainOf = (blocks: JSONContent[]) => {
  const comments = holdRawComments(rawComments({ type: 'doc', content: blocks }));
  return comments.restore(compactMarkdown(cleanEditorMarkdown(md().serialize(comments.doc))));
};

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
  const read = (source: string): JSONContent[] => {
    const held = holdTaskComments(source);
    const back = (node: JSONContent): JSONContent => ({
      ...node,
      ...(node.text === undefined ? {} : { text: held.comment(node.text, COMMENT_MARK) }),
      ...(node.content ? { content: node.content.map(back) } : {}),
    });
    return (md().parse(held.md).content ?? []).map(ledItems).map(back);
  };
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

/** Words of a text block that have the same marks, or one node that is not words (`marks` is `node`). */
interface Run {
  marks: string;
  text: string;
}

/** The words a node compares by, or null when it compares as a node. */
function wordsOf(node: JSONContent): string | null {
  // a ticket key reads as a chip, and a bare address as a link, whether or not it was one when it was typed
  if (node.type === 'ticketRef') return String(node.attrs?.key ?? '');
  return node.type === 'text' ? (node.text ?? '') : null;
}

/** The marks of `text`, as they compare. */
function marksOf(node: JSONContent, text: string): string {
  const marks = (node.marks ?? [])
    .filter((m) => !(m.type === 'link' && isBareLink(m, text)))
    // an address as it is written is the same address
    .map((m) =>
      m.type === 'link' ? { ...m, attrs: { ...m.attrs, href: markdownAddress(String(m.attrs?.href ?? '')) } } : m,
    );
  return JSON.stringify(marks);
}

/** Adds words to the runs; white space takes no marks. */
function addWords(runs: Run[], marks: string, text: string): void {
  for (const piece of text.split(/(\s+)/)) {
    if (!piece) continue;
    const white = isWhite(piece);
    const own = { marks: white ? '' : marks, text: white ? ' ' : piece };
    const last = runs[runs.length - 1];
    if (last?.marks === own.marks) last.text += own.text;
    else runs.push(own);
  }
}

const isBreak = (r?: Run) => r?.marks === 'node' && r.text === '{"type":"hardBreak"}';

/** The content of a text block as runs, without the white space at its edges and around its hard breaks. */
function runsOf(content: JSONContent[]): Run[] {
  const runs: Run[] = [];
  for (const c of content) {
    const text = wordsOf(c);
    if (text === null) runs.push({ marks: 'node', text: JSON.stringify(c.type === 'docRef' ? pageRef(c) : c) });
    else addWords(runs, marksOf(c, text), text);
  }
  const out = runs
    .map((r) => (r.marks === '' ? { ...r, text: ' ' } : r))
    .filter((r, i) => r.marks !== '' || !(isBreak(runs[i - 1]) || isBreak(runs[i + 1])));
  while (out.length && isWhite(out[0].text)) out.shift();
  while (out.length && isWhite(out[out.length - 1].text)) out.pop();
  return out;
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
  return { ...own, content: runsOf(content) };
}

/** A picture's link as it is written is the same link (`a b` is stored as `a%20b`). */
function asWritten(node: JSONContent): JSONContent {
  const href = node.type === 'image' ? node.attrs?.href : null;
  if (href) return { ...node, attrs: { ...node.attrs, href: pictureLinkAddress(String(href)) } };
  return node.content ? { ...node, content: node.content.map(asWritten) } : node;
}

const canonical = (blocks: JSONContent[]) =>
  canonicalDoc(stripBlockIds({ type: 'doc', content: blocks.map(asWritten) })).content ?? [];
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

const noCommentEnd = (json: string) => json.replace(/--/g, String.raw`-\u002d`);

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
    .sort(byCodeUnit)
    .map((k) => `${nameOf(node, k)}=${writeValue(attrs[k])}`);
  return `<!-- ${[...(type ? [type] : []), ...pairs].join(' ')} -->`;
}

const VALUE = String.raw`(?:"(?:\\.|[^"\\])*"|[^\s"]+)`;
const PAIR = `[a-zA-Z-]+=${VALUE}`;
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
  // by UTF-16 code unit, as the stored hashes are: what `charAt` gives is one unit, so its code point is that unit
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charAt(i).codePointAt(0)!, 0x01000193) >>> 0;
  return h.toString(16);
}

// ── writing ──

/** The words of one inline node without its tags, escaped so that nothing typed is read as a sign. */
function writtenText(node: JSONContent): string {
  const code = (node.marks ?? []).filter((m) => m.type === 'code');
  const text = md().renderNodes([{ ...node, marks: code }]);
  if (node.type !== 'text' || code.length) return text;
  // `$` and `==` typed as text would be read as a formula or a highlight
  const signs = text.replace(/\$|==/g, (m) => (m === '$' ? String.raw`\$` : String.raw`\=\=`));
  const marked = node.marks?.some((m) => m.type === 'highlight' && m.attrs?.color == null);
  return marked ? escapeHighlighted(signs) : signs;
}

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
    out += writtenText(node);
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

const trimLines = (text: string) => text.replace(/^(?:[ \t]*\n)+/, '').trimEnd();

/** What a written block reads back as, by the reader that opens pages. */
const reread = (text: string) => readBlocks(fenced(text.split('\n')));

/**
 * Whether `text` opens as this block in the editor, which takes a picture inside a line as a block of its own: the
 * line under a list item's words that holds a picture needs no marker.
 */
function opensAs(text: string, block: JSONContent): boolean {
  const read = reread(text);
  return sameBlocks(read, [block]) || sameBlocks(fitEditor({ type: 'doc', content: read }).content ?? [], [block]);
}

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
  return opensAs(out, block) ? out : null;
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
  return opensAs(out, block) ? out : null;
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

const MARKER_OF_LIST = String.raw`(?:[-*+]|\d+[.)])`;
/** A list item's marker with its heading or list on the next line. */
const SPLIT_ITEM = new RegExp(String.raw`^([ >]*${MARKER_OF_LIST} )\n[ >]+(?=(?:#{1,6}|[-*+]|\d+[.)]) )`, 'gm');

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
  const joined = text.replace(SPLIT_ITEM, '$1');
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
    if (f && f.startsWith(fence[0]) && f.length >= fence.length && line.trim().replace(/^[> ]+/, '') === f)
      fence = null;
    return false;
  });
}

/** The last line of the block marker on line `i` whose body is as it was written, or -1. */
function markedEnd(lines: string[], i: number): number {
  const block = lines[i].startsWith('<!-- block ') ? BLOCK.exec(lines[i]) : null;
  if (!block) return -1;
  const last = i + Number(block[1]);
  return hash(lines.slice(i + 1, last + 1).join('\n')) === block[2] ? last : -1;
}

/** The page's code blocks set under their list items; what a block marker names is checked byte for byte and stays. */
const fenced = (lines: string[]) => listFences(lines, (i) => markedEnd(lines, i), 'marked', 'comment');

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

/** The blocks of a stretch of lines, with the marker line before them if there is one. */
function readStretch(pending: Marker | null, lines: string[]): JSONContent[] {
  const applied = pending ? applyMarker(pending, lines) : null;
  if (applied) return applied;
  // a line shaped like a marker that names nothing of the block under it is a comment somebody wrote
  // (`<!-- todo=fix -->`, `<!-- title=Plan -->`)
  const under = pending && !pending.type ? parsePlain(trimLines(lines.join('\n')))[0]?.type : undefined;
  const theirs = pending && !pending.type && !pending.pairs.some(([name]) => hasAttr(under ?? '', name));
  const text = (pending && theirs ? [pending.line, '', ...lines] : lines).join('\n');
  return text.trim() ? parsePlain(trimLines(text)) : [];
}

/** The page from the `block` comment on line `i` to its end. */
function readFromBlock(lines: string[], i: number, block: RegExpExecArray): JSONContent[] {
  const last = i + Number(block[1]);
  const body = lines.slice(i + 1, last + 1);
  // the JSON counts only when its Markdown is all there is up to the end line
  const same = hash(body.join('\n')) === block[2] && BLOCK_END.test(lines[last + 1] ?? '');
  const node = same ? blockJson(block[3]) : null;
  const end = node ? last + 1 : lines.findIndex((l, n) => n > i && BLOCK_END.test(l));
  let own: JSONContent[] = [];
  if (node) own = [node];
  else if (end > i) own = readBlocks(lines.slice(i + 1, end));
  // the fences of the skipped lines must not hide the markers after them
  return [...own, ...readBlocks(lines.slice(end < 0 ? i + 1 : end + 1))];
}

/** Where the columns opened on line `i` end, over the columns blocks inside them, and where each column starts. */
function columnLines(lines: string[], free: boolean[], i: number): { starts: number[]; end: number } {
  const starts: number[] = [];
  let depth = 1;
  let end = i + 1;
  for (; end < lines.length; end += 1) {
    if (!free[end]) continue;
    if (lines[end].startsWith('<!-- columns ')) depth += 1;
    else if (COLUMNS_END.test(lines[end])) depth -= 1;
    else if (depth === 1 && COLUMN.test(lines[end])) starts.push(end);
    if (depth === 0) break;
  }
  return { starts, end };
}

/** The blocks of the columns marker `m` on line `i`, and their last line. */
function readColumns(lines: string[], free: boolean[], i: number, m: Marker): { blocks: JSONContent[]; end: number } {
  const { starts, end } = columnLines(lines, free, i);
  const columns = starts.map((s, n) => {
    const content = readBlocks(lines.slice(s + 1, starts[n + 1] ?? end));
    return { type: 'column', content: content.length ? content : [{ type: 'paragraph' }] };
  });
  const attrs = attrsFor('columns', m.pairs);
  // text put before the first column from outside is kept, above the columns
  const blocks = readBlocks(lines.slice(i + 1, starts[0] ?? end));
  if (columns.length >= 2 && columns.length <= 6)
    blocks.push({ type: 'columns', attrs: attrs ?? {}, content: columns });
  else blocks.push(...columns.flatMap((c) => c.content));
  return { blocks, end };
}

function readBlocks(lines: string[]): JSONContent[] {
  const free = outsideCode(lines);
  const out: JSONContent[] = [];
  let buffer: string[] = [];
  let pending: Marker | null = null;
  let marked = false;
  const flush = () => {
    out.push(...readStretch(pending, buffer));
    buffer = [];
    pending = null;
    marked = true;
  };
  /** Takes the comment line at `i`, which starts no `block`; the last line it has read. */
  const readComment = (i: number): number => {
    const line = lines[i];
    const m = readMarker(line);
    // a column or end line with nothing to end stays, as any other comment somebody typed
    if (!m && line.trim() !== LIST_BREAK) {
      buffer.push(line);
      return i;
    }
    flush();
    if (m?.type !== 'columns') {
      pending = m;
      return i;
    }
    const columns = readColumns(lines, free, i, m);
    out.push(...columns.blocks);
    return columns.end;
  };
  let i = 0;
  while (i < lines.length) {
    const comment = free[i] && lines[i].startsWith('<!-- ');
    const block = comment ? BLOCK.exec(lines[i]) : null;
    if (block) {
      flush();
      return [...out, ...readFromBlock(lines, i, block)];
    }
    if (comment) i = readComment(i);
    else buffer.push(lines[i]);
    i += 1;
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

const THIS_COMPUTER = String.raw`https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?`;
/** What the board itself names (`name-<12 hex>.ext`, drawings, canvases): another local app's uploads stay. */
const BOARD_NAMED = String.raw`sketches\/|canvases\/|[^\s"/)]*-[0-9a-f]{12}(?:\.\w+)?[\s")]`;
/** An upload's address with the host it was added through: the board may answer on another port tomorrow. */
const BOARD_UPLOAD = new RegExp(String.raw`(\]\(|src=")${THIS_COMPUTER}\/uploads\/(?=${BOARD_NAMED})`, 'g');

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
  const lines = fenced(withBoardHost(text).split('\n'));
  links = {};
  found = [];
  try {
    let content = readBlocks(lines);
    // the first definition of a name counts, as in one piece of Markdown
    found.reverse();
    const all: Links = Object.assign(Object.create(null), ...found);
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
