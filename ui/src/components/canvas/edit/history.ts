/**
 * One undo history for the plane and for frames.
 *
 * A step records only the items it changed, so another person's change keeps the rest of the history usable. When the
 * thing a step is about to put back was changed since (by somebody else, an AI, or another tab), undo does nothing and
 * says so; the caller asks, then either forces the step or drops it.
 */
import type { CanvasBoard, CanvasDoc } from '../../../api/canvases';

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
export type Step = PlaneStep | FrameStep;

/** What is on the canvas at the moment of an undo or a redo. */
export interface Now {
  doc: CanvasDoc;
  /** The text of a frame's file now; needed only for frame steps. */
  frameText?: (boardId: string, path: string) => string | undefined;
}

/** Something a step would replace although it was changed since the step was made. */
export interface Changed {
  list: ListName | 'frame';
  id: string;
  /** Their change is in other fields than the step's, so it stays even when the step is forced. */
  stays?: boolean;
  /** The step takes the item away, whatever was done to it since. */
  takes?: boolean;
}

export type Outcome =
  | { kind: 'none' }
  | { kind: 'conflict'; step: Step; changed: Changed[] }
  | { kind: 'done'; doc: CanvasDoc; frame?: { boardId: string; path: string; text: string; tag?: number } };

const LIMIT = 100;

/** What a step put into the page, or `''` when it did something else. */
function addedText({ before, after }: FrameStep): string {
  let i = 0;
  while (i < before.length && before[i] === after[i]) i++;
  const added = after.slice(i, i + Math.max(0, after.length - before.length));
  return before.slice(0, i) + added + before.slice(i) === after ? added : '';
}

