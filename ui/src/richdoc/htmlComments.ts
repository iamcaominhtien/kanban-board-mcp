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
/** What a line starts with before its own words: quote marks, indentation and a list marker. */
const PREFIX = /^(?:[ \t]*>)*[ \t]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)?[ \t]*/;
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
      /^ {0,3}<[!?]/.test(src) && !(/^ {0,3}<!--/.test(src) && src.indexOf('-->', 2) >= 0)
        ? undefined
        : (false as const),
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
const STARTS_BLOCK =
  /^[ \t]*(?:#{1,6}(?:[ \t]|$)|(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)|`{3}|~{3}|[<>|]|=+[ \t]*$|-[ \t]*$|(?:[-*_:|][ \t]*){2,}$)/;
/** The line under a table's header. A run of spaces can be read one way only, or a long line takes forever. */
const TABLE_RULE = /^(?:[ \t]*>)*[ \t]*(?:\|[ \t]*)?:?-+:?[ \t]*(?:\|[ \t]*(?:(?::-*:?|-+:?)[ \t]*)?)*$/;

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
  const drop = new RegExp(`^(?:[ \\t]*>){0,${quotes}}${quotes ? ' ?' : ''} {0,${indent}}`);
  return comment
    .split('\n')
    .map((line, i) => (i ? line.replace(drop, '') : line))
    .join('\n');
}

/**
 * Takes the comments out of Markdown before it is read. A comment that starts a line is a block of its own, as GFM
 * reads it; one inside a sentence ends in its own paragraph; what is in code is left alone.
 * @param md - Plain Markdown.
 * @returns The Markdown with a placeholder for each comment, and what puts them back into the page read from it.
 */
