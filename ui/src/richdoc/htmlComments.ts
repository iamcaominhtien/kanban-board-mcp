/**
 * HTML comments in the Docs Markdown: the editor's own reader drops them and its writer escapes them, so words somebody
 * wrote would be gone from a page made from Markdown. A comment stands aside while the Markdown is read or written,
 * behind a placeholder, so it comes back as it was. The Rust reader and writer (`kb-richdoc`) keep the same rules.
 */

import { Tokenizer } from 'marked';
import type { JSONContent } from '@tiptap/core';

/** A whole comment. */
const COMMENT = /<!--[\s\S]*?-->/g;
/** Stands for the n-th comment: punctuation at both ends, as `<` and `>` are, so `**Note:**<!-- c -->` stays bold. */
const hidden = (n: number) => `\u2E00\uE000${n}\u2E01`;
const HIDDEN = /\u2E00\uE000(\d+)\u2E01/g;
/**
 * The length of what follows the first character of a placeholder, when `src` starts there, else 0. A block's `start`
 * hook is given the Markdown from the second character on, and one that answers 0 would cut a placeholder apart.
 */
export const heldTail = (src: string) => /^\uE000\d+\u2E01/.exec(src)?.[0].length ?? 0;
const LIST_MARKER = String.raw`(?:[-*+]|\d{1,9}[.)])`;
/** What a line starts with before its own words: quote marks, indentation and a list marker. */
const PREFIX = new RegExp(String.raw`^(?:[ \t]*>)*[ \t]*(?:${LIST_MARKER}[ \t]+(?:\[[ xX]\][ \t]+)?)?[ \t]*`);
const FENCE = /^(`{3,}(?=[^`]*$)|~{3,})/;

/**
 * For `marked`: what starts with `<!` or `<?` and is no whole comment (a comment left open, `<!DOCTYPE…>`,
 * `<![CDATA[…`, `<?php`) is words. Read as HTML it was dropped from the page, and left open it took all that
 * followed with it. The Rust lexer does the same.
 */
export const openCommentStaysWords = {
  tokenizer: {
    // `false` leaves it to the usual rule
    html: (src: string) =>
      /^ {0,3}<[!?]/.test(src) && !(/^ {0,3}<!--/.test(src) && src.includes('-->', 2)) ? undefined : (false as const),
    tag: (src: string) => (/^<(?:\?|!(?!--))/.test(src) ? undefined : (false as const)),
  },
};

/**
 * `marked` reads every row under a header before it finds that the header and the rule do not make a table, at every
 * paragraph: 80 KB of broken table lines took 25 s. Those two lines alone decide, so they are asked first.
 */
export const tableHeadFirst = {
  tokenizer: {
    table(this: Tokenizer, src: string) {
      const end = src.indexOf('\n');
      const next = end < 0 ? -1 : src.indexOf('\n', end + 1);
      // `false` leaves it to the usual rule
      return next < 0 || Tokenizer.prototype.table.call(this, src.slice(0, next + 1)) ? (false as const) : undefined;
    },
  },
};

/** A line that ends the paragraph above it: a heading, a list, a quote, a fence, a tag, a table or a rule. */
const BLOCK_STARTS = [
  String.raw`#{1,6}(?:[ \t]|$)`,
  String.raw`${LIST_MARKER}(?:[ \t]|$)`,
  '`{3}|~{3}|[<>|]',
  String.raw`=+[ \t]*$|-[ \t]*$|(?:[-*_:|][ \t]*){2,}$`,
];
const STARTS_BLOCK = new RegExp(String.raw`^[ \t]*(?:${BLOCK_STARTS.join('|')})`);
/** The line under a table's header. A run of spaces can be read one way only, or a long line takes forever. */
const RULE_CELL = '(?::-*:?|-+:?)';
const TABLE_RULE = new RegExp(
  String.raw`^(?:[ \t]*>)*[ \t]*(?:\|[ \t]*)?:?-+:?[ \t]*(?:\|[ \t]*(?:${RULE_CELL}[ \t]*)?)*$`,
);

