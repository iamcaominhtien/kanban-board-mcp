/** What triage reads out of an idea's text to choose how to draw it. */

/** An empty paragraph on its own line, a callout's kind, or the fence of a formula block. */
const FORMATTED_LINE = /^(?:&nbsp;\s*$|> \[!\w+\]|\$\$)/m;
/** A formula in a line: no space inside its dollars. One that leads into a word closes none: "$HOME/$USER". */
const FORMULA = /\$(?!\s)[^$\n]+(?<!\s)\$(?![\p{L}\d_])/u;
const TAG = /<(u|sup|sub|b|i|s|mark|span)(?: data-[^<>]*)?>/g;

/** Whether a comment stands on lines of its own, one or several: it starts a line and its end closes one. */
function hasCommentLines(text: string): boolean {
  let open = false;
  for (const line of text.split('\n')) {
    if (!open && !/^<!--(?:\s|$)/.test(line)) continue;
    open = !line.includes('-->');
    const end = line.trimEnd();
    // the closing sign ends the line, on its own or after a space
    if (!open && end.endsWith('-->') && (end.length === 3 || end[end.length - 4].trim() === '')) return true;
  }
  return false;
}

/** Whether the text has what a formatted page keeps: comment lines, tags, a callout's kind, a formula (kept.ts). */
export function isFormatted(text: string): boolean {
  if (FORMATTED_LINE.test(text) || FORMULA.test(text) || hasCommentLines(text)) return true;
  const names = new Map<string, number>();
  for (const m of text.matchAll(TAG)) if (!names.has(m[1])) names.set(m[1], m.index);
  return [...names].some(([name, at]) => text.lastIndexOf(`</${name}>`) > at);
}

const LINE_MARKS = /^(?:#{1,6} |[-*+] |\d+\. |> |```|\|.*\|$)/m;
const SPAN_MARKS = /\*\*[^*\n]+\*\*|`[^`\n]+`/;

/** Whether the text has a line or a span of markdown that a plain paragraph would show as typed. */
export const hasMarks = (text: string) => LINE_MARKS.test(text) || SPAN_MARKS.test(text);
