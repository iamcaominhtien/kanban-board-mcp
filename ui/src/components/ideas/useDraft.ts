import { useCallback, useState } from 'react';

/** What was being written, by place: kept while the app is open, so that a change of tab loses nothing. */
const drafts = new Map<string, string>();

/** Whether something is being written at `key`. */
export const hasDraft = (key: string): boolean => drafts.has(key);

/** Forgets everything that was being written. For tests, which share the module. */
export const forgetDrafts = (): void => drafts.clear();

/**
 * A text being written, which is still there when its field comes back. Empty it once it is saved or thrown away.
 * @param key - Where it is written; undefined for a text that is not kept.
 * @returns The text and its setter, as `useState` does.
 */
export function useDraft(key: string | undefined, initial = ''): [string, (text: string) => void] {
  const [text, setText] = useState(() => (key !== undefined && drafts.get(key)) || initial);
  const write = useCallback(
    (next: string) => {
      setText(next);
      if (key === undefined) return;
      if (next) drafts.set(key, next);
      else drafts.delete(key);
    },
    [key],
  );
  return [text, write];
}
