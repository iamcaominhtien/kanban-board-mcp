/**
 * Where the `[[Page]]`, `[[Page#Section]]` and `[[Page|label]]` references of a line stand. No part holds a `]`, a page
 * no `#` or `|`, a section no `|`, and no part that is there is empty. Read in one pass: a regular expression for this
 * tries every `[[` to the end of the line.
 */

/** Where `pattern` next matches in `part` from a place on, or the end of `part`. Ask from left to right. */
function nextIn(part: string, pattern: RegExp): (from: number) => number {
  let found = -1;
  return (from) => {
    if (found < from) {
      pattern.lastIndex = from;
      found = pattern.exec(part)?.index ?? part.length;
    }
    return found;
  };
}

/** Where the first reference of `part` starts, or -1. `part` holds no `]` and stands right before a `]]`. */
function refStart(part: string): number {
  const nextMark = nextIn(part, /[#|]/g);
  const nextPipe = nextIn(part, /\|/g);
  for (let at = part.indexOf('[['); at >= 0; at = part.indexOf('[[', at + 1)) {
    const page = at + 2;
    const mark = nextMark(page); // where the page ends
    if (mark === page || page >= part.length) continue;
    if (part[mark] === '#') {
      const pipe = nextPipe(mark + 1);
      // a section, and a label when there is a `|`
      if (pipe > mark + 1 && pipe !== part.length - 1) return at;
    } else if (mark !== part.length - 1) return at; // nothing more, or `|label`
  }
  return -1;
}

/**
 * Replaces each reference of `text`.
 * @param write - Gets the reference with its brackets and returns what takes its place.
 */
export function replaceRefs(text: string, write: (ref: string) => string): string {
  let out = '';
  let done = 0;
  let from = 0; // where the words that may hold the next reference start: after the last `]`
  for (let close = text.indexOf(']'); close >= 0; close = text.indexOf(']', close + 1)) {
    if (close < from) continue;
    const start = text[close + 1] === ']' ? refStart(text.slice(from, close)) : -1;
    if (start >= 0) {
      out += text.slice(done, from + start) + write(text.slice(from + start, close + 2));
      done = close + 2;
    }
    from = start >= 0 ? done : close + 1;
  }
  return out + text.slice(done);
}
