/**
 * Code blocks under list items, put where the list reader looks for them, before Markdown is read into a page.
 */

import { withoutEnd } from '../utils/trimChars';

/** One quote mark of those a line starts with. */
const QUOTE_MARK = / {0,3}>[ \t]?/y;
/** A list item's marker, the spaces after it and its task box. */
const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])( +|$)(\[[ xX]\] +)?/;
const OPENER = /^(`{3,}(?=[^`]*$)|~{3,})/;
/** A fence that is safe to move under its box: at most one word after it, so that it is not words about code. */
const BOX_OPENER = /^(`{3,}|~{3,})[\w#+.-]* *$/;
// white space is these three alone, as on the server: `trim` would disagree with it on U+FEFF and U+0085
const trimStart = (text: string) => text.replace(/^[ \t\r]+/, '');
const trimBoth = (text: string) => withoutEnd(trimStart(text), ' \t\r');

/** A line's quote marks, and what follows them. */
function splitQuoted(line: string): [quote: string, rest: string] {
  let at = 0;
  QUOTE_MARK.lastIndex = 0;
  while (QUOTE_MARK.test(line)) at = QUOTE_MARK.lastIndex;
  return [line.slice(0, at), line.slice(at)];
}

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
    const [q, rest] = splitQuoted(lines[i]);
    if (!trimBoth(rest)) continue;
    if (q.replace(/[^>]/g, '') !== quote || indentOf(rest) < column) break;
    const end = trimBoth(rest);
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
    const [q, rest] = splitQuoted(lines[i]);
    if (q.replace(/[^>]/g, '').length < depth) return -1;
    const end = trimBoth(rest);
    if (end.startsWith(fence) && end === fence[0].repeat(end.length)) return i;
  }
  return -1;
}

/** Whose rules read the result (see {@link listFences}). */
interface Readers {
  numbers: 'marked' | 'editor';
  openComment: 'words' | 'comment';
}

/** Where the walk over the lines stands. */
interface Walk extends Readers {
  lines: string[];
  out: string[];
  /** The columns of the open list items, for the page and for each quote inside it. */
  stacks: number[][];
  /** Inside a comment of several lines. */
  comment: boolean;
  /** The column of a fence in an item that nothing closes: what is at or past it is code. */
  openAt: number;
  /** The last line that may end a comment. */
  lastClose: number;
}

/** The list items that open on a line. */
interface Opened {
  /** The last of them, or null when none does. */
  item: RegExpExecArray | null;
  /** The words after it. */
  words: string;
  /** The column those words start at, and the column of its marker. */
  column: number;
  start: number;
}

/** A line, with what the lines and the lists around it say about it. */
interface Line {
  at: number;
  quote: string;
  rest: string;
  /** How many quotes it stands in. */
  depth: number;
  indent: number;
  /** The columns of the list items it stands in, its own too once they are read, and of the deepest around it. */
  columns: number[];
  base: number;
  /** Whether a list was open above it, and the column of its deepest item. */
  inList: boolean;
  deepest: number | undefined;
  /** Whether it is code under a fence that nothing closes. */
  inCode: boolean;
  /** What follows the quote marks of the line above. */
  above: string;
}

/** The item columns of the quote depth a line stands at; a line that leaves a quote or enters one ends lists. */
function columnsAt(stacks: number[][], depth: number, quote: string): number[] {
  if (depth >= stacks.length) {
    // a quote left of an item's words ends the item
    const outer = stacks[stacks.length - 1];
    while (stacks.length === 1 && outer.length && indentOf(quote) < outer[outer.length - 1]) outer.pop();
    while (stacks.length <= depth) stacks.push([]);
  } else stacks.length = depth + 1;
  return stacks[depth];
}

/** Line `at`, after it has closed the items it is not inside of. */
function lineAt(walk: Walk, at: number, quote: string, rest: string): Line {
  const depth = quote.replace(/[^>]/g, '').length;
  const columns = columnsAt(walk.stacks, depth, quote);
  const indent = indentOf(rest);
  const inList = columns.length > 0;
  const deepest = columns[columns.length - 1];
  if (indent < walk.openAt) walk.openAt = -1;
  const inCode = walk.openAt >= 0;
  while (columns.length && indent < columns[columns.length - 1]) columns.pop();
  const base = columns[columns.length - 1] ?? 0;
  const above = splitQuoted(walk.lines[at - 1] ?? '')[1];
  return { at, quote, rest, depth, indent, columns, base, inList, deepest, inCode, above };
}

/** The columns a list item's words are past its marker: five or more spaces after it are one space and code. */
const gapAfter = (spaces: string) => (spaces.length && spaces.length < 5 ? spaces.length : 1);

/** Whether the line above, and the one below, change what a marker alone on a line starts. */
function around(walk: Walk, line: Line): { underText: boolean; fenceBelow: boolean } {
  // under a paragraph's line a marker with nothing after it starts no item: a fence below is the page's own
  const underText = !line.inList && !!trimBoth(line.above) && !ITEM.test(line.above);
  // a bullet alone on its line is an item when a fence under it is set in: that is how code under it is written
  const fenceBelow = !line.inCode && /^ {2,}(```|~~~)/.test(splitQuoted(walk.lines[line.at + 1] ?? '')[1]);
  return { underText, fenceBelow };
}

