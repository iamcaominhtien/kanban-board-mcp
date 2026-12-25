/**
 * One undo history for the plane and for frames.
 *
 * A step records only the items it changed, so another person's change keeps the rest of the history usable. When the
 * thing a step is about to put back was changed since (by somebody else, an AI, or another tab), undo does nothing and
 * says so; the caller asks, then either forces the step or drops it.
 */
import type { CanvasBoard, CanvasDoc, DesignComponent, DesignToken } from '../../../api/canvases';
import { COMING } from './source';
import { byText } from './order';

const LISTS = ['pages', 'boards', 'notes', 'arrows', 'labels'] as const;
/** The lists of the canvas file. */
export type ListName = (typeof LISTS)[number];
/** One page tab, frame, note, arrow or label. */
export type Item = { id: string; rev?: number } & Record<string, unknown>;

/** One item before and after a step; `null` means it was not there. */
export interface ItemChange {
  list: ListName;
  id: string;
  before: Item | null;
  after: Item | null;
  /** Where a removed item stood in its list, so that it returns there (the order of page tabs). */
  index?: number;
}
export interface PlaneStep {
  kind: 'plane';
  changes: ItemChange[];
}
/** A hand edit inside a frame: one of its text files before and after. */
export interface FrameStep {
  kind: 'frame';
  boardId: string;
  path: string;
  before: string;
  after: string;
  /** Names the step through undo and redo, for what the open frame remembers about it. */
  tag?: number;
}
/** A shared style that was changed for everything that uses it. */
export interface SharedStep {
  kind: 'shared';
  /** `--accent` */
  name: string;
  before: string;
  after: string;
  /** In the frame it was changed from, the element gave up its own value in the same step. */
  frame?: FrameStep;
}
/** What of the design system is this canvas's own. */
export interface Library {
  source_canvas_id: string | null;
  tokens: DesignToken[];
  shared_css: string;
  components: DesignComponent[];
}
/** A change made under "Shared styles": the styles and components before and after, and the frames written with it. */
export interface LibraryStep {
  kind: 'library';
  before: Library;
  after: Library;
  frames: FrameStep[];
}
/** Something only the server can take back: a frame brought back to an earlier version. */
export interface ServerStep {
  kind: 'server';
  /** Takes it back (`undo`) or does it again; `gone` when it must not be done any more, `failed` to try later. */
  run: (dir: 'undo' | 'redo') => Promise<'done' | 'gone' | 'failed'>;
}
export type Step = PlaneStep | FrameStep | SharedStep | LibraryStep | ServerStep;

/** What is on the canvas at the moment of an undo or a redo. */
export interface Now {
  doc: CanvasDoc;
  /** The text of a frame's file now; needed only for frame steps. */
  frameText?: (boardId: string, path: string) => string | undefined;
  /** What the shared style of the step was a moment ago, when that is known. */
  shared?: string;
}

/** Something a step would replace although it was changed since the step was made. */
export interface Changed {
  /** `shared`: a shared style, `id` being its name in the page. */
  list: ListName | 'frame' | 'shared' | 'library';
  id: string;
  /** Their change is in other fields than the step's, so it stays even when the step is forced. */
  stays?: boolean;
  /** The step takes the item away, whatever was done to it since. */
  takes?: boolean;
}

export type Outcome =
  | { kind: 'none' }
  | { kind: 'conflict'; step: Step; changed: Changed[] }
  | {
      kind: 'done';
      doc: CanvasDoc;
      frame?: { boardId: string; path: string; text: string; tag?: number };
      shared?: { name: string; value: string };
    };

const LIMIT = 100;

/** Writes a box that waits anew, from its tag. `null` takes it out. */
export type Settle = (tag: string) => string | null;

/** The tag of the box `mark` in a page. */
function boxIn(page: string, mark: string): string | undefined {
  const at = page.indexOf(`${COMING}="${mark}"`);
  if (at < 0) return undefined;
  const start = /<img(?=[\s/])/gi;
  const value = /=\s*(?:"[^"]*"|'[^']*'|[^\s>]*)/y;
  for (let m = start.exec(page); m && m.index < at; m = start.exec(page)) {
    // to the end of the tag; a value may hold `>`, `<img` or a lone quote
    let i = m.index + 4;
    while (i < page.length && page[i] !== '>') {
      value.lastIndex = i;
      i += value.exec(page)?.[0].length ?? 1;
    }
    if (i > at) return page.slice(m.index, i + 1);
    start.lastIndex = i;
  }
  return undefined;
}

