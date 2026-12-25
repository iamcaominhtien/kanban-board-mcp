/**
 * HTML comments in the Docs Markdown: the editor's own reader drops them and its writer escapes them, so words somebody
 * wrote would be gone from a page made from Markdown. They are read as the text they are and written as they were.
 */

import type { JSONContent } from '@tiptap/core';

/** A whole comment. */
const COMMENT = /<!--[\s\S]*?-->/g;
/** Stands for the n-th comment while the Markdown is read: private-use characters, which no syntax claims. */
const HIDDEN = /\uE000(\d+)\uE001/g;

/** Whether a comment has words in it; an empty one only separates two lists. */
const saysSomething = (comment: string) => comment.slice(4, -3).trim() !== '';

/**
 * Takes the comments out of Markdown before it is read.
 * @param md - Plain Markdown.
 * @returns The Markdown with a placeholder for each comment, and what puts them back into the page read from it.
 */
export function hideComments(md: string): { md: string; restore: (doc: JSONContent) => JSONContent } {
  const found: string[] = [];
  const hidden = md.replace(COMMENT, (c) => (saysSomething(c) ? `\uE000${found.push(c) - 1}\uE001` : c));
  const back = (value: unknown): unknown => {
    if (typeof value === 'string') return value.replace(HIDDEN, (all, n) => found[Number(n)] ?? all);
    if (Array.isArray(value)) return value.map(back);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, back(v)]));
  };
  return { md: hidden, restore: (doc) => (found.length ? (back(doc) as JSONContent) : doc) };
}

/** Takes off one level of the escapes of a text: `\x` before punctuation, and the three entities. */
const unescaped = (s: string) =>
  s
    .replace(/\\([!-/:-@[-`{-~])/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/**
 * Writes the comments in written Markdown as somebody wrote them: `&lt;!-- … -->` becomes `<!-- … -->` again.
 * @param md - Markdown from the editor, after its entities were cleaned; code is left as it is.
 */
export function writeComments(md: string): string {
  if (!md.includes('&lt;!--')) return md;
  // where code is: fenced lines, and what stands between two backticks of one line
  const code: [number, number][] = [];
  let at = 0;
  let fenced = false;
  for (const line of md.split('\n')) {
    const fence = /^\s*(```|~~~)/.test(line);
    if (fence) fenced = !fenced;
    if (fence || fenced) code.push([at, at + line.length + 1]);
    else for (const m of line.matchAll(/`[^`]*`/g)) code.push([at + m.index, at + m.index + m[0].length]);
    at += line.length + 1;
  }
  return md.replace(/&lt;!--([\s\S]*?)--(?:>|&gt;)/g, (all, inner: string, start: number) => {
    const escapes = /\\*$/.exec(md.slice(0, start))![0].length;
    if (escapes % 2 || code.some(([a, b]) => start >= a && start < b)) return all;
    const comment = `<!--${unescaped(inner)}-->`;
    return saysSomething(comment) ? comment : all;
  });
}
