// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScreenNumber } from './ScreenNumber';
import boot from '../../public/boot.js?raw';
import index from '../../index.html?raw';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the big number on a screen', () => {
  it('has no splash of the app over it, not even before the page is up', () => {
    const splash = document.body.appendChild(document.createElement('div'));
    splash.id = 'kb-splash';
    render(<ScreenNumber number="1" />);
    expect(document.getElementById('kb-splash')).toBeNull();
    // what runs before the first paint says the same to the styles of index.html
    window.history.replaceState(null, '', '/?home=1&number=1');
    new Function(boot)();
    expect(document.documentElement.dataset.splash).toBe('none');
    window.history.replaceState(null, '', '/?home=1&screen=s1');
    new Function(boot)();
    expect(document.documentElement.dataset.splash).not.toBe('none');
    window.history.replaceState(null, '', '/');
    expect(index).toMatch(/html\[data-splash='none'\] \.kb-splash \{\s*display: none;/);
  });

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

  it('fades at the time the app gives, also when the page was up late', () => {
    vi.useFakeTimers();
    render(<ScreenNumber number="2" until={Date.now() + 1000} />);
    const card = screen.getByText('2');
    act(() => vi.advanceTimersByTime(999));
    expect(card.className).not.toContain('gone');
    act(() => vi.advanceTimersByTime(1));
    expect(card.className).toContain('gone');
  });
});