/** The same item, whatever order its keys came in and whatever revision it carries. */
export function sameItem(a: Item | null, b: Item | null): boolean {
  const stable = (v: unknown, top: boolean): string => {
    if (Array.isArray(v)) return `[${v.map((x) => stable(x, false)).join(',')}]`;
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      return `{${Object.keys(o)
        .filter((k) => o[k] !== undefined && !(top && k === 'rev'))
        .sort(byText)
        .map((k) => `${k}:${stable(o[k], false)}`)
        .join(',')}}`;
    }
    return JSON.stringify(v) ?? 'null';
  };
  return stable(a, true) === stable(b, true);
}

/** The fields that differ between two forms of an item (its revision aside). */
function changedKeys(a: Item, b: Item): string[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  keys.delete('rev');
  return [...keys].filter((k) => !sameItem({ id: '', v: a[k] }, { id: '', v: b[k] }));
}

/** `current` with only the fields that differ between `from` and `to` set as `to` has them. */
function patched(current: Item, from: Item, to: Item): Item {
  const out: Item = { ...current };
  for (const k of changedKeys(from, to)) {
    if (to[k] === undefined) delete out[k];
    else out[k] = to[k];
  }
  return out;
}

/** The item with the server's record of a frame's content, as `board` has it. */
function withContent(item: Item, board: CanvasBoard): Item {
  const out: Item = { ...item };
  const now = board as unknown as Item;
  for (const k of ['kind', 'content', 'aiSavedBy', 'aiChanged']) {
    if (now[k] === undefined) delete out[k];
    else out[k] = now[k];
  }
  return out;
}

const itemsOf = (doc: CanvasDoc, list: ListName) => doc[list] as unknown as Item[];
const find = (doc: CanvasDoc, list: ListName, id: string): Item | null =>
  itemsOf(doc, list).find((i) => i.id === id) ?? null;

/** What changed between two planes, item by item. */
export function diffDocs(before: CanvasDoc, after: CanvasDoc): ItemChange[] {
  const out: ItemChange[] = [];
  for (const list of LISTS) {
    const old = new Map(itemsOf(before, list).map((i) => [i.id, i]));
    const places = new Map(itemsOf(before, list).map((i, at) => [i.id, at]));
    for (const item of itemsOf(after, list)) {
      const was = old.get(item.id) ?? null;
      if (!sameItem(was, item)) out.push({ list, id: item.id, before: was, after: item });
      old.delete(item.id);
    }
    for (const [id, was] of old) out.push({ list, id, before: was, after: null, index: places.get(id) });
  }
  return out;
}

const noop = (step: Step): boolean => {
  if (step.kind === 'plane') return step.changes.every((c) => sameItem(c.before, c.after));
  if (step.kind === 'library') return !step.frames.length && JSON.stringify(step.before) === JSON.stringify(step.after);
  if (step.kind === 'server') return false;
  return step.before === step.after && (step.kind === 'frame' || !step.frame || noop(step.frame));
};

/** The hand edit in a step, if it has one. */
const own = (step: Step): FrameStep | undefined =>
  step.kind === 'frame' ? step : step.kind === 'shared' ? step.frame : undefined;

/** The undo and redo stacks of one open canvas. */
export class CanvasHistory {
  private done: Step[] = [];
  private undone: Step[] = [];

  canUndo(): boolean {
    return this.done.some((s) => !noop(s));
  }

  canRedo(): boolean {
    return this.undone.some((s) => !noop(s));
  }

  /** The step the next undo or redo is about. */
  next(dir: 'undo' | 'redo'): Step | undefined {
    const from = dir === 'undo' ? this.done : this.undone;
    for (let i = from.length - 1; i >= 0; i--) if (!noop(from[i])) return from[i];
    return undefined;
  }

  /**
   * Fold one more hand edit into the step `tag` (arrow keys pressed in a row).
   * @returns Whether the step was the last one made, so that it could be done.
   */
  mergeFrame(tag: number, after: string): boolean {
    const step = this.done[this.done.length - 1];
    if (step?.kind !== 'frame' || step.tag !== tag) return false;
    step.after = after;
    this.undone = [];
    return true;
  }

