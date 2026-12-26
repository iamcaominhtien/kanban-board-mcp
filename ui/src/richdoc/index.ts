/**
 * Rich Docs format 1 on the UI side (server/contract/richdoc/README.md): conversion between the page JSON and the
 * plain Markdown flavour, the plain-text projection, and block ids. Works without a mounted editor: the Markdown
 * side runs on one headless TipTap editor built with the Docs editor's own extensions, so it reads and writes
 * exactly what the editor does.
 */

import { Editor, type AnyExtension, type JSONContent } from '@tiptap/core';
import type { Schema } from '@tiptap/pm/model';
import { OrderedList } from '@tiptap/extension-list';
import { Markdown } from '@tiptap/markdown';
import { Marked, type marked } from 'marked';
import { buildExtensions } from '../components/docs/editor/extensions';
import { compactMarkdown } from '../components/docs/editor/compactMarkdown';
import { listFences } from './listFences';
import { fillEmptyQuotes } from './fitEditor';
import { holdCodeTabs } from './codeTabs';
import { hideComments, holdComments, openCommentStaysWords, tableHeadFirst } from './htmlComments';
import { lazyLineAfterQuotedList } from './quotedList';
import { setInFences } from '../components/docs/editor/extensions/CodeBlock';
import { cleanEditorMarkdown } from '../utils/docsMarkdown';
import { ensureBlockIds, randomBlockId, stripBlockIds, type BlockIdGenerator } from './ids';

export {
  BLOCK_ID_RE,
  carriesBlockId,
  ensureBlockIds,
  randomBlockId,
  seqIds,
  stripBlockIds,
  topLevelBlocks,
  type BlockIdGenerator,
} from './ids';
export { docToText } from './text';

/** Orders texts as the Rust writer does: by code unit, whatever the reader's language. */
export function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The format version of schema.json. */
export const FORMAT_VERSION = 1;

/** The order of marks on a text node in canonical JSON (schema.json `marks`). */
export const MARK_ORDER = [
  'bold',
  'italic',
  'strike',
  'code',
  'underline',
  'superscript',
  'subscript',
  'link',
  'highlight',
  'textStyle',
] as const;

let shared: Editor | null = null;
let former: Editor | null = null;

/** The headless editor the conversions run on (made on first use). */
function converter(): Editor {
  if (!shared || shared.isDestroyed) {
    shared = new Editor({ extensions: buildExtensions({ isTicket: () => true, onLink: () => {} }) });
  }
  return shared;
}

/** The same with numbered lists read by the editor's own rule, not by `marked`. */
function formerConverter(): Editor {
  if (!former || former.isDestroyed) {
    // a `marked` of its own: the tokenizers of an editor stay on the instance it was given
    const own = Markdown.configure({
      marked: new Marked(openCommentStaysWords, tableHeadFirst, lazyLineAfterQuotedList) as unknown as typeof marked,
      markedOptions: { gfm: true, breaks: false },
    });
    const usual: Record<string, AnyExtension> = { markdown: own, orderedList: OrderedList };
    const extensions = buildExtensions({ isTicket: () => true, onLink: () => {} });
    former = new Editor({ extensions: extensions.map((e) => usual[e.name] ?? e) });
  }
  return former;
}

