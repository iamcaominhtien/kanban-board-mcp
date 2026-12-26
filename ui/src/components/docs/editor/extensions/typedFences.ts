/**
 * Fences typed by hand. A code block opened with four backticks or more, and a closing fence typed on the last line:
 * Enter there ends the block, as in Markdown.
 */

import { Extension, InputRule } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

/** The fence each block of this visit was opened with, where the editor saw it typed. */
const openers = new PluginKey<DecorationSet>('typedFences');

/** A line that could close a block: fence characters alone, at most three spaces in. */
const BARE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

/**
 * The fence a block was opened with when it was not typed here: three backticks, or longer than any run of them that
 * stands alone on a line of its code (as the Markdown writer fences it).
 */
function assumed(code: string): string {
  const inner = code.split('\n').map((line) => BARE.exec(line)?.[1] ?? '');
  return '`'.repeat(Math.max(3, ...inner.filter((f) => f.startsWith('`')).map((f) => f.length + 1)));
}

/** Whether `closer` ends a fence with a language that a line of the code opened and no later line closed. */
function closesShownFence(code: string, closer: string): boolean {
  let shown = '';
  for (const line of code.split('\n')) {
    const bare = BARE.exec(line)?.[1];
    if (shown) {
      if (bare?.startsWith(shown)) shown = '';
    } else shown = /^\s*(`{3,}|~{3,})\s*[\w+#.-]+\s*$/.exec(line)?.[1] ?? '';
  }
  return shown !== '' && closer.startsWith(shown);
}

/** Lets a code block opened by hand end at its closing fence: Enter on a bare fence line leaves the block. */
export const TypedFences = Extension.create({
  name: 'typedFences',
  // before the code block's own rules and its Enter
  priority: 900,
  addInputRules() {
    return [
      // three of either are the code block's own rule; more say which fence closes it
      new InputRule({
        find: /^(`{4,}|~{3,})([\w+#.-]*)\s$/,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from);
          const code = state.schema.nodes.codeBlock;
          const index = $from.index(-1);
          if (!code || !$from.node(-1).canReplaceWith(index, index + 1, code)) return null;
          state.tr
            .delete(range.from, range.to)
            .setBlockType(range.from, range.from, code, { language: match[2] || null })
            .setMeta(openers, { at: $from.before(), fence: match[1] });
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
        const block = $from.parent;
        if (!selection.empty || block.type.name !== 'codeBlock' || $from.parentOffset !== block.content.size) {
          return false;
        }
        const text = block.textContent;
        const start = text.lastIndexOf('\n') + 1;
        const closer = BARE.exec(text.slice(start))?.[1];
        if (!closer) return false;
        const typed = openers.getState(state)?.find($from.before(), $from.before() + 1)[0]?.spec.fence as string;
        // in a block of Markdown a bare fence may belong to the code: there, only the shown fences decide
        const markdown = /^(md|markdown)$/i.test(String(block.attrs.language ?? ''));
        const opener = typed ?? (markdown ? '```' : assumed(text.slice(0, Math.max(0, start - 1))));
        if (!closer.startsWith(opener[0]) || closer.length < opener.length) return false;
        // it may close a fence that the code itself shows
        if (markdown && closesShownFence(text.slice(0, start), closer)) return false;
        // the fence and the line break before it are not code
        const tr = state.tr.delete($from.start() + Math.max(0, start - 1), $from.pos);
        const after = tr.mapping.map($from.after());
        tr.insert(after, state.schema.nodes.paragraph.create());
        tr.setSelection(TextSelection.create(tr.doc, after + 1));
        view.dispatch(tr.scrollIntoView());
        return true;
      },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: openers,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            const next = set.map(tr.mapping, tr.doc);
            const opened = tr.getMeta(openers) as { at: number; fence: string } | undefined;
            const node = opened && tr.doc.nodeAt(opened.at);
            if (!opened || !node) return next;
            const mark = Decoration.node(opened.at, opened.at + node.nodeSize, {}, { fence: opened.fence });
            return next.add(tr.doc, [mark]);
          },
        },
      }),
    ];
  },
});
