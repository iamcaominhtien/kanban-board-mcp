/**
 * What the two page cards need to show stored Markdown as words: the backslashes the editor stored are not shown, and a
 * picture is taken out whole even when its name holds brackets.
 */

/**
 * What stays as written (a code span; a `[[…]]` reference, whose `\|` in a table cell parts page from label), or a
 * backslash escape (CommonMark 2.4: a backslash before ASCII punctuation), or the `&amp;` that keeps a typed `&lt;`
 * from being read as `<`, or the entity a typed `<`, `>` or `"` can be stored as.
 */
const CODE_OR_ESCAPE =
  /(`+)(?:(?!\1)[\s\S])+?\1|(\[\[(?:[^\n[\]]|\](?!\]))*\]\])|\\([!-/:-@[-`{-~])|&amp;(?=(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|lt|gt|quot|amp);)(#)?|&(lt|gt|quot);/g;

/**
 * The first place in the private use area that holds nothing of the text: where an escaped character waits while the
 * Markdown is flattened, so it is not read as a mark there. A character the person typed is never taken for one.
 */
function heldAt(text: string): number {
  const used = new Set<number>();
  for (const c of text.match(/[\ue000-\uf8ff]/g) ?? []) used.add(c.charCodeAt(0) >> 8);
  let page = 0xe0;
  while (used.has(page)) page += 1;
  return page << 8;
}

/**
 * A picture, `![name](address)`: the name may hold escaped brackets or one pair inside, the address one pair of round
 * ones.
 */
export const PICTURE = /!\[(?:\\.|\[(?:\\.|[^\\[\]])*\]|[^\\[\]])*\]\((?:\\.|\([^()]*\)|[^\\()])*\)/g;

/**
 * Flatten Markdown to words with its escapes read: `\=` shows `=`, `\*` a star that is not emphasis.
 * @param markdown - The stored text.
 * @param flatten - Takes the marks out of it.
 * @returns What `flatten` made, each escape as its character alone. Code spans keep their backslashes.
 */
export function withEscapesRead(markdown: string, flatten: (held: string) => string): string {
  const base = heldAt(markdown);
  const asHeld = (ch: string) => String.fromCharCode(base + ch.charCodeAt(0));
  const held = markdown.replace(
    CODE_OR_ESCAPE,
    (all, _ticks, _kept, ch: string | undefined, hash?: string, entity?: string) => {
      // the `#` of `&#65;` is held too, or a flattener would take it for a heading mark
      if (all.startsWith('&amp;')) return hash ? `&${asHeld(hash)}` : '&';
      if (entity) return asHeld(entity === 'lt' ? '<' : entity === 'gt' ? '>' : '"');
      return ch ? asHeld(ch) : all;
    },
  );
  return flatten(held).replace(/[\ue000-\uf8ff]/g, (c) => {
    const at = c.charCodeAt(0) - base;
    return at >= 0x21 && at <= 0x7e ? String.fromCharCode(at) : c;
  });
}