/** What one reading keeps as words and the other reads as syntax: a fence and its language, a number, a box. */
const SYNTAX = /(?:`{3,}|~{3,})[\w+#.-]*|\b\d{1,9}[.)](?:\s|$)|\[[ xX]\]/g;

/** Every letter and digit of a page's words and links, sorted. */
function lettersOf(doc: JSONContent): string[] {
  const found: string[] = [];
  const walk = (value: unknown, key: string) => {
    if (typeof value === 'string') {
      if (key === 'text' || key === 'href') found.push(...(value.replace(SYNTAX, ' ').match(/[\p{L}\p{N}]/gu) ?? []));
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) walk(v, k);
    }
  };
  walk(doc, '');
  return found.sort(byCodeUnit);
}

/**
 * The safety net of reading numbered lists by `marked`: it drops text in some shapes, so that reading stands only
 * when it holds every letter and digit the editor's own reading holds. The Rust reader does the same.
 */
function holdsEveryWord(now: JSONContent, then: JSONContent): boolean {
  const left = lettersOf(now);
  let at = 0;
  return lettersOf(then).every((c) => {
    while (at < left.length && left[at] < c) at += 1;
    return left[at++] === c;
  });
}

/** The editor's own reading of a numbered list can leave an item that starts with a block, which cannot be saved. */
function startWithWords(node: JSONContent): JSONContent {
  const content = (node.content ?? []).map(startWithWords);
  if (node.type === 'listItem' && content[0]?.type !== 'paragraph') content.unshift({ type: 'paragraph' });
  return node.content || content.length ? { ...node, content } : node;
}

/** The ProseMirror schema of the Docs editor (for checks against schema.json). */
export function editorSchema(): Schema {
  return converter().schema;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function canonicalAttrs(
  attrs: Record<string, unknown> | undefined,
  spec: Record<string, { default?: unknown }> | undefined,
): Record<string, unknown> | undefined {
  if (!attrs) return undefined;
  const keys = Object.keys(attrs)
    // an attribute the schema does not have is one the editor would drop (an idea page's callout word is one)
    .filter((k) => attrs[k] !== undefined && (!spec || k in spec))
    .filter((k) => !(spec?.[k] && 'default' in spec[k] && same(attrs[k], spec[k].default)))
    .sort();
  return keys.length ? Object.fromEntries(keys.map((k) => [k, attrs[k]])) : undefined;
}

/**
 * The canonical form of a page JSON, which the fixtures hold and the server reproduces: attributes at their schema
 * default are left out (an empty `attrs` too), attribute keys are sorted, marks follow {@link MARK_ORDER}, and the
 * keys of a node come in the order `type`, `attrs`, `content`, `marks`, `text`. Pure.
 * @param doc - A TipTap JSON document (or node).
 */
export function canonicalDoc(doc: JSONContent): JSONContent {
  const schema = editorSchema();
  const markRank = (t: string) => {
    const i = (MARK_ORDER as readonly string[]).indexOf(t);
    return i < 0 ? MARK_ORDER.length : i;
  };
  const walk = (node: JSONContent): JSONContent => {
    const out: JSONContent = { type: node.type };
    const spec = node.type ? schema.nodes[node.type]?.spec.attrs : undefined;
    const attrs = canonicalAttrs(node.attrs, spec as never);
    if (attrs) out.attrs = attrs;
    if (node.content?.length) out.content = node.content.map(walk);
    if (node.marks?.length) {
      out.marks = [...node.marks]
        .sort((a, b) => markRank(a.type) - markRank(b.type))
        .map((m) => {
          const ma = canonicalAttrs(m.attrs, schema.marks[m.type]?.spec.attrs as never);
          return ma ? { type: m.type, attrs: ma } : { type: m.type };
        });
    }
    if (node.text !== undefined) out.text = node.text;
    return out;
  };
  return walk(doc);
}

/**
 * Read plain Markdown (the editor's flavour) into a page: what the Docs editor makes of it, in canonical form, with
 * a block id on every block.
 * @param md - Plain Markdown.
 * @param newId - Makes the block ids (random by default; `seqIds()` for fixtures).
 */
export function markdownToDoc(md: string, newId: BlockIdGenerator = randomBlockId): JSONContent {
  const tabs = holdCodeTabs(md);
  const comments = hideComments(tabs.md);
  const readBy = (ed: Editor, numbers: 'marked' | 'editor') => {
    const source = listFences(comments.md.split('\n'), undefined, numbers).join('\n');
    ed.commands.setContent(source, { contentType: 'markdown', emitUpdate: false });
    return ed.getJSON();
  };
  let read: JSONContent;
  if (/^[ \t>*+-]*\d+[.)]/m.test(md)) {
    // which reading stands is settled without the code of set-in fences, so that keeping it changes no page's choice
    setInFences.keep = false;
    setInFences.left = false;
    let former = false;
    try {
      read = readBy(converter(), 'marked');
      const then = readBy(formerConverter(), 'editor');
      former = !holdsEveryWord(read, then);
      if (former) read = then;
    } finally {
      setInFences.keep = true;
    }
    if (setInFences.left) read = former ? readBy(formerConverter(), 'editor') : readBy(converter(), 'marked');
    if (former) read = startWithWords(read);
  } else read = readBy(converter(), 'marked');
  return canonicalDoc(ensureBlockIds(stripBlockIds(fillEmptyQuotes(tabs.restore(comments.restore(read)))), newId));
}

/**
 * Write a page as plain Markdown, exactly as the Docs editor stores it today
 * (`compactMarkdown(cleanEditorMarkdown(getMarkdown()))`), without a final newline.
 * @param doc - A TipTap JSON document.
 */
export function docToMarkdown(doc: JSONContent): string {
  const ed = converter();
  const comments = holdComments(doc);
  ed.commands.setContent(comments.doc, { emitUpdate: false });
  return comments.restore(compactMarkdown(cleanEditorMarkdown(ed.getMarkdown())));
}
