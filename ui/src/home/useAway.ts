/**
 * When the person was last at Home, as this computer remembers it (`kb.home.seen`). After an absence "While you were
 * away" shows what changed, for five minutes. The computer's lock screen will say this better (B10).
 */
import { useEffect, useState } from 'react';

export const SEEN_KEY = 'kb.home.seen';
/** Gone longer than this is away, and this long after coming back the news stays. */
const AWAY_MS = 5 * 60_000;
/** How often, at most, a sign of the person is noted; also how often old news is looked for. */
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
    if (typeof value?.seenAt !== 'number') return null;
    const whole = typeof value.awayFrom === 'number' && typeof value.backAt === 'number';
    return whole ? (value as Seen) : { seenAt: value.seenAt };
  } catch {
    return null;
  }
}

/** The stored absence, while it is still news. */
function news(seen: Seen | null, now: number): Away | null {
  const { awayFrom, backAt } = seen ?? {};
  if (awayFrom === undefined || backAt === undefined || now - backAt > AWAY_MS) return null;
  return { since: new Date(awayFrom).toISOString(), backAt };
}

/** Notes that the person is at Home now. */
function beat(now: number): void {
  const before = read();
  const seen: Seen = { ...before, seenAt: now };
  if (before && now - before.seenAt > AWAY_MS) {
    // gone again before the last news was over: what it told has not been read for long, so it is told on
    const unread = before.backAt !== undefined && before.seenAt - before.backAt < AWAY_MS;
    seen.awayFrom = unread ? before.awayFrom : before.seenAt;
    seen.backAt = now;
  }
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // not remembered: no absence is ever noticed
  }
}

/** What shows that somebody is there: an open Home on a second screen that nobody touches is not "used". */
const SIGNS = ['pointerdown', 'pointermove', 'keydown'] as const;

/** The absence Home tells about; `null` when there is none, or it is old news. */
export function useAway(): Away | null {
  const [away, setAway] = useState<Away | null>(null);
  useEffect(() => {
    let noted = 0;
    const show = () => {
      const next = news(read(), Date.now());
      setAway((old) => (old?.since === next?.since && old?.backAt === next?.backAt ? old : next));
    };
    const here = () => {
      if (document.visibilityState === 'hidden') return;
      noted = Date.now();
      beat(noted);
      show();
    };
    const sign = () => {
      if (Date.now() - noted >= BEAT_MS) here();
    };
    here();
    // only ends the news: time passing is no sign of the person
    const timer = setInterval(show, BEAT_MS);
    document.addEventListener('visibilitychange', here);
    SIGNS.forEach((name) => window.addEventListener(name, sign));
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', here);
      SIGNS.forEach((name) => window.removeEventListener(name, sign));
    };
  }, []);
  return away;
}
