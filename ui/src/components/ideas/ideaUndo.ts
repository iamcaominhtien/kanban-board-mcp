import { useEffect, useState, useSyncExternalStore } from 'react';

/** How long the server takes a merge back (`MERGE_UNDO_MINUTES`). */
export const MERGE_UNDO_MS = 10 * 60_000;

/** One decision that can be taken back. */
export type Undoable = {
  /** What was decided, for people: `Archived “Sound when a run ends”`. */
  message: string;
  /** The ideas it moved, with the time each move was written: only that very move is taken back. */
  ideas: { id: string; title: string; at: string | null }[];
  /** When it was decided (ms). */
  when: number;
} & ({ kind: 'move' } | { kind: 'merge'; targetId: string });

export type Merge = Extract<Undoable, { kind: 'merge' }>;

// the merges made in this window: they outlive the Triage screen, because they can be undone for longer than a visit
let merges: Merge[] = [];
const listeners = new Set<() => void>();
const change = (next: Merge[]) => {
  merges = next;
  listeners.forEach((tell) => tell());
};

/** Keeps a merge on offer until it is undone or too old. */
export const rememberMerge = (merge: Merge) => change([merge, ...merges]);
/** Takes a merge off the offer: it is undone, or the server refused for good. */
export const forgetMerge = (merge: Merge) => change(merges.filter((m) => m !== merge));

function subscribe(tell: () => void) {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
}

/** The merges of this window that can still be undone, newest first. */
export function useRecentMerges(): Merge[] {
  const all = useSyncExternalStore(subscribe, () => merges);
  const [, tick] = useState(0);
  const left = (m: Merge) => m.when + MERGE_UNDO_MS - Date.now();
  const open = all.filter((m) => left(m) > 0);
  const next = open.length ? Math.min(...open.map(left)) : 0;
  useEffect(() => {
    if (!next) return;
    const timer = setTimeout(() => tick((n) => n + 1), next + 50);
    return () => clearTimeout(timer);
  }, [next]);
  return open;
}
