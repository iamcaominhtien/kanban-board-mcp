/**
 * Code blocks under list items, put where the list reader looks for them, before Markdown is read into a page.
 */

/** A line's quote marks, and what follows them. */
const QUOTED = /^((?: {0,3}>[ \t]?)*)([\s\S]*)$/;
/** A list item's marker, the spaces after it and its task box. */
const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])( +|$)(\[[ xX]\] +)?/;
const OPENER = /^(`{3,}(?=[^`]*$)|~{3,})/;
/** A fence that is safe to move under its box: at most one word after it, so that it is not words about code. */
const BOX_OPENER = /^(`{3,}|~{3,})[\w#+.-]* *$/;
// white space is these three alone, as on the server: `trim` would disagree with it on U+FEFF and U+0085
const trimStart = (text: string) => text.replace(/^[ \t\r]+/, '');
const trimBoth = (text: string) => trimStart(text).replace(/[ \t\r]+$/, '');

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
    const [, q, rest] = QUOTED.exec(lines[i])!;
    if (q.replace(/[^>]/g, '').length < depth) return -1;
    const end = trimBoth(rest);
    if (end.startsWith(fence) && end === fence[0].repeat(end.length)) return i;
  }
  return -1;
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
  numbers: 'marked' | 'editor' = 'marked',
  openComment: 'words' | 'comment' = 'words',
): string[] {
  const out: string[] = [];
  /** The columns of the open list items, for the page and for each quote inside it. */
  const stacks: number[][] = [[]];
  let comment = false;
  /** The column of a fence in an item that nothing closes: what is at or past it is code. */
  let openAt = -1;
  let lastClose = lines.length - 1;
  while (lastClose >= 0 && !lines[lastClose].includes('-->')) lastClose -= 1;
  for (let i = 0; i < lines.length; i += 1) {
    const [, q, rest] = QUOTED.exec(lines[i])!;
    const marks = q.replace(/[^>]/g, '');
    if (comment || !trimBoth(rest)) {
      if (comment) comment = !rest.includes('-->');
      out.push(lines[i]);
      continue;
    }
    const marked = asWritten(i);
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
    const inList = columns.length > 0;
    const deepest = columns[columns.length - 1];
    if (indent < openAt) openAt = -1;
    const inCode = openAt >= 0;
    while (columns.length && indent < columns[columns.length - 1]) columns.pop();
    const base = columns[columns.length - 1] ?? 0;
    let words = trimStart(rest);
    let column = base;
    let item: RegExpExecArray | null = null;
    /** Where the marker of the item read last starts. */
    let start = indent;
    // `1. - a` opens two items on one line
    let next = indent - base < 4 && !/^([-*_])( *\1){2,} *$/.test(words) ? ITEM.exec(rest) : null;
    // a number alone on its line starts an item too (a bullet there is left as it was: it may underline a heading)
    // under a paragraph's line a marker with nothing after it starts no item: a fence below is the page's own
    const above = QUOTED.exec(lines[i - 1] ?? '')![2];
    const underText = !inList && !!trimBoth(above) && !ITEM.test(above);
    // a bullet alone on its line is an item when a fence under it is set in: that is how code under it is written
    const fenceBelow = !inCode && /^ {2,}(```|~~~)/.test(QUOTED.exec(lines[i + 1] ?? '')![2]);
    while (next && (next[3] || /[.)]$/.test(next[2]) || fenceBelow)) {
      if (underText && !trimBoth((next.input ?? '').slice(next[0].length))) break;
      if (item) start = column;
      item = next;
      words = (item.input ?? '').slice(item[0].length);
      // five or more spaces after a marker are one space and code
      column = start + item[2].length + (item[3].length && item[3].length < 5 ? item[3].length : 1);
      columns.push(column);
      next = item[3].length < 5 ? ITEM.exec(words) : null;
    }
    if (!item && words.startsWith('<!--') && !words.includes('-->'))
      comment = openComment === 'comment' || lastClose > i;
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
      // `marked` starts no item at `- ` or `1. ` and nothing else when a fence stands under it: the spaces go
      let bare = false;
      if (item && !trimBoth(words)) {
        const bullet = !inCode && /[-*+]$/.test(lines[i].trimEnd());
        let under = i + 1;
        while (bullet && under < lines.length && !trimBoth(QUOTED.exec(lines[under])![2])) under += 1;
        bare =
          (bullet || (numbers === 'marked' && /[.)]$/.test(lines[i].trimEnd()))) &&
          /^ {2,}(```|~~~)/.test(QUOTED.exec(lines[under] ?? '')![2]);
      }
      // `-` at or past the words above would underline them as a heading: `*` cannot
      const underlines = bare && deepest !== undefined && indent >= deepest && !!trimBoth(above);
      out.push(bare ? lines[i].trimEnd().replace(/-$/, underlines ? '*' : '-') : lines[i]);
      continue;
    }
    // under a box the block stands where the item's words would without the box
    if (boxed) column = start + item![2].length + 1;
    const end = closerOf(lines, i, marks, column, fence);
    if (end < 0) {
      out.push(lines[i]);
      // at the top, everything under an unclosed fence is code
      if (!columns.length) return [...out, ...lines.slice(i + 1)];
      openAt = column;
      continue;
    }
    const inside = lines.slice(i + 1, end).map((line) => QUOTED.exec(line)![2]);
    const least = Math.min(...inside.filter((body) => trimBoth(body)).map(indentOf));
    // under a box the closing fence says how far the code was set in, never past its least indented line
    const extra = boxed ? Math.min(indentOf(QUOTED.exec(lines[end])![2]), least) - column : item ? 0 : indent - column;
    const moved = (line: string) => {
      const [, m, body] = QUOTED.exec(line)!;
      if (!trimBoth(body) || extra <= 0) return line;
      return m + ' '.repeat(column) + outdent(outdent(body, column), extra);
    };
    if (boxed) out.push(`${q}${rest.slice(0, rest.length - words.length).trimEnd()} `, q + ' '.repeat(column) + words);
    else out.push(moved(lines[i]));
    out.push(...lines.slice(i + 1, end).map(moved));
    // the closing fence at the item's words: further in than three columns it would close nothing
    const [, endMarks, closing] = QUOTED.exec(lines[end])!;
    out.push(extra > 0 ? endMarks + ' '.repeat(column) + trimStart(closing) : lines[end]);
    i = end;
  }
  return out;
}
