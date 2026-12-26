/**
 * Where the `[[Page]]`, `[[Page#Section]]` and `[[Page|label]]` references of a line stand. No part holds a `]`, a page
 * no `#` or `|`, a section no `|`, and no part that is there is empty. Read in one pass: a regular expression for this
 * tries every `[[` to the end of the line.
 */

/** Where the first reference of `part` starts, or -1. `part` holds no `]` and stands right before a `]]`. */
function refStart(part: string): number {
  const marks = /[#|]/g;
  let mark = -1; // the first `#` or `|` from where the page starts; the end of `part` when there is none
  let pipe = -1; // and the first `|` after that
  for (let at = part.indexOf('[['); at >= 0; at = part.indexOf('[[', at + 1)) {
    const page = at + 2;
    if (mark < page) {
      marks.lastIndex = page;
      mark = marks.exec(part)?.index ?? part.length;
    }
    if (mark === page || page >= part.length) continue;
    if (mark === part.length) return at;
    if (part[mark] === '|') {
      if (mark + 1 < part.length) return at;
      continue;
    }
    if (pipe <= mark) {
      const found = part.indexOf('|', mark + 1);
      pipe = found < 0 ? part.length : found;
    }
    // a section, and a label when there is a `|`
    if (pipe > mark + 1 && pipe !== part.length - 1) return at;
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
