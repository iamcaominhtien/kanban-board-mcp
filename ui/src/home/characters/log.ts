/**
 * What each character was last seen doing, kept from reading to reading: it says who changed last, what happened to
 * whom, and who cheers. Pure, so it can be tested with plain readings.
 */
import { calmLoops, CHEER_MS, loopMs, type CastState } from './cast';

/** One character of a reading. */
export interface Subject {
  /** `ticket:KAN-1`, `road` or `team:<id>`. */
  id: string;
  state: CastState;
  role: string;
  /** Steps done: one more is an event. */
  done: number;
  /** When the server says it last changed, in milliseconds; 0 when it does not say. */
  since: number;
}

export interface Seen {
  state: CastState;
  role: string;
  done: number;
  changedAt: number;
  /** When something last happened to it while the page was open and allowed to move; 0 for never. */
  eventAt: number;
  /** Until when a run that ended is shown cheering; 0 for not. */
  cheerUntil: number;
}

export type Log = ReadonlyMap<string, Seen>;

/** The states a run can arrive at that count as something happening. */
const ARRIVALS = new Set<CastState>(['ask', 'done', 'stuck', 'rest']);

interface When {
  /** The clock the readings are stamped with, in milliseconds. */
  now: number;
  /** The page's own animation clock: every loop starts at a multiple of its length. */
  beat: number;
  /** The first reading, or the first after Home stood still: nothing "happened" in it. */
  quiet: boolean;
}

function happened(before: Seen | undefined, subject: Subject): boolean {
  if (!before) return subject.state === 'ask';
  if (before.state !== subject.state) return ARRIVALS.has(subject.state);
  return subject.done > before.done;
}

/** A change is seen at the end of the loop that runs (`cast.md`), so the cheer is counted from then. */
function cheerOf(before: Seen | undefined, subject: Subject, { now, beat, quiet }: When): number {
  if (subject.state !== 'done') return 0;
  if (before?.state === 'done') return before.cheerUntil;
  if (!before || quiet) return 0;
  const loop = loopMs(before.state);
  return now + (loop - (beat % loop)) + CHEER_MS;
}

function seenOf(before: Seen | undefined, subject: Subject, when: When): Seen {
  const changed = !before || before.state !== subject.state || before.role !== subject.role;
  const event = !when.quiet && happened(before, subject);
  let changedAt = before?.changedAt ?? subject.since;
  // a finished step is something happening, not a change of who works
  if (before && changed) changedAt = when.now;
  return {
    state: subject.state,
    role: subject.role,
    done: subject.done,
    changedAt,
    eventAt: event ? when.now : (before?.eventAt ?? 0),
    cheerUntil: cheerOf(before, subject, when),
  };
}

/** The log after a reading. A character that is not in the reading keeps its place: it may come back. */
export function follow(last: Log, subjects: readonly Subject[], when: When): Log {
  const next = new Map(last);
  for (const subject of subjects) next.set(subject.id, seenOf(last.get(subject.id), subject, when));
  return next;
}

/** Until when "Calm" lets a character move after what happened to it. */
export const calmUntil = (seen: Seen): number =>
  seen.eventAt ? seen.eventAt + calmLoops(seen.state) * loopMs(seen.state) + CALM_SLACK_MS : 0;

/** The sheet may still be loading when the event is read: the loops end by themselves within this. */
export const CALM_SLACK_MS = 500;

/** The next moment after `now` at which something ends by itself; `null` for none. */
export function nextEnd(log: Log, now: number): number | null {
  let soonest: number | null = null;
  for (const seen of log.values()) {
    for (const end of [seen.cheerUntil, calmUntil(seen)]) {
      if (end > now && (soonest === null || end < soonest)) soonest = end;
    }
  }
  return soonest;
}
