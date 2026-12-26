/**
 * Pieces of the plain Markdown flavour (README.md) for the blocks format 1 adds: the one-line placeholder of an
 * embed, and the escaping the editor applies to text.
 */

import type { JSONContent } from '@tiptap/core';
import { cellText } from './text';

/** A value on one line: `[`, `]` and line breaks become spaces, runs of white space one space, trimmed. */
export function plainLine(value: string): string {
  return value
    .replace(/[[\]\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The placeholder line of a block plain Markdown cannot hold: `[embed: <kind> · <title>]`, or `[embed: <kind>]` when
 * the title is empty (after {@link plainLine}).
 * @param kind - `video`, `HTML embed`, `link` or `table with merged cells`.
 * @param title - The block's title (see the node for which attribute).
 */
export function embedLine(kind: string, title: string): string {
  const t = plainLine(title);
  return t ? `[embed: ${kind} · ${t}]` : `[embed: ${kind}]`;
}

/** Backslash-escape the characters the editor's serializer escapes in text (`\ ` * _ [ ] ~`). */
export function escapeMarkdownText(text: string): string {
  return text.replace(/([\\`*_[\]~])/g, '\\$1');
}

/** A web address written as plain text (kept as it is), or a `$`, or a `=` of a `==`. */
const SIGNS = /((?:https?:\/\/|www\.)[\p{L}\p{N}_-]\S*)|\$|=(?==)|(?<==)=/gu;

/** What surrounds a text the writer escapes. */
export interface TypedAround {
  /** The text is a link's label, where the reader makes no address of the words. */
  linked?: boolean;
  /** A `==` typed as words stands before a highlight, whose own `==` would pair with it. */
  beforeHighlight?: boolean;
}

/**
 * Keeps a typed `\$` or `\==` as text, and `==words==` that is no highlight. The writer escapes a backslash but leaves
 * the sign, so the reader would take it for the start of a formula or a highlight and the signs would be gone from the
 * page. In such a block every `$` or `==` is escaped: what a sign opens can reach over formatting and chips, and
 * escaping one alone can let another open. A web address written as words is left alone, as is any other block.
 * @param escaped - One text of the block, already escaped by the writer.
 * @param typed - The words of the whole block as they were typed, code left out.
 */
export function keepTypedSigns(escaped: string, typed: string, around: TypedAround = {}): string {
  const dollars = typed.includes(String.raw`\$`);
  const equals = typed.includes(String.raw`\==`) || /==[^=]+==/.test(typed) || around.beforeHighlight === true;
  if (!dollars && !equals) return escaped;
  const sign = (s: string) => {
    const escape = s === '$' ? dollars : equals;
    return escape ? `\\${s}` : s;
  };
  return escaped.replace(SIGNS, (found: string, address?: string) => {
    if (!address) return sign(found);
    return around.linked ? address.replace(/\$|=(?==)|(?<==)=/g, sign) : address;
  });
}

/**
 * Escapes each `=` of highlighted words: an unescaped one ends the highlight's rule, and the highlight would be lost on
 * the next read. A web address written as words is left alone. `escaped` is Markdown the writer already escaped.
 */
export function escapeHighlighted(escaped: string): string {
  return escaped.replace(/((?:https?:\/\/|www\.)\S*)|\\+=?|=/g, (found: string, address: string | undefined) => {
    // a `=` with an even number of backslashes before it, none too, gets one more
    if (address || !found.endsWith('=') || found.length % 2 === 0) return found;
    return String.raw`${found.slice(0, -1)}\=`;
  });
}

/** Whether a table has a cell spanning more than one column or row. */
export function hasMergedCells(table: JSONContent): boolean {
  return (table.content ?? []).some((row) =>
    (row.content ?? []).some((c) => Number(c.attrs?.colspan ?? 1) > 1 || Number(c.attrs?.rowspan ?? 1) > 1),
  );
}

/** The title of a merged table's placeholder: its first row, cells joined by ` | ` as in the text projection. */
export function mergedCellsTitle(table: JSONContent): string {
  const first = table.content?.[0];
  return (first?.content ?? []).map(cellText).join(' | ');
}
