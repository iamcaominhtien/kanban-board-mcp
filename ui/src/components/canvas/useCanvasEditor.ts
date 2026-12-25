import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type CanvasBoard,
  canvasFailure,
  copyCanvas,
  fetchCanvas,
  saveCanvas,
  type BoardLock,
  type Canvas,
  type CanvasDoc,
} from '../../api/canvases';
import { cloneDoc, differingIds, holds, mergeAfterSave, rebaseRevs } from './docMerge';
import {
  CanvasHistory,
  diffDocs,
  type Changed,
  type FrameStep,
  type Item,
  type ServerStep,
  type Settle,
  type LibraryStep,
  type SharedStep,
  type Step,
} from './edit/history';
import { layoutChanges } from './planeMath';
import type { SharedDone } from './props/useShared';

export type SaveState = 'idle' | 'saving' | 'error' | 'offline';

/** Someone saved the same frame or note while this person was arranging. */
export interface Conflict {
  author: string;
  at?: string;
  ids: string[];
}

/** An undo or redo that waits for the person: what it would replace was changed since. */
export interface Ask {
  dir: 'undo' | 'redo';
  step: Step;
  changed: Changed[];
}

/** The pages of the frames changed by hand, which undo and redo reach into. */
export interface FramePages {
  /** The page as it is now; `undefined` when it has to be loaded first. */
  text: (boardId: string, path: string) => string | undefined;
  load: (boardId: string) => Promise<unknown>;
  /** Put a page back (or forward) as a step says. */
  apply: (frame: { boardId: string; path: string; text: string; tag?: number }, dir: 'undo' | 'redo') => void;
  /** Whether somebody is typing or dragging in the frame, so that its page must not change under their hand. */
  busy: (boardId: string) => boolean;
  /**
   * Give a shared style the value a step says, in every frame.
   * @param from - The value it must still have; `null` replaces whatever it is.
   */
  shared: (name: string, value: string, from: string | null) => Promise<SharedDone>;
  /**
   * Take a change of "Shared styles" back or make it again. `changed` when somebody changed what it would replace and
   * `force` is not set; `failed` when nothing could be written (the caller says why).
   */
  library: (step: LibraryStep, dir: 'undo' | 'redo', force: boolean) => Promise<'done' | 'changed' | 'failed'>;
  /** The frame of a step is not on the canvas any more, or its page could not be read. */
  lost: () => void;
}

const SAVE_DELAY = 700;
const POLL_MS = 4000;
const draftKey = (id: string) => `kanban-canvas-draft:${id}`;

interface Draft {
  baseRev: number;
  doc: CanvasDoc;
  base?: CanvasDoc;
  /** The plane of a save that had not been answered when the page was left. */
  sent?: CanvasDoc;
}

function readDraft(id: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(id));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}
function writeDraft(id: string, draft: Draft) {
  try {
    localStorage.setItem(draftKey(id), JSON.stringify({ ...draft, at: Date.now() }));
  } catch {
    /* storage unavailable or full: the draft is a convenience */
  }
}
function clearDraft(id: string) {
  try {
    localStorage.removeItem(draftKey(id));
  } catch {
    /* ignore */
  }
}

/** `doc` with the items of `ids` that `base` has put back where they stood. */
function putBack(doc: CanvasDoc, base: CanvasDoc, ids: Set<string>): CanvasDoc {
  const out = cloneDoc(doc);
  for (const list of ['pages', 'boards', 'notes', 'arrows', 'labels'] as const) {
    const items = out[list] as unknown as { id: string }[];
    (base[list] as unknown as { id: string }[]).forEach((item, at) => {
      if (ids.has(item.id) && !items.some((i) => i.id === item.id)) items.splice(at, 0, { ...item });
    });
  }
  return out;
}