export function hideComments(md: string): { md: string; restore: (doc: JSONContent) => JSONContent } {
  if (!md.includes('<!--')) return { md, restore: (doc) => doc };
  const found: string[] = [];
  let out = '';
  let done = 0;
  let fence = '';
  /** Where the line that holds `at` ends. */
  const lineEnd = (at: number) => {
    const end = md.indexOf('\n', at);
    return end < 0 ? md.length : end;
  };
  /** The break owed after a line that starts with a comment, added once the copying passes that line's end. */
  let owed: { at: number; text: string } | null = null;
  /** The Markdown not copied yet, up to `to`, with the break owed inside it. */
  const upTo = (to: number) => {
    if (!owed || owed.at > to) return md.slice(done, to);
    const { at, text } = owed;
    owed = null;
    return md.slice(done, at) + text + md.slice(at, to);
  };
  /** Owes a break after the line that holds `at`, when words follow on the next one. */
  const owe = (at: number, quote: string) => {
    const rest = lineEnd(at);
    const next = md.slice(rest + 1, lineEnd(rest + 1));
    owed = rest < md.length && next.replace(/[ \t>]/g, '') ? { at: rest, text: `\n${quote}` } : null;
  };
  /** Puts a placeholder for the comment from `start` to `end`; `blank` sets it apart as a block. */
  const take = (start: number, end: number, blank: boolean) => {
    const lineStart = md.lastIndexOf('\n', start - 1) + 1;
    const prefix = PREFIX.exec(md.slice(lineStart, start))![0];
    let comment = withoutPrefix(md.slice(start, end), prefix);
    // a table writes `\|` for a `|` of its cell
    if (!fence && /^\s*\|/.test(md.slice(lineStart, start))) comment = comment.replace(/\\\|/g, '|');
    if (!saysSomething(comment)) return;
    const quote = /^(?:[ \t]*>)*/.exec(prefix)![0];
    // a later comment of the line that runs past its end takes the break along
    const past = owed && start < owed.at && end > owed.at;
    if (past) owe(end, quote);
    let before = upTo(start);
    // four spaces or more under a line of words go on with it (or are code): no block starts there
    const head = md.slice(lineStart, start);
    const apart = blank && /^[ \t>]*$/.test(head) && !/^ {4}/.test(head);
    const previous = md.slice(md.lastIndexOf('\n', lineStart - 2) + 1, lineStart);
    if (apart && lineStart && previous.replace(/[ \t>\n]/g, '')) {
      const at = before.length - (start - lineStart);
      before = `${before.slice(0, at)}${quote}\n${before.slice(at)}`;
    }
    out += before + hidden(found.push(comment) - 1);
    done = end;
    if (apart) owe(end, quote);
  };
  /**
   * Whether the comment over several lines at `start` stands inside one paragraph, as words in a code span do. One
   * that does not is left alone: held, it would pull a heading or a list item into the paragraph.
   */
  const withinParagraph = (start: number, comment: string) => {
    const head = md.slice(md.lastIndexOf('\n', start - 1) + 1, start);
    const prefix = PREFIX.exec(head)![0];
    // a comment that starts its line is a block of its own
    if (prefix.length === head.length) return false;
    const quoted = new RegExp(`^(?:[ \\t]*>){0,${(prefix.match(/>/g) ?? []).length}}`);
    const later = comment.split('\n').slice(1);
    const end = lineEnd(start + comment.length);
    const next = md.slice(end + 1, lineEnd(end + 1));
    return !later.some((line) => STARTS_BLOCK.test(line.replace(quoted, ''))) && !TABLE_RULE.test(next);
  };
  // where the last comment can end: a `<!--` after it is open, known without reading to the end for each
  const lastClose = md.lastIndexOf('-->');
  /**
   * Holds the comments in what is passed over as code, over several lines too. Real code gets them back as they
   * stand; and what was taken for code wrongly loses nothing.
   */
  const passOver = (from: number, to: number) => {
    for (const m of closedPart(md.slice(from, to)).matchAll(COMMENT)) {
      const start = from + m.index;
      if (m[0].includes('\n') && !withinParagraph(start, m[0])) continue;
      if (start >= done && !escaped(md, start)) take(start, start + m[0].length, false);
    }
  };
  let i = 0;
  while (i < md.length) {
    if (i === 0 || md[i - 1] === '\n') {
      const line = md.slice(i, lineEnd(i));
      const rest = line.slice(PREFIX.exec(line)![0].length);
      const run = FENCE.exec(rest)?.[1];
      if (fence) {
        if (run?.startsWith(fence) && rest.slice(run.length).trim() === '') fence = '';
        passOver(i, i + line.length);
        i += line.length + 1;
        continue;
      }
      if (run) {
        fence = run;
        passOver(i, i + line.length);
        i += line.length + 1;
        continue;
      }
      if (rest.startsWith('<!--')) {
        const start = i + line.length - rest.length;
        const close = start + 4 > lastClose ? -1 : md.indexOf('-->', start + 4);
        if (close >= 0) {
          take(start, close + 3, true);
          i = close + 3;
          continue;
        }
      }
    }
    if (md[i] === '\\') {
      i += md[i + 1] === '\n' ? 1 : 2;
      continue;
    }
    if (md[i] === '`') {
      // a code span ends at the next run of as many backticks in the same paragraph
      const ticks = /^`+/.exec(md.slice(i, lineEnd(i)))![0].length;
      const after = md.slice(i + ticks).split(/\n[ \t>]*\n/)[0];
      const close = new RegExp(`(?<!\`)\`{${ticks}}(?!\`)`).exec(after);
      let end = i + (close ? ticks + close.index + ticks : ticks);
      // a comment that starts a line is a block and ends the paragraph: these backticks have no pair across it
      if (/\n(?:[ \t]*>)*[ \t]{0,3}<!--/.test(md.slice(i, end))) end = i + ticks;
      passOver(i, end);
      i = end;
      continue;
    }
    if (md.startsWith('<!--', i) && i + 4 <= lastClose) {
      const close = md.indexOf('-->', i + 4);
      // one comment does not reach over a line that starts another: that line is a block of its own
      if (close >= 0 && !/\n[ \t>]*\n|\n(?:[ \t]*>)*[ \t]{0,3}<!--/.test(md.slice(i, close))) {
        take(i, close + 3, false);
        i = close + 3;
        continue;
      }
    }
    i++;
  }
  const back = (value: unknown, code = false): unknown => {
    // a code span reads its line breaks as spaces, so a comment that is code does too
    if (typeof value === 'string')
      return value
        .split(OPEN)
        .join('<!--')
        .replace(HIDDEN, (all, n) => (code ? found[Number(n)]?.replace(/\n/g, ' ') : found[Number(n)]) ?? all);
    if (Array.isArray(value)) return value.map((v) => back(v, code));
    if (!value || typeof value !== 'object') return value;
    const inCode = !!(value as JSONContent).marks?.some((m) => m.type === 'code');
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, back(v, inCode)]));
  };
  const read = out + upTo(md.length);
  const given = hideOpen(read);
  const changed = () => found.length > 0 || given !== read;
  return { md: given, restore: (doc) => (changed() ? (back(doc) as JSONContent) : doc) };
}