/** `text` up to its last `-->`: what may hold whole comments. Searching further is quadratic in open ones. */
const closedPart = (text: string) => {
  const at = text.lastIndexOf('-->');
  return at < 0 ? '' : text.slice(0, at + 3);
};
/** `<!--` with no `-->` after it, as the reader is given it: words, which `marked` need not search the page for. */
const OPEN = '<!\uE000--';
const hideOpen = (md: string) => {
  const at = closedPart(md).length;
  return md.slice(0, at) + md.slice(at).split('<!--').join(OPEN);
};

/** Whether an odd number of backslashes stands before `at`. */
function escaped(text: string, at: number): boolean {
  let n = 0;
  while (text[at - n - 1] === '\\') n += 1;
  return n % 2 === 1;
}

/** Whether a comment has words in it; an empty one only separates two lists. */
const saysSomething = (comment: string) => comment.slice(4, -3).trim() !== '';

/** A comment as it stands in the page: its later lines without the quote marks and indentation of where it starts. */
function withoutPrefix(comment: string, prefix: string): string {
  const quotes = (prefix.match(/>/g) ?? []).length;
  const tail = prefix.slice(prefix.lastIndexOf('>') + 1);
  const indent = (quotes ? tail.replace(/^ /, '') : tail).length;
  const drop = new RegExp(String.raw`^(?:[ \t]*>){0,${quotes}}${quotes ? ' ?' : ''} {0,${indent}}`);
  return comment
    .split('\n')
    .map((line, i) => (i ? line.replace(drop, '') : line))
    .join('\n');
}

/** Where the line that holds `at` ends. */
function lineEnd(text: string, at: number): number {
  const end = text.indexOf('\n', at);
  return end < 0 ? text.length : end;
}

/** Matches the quote marks a line starts with, as far as `prefix` has them. */
function quotesOf(prefix: string): RegExp {
  const depth = (prefix.match(/>/g) ?? []).length;
  return new RegExp(String.raw`^(?:[ \t]*>){0,${depth}}`);
}

/**
 * Whether the comment over several lines at `start` stands inside one paragraph, as words in a code span do. One
 * that does not is left alone: held, it would pull a heading or a list item into the paragraph.
 */
function withinParagraph(md: string, start: number, comment: string): boolean {
  const head = md.slice(md.lastIndexOf('\n', start - 1) + 1, start);
  const prefix = PREFIX.exec(head)![0];
  // a comment that starts its line is a block of its own
  if (prefix.length === head.length) return false;
  const quoted = quotesOf(prefix);
  const later = comment.split('\n').slice(1);
  const end = lineEnd(md, start + comment.length);
  const next = md.slice(end + 1, lineEnd(md, end + 1));
  return !later.some((line) => STARTS_BLOCK.test(line.replace(quoted, ''))) && !TABLE_RULE.test(next);
}

/** The walk of {@link hideComments} over the Markdown: what it has copied, and the comments it has set aside. */
class Hiding {
  readonly found: string[] = [];
  private out = '';
  private done = 0;
  /** The fence that opened the code block the walk is in, or ''. */
  private fence = '';
  /** The break owed after a line that starts with a comment, added once the copying passes that line's end. */
  private owed: { at: number; text: string } | null = null;
  /** Where the last comment can end: a `<!--` after it is open, known without reading to the end for each. */
  private readonly lastClose: number;
  private readonly md: string;

  constructor(md: string) {
    this.md = md;
    this.lastClose = md.lastIndexOf('-->');
  }

  /** The Markdown with its placeholders, once the walk is over. */
  result(): string {
    return this.out + this.upTo(this.md.length);
  }

  /** The Markdown not copied yet, up to `to`, with the break owed inside it. */
  private upTo(to: number): string {
    const { md, done, owed } = this;
    if (!owed || owed.at > to) return md.slice(done, to);
    this.owed = null;
    return md.slice(done, owed.at) + owed.text + md.slice(owed.at, to);
  }

