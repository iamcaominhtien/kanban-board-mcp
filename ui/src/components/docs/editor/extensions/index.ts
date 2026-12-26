import { InputRule, type AnyExtension, type JSONContent } from '@tiptap/core';
import { Markdown, MarkdownManager } from '@tiptap/markdown';
import { marked } from 'marked';
import { openCommentStaysWords, tableHeadFirst } from '../../../../richdoc/htmlComments';
import { lazyLineAfterQuotedList } from '../../../../richdoc/quotedList';
import { escapeHighlighted, keepTypedSigns } from '../../../../richdoc/plain';
import StarterKit from '@tiptap/starter-kit';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import { Callout } from './Callout';
import { CommentHighlights } from './CommentHighlights';
import { SharedHighlights } from './SharedHighlights';
import { CodeBlock } from './CodeBlock';
import { ItemLineRules, NumberedItem, numbersByMarked } from './numbered';
import { TypedFences } from './typedFences';
import { Diagram } from './Diagram';
import { DocImage } from './DocImage';
import { DocRef } from './DocRef';
import { HeadingAnchors } from './HeadingAnchors';
import { MathBlock, MathInline } from './Math';
import { NeedsInput } from './NeedsInput';
import { Placeholder } from './Placeholder';
import { Shortcuts } from './Shortcuts';
import { Sketch } from './Sketch';
import { Canvas } from './Canvas';
import { TableMethods } from './TableMethods';
import { TicketRef } from './TicketRef';
import { BlockId } from '../../../../richdoc/blockId';
import {
  Column,
  Columns,
  FileCard,
  HtmlEmbed,
  LinkEmbed,
  PageCard,
  PullQuote,
  RichAttrs,
  RichHighlight,
  RichTable,
  Subscript,
  Superscript,
  TextStyle,
  TicketCard,
  Underline,
  Video,
  richLink,
  richParagraph,
} from '../../../../richdoc/extensions';

export interface ExtensionOptions {
  onCommentSelect?: (threadId: string) => void;
  isTicket: (key: string) => boolean;
  onLink: () => void;
}