/** The start of a task's line: quote marks, indentation, a bullet and its box. */
const TASK = /^(?:[ \t]*>)*[ \t]*[-*+][ \t]+\[[ xX]\][ \t]+/;

/** Whether a comment is opened on `line` and not closed on it, outside a code span. */
function opensOutsideCode(line: string): boolean {
  if (!opensComment(line)) return false;
  const at = line.lastIndexOf('<!--');
  return (line.slice(0, at).split('`').length - 1) % 2 === 0 && !escaped(line, at);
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
  for (let i = 0; i < lines.length; i += 1) {
    const rest = lines[i].slice(PREFIX.exec(lines[i])![0].length);
    const run = FENCE.exec(rest)?.[1];
    if (fence) {
      if (run?.startsWith(fence) && rest.slice(run.length).trim() === '') fence = '';
      out.push(lines[i]);
      continue;
    }
    if (run) fence = run;
    const head = TASK.exec(lines[i])?.[0];
    const whole = head && opensOutsideCode(lines[i]) ? closedLater(lines, i, head) : null;
    if (!whole) {
      out.push(lines[i]);
      continue;
    }
    const at = lines[i].lastIndexOf('<!--');
    const comment = withoutPrefix([lines[i].slice(at), ...whole.between, whole.last].join('\n'), head!);
    out.push(`${lines[i].slice(0, at)}${hidden(found.push(comment) - 1)}${whole.tail}`);
    i = whole.end;
  }
  return {
    md: out.join('\n'),
    comment: (text, mark) =>
      text.replace(HIDDEN, (all, n: string) => (found[Number(n)] ? mark + found[Number(n)] : all)),
  };
}

/** Where the comment left open on line `i` closes, if it does before its paragraph ends. */
function closedLater(lines: string[], i: number, head: string) {
  const quoted = new RegExp(`^(?:[ \\t]*>){0,${(head.match(/>/g) ?? []).length}}`);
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
const GOES_ON = /^[ \t]*(?:-->|(?!\d{1,9}[.)](?:[ \t]|$))[\p{L}\p{N}])/u;

const opensComment = (text: string) => {
  const at = text.lastIndexOf('<!--');
  return at >= 0 && text.indexOf('-->', at + 4) < 0;
};

/**
 * A comment typed over in the editor has a hard break where it had a new line. Makes one text of it again, so
 * that it is held as a comment. Left as it is when a later line would start a block of its own.
 */
function joinSplitComments(content: JSONContent[]): JSONContent[] {
  const out: JSONContent[] = [];
  // nothing is gathered past the last `-->`, so many lines that open a comment cost one pass each
  const closing = content.reduce((last, node, at) => (node.text?.includes('-->') ? at : last), -1);
  for (let i = 0; i < content.length; i++) {
    const first = content[i];
    const marks = JSON.stringify(first.marks ?? []);
    let joined = first.marks?.some((m) => m.type === 'code') ? '' : (first.text ?? '');
    let end = i;
    while (end < closing && opensComment(joined)) {
      const [br, next] = [content[end + 1], content[end + 2]];
      if (br?.type !== 'hardBreak' || next?.text === undefined) break;
      if (JSON.stringify(next.marks ?? []) !== marks || !GOES_ON.test(next.text)) break;
      joined += `\n${next.text}`;
      end += 2;
    }
    if (end > i && !opensComment(joined)) {
      out.push({ ...first, text: joined });
      i = end;
    } else out.push(first);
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
      const text =
        closed.replace(COMMENT, (c) =>
          // in a table a `|` of a cell is written `\|`
          saysSomething(c) ? hidden(found.push(inCell ? c.split('|').join('\\|') : c) - 1) : c,
        ) + node.text.slice(closed.length);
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

/** The quote marks and list marker a line starts with; the quote marks alone for a line without a marker. */
const itemStart = (line: string) => {
  const [, quotes, marker] = /^((?:[ \t]*>[ \t]?)*)([ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+)?/.exec(line)!;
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