  /** Owes a break after the line that holds `at`, when words follow on the next one. */
  private owe(at: number, quote: string): void {
    const { md } = this;
    const rest = lineEnd(md, at);
    const next = md.slice(rest + 1, lineEnd(md, rest + 1));
    this.owed = rest < md.length && next.replace(/[ \t>]/g, '') ? { at: rest, text: `\n${quote}` } : null;
  }

  /** Puts a placeholder for the comment from `start` to `end`; `blank` sets it apart as a block. */
  private take(start: number, end: number, blank: boolean): void {
    const { md } = this;
    const lineStart = md.lastIndexOf('\n', start - 1) + 1;
    const prefix = PREFIX.exec(md.slice(lineStart, start))![0];
    let comment = withoutPrefix(md.slice(start, end), prefix);
    // a table writes `\|` for a `|` of its cell
    if (!this.fence && /^\s*\|/.test(md.slice(lineStart, start))) comment = comment.replace(/\\\|/g, '|');
    if (!saysSomething(comment)) return;
    const quote = /^(?:[ \t]*>)*/.exec(prefix)![0];
    // a later comment of the line that runs past its end takes the break along
    if (this.owed && start < this.owed.at && end > this.owed.at) this.owe(end, quote);
    let before = this.upTo(start);
    // four spaces or more under a line of words go on with it (or are code): no block starts there
    const head = md.slice(lineStart, start);
    const apart = blank && /^[ \t>]*$/.test(head) && !/^ {4}/.test(head);
    const previous = md.slice(md.lastIndexOf('\n', lineStart - 2) + 1, lineStart);
    if (apart && lineStart && previous.replace(/[ \t>\n]/g, '')) {
      const at = before.length - (start - lineStart);
      before = `${before.slice(0, at)}${quote}\n${before.slice(at)}`;
    }
    this.out += before + hidden(this.found.push(comment) - 1);
    this.done = end;
    if (apart) this.owe(end, quote);
  }

  /**
   * Holds the comments in what is passed over as code, over several lines too. Real code gets them back as they
   * stand; and what was taken for code wrongly loses nothing.
   */
  private passOver(from: number, to: number): void {
    const { md } = this;
    for (const m of closedPart(md.slice(from, to)).matchAll(COMMENT)) {
      const start = from + m.index;
      if (m[0].includes('\n') && !withinParagraph(md, start, m[0])) continue;
      if (start >= this.done && !escaped(md, start)) this.take(start, start + m[0].length, false);
    }
  }

  /** Reads what starts the line at `at`: a fence, a line of code or a comment; where to go on, or -1 for none. */
  lineStart(at: number): number {
    const line = this.md.slice(at, lineEnd(this.md, at));
    const rest = line.slice(PREFIX.exec(line)![0].length);
    const run = FENCE.exec(rest)?.[1];
    if (this.fence) {
      if (run?.startsWith(this.fence) && rest.slice(run.length).trim() === '') this.fence = '';
    } else if (run) this.fence = run;
    else return rest.startsWith('<!--') ? this.blockComment(at + line.length - rest.length) : -1;
    this.passOver(at, at + line.length);
    return at + line.length + 1;
  }

  /** The comment that starts a line at `start`; where it ends, or -1 when nothing closes it. */
  private blockComment(start: number): number {
    const close = start + 4 > this.lastClose ? -1 : this.md.indexOf('-->', start + 4);
    if (close < 0) return -1;
    this.take(start, close + 3, true);
    return close + 3;
  }

  /** Reads on from `at`, inside a line; where to go on. */
  within(at: number): number {
    const { md } = this;
    if (md[at] === '\\') return at + (md[at + 1] === '\n' ? 1 : 2);
    if (md[at] === '`') return this.codeSpan(at);
    if (md.startsWith('<!--', at) && at + 4 <= this.lastClose) {
      const close = md.indexOf('-->', at + 4);
      // one comment does not reach over a line that starts another: that line is a block of its own
      if (close >= 0 && !/\n[ \t>]*\n|\n(?:[ \t]*>)*[ \t]{0,3}<!--/.test(md.slice(at, close))) {
        this.take(at, close + 3, false);
        return close + 3;
      }
    }
    return at + 1;
  }

