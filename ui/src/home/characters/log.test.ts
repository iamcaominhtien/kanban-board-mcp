import { describe, expect, it } from 'vitest';
import { CALM_MS, CHEER_MS, loopMs, type CastState } from './cast';
import { CALM_SLACK_MS, calmUntil, follow, nextEnd, type Subject } from './log';

const run = (state: CastState, over: Partial<Subject> = {}): Subject => ({
  id: 'ticket:KAN-1',
  state,
  role: 'developer',
  done: 0,
  since: 100,
  ...over,
});
const at = (now: number, quiet = false) => ({ now, beat: now, quiet });
const seen = (log: ReturnType<typeof follow>) => log.get('ticket:KAN-1')!;

describe('the log of readings', () => {
  it('counts no event in the first reading, except none that is a question', () => {
    const first = follow(new Map(), [run('work')], at(1000, true));
    expect(seen(first)).toMatchObject({ eventAt: 0, changedAt: 100, cheerUntil: 0 });
    expect(nextEnd(first, 1000)).toBeNull();
  });

  it('counts a step, a question, a failure and an end as something happening', () => {
    const first = follow(new Map(), [run('work')], at(1000, true));
    for (const next of [run('work', { done: 1 }), run('ask'), run('stuck'), run('done'), run('rest')]) {
      expect(seen(follow(first, [next], at(2000))).eventAt).toBe(2000);
    }
    expect(seen(follow(first, [run('work')], at(2000))).eventAt).toBe(0);
  });

  it('lets "Calm" move for whole loops of about 4 s after an event', () => {
    const first = follow(new Map(), [run('work')], at(1000, true));
    for (const state of ['ask', 'done', 'stuck', 'rest'] as const) {
      const after = seen(follow(first, [run(state)], at(2000)));
      const length = calmUntil(after) - 2000 - CALM_SLACK_MS;
      expect(length % loopMs(state)).toBe(0);
      expect(length).toBeGreaterThanOrEqual(3500);
      expect(length).toBeLessThanOrEqual(5000);
      expect(Math.abs(length - CALM_MS)).toBeLessThan(loopMs(state));
    }
  });

  it('cheers for 5 s from the end of the loop that runs, only when it sees the run end', () => {
    const first = follow(new Map(), [run('work')], at(1000, true));
    const done = follow(first, [run('done')], at(2000));
    const loop = loopMs('work');
    expect(seen(done).cheerUntil).toBe(2000 + (loop - (2000 % loop)) + CHEER_MS);
    expect(seen(follow(done, [run('done')], at(4000))).cheerUntil).toBe(seen(done).cheerUntil);
    expect(seen(follow(new Map(), [run('done')], at(2000))).cheerUntil).toBe(0);
    expect(seen(follow(first, [run('done')], at(2000, true))).cheerUntil).toBe(0);
  });

  it('keeps a character that is not in a reading', () => {
    const first = follow(new Map(), [run('work')], at(1000, true));
    expect(follow(first, [], at(2000)).has('ticket:KAN-1')).toBe(true);
  });
});