/** Reads the markers that open items on a line, `1. - a` two of them, and adds their columns. */
function openItems(walk: Walk, line: Line): Opened {
  const { rest, indent, columns, base } = line;
  const opened: Opened = { item: null, words: trimStart(rest), column: base, start: indent };
  let next = indent - base < 4 && !/^([-*_])( *\1){2,} *$/.test(opened.words) ? ITEM.exec(rest) : null;
  // a number alone on its line starts an item too (a bullet there is left as it was: it may underline a heading)
  const { underText, fenceBelow } = around(walk, line);
  while (next && (next[3] || /[.)]$/.test(next[2]) || fenceBelow)) {
    if (underText && !trimBoth((next.input ?? '').slice(next[0].length))) break;
    if (opened.item) opened.start = opened.column;
    opened.item = next;
    opened.words = (next.input ?? '').slice(next[0].length);
    opened.column = opened.start + next[2].length + gapAfter(next[3]);
    columns.push(opened.column);
    next = next[3].length < 5 ? ITEM.exec(opened.words) : null;
  }
  return opened;
}

/** The last line of a fence in a quote on the line of an item: the block is the quote's, and stays as it is; or -1. */
function quoteExampleEnd(walk: Walk, line: Line, words: string): number {
  const [inner, quoted] = splitQuoted(words);
  const example = inner && OPENER.exec(quoted)?.[1];
  return example ? quotedCloser(walk.lines, line.at, line.depth + inner.replace(/[^>]/g, '').length, example) : -1;
}

