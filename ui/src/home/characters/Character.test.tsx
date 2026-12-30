// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cardOf, fill, staying } from '../cards';
import type { Movement } from '../settings';
import type { HomeTicket, HomeWorker } from '../types';
import { Answers } from './answers';
import { loopMs } from './cast';
import { Character } from './Character';
import type { Log, Seen } from './log';
import { Movers } from './movers';
import { forgetSheets } from './sheets';
import { CastContext } from './stage';

const compose = vi.hoisted(() => vi.fn());
vi.mock('./compose', () => ({ compose }));

const NOW = Date.parse('2026-10-14T14:32:00Z');
const TEAM = { name: 'Backend team', color: '#4A48B8' };

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  compose.mockResolvedValue('blob:sheet');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  forgetSheets();
  vi.useRealTimers();
});

const seen = (over: Partial<Seen> = {}): Seen => ({
  state: 'work',
  role: 'dev',
  done: 0,
  changedAt: 0,
  eventAt: 0,
  cheerUntil: 0,
  ...over,
});

async function draw(movement: Movement, element: JSX.Element, log: Log = new Map()) {
  const movers = new Movers();
  const around = (child: JSX.Element) => (
    <CastContext.Provider value={{ movement, reading: '1', answers: new Answers(), log, now: Date.now(), movers }}>
      {child}
    </CastContext.Provider>
  );
  const view = render(around(element));
  await act(() => vi.advanceTimersByTimeAsync(0));
  return (next: JSX.Element) => view.rerender(around(next));
}

const strip = () => document.querySelector<HTMLImageElement>('.cast-strip')!;
const one = (state: 'work' | 'ask' | 'done' = 'work', size = 118) => (
  <Character role="developer" team={TEAM} state={state} size={size} subject="ticket:KAN-1" spoken />
);

describe('a character', () => {
  it('runs its sheet with "Full" and says who it is', async () => {
    await draw('full', one());
    expect(strip().className).toBe('cast-strip strip-16 is-moving');
    expect(strip().style.animationIterationCount).toBe('infinite');
    expect(strip().style.animationDuration).toBe(`${loopMs('work')}ms`);
    expect(document.querySelector('[role=img]')!.getAttribute('aria-label')).toBe('Developer, Backend team, at work');
  });

  it('holds its first frame with "Still", and with "Calm" while nothing happens', async () => {
    for (const movement of ['still', 'calm'] as const) {
      await draw(movement, one(), new Map([['ticket:KAN-1', seen()]]));
      expect(strip().className, movement).not.toContain('is-moving');
      cleanup();
    }
  });

  it('moves with "Calm" for whole loops and hops once when something happened', async () => {
    await draw('calm', one('ask'), new Map([['ticket:KAN-1', seen({ state: 'ask', eventAt: NOW })]]));
    expect(strip().className).toContain('is-moving');
    expect(Number(strip().style.animationIterationCount) * loopMs('ask')).toBeGreaterThanOrEqual(3500);
    expect(document.querySelector('.cast-hop')).not.toBeNull();
  });

  it('is a still face under 60 px', async () => {
    await draw('full', one('work', 48));
    expect(document.querySelector('.face')).not.toBeNull();
    expect(strip().className).not.toContain('is-moving');
  });

  it('shows the first letter of its role while the sheet loads or when it cannot be loaded', async () => {
    compose.mockRejectedValue(new Error('gone'));
    await draw('full', one());
    expect(document.querySelector('.face-letter')!.textContent).toBe('D');
    expect(document.querySelector('img')).toBeNull();
  });

  it('is hidden from a screen reader when what it stands on says who it is', async () => {
    await draw('full', <Character role="dev" team={TEAM} state="work" size={118} />);
    expect(document.querySelector('.cast')!.getAttribute('aria-hidden')).toBe('true');
    expect(document.querySelector('[role=img]')).toBeNull();
  });

  it('changes its state at the end of the loop, so the feet do not jump', async () => {
    const redraw = await draw('full', one());
    redraw(one('ask'));
    expect(document.querySelector('.pose-work')).not.toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(loopMs('work')));
    expect(document.querySelector('.pose-ask')).not.toBeNull();
    expect(document.querySelector('.cast-swap')).not.toBeNull();
  });

  it('waves once from its first picture, without waiting for the loop it was in', async () => {
    const redraw = await draw('full', one());
    const loop = strip();
    redraw(<Character role="developer" team={TEAM} state="ask" size={118} subject="ticket:KAN-1" once />);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(document.querySelector('.pose-ask')).not.toBeNull();
    expect(strip()).not.toBe(loop);
    expect(strip().className).toContain('is-moving');
    expect(strip().className).not.toContain('is-held');
    expect(strip().style.animationIterationCount).toBe('1');
  });

  it('stands still after its one wave, also while the next picture is made, which then comes at once', async () => {
    const calling = (state: 'ask' | 'rest', once: boolean) => (
      <Character role="developer" team={TEAM} state={state} size={118} subject="ticket:KAN-1" once={once} />
    );
    const redraw = await draw('full', calling('rest', false));
    redraw(calling('ask', true));
    await act(() => vi.advanceTimersByTimeAsync(0));
    let made = (_url: string) => {};
    compose.mockReturnValueOnce(new Promise<string>((done) => (made = done)));
    forgetSheets();
    redraw(calling('rest', false));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(document.querySelector('.pose-ask')).not.toBeNull();
    expect(strip().className).not.toContain('is-moving');
    await act(async () => made('blob:rest'));
    expect(document.querySelector('.pose-rest')).not.toBeNull();
    expect(strip().className).toContain('is-moving');
  });
});

const ticket = (n: number, over: Partial<HomeTicket> = {}): HomeTicket => ({
  key: `KAN-${n}`,
  title: `Ticket ${n}`,
  status: 'in-progress',
  priority: 'medium',
  parent: null,
  why: 'running',
  updatedAt: null,
  tasksDone: 0,
  tasksTotal: 0,
  person: null,
  worker: { kind: 'team', name: 'Backend team', color: null, role: 'dev', state: 'work' } as HomeWorker,
  note: null,
  runId: `r${n}`,
  startedAt: null,
  lastStepAt: null,
  ...over,
});

describe('who keeps a whole card', () => {
  const column = (from: number, n: number) => ({
    cards: Array.from({ length: n }, (_, i) => cardOf(ticket(from + i), new Set())),
    room: 5 * 77,
    status: 'in-progress' as const,
  });
  const none = () => 0;

  it('is six over the columns, the lowest tickets among equals', () => {
    const columns = [column(1, 5), column(6, 5), column(11, 5), column(16, 5)];
    const kept = staying(columns, none, 6);
    expect([...kept].sort()).toEqual(['KAN-1', 'KAN-11', 'KAN-12', 'KAN-2', 'KAN-6', 'KAN-7']);
    const shown = fill(columns[0].cards, columns[0].room, 'in-progress', kept);
    expect(shown.map(([card, whole]) => [card.key, whole])).toEqual([
      ['KAN-1', true],
      ['KAN-2', true],
      ['KAN-3', false],
    ]);
  });

  it('is those that changed last', () => {
    const kept = staying([column(1, 5)], (key) => (key === 'KAN-3' ? 9 : 0), 1);
    expect([...kept]).toEqual(['KAN-3']);
  });

  it('is nobody without a run, and the column is filled as before', () => {
    const plain = { ...column(1, 8), cards: [cardOf(ticket(1, { runId: null }), new Set())] };
    expect(staying([plain], none, 6).size).toBe(0);
  });
});
