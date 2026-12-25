import type { CanvasDoc } from '../../api/canvases';

const LISTS = ['pages', 'boards', 'notes', 'arrows', 'labels'] as const;
type Item = { id: string; rev: number } & Record<string, unknown>;

/** The plane as a plain copy. */
export function cloneDoc(doc: CanvasDoc): CanvasDoc {
  return JSON.parse(JSON.stringify(doc)) as CanvasDoc;
}

const sameItem = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Whether an item is still as it was made on an older form than `known`: the save must say so, to be asked about. */
const olderThan = (item: Item, known: Item) => item.rev !== undefined && item.rev !== known.rev;

const fieldsOf = (...items: Item[]) => new Set(items.flatMap((i) => Object.keys(i)).filter((k) => k !== 'rev'));

/**
 * An item this person changed from `was` to `mine` without having seen `theirs`, somebody else's newer form of it:
 * their other fields stay. Where both changed the same field, mine is kept with the revision it was made on, so the
 * next save is refused and the person is asked whose to keep.
 */
function ontoTheirs(was: Item, mine: Item, theirs: Item): Item {
  const changed = [...fieldsOf(was, mine)].filter((k) => !sameItem(was[k], mine[k]));
  const out: Record<string, unknown> = { ...theirs };
  for (const k of changed) out[k] = mine[k];
  if (changed.some((k) => !sameItem(theirs[k], was[k]) && !sameItem(theirs[k], mine[k]))) out.rev = was.rev;
  return out as Item;
}

/**
 * After a save: take the server's plane (it holds what other people did meanwhile and the new revisions), but keep
 * what this person changed *while the request was in flight* (compare `sent`, what was sent, with `working`, what is
 * on screen now). Items they added meanwhile stay, items they removed meanwhile stay removed.
 * @param server - The plane the server returned.
 * @param sent - The plane as it was when the save started.
 * @param working - The plane on screen now.
 * @param saved - Ids of the items the request wrote: their new revision is this person's own. Any other item the
 * server holds in a newer form was changed by somebody else.
 */
export function mergeAfterSave(
  server: CanvasDoc,
  sent: CanvasDoc,
  working: CanvasDoc,
  saved: ReadonlySet<string> = new Set(),
): CanvasDoc {
  const out = cloneDoc(server);
  for (const list of LISTS) {
    const srv = out[list] as unknown as Item[];
    const sentMap = new Map((sent[list] as unknown as Item[]).map((i) => [i.id, i]));
    const workMap = new Map((working[list] as unknown as Item[]).map((i) => [i.id, i]));
    for (const [id, w] of workMap) {
      const s = sentMap.get(id);
      const i = srv.findIndex((x) => x.id === id);
      if (!s || !sameItem(s, w)) {
        // one the server does not hold has no revision: it is new again (brought back by an undo)
        let keep = { ...w, rev: i >= 0 ? srv[i].rev : undefined } as unknown as Item;
        if (i >= 0 && s && !saved.has(id) && !sameItem({ ...s, rev: 0 }, { ...srv[i], rev: 0 }))
          keep = ontoTheirs(s, w, srv[i]);
        // typed over somebody's newer words: a newer revision here would save over them without asking
        if (i >= 0 && s && olderThan(w, s)) keep = { ...keep, rev: w.rev };
        if (i >= 0) srv[i] = keep;
        // where the person has it: a page tab brought back returns to its old place
        else if (!s) srv.splice([...workMap.keys()].indexOf(id), 0, keep);
      }
    }
    for (const id of sentMap.keys()) {
      if (!workMap.has(id)) {
        const i = srv.findIndex((x) => x.id === id);
        if (i >= 0) srv.splice(i, 1);
      }
    }
  }
  return out;
}

/**
 * Ids of the items that differ between two planes (to tell a person which frame or note both of them changed).
 * @param a - One plane.
 * @param b - The other.
 */
export function differingIds(a: CanvasDoc, b: CanvasDoc): string[] {
  const out: string[] = [];
  for (const list of LISTS) {
    const am = new Map((a[list] as unknown as Item[]).map((i) => [i.id, i]));
    for (const i of b[list] as unknown as Item[]) {
      const x = am.get(i.id);
      if (!x || !sameItem({ ...x, rev: 0 }, { ...i, rev: 0 })) out.push(i.id);
    }
  }
  return out;
}

/**
 * A plane from the undo history, made ready to save again: its items carry the revisions the server holds *now*
 * (they were older when the snapshot was taken, and an old revision reads as "somebody else changed it"). An item the
 * server no longer has carries none: saving it brings it back.
 * @param old - The plane from the history.
 * @param base - The plane as the server last had it.
 * @param current - The plane on screen. An item there that is still unsaved on an older revision keeps that one.
 */
export function rebaseRevs(old: CanvasDoc, base: CanvasDoc, current: CanvasDoc): CanvasDoc {
  const out = cloneDoc(old);
  for (const list of LISTS) {
    const known = new Map((base[list] as unknown as Item[]).map((i) => [i.id, i]));
    const shown = new Map((current[list] as unknown as Item[]).map((i) => [i.id, i]));
    const items = out[list] as unknown as Item[];
    out[list] = items.map((i) => {
      const server = known.get(i.id);
      const now = shown.get(i.id);
      // back to what the server holds: nothing is left to ask about
      const asHeld = server && sameItem({ ...server, rev: 0 }, { ...i, rev: 0 });
      const rev = server && now && !asHeld && olderThan(now, server) ? now.rev : server?.rev;
      return { ...i, rev: rev as number };
    }) as never;
  }
  return out;
}

/**
 * Whether the server's item holds everything the person set on theirs. The order of the fields, the revision and what
 * only the server writes (the initials on a new note) do not count.
 */
export function holds(server: unknown, mine: unknown): boolean {
  const a = server as Item;
  return Object.entries(mine as Item).every(([k, v]) => k === 'rev' || (k === 'by' && !v) || sameItem(a[k], v));
}

/** The pages that have something different on them in two forms of a canvas. */
export function changedPages(a: CanvasDoc, b: CanvasDoc): string[] {
  const ids = new Set([...differingIds(a, b), ...differingIds(b, a)]);
  const on = new Set<string>();
  for (const doc of [a, b]) {
    for (const p of doc.pages) if (ids.has(p.id)) on.add(p.id);
    for (const list of ['boards', 'notes', 'arrows', 'labels'] as const)
      for (const i of doc[list]) if (ids.has(i.id)) on.add(i.page);
  }
  return [...on];
}