/** A line that opens no code block, as it is written. */
function unfenced(walk: Walk, line: Line, opened: Opened): string {
  const text = walk.lines[line.at];
  // `marked` starts no item at `- ` or `1. ` and nothing else when a fence stands under it: the spaces go
  if (!opened.item || trimBoth(opened.words)) return text;
  const bullet = !line.inCode && /[-*+]$/.test(text.trimEnd());
  let under = line.at + 1;
  while (bullet && under < walk.lines.length && !trimBoth(splitQuoted(walk.lines[under])[1])) under += 1;
  const marker = bullet || (walk.numbers === 'marked' && /[.)]$/.test(text.trimEnd()));
  if (!marker || !/^ {2,}(```|~~~)/.test(splitQuoted(walk.lines[under] ?? '')[1])) return text;
  // `-` at or past the words above would underline them as a heading: `*` cannot
  const underlines = line.deepest !== undefined && line.indent >= line.deepest && !!trimBoth(line.above);
  return text.trimEnd().replace(/-$/, underlines ? '*' : '-');
}

/** Writes the code block that opens on a line and ends on line `end`, at the column of the item's words. */
function moveBlock(walk: Walk, line: Line, opened: Opened, boxed: boolean, column: number, end: number): void {
  const { lines, out } = walk;
  const inside = lines.slice(line.at + 1, end).map((text) => splitQuoted(text)[1]);
  const least = Math.min(...inside.filter((body) => trimBoth(body)).map(indentOf));
  // how far past `column` the code is set in, which it loses; under a box the closing fence says so, never past the
  // least indented line
  let extra = opened.item ? 0 : line.indent - column;
  if (boxed) extra = Math.min(indentOf(splitQuoted(lines[end])[1]), least) - column;
  const moved = (text: string) => {
    const [marks, body] = splitQuoted(text);
    if (!trimBoth(body) || extra <= 0) return text;
    return marks + ' '.repeat(column) + outdent(outdent(body, column), extra);
  };
  if (boxed) {
    const head = line.rest.slice(0, line.rest.length - opened.words.length).trimEnd();
    out.push(`${line.quote}${head} `, line.quote + ' '.repeat(column) + opened.words);
  } else out.push(moved(lines[line.at]));
  out.push(...lines.slice(line.at + 1, end).map(moved));
  // the closing fence at the item's words: further in than three columns it would close nothing
  const [endMarks, closing] = splitQuoted(lines[end]);
  out.push(extra > 0 ? endMarks + ' '.repeat(column) + trimStart(closing) : lines[end]);
}

/** Writes a line that is not blank and not in a comment, with its code block if it opens one; the next line to read. */
function readLine(walk: Walk, at: number, quote: string, rest: string): number {
  const { lines, out } = walk;
  const line = lineAt(walk, at, quote, rest);
  const opened = openItems(walk, line);
  const { item, words } = opened;
  if (!item && words.startsWith('<!--') && !words.includes('-->'))
    walk.comment = walk.openComment === 'comment' || walk.lastClose > at;
  const quoteEnd = quoteExampleEnd(walk, line, words);
  if (quoteEnd >= 0) {
    out.push(...lines.slice(at, quoteEnd + 1));
    return quoteEnd + 1;
  }
  const boxed = !!item?.[4] && BOX_OPENER.test(words);
  const fence = (item || line.indent - line.base < 4) && OPENER.exec(words)?.[1];
  if (!fence) {
    out.push(unfenced(walk, line, opened));
    return at + 1;
  }
  // under a box the block stands where the item's words would without the box
  const column = boxed ? opened.start + item![2].length + 1 : opened.column;
  const end = closerOf(lines, at, quote.replace(/[^>]/g, ''), column, fence);
  if (end >= 0) {
    moveBlock(walk, line, opened, boxed, column, end);
    return end + 1;
  }
  out.push(lines[at]);
  if (line.columns.length) {
    walk.openAt = column;
    return at + 1;
  }
  // at the top, everything under an unclosed fence is code
  for (let i = at + 1; i < lines.length; i += 1) out.push(lines[i]);
  return lines.length;
}

/**
 * The lines with every code block of a list item at the column of the item's words. The list reader drops a block
 * that is indented further, with its code, and takes a fence after a task box for words. The server does the same
 * (`kb-richdoc` `md/fences.rs`).
 * @param lines - The Markdown, line by line.
 * @param asWritten - The last line of a stretch that starts on a line and must stay byte for byte, or -1.
 * @param numbers - Whose rule reads the numbered lists.
 * @param openComment - What a comment that nothing closes is to the reader of the result: the page's reader takes it
 * for words, the ticket's for a comment that runs to the end.
 */
export function listFences(
  lines: string[],
  asWritten: (from: number) => number = () => -1,
  numbers: Readers['numbers'] = 'marked',
  openComment: Readers['openComment'] = 'words',
): string[] {
  let lastClose = lines.length - 1;
  while (lastClose >= 0 && !lines[lastClose].includes('-->')) lastClose -= 1;
  const walk: Walk = {
    lines,
    numbers,
    openComment,
    out: [],
    stacks: [[]],
    comment: false,
    openAt: -1,
    lastClose,
  };
  let at = 0;
  while (at < lines.length) {
    const [quote, rest] = splitQuoted(lines[at]);
    const marked = walk.comment || !trimBoth(rest) ? -1 : asWritten(at);
    if (walk.comment || !trimBoth(rest)) {
      if (walk.comment) walk.comment = !rest.includes('-->');
      walk.out.push(lines[at]);
      at += 1;
    } else if (marked >= 0) {
      walk.out.push(...lines.slice(at, marked + 1));
      at = marked + 1;
    } else at = readLine(walk, at, quote, rest);
  }
  return walk.out;
}