/** The arrows of a refused save that join something neither the server has nor the save adds. */
function danglingArrows(server: CanvasDoc, upsert: ReturnType<typeof layoutChanges>['upsert']): Set<string> {
  const added = [...(upsert.boards ?? []), ...(upsert.notes ?? [])].filter((i) => i.rev === undefined);
  const there = new Set([...server.boards, ...server.notes, ...added].map((i) => i.id));
  const arrows = (upsert.arrows ?? []) as unknown as CanvasDoc['arrows'];
  return new Set(arrows.filter((a) => !there.has(a.from) || !there.has(a.to)).map((a) => a.id));
}

/** Remember, for the items that differ from `base`, who saved the canvas that has them. */
function noteAuthors(authors: Map<string, string>, base: CanvasDoc, c: Canvas) {
  for (const id of differingIds(base, c.doc)) authors.set(id, c.updatedBy);
}

/**
 * The editor's state and how it stays in step with the server: the plane as the person has it on screen, layout
 * changes saved as they are made (merged per item), others' changes picked up while idle, one undo history,
 * the "someone saved in the meantime" and "could not save" states, and a draft kept on this computer.
 * @param canvasId - The canvas to edit.
 * @param canEditHint - Whether editing is allowed (a viewer never saves).
 */
export function useCanvasEditor(canvasId: string) {
  const [canvas, setCanvas] = useState<Canvas | null>(null);
  const [doc, setDocState] = useState<CanvasDoc | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [save, setSave] = useState<SaveState>('idle');
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [locks, setLocks] = useState<BoardLock[]>([]);
  const [draftKept, setDraftKept] = useState(false);
  const [tick, setTick] = useState(0);

  const docRef = useRef<CanvasDoc | null>(null);
  const baseRef = useRef<CanvasDoc | null>(null);
  const revRef = useRef(0);
  const inflight = useRef(false);
  const sending = useRef<CanvasDoc | undefined>(undefined);
  const timer = useRef<number | undefined>(undefined);
  const history = useRef(new CanvasHistory());
  const pages = useRef<FramePages | null>(null);
  const [, setSteps] = useState(0); // counts the hand edits: what Undo can do changed
  const authors = useRef(new Map<string, string>()); // who last changed an item, as far as this editor knows
  const [ask, setAsk] = useState<Ask | null>(null);
  const stopped = useRef(false); // while a conflict card is shown nothing is saved
  const [held, setHeld] = useState(0); // counts the removals the server refused: a frame was being edited
  const changing = useRef(false); // while the content of a board is changed no layout is saved (changeContent)
  const canvasRef = useRef<Canvas | null>(null);

  const apply = useCallback((next: CanvasDoc) => {
    docRef.current = next;
    setDocState(next);
  }, []);

  const adopt = useCallback((c: Canvas) => {
    canvasRef.current = c;
    setCanvas(c);
    setLocks(c.locks);
    revRef.current = c.rev;
  }, []);

  // ---- load ----
  useEffect(() => {
    let off = false;
    setStatus('loading');
    fetchCanvas(canvasId)
      .then((c) => {
        if (off) return;
        adopt(c);
        baseRef.current = cloneDoc(c.doc);
        const draft = readDraft(canvasId);
        if (draft && draft.baseRev === c.rev && layoutChanges(c.doc, draft.doc).empty === false) {
          apply(draft.doc);
          setDraftKept(true);
          setTick((t) => t + 1);
        } else if (draft?.base && draft.baseRev !== c.rev) {
          // somebody saved while this person was offline: bring their changes back item by item, each with the
          // revision they started from, so the server reports only the items both of them changed
          const ch = layoutChanges(draft.base, draft.doc);
          const merged = cloneDoc(c.doc);
          for (const [list, items] of Object.entries(ch.upsert)) {
            const arr = merged[list as 'notes'] as unknown as { id: string; rev?: number }[];
            for (const item of items) {
              const at = arr.findIndex((x) => x.id === item.id);
              if (at >= 0) {
                // a save the page was left during may have arrived: what is there already is not somebody's change
                if (holds(arr[at], item)) continue;
                const ids = draft.sent?.[list as 'notes'] as unknown as { id: string; rev?: number }[] | undefined;
                const sent = ids?.find((x) => x.id === item.id);
                // it arrived as it was sent: what the person did since goes on top of it. Anything else may be
                // somebody's change, also to an item made here, and the server is left to ask
                const own = !!sent && holds(arr[at], sent);
                arr[at] = own ? { ...item, rev: arr[at].rev } : item;
              } else if (list !== 'boards' || item.rev === undefined) arr.push(item);
            }
          }
          for (const id of ch.remove)
            for (const list of ['pages', 'boards', 'notes', 'arrows', 'labels'] as const)
              merged[list] = (merged[list] as unknown as { id: string }[]).filter((x) => x.id !== id) as never;
          apply(merged);
          setDraftKept(true);
          setTick((t) => t + 1);
        } else {
          apply(cloneDoc(c.doc));
        }
        setStatus('ready');
      })
      .catch((e: unknown) => {
        if (off) return;
        const gone = [403, 404].includes(canvasFailure(e).status);
        setStatus(gone ? 'missing' : 'failed');
      });
    return () => {
      off = true;
      window.clearTimeout(timer.current);
    };
  }, [canvasId, adopt, apply, attempt]);

  const flush = useCallback(
    async (force = false) => {
      const c = canvasRef.current;
      const working = docRef.current;
      const base = baseRef.current;
      if (!c || !working || !base || inflight.current || changing.current || !c.canEdit) return;
      if (stopped.current && !force) return;
      const ch = layoutChanges(base, working);
      if (ch.empty) {
        setSave('idle');
        clearDraft(canvasId);
        setDraftKept(false);
        return;
      }
      inflight.current = true;
      setSave('saving');
      const sent = cloneDoc(working);
      sending.current = sent;
      try {
        const out = await saveCanvas(canvasId, {
          baseRev: revRef.current,
          upsert: ch.upsert,
          remove: ch.remove,
          force,
        });
        // the server tidies some values (and signs a new note): the history must know them in that form
        history.current.absorb(
          Object.entries(ch.upsert).flatMap(([list, items]) =>
            items.map((i) => ({
              list: list as 'notes',
              id: i.id,
              before: i as Item,
              after: (out.doc[list as 'notes'].find((x) => x.id === i.id) ?? null) as Item | null,
            })),
          ),
        );
        for (const id of differingIds(sent, out.doc)) authors.current.delete(id);
        revRef.current = out.rev;
        baseRef.current = cloneDoc(out.doc);
        const written = new Set(Object.values(ch.upsert).flatMap((items) => items.map((i) => i.id)));
        const merged = mergeAfterSave(out.doc, sent, docRef.current ?? sent, written);
        apply(merged);
        setCanvas((cur) => (cur ? { ...cur, rev: out.rev, version: out.version, doc: out.doc } : cur));
        canvasRef.current = canvasRef.current ? { ...canvasRef.current, rev: out.rev, version: out.version } : null;
        setSave('idle');
        setFailure(null);
        setConflict(null);
        stopped.current = false;
        if (layoutChanges(baseRef.current, merged).empty) {
          clearDraft(canvasId);
          setDraftKept(false);
        } else {
          setTick((t) => t + 1); // more changed while saving
        }
      } catch (e) {
        const f = canvasFailure(e);
        // somebody took up a frame just before it was removed: it stays, and the other changes are still saved
        const now = docRef.current;
        if (f.code === 'board_locked' && ch.remove.length && now) {
          apply(putBack(now, base, new Set(ch.remove)));
          history.current.forgetRemoved(ch.remove);
          setHeld((n) => n + 1);
          setSave('idle');
          setTick((t) => t + 1);
          return;
        }
        // an arrow to a frame or note somebody else has just removed would be refused for ever
        if (f.status === 422 && ch.upsert.arrows?.length) {
          const fresh = await fetchCanvas(canvasId).catch(() => null);
          const gone = fresh ? danglingArrows(fresh.doc, ch.upsert) : new Set<string>();
          const cur = docRef.current;
          if (gone.size && cur) {
            apply({ ...cur, arrows: cur.arrows.filter((a) => !gone.has(a.id)) });
            setSave('idle');
            setTick((t) => t + 1);
            return;
          }
        }
        if (f.code === 'canvas_conflict') {
          stopped.current = true;
          setConflict({ author: f.latestAuthor ?? 'Someone', at: f.latestAt, ids: f.conflicts ?? [] });
          setSave('idle');
        } else {
          setSave(f.code === 'offline' ? 'offline' : 'error');
          setFailure(f.message);
        }
        writeDraft(canvasId, {
          baseRev: revRef.current,
          doc: docRef.current ?? sent,
          base: baseRef.current ?? undefined,
        });
        setDraftKept(true);
      } finally {
        inflight.current = false;
        sending.current = undefined;
      }
    },
    [canvasId, apply],
  );

  // layout changes are saved as they are made
  useEffect(() => {
    if (status !== 'ready' || tick === 0) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), SAVE_DELAY);
    return () => window.clearTimeout(timer.current);
  }, [tick, status, flush]);

  // retry when the connection is back, and every 10 s after a failure
  useEffect(() => {
    if (save !== 'error' && save !== 'offline') return;
    const retry = () => void flush();
    window.addEventListener('online', retry);
    const t = window.setInterval(retry, 10_000);
    return () => {
      window.removeEventListener('online', retry);
      window.clearInterval(t);
    };
  }, [save, flush]);

  // pick up what other people did while this person is not changing anything
  useEffect(() => {
    if (status !== 'ready') return;
    const t = window.setInterval(async () => {
      const working = docRef.current;
      const base = baseRef.current;
      if (!working || !base || inflight.current || changing.current || stopped.current) return;
      if (!layoutChanges(base, working).empty) return;
      try {
        const c = await fetchCanvas(canvasId);
        setLocks(c.locks);
        setCanvas((cur) =>
          cur
            ? {
                ...cur,
                openComments: c.openComments,
                title: c.title,
                version: c.version,
              }
            : cur,
        );
        if (c.rev !== revRef.current) {
          const stillClean = docRef.current && baseRef.current && layoutChanges(baseRef.current, docRef.current).empty;
          if (!stillClean) return;
          if (baseRef.current) noteAuthors(authors.current, baseRef.current, c);
          revRef.current = c.rev;
          baseRef.current = cloneDoc(c.doc);
          apply(cloneDoc(c.doc));
          canvasRef.current = c;
          setCanvas(c);
        }
      } catch {
        /* the next tick tries again */
      }
    }, POLL_MS);
    return () => window.clearInterval(t);
  }, [canvasId, status, apply]);

  /**
   * Change the plane. The change is saved shortly after.
   * @param fn - Changes the copy it is given.
   * @param opts - `history`: a step of its own (default), folded into the step a drag opened (`'merge'`), or none
   * (`false`: the app's own change, such as a measured height).
   * @returns The step recorded, if one was.
   */
  const mutate = useCallback(
    (fn: (d: CanvasDoc) => void, opts: { history?: boolean | 'merge' } = {}): Step | null => {
      const cur = docRef.current;
      if (!cur) return null;
      const next = cloneDoc(cur);
      fn(next);
      const changes = diffDocs(cur, next);
      let step: Step | null = null;
      if (opts.history === 'merge') history.current.extend(changes);
      else if (opts.history === false) history.current.absorb(changes);
      else step = history.current.record({ kind: 'plane', changes });
      apply(next);
      setTick((t) => t + 1);
      return step;
    },
    [apply],
  );
  /** The server made these copies: undo takes them away again. Call it once they are on the plane. */
  const added = useCallback((ids: string[]) => {
    const boards = docRef.current?.boards.filter((b) => ids.includes(b.id)) ?? [];
    history.current.record({
      kind: 'plane',
      changes: boards.map((b) => ({ list: 'boards', id: b.id, before: null, after: b as unknown as Item })),
    });
  }, []);
  /** Start the one step of a drag; `mutate(…, { history: 'merge' })` fills it. */
  const beginStep = useCallback(() => void history.current.open(), []);

  /** Take back the drag that is going on. */
  const cancelStep = useCallback(() => {
    const cur = docRef.current;
    const was = cur && history.current.cancel({ doc: cur });
    if (!was) return;
    apply(baseRef.current ? rebaseRevs(was, baseRef.current, cur) : was);
    setTick((t) => t + 1);
  }, [apply]);

  /** What waits for the undo of a shared style to be saved; `null` while there is none. */
  const waiting = useRef<(() => void)[] | null>(null);
  const travel = useCallback(
    (dir: 'undo' | 'redo', force = false, only?: Step) => {
      if (waiting.current) {
        waiting.current.push(() => travelRef.current(dir, force, only));
        return true;
      }
      const cur = docRef.current;
      if (!cur) return false;
      const h = history.current;
      const next = only ?? h.next(dir);
      const frames = pages.current;
      const page = next?.kind === 'shared' ? next.frame : next?.kind === 'frame' ? next : undefined;
      if (next && page && frames) {
        if (!cur.boards.some((b) => b.id === page.boardId)) {
          h.drop(next);
          setSteps((n) => n + 1);
          frames.lost();
          return false;
        }
        if (frames.text(page.boardId, page.path) === undefined) {
          frames.load(page.boardId).then(
            () => {
              if (frames.text(page.boardId, page.path) !== undefined) travelRef.current(dir, force, only);
              else frames.lost();
            },
            () => frames.lost(),
          );
          return true;
        }
      }
      const now = { doc: cur, frameText: (id: string, path: string) => frames?.text(id, path) };
      if (next?.kind === 'server') {
        waiting.current = [];
        void next.run(dir).then((done) => {
          const queue = waiting.current ?? [];
          waiting.current = null;
          const at = { ...now, doc: docRef.current ?? cur };
          // something done while it ran is kept, and the step is over
          if (done === 'done' && h.next(dir) === next) {
            if (dir === 'undo') h.undo(at, true, next);
            else h.redo(at, true);
          } else if (done !== 'failed') h.drop(next);
          setSteps((n) => n + 1);
          queue.forEach((f) => f());
        });
        return true;
      }
      if (next?.kind === 'library' && frames) {
        waiting.current = [];
        void frames.library(next, dir, force).then((done) => {
          const queue = waiting.current ?? [];
          waiting.current = null;
          const at = { ...now, doc: docRef.current ?? cur };
          if (h.next(dir) === next) {
            if (done === 'done') {
              if (dir === 'undo') h.undo(at, true, next);
              else h.redo(at, true);
            } else if (done === 'changed') setAsk({ dir, step: next, changed: [{ list: 'library', id: 'library' }] });
          } else if (done === 'done') {
            // something was done while it was being saved: the step is over and is not offered again
            h.drop(next);
          }
          setSteps((n) => n + 1);
          queue.forEach((f) => f());
        });
        return true;
      }
      if (next?.kind === 'shared' && frames) {
        const changed = force ? [] : h.clash(next, dir, now);
        if (changed.length) {
          setAsk({ dir, step: next, changed });
          return false;
        }
        const [from, to] = dir === 'undo' ? [next.after, next.before] : [next.before, next.after];
        const go = (way: 'undo' | 'redo', at: typeof now, shared: string, step: Step) => {
          const out = way === 'undo' ? h.undo({ ...at, shared }, true, step) : h.redo({ ...at, shared }, true, step);
          if (out.kind === 'done' && out.frame) frames.apply(out.frame, way);
          setSteps((n) => n + 1);
          return out.kind === 'done';
        };
        const text = page && frames.text(page.boardId, page.path);
        /** Whether nothing was done in the frame since the step was started. */
        const same = () => !page || frames.text(page.boardId, page.path) === text;
        const save = () => {
          waiting.current = [];
          return frames.shared(next.name, to, force ? null : from);
        };
        if (dir === 'redo') {
          // The step stays where it is until the save. The element keeps its own value till then, which looks the same
          // as the shared one to come, so a save that fails leaves nothing to put back.
          const last = h.last();
          void save().then((done) => {
            const queue = waiting.current ?? [];
            waiting.current = null;
            const doc = docRef.current;
            if (!doc) return;
            const there = h.next('redo') === next;
            if (done.kind === 'saved') {
              const kept =
                !page || (same() && !frames.busy(page.boardId) && doc.boards.some((b) => b.id === page.boardId));
              if (!there || !kept || !go('redo', { ...now, doc }, done.before, next)) {
                // the frame has moved on: only the shared style was changed, before what was done since
                h.drop(next);
                h.insert({ kind: 'shared', name: next.name, before: done.before, after: next.after }, last);
              }
              setSteps((n) => n + 1);
              queue.forEach((f) => f());
              return;
            }
            setSteps((n) => n + 1);
            if (done.kind === 'changed' && there)
              setAsk({ dir, step: next, changed: [{ list: 'shared', id: next.name }] });
          });
          return true;
        }
        // the frame's part at once, so that what is done in it while the rest is being saved comes after it
        if (!go(dir, now, from, next)) return false;
        const moved = h.next('redo');
        void save().then((done) => {
          const queue = waiting.current ?? [];
          waiting.current = null;
          if (!docRef.current) return;
          if (done.kind === 'saved') {
            // over somebody's value: that is the one to come back to
            if (moved?.kind === 'shared' && done.before !== from) h.replace(moved, { ...moved, after: done.before });
            setSteps((n) => n + 1);
            queue.forEach((f) => f());
            return;
          }
          // nothing was saved, so nothing was undone, unless the frame was changed again since
          const then = { ...now, doc: docRef.current };
          if (!(moved && h.next('redo') === moved && same() && go('redo', then, to, moved)))
            h.record({ kind: 'shared', name: next.name, before: next.before, after: next.after });
          setSteps((n) => n + 1);
          const step = h.next(dir);
          if (done.kind === 'changed' && step) setAsk({ dir, step, changed: [{ list: 'shared', id: next.name }] });
        });
        return true;
      }
      const out = dir === 'undo' ? h.undo(now, force, only) : h.redo(now, force);
      if (out.kind === 'none') return false;
      if (out.kind === 'conflict') {
        setAsk({ dir, step: out.step, changed: out.changed });
        return false;
      }
      if (out.frame) {
        frames?.apply(out.frame, dir);
        setSteps((n) => n + 1);
        return true;
      }
      apply(baseRef.current ? rebaseRevs(out.doc, baseRef.current, cur) : out.doc);
      setTick((t) => t + 1);
      return true;
    },
    [apply],
  );
  const travelRef = useRef(travel);
  travelRef.current = travel;
  const undo = useCallback((only?: Step) => travel('undo', false, only), [travel]);
  const redo = useCallback(() => travel('redo'), [travel]);
  /** The answer to `ask`: go ahead over their change, or keep it (that step is then dropped). */
  const answer = useCallback(
    (anyway: boolean) => {
      if (!ask) return;
      setAsk(null);
      if (anyway) travel(ask.dir, true, ask.dir === 'undo' ? ask.step : undefined);
      else history.current.drop(ask.step);
    },
    [ask, travel],
  );

  /** A hand edit was made inside a frame: one step of the same history. */
  const recordFrame = useCallback((step: FrameStep) => {
    history.current.record(step);
    setSteps((n) => n + 1);
  }, []);
  /** Something under "Shared styles" was changed: one step of the same history. */
  const recordLibrary = useCallback((step: LibraryStep, join = false) => {
    if (!(join && history.current.joinLibrary(step))) history.current.record(step);
    setSteps((n) => n + 1);
  }, []);
  /** Something was done on the server that Undo can ask it to take back. */
  const recordServer = useCallback((run: ServerStep['run']) => {
    const step: ServerStep = { kind: 'server', run };
    history.current.record(step);
    setSteps((n) => n + 1);
    return step;
  }, []);
  /** A shared style was changed, with the hand edit `tag` made for it as one step. */
  const recordShared = useCallback((step: SharedStep, tag?: number) => {
    const made = history.current.share(step, tag);
    setSteps((n) => n + 1);
    return made;
  }, []);
  /** Fold a hand edit into the step `tag`; `false` when another was made since. */
  const mergeFrame = useCallback((tag: number, after: string) => history.current.mergeFrame(tag, after), []);
  /** The picture the box `mark` waited for is there, or does not come: no step shows the box as it was. */
  const settleFrame = useCallback((tag: number, mark: string, to: Settle) => {
    const was = history.current.settleFrame(tag, mark, to);
    if (was) setSteps((n) => n + 1);
    return was;
  }, []);
  const undoFrameToRef = useRef<(boardId: string, tag: number) => void>(() => {});
  /** Undo back to before the hand edit `tag`, whatever was done in the frame since. */
  const undoFrameTo = useCallback((boardId: string, tag: number) => {
    if (waiting.current) return void waiting.current.push(() => undoFrameToRef.current(boardId, tag));
    for (let i = 0; i < 100; i++) {
      const next = history.current.next('undo');
      if (next?.kind !== 'frame' || next.boardId !== boardId || !travelRef.current('undo') || next.tag === tag) return;
    }
  }, []);
  undoFrameToRef.current = undoFrameTo;

  /** Reload from the server (after adding a frame, restoring a version). Unsaved layout is kept. */
  const reload = useCallback(async () => {
    const c = await fetchCanvas(canvasId);
    const working = docRef.current;
    const base = baseRef.current;
    const dirty = working && base && !layoutChanges(base, working).empty;
    if (base) noteAuthors(authors.current, base, c);
    revRef.current = c.rev;
    canvasRef.current = c;
    setCanvas(c);
    setLocks(c.locks);
    if (dirty && working && base) {
      // keep what the person changed; take the rest from the server
      const merged = mergeAfterSave(c.doc, base, working);
      baseRef.current = cloneDoc(c.doc);
      apply(merged);
      setTick((t) => t + 1);
    } else {
      baseRef.current = cloneDoc(c.doc);
      apply(cloneDoc(c.doc));
    }
    return c;
  }, [canvasId, apply]);

  /** Save now (Done) and wait for it. Resolves true when everything is on the server. */
  const saveNow = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timer.current);
    for (let i = 0; i < 20 && inflight.current; i++) await new Promise((r) => setTimeout(r, 100));
    await flush();
    const working = docRef.current;
    const base = baseRef.current;
    return !!working && !!base && layoutChanges(base, working).empty;
  }, [flush]);

  // Leaving before the wait is over (Back, a reload, the tab closed) must not lose the change: it is written to the
  // draft at once, and sent while this page still runs.
  useEffect(() => {
    const leaving = () => {
      const working = docRef.current;
      const base = baseRef.current;
      if (!canvasRef.current?.canEdit || !working || !base || layoutChanges(base, working).empty) return;
      writeDraft(canvasId, { baseRev: revRef.current, doc: working, base, sent: sending.current });
      void saveNow();
    };
    window.addEventListener('pagehide', leaving);
    return () => {
      window.removeEventListener('pagehide', leaving);
      leaving();
    };
  }, [canvasId, saveNow]);

  /**
   * Change the content of a board on the server, then take the new plane. The board gets a new revision from it, so a
   * layout save with the one before would read as somebody else's: what is unsaved goes first, and what the person
   * moves meanwhile is saved after.
   * @param change - The request. Its failure is passed on.
   */
  const changeContent = useCallback(
    async (change: () => Promise<unknown>) => {
      await saveNow();
      changing.current = true;
      try {
        await change();
        await reload();
      } finally {
        changing.current = false;
        setTick((t) => t + 1);
      }
    },
    [saveNow, reload],
  );

  /** "Load theirs": drop this person's layout changes and take the server's plane. */
  const loadTheirs = useCallback(async () => {
    stopped.current = false;
    setConflict(null);
    clearDraft(canvasId);
    setDraftKept(false);
    const c = await fetchCanvas(canvasId);
    revRef.current = c.rev;
    canvasRef.current = c;
    setCanvas(c);
    baseRef.current = cloneDoc(c.doc);
    apply(cloneDoc(c.doc));
    setSave('idle');
  }, [canvasId, apply]);

  /** "Replace theirs": save this person's plane over the newer one. */
  const keepMine = useCallback(async () => {
    stopped.current = false;
    setConflict(null);
    const c = await fetchCanvas(canvasId);
    revRef.current = c.rev;
    await flush(true);
  }, [canvasId, flush]);

  /** "Save as copy": a second canvas that holds this person's plane. Returns it. */
  const saveCopy = useCallback(async (): Promise<Canvas | null> => {
    const working = docRef.current;
    const base = baseRef.current;
    if (!working || !base) return null;
    const ch = layoutChanges(base, working);
    const copy = await copyCanvas(canvasId);
    const upsert: Record<string, unknown[]> = {};
    for (const [k, items] of Object.entries(ch.upsert)) {
      upsert[k] = items.map((i) => {
        const same = copy.doc[k as 'boards'].find((x) => x.id === i.id);
        return { ...i, rev: same?.rev };
      });
    }
    await saveCanvas(copy.id, { baseRev: copy.rev, upsert: upsert as never, remove: ch.remove, force: true });
    return fetchCanvas(copy.id);
  }, [canvasId]);

  const conflictItems = useCallback(
    (serverDoc: CanvasDoc) => (docRef.current ? differingIds(docRef.current, serverDoc) : []),
    [],
  );

  return {
    canvas,
    doc,
    held,
    status,
    save,
    failure,
    conflict,
    locks,
    draftKept,
    /** The plane as it is now, also right after an undo, before the next drawing. */
    current: () => docRef.current,
    mutate,
    added,
    beginStep,
    cancelStep,
    undo,
    redo,
    /** Set by the canvas: the pages undo reaches into. */
    pages,
    isLast: (step: Step | null) => history.current.isLast(step),
    recordFrame,
    recordServer,
    recordShared,
    recordLibrary,
    mergeFrame,
    undoFrameTo,
    settleFrame,
    /** Every page text of a frame that undo and redo can bring back. */
    frameTexts: (id: string) => history.current.textsOf(id),
    /** Whether the server still has a frame, as far as this editor was told. */
    onServer: (id: string) => !!baseRef.current?.boards.some((b) => b.id === id),
    /** Whether the server has a page, so that frames can be put on it. */
    pageSaved: (id: string) => !!baseRef.current?.pages.some((p) => p.id === id),
    ask,
    answer,
    dismissAsk: () => setAsk(null),
    /** Who changed an item last, or `''` when this editor cannot tell. */
    authorOf: (id: string) => authors.current.get(id) ?? '',
    /** This person wrote a frame's content: undo must not take that for somebody else's change. */
    ownSave: (board: CanvasBoard) => {
      authors.current.delete(board.id);
      history.current.saved(board);
    },
    /** Things brought back from "Recently deleted": undo no longer has to bring them back. */
    forgetRemoved: (ids: string[]) => history.current.forgetRemoved(ids),
    reload,
    saveNow,
    changeContent,
    retry: () => void flush(),
    loadTheirs,
    keepMine,
    saveCopy,
    conflictItems,
    setLocks,
    revRef,
    /** Try again after `failed`. */
    openAgain: () => setAttempt((n) => n + 1),
    canUndo: () => history.current.canUndo(),
    canRedo: () => history.current.canRedo(),
    discardDraft: () => {
      clearDraft(canvasId);
      setDraftKept(false);
    },
  };
}
