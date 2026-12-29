/** The moves of design/detail/states.json that only a change makes: hover, pressed and first looks are in the CSS. */
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { moves, useFadeAway } from '../ai/release/releaseParts';

const OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/** One move: where it comes from, how long it takes. */
export interface Move {
  frames: (el: HTMLElement) => Keyframe[];
  ms: number;
  delay?: number;
  easing?: string;
}

export const FADE_IN: Move = { ms: 180, frames: () => [{ opacity: 0 }, { opacity: 1 }] };

export const RISE: Move = {
  ms: 240,
  frames: () => [
    { opacity: 0, transform: 'translateY(8px)' },
    { opacity: 1, transform: 'none' },
  ],
};

export const GROW: Move = {
  ms: 180,
  frames: (el) => [
    { height: '0px', overflow: 'clip' },
    { height: `${el.offsetHeight}px`, overflow: 'clip' },
  ],
};

/** What is new in the list comes out of the soft accent. */
export const FRESH: Move = {
  ms: 280,
  delay: 120,
  frames: () => [{ backgroundColor: '#e4ebf9' }, { backgroundColor: '#fff' }],
};

/** A chip that has its answer comes to rest. */
export const SETTLED: Move = {
  ms: 180,
  easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)',
  frames: () => [{ transform: 'scale(0.5)' }, { transform: 'scale(1)' }],
};

/** Plays `move` on `el`; nothing for a person who asked for less motion. */
export function play(el: HTMLElement | null, move: Move) {
  if (!el || !moves() || typeof el.animate !== 'function') return;
  const timing = { duration: move.ms, delay: move.delay ?? 0, easing: move.easing ?? OUT, fill: 'backwards' as const };
  el.animate(move.frames(el), timing);
}

/** Plays what `pick` names when `value` is not what it was; the first look moves nothing. */
export function useChange<T>(ref: RefObject<HTMLElement | null>, value: T, pick: (before: T) => Move | null) {
  const before = useRef(value);
  const choose = useRef(pick);
  choose.current = pick;
  useLayoutEffect(() => {
    const was = before.current;
    if (was === value) return;
    before.current = value;
    const move = choose.current(was);
    if (move) play(ref.current, move);
  }, [ref, value]);
}

/**
 * Fades `el` out in 120 ms and then calls `then`, which takes the person elsewhere. For a person who asked for less
 * motion `then` runs at once.
 */
export function leave(el: HTMLElement | null, then: () => void) {
  if (!el || !moves() || typeof el.animate !== 'function') {
    then();
    return;
  }
  const easing = 'cubic-bezier(0.4, 0, 1, 1)';
  const fade = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing, fill: 'forwards' });
  fade.onfinish = () => {
    then();
    // what stays on the page after all is seen again
    requestAnimationFrame(() => fade.cancel());
  };
}

/** A part that fades where it stood when it leaves the page. */
export function Leaves({ children, grows = false }: Readonly<{ children: ReactNode; grows?: boolean }>) {
  const ref = useRef<HTMLDivElement>(null);
  const opens = useRef(grows);
  useFadeAway(ref);
  useLayoutEffect(() => {
    if (opens.current) play(ref.current, GROW);
  }, []);
  return <div ref={ref}>{children}</div>;
}
