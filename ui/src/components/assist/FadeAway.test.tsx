// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FadeAway } from './FadeAway';
import { AWAY_MS, fadeChat } from './motion';

/** A browser that says whether the person wants less motion. */
const wants = (less: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: less }));

const note = (shown: boolean) => <FadeAway>{shown && <p>Board AI is offline.</p>}</FadeAway>;

describe('what leaves the chat', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('fades for 120 ms, out of reach, and then is gone', () => {
    wants(false);
    const { rerender } = render(note(true));
    const words = screen.getByText('Board AI is offline.');
    rerender(note(false));
    // the same words, not drawn anew
    expect(screen.getByText('Board AI is offline.')).toBe(words);
    const away = words.closest('.as-away');
    expect(away?.getAttribute('aria-hidden')).toBe('true');
    expect(away?.hasAttribute('inert')).toBe(true);
    act(() => void vi.advanceTimersByTime(AWAY_MS));
    expect(screen.queryByText('Board AI is offline.')).toBeNull();
  });

  it('is back in reach when it is shown again before it has gone', () => {
    wants(false);
    const { rerender } = render(note(true));
    rerender(note(false));
    rerender(note(true));
    act(() => void vi.advanceTimersByTime(AWAY_MS));
    expect(screen.getByText('Board AI is offline.').closest('.as-away')).toBeNull();
  });

  it('is gone at once for a person who wants no motion', () => {
    wants(true);
    const { rerender } = render(note(true));
    rerender(note(false));
    expect(screen.queryByText('Board AI is offline.')).toBeNull();
  });

  it.each([
    [false, 0],
    [true, 1],
  ])('closes the chat for a link after its fade (less motion: %s)', (less, atOnce) => {
    wants(less);
    document.body.innerHTML = '<aside class="as-dock"></aside>';
    const close = vi.fn();
    fadeChat(close);
    expect(close).toHaveBeenCalledTimes(atOnce);
    act(() => void vi.advanceTimersByTime(AWAY_MS));
    expect(close).toHaveBeenCalledTimes(1);
  });
});
