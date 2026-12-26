/**
 * What the two page cards need to show stored Markdown as words: the backslashes the editor stored are not shown, and a
 * picture is taken out whole even when its name holds brackets.
 */

/**
 * Apart from a code span, what stays as written (a `[[…]]` reference, whose `\|` in a table cell parts page from label),
 * or a backslash escape (CommonMark 2.4: a backslash before ASCII punctuation), or the `&amp;` that keeps a typed `&lt;`
 * from being read as `<`, or the entity a typed `<`, `>` or `"` can be stored as.
 */
const REFERENCE = /(\[\[(?:[^\n[\]]|\](?!\]))*\]\])/;
const ESCAPE = /\\([!-/:-@[-`{-~])/;
const AMPERSAND = /&amp;(?=(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|lt|gt|quot|amp);)(#)?/;
const ENTITY = /&(lt|gt|quot);/;
const ENTITY_SIGNS: Record<string, string> = { lt: '<', gt: '>', quot: '"' };
/** A run of backticks, which may open a code span, or one of the above. */
const CODE_OR_ESCAPE = new RegExp(
  ['`+', REFERENCE.source, ESCAPE.source, AMPERSAND.source, ENTITY.source].join('|'),
  'g',
);

/**
 * Where the code spans of a text end, in one pass. A run of backticks is closed by the next run that is as long, and
 * a part of a run that is longer than half of it by the next run that is at least as long as the part.
 * @returns Given where backticks are left of a run, the end of the span they open, or -1. Ask from left to right.
 */
function codeSpanEnds(text: string): (from: number, length: number) => number {
  const runs = [...text.matchAll(/`+/g)].map((m) => ({ start: m.index, length: m[0].length }));
  /** The longest run from each on. */
  const longest = new Array<number>(runs.length + 1).fill(0);
  for (let i = runs.length - 1; i >= 0; i -= 1) longest[i] = Math.max(longest[i + 1], runs[i].length);
  let at = 0;
  return (from, length) => {
    while (runs[at].start + runs[at].length <= from) at += 1;
    const later = longest[at + 1];
    if (!later) return -1;
    // the first backticks of a run too long to be closed stay as they are
    const ticks = Math.min(length, 2 * later - 1, later);
    let close = at + 1;
    while (runs[close].length < ticks) close += 1;
    return runs[close].start + ticks;
  };
}

/** `markdown` with each escaped character replaced by what `asHeld` gives for it, code spans and references kept. */
function holdEscapes(markdown: string, asHeld: (ch: string) => string): string {
  const spanEnd = codeSpanEnds(markdown);
  const next = new RegExp(CODE_OR_ESCAPE);
  let out = '';
  let done = 0;
  for (let m = next.exec(markdown); m; m = next.exec(markdown)) {
    const [all, , ch, hash, entity] = m;
    if (all.startsWith('`')) {
      const end = spanEnd(m.index, all.length);
      if (end >= 0) next.lastIndex = end;
    } else if (all.startsWith('&amp;')) {
      // the `#` of `&#65;` is held too, or a flattener would take it for a heading mark
      out += `${markdown.slice(done, m.index)}&${hash ? asHeld(hash) : ''}`;
      done = next.lastIndex;
    } else if (ch || entity) {
      out += markdown.slice(done, m.index) + asHeld(ch ?? ENTITY_SIGNS[entity]);
      done = next.lastIndex;
    }
  }
  return out + markdown.slice(done);
}

/**
 * The first place in the private use area that holds nothing of the text: where an escaped character waits while the
 * Markdown is flattened, so it is not read as a mark there. A character the person typed is never taken for one.
 */
function heldAt(text: string): number {
  const used = new Set<number>();
  for (const c of text.match(/[\ue000-\uf8ff]/g) ?? []) used.add(c.codePointAt(0)! >> 8);
  let page = 0xe0;
  while (used.has(page)) page += 1;
  return page << 8;
}

const PICTURE_NAME = /(?:\\.|\[(?:\\.|[^\\[\]])*\]|[^\\[\]])*/;
const PICTURE_ADDRESS = /(?:\\.|\([^()]*\)|[^\\()])*/;
/**
 * A picture, `![name](address)`: the name may hold escaped brackets or one pair inside, the address one pair of round
 * ones.
 */
export const PICTURE = new RegExp(String.raw`!\[${PICTURE_NAME.source}\]\(${PICTURE_ADDRESS.source}\)`, 'g');

/**
 * Flatten Markdown to words with its escapes read: `\=` shows `=`, `\*` a star that is not emphasis.
 * @param markdown - The stored text.
 * @param flatten - Takes the marks out of it.
 * @returns What `flatten` made, each escape as its character alone. Code spans keep their backslashes.
 */
export function withEscapesRead(markdown: string, flatten: (held: string) => string): string {
  const base = heldAt(markdown);
  const asHeld = (ch: string) => String.fromCodePoint(base + ch.codePointAt(0)!);
  return flatten(holdEscapes(markdown, asHeld)).replace(/[\ue000-\uf8ff]/g, (c) => {
    const at = c.codePointAt(0)! - base;
    return at >= 0x21 && at <= 0x7e ? String.fromCodePoint(at) : c;
  });
}
