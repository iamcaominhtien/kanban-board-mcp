/**
 * Tabs of fenced code, set aside while Markdown is read: the list reader makes spaces of them, which changes code
 * such as a Makefile. The Rust reader (`kb-richdoc`) does the same.
 */
import type { JSONContent } from '@tiptap/core';

/** Stands for a tab of code. */
const TAB = '\uE002';
/** What a line starts with before a fence: quote marks, indentation, a list marker and its task box. */
const PREFIX = /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\] )?)?/;
const FENCE = /^(`{3,}(?=[^`]*$)|~{3,})/;

/**
 * @param md - Plain Markdown.
 * @returns The Markdown with the tabs of its fenced code held (those of the indentation before a fence stay), and
 * what puts them back into the page read from it.
 */
export function holdCodeTabs(md: string): { md: string; restore: (doc: JSONContent) => JSONContent } {
  const same = { md, restore: (doc: JSONContent) => doc };
  if (!md.includes('\t') || md.includes(TAB)) return same;
  let fence = '';
  let indent = 0;
  const lines = md.split('\n').map((line) => {
    const rest = line.slice(PREFIX.exec(line)![0].length);
    const run = FENCE.exec(rest)?.[1];
    if (!fence) {
      if (run) {
        fence = run;
        indent = line.length - rest.length;
      }
      return line;
    }
    if (run?.startsWith(fence) && rest.slice(run.length).trim() === '') {
      fence = '';
      return line;
    }
    return line.slice(0, indent) + line.slice(indent).replace(/\t/g, TAB);
  });
  const back = (value: unknown): unknown => {
    if (typeof value === 'string') return value.replace(/\uE002/g, '\t');
    if (Array.isArray(value)) return value.map(back);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, back(v)]));
  };
  return { md: lines.join('\n'), restore: (doc) => back(doc) as JSONContent };
}