  /** Passes over the code span, or the backticks without a pair, at `at`; where to go on. */
  private codeSpan(at: number): number {
    const { md } = this;
    // a code span ends at the next run of as many backticks in the same paragraph
    const ticks = /^`+/.exec(md.slice(at, lineEnd(md, at)))![0].length;
    const after = md.slice(at + ticks).split(/\n[ \t>]*\n/)[0];
    const close = new RegExp(`(?<!\`)\`{${ticks}}(?!\`)`).exec(after);
    let end = at + (close ? ticks + close.index + ticks : ticks);
    // a comment that starts a line is a block and ends the paragraph: these backticks have no pair across it
    if (/\n(?:[ \t]*>)*[ \t]{0,3}<!--/.test(md.slice(at, end))) end = at + ticks;
    this.passOver(at, end);
    return end;
  }
}

/** A value of the page read from the held Markdown, with each comment back where its placeholder stands. */
function putInto(value: unknown, found: string[], code = false): unknown {
  // a code span reads its line breaks as spaces, so a comment that is code does too
  if (typeof value === 'string')
    return value
      .split(OPEN)
      .join('<!--')
      .replace(HIDDEN, (all, n) => (code ? found[Number(n)]?.replace(/\n/g, ' ') : found[Number(n)]) ?? all);
  if (Array.isArray(value)) return value.map((v) => putInto(v, found, code));
  if (!value || typeof value !== 'object') return value;
  const inCode = !!(value as JSONContent).marks?.some((m) => m.type === 'code');
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, putInto(v, found, inCode)]));
}

/**
 * Takes the comments out of Markdown before it is read. A comment that starts a line is a block of its own, as GFM
 * reads it; one inside a sentence ends in its own paragraph; what is in code is left alone.
 * @param md - Plain Markdown.
 * @returns The Markdown with a placeholder for each comment, and what puts them back into the page read from it.
 */
export function hideComments(md: string): { md: string; restore: (doc: JSONContent) => JSONContent } {
  if (!md.includes('<!--')) return { md, restore: (doc) => doc };
  const walk = new Hiding(md);
  let i = 0;
  while (i < md.length) {
    const next = i === 0 || md[i - 1] === '\n' ? walk.lineStart(i) : -1;
    i = next < 0 ? walk.within(i) : next;
  }
  const read = walk.result();
  const given = hideOpen(read);
  const changed = () => walk.found.length > 0 || given !== read;
  return { md: given, restore: (doc) => (changed() ? (putInto(doc, walk.found) as JSONContent) : doc) };
}

/** The start of a task's line: quote marks, indentation, a bullet and its box. */
const TASK = /^(?:[ \t]*>)*[ \t]*[-*+][ \t]+\[[ xX]\][ \t]+/;

/** Whether a comment is opened on `line` and not closed on it, outside a code span. */
function opensOutsideCode(line: string): boolean {
  if (!opensComment(line)) return false;
  const at = line.lastIndexOf('<!--');
  return (line.slice(0, at).split('`').length - 1) % 2 === 0 && !escaped(line, at);
}

/** The fence of the code block that stays open after `line`, or ''; `fence` is the one open before it. */
function fenceAfter(fence: string, line: string): string {
  const rest = line.slice(PREFIX.exec(line)![0].length);
  const run = FENCE.exec(rest)?.[1];
  if (!fence) return run ?? '';
  return run?.startsWith(fence) && rest.slice(run.length).trim() === '' ? '' : fence;
}

/**
 * A comment opened on a task's line and closed on a later line of the same paragraph, set aside whole: the task reader
 * takes the first line alone for the task, and would cut such a comment in two (for the reader of an idea's page).
 * @param md - Plain Markdown.
 * @returns The Markdown with a placeholder on the task's line, and what gives each comment back.
 */
