// @vitest-environment jsdom
/** A half card's words, the label on pointing, the shelf beside the cards, and the card of an AI from outside. */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Card } from '../Card';
import type { CardView } from '../cards';
import { CAST_SAMPLES, reading, ticket } from './samples';
import CastPage from './CastPage';

vi.mock('../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));
vi.mock('./compose', () => ({ compose: () => Promise.resolve('blob:sheet') }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const card = (over: Partial<CardView>) =>
  ({
    key: 'KAN-1',
    title: 'Short',
    team: 'Backend team',
    line: '',
    sub: 'KAN-1, asks for your review',
    tone: 'review',
    who: '',
    whoName: '',
    done: 0,
    total: 0,
    cast: { role: 'dev', state: 'rest', color: null },
    ...over,
  }) as unknown as CardView;

const draw = (view: CardView, whole: boolean) =>
  render(<Card card={view} whole={whole} x={0} y={0} now={0} off={false} onOpen={() => undefined} />);

describe('a card with a character, and the shelf', () => {
  it('keeps "asks for your review" on a half card with a face', () => {
    draw(card({}), false);
    expect(document.querySelector('.ts')?.textContent).toBe('KAN-1, asks for your review');
  });

  it('says who works in a label of its own, not in a tooltip of the browser', () => {
    draw(card({ cast: { role: 'dev', state: 'work', color: null } }), true);
    expect(document.querySelector('.cast-tip')?.textContent).toBe('Developer, Backend team, at work');
    expect(document.querySelector('button')!.getAttribute('title')).toBeNull();
    expect(document.querySelector('.cast')!.getAttribute('title')).toBeNull();
  });

  const shelfAfter = async (id: string, team: string, readings = CAST_SAMPLES[id].readings) => {
    vi.useFakeTimers();
    URL.revokeObjectURL = vi.fn();
    window.innerWidth = 1600;
    window.innerHeight = 1000;
    const sample = CAST_SAMPLES[id];
    const kept = sample.readings;
    sample.readings = readings.map((board) => ({ ...board, restingTeams: [{ id: 't1', name: team, color: null }] }));
    try {
      render(<CastPage state={id} />);
      await act(() => vi.advanceTimersByTimeAsync(2000));
      return screen.queryByRole('button', { name: new RegExp(`${team}: open its project`) });
    } finally {
      sample.readings = kept;
    }
  };

  it('never has a team on a card and on the shelf at once', async () => {
    expect(await shelfAfter('cast.card.work', 'Backend team')).toBeNull();
  });

  it('keeps a team on the shelf when its only card is one the board does not draw', async () => {
    const cards = Array.from({ length: 30 }, (_, i) =>
      ticket(`KAN-${i + 1}`, `Ticket ${i + 1}`, {
        status: 'todo',
        worker: { kind: 'team', name: `Team ${i + 1}`, color: null, role: 'dev', state: 'rest' },
      }),
    );
    const board = reading(cards);
    expect(await shelfAfter('cast.shelf.resting', 'Team 30', [board])).not.toBeNull();
  });

  it('draws the card of an AI from outside whole, with its figure', async () => {
    vi.useFakeTimers();
    URL.revokeObjectURL = vi.fn();
    window.innerWidth = 1600;
    window.innerHeight = 1000;
    render(<CastPage state="cast.card.outside" />);
    await act(() => vi.advanceTimersByTimeAsync(2000));
    const whole = document.querySelector('.tk-whole[data-key="KAN-158"]');
    expect(whole?.textContent).toContain('Its own work');
    expect(whole?.querySelector('.cast')).not.toBeNull();
  });

  it('opens the words on pointing to the side that has room, also in an upright window', async () => {
    vi.useFakeTimers();
    URL.revokeObjectURL = vi.fn();
    window.innerWidth = 1000;
    window.innerHeight = 1600;
    const sides = ['in-progress', 'review', 'testing'].map((status, i) =>
      ticket(`KAN-${i + 1}`, `Ticket ${i + 1}`, {
        status: status as 'testing',
        worker: { kind: 'team', name: 'Backend team', color: null, role: 'dev', state: 'work' },
      }),
    );
    const sample = CAST_SAMPLES['cast.card.work'];
    const kept = sample.readings;
    sample.readings = [reading(sides)];
    try {
      render(<CastPage state="cast.card.work" />);
      await act(() => vi.advanceTimersByTimeAsync(2000));
      const left = (key: string) => document.querySelector(`.tk[data-key="${key}"]`)!.classList.contains('tip-left');
      expect([left('KAN-1'), left('KAN-2'), left('KAN-3')]).toEqual([false, true, false]);
    } finally {
      sample.readings = kept;
    }
  });
});