  /**
   * Write the box `mark` of a picture anew in every page undo and redo can bring back: its picture arrived, or it does
   * not come. A step that then does nothing is forgotten.
   * @param tag - The step that made the box, or gave it its mark.
   * @returns The page as it is then, and whether nothing was done in the frame since; `null` when the step is gone.
   */
  settleFrame(tag: number, mark: string, to: Settle): { boardId: string; text: string; last: boolean } | null {
    const all = [...this.done, ...[...this.undone].reverse()];
    const at = all.findIndex((s) => own(s)?.tag === tag);
    const step = at < 0 ? undefined : own(all[at]);
    if (!step) return null;
    const { boardId } = step;
    // a box taken out goes with the line it came in
    const made = boxIn(step.after, mark);
    const line = !!made && step.after.replace(`${made}\n`, '') === step.before;
    const settled = (page: string) => {
      const tag = boxIn(page, mark);
      if (!tag) return page;
      const now = to(tag);
      const old = now === null && line && page.includes(`${tag}\n`) ? `${tag}\n` : tag;
      return page.replace(old, () => now ?? '');
    };
    const mine = (s: Step) => own(s)?.boardId === boardId;
    const last = !all.slice(at + 1).some(mine) && at < this.done.length;
    const next = all.slice(this.done.length).find(mine);
    const was = this.done.filter(mine).pop();
    for (const s of all.slice(at).filter(mine)) {
      const f = own(s)!;
      [f.before, f.after] = [settled(f.before), settled(f.after)];
    }
    const text = was ? own(was)!.after : own(next!)!.before;
    const does = (s: Step) => !mine(s) || !noop(s);
    this.done = this.done.filter(does);
    this.undone = this.undone.filter(does);
    return { boardId, text, last };
  }

  /**
   * Record that a shared style was changed, together with the step `tag` in the frame that was made for it.
   */
  share(step: SharedStep, tag?: number): SharedStep {
    const last = this.done[this.done.length - 1];
    const own = last?.kind === 'frame' && tag !== undefined && last.tag === tag ? last : undefined;
    if (own) this.done.pop();
    const made = { ...step, frame: own };
    this.open(made);
    return made;
  }

  /**
   * Fold a change of the shared styles into the step before it, when both are only styles and one follows the other.
   */
  joinLibrary(step: LibraryStep): boolean {
    const last = this.done[this.done.length - 1];
    if (last?.kind !== 'library' || last.frames.length || step.frames.length) return false;
    if (JSON.stringify(last.after) !== JSON.stringify(step.before)) return false;
    last.after = step.after;
    this.undone = [];
    return true;
  }

  /** Every page text of a frame that undo and redo can bring back. */
  textsOf(boardId: string): string[] {
    return [...this.done, ...this.undone]
      .flatMap((s) => (s.kind === 'library' ? s.frames : [own(s)]))
      .flatMap((f) => (f?.boardId === boardId ? [f.before, f.after] : []));
  }

  /** Take back the step being made (a drag that was cancelled): the plane as it was, and nothing to redo. */
  cancel(now: Now): CanvasDoc | null {
    const step = this.done[this.done.length - 1];
    if (!step) return null;
    if (noop(step)) {
      this.done.pop();
      return null;
    }
    const undone = [...this.undone];
    const out = this.undo(now, true, step);
    this.undone = undone;
    return out.kind === 'done' ? out.doc : null;
  }

  /** Whether nothing was done, undone or redone since this step. */
  isLast(step: Step | null): boolean {
    return !!step && this.done[this.done.length - 1] === step;
  }

  /** Add a step. A step that changes nothing is not one. */
  record(step: Step): Step | null {
    if (noop(step)) return null;
    this.open(step);
    return step;
  }

  /** The step made last; `undefined` when there is none. */
  last(): Step | undefined {
    return this.done[this.done.length - 1];
  }

  /** Add a step that was made right after `after`, before the steps that came since. Redo is left as it is. */
  insert(step: Step, after: Step | undefined): void {
    if (noop(step)) return;
    this.done.splice(after ? this.done.lastIndexOf(after) + 1 : 0, 0, step);
    if (this.done.length > LIMIT) this.done.shift();
  }

