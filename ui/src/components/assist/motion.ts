/** The moves of the panel (design/detail: motion of desk.* and suggestion.*), all off when the person wants none. */
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

/** How long a row that leaves takes, in milliseconds. */
export const LEAVE_MS = 180;

/** How long what leaves the chat takes, in milliseconds. */
export const AWAY_MS = 120;

/** Whether the person has not asked for less motion. */
export const animated = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === false;

/** Closes the chat for a link that leaves it, once the chat has faded out; at once for a person who wants no motion. */
export function fadeChat(close: () => void) {
  const dock = document.querySelector('.as-dock');
  if (!dock || !animated()) {
    close();
    return;
  }
  dock.classList.add('is-leaving');
  setTimeout(close, AWAY_MS);
}

/**
 * Makes a change of what shows so that the old view fades out and the new one in (the browser's view transition);
 * at once where the browser has none, or the person wants no motion.
 */
export function move(change: () => void) {
  if (!animated() || !document.startViewTransition) change();
  else document.startViewTransition(() => flushSync(change));
}

export type Leaving<T> = T & { leaving?: boolean };

const NONE: { item: never; at: number }[] = [];

/** `items`, and for {@link LEAVE_MS} each one that has just left the list, in the place it had and marked so. */
export function useLeaving<T extends { id: string }>(items: T[]): Leaving<T>[] {
  const ids = items.map((i) => i.id).join(' ');
  const [held, setHeld] = useState<{ ids: string; items: T[]; gone: { item: T; at: number }[] }>({
    ids,
    items,
    gone: NONE,
  });
  // said while rendering, so that a row that leaves is not away for one frame first
  if (held.ids !== ids) {
    const here = new Set(items.map((i) => i.id));
    const left = held.items.flatMap((item, at) => (here.has(item.id) ? [] : [{ item, at }]));
    setHeld({ ids, items, gone: left.length && animated() ? left : NONE });
  }
  useEffect(() => {
    if (!held.gone.length) return;
    const timer = setTimeout(() => setHeld((now) => ({ ...now, gone: NONE })), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [held.gone]);

  const shown: Leaving<T>[] = [...items];
  for (const { item, at } of held.gone) {
    if (!items.some((i) => i.id === item.id)) shown.splice(at, 0, { ...item, leaving: true });
  }
  return shown;
}
