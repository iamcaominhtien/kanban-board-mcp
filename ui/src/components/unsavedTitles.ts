/**
 * Ticket titles that are not saved yet. They outlive the dialog, so closing it over a failed save and opening the
 * ticket again still shows the typed words and offers to save them.
 */
import { useCallback, useSyncExternalStore } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';

export interface UnsavedTitle {
  value: string;
  failed: boolean;
}

// per query client, as the saves that are under way are
const held = new WeakMap<QueryClient, Map<string, UnsavedTitle>>();
const listeners = new Set<() => void>();

/**
 * The unsaved title of one ticket, and how to change that of any.
 * @param ticketId - The ticket on screen.
 * @returns Its unsaved title or null, and `hold`: keeps (or with null drops) a ticket's words; with `only`, just
 *   while the words held are still those, so an older save that ends later changes nothing.
 */
export function useUnsavedTitle(ticketId: string | undefined) {
  const client = useQueryClient();
  const unsaved = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (ticketId ? (held.get(client)?.get(ticketId) ?? null) : null),
  );
  const hold = useCallback(
    (id: string, next: UnsavedTitle | null, only?: string) => {
      const titles = held.get(client) ?? new Map<string, UnsavedTitle>();
      held.set(client, titles);
      if (only !== undefined && titles.get(id)?.value !== only) return;
      if (next) titles.set(id, next);
      else titles.delete(id);
      listeners.forEach((listener) => listener());
    },
    [client],
  );
  return [unsaved, hold] as const;
}