  /** Start a step that `extend` fills, for a drag that reports many positions. */
  open(step: Step = { kind: 'plane', changes: [] }): Step {
    this.done.push(step);
    if (this.done.length > LIMIT) this.done.shift();
    this.undone = [];
    return step;
  }

  /** Fold further changes into the last step. */
  extend(changes: ItemChange[]): void {
    const step = this.done[this.done.length - 1];
    if (step?.kind !== 'plane') return;
    for (const c of changes) {
      const had = step.changes.find((x) => x.list === c.list && x.id === c.id);
      if (had) had.after = c.after;
      else step.changes.push({ ...c });
    }
  }

  /**
   * The app changed an item itself (the server tidied a value, a height was measured): steps that remember the old
   * form now remember the new one, so it does not read as somebody else's change.
   */
  absorb(changes: ItemChange[]): void {
    for (const step of [...this.done, ...this.undone]) {
      if (step.kind !== 'plane') continue;
      for (const c of step.changes) {
        for (const n of changes) {
          if (c.list !== n.list || c.id !== n.id || !n.before) continue;
          if (sameItem(c.after, n.before)) c.after = n.after;
          if (sameItem(c.before, n.before)) c.before = n.after;
        }
      }
    }
  }

  /**
   * This person wrote a frame's content: the steps remember the frame as it is now, so that their own save does not
   * read as somebody else's change. A copy they have worked in is no longer something undo takes away.
   */
  saved(board: CanvasBoard): void {
    for (const step of this.done)
      if (step.kind === 'plane')
        step.changes = step.changes.filter((c) => c.before !== null || c.list !== 'boards' || c.id !== board.id);
    for (const step of [...this.done, ...this.undone]) {
      if (step.kind !== 'plane') continue;
      for (const c of step.changes) {
        if (c.list !== 'boards' || c.id !== board.id) continue;
        if (c.before) c.before = withContent(c.before, board);
        if (c.after) c.after = withContent(c.after, board);
      }
    }
  }

  /** Forget the removal of items that were brought back another way ("Recently deleted"). */
  forgetRemoved(ids: string[]): void {
    const gone = new Set(ids);
    for (const step of this.done) {
      if (step.kind === 'plane') step.changes = step.changes.filter((c) => c.after !== null || !gone.has(c.id));
    }
    this.done = this.done.filter((s) => !noop(s));
  }

  /**
   * Take back the last step, or the step given.
   * @param force - Replace what was changed since the step ("Undo anyway").
   */
  undo(now: Now, force = false, only?: Step): Outcome {
    return this.move(this.done, this.undone, 'before', 'after', now, force, only);
  }

  /** Make the last undone step again. */
  redo(now: Now, force = false, only?: Step): Outcome {
    return this.move(this.undone, this.done, 'after', 'before', now, force, only);
  }

  /** What the hand edit in a step would replace that was changed since; nothing is done. */
  clash(step: Step, dir: 'undo' | 'redo', now: Now): Changed[] {
    const frame = own(step);
    if (!frame || now.frameText?.(frame.boardId, frame.path) === frame[dir === 'undo' ? 'after' : 'before']) return [];
    return [{ list: 'frame', id: frame.boardId }];
  }

  /** "Keep their change": drop the step that could not be undone (or redone); earlier steps stay. */
  drop(step: Step): void {
    this.done = this.done.filter((s) => s !== step);
    this.undone = this.undone.filter((s) => s !== step);
  }

  /** Put another step in the place of one that is still there. */
  replace(step: Step, by: Step): void {
    this.done = this.done.map((s) => (s === step ? by : s));
    this.undone = this.undone.map((s) => (s === step ? by : s));
  }

