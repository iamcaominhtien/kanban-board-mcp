/**
 * What a person typed and did not send yet. It is kept outside the parts of the page that show it, so it survives a look
 * at another tab, and an answer of the server that comes late changes the words of now, not those of an earlier look.
 */
import { useCallback, useSyncExternalStore } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';

interface Store {
  values: Map<string, unknown>;
  /** The names whose value holds words that are nowhere else. */
  unsaved: Set<string>;
  listeners: Set<() => void>;
}

// one store per client, so a test (and a signed-in session) starts with nothing
const stores = new WeakMap<QueryClient, Store>();

function storeOf(client: QueryClient): Store {
  const known = stores.get(client);
  if (known) return known;
  const store: Store = { values: new Map(), unsaved: new Set(), listeners: new Set() };
  stores.set(client, store);
  // closing or reloading the tab is the one way out that takes the words away, so the browser asks first
  window.addEventListener('beforeunload', (e) => {
    if (store.unsaved.size > 0) e.preventDefault();
  });
  return store;
}

/**
 * The value kept under `name`, and how to change it: always from what is kept at that moment, so two changes that
 * overlap do not undo each other. `initial` must be the same object each time. `isUnsaved` tells whether a value holds
 * words that would be lost with the tab; it must be the same function each time.
 */
export function useKept<T>(
  name: string,
  initial: T,
  isUnsaved: (value: T) => boolean,
): [T, (change: (now: T) => T) => void] {
  const store = storeOf(useQueryClient());
  const read = useCallback(
    () => (store.values.has(name) ? (store.values.get(name) as T) : initial),
    [store, name, initial],
  );
  const subscribe = useCallback(
    (listener: () => void) => {
      store.listeners.add(listener);
      return () => {
        store.listeners.delete(listener);
      };
    },
    [store],
  );
  const value = useSyncExternalStore(subscribe, read);
  const change = useCallback(
    (next: (now: T) => T) => {
      const value = next(read());
      store.values.set(name, value);
      if (isUnsaved(value)) store.unsaved.add(name);
      else store.unsaved.delete(name);
      for (const listener of store.listeners) listener();
    },
    [store, name, read, isUnsaved],
  );
  return [value, change];
}
