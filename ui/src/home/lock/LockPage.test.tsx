// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Question } from '../../types/questions';
import { SETTINGS_KEY } from '../settings';
import type { HomeSnapshot, HomeTicket } from '../types';
import LockPage from './LockPage';
import { renderLockImage } from './picture';
import { dateOf, timeOf } from './words';

const get = vi.hoisted(() => vi.fn());
const toCanvas = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ client: { get } }));
vi.mock('../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));
vi.mock('html-to-image', () => ({ toCanvas }));

const NOW = new Date(2026, 9, 14, 14, 32, 10);

const ticket = (key: string, over: Partial<HomeTicket> = {}): HomeTicket => ({
  key,
  title: `Secret title of ${key}`,
  status: 'todo',
  priority: 'medium',
  parent: null,
  why: 'changed',
  updatedAt: new Date(2026, 9, 13, 9).toISOString(),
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

const atWork = ticket('KAN-2', {
  status: 'in-progress',
  why: 'running',
  note: 'Secret note',
  tasksDone: 2,
  tasksTotal: 6,
  worker: { kind: 'team', name: 'Backend team', color: null, role: 'dev', state: 'work' },
  runId: 'run-2',
  startedAt: new Date(2026, 9, 14, 14, 1).toISOString(),
});

const question: Question = {
  id: 'q1',
  projectId: 'p1',
  ticketId: 'KAN-2',
  runId: null,
  asker: { kind: 'team', team: 'Frontend team', role: 'pm' },
  action: null,
  level: 'stops',
  reversible: true,
  text: 'Secret question?',
  options: [],
  blocks: 0,
  state: 'open',
  changed: false,
  answer: null,
  askedAt: new Date(2026, 9, 14, 14, 30).toISOString(),
  defaultAt: null,
  remindAt: null,
  answeredAt: null,
  answeredBy: null,
  undoUntil: null,
  undoLeftMs: null,
  waitsForOther: false,
  waitsForCheck: false,
};

const snapshot = (over: Partial<HomeSnapshot> = {}): HomeSnapshot => ({
  at: NOW.toISOString(),
  project: { id: 'p1', name: 'KAN', prefix: 'KAN' },
  projects: [{ id: 'p1', name: 'KAN', prefix: 'KAN', open: 2, waits: 0 }],
  days: 7,
  columns: (['todo', 'in-progress', 'review', 'testing', 'done'] as const).map((status) => {
    const tickets = [ticket('KAN-1'), atWork].filter((t) => t.status === status);
    return { status, name: status, total: tickets.length, tickets };
  }),
  reviews: [],
  ...over,
});

let board: HomeSnapshot | Error;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  window.innerWidth = 1600;
  window.innerHeight = 1000;
  board = snapshot();
  get.mockImplementation(() =>
    board instanceof Error
      ? Promise.reject(board)
      : Promise.resolve({ status: 200, data: board, headers: { etag: 'W/"1"' } }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  localStorage.clear();
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

async function open(lock?: object) {
  if (lock) localStorage.setItem(SETTINGS_KEY, JSON.stringify({ version: 1, lock }));
  const view = render(<LockPage />);
  await wait();
  return view;
}

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex], [contenteditable]';
const words = () => document.body.textContent;
const markup = () => document.documentElement.outerHTML;

describe('the lock page', () => {
  it('shows the time, the date, the board with titles and a place for the password', async () => {
    await open();
    expect(words()).toContain(timeOf(NOW.getTime()));
    expect(words()).toContain(dateOf(NOW.getTime()));
    expect(words()).toContain('Secret title of KAN-1');
    expect(words()).toContain('Password, drawn by the system');
  });

  it.each(['board', 'numbers', 'picture'])('has nothing that can take focus, look %s', async (show) => {
    board = snapshot({ questions: [question] });
    await open({ show });
    expect(Boolean(document.querySelector('.lock-board'))).toBe(show === 'board');
    expect(document.querySelectorAll(FOCUSABLE)).toHaveLength(0);
  });

  it('shows who asks, what, and how to answer', async () => {
    board = snapshot({ questions: [question] });
    await open();
    expect(words()).toContain('PM, Frontend team asks');
    expect(words()).toContain('Secret question?');
    expect(words()).toContain('Unlock to answer. Home opens on it.');
  });

  it.each(['board', 'numbers', 'picture'])('keeps no title anywhere when titles are hidden, look %s', async (show) => {
    board = snapshot({ questions: [question] });
    await open({ show, titles: 'hidden' });
    expect(words()).toContain('PM, Frontend team waits');
    expect(markup()).not.toContain('Secret');
  });

  it('hides the titles when the stored settings cannot be read', async () => {
    localStorage.setItem(SETTINGS_KEY, 'not json');
    await open();
    expect(words()).toContain('KAN-1');
    expect(markup()).not.toContain('Secret');
  });

  it('keeps them hidden when the page is opened again after that', async () => {
    localStorage.setItem(SETTINGS_KEY, 'not json');
    await open();
    cleanup();
    await open();
    expect(markup()).not.toContain('Secret');
  });

  it('says that nobody works when no run is at work', async () => {
    board = snapshot({ columns: snapshot().columns.map((c) => ({ ...c, tickets: [], total: 0 })) });
    board.columns[0] = { ...board.columns[0], tickets: [ticket('KAN-1')], total: 1 };
    await open();
    expect(words()).toContain('Nobody is working');
    expect(words()).toContain('Nothing waits for you');
    expect(words()).toContain('done today');
  });

  it('moves the clock each minute on its own, with no answer from the server', async () => {
    await open();
    get.mockImplementation(() => new Promise(() => undefined));
    await wait(60_000);
    expect(words()).toContain(timeOf(NOW.getTime() + 60_000));
  });

  it('says so when the board cannot be read', async () => {
    board = new Error('down');
    await open();
    await wait(2000);
    expect(words()).toContain("Couldn't read the board.");
  });
});

describe('renderLockImage', () => {
  let drawnMarkup = '';
  beforeEach(() => {
    drawnMarkup = '';
    toCanvas.mockImplementation((node: HTMLElement) => {
      drawnMarkup = node.outerHTML;
      return Promise.resolve({ toBlob: (done: (b: Blob) => void) => done(new Blob(['png'])) });
    });
  });

  async function picture(width: number, height: number) {
    const made = renderLockImage(width, height);
    await wait(10_000);
    return made;
  }

  it('is a PNG of the size asked, without clock or password field', async () => {
    const file = await picture(2560, 1080);
    expect([file.name, file.type]).toEqual(['lock-2560x1080.png', 'image/png']);
    expect(toCanvas.mock.calls[0][1]).toMatchObject({ canvasWidth: 2560, canvasHeight: 1080 });
    expect(drawnMarkup).toContain('Secret title of KAN-1');
    expect(drawnMarkup).not.toContain(timeOf(NOW.getTime()));
    expect(drawnMarkup).not.toContain('Password');
  });

  it('has no running time', async () => {
    const file = await picture(1600, 1000);
    expect(file.type).toBe('image/png');
    expect(drawnMarkup).toContain('2 of 6');
    expect(drawnMarkup).not.toContain('31 min');
  });

  it('draws no title when titles are hidden, also not in what a screen reader hears', async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ version: 1, lock: { titles: 'hidden' } }));
    board = snapshot({ questions: [question] });
    const file = await picture(1600, 1000);
    expect(drawnMarkup).toContain('KAN-1');
    expect(drawnMarkup).not.toContain('Secret');
    expect(file.name).toBe('lock-1600x1000.png');
  });

  it.each([
    [0, 1000],
    [1600.5, 1000],
    [1600, 9000],
    [Number.NaN, 1000],
  ])('takes no size %s by %s', async (width, height) => {
    await expect(renderLockImage(width, height)).rejects.toThrow(RangeError);
  });
});

describe('the call on the locked page', () => {
  it('calls nobody: no card, no tag, nothing kept and nothing but reading', async () => {
    board = snapshot({ questions: [question] });
    const page = render(<LockPage />).container;
    await wait();
    expect(page.textContent).toContain('Secret question?');
    expect(page.querySelector('.call-ask, .call-card-tag, .tk-called')).toBeNull();
    expect(localStorage.getItem('kb.home.call.later')).toBeNull();
    expect(get.mock.calls.every(([url]) => String(url).includes('home'))).toBe(true);
  });
});
