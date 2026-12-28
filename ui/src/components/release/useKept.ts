/** State that stays while its owner is off the page: the words a person typed survive a look at another tab. */
import { useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';

// one store per client, so a test (and a signed-in session) starts with nothing
const stores = new WeakMap<QueryClient, Map<string, unknown>>();

/** `useState` whose value comes back when a part named `name` is shown again. */
export function useKept<T>(name: string, initial: T): [T, (next: T) => void] {
  const client = useQueryClient();
  const store = stores.get(client) ?? new Map<string, unknown>();
  stores.set(client, store);
  const [value, setValue] = useState<T>(() => (store.has(name) ? (store.get(name) as T) : initial));
  const keep = (next: T) => {
    store.set(name, next);
    setValue(next);
  };
  return [value, keep];
}
