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
      expect(http.post.mock.calls).toHaveLength(before);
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

  const answerField = () => within(card()!).getByRole<HTMLTextAreaElement>('textbox', { name: 'Your answer' });
  const hidePage = async (hidden: boolean) => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(hidden ? 'hidden' : 'visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await wait();
    await wait();
  };

  it('shows no row and no "Take all" for what arrives while you type', async () => {
    asked = [];
    await open();
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();
    await wait();
    asked = [...THREE];
    await reread();
    expect(document.querySelector('.call-waiter, .call-take, .call-more')).toBeNull();
    field.blur();
    await wait();
    expect(document.querySelectorAll('.call-waiter')).toHaveLength(2);
    field.remove();
  });

  it('leaves the field of "Your turn" alone when a question arrives while you type in it', async () => {
    const own = question('w1', 'KAN-9', { level: 'can_wait', options: [] });
    asked = [own];
    await open();
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Your answer' });
    act(() => field.focus());
    fireEvent.change(field, { target: { value: 'half an answ' } });
    await wait();
    asked = [own, THREE[0]];
    await reread();
    expect(field.isConnected).toBe(true);
    expect(field.value).toBe('half an answ');
  });

  it('keeps the own words when the board did not take them, and offers to send them again', async () => {
    asked = [question('q1', 'KAN-1', { options: [] })];
    await open();
    await wait(1200);
    fireEvent.change(answerField(), { target: { value: 'a long answer' } });
    http.post.mockRejectedValueOnce({ response: { status: 500 } });
    fireEvent.keyDown(answerField(), { key: 'Enter' });
    await wait();
    expect(words()).toContain("Couldn't send your answer. Nothing was sent. Send it again.");
    expect(answerField().value).toBe('a long answer');
  });

  it('keeps the own words over a time in full screen', async () => {
    asked = [question('q1', 'KAN-1', { options: [] })];
    await open();
    await wait(1200);
    fireEvent.change(answerField(), { target: { value: 'a long answer' } });
    act(() => tellState?.({ fullscreen: true }));
    await wait();
    act(() => tellState?.({ fullscreen: false }));
    await wait();
    expect(answerField().value).toBe('a long answer');
  });

  it('calls again for one that somebody answered and then took back', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    rows = [question('q1', 'KAN-1', { state: 'answering', answeredBy: 'Ha My' })];
    asked = [];
    await reread();
    expect(words()).toContain('Answered by Ha My.');
    await wait(3500);
    asked = [THREE[0]];
    await reread();
    await wait(3000);
    expect(words()).toContain('Question q1?');
  });

  it('keeps the card when the row turns out to be still open', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    rows = [THREE[0]];
    asked = [];
    await reread();
    expect(words()).toContain('Question q1?');
    expect(words()).not.toContain('withdrawn');
  });

  it('says who answered a question of no ticket, while the board still holds the answer', async () => {
    asked = [question('q1', 'KAN-1', { ticketId: null })];
    await open();
    await wait(1200);
    const held = question('q1', 'KAN-1', { ticketId: null, state: 'answering', answeredBy: 'Ha My' });
    const board = http.get.getMockImplementation()!;
    http.get.mockImplementation((path: string, config?: { params?: { state?: string } }) =>
      path === '/api/home'
        ? board(path)
        : Promise.resolve({ data: config?.params?.state === 'answering' ? [held] : [] }),
    );
    asked = [];
    await reread();
    expect(words()).toContain('Answered by Ha My.');
  });

  it('does not say "Nothing waits for you" while a question that can wait is open', async () => {
    asked = [THREE[0], question('w1', 'KAN-9', { level: 'can_wait' })];
    await open();
    await wait(1200);
    await pick(/^Yes to q1/);
    await wait(1700);
    expect(screen.queryByText('Nothing waits for you')).toBeNull();
  });

  it('lets go of one you may not answer, after saying so', async () => {
    asked = [THREE[0]];
    http.post.mockRejectedValue({ response: { status: 403 } });
    await open();
    await wait(1200);
    await pick(/^Yes to q1/);
    expect(words()).toContain('Only the owner of this project can answer.');
    await wait(3500);
    expect(card()).toBeNull();
    await reread();
    expect(card()).toBeNull();
    // it still waits: "Your turn" has it
    expect(screen.queryByText('Nothing waits for you')).toBeNull();
  });

  it('brings what arrived on a hidden page without a run, a dim or a sound', async () => {
    asked = [];
    await open();
    await hidePage(true);
    asked = [THREE[0]];
    await hidePage(false);
    await reread();
    expect(words()).toContain('Question q1?');
    expect(dim()).toBeNull();
    expect(homeCallSound).not.toHaveBeenCalled();
  });

  const refused = (status?: number) =>
    status === undefined ? Object.assign(new Error('Network Error'), { isAxiosError: true }) : { response: { status } };

  it.each([409, undefined])('reads the row when the board refused or did not say (%s)', async (status) => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    rows = [question('q1', 'KAN-1', { state: 'answered', answeredBy: 'Ha My' })];
    http.post.mockRejectedValueOnce(refused(status));
    await pick(/^Yes to q1/);
    expect(words()).toContain('Answered by Ha My.');
    expect(words()).not.toContain('Nothing was sent');
  });

  it('says nothing was sent when no answer came and the row is still open', async () => {
    asked = [THREE[0]];
    rows = [THREE[0]];
    await open();
    await wait(1200);
    http.post.mockRejectedValueOnce(refused());
    await pick(/^Yes to q1/);
    expect(words()).toContain('Nothing was sent. Choose again.');
  });

  it('does not say that nothing was sent when it cannot tell', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    const board = http.get.getMockImplementation()!;
    http.get.mockImplementation((path: string) =>
      path === '/api/home' ? board(path) : Promise.reject(new Error('offline')),
    );
    http.post.mockRejectedValueOnce(refused());
    await pick(/^Yes to q1/);
    expect(words()).toContain('Look at the ticket before you answer again.');
  });

  it('lets go of one that "Later" may not put off', async () => {
    asked = [THREE[0]];
    http.post.mockRejectedValue(refused(403));
    await open();
    await wait(1200);
    await press('Later, remind me in 10 min');
    expect(words()).toContain('Only the owner of this project can answer.');
    expect(screen.queryByText('1 waits for later')).toBeNull();
    await wait(3500);
    expect(card()).toBeNull();
  });

  it('counts only what still waits in "n sent", and drops the line when nothing does', async () => {
    await open();
    await wait(1200);
    const board = http.post.getMockImplementation()!;
    http.post.mockImplementation((path: string) =>
      path.includes('/q1/') ? Promise.resolve({ data: THREE[0] }) : Promise.reject(refused(500)),
    );
    await press('Take all 3 suggestions');
    await press('Send all 3');
    expect(screen.getByText("1 sent. Couldn't send 2 answers.")).toBeTruthy();
    asked = [THREE[1]];
    await reread();
    expect(screen.getByText("1 sent. Couldn't send the answer about KAN-2.")).toBeTruthy();
    http.post.mockImplementation(board);
    await press('Try again');
    expect(screen.queryByText(/Couldn't send the answer/)).toBeNull();
  });

  it('keeps Tab inside an open list, and closes it with a click beside it', async () => {
    await open();
    await wait(1200);
    await press('Take all 3 suggestions');
    const list = screen.getByRole('dialog', { name: 'Take all suggestions' });
    const [send, back] = [...list.querySelectorAll('button')];
    expect(document.activeElement).toBe(send);
    fireEvent.keyDown(send, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(back);
    fireEvent.keyDown(back, { key: 'Tab' });
    expect(document.activeElement).toBe(send);
    fireEvent.click(list);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(document.querySelector('.call-veil')!);
    await wait();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('moves a focus that was in the call to the Undo of the answer, and takes none otherwise', async () => {
    await open();
    await wait(1200);
    within(card()!)
      .getByRole('button', { name: /^Yes to q1/ })
      .focus();
    await pick(/^Yes to q1/);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Undo' }));
    // a key still held down does not press it, nor does Enter or Space pressed again right after the answer
    const press = (key: string, repeat = false) => fireEvent.keyDown(document.activeElement!, { key, repeat });
    expect(press('Enter', true)).toBe(false);
    expect(press('Tab')).toBe(true);
    expect(press('Enter')).toBe(false);
    expect(press(' ')).toBe(false);
    expect(fireEvent.keyUp(document.activeElement!, { key: ' ' })).toBe(false);
    // a second later the key means the Undo
    await wait(1000);
    expect(press('Enter')).toBe(true);
    expect(press('Enter', true)).toBe(false);
    (document.activeElement as HTMLElement).blur();
    await wait(2400);
    await pick(/^Yes to q2/);
    expect(document.activeElement).toBe(document.body);
  });

  it('does not offer in "Your turn" what the call has just answered', async () => {
    asked = [question('q1', 'KAN-1'), question('w1', 'KAN-9', { level: 'can_wait' })];
    await open();
    await wait(1200);
    // the board is read before it has taken the answer in
    http.post.mockResolvedValueOnce({ data: { ...THREE[0], state: 'answering', undoLeftMs: 10_000 } });
    await pick(/^Yes to q1/);
    expect(document.body.textContent?.match(/Question q1\?/)).toBeNull();
  });

  it('opens news on the board of its ticket', async () => {
    const other = { id: 'p2', name: 'OPS', prefix: 'OPS', open: 1, waits: 0 };
    asked = [];
    const board = http.get.getMockImplementation()!;
    http.get.mockImplementation((path: string) =>
      board(path).then((answer: { data: HomeSnapshot }) =>
        path === '/api/home'
          ? { ...answer, data: { ...answer.data, projects: [...answer.data.projects, other] } }
          : answer,
      ),
    );
    await open();
    asked = [THREE[0]];
    await reread();
    reviews = [{ key: 'OPS-4', title: 'Title of OPS-4', by: 'Claude Code', since: 'now' }];
    await reread();
    await wait(1200);
    await press(/ready to read$/);
    await wait(1200);
    fireEvent.click(within(card('Claude Code')!).getByRole('button', { name: /^Open the page/ }));
    await wait();
    expect(homeAction).toHaveBeenCalledWith({ command: 'open-ticket', project: 'p2', ticket: 'OPS-4' });
  });

  it('puts off one that was put off elsewhere', async () => {
    await open();
    await wait(1200);
    asked = [{ ...THREE[0], remindAt: '2026-10-14T14:45:00Z' }, THREE[1], THREE[2]];
    await reread();
    await wait(1200);
    expect(words()).toContain('Question q2?');
    expect(screen.getByRole('button', { name: /^KAN-1, .*Waits for later$/ })).toBeTruthy();
    // brought back here, it stays
    await press(/^KAN-1, .*Waits for later$/);
    await reread();
    expect(words()).toContain('Question q1?');
  });

  const undoneElsewhere = async () => {
    asked = [THREE[0]];
    answering = [];
    await reread();
    await wait(1200);
  };

  it('calls again for one answered elsewhere and taken back with no reading in between', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    asked = [];
    answering = [question('q1', 'KAN-1', { state: 'answering' })];
    await reread();
    expect(card()).toBeNull();
    await undoneElsewhere();
    expect(words()).toContain('Question q1?');
  });

  it('calls again for one answered here and taken back elsewhere, and drops its line', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    await pick(/^Yes to q1/);
    await reread();
    await undoneElsewhere();
    expect(document.querySelector('.call-toast')).toBeNull();
    expect(words()).toContain('Question q1?');
  });

  it('gives the card back when the answer is taken back while it says who gave it', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    rows = [question('q1', 'KAN-1', { state: 'answering', answeredBy: 'Ha My' })];
    asked = [];
    await reread();
    expect(words()).toContain('Answered by Ha My.');
    asked = [THREE[0]];
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await wait(500);
    expect(words()).not.toContain('Answered by');
    expect(words()).toContain('Question q1?');
  });

  const focusOn = (name: RegExp) => within(card()!).getByRole('button', { name }).focus();

  it('moves the focus to the Undo of the answer just given, not to an older one', async () => {
    asked = [THREE[0], question('q2', 'KAN-2', { options: [] })];
    await open();
    await wait(1200);
    focusOn(/^Yes to q1/);
    await pick(/^Yes to q1/);
    (document.activeElement as HTMLElement).blur();
    await wait(2400);
    const field = answerField();
    field.focus();
    fireEvent.change(field, { target: { value: 'Filter bar' } });
    let take = () => undefined as void;
    const board = http.post.getMockImplementation()!;
    http.post.mockImplementationOnce(
      (path: string) => new Promise((resolve) => (take = () => resolve(board(path) as never))),
    );
    fireEvent.keyDown(field, { key: 'Enter' });
    await wait();
    take();
    await wait();
    expect(posted()).toHaveLength(2);
    expect(document.activeElement?.closest('.call-toast')?.textContent).toContain('Filter bar');
  });

  it('does not move the focus later for an answer that did not go', async () => {
    await open();
    await wait(1200);
    await pick(/^Yes to q1/);
    await wait(2400);
    http.post.mockRejectedValueOnce(refused(500));
    focusOn(/^Yes to q2/);
    await pick(/^Yes to q2/);
    (document.activeElement as HTMLElement).blur();
    await wait(1000);
    expect(document.activeElement).toBe(document.body);
  });

  it('leaves "Your turn" able to answer what can wait while one is put off', async () => {
    // asked after the one put off: it is not the longest waiting
    asked = [THREE[0], question('w1', 'KAN-9', { level: 'can_wait', askedAt: '2026-10-14T14:10:00Z' })];
    await open();
    await wait(1200);
    await press('Later, remind me in 10 min');
    // its buttons, not only its count, and first for the one that can wait
    expect(screen.getByRole('button', { name: /^Yes to w1/ })).toBeTruthy();
  });

  it('says it was not put off when the board cannot be reached', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    const board = http.get.getMockImplementation()!;
    http.get.mockImplementation((path: string) =>
      path === '/api/home' ? board(path) : Promise.reject(new Error('offline')),
    );
    http.post.mockRejectedValueOnce(refused());
    await press('Later, remind me in 10 min');
    expect(words()).toContain('It was not put off.');
  });

  it('keeps one brought back, though the clock of the board is far from this one', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    const remindAt = '2026-10-14T16:00:00Z';
    http.post.mockResolvedValueOnce({ data: { ...THREE[0], remindAt } });
    await press('Later, remind me in 10 min');
    await press(/^KAN-1, .*Waits for later$/);
    asked = [{ ...THREE[0], remindAt }];
    await reread();
    expect(words()).toContain('Question q1?');
  });

  it('brings one forward again to say that it may not be put off', async () => {
    http.post.mockRejectedValueOnce(refused(403));
    await open();
    await wait(1200);
    await press('Later, remind me in 10 min');
    expect(words()).toContain('Question q1?');
    expect(words()).toContain('Only the owner of this project can answer.');
  });

  it('reads the row when a gateway could not say what the board did', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    rows = [question('q1', 'KAN-1', { state: 'answered', answeredBy: 'Ha My' })];
    http.post.mockRejectedValueOnce(refused(502));
    await pick(/^Yes to q1/);
    expect(words()).toContain('Answered by Ha My.');
  });

  const tile = () => document.querySelector('.wg-k-your_turn')!;
  const answers = () => within(tile() as HTMLElement).queryAllByRole('button', { name: /^Yes to/ });

  it('only counts in "Your turn" while the screen is shared', async () => {
    await open();
    await wait(1200);
    act(() => tellState?.({ sharing: true }));
    await wait();
    expect(tile().textContent).toContain('waiting for your answer');
    expect(tile().textContent).not.toContain('Question q1?');
    expect(tile().innerHTML).not.toContain('Question q1?');
    expect(answers()).toEqual([]);
  });

  it('only counts in "Your turn" while words are typed elsewhere on Home', async () => {
    asked = [];
    await open();
    const elsewhere = document.body.appendChild(document.createElement('textarea'));
    act(() => elsewhere.focus());
    await wait();
    asked = [...THREE];
    await reread();
    expect(card()).toBeNull();
    expect(tile().textContent).toContain('waiting for your answer');
    elsewhere.remove();
  });

  it('brings nothing over Settings that stands open', async () => {
    asked = [];
    await open();
    await press(/^Settings/);
    asked = [...THREE];
    await reread();
    expect(card()).toBeNull();
    expect(homeCallSound).not.toHaveBeenCalled();
  });

  it('keeps the asker on a card whose AI says nothing any more, so the reminder is seen', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    await press('Later, remind me in 10 min');
    const onCard = () => document.querySelector('[data-cast="ticket:KAN-1"]');
    expect(onCard()).toBeTruthy();
    await wait(600_000);
    expect(onCard()?.className).toContain('pose-ask');
    // said as it is drawn
    expect(onCard()?.closest('button')?.getAttribute('aria-label')).not.toContain('resting');
  });

  it('says that "Later" failed also when others wait', async () => {
    await open();
    await wait(1200);
    http.post.mockRejectedValueOnce(refused(500));
    await press('Later, remind me in 10 min');
    await wait(1200);
    expect(words()).toContain('Question q1?');
    expect(words()).toContain('It was not put off.');
  });

  it('lets a question too tall for its card be scrolled with the keyboard', async () => {
    const tall = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.classList.contains('call-scroll') ? 230 : 0;
    });
    asked = [THREE[0]];
    await open();
    await wait(1200);
    expect(within(card()!).getByRole('region', { name: 'The whole question' }).getAttribute('tabindex')).toBe('0');
    tall.mockRestore();
  });

  const readAgain = async () => {
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await wait();
  };

  it('calls again for one whose "Answered by" card went just before it was taken back', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    rows = [question('q1', 'KAN-1', { state: 'answering', answeredBy: 'Ha My' })];
    asked = [];
    await readAgain();
    for (let i = 0; i < 40 && card(); i++) await wait(100);
    expect(card()).toBeNull();
    asked = [THREE[0]];
    rows = [THREE[0]];
    await wait(300);
    await readAgain();
    await wait(30_000);
    expect(words()).toContain('Question q1?');
  });

  it('does not stand one in front and in the row when the reading beats the reply to "Undo"', async () => {
    asked = [THREE[0]];
    await open();
    await wait(1200);
    await pick(/^Yes to q1/);
    await reread();
    let reply = () => undefined as void;
    http.post.mockImplementationOnce(() => new Promise((resolve) => (reply = () => resolve({ data: THREE[0] }))));
    await press('Undo');
    asked = [THREE[0]];
    answering = [];
    await readAgain();
    act(() => reply());
    await wait();
    expect(words()).toContain('Question q1?');
    expect(document.querySelectorAll('.call-waiter')).toHaveLength(0);
  });

  it('keeps "Send" of "Your turn" under the mouse while a call is held', async () => {
    const own = question('w1', 'KAN-9', { level: 'can_wait', options: [] });
    asked = [own];
    await open();
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Your answer' });
    act(() => field.focus());
    fireEvent.change(field, { target: { value: 'half' } });
    await wait();
    asked = [own, THREE[0]];
    await reread();
    const send = within(tile() as HTMLElement).getByRole('button', { name: /^Send/ });
    act(() => send.focus());
    await wait(80);
    expect(send.isConnected).toBe(true);
    expect(card()).toBeNull();
  });

  it('leaves the focus where it is when "Send" of "Your turn" is pressed', async () => {
    asked = [question('w1', 'KAN-9', { level: 'can_wait', options: [] })];
    await open();
    const send = within(tile() as HTMLElement).getByRole('button', { name: /^Send/ });
    expect(fireEvent.mouseDown(send)).toBe(false);
  });

  it('says a refused "Later" though the next question is being answered', async () => {
    asked = [THREE[0], question('q2', 'KAN-2', { options: [] })];
    await open();
    await wait(1200);
    let fail = () => undefined as void;
    http.post.mockImplementationOnce(() => new Promise((_, reject) => (fail = () => reject(refused(403)))));
    await press('Later, remind me in 10 min');
    await wait(2400);
    const field = answerField();
    field.focus();
    fireEvent.change(field, { target: { value: 'mid sentence' } });
    act(() => fail());
    await wait();
    expect(words()).toContain('Only the owner of this project can answer.');
  });

  it('leaves the field of the next question where it is when "Later" fails late', async () => {
    asked = [THREE[0], question('q2', 'KAN-2', { options: [] })];
    await open();
    await wait(1200);
    let fail = () => undefined as void;
    http.post.mockImplementationOnce(() => new Promise((_, reject) => (fail = () => reject(refused(500)))));
    await press('Later, remind me in 10 min');
    await wait(2400);
    const field = answerField();
    field.focus();
    fireEvent.change(field, { target: { value: 'mid sentence' } });
    act(() => fail());
    await wait();
    expect(field.isConnected).toBe(true);
    expect(document.querySelectorAll('.call-waiter')).toHaveLength(1);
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
