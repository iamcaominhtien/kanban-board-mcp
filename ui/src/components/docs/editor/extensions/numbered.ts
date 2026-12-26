/**
 * Numbered lists. `marked` reads them, as it reads bulleted ones (the editor's own reader gives code under an item one
 * more space at every save, and loses code under a bullet inside it; it stays for letters and roman numbers, which
 * `marked` does not know). A numbered item can be a task (`1. [ ]`): the box is the item's `checked`.
 */

import { Extension, InputRule, type JSONContent, type MarkdownToken, type MarkdownTokenizer } from '@tiptap/core';
import { ListItem, OrderedList } from '@tiptap/extension-list';
import { TextSelection, type EditorState } from '@tiptap/pm/state';

type Item = MarkdownToken & { task?: boolean; checked?: boolean; numbered?: boolean };

/** A box with nothing after it, which `marked` does not take for a task. */
const BARE_BOX = /^\[([ xX])\][ \t]*\n?$/;

/** A numbered item as the list item reader takes it: whether it is a task, and no token for the box itself. */
function asNumbered(item: Item): Item {
  const tokens = (item.tokens ?? []).filter((t) => t.type !== 'checkbox');
  // the marker alone on its line: what is under it is the item's, and the line break before it is nothing
  if (tokens[0]?.type === 'space') tokens.shift();
  const [first, ...rest] = tokens;
  const words = first?.type === 'paragraph' || first?.type === 'text';
  if (item.task) {
    const lead = words ? { ...first, tokens: first.tokens?.filter((t) => t.type !== 'checkbox') } : first;
    return { ...item, numbered: true, tokens: lead ? [lead, ...rest] : [] };
  }
  const bare = words ? BARE_BOX.exec(first.raw ?? '') : null;
  if (!bare) return { ...item, numbered: true };
  const empty = { type: 'paragraph', raw: '', text: '', tokens: [] };
  return { ...item, task: true, checked: bare[1] !== ' ', numbered: true, tokens: [empty, ...rest] };
}

/** A `- ` left at the end of a line of markers alone is read as words when more lines follow: the space goes. */
function trimMarkerLines(out: string): string {
  const lines = out.split('\n');
  for (let i = 0; i < lines.length && /^[ \t]*-(?: +-)*[ \t]*$/.test(lines[i]); i++) lines[i] = lines[i].trimEnd();
  return lines.join('\n');
}

/**
 * An item that holds a list starting on its own line (`1. 1. a`, then `2. b` under it) is read as that list: the
 * editor's reader makes one paragraph of its source. A list of one item stays words (`1. 2024. The year`).
 */
export function listAsList(item: MarkdownToken): MarkdownToken {
  const [only, ...more] = item.tokens ?? [];
  const list = !more.length && only?.type === 'list' && (only.items?.length ?? 0) > 1;
  return list ? { ...item, text: '' } : item;
}

/** The ordered list, its numbered form read by `marked`. */
export function numbersByMarked() {
  const usual = OrderedList.config.markdownTokenizer as MarkdownTokenizer;
  const read = OrderedList.config.parseMarkdown as (token: unknown, h: unknown) => JSONContent;
  return OrderedList.extend({
    markdownTokenizer: {
      ...usual,
      tokenize(src: string, tokens: MarkdownToken[], lexer: Parameters<MarkdownTokenizer['tokenize']>[2]) {
        return /^\s*\d+[.)]/.test(src) ? undefined : usual.tokenize(src, tokens, lexer);
      },
    },
    parseMarkdown(token: MarkdownToken, h: { parseChildren: (t: MarkdownToken[]) => JSONContent[] }) {
      // only the items `marked` read say whether they are tasks
      const items = token.items as Item[] | undefined;
      if (!token.ordered || items?.[0]?.task === undefined) return read(token, h);
      const attrs = token.start && token.start !== 1 ? { attrs: { start: token.start } } : {};
      return { type: 'orderedList', ...attrs, content: h.parseChildren(items.map((i) => listAsList(asNumbered(i)))) };
    },
  } as never);
}

const INLINE = new Set(['text', 'hardBreak', 'docRef', 'ticketRef', 'mathInline']);

