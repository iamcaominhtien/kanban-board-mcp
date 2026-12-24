import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { fetchDesignSystem, saveDesignSystem, type CanvasDesignSystem } from '../../../api/canvases';
import {
  COMPONENT,
  componentFrom,
  copiesIn,
  copyWritten,
  countIn,
  freed,
  isBehind,
  isMadeHere,
  leftAlone,
  loosened,
  marked,
  reached,
  retaken,
  stampOf,
  stateOf,
  tagFor,
  updated,
} from '../edit/components';
import type { Library, LibraryStep } from '../edit/history';
import { textOf } from '../edit/source';
import { changedSince, frameSteps, hold, keepMine, ownPart, pagesOf, sameLibrary, type Frames } from './library';

/** How a save of the shared styles ended. */
export type Committed =
  /** `base` is what it was written over: the newer one, when the person kept theirs-and-mine. */
  | { kind: 'saved'; saved: CanvasDesignSystem; base: CanvasDesignSystem }
  /** The person chose what somebody else saved; their change here is dropped. */
  | { kind: 'theirs'; theirs: CanvasDesignSystem }
  /** The question was put away: nothing was saved, and it is asked again at the next save. */
  | { kind: 'later'; byAi: boolean }
  | { kind: 'failed' };

type Answer = 'mine' | 'theirs' | 'later';
/** A change put off: how to make it, and whether what it was worked out from is still so. */
type Later = { about: string; redo: () => unknown; still: () => Promise<boolean> };

/** The question that waits because somebody else saved first. */
export interface Fought {
  byAi: boolean;
  /** The component whose “Update copies” was put off, when this asks about it again. */
  about?: string;
  answer: (a: Answer) => void;
}

/** What is known about the copies of one component. */
export interface Copies {
  count: number;
  /** Some copy does not look like the component: there is something to update. */
  differs: boolean;
  /** How many were not changed by hand and lack what the component has become since. */
  behind: number;
}

type Say = (text: string, action?: { label: string; run: () => void }) => unknown;

/** How an element is written in its page; `null` when it is tangled with its neighbours, or is not there. */
function writtenIn(page: string, id: number): string | null {
  try {
    return textOf(page, id);
  } catch {
    return null;
  }
}

/** How far a change of the shared styles has got. */
export type Unsent = 'saved' | 'saving' | 'unsaved';

/**
 * Every change made under "Shared styles": saved on the revision it was made on, and one step of the canvas history.
 */
