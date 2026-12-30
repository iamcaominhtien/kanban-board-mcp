// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScreenNumber } from './ScreenNumber';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the big number on a screen', () => {
  it('stands for three seconds and then fades', () => {
    vi.useFakeTimers();
    const { container } = render(<ScreenNumber number="2" />);
    const card = () => container.querySelector('.screen-num')!;
    expect(card().textContent).toBe('2');
    expect(card().classList.contains('gone')).toBe(false);
    act(() => vi.advanceTimersByTime(3000));
    expect(card().classList.contains('gone')).toBe(true);
    // the page is see-through: only the card is drawn
    expect(document.documentElement.style.background).toBe('transparent');
  });
});
