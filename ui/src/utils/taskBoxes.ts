/**
 * The task boxes of a Markdown text, numbered as the read view draws them: ticking one, and putting one back to what
 * the server holds when the tick could not be saved.
 */
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { remarkOpenCommentStaysWords } from './docsMarkdown';

interface ParsedNode {
  type: string;
  checked?: boolean | null;
  position?: { start: { offset?: number } };
  children?: ParsedNode[];
}

/** Where each task of `markdown` starts, in the order the read view draws their boxes; null when that is not known. */
function taskStarts(markdown: string): number[] | null {
  const starts: number[] = [];
  let moved = false;
  const walk = (node: ParsedNode, inNote: boolean) => {
    if (node.type === 'listItem' && typeof node.checked === 'boolean') {
      // a footnote's text is drawn at the end of the page, so the boxes are no longer in the order of the text
      moved ||= inNote;
      starts.push(node.position?.start.offset ?? -1);
    }
    node.children?.forEach((child) => walk(child, inNote || node.type === 'footnoteDefinition'));
  };
  // the parser the read view uses: react-markdown is a plain function, run here for its tree alone
  ReactMarkdown({
    children: markdown,
    remarkPlugins: [remarkOpenCommentStaysWords, remarkGfm, remarkMath, () => (tree) => walk(tree, false)],
  });
  return moved ? null : starts;
}

/** Where the mark inside the box of task `at` sits, and whether it is ticked; null when that is not known. */
function markOf(markdown: string, at: number): { starts: number; inside: number; ticked: boolean } | null {
  const starts = taskStarts(markdown);
  const from = starts?.[at] ?? -1;
  if (!starts || from < 0) return null;
  const mark = /\[([ \t\r\nxX])\]/.exec(markdown.slice(from));
  if (!mark) return null;
  return { starts: starts.length, inside: from + mark.index + 1, ticked: /[xX]/.test(mark[1]) };
}

const marked = (markdown: string, inside: number, ticked: boolean) =>
  `${markdown.slice(0, inside)}${ticked ? 'x' : ' '}${markdown.slice(inside + 1)}`;

/**
 * `markdown` with the box of its task number `at` (0 the first) ticked or unticked. Unchanged unless the text holds
 * exactly `drawn` tasks: otherwise which one the pressed box stands for is not known.
 */
export function toggleTask(markdown: string, at: number, drawn: number): string {
  const box = markOf(markdown, at);
  return box?.starts === drawn ? marked(markdown, box.inside, !box.ticked) : markdown;
}

/**
 * What to show after the tick of box `at` was not saved: the box as the server has it, everything else as it is.
 * @param shown - The text on screen, with the tick.
 * @param saved - The text the server holds.
 * @param before - The text on screen before the tick: what the box goes back to when `saved` has other boxes.
 */
export function untick(shown: string, saved: string, before: string, at: number): string {
  const box = markOf(shown, at);
  if (!box) return shown;
  const server = markOf(saved, at);
  const truth = server?.starts === box.starts ? server : markOf(before, at);
  return truth ? marked(shown, box.inside, truth.ticked) : shown;
}
