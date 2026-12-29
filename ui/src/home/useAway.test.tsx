// @vitest-environment jsdom
/** When Home counts the person as away, and for how long it tells what changed. */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SEEN_KEY, useAway } from './useAway';

const NOW = Date.parse('2026-10-14T14:32:00Z');
const MINUTE = 60_000;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('while the person was away', () => {
  it('is nothing on a first visit, nor after a short one', () => {
    expect(renderHook(useAway).result.current).toBeNull();
    window.localStorage.setItem(SEEN_KEY, JSON.stringify({ seenAt: NOW - 4 * MINUTE }));
    expect(renderHook(useAway).result.current).toBeNull();
  });

  it('begins when Home was last looked at, survives a reload, and goes after five minutes', async () => {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify({ seenAt: NOW - 130 * MINUTE }));
    const absence = { since: new Date(NOW - 130 * MINUTE).toISOString(), backAt: NOW };
    const first = renderHook(useAway);
    expect(first.result.current).toEqual(absence);
    await wait(4 * MINUTE);
    first.unmount();
    const second = renderHook(useAway);
    expect(second.result.current).toEqual(absence);
    await wait(2 * MINUTE);
    expect(second.result.current).toBeNull();
  });

  it('starts afresh from what it cannot read', () => {
    window.localStorage.setItem(SEEN_KEY, 'not json');
    expect(renderHook(useAway).result.current).toBeNull();
  });
});
