// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEAVE_MS, move, useLeaving } from './motion';

const rows = (...ids: string[]) => ids.map((id) => ({ id }));

/** A browser that says whether the person wants less motion. */
const wants = (less: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: less }));

describe('the moves of the panel', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'startViewTransition');
  });

  const list = () => renderHook(({ ids }) => useLeaving(rows(...ids)), { initialProps: { ids: ['a', 'b', 'c'] } });

  it('keeps a row that left in its place for as long as it moves out', () => {
    wants(false);
    const { result, rerender } = list();
    rerender({ ids: ['a', 'c'] });
    expect(result.current).toEqual([{ id: 'a' }, { id: 'b', leaving: true }, { id: 'c' }]);
    act(() => void vi.advanceTimersByTime(LEAVE_MS));
    expect(result.current).toEqual(rows('a', 'c'));
  });

  it('keeps no row for a person who wants no motion', () => {
    wants(true);
    const { result, rerender } = list();
    rerender({ ids: ['a'] });
    expect(result.current).toEqual(rows('a'));
  });

  it.each([
    [false, 1],
    [true, 0],
  ])('asks the browser to fade between two views unless less motion is wanted (%s)', (less, times) => {
    wants(less);
    const transition = vi.fn((change: () => void) => change());
    Object.assign(document, { startViewTransition: transition });
    const change = vi.fn();
    move(change);
    expect(change).toHaveBeenCalledOnce();
    expect(transition).toHaveBeenCalledTimes(times);
  });

  it('changes at once where the browser has no view transition', () => {
    wants(false);
    const change = vi.fn();
    move(change);
    expect(change).toHaveBeenCalledOnce();
  });
});