/** The blocks of an item, with words that stand loose among them (after a heading, say) in paragraphs of their own. */
function inParagraphs(content: JSONContent[]): JSONContent[] {
  const out: JSONContent[] = [];
  let open: JSONContent[] | null = null;
  for (const child of content) {
    if (!INLINE.has(child.type ?? '')) {
      open = null;
      out.push(child);
    } else if (open) open.push(child);
    else {
      open = [child];
      out.push({ type: 'paragraph', content: open });
    }
  }
  return out;
}

/** The list item, with the box of a numbered task. */
export const NumberedItem = ListItem.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      checked: {
        default: null,
        keepOnSplit: false,
        parseHTML: (el: HTMLElement) => {
          const value = el.dataset.checked;
          return value === undefined ? null : value === 'true';
        },
        renderHTML: (attrs: { checked?: boolean | null }) =>
          attrs.checked == null ? {} : { 'data-checked': String(attrs.checked) },
      },
    };
  },
  parseMarkdown(token: Item, h: unknown) {
    const read = ListItem.config.parseMarkdown as (token: unknown, h: unknown) => JSONContent;
    let node = read(token, h);
    // words never stand loose among the blocks of an item
    if (node.content?.some((c) => INLINE.has(c.type ?? ''))) node = { ...node, content: inParagraphs(node.content) };
    // an item starts with a line of words: a block on the marker's own line (code, a list, a heading, a quote) goes
    // under an empty one, or the page cannot be saved
    const blocks = node.content ?? [];
    const content = blocks[0]?.type === 'paragraph' ? blocks : [{ type: 'paragraph' }, ...blocks];
    if (!token.numbered || !token.task) return { ...node, content };
    return { ...node, content, attrs: { ...node.attrs, checked: !!token.checked } };
  },
  renderMarkdown(node: JSONContent, h: unknown, ctx: unknown) {
    const write = ListItem.config.renderMarkdown as (node: JSONContent, h: unknown, ctx: unknown) => string;
    const out = write(node, h, ctx);
    const checked = node.attrs?.checked;
    if (checked == null) {
      const [line, under] = node.content ?? [];
      const wordless = line?.type === 'paragraph' && !line.content?.length;
      if (!wordless || !under || under.type === 'paragraph') return out;
      // a table's writing starts with indented empty lines: under a bullet it goes on the marker's line all the same
      if (/^[-*+] /.test(out) && under.type === 'table') return out.replace(/^(\S+) (?:[ \t]*\n)+[ \t]*/, '$1 ');
      // `1. ` and nothing else on the line starts no list: code goes under the marker alone, and any other block
      // starts on the marker's line, as it was read
      if (under.type === 'codeBlock') return out.replace(/^(\S+) (?=\n)/, '$1');
      const joined = out.replace(/^(\S+) \n+ */, '$1 ');
      if (under.type !== 'bulletList') return joined;
      // bullets inside bullets must not add up to a rule (`- - -`): that one keeps the line under its marker
      const rule = /^-(?: +-){2,} *(?:\n|$)/.test(joined);
      return trimMarkerLines(rule ? out.replace(/^(\S+ )\n+/, '$1\n') : joined);
    }
    return out.replace(/^(\S+ )/, `$1[${checked ? 'x' : ' '}] `);
  },
  addNodeView() {
    return ({ node, editor, getPos, HTMLAttributes }) => {
      const li = document.createElement('li');
      // what `renderHTML` of the item's attributes gave
      const drawn = Object.entries(HTMLAttributes as Record<string, string | number | boolean | null | undefined>);
      for (const [name, value] of drawn) {
        if (value != null) li.setAttribute(name, String(value));
      }
      // any other attribute (the block id) changed: the element is drawn again
      const fixed = (attrs: typeof node.attrs) => JSON.stringify({ ...attrs, checked: attrs.checked != null });
      const same = (next: typeof node) => next.type === node.type && fixed(next.attrs) === fixed(node.attrs);
      if (node.attrs.checked == null) return { dom: li, contentDOM: li, update: same };
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = !!node.attrs.checked;
      box.contentEditable = 'false';
      box.addEventListener('mousedown', (e) => e.preventDefault());
      box.addEventListener('change', () => {
        const pos = getPos();
        if (!editor.isEditable || typeof pos !== 'number') {
          box.checked = !box.checked;
          return;
        }
        editor.commands.command(({ tr }) => {
          tr.setNodeAttribute(pos, 'checked', box.checked);
          return true;
        });
      });
      const body = document.createElement('div');
      li.className = 'dk-numtask';
      li.append(box, body);
      return {
        dom: li,
        contentDOM: body,
        update: (next) => {
          if (!same(next)) return false;
          box.checked = !!next.attrs.checked;
          li.dataset.checked = String(!!next.attrs.checked);
          return true;
        },
        // ticking changes the box before the document knows
        ignoreMutation: (m) => m.target === box || (m.type === 'attributes' && m.target === li),
      };
    };
  },
});