  private move(
    from: Step[],
    to: Step[],
    target: 'before' | 'after',
    expected: 'before' | 'after',
    now: Now,
    force: boolean,
    only?: Step,
  ): Outcome {
    while (!only && from.length && noop(from[from.length - 1])) from.pop();
    const step = only ?? from[from.length - 1];
    const at = step ? from.lastIndexOf(step) : -1;
    if (!step || at < 0) return { kind: 'none' };

    // written by the caller, which has looked for changes of others first
    if (step.kind === 'library' || step.kind === 'server') {
      from.splice(at, 1);
      to.push(step);
      return { kind: 'done', doc: now.doc };
    }

    if (step.kind !== 'plane') {
      const frame = own(step);
      const shared = step.kind === 'shared' ? { shared: { name: step.name, value: step[target] } } : {};
      const current = frame && now.frameText?.(frame.boardId, frame.path);
      const changed = force ? [] : this.clash(step, target === 'before' ? 'undo' : 'redo', now);
      if (changed.length) return { kind: 'conflict', step, changed };
      const made = frame && { ...frame, [expected]: current ?? frame[expected] };
      from.splice(at, 1);
      to.push(step.kind === 'shared' ? { ...step, [expected]: now.shared ?? step[expected], frame: made } : made!);
      return {
        kind: 'done',
        doc: now.doc,
        ...(frame ? { frame: { boardId: frame.boardId, path: frame.path, text: frame[target], tag: frame.tag } } : {}),
        ...shared,
      };
    }

    const changed: Changed[] = [];
    for (const c of step.changes) {
      const current = find(now.doc, c.list, c.id);
      const was = c[expected];
      if (sameItem(current, was)) continue;
      const theirs = current && was && c[target] ? changedKeys(was, current) : null;
      const mine = theirs && c.before && c.after ? changedKeys(c.before, c.after) : [];
      changed.push({
        list: c.list,
        id: c.id,
        stays: !!theirs && !theirs.some((k) => mine.includes(k)),
        takes: !!current && c[target] === null,
      });
    }
    // taking a page away takes what is on it: things others put there since are a change too
    const inStep = new Set(step.changes.map((c) => c.id));
    for (const c of step.changes) {
      if (c.list !== 'pages' || c[target] !== null) continue;
      for (const list of ['boards', 'notes', 'labels'] as const) {
        for (const i of itemsOf(now.doc, list)) {
          if (i.page === c.id && !inStep.has(i.id)) changed.push({ list, id: i.id, takes: true });
        }
      }
    }
    // taking a frame or a note away takes the arrows drawn to it since: that is a change to ask about too
    const leaving = new Set(
      step.changes.filter((c) => (c.list === 'boards' || c.list === 'notes') && c[target] === null).map((c) => c.id),
    );
    const joined = (itemsOf(now.doc, 'arrows') as (Item & { from: string; to: string })[]).filter(
      (a) => !inStep.has(a.id) && (leaving.has(a.from) || leaving.has(a.to)),
    );
    for (const a of joined) changed.push({ list: 'arrows', id: a.id, takes: true });
    if (changed.length && !force) return { kind: 'conflict', step, changed };

    const doc = { ...now.doc };
    for (const list of LISTS) (doc[list] as unknown) = [...itemsOf(now.doc, list)];
    const made: ItemChange[] = [];
    for (const c of step.changes) {
      const items = itemsOf(doc, c.list);
      const index = items.findIndex((i) => i.id === c.id);
      const current = index < 0 ? null : items[index];
      let next = c[target];
      if (next === null) {
        if (index >= 0) items.splice(index, 1);
      } else if (current) {
        // only what the step changed: the rest may be somebody else's by now
        const was = c[expected];
        next = was ? patched(current, was, next) : { ...next };
        items[index] = next;
      } else items.splice(c.index ?? items.length, 0, { ...next });
      made.push({ ...c, [expected]: current, [target]: next, index: index < 0 ? c.index : index });
    }
    for (const a of joined) {
      const items = itemsOf(doc, 'arrows');
      const index = items.findIndex((i) => i.id === a.id);
      if (index >= 0) items.splice(index, 1);
      // kept in the step made, so that going the other way draws it again
      made.push({ list: 'arrows', id: a.id, before: null, after: null, [expected]: a, index });
    }
    // an arrow whose frame or note is gone by now is not put back: the server would refuse the whole save
    const ends = new Set([...doc.boards, ...doc.notes].map((i) => i.id));
    const dangling = new Set(doc.arrows.filter((a) => !ends.has(a.from) || !ends.has(a.to)).map((a) => a.id));
    if (dangling.size) {
      doc.arrows = doc.arrows.filter((a) => !dangling.has(a.id));
      made.splice(0, made.length, ...made.filter((c) => c.list !== 'arrows' || !dangling.has(c.id)));
    }
    from.splice(at, 1);
    to.push({ kind: 'plane', changes: made });
    return { kind: 'done', doc };
  }
}
