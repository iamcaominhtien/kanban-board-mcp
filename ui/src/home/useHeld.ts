/** Changes wait while the pointer is on the board, so no card moves away under it. */
import { useEffect, useRef, useState, type FocusEvent } from 'react';
import { REST_MS } from './motion';
import type { HomeColumn } from './types';

/** Each ticket's column and why it is there: what decides where its card stands. */
function placesOf(columns: readonly HomeColumn[]): Map<string, string> {
  return new Map(columns.flatMap((c) => c.tickets.map((t) => [t.key, `${c.status}/${t.why}`])));
}

/**
 * The cards that stayed in their column but stand in another order now: those that changed since, and at least one
 * where the order alone is new.
 */
function reordered(shown: readonly HomeColumn[], latest: readonly HomeColumn[]): number {
  let moved = 0;
  for (const column of latest) {
    const old = shown.find((c) => c.status === column.status)?.tickets ?? [];
    const was = new Map(old.map((t) => [t.key, t]));
    const stayed = column.tickets.filter((t) => was.get(t.key)?.why === t.why);
    const keys = new Set(stayed.map((t) => t.key));
    const order = old.filter((t) => keys.has(t.key));
    if (order.every((t, i) => t.key === stayed[i].key)) continue;
    moved += Math.max(1, stayed.filter((t) => was.get(t.key)?.updatedAt !== t.updatedAt).length);
  }
  return moved;
}

/** How many tickets came, went or changed their place between two answers. */
export function changesBetween(shown: readonly HomeColumn[], latest: readonly HomeColumn[]): number {
  const before = placesOf(shown);
  const after = placesOf(latest);
  const changed = [...after].filter(([key, place]) => before.get(key) !== place).length;
  const gone = [...before.keys()].filter((key) => !after.has(key)).length;
  return changed + gone + reordered(shown, latest);
}

function byKeyboard(target: Element): boolean {
  try {
    return target.matches(':focus-visible');
  } catch {
    return false;
  }
}

/** What the board listens to, so that it knows someone is on it. */
export interface HoldHandlers {
  onPointerEnter: () => void;
  onPointerMove: () => void;
  onPointerLeave: () => void;
  onFocus: (e: FocusEvent) => void;
  onBlur: (e: FocusEvent) => void;
}

/**
 * The columns to draw.
 * @param latest - The columns of the newest answer.
 * @param question - Changes when another project or period is shown: nothing is held back then.
 * @param off - Nothing on the board can be clicked, so there is nothing to hold for.
 */
export function useHeld(latest: HomeColumn[], question: string, off = false) {
  const [pointer, setPointer] = useState(false);
  const [focus, setFocus] = useState(false);
  const rest = useRef<ReturnType<typeof setTimeout>>();
  const shown = useRef({ question, columns: latest });

  useEffect(() => () => clearTimeout(rest.current), []);

  const moved = () => {
    setPointer(true);
    clearTimeout(rest.current);
    rest.current = setTimeout(() => setPointer(false), REST_MS);
  };
  const release = () => {
    clearTimeout(rest.current);
    setPointer(false);
    setFocus(false);
  };
  useEffect(() => {
    if (off) release();
  }, [off]);
  // a line that goes takes the focus with it, and no blur is told of it
  useEffect(() => {
    if (focus && !document.activeElement?.closest('[data-hold]')) setFocus(false);
  }, [focus, latest]);
  const holding = !off && (pointer || focus);
  const waiting = shown.current.question === question ? changesBetween(shown.current.columns, latest) : 0;
  if (!holding || !waiting) shown.current = { question, columns: latest };

  const handlers: HoldHandlers = {
    onPointerEnter: moved,
    onPointerMove: moved,
    onPointerLeave: () => {
      clearTimeout(rest.current);
      setPointer(false);
    },
    onFocus: (e) => setFocus(byKeyboard(e.target)),
    onBlur: (e) => {
      // the board and the line about what waits are one place: "Show now" is reached from a card
      if (!(e.relatedTarget as Element | null)?.closest('[data-hold]')) setFocus(false);
    },
  };
  return { columns: shown.current.columns, waiting: holding ? waiting : 0, pointer, showNow: release, handlers };
}
