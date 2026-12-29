// @vitest-environment jsdom
/** Every `cast.*` state of the design is built: each is opened on the page of states and says its words. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { client } from '../../api/client';
import CastPage from './CastPage';
import { CAST_SAMPLES } from './samples';
import { blockSheets, forgetSheets } from './sheets';
// a copy of the design's words, as a build or a test may have `ui/` alone; `design/detail/castwords.test.mjs` compares them
import words from './states.words.json';

// the samples date their runs back from the clock of the moment they are read
vi.hoisted(() => vi.useFakeTimers({ now: Date.parse('2026-10-14T14:32:00Z') }));
vi.mock('../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));
vi.mock('./compose', () => ({ compose: () => Promise.resolve('blob:sheet') }));

const list = Object.entries(words);

const adapter = client.defaults.adapter;

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-10-14T14:32:00Z') });
  URL.revokeObjectURL = vi.fn();
  window.innerWidth = 1600;
  window.innerHeight = 1000;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  blockSheets(null);
  forgetSheets();
});

afterAll(() => {
  client.defaults.adapter = adapter;
});

/**
 * Two words of the design page are its own notes under the board, not words of Home: Home says it is not connected
 * with its own line, and says nothing about holding still.
 */
const NOTES: Record<string, string> = {
  'cast.card.offline': 'Not connected since 14:32',
  'cast.card.held': 'Developer, Backend team, at work',
  // the release widget's own line when every ticket is in
  'cast.road.ready': '11 of 11 in. Go can start.',
};

/** All a person reads or hears: the text, and the names of what has one. */
const said = () =>
  [
    document.body.textContent,
    ...[...document.querySelectorAll('[aria-label], [title]')].map(
      (el) => `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('title') ?? ''}`,
    ),
  ].join(' ');

describe('the states of the characters', () => {
  it('has a sample for every state of the design, and no other', () => {
    expect(list).toHaveLength(38);
    expect(Object.keys(CAST_SAMPLES).sort()).toEqual(Object.keys(words).sort());
  });

  it.each(list)('%s says its words', async (id, wording) => {
    render(<CastPage state={id} />);
    // the first answer, then the one after it, a poll later
    for (let i = 0; i < 4; i += 1) await act(() => vi.advanceTimersByTimeAsync(2000));
    const text = said();
    for (const word of (NOTES[id] ?? wording).split(' | ')) expect(text).toContain(word);
  });

  const moving = () => document.querySelectorAll('.cast-strip.is-moving').length;

  it('holds every character in the "held" and "offline" states, and six of twenty move', async () => {
    for (const [id, most] of [
      ['cast.card.held', 0],
      ['cast.card.offline', 0],
      ['cast.card.too_many', 6],
    ] as const) {
      render(<CastPage state={id} />);
      for (let i = 0; i < 4; i += 1) await act(() => vi.advanceTimersByTimeAsync(2000));
      expect(moving(), id).toBe(most);
      cleanup();
      window.history.replaceState(null, '', '/');
    }
  });

  it('keeps nothing of the made-up board', async () => {
    render(<CastPage state="cast.card.work" />);
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(localStorage.getItem('kb.home.v1')).toBeNull();
  });

  it("opens a resting team's project from its lead", async () => {
    const homeAction = vi.fn();
    window.electronAPI = { homeAction } as unknown as Window['electronAPI'];
    render(<CastPage state="cast.shelf.resting" />);
    await act(() => vi.advanceTimersByTimeAsync(100));
    fireEvent.click(screen.getByRole('button', { name: 'Docs team: open its project. Resting' }));
    expect(homeAction).toHaveBeenCalledWith({ command: 'open-board', project: 'p1' });
    delete window.electronAPI;
  });
});
