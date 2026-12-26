/**
 * The editor's table with the plain Markdown rule of format 1: a table with a merged cell (colspan or rowspan above
 * 1) has no GFM form, so it is written as one placeholder line, `[embed: table with merged cells · <first row>]`.
 * Its node view is drawn again when the table's own attributes change (style, width…), so they reach the DOM.
 */

import type { JSONContent } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Table, TableView, preprocessTablePipes } from '@tiptap/extension-table';
import { Lexer } from 'marked';
import { heldTail } from '../htmlComments';
import { embedLine, hasMergedCells, mergedCellsTitle } from '../plain';

/**
 * TipTap's table view keeps the attributes it was made with; a change of the table's attributes (a new style from
 * Table properties) makes ProseMirror draw a new view, so its `data-*` attributes follow.
 */
export class RichTableView extends TableView {
  private dots: HTMLDivElement | null = null;
  private scroller: HTMLElement;
  private observer: ResizeObserver | null = null;

  constructor(...args: ConstructorParameters<typeof TableView>) {
    super(...args);
    // an outer box holds the scrolling wrapper, the scroll dots and the caption, so neither scrolls with the table
    this.scroller = this.dom;
    const outer = document.createElement('div');
    outer.className = 'dk-table-outer';
    outer.appendChild(this.scroller);
    this.dom = outer;
    const caption = (args[0] as PMNode).attrs.caption as unknown;
    if (typeof caption === 'string') {
      // the caption under the table (Table properties); edited in the panel, not in the page
      const el = document.createElement('div');
      el.className = 'dk-table-caption';
      el.contentEditable = 'false';
      el.textContent = caption || 'Caption';
      if (!caption) el.dataset.empty = 'true';
      outer.appendChild(el);
    }
    // a wide table scrolls sideways (Blocks board, F 33): dots under it say where in the table the view is
    this.dots = document.createElement('div');
    this.dots.className = 'dk-table-dots';
    this.dots.contentEditable = 'false';
    this.dots.setAttribute('aria-hidden', 'true');
    outer.insertBefore(this.dots, this.scroller.nextSibling);
    this.scroller.addEventListener('scroll', this.drawDots, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(this.drawDots);
      this.observer.observe(this.scroller);
      this.observer.observe(this.table);
    }
  }

  /** One dot per screenful of the table, the one in view green; none when the table fits. */
  private drawDots = () => {
    const dots = this.dots;
    if (!dots) return;
    const { scrollWidth, clientWidth, scrollLeft } = this.scroller;
    const pages =
      clientWidth > 0 && scrollWidth > clientWidth + 1 ? Math.min(6, Math.ceil(scrollWidth / clientWidth)) : 0;
    const at = pages > 1 ? Math.round((scrollLeft / (scrollWidth - clientWidth)) * (pages - 1)) : 0;
    this.scroller.toggleAttribute('data-scrolls', pages > 1);
    this.scroller.toggleAttribute('data-at-end', pages > 1 && scrollLeft >= scrollWidth - clientWidth - 1);
    if (dots.childElementCount !== pages)
      dots.replaceChildren(...Array.from({ length: pages }, () => document.createElement('span')));
    Array.from(dots.children).forEach((d, i) => d.classList.toggle('on', i === at));
  };

  destroy() {
    this.observer?.disconnect();
    this.scroller.removeEventListener('scroll', this.drawDots);
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type || JSON.stringify(node.attrs) !== JSON.stringify(this.node.attrs)) return false;
    return super.update(node);
  }
}

/**
 * TipTap's table tokenizer, with a `start` that cuts a paragraph only when a table begins right after its first
 * character (or its first held comment). TipTap's answers 0 for every line with a pipe over a rule, so when that line
 * was no table header its words were read one character at a time, each onto its own line.
 */
const tableTokenizer = Table.config.markdownTokenizer!;
const usualStart = tableTokenizer.start as (src: string) => number;
const lexBlocks = (src: string) => Lexer.lex(src, { gfm: true });
const usualTokenize = tableTokenizer.tokenize;
const lexedApart = { blockTokens: lexBlocks } as unknown as Parameters<typeof usualTokenize>[2];

/**
 * TipTap's table tokenizer reads a candidate with the page's own lexer, which loses the line when that is no table
 * after all (a line cut at `$$`, with a pipe in a code span). So it is asked apart first.
 */
const tokenize: typeof usualTokenize = function (this: ThisParameterType<typeof usualTokenize>, src, tokens, helper) {
  // TipTap's answers only for a delimiter row with a code span somewhere before the next blank line. Asked at every
  // paragraph it split all that follows into lines each time, so a long run of broken rows took minutes
  const [head, rule] = firstLines(src);
  const tick = src.indexOf('`');
  const blank = src.indexOf('\n\n');
  if (!rule?.includes('|') || tick < 0 || (blank >= 0 && tick > blank)) return undefined;
  // the header and the delimiter row alone say whether a table starts here. Asked with all that follows, a run of
  // broken rows with code spans was read again at every paragraph: 20 KB took 14 s
  if (lexBlocks(preprocessTablePipes(`${head}\n${rule}`))[0]?.type !== 'table') return undefined;
  return usualTokenize.call(this, src, [], lexedApart) ? usualTokenize.call(this, src, tokens, helper) : undefined;
};

