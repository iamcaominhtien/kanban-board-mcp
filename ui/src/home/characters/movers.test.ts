import { describe, expect, it, vi } from 'vitest';
import { Movers } from './movers';

const names = (movers: Movers, n: number) =>
  Array.from({ length: n }, (_, i) => `c${i}`).filter((id) => movers.has(id));

describe('who moves', () => {
  it('is six of twenty: those that changed last', () => {
    const movers = new Movers();
    for (let i = 0; i < 20; i += 1) movers.wish(`c${i}`, { changedAt: i, order: i });
    expect(names(movers, 20)).toEqual(['c14', 'c15', 'c16', 'c17', 'c18', 'c19']);
  });

  it('is the lowest tickets among equals', () => {
    const movers = new Movers();
    for (let i = 0; i < 8; i += 1) movers.wish(`c${i}`, { changedAt: 0, order: i });
    expect(names(movers, 8)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'c5']);
  });

  it('gives a place that is given up to the next, and tells who listens only when it changes', () => {
    const movers = new Movers();
    const listener = vi.fn();
    const stop = movers.subscribe(listener);
    const leave = Array.from({ length: 7 }, (_, i) => movers.wish(`c${i}`, { changedAt: 0, order: i }));
    expect(listener).toHaveBeenCalledTimes(6);
    leave[0]();
    expect(movers.has('c6')).toBe(true);
    stop();
  });
});