/** Typing a complete `[[Page#Section|label]]` turns it into a reference chip. */
const DocRefInput = DocRef.extend({
  addInputRules() {
    const type = this.type;
    return [
      new InputRule({
        find: /\[\[([^\]|#\n]+?)(?:#([^\]|\n]+?))?(?:\|([^\]\n]+?))?\]\]$/,
        handler: ({ state, range, match }) => {
          const page = match[1].trim();
          if (/^[A-Z][A-Z0-9]{1,5}-\d+$/.test(page) && !match[2]) {
            state.tr.replaceWith(range.from, range.to, state.schema.nodes.ticketRef.create({ key: page }));
            return;
          }
          state.tr.replaceWith(
            range.from,
            range.to,
            type.create({ page, section: match[2]?.trim() || null, label: match[3]?.trim() || null }),
          );
        },
      }),
    ];
  },
});

/** HTML tags the page keeps as formatting when they appear in Markdown; any other tag stays as the text typed. */
const KEPT_HTML = new Set([
  'a',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'del',
  'strike',
  'sup',
  'sub',
  'code',
  'mark',
  'br',
]);
const TAG = /<\/?\s*([A-Za-z][\w-]*)/g;

// Format 1: HTML in Markdown whose tags are not all in KEPT_HTML is read as literal text, so `<title>` in a template
// or `<div>` in prose is never dropped (the HTML parser drops elements the schema does not know, text and all). The
// manager has no option for it, so its check for unknown HTML is widened once, for every editor.
const manager = MarkdownManager.prototype as unknown as { isUnrecognizedHtml: (html: string) => boolean };
manager.isUnrecognizedHtml = (html: string) => [...html.matchAll(TAG)].some((m) => !KEPT_HTML.has(m[1].toLowerCase()));

/** Whether `node` is written right against the `==` of a highlight ending in `=`: no sign of a mark between them. */
function touchesHighlight(before: JSONContent[], node: JSONContent): boolean {
  const marks = (n: JSONContent) => (n.marks ?? []).map((m) => m.type);
  const last = before[before.length - 1];
  if (!last || !marks(last).includes('highlight') || !last.text?.endsWith('=')) return false;
  const others = marks(last).filter((m) => m !== 'highlight');
  const mine = marks(node);
  // a mark opened inside the highlight closes and opens again as a tag, which stands between
  const earlier = before[before.length - 2];
  const reopened = !!earlier && marks(earlier).includes('highlight') && others.some((m) => !marks(earlier).includes(m));
  return !mine.length || (mine.join() === others.join() && !reopened);
}

// a typed `\$` or `\==` stays text: the manager escapes the backslash only, and has no option for the sign
type Encode = (text: string, node: JSONContent, parent?: JSONContent) => string;
const writer = MarkdownManager.prototype as unknown as { encodeTextForMarkdown: Encode };
const usualEncode = writer.encodeTextForMarkdown;
const isCode = (n: JSONContent) => n.type === 'codeBlock' || !!n.marks?.some((m) => m.type === 'code');
writer.encodeTextForMarkdown = function (this: unknown, text, node, parent) {
  const out = usualEncode.call(this, text, node, parent);
  if (isCode(node) || (parent && isCode(parent))) return out;
  const block = parent?.content ?? [node];
  const typed = block.map((n) => (isCode(n) ? ' ' : (n.text ?? ''))).join('');
  const has = (n: JSONContent, type: string) => !!n.marks?.some((m) => m.type === type);
  // the whole block is looked at for each of its texts, so only when it holds a `==` at all
  const beforeHighlight = () => {
    const last = block.map((n) => has(n, 'highlight')).lastIndexOf(true);
    const words = block.slice(0, Math.max(last, 0)).filter((n) => !isCode(n) && !has(n, 'highlight'));
    return words.some((n) => n.text?.includes('=='));
  };
  const around = { linked: has(node, 'link'), beforeHighlight: typed.includes('==') && beforeHighlight() };
  const kept = keepTypedSigns(out, typed, around);
  if (has(node, 'highlight')) return escapeHighlighted(kept);
  // behind a highlight that ends in `=`, a `=` of the words would be taken into it
  return touchesHighlight(block.slice(0, block.indexOf(node)), node) ? kept.replace(/^=/, String.raw`\=`) : kept;
};

// a mark inside the backticks of code is read as words of the code: `*`x`*` was saved as `` `*x*` ``. Code is opened
// innermost, and code whose other marks change midway is closed and opened again, or `*` landed inside it
type Opened = { type: string };
type Opener = { getMarksToOpenForSerialization: (...args: unknown[]) => Opened[] };
const opener = MarkdownManager.prototype as unknown as Opener;
const usualOpen = opener.getMarksToOpenForSerialization;
opener.getMarksToOpenForSerialization = function (this: unknown, ...args) {
  const open = usualOpen.apply(this, args);
  return [...open.filter((m) => m.type === 'code'), ...open.filter((m) => m.type !== 'code')];
};
const WRITTEN = new Set(['bold', 'italic', 'strike', 'highlight', 'link']);
const written = (n: JSONContent) => (n.marks ?? []).filter((m) => WRITTEN.has(m.type));
const hasCode = (n: JSONContent) => !!n.marks?.some((m) => m.type === 'code');
/** Puts `sign`, which the writer's output is rid of after, between two runs of code whose other marks differ. */
function cutCode(n: JSONContent, sign: string): JSONContent {
  if (!n.content) return n;
  const content: JSONContent[] = [];
  let last: JSONContent | undefined;
  for (const child of n.content) {
    if (last && hasCode(last) && hasCode(child)) {
      const a = written(last).map((m) => JSON.stringify(m));
      const b = written(child).map((m) => JSON.stringify(m));
      if (a.length !== b.length || a.some((m) => !b.includes(m))) {
        const marks = written(child).filter((m) => a.includes(JSON.stringify(m)));
        content.push({ type: 'text', text: sign, ...(marks.length && { marks }) });
      }
    }
    content.push(cutCode(child, sign));
    last = child;
  }
  return { ...n, content };
}
type Serialize = (content: JSONContent | JSONContent[]) => string;
const serializer = MarkdownManager.prototype as unknown as { serialize: Serialize };
const usualSerialize = serializer.serialize;
serializer.serialize = function (this: unknown, content) {
  // a private-use character the page does not hold
  const held = JSON.stringify(content);
  let code = 0xe0c0;
  while (held.includes(String.fromCodePoint(code))) code += 1;
  const sign = String.fromCodePoint(code);
  const cut = Array.isArray(content) ? content.map((n) => cutCode(n, sign)) : cutCode(content, sign);
  return usualSerialize.call(this, cut).split(sign).join('');
};

// the editors read Markdown with the shared `marked`, so this holds for a page read and for text pasted
marked.use(openCommentStaysWords, tableHeadFirst, lazyLineAfterQuotedList);

// TipTap's tokenizer splits all that follows into lines before it looks at the first one, at every paragraph: 80 KB
// of broken table lines took seconds for this alone. It reads a list only from a first line with a box, so that is asked
const tasks = TaskList.config.markdownTokenizer!;
const BOX = /[-+*]\s+\[[ xX]\]/y;
const QuickTaskList = TaskList.extend({
  markdownTokenizer: {
    ...tasks,
    tokenize(src, tokens, lexer) {
      BOX.lastIndex = Math.max(src.search(/\S/), 0);
      return BOX.test(src) ? tasks.tokenize.call(this, src, tokens, lexer) : undefined;
    },
  },
});

/** Assemble the Tiptap extensions for the Docs editor. */
export function buildExtensions(opts: ExtensionOptions): AnyExtension[] {
  return [
    StarterKit.configure({
      codeBlock: false,
      underline: false,
      // numbered lists and their tasks: numbered.ts
      orderedList: false,
      listItem: false,
      // the link comes from richLink: the same extension, storing only href and title (schema.json)
      link: false,
      // richParagraph: the same node, which also reads a linked picture
      paragraph: false,
    }),
    richParagraph(),
    richLink({
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
    }),
    Markdown.configure({ markedOptions: { gfm: true, breaks: false } }),
    // `==text==` in the Markdown whatever its colour (format 1 `color`), a <mark> on screen, Mod-Shift-H (the reading
    // view renders the same, remarkDocs)
    RichHighlight,
    Underline,
    Superscript,
    Subscript,
    TextStyle,
    QuickTaskList,
    TaskItem.configure({ nested: true }),
    numbersByMarked(),
    NumberedItem,
    ItemLineRules,
    TypedFences,
    // the table itself is RichTable: a table with merged cells is a placeholder line in plain Markdown
    RichTable.configure({ resizable: false }),
    TableKit.configure({ table: false }),
    CodeBlock,
    DocImage,
    Diagram,
    Sketch,
    Canvas,
    Callout,
    PullQuote,
    Columns,
    Column,
    Video,
    HtmlEmbed,
    FileCard,
    LinkEmbed,
    PageCard,
    TicketCard,
    DocRefInput,
    MathInline,
    MathBlock,
    TicketRef.configure({ isTicket: opts.isTicket }),
    HeadingAnchors,
    CommentHighlights.configure({ onSelect: (id) => opts.onCommentSelect?.(id) }),
    // the readers' shared highlights, as dotted lines while the page is edited (K 101)
    SharedHighlights,
    TableMethods,
    Placeholder,
    NeedsInput,
    Shortcuts.configure({ onLink: opts.onLink }),
    // format 1: the rich attributes of the existing blocks, and a unique blockId on every block
    RichAttrs,
    BlockId,
  ];
}