/** The first two lines of `src`, without splitting what follows them. */
function firstLines(src: string): string[] {
  const end = src.indexOf('\n');
  if (end < 0) return [src];
  const next = src.indexOf('\n', end + 1);
  return [src.slice(0, end), src.slice(end + 1, next < 0 ? src.length : next)];
}

function tableStart(src: string): number {
  const at = heldTail(src);
  const [head, rule] = firstLines(src.slice(at));
  // never a cut TipTap would not make; and a table that starts in the middle of a line can only start at a pipe
  // after a single character only a row piped at both ends right there: with a space before the pipe the character
  // is a cell of its own (`A | Qty | Cost |`), and cutting it off drops the cells the shorter table has no room for
  const piped = at ? /^ {0,3}\|/.test(head) : head.startsWith('|') && head.trimEnd().endsWith('|');
  if (!piped || usualStart(firstLines(src).join('\n')) !== 0) return -1;
  const two = `${head}\n${rule}`;
  // marked's own rule, or the tokenizer's, which also takes pipes in code spans
  const begins = lexBlocks(two)[0]?.type === 'table' || !!usualTokenize.call(tableTokenizer, two, [], lexedApart);
  return begins ? at : -1;
}

/** A row of dashes with a pipe or a colon: under a line it may be a table's, never a rule or a heading underline. */
const RULE_CELL = String.raw`:?-+:?[ \t]*`;
const RULE_ROW = new RegExp(String.raw`^ {0,3}(?=.*[|:])(?:\|[ \t]*)?${RULE_CELL}(?:\|[ \t]*(?:${RULE_CELL})?)*$`);
/** A code span, an escaped character, or a pipe that would split a cell. */
const PIPE = /(`+)[^`]*\1|\\.|\|/g;

/** Whether `header` over `rule` is read as a table, from its start or from its second character (or held comment). */
function readsAsTable(header: string, rule: string): boolean {
  const two = `${header}\n${rule}`;
  if (lexBlocks(two)[0]?.type === 'table' || usualTokenize.call(tableTokenizer, two, [], lexedApart)) return true;
  return tableStart(two.slice(1)) >= 0;
}

/**
 * A paragraph's Markdown with `\|` in each line that the row of dashes under it would otherwise make a table header.
 * A typed `\|` is read as a plain `|`; written back without its backslash, `Cost\|tax` over `| - | - |` turned into
 * a table on the next read and lost the cells that table has no column for.
 */
export function keepPipeLines(md: string): string {
  if (!md.includes('|')) return md;
  const lines = md.split('\n');
  for (let i = 0; i + 1 < lines.length; i += 1) {
    if (lines[i].includes('|') && RULE_ROW.test(lines[i + 1]) && readsAsTable(lines[i], lines[i + 1])) {
      lines[i] = lines[i].replace(PIPE, (m) => (m === '|' ? String.raw`\|` : m));
    }
  }
  return lines.join('\n');
}

/** What can stand on one line with a picture: another picture, or a paragraph that has something in it. */
const sharesLine = (node: JSONContent) =>
  node.type === 'image' || (node.type === 'paragraph' && !!node.content?.length);

/** The inline nodes a picture block or a paragraph puts on a line. */
const inLine = (node: JSONContent): JSONContent[] => (node.type === 'image' ? [node] : (node.content ?? []));

/**
 * A cell's blocks with each picture back on the line of the text beside it. The editor has a picture as a block, so
 * `a ![p](u) b` is three blocks in it, and a cell writes a `<br>` between blocks. A `<br>` that was typed is a hard
 * break of the paragraph, and stays.
 */
function picturesInLine(blocks: JSONContent[]): JSONContent[] {
  const out: JSONContent[] = [];
  blocks.forEach((block, i) => {
    const before = blocks[i - 1];
    const picture = block.type === 'image' || before?.type === 'image';
    if (!before || !picture || !sharesLine(before) || !sharesLine(block)) {
      out.push(block);
      return;
    }
    const line = inLine(out.pop()!);
    const next = inLine(block);
    const broken = line[line.length - 1]?.type === 'hardBreak' || next[0]?.type === 'hardBreak';
    const space = broken ? [] : [{ type: 'text', text: ' ' }];
    out.push({ type: 'paragraph', content: [...line, ...space, ...next] });
  });
  return out;
}

/** The table as its Markdown writes it: see {@link picturesInLine}. */
function withPicturesInLine(table: JSONContent): JSONContent {
  const rows = table.content?.map((row) => ({
    ...row,
    content: row.content?.map((cell) => ({ ...cell, content: picturesInLine(cell.content ?? []) })),
  }));
  return { ...table, content: rows };
}

/** `Table` whose Markdown is a placeholder line when a cell is merged, GFM otherwise (as before). */
export const RichTable = Table.extend({
  markdownTokenizer: { ...tableTokenizer, start: tableStart, tokenize },
  addOptions() {
    return { ...(this.parent?.() ?? {}), View: RichTableView } as ReturnType<NonNullable<typeof this.parent>>;
  },
  renderMarkdown(node, h, ctx) {
    if (hasMergedCells(node)) return embedLine('table with merged cells', mergedCellsTitle(node));
    return this.parent?.(withPicturesInLine(node), h, ctx) ?? '';
  },
});
