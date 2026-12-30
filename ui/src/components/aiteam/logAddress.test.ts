import { describe, expect, it } from 'vitest';
import { buildLogLink, daysOf, rangeOf, rangeWords, readLogState } from './logAddress';

describe('the address of the Log tab', () => {
  it('gives back the filters and the open entry it was built from', () => {
    const state = { filters: { member: 'board-ai', action: 'runs', ticket: 'KAN-1' }, entry: 'aud_1' };
    const link = buildLogLink('p1', state, { href: 'http://board.test/?ticket=KAN-2' });
    expect(new URL(link).searchParams.get('ticket')).toBe('KAN-2');
    expect(readLogState(new URL(link).search)).toMatchObject(state);
  });

  it('leaves out what is not valid', () => {
    const read = readLogState('?result=maybe&since=yesterday');
    expect([read.filters.result, read.filters.since, read.entry]).toEqual([undefined, undefined, null]);
  });

  it('knows the choice of days a range came from', () => {
    const now = new Date(2026, 9, 13, 15, 0);
    for (const days of ['today', 'yesterday', '7', '30'] as const) {
      expect(daysOf(rangeOf(days, '', now), now)).toBe(days);
    }
    expect(daysOf(rangeOf('one', '2026-10-01', now), now)).toBe('one');
    expect(daysOf({}, now)).toBe('');
  });

  it('names a range that no choice of days gives', () => {
    const since = new Date(2026, 9, 1, 0, 0).toISOString();
    const until = new Date(2026, 9, 15, 18, 0).toISOString();
    expect(daysOf({ since }, new Date(2026, 9, 20))).toBe('range');
    expect(rangeWords({ since })).toBe('Since 1 October');
    expect(rangeWords({ since, until })).toBe('1 October to 15 October, 18:00');
    expect(rangeWords({ until })).toBe('Before 15 October, 18:00');
  });
});
