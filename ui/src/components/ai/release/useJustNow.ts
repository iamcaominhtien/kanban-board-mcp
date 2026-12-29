/** Which rows of a release changed a moment ago by somebody else, and which are new. */
import { useEffect, useRef, useState } from 'react';
import type { Release, ReleaseTicket } from '../../../types/aiReleases';
import type { JustNow } from './ReleaseRow';

const SHOWN_MS = 10_000;
/** A join answers after up to 25 seconds: what changes until then is still this person's own doing. */
const MINE_MS = 60_000;

/** A move that only a person makes; what the board and the teams do shows in the chip. */
function byAPerson(before: ReleaseTicket, now: ReleaseTicket): boolean {
  if (before.state === now.state) return false;
  if (now.state === 'moved_out') return true;
  return (
    (before.state === 'moved_out' || before.state === 'set_aside') &&
    (now.state === 'waiting' || now.state === 'at_work')
  );
}

/** The marks by ticket, each for ten seconds. `mine`: when this window last did something with a ticket. */
export function useJustNow(release: Release | undefined, mine: ReadonlyMap<string, number>) {
  const [marks, setMarks] = useState<Record<string, JustNow>>({});
  const last = useRef<Release | undefined>(undefined);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  useEffect(() => {
    const before = last.current;
    last.current = release;
    if (!before || !release || before.key !== release.key) return;
    const old = new Map(before.tickets.map((t) => [t.key, t]));
    const news: Record<string, JustNow> = {};
    for (const ticket of release.tickets) {
      const was = old.get(ticket.key);
      const own = Date.now() - (mine.get(ticket.key) ?? 0) < MINE_MS;
      if (!was) news[ticket.key] = 'added';
      else if (!own && byAPerson(was, ticket)) news[ticket.key] = 'changed';
    }
    const keys = Object.keys(news);
    if (!keys.length) return;
    setMarks((all) => ({ ...all, ...news }));
    timers.current.push(
      window.setTimeout(
        () => setMarks((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !keys.includes(key)))),
        SHOWN_MS,
      ),
    );
  }, [release, mine]);
  return marks;
}
