import { useSyncExternalStore } from 'react';

/** What was being written, by place: kept while the app is open, so that a change of tab loses nothing. */
const drafts = new Map<string, string>();
const listeners = new Set<() => void>();

function set(key: string, text: string | undefined) {
  if (text === undefined) drafts.delete(key);
  else drafts.set(key, text);
  listeners.forEach((tell) => tell());
}
function subscribe(tell: () => void) {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
}

/** Whether something is being written at `key`. */
export const hasDraft = (key: string): boolean => drafts.has(key);
/** What is being written at `key` now; '' for nothing. */
export const readDraft = (key: string): string => drafts.get(key) ?? '';
/** The places something is being written at. */
export const draftKeys = (): string[] => [...drafts.keys()];
/** Forgets everything that was being written. For tests, which share the module. */
export const forgetDrafts = (): void => [...drafts.keys()].forEach((key) => set(key, undefined));

/**
 * A text being written, which is still there when its field comes back. Every field of the same place shows the same.
 * @param key - Where it is written.
 * @param initial - What the field starts with; a text equal to it is nothing to keep.
 * @returns The text, its setter, and `clear` for when it is saved or thrown away. `clear(sent)` leaves a text alone
 * that is no longer the one that was sent.
 */
export function useDraft(
  key: string,
  initial = '',
): [text: string, write: (text: string) => void, clear: (sent?: string) => void] {
  const text = useSyncExternalStore(subscribe, () => drafts.get(key) ?? initial);
  return [
    text,
    (next) => set(key, next === initial ? undefined : next),
    (sent) => {
      if (sent === undefined || drafts.get(key) === sent) set(key, undefined);
    },
  ];
}