export function useLibrary(
  canvasId: string,
  {
    frames,
    record,
    say,
    undo,
    shown,
  }: {
    frames: Frames;
    /** Show in the frames what is different between two versions of the design system. */
    shown: (was: CanvasDesignSystem, now: CanvasDesignSystem) => void;
    /** @param join - Part of the same typing as the step before. */
    record: (step: LibraryStep, join?: boolean) => void;
    say: Say;
    /** Take back the step recorded last. */
    undo: (step: LibraryStep) => void;
  },
) {
  const qc = useQueryClient();
  const now = useRef({ frames, record, say, undo, shown });
  now.current = { frames, record, say, undo, shown };
  /** A change of the panel that is not saved, kept while the panel is away. */
  const kept = useRef<{ base: CanvasDesignSystem; next: Library; failed: boolean } | null>(null);
  /** The part of the panel that is open. */
  const view = useRef<'colours' | 'text' | 'components'>('colours');
  const [fought, setFought] = useState<Fought | null>(null);
  /** Saves on their way. */
  const [sending, setSending] = useState(0);
  /** What the panel has that the server has not: on its way, or kept there after a save that did not happen. */
  const [panel, report] = useState<Unsent>('saved');
  /** A change whose question was closed without an answer: it is asked about again at the next save. */
  const waiting = useRef<(Later & { byAi: boolean }) | null>(null);
  const askAgain = useCallback(async () => {
    const held = waiting.current;
    if (!held) return;
    waiting.current = null;
    // never an older look over newer work
    if (!(await held.still()))
      return void now.current.say('The update you put off was not made: this was changed since. Update it again.');
    const answer = await new Promise<Answer>((done) => setFought({ byAi: held.byAi, about: held.about, answer: done }));
    setFought(null);
    if (answer === 'later') waiting.current = held;
    if (answer !== 'mine') return;
    // nor over what somebody did while the question was open
    if (await held.still()) await held.redo();
    else now.current.say('The update you put off was not made: this was changed since. Update it again.');
  }, []);
  /** Counts the changes made here, for whoever shows something worked out from them. */
  const [turn, setTurn] = useState(0);
  const key = useCallback(() => ['canvas-design-system', canvasId] as const, [canvasId]);
  const known = useCallback(
    async () => qc.getQueryData<CanvasDesignSystem>(key()) ?? (await fetchDesignSystem(canvasId)),
    [qc, key, canvasId],
  );

  /**
   * Save `next`, made on `base`. When somebody saved since, the person is asked whose to keep.
   */
  const send = useCallback(
    async (base: CanvasDesignSystem, next: Library): Promise<Committed> => {
      const first = base;
      for (;;) {
        try {
          const saved = await saveDesignSystem(canvasId, { ...next, base_rev: base.rev });
          qc.setQueryData(key(), saved);
          now.current.shown(first, saved);
          setTurn((n) => n + 1);
          void askAgain();
          return { kind: 'saved', saved, base };
        } catch (error) {
          const conflict = changedSince(error);
          if (!conflict) return { kind: 'failed' };
          let theirs: CanvasDesignSystem;
          try {
            theirs = await fetchDesignSystem(canvasId);
          } catch {
            return { kind: 'failed' };
          }
          const answer = await new Promise<Answer>((done) => setFought({ byAi: conflict.byAi, answer: done }));
          setFought(null);
          if (answer === 'later') return { kind: 'later', byAi: conflict.byAi };
          if (answer === 'theirs') {
            qc.setQueryData(key(), theirs);
            now.current.shown(first, theirs);
            setTurn((n) => n + 1);
            return { kind: 'theirs', theirs };
          }
          next = keepMine(ownPart(base), next, ownPart(theirs));
          base = theirs;
        }
      }
    },
    [canvasId, qc, key, askAgain],
  );

  const commit = useCallback(
    async (base: CanvasDesignSystem, next: Library): Promise<Committed> => {
      setSending((n) => n + 1);
      try {
        return await send(base, next);
      } finally {
        setSending((n) => n - 1);
      }
    },
    [send],
  );

  /** Record what a save without frames did. */
  const noted = useCallback((done: Committed, join = false) => {
    if (done.kind !== 'saved') return;
    const before = ownPart(done.base);
    const after = ownPart(done.saved);
    if (!sameLibrary(before, after)) now.current.record({ kind: 'library', before, after, frames: [] }, join);
  }, []);

  /**
   * Change the design system and write the frames that go with it, as one step.
   * @param ids - The frames that may be written.
   * @param change - The new design system and the new pages of those frames.
   * @returns Whether it was done.
   */
  const together = useCallback(
    async (
      ids: string[],
      change: (ds: CanvasDesignSystem, pages: Map<string, string>) => { library: Library; pages: Map<string, string> },
      /** Keeps the change for later when the question is closed without an answer. */
      later?: Later,
    ): Promise<{ step: LibraryStep; all: boolean } | null> => {
      let held;
      try {
        held = await hold(now.current.frames, ids);
      } catch (e) {
        now.current.say((e as Error).message);
        return null;
      }
      try {
        const ds = await known();
        const next = change(ds, new Map([...held.pages].map(([id, p]) => [id, p.text])));
        const done = await commit(ds, next.library);
        if (done.kind !== 'saved') {
          if (done.kind === 'failed') now.current.say('Could not save. Nothing was changed. Try again.');
          // the question was closed without an answer: what was asked for is not done, and will not be by itself
          if (done.kind === 'later') {
            const again = later ? ' You are asked again the next time you change them.' : '';
            now.current.say(`Nothing was changed: the shared styles changed meanwhile.${again}`);
            if (later) waiting.current = { byAi: done.byAi, ...later };
          }
          return null;
        }
        // what was done in the open frame while the styles were being saved stays
        held.refresh();
        const pages = change(done.base, new Map([...held.pages].map(([id, p]) => [id, p.text]))).pages;
        const step: LibraryStep = {
          kind: 'library',
          before: ownPart(done.base),
          after: ownPart(done.saved),
          frames: frameSteps(held, pages),
        };
        const writing = held.write(pages);
        now.current.record(step);
        const all = await writing;
        setTurn((n) => n + 1);
        return { step, all };
      } catch {
        now.current.say('That could not be done. Try again.');
        return null;
      } finally {
        await held.release();
      }
    },
    [commit, known],
  );

  /** The frames in which a component is used. */
  const using = useCallback(async (tag: string) => {
    const pages = await pagesOf(now.current.frames);
    return pages.filter((p) => countIn(p.text, tag) > 0);
  }, []);

  /** Say so when something could not even be read, rather than doing nothing. */
  const trying = useCallback(async <T>(job: () => Promise<T>, otherwise: T): Promise<T> => {
    try {
      return await job();
    } catch {
      now.current.say('That could not be done. Try again.');
      return otherwise;
    }
  }, []);

  /**
   * Save an element of the open frame as a component; it becomes its first copy.
   * @returns Whether it was saved.
   */
  const saveAs = useCallback(
    (el: Element, boardId: string, name: string): Promise<boolean> =>
      trying(async () => {
        const id = el.getAttribute('data-kb-id');
        const file = now.current.frames.store().get(boardId);
        const was = file && id !== null ? writtenIn(file.text, Number(id)) : null;
        const ds = await known();
        const vars = ds.tokens.map((t) => `${t.name}: ${t.value};`).join(' ');
        const made = await componentFrom(
          el,
          vars,
          tagFor(
            name,
            ds.components.map((c) => c.tag),
          ),
          name,
        );
        if ('problem' in made) {
          now.current.say(made.problem);
          return false;
        }
        const done = await together([boardId], (fresh, pages) => {
          const own = ownPart(fresh);
          const next = new Map(pages);
          const page = next.get(boardId);
          if (page !== undefined && id !== null)
            try {
              // only while it still is the element that was selected
              if (was !== null && writtenIn(page, Number(id)) === was)
                next.set(boardId, marked(page, Number(id), made.component));
            } catch {
              // the part is not written in the page (a script draws it): the component is saved, the part stays as it is
            }
          return { library: { ...own, components: [...own.components, made.component] }, pages: next };
        });
        return !!done;
      }, false),
    [known, together, trying],
  );

  /**
   * Make every copy of a component look like `el`, which is one of them. A copy nobody changed by hand whose component
   * has changed since is not the one to follow: then every copy takes the component's look.
   *
   * A component from another canvas is not changed here (`el` is `null`): its copies nobody changed take its look.
   */
  const updateCopies = useCallback(
    (tag: string, el: Element | null, boardId?: string) =>
      trying(async () => {
        const ds = await known();
        const old = ds.components.find((c) => c.tag === tag);
        // what is asked for now replaces what was put off
        waiting.current = null;
        if (!old || !isMadeHere(old)) return;
        const borrowed = !ownPart(ds).components.some((c) => c.tag === tag);
        const which = borrowed ? 'behind' : 'every';
        let component = old;
        // the selected copy, when the look is taken from it
        let model: { id: number; written: string | null } | null = null;
        if (!borrowed && el && !isBehind(el, old)) {
          const id = el.getAttribute('data-kb-id');
          const file = boardId ? now.current.frames.store().get(boardId) : undefined;
          if (file && id !== null) model = { id: Number(id), written: writtenIn(file.text, Number(id)) };
          const vars = ds.tokens.map((t) => `${t.name}: ${t.value};`).join(' ');
          const made = await componentFrom(el, vars, tag, old.name);
          if ('problem' in made) return void now.current.say(made.problem);
          component = retaken(old, made.component);
        }
        const stamped = (frame: string, page: string, id: number) => `${frame}\n${writtenIn(page, id)}`;
        const tally = (stamps: string[]) =>
          stamps.reduce((n, k) => n.set(k, (n.get(k) ?? 0) + 1), new Map<string, number>());
        /** Where the selected copy is in its frame's page, while it is as it was when the look was taken. */
        const modelIn = (page: string) => {
          if (!model) return undefined;
          // a copy whose tags cannot be told apart has nothing to be found by: only its place, while that stays so
          if (model.written === null) return writtenIn(page, model.id) === null ? model.id : undefined;
          return copyWritten(page, tag, model.written, model.id);
        };
        /** @param asked - Every copy as it was when a change that was put off was asked for. */
        const apply = async (asked?: ReadonlyMap<string, number>) => {
          const where = await using(tag);
          const asAsked =
            asked ?? tally(where.flatMap((p) => copiesIn(p.text, tag).map((n) => stamped(p.board.id, p.text, n))));
          const stayedIn = new Set<string>();
          let count = 0;
          let left = 0;
          let newer = 0;
          const done = await together(
            where.map((p) => p.board.id),
            (fresh, pages) => {
              const own = ownPart(fresh);
              // the selected copy, only while it still is as it was when the look was taken
              const kept = (id: string, page: string) => (id === boardId ? modelIn(page) : undefined);
              // made late: a copy edited since it was asked for is not written over. One edited to read like
              // another cannot be told from it, so both stay when there are more of a kind than were asked about.
              const skip = new Map(
                [...pages].map(([id, page]) => {
                  if (!asked) return [id, new Set<number>()] as const;
                  const stamps = copiesIn(page, tag).map((n) => [n, stamped(id, page, n)] as const);
                  const have = tally(stamps.map(([, k]) => k));
                  return [
                    id,
                    new Set(stamps.filter(([, k]) => have.get(k)! > (asked.get(k) ?? 0)).map(([n]) => n)),
                  ] as const;
                }),
              );
              const sum = (counted: typeof reached) =>
                [...pages].reduce(
                  (n, [id, page]) => n + counted(page, component, which, kept(id, page), skip.get(id)),
                  0,
                );
              count = sum(reached);
              left = sum(leftAlone);
              newer = [...skip.values()].reduce((n, ids) => n + ids.size, 0);
              stayedIn.clear();
              for (const [id, page] of pages)
                if (skip.get(id)!.size || leftAlone(page, component, which, kept(id, page), skip.get(id)))
                  stayedIn.add(id);
              return {
                library: borrowed
                  ? own
                  : { ...own, components: own.components.map((c) => (c.tag === tag ? component : c)) },
                pages: new Map(
                  [...pages].map(([id, page]) => [id, updated(page, component, which, kept(id, page), skip.get(id))]),
                ),
              };
            },
            // nothing of it needs the frame to be open still
            {
              about: old.name,
              redo: () => trying(() => apply(asAsked), undefined),
              // the component is as it was, and so is the copy its new look was taken from: else that look is old
              still: () =>
                trying(async () => {
                  const same = (await known()).components.find((c) => c.tag === tag);
                  if (!same || stampOf(same) !== stampOf(old)) return false;
                  if (!model) return true;
                  const page = (await using(tag)).find((p) => p.board.id === boardId)?.text;
                  return page !== undefined && modelIn(page) !== undefined;
                }, false),
            },
          );
          // a frame that could not be saved says so itself
          if (!done?.all) return;
          const stayed = (n: number, why: string) =>
            n ? ` ${n} left as ${n === 1 ? 'it is' : 'they are'}: ${why}.` : '';
          const frameNames = where.filter((p) => stayedIn.has(p.board.id)).map((p) => `“${p.board.name}”`);
          const rest =
            stayed(left, 'no place for what you changed') +
            stayed(newer, 'changed or added since you asked') +
            (frameNames.length ? ` See ${frameNames.join(', ')}.` : '');
          now.current.say(
            `${count} ${count === 1 ? 'copy' : 'copies'} updated.${rest}`.replace(/updated\.$/, 'updated'),
            {
              label: 'Undo',
              run: () => now.current.undo(done.step),
            },
          );
        };
        await apply();
      }, undefined),
    [known, together, trying, using],
  );

  /** Delete a component; its copies stay as ordinary elements. */
  const removeComponent = useCallback(
    (tag: string) =>
      trying(async () => {
        waiting.current = null;
        const ds = await known();
        const component = ds.components.find((c) => c.tag === tag);
        if (!component) return;
        if (!ownPart(ds).components.some((c) => c.tag === tag))
          return void now.current.say('This component comes from another canvas. Delete it there.');
        const where = await using(tag);
        const done = await together(
          where.map((p) => p.board.id),
          (fresh, pages) => {
            const own = ownPart(fresh);
            return {
              library: {
                ...own,
                // a component made around copies of this one lets go of them too
                components: own.components.flatMap((c) => (c.tag === tag ? [] : [{ ...c, html: freed(c.html, tag) }])),
              },
              pages: new Map([...pages].map(([id, page]) => [id, loosened(page, component)])),
            };
          },
        );
        if (done?.all)
          now.current.say(`Deleted “${component.name}”. Its copies stay.`, {
            label: 'Undo',
            run: () => now.current.undo(done.step),
          });
      }, undefined),
    [known, together, trying, using],
  );

  /** Take a step back or make it again; see `FramePages.library`. */
  const travel = useCallback(
    async (step: LibraryStep, dir: 'undo' | 'redo', force: boolean): Promise<'done' | 'changed' | 'failed'> => {
      const [from, to] = dir === 'undo' ? (['after', 'before'] as const) : (['before', 'after'] as const);
      let held;
      try {
        held = await hold(
          now.current.frames,
          step.frames.map((f) => f.boardId),
        );
      } catch (e) {
        now.current.say((e as Error).message);
        return 'failed';
      }
      try {
        const ds = await fetchDesignSystem(canvasId);
        const there = ownPart(ds);
        if (!force && !sameLibrary(there, step[from])) return 'changed';
        held.refresh();
        if (!force && step.frames.some((f) => held.pages.get(f.boardId)?.text !== f[from])) return 'changed';
        // over somebody else's change only what this step changed is put back; theirs stays
        const next = force ? keepMine(step[from], step[to], there) : step[to];
        const saved = await saveDesignSystem(canvasId, { ...next, base_rev: ds.rev });
        qc.setQueryData(key(), saved);
        now.current.shown(ds, saved);
        // what was really there is what comes back
        step[from] = there;
        step[to] = ownPart(saved);
        held.refresh();
        const writes = new Map<string, string>();
        let kept = false;
        for (const f of step.frames) {
          const page = held.pages.get(f.boardId)?.text;
          if (page === undefined) continue;
          if (page !== f[from] && !force) kept = true;
          else {
            f[from] = page;
            writes.set(f.boardId, f[to]);
          }
        }
        const writing = held.write(writes);
        if (kept) now.current.say('A frame was changed meanwhile and was left as it is.');
        await writing;
        setTurn((n) => n + 1);
        return 'done';
      } catch (error) {
        if (changedSince(error)) return 'changed';
        now.current.say('Could not undo that. Try again when the connection is back.');
        return 'failed';
      } finally {
        await held.release();
      }
    },
    [canvasId, qc, key],
  );

  /** Whether the server has the shared styles as they are shown. */
  const state: Unsent = fought || panel === 'unsaved' ? 'unsaved' : sending || panel === 'saving' ? 'saving' : 'saved';

  /** The component whose “Update copies” was put off and is still not made, if any. */
  const putOff = useCallback(() => waiting.current?.about ?? null, []);
  const dropPutOff = useCallback(() => void (waiting.current = null), []);

  return {
    commit,
    noted,
    saveAs,
    updateCopies,
    removeComponent,
    travel,
    fought,
    turn,
    kept,
    view,
    state,
    report,
    putOff,
    dropPutOff,
  };
}