export function holdTaskComments(md: string): { md: string; comment: (text: string, mark: string) => string } {
  const found: string[] = [];
  const lines = md.split('\n');
  const out: string[] = [];
  let fence = '';
  let next = 0; // the first line that no held comment has taken in
  for (let i = 0; i < lines.length; i += 1) {
    if (i < next) continue;
    const inCode = fence !== '';
    fence = fenceAfter(fence, lines[i]);
    const head = inCode ? undefined : TASK.exec(lines[i])?.[0];
    const whole = head && opensOutsideCode(lines[i]) ? closedLater(lines, i, head) : null;
    if (!whole) {
      out.push(lines[i]);
      continue;
    }
    const at = lines[i].lastIndexOf('<!--');
    const comment = withoutPrefix([lines[i].slice(at), ...whole.between, whole.last].join('\n'), head!);
    out.push(`${lines[i].slice(0, at)}${hidden(found.push(comment) - 1)}${whole.tail}`);
    next = whole.end + 1;
  }
  return {
    md: out.join('\n'),
    comment: (text, mark) =>
      text.replace(HIDDEN, (all, n: string) => (found[Number(n)] ? mark + found[Number(n)] : all)),
  };
}

/** Where the comment left open on line `i` closes, if it does before its paragraph ends. */
function closedLater(lines: string[], i: number, head: string) {
  const quoted = quotesOf(head);
  for (let end = i + 1; end < lines.length; end += 1) {
    const words = lines[end].replace(quoted, '');
    if (!words.trim() || STARTS_BLOCK.test(words)) return null;
    const close = lines[end].indexOf('-->');
    if (close >= 0) {
      const last = lines[end].slice(0, close + 3);
      return { between: lines.slice(i + 1, end), last, tail: lines[end].slice(close + 3), end };
    }
  }
  return null;
}

/** A line that stays in its paragraph on the next read: a letter or a digit that starts no list, or `-->`. */
const WORD_FIRST = /^(?!\d{1,9}[.)](?:[ \t]|$))[\p{L}\p{N}]/u;
const goesOn = (line: string) => {
  const words = line.replace(/^[ \t]+/, '');
  return words.startsWith('-->') || WORD_FIRST.test(words);
};

const opensComment = (text: string) => {
  const at = text.lastIndexOf('<!--');
  return at >= 0 && !text.includes('-->', at + 4);
};

/**
 * The text of the node at `at` with the lines that follow it over hard breaks, as long as it holds a comment left
 * open; `end` is the last node taken in.
 */
function joinedFrom(content: JSONContent[], at: number, closing: number): { text: string; end: number } {
  const first = content[at];
  const marks = JSON.stringify(first.marks ?? []);
  let text = first.marks?.some((m) => m.type === 'code') ? '' : (first.text ?? '');
  let end = at;
  while (end < closing && opensComment(text)) {
    const [br, next] = [content[end + 1], content[end + 2]];
    if (br?.type !== 'hardBreak' || next?.text === undefined) break;
    if (JSON.stringify(next.marks ?? []) !== marks || !goesOn(next.text)) break;
    text += `\n${next.text}`;
    end += 2;
  }
  return { text, end };
}

/**
 * A comment typed over in the editor has a hard break where it had a new line. Makes one text of it again, so
 * that it is held as a comment. Left as it is when a later line would start a block of its own.
 */
function joinSplitComments(content: JSONContent[]): JSONContent[] {
  const out: JSONContent[] = [];
  // nothing is gathered past the last `-->`, so many lines that open a comment cost one pass each
  const closing = content.reduce((last, node, at) => (node.text?.includes('-->') ? at : last), -1);
  let i = 0;
  while (i < content.length) {
    const { text, end } = joinedFrom(content, i, closing);
    const joined = end > i && !opensComment(text);
    out.push(joined ? { ...content[i], text } : content[i]);
    i = joined ? end + 1 : i + 1;
  }
  return out;
}

