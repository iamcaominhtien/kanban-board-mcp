// @vitest-environment jsdom
/** What tester round 1 found: each case failed before its fix. */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Card } from '../Card';
import type { CardView } from '../cards';
import { CAST_SAMPLES } from './samples';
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

describe('what tester round 1 found', () => {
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

  it('never has a team on a card and on the shelf at once', async () => {
    vi.useFakeTimers();
    URL.revokeObjectURL = vi.fn();
    window.innerWidth = 1600;
    window.innerHeight = 1000;
    const board = CAST_SAMPLES['cast.card.work'].readings[0];
    board.restingTeams = [{ id: 't1', name: 'Backend team', color: null }];
    render(<CastPage state="cast.card.work" />);
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(screen.queryByRole('button', { name: /Backend team: open its project/ })).toBeNull();
    delete board.restingTeams;
  });
});
