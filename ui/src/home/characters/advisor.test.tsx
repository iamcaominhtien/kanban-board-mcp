// @vitest-environment jsdom
/** What a review of the whole feature found: each case failed before its fix. */
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Card } from '../Card';
import type { CardView } from '../cards';
import type { HomeRelease, HomeSnapshot } from '../types';
import { Answers } from './answers';
import { nameOf } from './cast';
import { follow, type Subject } from './log';
import { forgetSheets, useSheet } from './sheets';
import { leadState, useCastLog } from './stage';

const compose = vi.hoisted(() => vi.fn());
vi.mock('./compose', () => ({ compose }));

beforeEach(() => {
  let n = 0;
  compose.mockImplementation(() => Promise.resolve(`blob:${(n += 1)}`));
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  forgetSheets();
  vi.clearAllMocks();
});

const settle = () => act(async () => undefined);
const run = (over: Partial<Subject> = {}): Subject => ({
  id: 'ticket:KAN-1',
  state: 'work',
  role: 'dev',
  done: 0,
  since: 100,
  ...over,
});

describe('the findings of the review', () => {
  it('does not count a finished step as a change of who works', () => {
    const first = follow(new Map(), [run()], { now: 1000, beat: 0, quiet: true });
    const next = follow(first, [run({ done: 1 })], { now: 2000, beat: 0, quiet: false });
    expect(next.get('ticket:KAN-1')).toMatchObject({ changedAt: 100, eventAt: 2000 });
  });

  it('calls an outside AI by its own name', () => {
    expect(nameOf('guest', 'Codex 2', 'work')).toBe('Codex 2, at work');
    expect(nameOf('guest', '', 'work')).toBe('Your Claude Code, at work');
  });

  it('lets the lead of a release rest while nothing is at work', () => {
    const release = { state: 'running', in: 1, total: 3, atWork: 0 } as HomeRelease;
    expect(leadState(release, false)).toBe('rest');
    expect(leadState({ ...release, atWork: 1 }, false)).toBe('work');
  });

  it('keeps the picture it has while the next one loads', async () => {
    const view = renderHook(({ state }) => useSheet('dev', state, '#111111', true, '1'), {
      initialProps: { state: 'work' as 'work' | 'ask' },
    });
    await settle();
    compose.mockImplementationOnce(() => new Promise(() => undefined));
    view.rerender({ state: 'ask' });
    expect(view.result.current).toMatchObject({ url: 'blob:1', state: 'work' });
  });

  it('sees the first change after standing still, also when the answers between said "not changed"', () => {
    const answers = new Answers();
    const board = (state: string) =>
      ({
        project: { id: 'p1' },
        columns: [{ tickets: [{ key: 'KAN-1', runId: 'r', tasksDone: 0, worker: { state, role: 'dev' } }] }],
      }) as unknown as HomeSnapshot;
    const first = board('work');
    const view = renderHook(({ data, movement }) => useCastLog(data, movement, answers), {
      initialProps: { data: first, movement: 'full' as 'full' | 'still' },
    });
    view.rerender({ data: first, movement: 'still' });
    view.rerender({ data: first, movement: 'full' });
    act(() => answers.unchanged());
    view.rerender({ data: board('done'), movement: 'full' });
    expect(view.result.current.log.get('ticket:KAN-1')!.cheerUntil).toBeGreaterThan(0);
  });

  it('draws no count of steps as a bar beside a character', () => {
    const card = {
      key: 'KAN-1',
      title: 'A ticket',
      team: 'Backend team',
      line: 'Running tests',
      tone: 'running',
      done: 2,
      total: 6,
      cast: { role: 'dev', state: 'work', color: null },
    } as unknown as CardView;
    render(<Card card={card} whole x={0} y={0} now={0} off={false} onOpen={() => undefined} />);
    expect(document.querySelector('.tk-brush')).toBeNull();
    const label = document.querySelector('button')!.getAttribute('aria-label')!;
    expect(label.split('Backend team')).toHaveLength(2);
  });
});
