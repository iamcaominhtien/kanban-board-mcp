/** Changes wait while the pointer is on the board, so no card moves away under it. */
import { useEffect, useRef, useState, type FocusEvent } from 'react';
import { REST_MS } from './motion';
import type { HomeColumn } from './types';

/** Each ticket's column and why it is there: what decides where its card stands. */
function placesOf(columns: readonly HomeColumn[]): Map<string, string> {
  return new Map(columns.flatMap((c) => c.tickets.map((t) => [t.key, `${c.status}/${t.why}`])));
}

/** How many tickets came, went or changed their place between two answers. */
export function changesBetween(shown: readonly HomeColumn[], latest: readonly HomeColumn[]): number {
  const before = placesOf(shown);
  const after = placesOf(latest);
  const changed = [...after].filter(([key, place]) => before.get(key) !== place).length;
  return changed + [...before.keys()].filter((key) => !after.has(key)).length;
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
 */
export function useHeld(latest: HomeColumn[], question: string) {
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
  const holding = pointer || focus;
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
      if (!e.currentTarget.contains(e.relatedTarget)) setFocus(false);
    },
  };
  return { columns: shown.current.columns, waiting: holding ? waiting : 0, showNow: release, handlers };
}
