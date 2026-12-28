/**
 * What a person typed and did not send yet. It is kept outside the parts of the page that show it, so it survives a look
 * at another tab, and an answer of the server that comes late changes the words of now, not those of an earlier look.
 */
import { useCallback, useSyncExternalStore } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';

interface Store {
  values: Map<string, unknown>;
  listeners: Set<() => void>;
}

// one store per client, so a test (and a signed-in session) starts with nothing
const stores = new WeakMap<QueryClient, Store>();

function storeOf(client: QueryClient): Store {
  const store = stores.get(client) ?? { values: new Map<string, unknown>(), listeners: new Set<() => void>() };
  stores.set(client, store);
  return store;
}

/**
 * The value kept under `name`, and how to change it: always from what is kept at that moment, so two changes that
 * overlap do not undo each other. `initial` must be the same object each time.
 */
export function useKept<T>(name: string, initial: T): [T, (change: (now: T) => T) => void] {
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
      store.values.set(name, next(read()));
      for (const listener of store.listeners) listener();
    },
    [store, name, read],
  );
  return [value, change];
}