export type LibraryApi = ReturnType<typeof useLibrary>;

/**
 * How many copies each component has in the frames, and whether any of them differs from it.
 * @param when - Changes whenever a frame or a component may have changed; `null` while nobody looks.
 */
export function useCopies(
  frames: Frames,
  components: CanvasDesignSystem['components'],
  when: string | null,
): Map<string, Copies> {
  const [copies, setCopies] = useState<Map<string, Copies>>(new Map());
  const now = useRef({ frames, components });
  now.current = { frames, components };
  useEffect(() => {
    if (when === null) return;
    let gone = false;
    // not at every letter typed in a frame
    const timer = window.setTimeout(() => {
      void pagesOf(now.current.frames).then(
        (pages) => {
          if (gone) return;
          setCopies(
            new Map(
              now.current.components.map((c) => {
                let count = 0;
                let differs = false;
                let behind = 0;
                for (const { text } of pages) {
                  count += countIn(text, c.tag);
                  if (!differs && text.includes(COMPONENT))
                    differs = copiesIn(text, c.tag).some((id) => stateOf(text, id, c) !== 'same');
                  if (text.includes(COMPONENT))
                    behind += copiesIn(text, c.tag).filter((id) => stateOf(text, id, c) === 'behind').length;
                }
                return [c.tag, { count, differs, behind }];
              }),
            ),
          );
        },
        () => undefined,
      );
    }, 250);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [when]);
  return copies;
}
