/** What the list of Needs you shows while rows come and go under a person's hand. */
import type { Question } from '../../../types/questions';

export interface ListMemory {
  /** The first answer has arrived: what comes after it is "new". */
  loaded: boolean;
  /** The cards of the list, in the order they stand. */
  shown: Question[];
  /** New rows held back while the pointer or the focus is in Needs you. */
  held: ReadonlySet<string>;
  /** Cards that have said their last and left. */
  gone: ReadonlySet<string>;
  /** Rows that arrived lately: they are marked "New". */
  fresh: ReadonlySet<string>;
}

export const EMPTY_MEMORY: ListMemory = {
  loaded: false,
  shown: [],
  held: new Set(),
  gone: new Set(),
  fresh: new Set(),
};

const sameRows = (a: Question[], b: Question[]) => a.length === b.length && a.every((row, i) => row === b[i]);

/** The server's rows in its order, with the cards that left its list kept at the places they had. */
function merge(shown: Question[], rows: Question[], held: ReadonlySet<string>, gone: ReadonlySet<string>): Question[] {
  const listed = new Set(rows.map((q) => q.id));
  // a card that left is not brought back by a late row, unless its question is open again
  const next = rows.filter((q) => !held.has(q.id) && (q.state === 'open' || !gone.has(q.id)));
  shown.forEach((old, i) => {
    if (!listed.has(old.id) && !gone.has(old.id)) next.splice(Math.min(i, next.length), 0, old);
  });
  return next;
}

/** `rows` with those that have a card already in the order the cards stand in, the others where the server put them. */
function inPlace(shown: Question[], rows: Question[]): Question[] {
  const byId = new Map(rows.map((q) => [q.id, q]));
  const stands = shown.flatMap((old) => byId.get(old.id) ?? []);
  const known = new Set(stands.map((q) => q.id));
  return rows.map((q) => (known.has(q.id) ? (stands.shift() as Question) : q));
}

/**
 * The memory after the server sent `rows`; the same object when nothing changed. `reading`: the pointer or the focus
 * is in the list, so a new card, or a new order, would move what is about to be clicked.
 */
export function remember(memory: ListMemory, rows: Question[], reading: boolean): ListMemory {
  const known = new Set(memory.shown.map((q) => q.id));
  const arrived = memory.loaded ? rows.filter((q) => !known.has(q.id) && !memory.held.has(q.id)) : [];
  let { held, fresh } = memory;
  if (arrived.length) {
    const ids = arrived.map((q) => q.id);
    if (reading) held = new Set([...held, ...ids]);
    else fresh = new Set([...fresh, ...ids]);
  }
  const shown = merge(memory.shown, reading ? inPlace(memory.shown, rows) : rows, held, memory.gone);
  const same = memory.loaded && held === memory.held && fresh === memory.fresh && sameRows(shown, memory.shown);
  return same ? memory : { ...memory, loaded: true, held, fresh, shown };
}

/** The held rows take their places and are marked "New". */
export function showHeld(memory: ListMemory, rows: Question[]): ListMemory {
  if (!memory.held.size) return memory;
  const held = new Set<string>();
  const fresh = new Set([...memory.fresh, ...memory.held]);
  return { ...memory, held, fresh, shown: merge(memory.shown, rows, held, memory.gone) };
}

/** A card has left the list. */
export function leave(memory: ListMemory, id: string): ListMemory {
  return {
    ...memory,
    gone: new Set([...memory.gone, id]),
    shown: memory.shown.filter((q) => q.id !== id),
  };
}
