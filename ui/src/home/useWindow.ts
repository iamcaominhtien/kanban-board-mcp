/** What Home takes from its window: the design box and the time of day. */
import { useEffect, useState } from 'react';
import { boxOf, type Box } from './layout';

const read = (): Box => boxOf(window.innerWidth, window.innerHeight, window.electronAPI?.getZoomFactor?.() ?? 1);

/** The design box of the window as it is. */
export function useBox(): Box {
  const [box, setBox] = useState(read);
  useEffect(() => {
    const resized = () => setBox(read());
    window.addEventListener('resize', resized);
    return () => window.removeEventListener('resize', resized);
  }, []);
  return box;
}

/** How often the minutes on the cards are counted again. */
const TICK_MS = 30_000;

/**
 * The time, for the minutes on the cards. It is read again with each new answer and twice a minute, never each second.
 * @param answer - Anything that changes with a new answer.
 */
export function useNow(answer: unknown): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') setNow(Date.now());
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [answer]);
  return now;
}
