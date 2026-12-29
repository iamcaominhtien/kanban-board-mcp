// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FADE_IN, FRESH, GROW, Leaves, RISE, SETTLED, leave, useChange, type Move } from './moves';

const animate = vi.fn();
let reduced = false;

beforeEach(() => {
  reduced = false;
  // jsdom has no animations: what a browser would be asked to play is what is looked at
  Object.assign(document, { getAnimations: () => [] });
  Object.assign(HTMLElement.prototype, { animate });
  Object.assign(window, { matchMedia: () => ({ matches: reduced }) });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  Reflect.deleteProperty(document, 'getAnimations');
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  Reflect.deleteProperty(window, 'matchMedia');
});

function Part({ value, move }: Readonly<{ value: string; move: Move }>) {
  const ref = useRef<HTMLDivElement>(null);
  useChange(ref, value, () => move);
  return <div ref={ref}>{value}</div>;
}

const timings = () => animate.mock.calls.map((call) => call[1] as { duration: number; delay: number; easing: string });

describe('the moves of the plan page', () => {
  it.each([
    ['fade in', FADE_IN, 180, 0],
    ['rise', RISE, 240, 0],
    ['fresh', FRESH, 280, 120],
    ['settled', SETTLED, 180, 0],
  ])('%s: only on a change, with the time of states.json', (_, move, ms, delay) => {
    const view = render(<Part value="a" move={move} />);
    view.rerender(<Part value="a" move={move} />);
    expect(animate).not.toHaveBeenCalled();
    view.rerender(<Part value="b" move={move} />);
    expect(timings()).toEqual([expect.objectContaining({ duration: ms, delay })]);
  });

  it('nothing plays for a person who asked for less motion', () => {
    reduced = true;
    const view = render(<Part value="a" move={GROW} />);
    view.rerender(<Part value="b" move={GROW} />);
    expect(animate).not.toHaveBeenCalled();
  });

  it('what takes the person elsewhere fades out first, in 120 ms', () => {
    const fade: { onfinish?: () => void; cancel: () => void } = { cancel: vi.fn() };
    animate.mockReturnValue(fade);
    const then = vi.fn();
    leave(document.body, then);
    expect(animate.mock.calls[0][0]).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    expect(timings()).toEqual([expect.objectContaining({ duration: 120, fill: 'forwards' })]);
    expect(then).not.toHaveBeenCalled();
    fade.onfinish?.();
    expect(then).toHaveBeenCalledOnce();
  });

  it('with less motion it goes at once', () => {
    reduced = true;
    const then = vi.fn();
    leave(document.body, then);
    expect(then).toHaveBeenCalledOnce();
    expect(animate).not.toHaveBeenCalled();
  });

  it('a part that leaves fades where it stood, and one that opens grows', () => {
    const page = (shown: boolean) => (
      <div data-testid="home">
        {shown && (
          <Leaves grows>
            <p>the form</p>
          </Leaves>
        )}
        <p>after it</p>
      </div>
    );
    const view = render(page(true));
    expect(timings()).toEqual([expect.objectContaining({ duration: 180 })]);
    view.rerender(page(false));
    const home = view.getByTestId('home');
    expect(home.firstElementChild?.className).toContain('rl-gone');
    expect(home.textContent).toBe('the formafter it');
  });
});
