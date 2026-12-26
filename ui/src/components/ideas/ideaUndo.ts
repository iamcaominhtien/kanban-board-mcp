import { useQueries } from '@tanstack/react-query';
import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { client } from '../../api/client';

/** How long the server takes a merge back (`MERGE_UNDO_MINUTES`). */
export const MERGE_UNDO_MS = 10 * 60_000;

/** One decision that can be taken back. */
export type Undoable = {
  /** What was decided, for people: `Archived “Sound when a run ends”`. */
  message: string;
  /** The decision's own name, for "Archive undone". */
  did: 'Keep' | 'Park' | 'Archive' | 'Merge' | 'Park all' | 'Move';
  /** The ideas it moved, with the time each move was written: only that very move is taken back. */
  ideas: { id: string; title: string; at: string | null }[];
  /** When it was decided (ms). */
  when: number;
} & ({ kind: 'move' } | { kind: 'merge'; targetId: string; /** Who merged, in this browser. */ by?: string });

export type Merge = Extract<Undoable, { kind: 'merge' }>;

// the merges made in this browser: they outlive the Triage screen, a reload and the window, because they can be undone
// for longer than a visit
const KEY = 'kanbanRecentMerges';
const actor = (): string => {
  try {
    return localStorage.getItem('kanbanActor') || 'user';
  } catch {
    return 'user';
  }
};
const isText = (x: unknown): x is string => typeof x === 'string' && x !== '';
const isMerge = (m: Merge) =>
  m?.kind === 'merge' && [m.targetId, m.message, m.ideas?.[0]?.id, m.ideas?.[0]?.title].every(isText);
const stored = (): Merge[] => {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(all)) return [];
    return all
      .map((m: Merge) => ({ ...m, did: 'Merge' as const }))
      .filter((m: Merge) => isMerge(m) && Date.now() - m.when < MERGE_UNDO_MS);
  } catch {
    return [];
  }
};
let merges: Merge[] = stored();
const listeners = new Set<() => void>();
const show = (next: Merge[]) => {
  merges = next;
  listeners.forEach((tell) => tell());
};
const change = (next: Merge[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(next.filter((m) => Date.now() - m.when < MERGE_UNDO_MS)));
  } catch {
    // no storage: they are offered until the window closes
  }
  show(next);
};
// another window merged or took one back; the ones known here stay the same objects
window.addEventListener('storage', (e) => {
  if (e.key === KEY) show(stored().map((m) => merges.find((known) => same(known, m)) ?? m));
});
const same = (a: Merge, b: Merge) => a.when === b.when && a.ideas[0].id === b.ideas[0].id;

/** Keeps a merge on offer until it is undone or too old. */
export const rememberMerge = (merge: Merge) => change([Object.assign(merge, { by: actor() }), ...merges]);
/** Takes a merge off the offer: it is undone, or the server refused for good. */
export const forgetMerge = (merge: Merge) => change(merges.filter((m) => !same(m, merge)));

function subscribe(tell: () => void) {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
}

/** This person's merges in this browser that can still be undone, newest first. */
export function useRecentMerges(): Merge[] {
  const all = useSyncExternalStore(subscribe, () => merges);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const left = (m: Merge) => m.when + MERGE_UNDO_MS - Date.now();
  const open = all.filter((m) => left(m) > 0 && m.by === actor());
  const next = open.length ? Math.min(...open.map(left)) : 0;
  useEffect(() => {
    if (!next) return;
    const timer = setTimeout(tick, next + 50);
    return () => clearTimeout(timer);
  }, [next]);
  return open;
}

/**
 * The merges the server still has. The browser keeps them by address, so another database served there would be offered
 * a merge it never saw: one whose idea it does not have, or has without that merge, is left out.
 */
export function useStandingMerges(merges: Merge[]): Merge[] {
  const asked = useQueries({
    queries: merges.map((m) => ({
      queryKey: ['mergeOffer', m.ideas[0].id, m.when],
      queryFn: async () =>
        (await client.get<{ mergedIntoId?: string | null }>(`/api/idea-tickets/${m.ideas[0].id}`)).data ?? null,
      retry: false,
    })),
  });
  return merges.filter((m, i) => {
    const { data, error } = asked[i];
    if (data) return data.mergedIntoId === m.targetId;
    return (error as { response?: { status?: number } } | null)?.response?.status !== 404;
  });
}
