/** What every character of one Home shares: how it may move, the log of readings and who of them moves. */
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { Movement } from '../settings';
import type { HomeRelease, HomeSnapshot, HomeTicket } from '../types';
import type { CastState } from './cast';
import { follow, nextEnd, type Log, type Seen, type Subject } from './log';
import { Movers } from './movers';

export interface Cast {
  /** What Home does now: the chosen setting, or "still" on battery, a hidden page or with reduced motion. */
  movement: Movement;
  /** Changes with each answer of the board. */
  reading: string;
  log: Log;
  now: number;
  movers: Movers;
}

/** Outside a Home everything stands still. */
export const CastContext = createContext<Cast>({
  movement: 'still',
  reading: '',
  log: new Map(),
  now: 0,
  movers: new Movers(),
});

/** The cast of the Home this is drawn in. */
export const useCast = (): Cast => useContext(CastContext);

/** A card has a character when an AI's run is on it, or an outside AI is at it. */
export const hasRun = (ticket: HomeTicket): boolean =>
  Boolean(ticket.worker) && (ticket.runId !== null || ticket.worker?.kind === 'outside');

/** How the lead of a release stands on its road. */
export function leadState(release: HomeRelease, asked: boolean): CastState {
  if (asked) return 'ask';
  if (release.state === 'paused') return 'rest';
  return release.total > 0 && release.in === release.total ? 'done' : 'work';
}

/** Whether a question of the release itself waits. */
export const releaseAsks = (snapshot: HomeSnapshot): boolean =>
  Boolean(snapshot.questions?.some((q) => q.ticketId === snapshot.release?.key));

function subjectsOf(snapshot: HomeSnapshot): Subject[] {
  const cards = snapshot.columns
    .flatMap((column) => column.tickets)
    .filter(hasRun)
    .map((ticket) => ({
      id: `ticket:${ticket.key}`,
      state: ticket.worker!.state,
      role: ticket.worker!.role,
      done: ticket.tasksDone,
      since: Date.parse(ticket.lastStepAt ?? ticket.startedAt ?? ticket.updatedAt ?? '') || 0,
    }));
  const teams = (snapshot.restingTeams ?? []).map((team) => ({
    id: `team:${team.id}`,
    state: 'rest' as const,
    role: 'lead',
    done: 0,
    since: 0,
  }));
  const release = snapshot.release;
  if (!release) return [...cards, ...teams];
  const state = leadState(release, releaseAsks(snapshot));
  return [...cards, ...teams, { id: 'road', state, role: 'lead', done: release.in, since: 0 }];
}

interface Followed {
  snapshot: HomeSnapshot | null;
  log: Log;
  reading: number;
  /** Home stood still since the last reading: what changed meanwhile is no event. */
  stood: boolean;
}

/** When the run of a ticket last changed, as far as the log knows. */
export const changedAt = (log: Log) => (key: string) => log.get(`ticket:${key}`)?.changedAt ?? 0;

/** The log of one Home: each new answer of the board is followed once. */
export function useCastLog(snapshot: HomeSnapshot | null, movement: Movement): Cast {
  const [followed, setFollowed] = useState<Followed>({ snapshot: null, log: new Map(), reading: 0, stood: false });
  const [, setEnded] = useState(0);
  const [movers] = useState(() => new Movers());
  const still = movement === 'still';
  if (snapshot && snapshot !== followed.snapshot) {
    const quiet = still || followed.stood || followed.snapshot?.project?.id !== snapshot.project?.id;
    const when = { now: Date.now(), beat: performance.now(), quiet };
    const log = follow(followed.log, subjectsOf(snapshot), when);
    setFollowed({ snapshot, log, reading: followed.reading + 1, stood: still });
  } else if (still && !followed.stood) {
    setFollowed({ ...followed, stood: true });
  }

  const now = Date.now();
  const end = nextEnd(followed.log, now);
  useEffect(() => {
    if (end === null) return undefined;
    const timer = setTimeout(() => setEnded((n) => n + 1), Math.max(0, end - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [end]);

  return useMemo(
    () => ({ movement, reading: String(followed.reading), log: followed.log, now, movers }),
    [movement, followed, now, movers],
  );
}

/** A run that ended cheers for a while, then rests; one that was over when Home opened rests. */
export function shownState(state: CastState, seen: Seen | undefined, now: number): CastState {
  return state === 'done' && (seen?.cheerUntil ?? 0) <= now ? 'rest' : state;
}
