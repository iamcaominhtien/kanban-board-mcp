/**
 * The `[…]` of Markdown links, pictures and wiki links, found by one pass over the text. As a regular expression
 * (`\[[^\]]*\]`) the same search reads the rest of the text again from every bracket that is left open.
 */

/** A `[…]` and what follows it. */
export interface Bracketed {
  /** Where it starts, and where its tail ends. */
  start: number;
  end: number;
  /** The words between the brackets. */
  words: string;
  /** What the tail matched, with its groups. */
  tail: RegExpExecArray;
}

export interface BracketPattern {
  /** `[`, `![` or `[[`. */
  open: string;
  /** A character before `open` that belongs to the match when it is there (`!`, `@`). */
  lead?: string;
  /** What must stand right after the `]`. It must be sticky (flag `y`). */
  tail: RegExp;
  /** The words may not hold a line break. */
  oneLine?: boolean;
}

/**
 * Returns what `/lead?open([^\]]*)\]tail/g` would match in `text`: leftmost first, none overlapping.
 */
export function bracketed(text: string, { open, lead, tail, oneLine }: BracketPattern): Bracketed[] {
  const found: Bracketed[] = [];
  let from = 0;
  let at = text.indexOf(open, from);
  while (at >= 0) {
    const close = text.indexOf(']', at + open.length);
    if (close < 0) break;
    const lineEnd = oneLine ? text.lastIndexOf('\n', close) : -1;
    if (lineEnd >= at) {
      // a bracket after the line break may still close here
      at = text.indexOf(open, lineEnd + 1);
      continue;
    }
    tail.lastIndex = close + 1;
    const after = tail.exec(text);
    // every bracket before this `]` would be followed by the same tail
    from = close + 1;
    if (after) {
      // the character before is never one a match before this one ends with
      const start = lead && text[at - 1] === lead ? at - 1 : at;
      from = close + 1 + after[0].length;
      found.push({ start, end: from, words: text.slice(at + open.length, close), tail: after });
    }
    at = text.indexOf(open, from);
  }
  return found;
}

/** Puts the words of every match in the place of the whole of it: a link as its title. */
export function keepWords(text: string, pattern: BracketPattern): string {
  let out = '';
  let from = 0;
  for (const match of bracketed(text, pattern)) {
    out += text.slice(from, match.start) + match.words;
    from = match.end;
  }
  return out + text.slice(from);
}
