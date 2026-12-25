import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  boardFileUrl,
  fetchBoardSource,
  fetchDesignSystem,
  saveDesignSystem,
  useDesignSystem,
  type CanvasBoard,
  type CanvasDesignSystem,
  type DesignToken,
} from '../../../api/canvases';
import { pageRules, usersOf } from '../edit/cascade';
import type { Box } from '../edit/geometry';
import { changedSince } from './library';
import { usesIn } from './otherUses';
import { withTags } from '../edit/editCopy';

const NONE: DesignToken[] = [];
const MARK = 'data-kb-shared-now';

/** How a change of a shared style went; `changed` when somebody else had given it another value. */
export type SharedDone = { kind: 'saved'; before: string; after: string } | { kind: 'changed' } | { kind: 'failed' };

/** A page and the text it was made from. */
type Page = ReturnType<typeof pageRules> & { source: string };

/**
 * The shared styles of a canvas as the Properties tab uses them: changed in every frame at once, saved, and counted.
 * @param boards - The frames of the canvas.
 * @param textOf - The page of a frame that was changed here and may not be on the server yet.
 * @param frames - The pages on screen now.
 * @param editing - The page that is open for editing; it runs nothing, so it is told in another way.
 */
export function useShared(
  canvasId: string,
  canEdit: boolean,
  {
    boards,
    textOf,
    frames,
    editing,
  }: {
    boards: () => CanvasBoard[];
    textOf: (board: CanvasBoard) => string | undefined;
    frames: () => Iterable<HTMLIFrameElement>;
    editing: Document | null;
  },
) {
  const qc = useQueryClient();
  const query = useDesignSystem(canEdit ? canvasId : null);
  const tokens = query.data?.tokens ?? NONE;
  // what is shown before the server has it
  const now = useRef<Record<string, string>>({});
  const [turn, setTurn] = useState(0);
  /** Saves on their way. */
  const [sending, setSending] = useState(0);
  const ways = useRef({ boards, textOf, frames, editing, tokens });
  ways.current = { boards, textOf, frames, editing, tokens };

  const tell = useCallback((doc: Document | null) => {
    if (!doc?.head) return;
    let style = doc.head.querySelector<HTMLStyleElement>(`style[${MARK}]`);
    const all = { ...Object.fromEntries(ways.current.tokens.map((t) => [t.name, t.value])), ...now.current };
    const text = Object.entries(all)
      .map(([name, value]) => `${name}: ${value};`)
      .join(' ');
    if (!style && !text) return;
    if (!style) {
      style = doc.createElement('style');
      style.setAttribute('data-kb-still', '');
      style.setAttribute(MARK, '');
      // where the frame's own shared styles stand, so that what the frame says after them still wins
      const served = Array.from(doc.head.querySelectorAll('[data-kb-ds]')).pop();
      if (served) served.after(style);
      else doc.head.append(style);
    }
    style.textContent = `:root { ${text} }`;
  }, []);
  useEffect(() => {
    now.current = {};
    tell(editing);
  }, [editing, tell, tokens]);
  /** Show values in every frame before they are saved. */
  const show = useCallback(
    (changed: Record<string, string>) => {
      now.current = { ...now.current, ...changed };
      tell(ways.current.editing);
      for (const f of ways.current.frames())
        try {
          // a copy written into the page has no address and runs nothing: `tell` above is how it hears
          if (f.src) f.contentWindow?.postMessage({ type: 'kb-ds-tokens', tokens: changed }, new URL(f.src).origin);
        } catch {
          // a frame that is just going away
        }
    },
    [tell],
  );

  // one after the other: each is made on what the one before left
  const last = useRef<Promise<unknown>>(Promise.resolve());
  const save = useCallback(
    (make: (now: CanvasDesignSystem) => DesignToken[] | null): Promise<CanvasDesignSystem | null> => {
      const run = async () => {
        // somebody may save between the read and the save: then the change is made again on what they saved
        for (let tries = 1; ; tries++) {
          const was = await fetchDesignSystem(canvasId);
          const next = make(was);
          if (!next) return null;
          // only what is this canvas's own is written; what comes from a canvas it follows stays there
          const mine = was.local ?? was;
          try {
            const saved = await saveDesignSystem(canvasId, {
              source_canvas_id: was.source_canvas_id,
              tokens: next,
              shared_css: mine.shared_css,
              components: mine.components,
              base_rev: was.rev,
            });
            qc.setQueryData(['canvas-design-system', canvasId], saved);
            setTurn((n) => n + 1);
            return saved;
          } catch (error) {
            if (tries >= 3 || !changedSince(error)) throw error;
          }
        }
      };
      const made = last.current.then(run, run);
      setSending((n) => n + 1);
      last.current = made.catch(() => undefined).then(() => setSending((n) => n - 1));
      return made;
    },
    [canvasId, qc],
  );

  /**
   * Give a shared style another value in every frame.
   * @param make - The new value, from the one it has on the server; `null` when that is not one to replace.
   */
  const change = useCallback(
    async (name: string, make: (was: string) => string | null): Promise<SharedDone> => {
      let before: string | undefined;
      let changed = false;
      try {
        const saved = await save((was) => {
          const token = was.tokens.find((t) => t.name === name);
          if (!token) return null;
          const value = make(token.value);
          if (value === null) {
            changed = true;
            // what they made of it is not on this screen yet
            qc.setQueryData(['canvas-design-system', canvasId], was);
            return null;
          }
          before = token.value;
          show({ [name]: value });
          const mine = (was.local ?? was).tokens;
          return mine.some((t) => t.name === name)
            ? mine.map((t) => (t.name === name ? { ...t, value } : t))
            : [...mine, { ...token, value }];
        });
        const after = saved?.tokens.find((t) => t.name === name)?.value;
        if (before !== undefined && after !== undefined) return { kind: 'saved', before, after };
        return { kind: changed ? 'changed' : 'failed' };
      } catch {
        if (before !== undefined) show({ [name]: before });
        return { kind: 'failed' };
      }
    },
    [canvasId, qc, save, show],
  );

  /** Keep a colour as a shared one. Gives its name in the page, or `null` when it could not be saved. */
  const add = useCallback(
    async (label: string, css: string): Promise<string | null> => {
      const slug =
        label
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/đ/gi, 'd')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'colour';
      let name = '';
      try {
        await save((was) => {
          const taken = new Set(was.tokens.map((t) => t.name));
          name = `--color-${slug}`;
          for (let i = 2; taken.has(name); i++) name = `--color-${slug}-${i}`;
          show({ [name]: css });
          return [...(was.local ?? was).tokens, { name, value: css, group: 'color', label }];
        });
        return name;
      } catch {
        return null;
      }
    },
    [save, show],
  );

  // the pages of the other frames, read once for each version of them
  const pages = useRef(new Map<string, { key: string; page: Promise<Page | null> }>());
  const css = query.data?.shared_css ?? '';
  /** How often frames other than `open` take one of `props` from a shared style. */
  const elsewhere = useCallback(
    async (open: string | null, name: string, props: string[]) => {
      const all = await Promise.all(
        ways.current
          .boards()
          .filter((b) => b.id !== open && b.kind === 'html' && b.content)
          .map(async (b) => {
            const mine = ways.current.textOf(b);
            const key = `${b.w} ${css.length} ${mine ?? b.content?.rev}`;
            let had = pages.current.get(b.id);
            if (had?.key !== key) {
              const read = (text: string) => ({
                ...pageRules(withTags(text, css && `<style data-kb-ds>${css.replace(/<\/style/gi, '')}</style>`), b.w),
                source: text,
              });
              const page = (
                mine !== undefined
                  ? Promise.resolve(mine)
                  : fetchBoardSource(canvasId, b.id).then((s) => s.files.find((f) => f.path === s.entry)?.text)
              )
                .then((text) => (text === undefined ? null : read(text)))
                .catch(() => null);
              had = { key, page };
              pages.current.set(b.id, had);
            }
            const page = await had.page;
            return page ? usersOf(page.doc, name, props, page.rules).length : 0;
          }),
      );
      return { uses: all.reduce((a, n) => a + n, 0), frames: all.filter(Boolean).length };
    },
    [canvasId, css],
  );

  /** The boxes found before, by everything they depend on. */
  const found = useRef(new Map<string, Box[]>());
  /**
   * Where those parts stand, in the pixels of the plane; to be asked after `elsewhere`.
   * @param wanted - Whether the answer is still waited for; the frames left are passed by when it is not.
   */
  const places = useCallback(
    async (
      open: string | null,
      name: string,
      props: string[],
      wanted: () => boolean,
    ): Promise<(Box & { page: string })[]> => {
      const { tokens: values } = ways.current;
      const vars = values.map((t) => `${t.name}: ${t.value};`).join(' ');
      const tags = `<style data-kb-ds>:root { ${vars} }\n${css}`.replace(/<\/style/gi, '') + '</style>';
      const left = ways.current.boards().filter((b) => b.id !== open && pages.current.has(b.id));
      const all: (Box & { page: string })[] = [];
      const work = async () => {
        for (let b = left.shift(); b && wanted(); b = left.shift()) {
          const { key, page: coming } = pages.current.get(b.id)!;
          const page = await coming;
          if (!page || !b.content || !usersOf(page.doc, name, props, page.rules).length) continue;
          const id = [b.id, key, b.h, name, tags].join('\n');
          let boxes: Box[] | null | undefined = found.current.get(id);
          if (!boxes) {
            const url = boardFileUrl(canvasId, b.id, b.content.rev, b.content.entry);
            boxes = await usesIn({ source: page.source, url, tags, w: b.w, h: b.h }, name, props).catch(() => null);
            // one that did not come in time is tried again
            if (!boxes) continue;
            if (found.current.size > 100) found.current.clear();
            found.current.set(id, boxes);
          }
          for (const box of boxes) all.push({ ...box, x: b.x + box.x, y: b.y + box.y, page: b.page });
        }
      };
      // a few at a time: each is a whole page to draw
      await Promise.all([work(), work(), work()]);
      return all;
    },
    [canvasId, css],
  );

  return { tokens, change, add, elsewhere, places, show, turn, saving: sending > 0 };
}