/** The one tag that differs between two pages, before and after, and which of its kind it is on the page. */
function changedTag(before: string, after: string): { from: string; to: string; nth: number } | null {
  if (before === after) return null;
  const least = Math.min(before.length, after.length);
  let head = 0;
  while (head < least && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < least - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  const start = before.lastIndexOf('<', head);
  const close = before.indexOf('>', before.length - tail);
  if (start < 0 || close < 0) return null;
  const from = before.slice(start, close + 1);
  let nth = 0;
  for (let i = before.indexOf(from); i >= 0 && i < start; i = before.indexOf(from, i + 1)) nth++;
  return { from, to: after.slice(start, close + 1 + after.length - before.length), nth };
}

/** The same item, whatever order its keys came in and whatever revision it carries. */
export function sameItem(a: Item | null, b: Item | null): boolean {
  const stable = (v: unknown, top: boolean): string => {
    if (Array.isArray(v)) return `[${v.map((x) => stable(x, false)).join(',')}]`;
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      return `{${Object.keys(o)
        .filter((k) => o[k] !== undefined && !(top && k === 'rev'))
        .sort()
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
  for (const k of ['kind', 'content', 'ai_saved_by']) {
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

const noop = (step: Step) =>
  step.kind === 'frame' ? step.before === step.after : step.changes.every((c) => sameItem(c.before, c.after));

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
   * Fold one more hand edit into the step `tag` (arrow keys pressed in a row, a picture that arrived).
   * @param before - The page before this edit. With it an older step can take the edit too, when every page made since
   *   still holds what was changed.
   * @returns `'last'` when the step was the last one made, `'older'` when it was not, `null` when it could not be done.
   */
  mergeFrame(tag: number, after: string, before?: string): 'last' | 'older' | null {
    const step = this.done[this.done.length - 1];
    if (step?.kind === 'frame' && step.tag === tag && (before === undefined || !this.undone.length)) {
      step.after = after;
      this.undone = [];
      return 'last';
    }
    const at = this.done.findIndex((s) => s.kind === 'frame' && s.tag === tag);
    if (before === undefined || at < 0) return null;
    const change = changedTag(before, after);
    return change && this.rewrite(at, change.from, change.to, change.nth, after) ? 'older' : null;
  }

  /** Put `to` for the piece `from` in the step `at` and all pages made after it, or change nothing. */
  private rewrite(at: number, from: string, to: string, nth: number, now?: string): boolean {
    const first = this.done[at] as FrameStep;
    const mine = (s: Step): s is FrameStep => s.kind === 'frame' && s.boardId === first.boardId;
    const later = [...this.done.slice(at + 1), ...this.undone].filter(mine);
    const swap = (text: string): string | null => {
      let i = -1;
      for (let n = 0; n <= nth; n++) if ((i = text.indexOf(from, i + 1)) < 0) return null;
      return text.slice(0, i) + to + text.slice(i + from.length);
    };
    const start = swap(first.after);
    const made = later.map((s) => [swap(s.before), swap(s.after)] as const);
    if (start === null || made.some(([b, a]) => b === null || a === null)) return false;
    const last = this.done.slice(at + 1).filter(mine).length;
    if (now !== undefined && (last ? made[last - 1][1] : start) !== now) return false;
    first.after = start;
    later.forEach((s, i) => ([s.before, s.after] = made[i] as [string, string]));
    return true;
  }

  /**
   * Take back a hand edit that came to nothing (a picture that was refused), as if it was never made: the page without
   * it. `null` when what was done since does not allow that.
   */
  dropFrame(tag: number): { boardId: string; text: string; last: boolean } | null {
    const at = this.done.findIndex((s) => s.kind === 'frame' && s.tag === tag);
    const step = this.done[at];
    if (step?.kind !== 'frame') return null;
    const { boardId, before } = step;
    const same = (s: Step) => s.kind === 'frame' && s.boardId === boardId;
    if (![...this.done.slice(at + 1), ...this.undone].some(same)) {
      this.done.splice(at, 1);
      return { boardId, text: before, last: true };
    }
    const added = addedText(step);
    if (!added || !this.rewrite(at, added, '', 0)) return null;
    this.done.splice(at, 1);
    const now = this.done.filter(same).pop();
    const made = this.done.slice(at).some(same);
    return { boardId, text: made && now?.kind === 'frame' ? now.after : before, last: false };
  }

  /**
   * What the hand edit `tag` put in was taken out again before it was whole (a picture given up on its way): no undo or
   * redo shows it any more. `false` when nothing was changed.
   */
  dropGone(tag: number): boolean {
    const all = [...this.done, ...[...this.undone].reverse()];
    const at = all.findIndex((s) => s.kind === 'frame' && s.tag === tag);
    const step = all[at];
    if (step?.kind !== 'frame') return false;
    const added = addedText(step);
    if (!added) return false;
    const without = (text: string) => {
      const i = text.indexOf(added);
      return i < 0 ? text : text.slice(0, i) + text.slice(i + added.length);
    };
    for (const s of all.slice(at + 1))
      if (s.kind === 'frame' && s.boardId === step.boardId) [s.before, s.after] = [without(s.before), without(s.after)];
    this.drop(step);
    this.done = this.done.filter((s) => !noop(s) || s.kind === 'plane');
    this.undone = this.undone.filter((s) => !noop(s) || s.kind === 'plane');
    return true;
  }

  /** Every page text of a frame that undo and redo can bring back. */
  textsOf(boardId: string): string[] {
    return [...this.done, ...this.undone].flatMap((s) =>
      s.kind === 'frame' && s.boardId === boardId ? [s.before, s.after] : [],
    );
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

  /** Add a step. A step that changes nothing is not one. */
  record(step: Step): Step | null {
    if (noop(step)) return null;
    this.open(step);
    return step;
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
  redo(now: Now, force = false): Outcome {
    return this.move(this.undone, this.done, 'after', 'before', now, force);
  }

  /** "Keep their change": drop the step that could not be undone (or redone); earlier steps stay. */
  drop(step: Step): void {
    this.done = this.done.filter((s) => s !== step);
    this.undone = this.undone.filter((s) => s !== step);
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

    if (step.kind === 'frame') {
      const current = now.frameText?.(step.boardId, step.path);
      if (current !== step[expected] && !force) {
        return { kind: 'conflict', step, changed: [{ list: 'frame', id: step.boardId }] };
      }
      const made: FrameStep = { ...step, [expected]: current ?? step[expected] };
      from.splice(at, 1);
      to.push(made);
      return {
        kind: 'done',
        doc: now.doc,
        frame: { boardId: step.boardId, path: step.path, text: step[target], tag: step.tag },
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
