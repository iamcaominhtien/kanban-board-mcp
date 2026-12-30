// @vitest-environment jsdom
/** The call on Home, from the answer of the board to what a click sends (`#517`). */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Question } from '../../types/questions';
import HomeApp from '../HomeApp';
import { POLL_MS } from '../useSnapshot';
import type { HomeColumn, HomeSnapshot, HomeTicket } from '../types';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));
vi.mock('../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));

const ticket = (key: string, over: Partial<HomeTicket> = {}): HomeTicket => ({
  key,
  title: `Title of ${key}`,
  status: 'todo',
  priority: 'medium',
  parent: null,
  why: 'waits',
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

const question = (id: string, key: string, over: Partial<Question> = {}): Question => ({
  id,
  projectId: 'p1',
  ticketId: key,
  runId: null,
  asker: { kind: 'team', team: 'Frontend team', role: 'pm' },
  action: null,
  level: 'stops',
  reversible: true,
  text: `Question ${id}?`,
  options: [
    { key: 'b', label: `No to ${id}`, cost: 'Costs a day.', suggested: false, needsReason: false },
    { key: 'a', label: `Yes to ${id}`, cost: 'Nothing waits.', suggested: true, needsReason: false },
  ],
  blocks: 0,
  state: 'open',
  changed: false,
  answer: null,
  askedAt: '2026-10-14T14:00:00Z',
  defaultAt: null,
  remindAt: null,
  answeredAt: null,
  answeredBy: null,
  undoUntil: null,
  undoLeftMs: null,
  waitsForOther: false,
  waitsForCheck: false,
  ...over,
});

const THREE = [question('q1', 'KAN-1'), question('q2', 'KAN-2'), question('q3', 'KAN-3')];

let asked: Question[];
let reviews: HomeSnapshot['reviews'];
/** What the rows of a ticket say: why a question is over. */
let rows: Question[];
/** The answers the board holds for its ten seconds. */
let answering: Question[];
let version = 0;

const columns = (): HomeColumn[] =>
  (['todo', 'in-progress', 'review', 'testing', 'done'] as const).map((status) => {
    const own = status === 'todo' ? ['KAN-1', 'KAN-2', 'KAN-3'].map((key) => ticket(key)) : [];
    return { status, name: status, total: own.length, tickets: own };
  });

const snapshot = (): HomeSnapshot => ({
  at: '2026-10-14T14:32:00Z',
  project: { id: 'p1', name: 'KAN', prefix: 'KAN' },
  projects: [{ id: 'p1', name: 'KAN', prefix: 'KAN', open: 3, waits: 0 }],
  days: 7,
  columns: columns(),
  reviews,
  questions: asked,
  answering,
});

const posted = () => http.post.mock.calls.map(([path, body]) => [path, body]);
const homeCallSound = vi.fn(() => Promise.resolve(true));
const homeAction = vi.fn();
let tellState: ((state: Record<string, boolean | null>) => void) | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-10-14T14:32:00Z'));
  window.innerWidth = 1600;
  window.innerHeight = 1000;
  asked = [...THREE];
  reviews = [];
  rows = [];
  answering = [];
  window.electronAPI = {
    homeAction,
    homeCallSound,
    onHomeState: (callback: typeof tellState) => {
      tellState = callback;
      return () => undefined;
    },
  } as unknown as Window['electronAPI'];
  http.get.mockImplementation((path: string) => {
    version += 1;
    if (path === '/api/home')
      return Promise.resolve({ status: 200, data: snapshot(), headers: { etag: `${version}` } });
    return Promise.resolve({ data: rows });
  });
  http.post.mockImplementation((path: string) => {
    const [, , id, what] = path.split('/');
    const row = THREE.find((q) => q.id === id) ?? question(id, 'KAN-1');
    const holds = what === 'answer' ? { state: 'answering' as const, undoLeftMs: 10_000 } : {};
    if (what === 'answer') {
      asked = asked.filter((q) => q.id !== id);
      answering = [...answering, { ...row, ...holds }];
    }
    if (what === 'undo') {
      asked = [...asked, row];
      answering = answering.filter((q) => q.id !== id);
    }
    return Promise.resolve({ data: { ...row, ...holds } });
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  localStorage.clear();
  delete window.electronAPI;
});

/** Passes time in steps: a timer that a new render sets is only there once React has drawn it. */
async function wait(ms = 0) {
  let left = ms;
  do {
    const step = left > 60_000 ? left - 5000 : Math.min(left, 500);
    await act(() => vi.advanceTimersByTimeAsync(step));
    left -= step;
  } while (left > 0);
}
/** The board is read again and Home has taken it in. */
const reread = () => wait(POLL_MS);
const press = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await wait();
};
const card = (who = 'PM, Frontend team') => screen.queryByRole('region', { name: `${who} asks` });
/** A click on the card in front: "Your turn" offers the same words. */
const pick = async (name: RegExp) => {
  fireEvent.click(within(card()!).getByRole('button', { name }));
  await wait();
};
const words = () => card()?.textContent ?? '';
const dim = () => document.querySelector('.call-dim:not(.is-off)');

async function open() {
  const view = render(<HomeApp />);
  await wait();
  await wait();
  return view;
}

describe('a call on Home', () => {
  it('brings the first one to the front with its question, the suggested answer first, and dims for 8 s', async () => {
    await open();
    expect(words()).toContain('Question q1?');
    expect(words()).toContain('KAN-1, Title of KAN-1');
    const options = [...card()!.querySelectorAll('.call-opt')].map((b) => b.textContent);
    expect(options).toEqual(['Yes to q1Suggested. Nothing waits.', 'No to q1Costs a day.']);
    expect(screen.getByRole('button', { name: 'PM, Frontend team, KAN-2 waits' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'PM, Frontend team, KAN-3 waits' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Take all 3 suggestions' })).toBeTruthy();
    expect(homeCallSound).toHaveBeenCalledTimes(1);
    await wait(7900);
    expect(dim()).toBeTruthy();
    await wait(200);
    expect(dim()).toBeNull();
    expect(words()).toContain('Question q1?');
  });

  it('takes no focus: what had it keeps it when the call comes and when the next one does', async () => {
    asked = [];
    await open();
    const own = screen.getByRole('button', { name: 'Open board' });
    own.focus();
    asked = [...THREE];
    await reread();
    expect(card()).toBeTruthy();
    expect(document.activeElement).toBe(own);
    asked = asked.slice(1);
    await reread();
    await wait(4000);
    expect(document.activeElement).toBe(own);
  });

  it('answers three with three clicks, each with its own Undo, and counts no click on a card that just came', async () => {
    await open();
    await wait(1200);
    for (const id of ['q1', 'q2', 'q3']) {
      await pick(new RegExp(`^Yes to ${id}`));
      expect(screen.getByText(new RegExp(`Yes to ${id}$`), { selector: 'b' })).toBeTruthy();
      await wait(1200);
      // the next card is there and takes no click for a moment
      const next = card()?.querySelector<HTMLButtonElement>('.call-opt');
      const before = http.post.mock.calls.length;
      if (next) fireEvent.click(next);
      await wait();
      expect(http.post.mock.calls.length).toBe(before);
      // one caller at a time: the one before is gone
      expect(document.querySelectorAll('.call-caller').length).toBeLessThan(2);
      await wait(1200);
    }
    expect(posted()).toEqual([
      ['/questions/q1/answer', { key: 'a' }],
      ['/questions/q2/answer', { key: 'a' }],
      ['/questions/q3/answer', { key: 'a' }],
    ]);
    expect(card()).toBeNull();
    await wait(12_000);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('counts an answer down and takes it back with Undo', async () => {
    await open();
    await wait(1200);
    await pick(/^Yes to q1/);
    expect(document.querySelector('.call-toast')?.textContent).toContain('PM, Frontend: Yes to q1, sent in 10 s');
    await wait(3000);
    expect(document.querySelector('.call-toast')?.textContent).toContain('sent in 7 s');
    await press('Undo');
    expect(posted()).toContainEqual(['/questions/q1/undo', undefined]);
    expect(document.querySelector('.call-toast')).toBeNull();
    expect(screen.getByRole('button', { name: 'PM, Frontend team, KAN-1 waits' })).toBeTruthy();
  });

  it('puts one off with "Later", waves once after 10 minutes without a sound, and never again', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    await press('Later, remind me in 10 min');
    expect(posted()).toEqual([['/questions/q1/later', undefined]]);
    expect(card()).toBeNull();
    expect(screen.getByText('1 waits for later')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^KAN-1, .*Waits for later$/ })).toBeTruthy();
    await wait(9 * 60_000);
    expect(card()).toBeNull();
    await wait(60_000);
    await wait(2000);
    expect(card()).toBeNull();
    expect(homeCallSound).toHaveBeenCalledTimes(1);
    await wait(15 * 60_000);
    expect(screen.getByText('1 waits for later')).toBeTruthy();
    await press('Show again');
    expect(words()).toContain('Question q1?');
  });

  it('brings a question put off in front with a click on its card', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    await press('Later, remind me in 10 min');
    await press(/^KAN-1, .*Waits for later$/);
    expect(words()).toContain('Question q1?');
    expect(homeAction).not.toHaveBeenCalled();
  });

  it('keeps a question it took back while the board does not list it yet', async () => {
    await open();
    await wait(1200);
    await pick(/^Yes to q1/);
    // the board is read while it holds the answer: the question is in no list
    await reread();
    http.post.mockResolvedValueOnce({ data: THREE[0] });
    await press('Undo');
    const waits = () => screen.queryByRole('button', { name: 'PM, Frontend team, KAN-1 waits' });
    expect(waits()).toBeTruthy();
    asked = [...THREE];
    await reread();
    expect(waits()).toBeTruthy();
  });

  it('brings one taken back to the front, though the board still says it holds the answer', async () => {
    await open();
    await wait(1200);
    await press('Take all 3 suggestions');
    await press('Send all 3');
    await reread();
    http.post.mockResolvedValueOnce({ data: THREE[1] });
    fireEvent.click(screen.getAllByRole('button', { name: 'Undo' })[1]);
    await wait();
    expect(words()).toContain('Question q2?');
    asked = [THREE[1]];
    answering = [];
    await reread();
    expect(words()).toContain('Question q2?');
  });

  it('shows what "Take all" sends before it sends, and takes one of them back', async () => {
    await open();
    await wait(1200);
    await press('Take all 3 suggestions');
    const list = screen.getByRole('dialog', { name: 'Take all suggestions' });
    expect(list.textContent).toContain('These three answers go out');
    expect(list.textContent).toContain('Question q2?Yes to q2');
    fireEvent.keyDown(document, { key: 'Escape' });
    await wait();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(http.post).not.toHaveBeenCalled();
    await press('Take all 3 suggestions');
    await press('Send all 3');
    expect(posted().map(([path]) => path)).toEqual(['q1', 'q2', 'q3'].map((id) => `/questions/${id}/answer`));
    expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(3);
    expect(card()).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Undo' })[1]);
    await wait();
    expect(words()).toContain('Question q2?');
    expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(2);
  });

  it('says who answered it elsewhere for 3 s, then brings the next one', async () => {
    await open();
    rows = [question('q1', 'KAN-1', { state: 'answered', answeredBy: 'Ha My' })];
    asked = asked.slice(1);
    await reread();
    expect(words()).toContain('Answered by Ha My.');
    expect(card()!.querySelector('.call-opt')!.getAttribute('aria-disabled')).toBe('true');
    await wait(3100);
    expect(words()).toContain('Question q2?');
  });

  it('shows nothing in full screen, and stands there without a sound afterwards', async () => {
    asked = [];
    await open();
    act(() => tellState?.({ fullscreen: true }));
    asked = [...THREE];
    await reread();
    expect(card()).toBeNull();
    expect(document.querySelector('.call-caller, .call-waiter, .call-take')).toBeNull();
    act(() => tellState?.({ fullscreen: false }));
    await wait();
    expect(words()).toContain('Question q1?');
    expect(dim()).toBeNull();
    expect(homeCallSound).not.toHaveBeenCalled();
  });

  it('waits while you type, and comes when you leave the field', async () => {
    asked = [];
    await open();
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();
    await wait();
    asked = [...THREE];
    await reread();
    expect(card()).toBeNull();
    field.blur();
    await wait();
    expect(words()).toContain('Question q1?');
    expect(homeCallSound).toHaveBeenCalledTimes(1);
    field.remove();
  });

  it.each([
    [403, 'Only the owner of this project can answer.'],
    [500, "Couldn't send your answer. Nothing was sent. Choose again."],
  ])('says so when the board does not take an answer (%i)', async (status, note) => {
    http.post.mockRejectedValue({ response: { status } });
    await open();
    await wait(1200);
    await pick(/^Yes to q1/);
    expect(words()).toContain(note);
    expect(document.querySelector('.call-toast')).toBeNull();
  });

  it('takes own words for a question without options, and gives the field no focus', async () => {
    asked = [question('q1', 'KAN-1', { options: [] })];
    await open();
    await wait(1200);
    const field = within(card()!).getByRole('textbox', { name: 'Your answer' });
    expect(document.activeElement).not.toBe(field);
    fireEvent.change(field, { target: { value: '  Filter bar  ' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await wait();
    expect(posted()).toEqual([['/questions/q1/answer', { text: 'Filter bar' }]]);
  });

  it('does not call for a question that can wait', async () => {
    asked = [question('q1', 'KAN-1', { level: 'can_wait' })];
    await open();
    expect(card()).toBeNull();
    expect(dim()).toBeNull();
    expect(homeCallSound).not.toHaveBeenCalled();
  });

  it('tags the card of a ticket that became ready to read for 6 s, and calls nobody', async () => {
    asked = [];
    await open();
    reviews = [{ key: 'KAN-2', title: 'Title of KAN-2', by: 'Claude Code', since: 'now' }];
    await reread();
    expect(screen.getByRole('button', { name: /^KAN-2, .*Ready to read$/ })).toBeTruthy();
    expect(document.querySelector('.call-caller')).toBeNull();
    await wait(6100);
    expect(screen.queryByText('Ready to read')).toBeNull();
  });
});
