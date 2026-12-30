// @vitest-environment jsdom
/** With ticket titles hidden, no word of any sample question is in anything the lock screen draws. */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Question } from '../../types/questions';
import { LOCK_PAGES } from '../kit/lockStates';
import { boxOf } from '../layout';
import { SETTINGS_KEY } from '../settings';
import type { HomeSnapshot } from '../types';
import { LockView } from './LockView';
import { renderLockImage } from './picture';
import { type LockShow } from './prefs';

const get = vi.hoisted(() => vi.fn());
const toCanvas = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ client: { get } }));
vi.mock('html-to-image', () => ({ toCanvas }));

const NOW = new Date(2026, 9, 14, 14, 32);
const LOOKS: readonly LockShow[] = ['board', 'numbers', 'picture'];

const base: HomeSnapshot = {
  at: NOW.toISOString(),
  project: { id: 'p1', name: 'KAN', prefix: 'KAN' },
  projects: [],
  days: 7,
  columns: [],
  reviews: [],
};

/** Every question of the sample, each given an option and an answer of its own. */
const SAMPLE: Question[] = (LOCK_PAGES.asks.data(base)?.questions ?? []).map((q) => ({
  ...q,
  options: [{ key: 'a', label: `Yes to ${q.id}`, cost: `It does ${q.id}`, suggested: true, needsReason: false }],
  answer: { label: `Chosen for ${q.id}`, text: `Said about ${q.id}` },
}));

const WORDS = SAMPLE.flatMap((q) => [
  q.text,
  `Yes to ${q.id}`,
  `It does ${q.id}`,
  `Chosen for ${q.id}`,
  `Said about ${q.id}`,
]);

/** The board with this question first, so that it is the one in the banner. */
const asking = (question: Question): HomeSnapshot => ({
  ...(LOCK_PAGES.asks.data(base) as HomeSnapshot),
  questions: [question, ...SAMPLE.filter((q) => q.id !== question.id)],
});

const leaked = (markup: string) => WORDS.filter((words) => markup.includes(words));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  localStorage.clear();
});

describe.each(SAMPLE)('the question $id with titles hidden', (question) => {
  it.each(LOOKS)('is not in the page, the preview or the saved picture (%s)', (show) => {
    for (const drawn of [{}, { preview: true }, { saved: true }]) {
      const view = (titles: 'shown' | 'hidden') => (
        <LockView
          box={boxOf(1600, 1000)}
          data={asking(question)}
          state="ready"
          since={null}
          now={NOW.getTime()}
          prefs={{ show, titles }}
          {...drawn}
        />
      );
      const { container, rerender } = render(view('shown'));
      // the check would see it: with titles shown the banner holds the question (the preview calls nobody)
      if (!('preview' in drawn)) expect(container.innerHTML).toContain(question.text);
      rerender(view('hidden'));
      expect(leaked(container.innerHTML)).toEqual([]);
      cleanup();
    }
  });

  it.each(LOOKS)('is not in what renderLockImage saves (%s)', async (show) => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ version: 1, lock: { show, titles: 'hidden' } }));
    get.mockResolvedValue({ status: 200, data: asking(question), headers: {} });
    let drawn = '';
    toCanvas.mockImplementation((node: HTMLElement) => {
      drawn = node.outerHTML;
      return Promise.resolve({ toBlob: (done: (b: Blob) => void) => done(new Blob(['png'])) });
    });
    const made = renderLockImage(1600, 1000);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    const file = await made;
    expect(drawn).toContain('waits');
    expect(leaked(drawn + file.name)).toEqual([]);
  });
});