/**
 * Takes the comments out of a page's words before it is written, so the writer's escapes leave them alone. Only a
 * comment that stands whole in one text outside code is one: words in separate blocks never join into one.
 * @param doc - A TipTap JSON document; it is not changed.
 * @returns The page with placeholders, and what puts the comments back into the written Markdown.
 */
export function holdComments(doc: JSONContent): { doc: JSONContent; restore: (md: string) => string } {
  const found: string[] = [];
  const walk = (node: JSONContent, inCell: boolean): JSONContent => {
    if (node.type === 'codeBlock') return node;
    if (node.text !== undefined) {
      if (node.marks?.some((m) => m.type === 'code')) return node;
      const closed = closedPart(node.text);
      const held = closed.replace(COMMENT, (c) => {
        if (!saysSomething(c)) return c;
        // in a table a `|` of a cell is written `\|`
        return hidden(found.push(inCell ? c.split('|').join(String.raw`\|`) : c) - 1);
      });
      const text = held + node.text.slice(closed.length);
      return text === node.text ? node : { ...node, text };
    }
    if (!node.content) return node;
    const cell = inCell || node.type === 'tableCell' || node.type === 'tableHeader';
    const content = node.type === 'paragraph' && !cell ? joinSplitComments(node.content) : node.content;
    return { ...node, content: content.map((child) => walk(child, cell)) };
  };
  const held = walk(doc, false);
  return { doc: held, restore: (md: string) => putBack(md, found) };
}

/** Puts each comment back where its placeholder was written. */
function putBack(md: string, found: string[], starts: (line: string) => string = (l) => PREFIX.exec(l)![0]): string {
  return md.replace(HIDDEN, (all, n: string, at: number) => {
    const comment = found[Number(n)];
    if (comment === undefined) return all;
    // the later lines of a comment stay inside the quote or the item where it starts
    const prefix = starts(md.slice(md.lastIndexOf('\n', at - 1) + 1, at)).replace(/[^> \t]/g, ' ');
    return comment.replace(/\n/g, `\n${prefix}`);
  });
}

const ITEM_START = new RegExp(String.raw`^((?:[ \t]*>[ \t]?)*)([ \t]*${LIST_MARKER}[ \t]+)?`);
/** The quote marks and list marker a line starts with; the quote marks alone for a line without a marker. */
const itemStart = (line: string) => {
  const [, quotes, marker] = ITEM_START.exec(line)!;
  return quotes + (marker ?? '');
};

/**
 * For a page whose comments are already nodes of their own (the writer of an idea's page): sets aside the comments of
 * several lines in the first paragraph of a list item or a task, the places where the writer leaves their later lines
 * at the margin.
 * @param doc - A TipTap JSON document with its comments as `keptRaw` nodes; it is not changed.
 * @returns The page with placeholders, and what puts the comments back into the written Markdown.
 */
export function holdRawComments(doc: JSONContent): { doc: JSONContent; restore: (md: string) => string } {
  const found: string[] = [];
  const hold = (node: JSONContent): JSONContent => {
    const raw = node.type === 'keptRaw' ? String(node.attrs?.md) : '';
    const later = raw.split('\n').slice(1);
    // a later line that reads as a block of its own (`# x`, `<!--`) stays where it is: indented, it reads anew
    if (!raw.startsWith('<!--') || !later.length || later.some((line) => STARTS_BLOCK.test(line))) return node;
    return { ...node, attrs: { ...node.attrs, md: hidden(found.push(raw) - 1) } };
  };
  const walk = (node: JSONContent): JSONContent => {
    if (!node.content) return node;
    const [first, ...rest] = node.content;
    const item = node.type === 'listItem' || node.type === 'taskItem';
    if (!item || first?.type !== 'paragraph' || !first.content) return { ...node, content: node.content.map(walk) };
    return { ...node, content: [{ ...first, content: first.content.map(hold) }, ...rest.map(walk)] };
  };
  return { doc: walk(doc), restore: (md: string) => putBack(md, found, itemStart) };
}
