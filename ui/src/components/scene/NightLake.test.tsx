// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NightLake } from './NightLake';
import { drawNightLake } from './nightLake';
import type { SceneState } from './sceneState';

/** A context that accepts every call and remembers the fills. */
function fakeContext() {
  const calls: unknown[] = [];
  const gradient = { addColorStop: () => undefined };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, name: string) => {
      if (name.startsWith('create')) return () => gradient;
      return name in target ? target[name] : (...args: unknown[]) => calls.push([name, ...args]);
    },
    set: (target, name: string, value) => {
      target[name] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const state: SceneState = { sky: 'night', lanterns: 2, fireflies: 2, windows: 1 };

describe('NightLake', () => {
  let frames: FrameRequestCallback[] = [];
  let reduced = false;
  let hidden = false;
  let fake = fakeContext();
  const cancel = vi.fn();

  beforeEach(() => {
    frames = [];
    reduced = false;
    hidden = false;
    fake = fakeContext();
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', cancel);
    vi.stubGlobal('matchMedia', () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} }));
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fake.ctx as never);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    cancel.mockClear();
  });

  it('animates, and stops when it goes away', () => {
    const view = render(<NightLake state={state} />);
    expect(frames).toHaveLength(1);
    cancel.mockClear();
    view.unmount();
    expect(cancel).toHaveBeenCalled();
  });

  it('paints one still frame under reduced motion', () => {
    reduced = true;
    render(<NightLake state={state} />);
    expect(frames).toHaveLength(0);
    expect(fake.calls.length).toBeGreaterThan(0);
  });

  it('runs no frames while the page is hidden, and starts again when it shows', () => {
    hidden = true;
    render(<NightLake state={state} />);
    expect(frames).toHaveLength(0);
    expect(fake.calls).toHaveLength(0);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(frames).toHaveLength(1);
  });

  it('runs no frames while paused', () => {
    render(<NightLake state={state} paused />);
    expect(frames).toHaveLength(0);
  });

  it('draws about 30 times a second on a 144 Hz screen', () => {
    render(<NightLake state={state} />);
    let paints = 0;
    const from = performance.now();
    for (let tick = 1; tick <= 144; tick++) {
      const before = fake.calls.length;
      frames[frames.length - 1](from + (tick * 1000) / 144);
      if (fake.calls.length > before) paints++;
    }
    expect(paints).toBeGreaterThanOrEqual(29);
    expect(paints).toBeLessThanOrEqual(31);
  });

  it('does nothing without a canvas context', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    render(<NightLake state={state} />);
    expect(frames).toHaveLength(0);
  });

  it('paints the same frame for the same moment', () => {
    const [a, b] = [fakeContext(), fakeContext()];
    for (const sky of ['dawn', 'day', 'dusk', 'night'] as const) {
      drawNightLake(a.ctx, 800, 500, { ...state, sky }, 3);
      drawNightLake(b.ctx, 800, 500, { ...state, sky }, 3);
    }
    expect(a.calls).toEqual(b.calls);
  });
});
