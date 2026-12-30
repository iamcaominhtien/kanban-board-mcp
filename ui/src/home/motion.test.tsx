// @vitest-environment jsdom
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Board, type BoardProps } from './Board';
import { boxOf } from './layout';
import { useStill } from './motion';
import type { HomeColumn, HomeTicket } from './types';

const ticket = (key: string, over: Partial<HomeTicket> = {}): HomeTicket => ({
  key,
  title: key,
  status: 'todo',
  priority: 'medium',
  parent: null,
  why: 'changed',
  updatedAt: null,
  tasksDone: 0,
  tasksTotal: 0,
  person: null,
  worker: null,
  note: null,
  runId: null,
  startedAt: null,
  lastStepAt: null,
  ...over,
});

const board = (places: Record<string, string[]>): HomeColumn[] =>
  (['todo', 'in-progress', 'review'] as const).map((status) => {
    const tickets = (places[status] ?? []).map((key) => ticket(key));
    return { status, name: status, total: tickets.length, tickets };
  });

const view = (columns: HomeColumn[], over: Partial<BoardProps> = {}) => (
  <Board
    box={boxOf(1600, 1000)}
    columns={columns}
    state="ready"
    reviews={new Set<string>()}
    rows={2}
    now={0}
    off={false}
    onOpenTicket={() => undefined}
    onOpenColumn={() => undefined}
    {...over}
  />
);

interface Played {
  what: string;
  frames: Keyframe[];
  delay: number;
}

let played: Played[];

beforeEach(() => {
  played = [];
  HTMLElement.prototype.animate = vi.fn(function (this: HTMLElement, frames, options) {
    const what = this.dataset.key ?? (this.hasAttribute('data-ghost') ? 'ghost' : '?');
    played.push({ what, frames: frames as Keyframe[], delay: (options as KeyframeAnimationOptions).delay as number });
    return { cancel: () => undefined } as Animation;
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  delete (window as Partial<Window>).matchMedia;
  delete (navigator as { getBattery?: unknown }).getBattery;
});

/** What the named card was told to play. */
const of = (what: string) => played.filter((p) => p.what === what);

describe('a board that changes', () => {
  it('plays nothing for the first board or for the same one again', () => {
    const first = board({ todo: ['A-1', 'A-2'] });
    const { rerender } = render(view(first));
    rerender(view(board({ todo: ['A-1', 'A-2'] })));
    expect(played).toEqual([]);
  });

  it('sends a card straight across when its height is free there, and closes up after it', () => {
    const { rerender } = render(view(board({ todo: ['A-1', 'A-2'] })));
    rerender(view(board({ todo: ['A-2'], 'in-progress': ['A-1'] })));
    expect(of('A-1')[0].frames[0].transform).toBe('translate(-308px, 0px)');
    expect(of('A-2')).toEqual([expect.objectContaining({ delay: 420 })]);
    expect(of('A-2')[0].frames[0].transform).toBe('translateY(77px)');
  });

  it('fades a card out and in when something stands in its way', () => {
    const { rerender, container } = render(view(board({ todo: ['A-1'], 'in-progress': ['B-1'] })));
    rerender(view(board({ 'in-progress': ['B-1', 'A-1'] })));
    expect(of('A-1')[0].frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(of('A-1')[0].delay).toBe(0 + 240);
    expect(of('ghost')).toHaveLength(1);
    const ghost = container.querySelector('[data-ghost]') as HTMLElement;
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    expect(ghost.hasAttribute('inert')).toBe(true);
    // nothing takes the copy for the card
    expect(ghost.hasAttribute('data-key')).toBe(false);
  });

  it('brings a new card up and lets one that left fade', () => {
    const { rerender } = render(view(board({ todo: ['A-1'] })));
    rerender(view(board({ todo: ['A-2'] })));
    expect(of('A-2')[0].frames[0]).toEqual({ opacity: 0, transform: 'translateY(24px)' });
    expect(of('ghost')).toHaveLength(1);
  });

  it('cross-fades when six cards or more change at once', () => {
    const first = ['A-1', 'A-2', 'A-3'];
    const second = ['B-1', 'B-2', 'B-3'];
    const { rerender } = render(view(board({ todo: first, 'in-progress': second })));
    rerender(view(board({ todo: second, 'in-progress': first })));
    expect(of('ghost')).toHaveLength(6);
    expect(of('A-1')).toEqual([expect.objectContaining({ frames: [{ opacity: 0 }, { opacity: 1 }], delay: 120 })]);
  });

  it('moves nothing with reduced motion', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    const { rerender } = render(view(board({ todo: ['A-1'] })));
    rerender(view(board({ review: ['A-1'] })));
    expect(played).toEqual([]);
  });
});

describe('how Home may move now', () => {
  const useFull = () => useStill('full');

  it('is what was chosen on a page that is shown, on mains, with motion allowed', () => {
    for (const chosen of ['full', 'calm', 'still'] as const) {
      expect(renderHook(() => useStill(chosen)).result.current).toBe(chosen);
    }
  });

  it('is still on a hidden page, whatever is chosen', () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const { result } = renderHook(() => useStill('calm'));
    expect(result.current).toBe('still');
    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(result.current).toBe('calm');
  });

  it('is still with reduced motion', () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    expect(renderHook(useFull).result.current).toBe('still');
  });

  it('is still on battery, from the moment the plug is pulled', async () => {
    const battery = Object.assign(new EventTarget(), { charging: true });
    Object.assign(navigator, { getBattery: () => Promise.resolve(battery) });
    const { result } = renderHook(useFull);
    await act(async () => undefined);
    expect(result.current).toBe('full');
    act(() => {
      battery.charging = false;
      battery.dispatchEvent(new Event('chargingchange'));
    });
    expect(result.current).toBe('still');
  });
});

describe('a board that is drawn again for another reason', () => {
  const before = board({ todo: ['A-1', 'A-2'] });
  const after = board({ review: ['A-1'], todo: ['A-2'] });

  it('moves nothing when the window changed its size', () => {
    const { rerender } = render(view(before));
    rerender(view(before, { box: boxOf(1920, 1080) }));
    expect(played).toEqual([]);
  });

  it('moves nothing while Home stands still', () => {
    const { rerender } = render(view(before, { still: true }));
    rerender(view(after, { still: true }));
    expect(played).toEqual([]);
  });

  it('fades in the cards of another project or period instead of moving them', () => {
    const { rerender } = render(view(before, { question: 'p1/7' }));
    played = [];
    rerender(view(after, { question: 'p2/7' }));
    expect(of('A-1').map((p) => p.frames)).toEqual([[{ opacity: 0 }, { opacity: 1 }]]);
    expect(of('A-2').map((p) => p.frames)).toEqual([[{ opacity: 0 }, { opacity: 1 }]]);
    expect(of('ghost')).toEqual([]);
  });
});
