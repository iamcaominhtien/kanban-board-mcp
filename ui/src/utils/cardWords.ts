/**
 * What the two page cards need to show stored Markdown as words: the backslashes the editor stored are not shown, and a
 * picture is taken out whole even when its name holds brackets.
 */

/** A code span (kept as it is) or a backslash escape (CommonMark 2.4: a backslash before ASCII punctuation). */
const CODE_OR_ESCAPE = /(`+)(?:(?!\1)[\s\S])+?\1|\\([!-/:-@[-`{-~])/g;

/** Where an escaped character waits while the Markdown is flattened, so it is not read as a mark there. */
const HELD = 0xe000;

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
  const held = markdown.replace(CODE_OR_ESCAPE, (all, ticks: string | undefined, ch: string) =>
    ticks ? all : String.fromCharCode(HELD + ch.charCodeAt(0)),
  );
  return flatten(held).replace(/[\ue021-\ue07e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - HELD));
}
