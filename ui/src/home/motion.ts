/**
 * Every time and curve of what moves on Home, in this one place: how the figures move is not settled yet, so a change
 * to it is made here.
 *
 * Nothing moves by itself on battery, with reduced motion or on a hidden page, whatever is chosen. With "Calm" only a
 * character that something happened to moves (`characters/`); "Still" stops that too.
 */
import { useEffect, useState } from 'react';
import type { Movement } from './settings';

/** The loop of a star and the moon: the approved motion, all strips on one beat (`desk.css`). */
export const STAR_LOOP = { frames: 16, ms: 2000 } as const;

/** How long one change of the board takes, in milliseconds, and its curve (`states.json`, `tokens.css`). */
export const MOVE = {
  /** A card goes across to another column. */
  travel: { ms: 420, easing: 'cubic-bezier(0.45, 0, 0.2, 1)' },
  /** The column it left closes up. */
  settle: { ms: 280, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' },
  enter: { ms: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  leave: { ms: 240, easing: 'cubic-bezier(0.4, 0, 1, 1)' },
  /** Many changes at once: the board fades out, and the new one fades in. */
  fadeOut: { ms: 120, easing: 'cubic-bezier(0.4, 0, 1, 1)' },
  fadeIn: { ms: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  /** A button takes its colour, its ring or its shadow. */
  tint: { ms: 120, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  /** A row of widgets is given or taken back: the cards go, then come. */
  rowOut: { ms: 600, easing: 'cubic-bezier(0.4, 0, 1, 1)' },
  rowIn: { ms: 600, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  /** A widget that was moved comes to rest. */
  drop: { ms: 280, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' },
  /** A widget added to the shelf comes down into its place. */
  place: { ms: 600, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
} as const;

/** This many changes at once cross-fade instead of travelling. */
export const MANY_CHANGES = 6;
/** Changes that waited under the pointer are played when it has rested this long. */
export const REST_MS = 10_000;
/** How long "… opens in the app" stays when the app does not come to the front. */
export const OPENING_MS = 3000;

const REDUCED = '(prefers-reduced-motion: reduce)';

/** Whether the system asks for less movement. */
export const reducedMotion = (): boolean => window.matchMedia?.(REDUCED).matches ?? false;

interface Battery extends EventTarget {
  charging: boolean;
}

type WithBattery = Navigator & { getBattery?: () => Promise<Battery> };

/**
 * How Home may move now.
 * @param chosen - What the person chose.
 * @returns `still` on battery, on a hidden page and with reduced motion, else the choice.
 */
export function useStill(chosen: Movement): Movement {
  const [hidden, setHidden] = useState(() => document.visibilityState === 'hidden');
  const [battery, setBattery] = useState(false);
  const [reduced, setReduced] = useState(reducedMotion);

  useEffect(() => {
    const seen = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', seen);
    const query = window.matchMedia?.(REDUCED);
    const asked = () => setReduced(reducedMotion());
    query?.addEventListener?.('change', asked);
    return () => {
      document.removeEventListener('visibilitychange', seen);
      query?.removeEventListener?.('change', asked);
    };
  }, []);

  useEffect(() => {
    let live = true;
    let source: Battery | undefined;
    const read = () => setBattery(source?.charging === false);
    (navigator as WithBattery)
      .getBattery?.()
      .then((found) => {
        if (!live) return;
        source = found;
        source.addEventListener('chargingchange', read);
        read();
      })
      .catch(() => undefined);
    return () => {
      live = false;
      source?.removeEventListener('chargingchange', read);
    };
  }, []);

  return hidden || battery || reduced ? 'still' : chosen;
}