/** The item a paragraph is the first line of, with the list around it; null elsewhere. */
function firstLineOfItem(state: EditorState, from: number) {
  const $from = state.doc.resolve(from);
  if ($from.depth < 3 || $from.index(-1) !== 0) return null;
  const item = $from.node(-1);
  if (item.type.name !== 'listItem' && item.type.name !== 'taskItem') return null;
  return { $from, item, list: $from.node(-2) };
}

/** What is typed on the first line of an item: a numbered task's box, and the fence of a code block. */
export const ItemLineRules = Extension.create({
  name: 'itemLineRules',
  // before the task list's own rule, which would put a second list inside the numbered item
  priority: 1000,
  addInputRules() {
    return [
      new InputRule({
        find: /^\[([ xX])?\]\s$/,
        handler: ({ state, range, match, chain }) => {
          const at = firstLineOfItem(state, range.from);
          if (at?.item.type.name !== 'listItem' || at.item.attrs.checked != null) return null;
          if (at.list.type.name === 'bulletList') {
            // the item leaves its bullets and is a task of its own, not a list inside a bullet
            chain().deleteRange(range).liftListItem('listItem').toggleList('taskList', 'taskItem').run();
            if (/x/i.test(match[1] ?? '')) chain().updateAttributes('taskItem', { checked: true }).run();
            return undefined;
          }
          const item = at.$from.before(-1);
          state.tr.delete(range.from, range.to).setNodeAttribute(item, 'checked', /x/i.test(match[1] ?? ''));
          return undefined;
        },
      }),
      // an item starts with a line of words, so its code block goes under that (empty) line
      new InputRule({
        find: /^(?:```|~~~)([\w+#.-]*)\s$/,
        handler: ({ state, range, match }) => {
          const at = firstLineOfItem(state, range.from);
          const code = state.schema.nodes.codeBlock;
          // a plain list item cannot be told from the page's words here: only an item of a list takes this
          if (!at || !code || at.$from.parent.content.size !== range.to - range.from) return null;
          const tr = state.tr.delete(range.from, range.to);
          const after = tr.mapping.map(at.$from.after());
          tr.insert(after, code.create({ language: match[1] || null }));
          tr.setSelection(TextSelection.create(tr.doc, after + 1));
          return undefined;
        },
      }),
    ];
  },
  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { state, view } = this.editor;
        const { selection } = state;
        const { $from } = selection;
        const item = $from.depth > 1 ? $from.node(-1) : null;
        if (item?.type.name !== 'listItem' && item?.type.name !== 'taskItem') return false;
        // a fence alone on an item's line opens a code block there, as `Enter` does on a line of the page
        const fence = /^(?:```|~~~)([\w+#.-]*)$/.exec($from.parent.textContent);
        const code = state.schema.nodes.codeBlock;
        const atEnd = selection.empty && $from.parentOffset === $from.parent.content.size;
        if (fence && code && atEnd && $from.parent.type.name === 'paragraph' && $from.index(-1) === 0) {
          const tr = state.tr.delete($from.start(), $from.pos);
          const after = tr.mapping.map($from.after());
          tr.insert(after, code.create({ language: fence[1] || null }));
          tr.setSelection(TextSelection.create(tr.doc, after + 1));
          view.dispatch(tr.scrollIntoView());
          return true;
        }
        // the item after a numbered task is a task too, not ticked
        if (item.type.name !== 'listItem' || item.attrs.checked == null) return false;
        return this.editor.commands.splitListItem('listItem', { checked: false });
      },
    };
  },
});
