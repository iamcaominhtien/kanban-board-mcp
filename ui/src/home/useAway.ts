/**
 * When the person was last at Home, as this computer remembers it (`kb.home.seen`). After an absence "While you were
 * away" shows what changed, for five minutes. The computer's lock screen will say this better (B10).
 */
import { useEffect, useState } from 'react';

export const SEEN_KEY = 'kb.home.seen';
/** Gone longer than this is away, and this long after coming back the news stays. */
const AWAY_MS = 5 * 60_000;
/** How often an open Home notes that it is being looked at. */
const BEAT_MS = 30_000;

interface Seen {
  seenAt: number;
  /** The last absence: when it began and when it ended. */
  awayFrom?: number;
  backAt?: number;
}

/** The last absence, while it is still news. */
export interface Away {
  /** The time it began, as the server reads it. */
  since: string;
  /** When it ended, in milliseconds since 1970. */
  backAt: number;
}

function read(): Seen | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? 'null') as Partial<Seen> | null;
    return typeof value?.seenAt === 'number' ? (value as Seen) : null;
  } catch {
    return null;
  }
}

/** Notes that Home is looked at now, and returns the absence that is still news. */
function beat(now: number): Away | null {
  const before = read();
  const seen: Seen = { ...before, seenAt: now };
  if (before && now - before.seenAt > AWAY_MS) {
    seen.awayFrom = before.seenAt;
    seen.backAt = now;
  }
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // not remembered: no absence is ever noticed
  }
  const { awayFrom, backAt } = seen;
  if (awayFrom === undefined || backAt === undefined || now - backAt > AWAY_MS) return null;
  return { since: new Date(awayFrom).toISOString(), backAt };
}

/** The absence Home tells about; `null` when there is none, or it is old news. */
export function useAway(): Away | null {
  const [away, setAway] = useState<Away | null>(null);
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === 'hidden') return;
      const next = beat(Date.now());
      setAway((old) => (old?.since === next?.since && old?.backAt === next?.backAt ? old : next));
    };
    look();
    const timer = setInterval(look, BEAT_MS);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  return away;
}
