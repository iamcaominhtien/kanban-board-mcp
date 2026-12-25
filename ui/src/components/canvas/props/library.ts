/**
 * What "Shared styles" changes: the canvas's own styles and components, and the frames that have to be written with
 * them. Saving names the revision it was made on, so a change somebody else made meanwhile is never written over
 * without asking.
 */
import {
  canvasFailure,
  fetchBoardSource,
  type CanvasBoard,
  type CanvasDesignSystem,
  type DesignToken,
} from '../../../api/canvases';
import type { FrameStore } from '../edit/frameStore';
import type { FrameStep, Library } from '../edit/history';

/** This canvas's own part of a design system; what comes from a canvas it follows stays there. */
export function ownPart(ds: CanvasDesignSystem): Library {
  const own = ds.local ?? ds;
  return {
    source_canvas_id: ds.source_canvas_id,
    tokens: own.tokens,
    shared_css: own.shared_css,
    components: own.components,
  };
}

/** Whether two parts hold the same, in the same order. */
export const sameLibrary = (a: Library, b: Library): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Whether a save was refused because the shared styles were changed since they were read; and whether by an AI. */
export function changedSince(error: unknown): { byAi: boolean } | null {
  const failure = canvasFailure(error);
  if (failure.status !== 409 || failure.code !== 'design_system_changed') return null;
  const detail = (error as { response?: { data?: { detail?: { by_ai?: unknown } } } }).response?.data?.detail;
  return { byAi: detail?.by_ai === true };
}

function mergeList<T>(base: T[], mine: T[], theirs: T[], keyOf: (x: T) => string): T[] {
  const was = new Map(base.map((x) => [keyOf(x), JSON.stringify(x)]));
  const now = new Map(mine.map((x) => [keyOf(x), x]));
  /** Whether I added, changed or removed the one with this key. */
  const touched = (k: string) => (now.has(k) ? was.get(k) !== JSON.stringify(now.get(k)) : was.has(k));
  const out: T[] = [];
  const seen = new Set<string>();
  for (const x of theirs) {
    const k = keyOf(x);
    seen.add(k);
    if (!touched(k)) out.push(x);
    else if (now.has(k)) out.push(now.get(k)!);
  }
  for (const x of mine) if (!seen.has(keyOf(x)) && touched(keyOf(x))) out.push(x);
  return out;
}

/**
 * My changes (from `base` to `mine`) made on top of `theirs`: what I did not touch is as they have it.
 */
export function keepMine(base: Library, mine: Library, theirs: Library): Library {
  const pick = <T>(b: T, m: T, t: T) => (m === b ? t : m);
  return {
    source_canvas_id: pick(base.source_canvas_id, mine.source_canvas_id, theirs.source_canvas_id),
    shared_css: pick(base.shared_css, mine.shared_css, theirs.shared_css),
    tokens: mergeList<DesignToken>(base.tokens, mine.tokens, theirs.tokens, (t) => t.name),
    components: mergeList(base.components, mine.components, theirs.components, (c) => c.tag),
  };
}

/** The frames of the open canvas, as far as a change of the shared styles needs them. */
export interface Frames {
  canvasId: string;
  boards: () => CanvasBoard[];
  store: () => FrameStore;
  /** The frame that is open for editing. */
  inside: () => string | null;
  /** Whether somebody is in the middle of something in the open frame. */
  busy: (boardId: string) => boolean;
  /** Draw the open frame again from the page in the store. */
  redraw: (boardId: string) => void;
  /** End what is being typed in the open frame, so that it is part of the page. */
  settle: (boardId: string) => void;
}

const contentRev = (b: CanvasBoard) => b.content?.rev ?? 0;
const read = new Map<string, Promise<string | null>>();

/** The page of every frame that has one, as it is now. */
export async function pagesOf(frames: Frames): Promise<{ board: CanvasBoard; text: string }[]> {
  const all = await Promise.all(
    frames
      .boards()
      .filter((b) => b.kind === 'html' && b.content)
      .map(async (board) => {
        const mine = frames.store().get(board.id);
        const held = mine && frames.store().text(board.id, mine.entry, contentRev(board));
        if (held !== undefined) return { board, text: held };
        const key = `${frames.canvasId}:${board.id}:${contentRev(board)}`;
        let page = read.get(key);
        if (!page) {
          page = fetchBoardSource(frames.canvasId, board.id).then(
            (s) => s.files.find((f) => f.path === s.entry)?.text ?? null,
          );
          if (read.size > 200) read.clear();
          read.set(key, page);
          page.catch(() => read.delete(key));
        }
        const text = await page;
        return text === null ? null : { board, text };
      }),
  );
  return all.filter((p) => p !== null);
}

/** Frames taken hold of, to be written together or not at all. */
export interface Held {
  /** The page of each, by frame id, as it was when it was taken or last read. */
  pages: Map<string, { path: string; text: string }>;
  /** Read them again: what was done in the open frame meanwhile is in them. Write before anything else is awaited. */
  refresh: () => void;
  /** Write new pages; `false` when one could not be saved (the frame says so and can be tried again). */
  write: (next: Map<string, string>) => Promise<boolean>;
  release: () => Promise<void>;
}

export const SOMEBODY = 'Someone is editing a frame. Try again when they finish.';

/**
 * Take hold of frames, so that nobody else changes them meanwhile.
 * @throws {Error} With words for the person, when one cannot be taken; then none is held.
 */
export async function hold(frames: Frames, ids: string[]): Promise<Held> {
  const store = frames.store();
  const taken: string[] = [];
  const release = async () => {
    for (const id of taken.splice(0)) if (frames.inside() !== id) await store.leave(id);
  };
  const pages: Held['pages'] = new Map();
  let at = 'a frame'; // the one being taken, for the words of a refusal
  try {
    for (const id of ids) {
      const board = frames.boards().find((b) => b.id === id);
      if (!board) continue;
      at = `“${board.name}”`;
      if (frames.busy(id)) throw new Error('Finish what you are doing in the frame first.');
      const file = await store.load(id, contentRev(board));
      taken.push(id);
      await file.saver.claim();
      pages.set(id, { path: file.entry, text: file.text });
    }
  } catch (e) {
    await release();
    const failure = canvasFailure(e);
    if (failure.status === 423 || failure.holder)
      throw new Error(failure.holder ? `${failure.holder} is editing ${at}. Try again when they finish.` : SOMEBODY);
    if (e instanceof Error && !failure.status) throw e;
    throw new Error('A frame could not be read. Nothing was changed. Try again.');
  }
  return {
    pages,
    release,
    refresh: () => {
      for (const [id, page] of pages) {
        frames.settle(id);
        const text = store.get(id)?.text;
        if (text !== undefined) pages.set(id, { ...page, text });
      }
    },
    write: async (next) => {
      const changed = [...next].filter(([id, text]) => pages.get(id)?.text !== text);
      // all at once, so that nothing is done in a frame between its page being read and written
      for (const [id, text] of changed) {
        store.set(id, text);
        if (frames.inside() === id) frames.redraw(id);
      }
      const done = await Promise.all(changed.map(([id]) => store.flush(id)));
      return done.every(Boolean);
    },
  };
}

/** The steps for the history: what was written over what. */
export function frameSteps(held: Held, next: Map<string, string>): FrameStep[] {
  return [...next].flatMap(([boardId, after]) => {
    const was = held.pages.get(boardId);
    return was && was.text !== after ? [{ kind: 'frame', boardId, path: was.path, before: was.text, after }] : [];
  });
}
