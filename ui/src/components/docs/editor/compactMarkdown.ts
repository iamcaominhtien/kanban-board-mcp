/**
 * Compact GFM for the stored page (docs ED-4). The editor's serializer pads every table cell to its column width and
 * can leave two blank lines before a heading; stored as is, an untouched table shows as changed lines in history and
 * diffs each time its widest cell changes. This writes tables with one space around each cell (`| GET | /tickets |`)
 * and collapses runs of blank lines to one. Fenced code is left as it is.
 */

// a fence closes on its own character, as many or more, and nothing after: ``` inside ```` is code
const FENCE = /^\s*(`{3,}(?=[^`]*$)|~{3,})/;
const CLOSE = /^\s*(`{3,}|~{3,})\s*$/;
// the closing pipe of a row is not an escaped one: `\|` at the end of a line is a typed sign
const ROW = /^\s*\|(?:.*[^\\])?\|\s*$/;
const DELIM_CELL = /^:?-+:?$/;
const ITEM_ROW = /^\s*(?:[-*+]|\d{1,9}[.)])\s+(\|.*)$/;

/** Cells of a table row: split on `|` that is not escaped (`\|`), as GFM does. */
function cells(line: string): string[] {
  const inner = line.trim().slice(1, -1);
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (ch === '\\' && i + 1 < inner.length) {
      cur += ch + inner[i + 1];
      i += 1;
    } else if (ch === '|') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

function compactRow(cs: string[], delim: boolean): string {
  const parts = delim ? cs.map((c) => `${c.startsWith(':') ? ':' : ''}---${c.endsWith(':') ? ':' : ''}`) : cs;
  return `| ${parts.join(' | ')} |`;
}

/** A line outside fences that is not blank: how it is stored, and what it leaves in `head` (see `compactMarkdown`). */
function rowOrWords(line: string, before: number): { text: string; head: number } {
  // the indent stays: it is what keeps a table inside its list item
  if (!ROW.test(line) || /^\s{4,}/.test(line)) {
    // a table may open on the line of a list marker: its head is counted, and the line left as it is
    const opened = ITEM_ROW.exec(line)?.[1];
    return { text: line, head: opened && ROW.test(opened) ? cells(opened).length : 0 };
  }
  const cs = cells(line);
  const delim = before === cs.length && cs.every((c) => DELIM_CELL.test(c));
  return { text: /^\s*/.exec(line)![0] + compactRow(cs, delim), head: delim || before < 0 ? -1 : cs.length };
}

/**
 * @param md - Markdown from the editor (after `cleanEditorMarkdown`).
 * @returns The same document with compact tables and single blank lines.
 */
export function compactMarkdown(md: string): string {
  const out: string[] = [];
  let open = '';
  let blank = false;
  // the cells of a row that may head a table; -1 in a table's body; 0 elsewhere. Only the row under a head of as
  // many cells draws the rule: dashes in a cell or on a line of words stay as typed
  let head = 0;
  for (const line of md.split('\n')) {
    const before = head;
    head = 0;
    if (open) {
      if (CLOSE.exec(line)?.[1].startsWith(open)) {
        open = '';
        blank = false;
      }
      out.push(line);
      continue;
    }
    const fence = FENCE.exec(line)?.[1];
    if (fence) {
      open = fence;
      blank = false;
      out.push(line);
      continue;
    }
    if (line.trim() === '') {
      if (blank) continue;
      blank = true;
      out.push('');
      continue;
    }
    blank = false;
    const row = rowOrWords(line, before);
    head = row.head;
    out.push(row.text);
  }
  return out.join('\n');
}
