// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomeApp from './HomeApp';
import { SETTINGS_KEY } from './settings';
import type { HomeColumn, HomeProject, HomeSnapshot, HomeTicket } from './types';

const get = vi.hoisted(() => vi.fn());
vi.mock('../api/client', () => ({ client: { get } }));
vi.mock('../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));

const ticket = (key: string, over: Partial<HomeTicket> = {}): HomeTicket => ({
  key,
  title: `Title of ${key}`,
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

const KAN: HomeProject = { id: 'p1', name: 'KAN', prefix: 'KAN', open: 2, waits: 0 };
const NHA: HomeProject = { id: 'p2', name: 'NHÀ BẾP', prefix: 'NHA', open: 1, waits: 0 };

const columns = (...tickets: HomeTicket[]): HomeColumn[] =>
  (['todo', 'in-progress', 'review', 'testing', 'done'] as const).map((status) => {
    const own = tickets.filter((t) => t.status === status);
    return { status, name: status, total: own.length, tickets: own };
  });

const snapshot = (over: Partial<HomeSnapshot> = {}): HomeSnapshot => ({
  at: '2026-10-14T14:32:00Z',
  project: { id: 'p1', name: 'KAN', prefix: 'KAN' },
  projects: [KAN, NHA],
  days: 7,
  columns: columns(ticket('KAN-1')),
  reviews: [],
  ...over,
});

interface Ask {
  params: { project?: string; days: unknown };
}

/** The server: answers each question with what `board` says for it. */
let board: (params: Ask['params']) => HomeSnapshot | Error;
const homeAction = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  window.innerWidth = 1600;
  window.innerHeight = 1000;
  window.electronAPI = { homeAction } as unknown as Window['electronAPI'];
  board = () => snapshot();
  get.mockImplementation((_path: string, { params }: Ask) => {
    const answer = board(params);
    if (answer instanceof Error) return Promise.reject(answer);
    return Promise.resolve({ status: 200, data: answer, headers: { etag: 'W/"1"' } });
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  localStorage.clear();
  delete window.electronAPI;
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

async function open() {
  const view = render(<HomeApp />);
  await wait();
  return view;
}

const asked = () => get.mock.calls.map(([, options]) => (options as Ask).params);
const stored = () => JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');

describe('Home', () => {
  it('draws the board of the project the server picked, and keeps that project', async () => {
    await open();
    expect(screen.getByRole('button', { name: /^KAN last 7 days/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'todo, 1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^KAN-1, Title of KAN-1/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open board' })).toBeTruthy();
    expect(stored()).toMatchObject({ project: 'p1', days: 7 });
    expect(asked()[0]).toEqual({ project: undefined, days: 7 });
  });

  it('asks the app to open what is clicked, and says so until the app comes to the front', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: /^KAN-1,/ }));
    expect(homeAction).toHaveBeenLastCalledWith({ command: 'open-ticket', project: 'p1', ticket: 'KAN-1' });
    expect(screen.getByRole('status').textContent).toBe('KAN-1 opens in the app');
    act(() => void window.dispatchEvent(new Event('blur')));
    expect(screen.queryByRole('status')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'review, 0' }));
    expect(homeAction).toHaveBeenLastCalledWith({ command: 'open-column', project: 'p1', status: 'review' });
    fireEvent.click(screen.getByRole('button', { name: 'Open board' }));
    expect(homeAction).toHaveBeenLastCalledWith({ command: 'open-board', project: 'p1' });
    fireEvent.click(screen.getByRole('button', { name: 'New ticket' }));
    expect(homeAction).toHaveBeenLastCalledWith({ command: 'new-ticket', project: 'p1' });
    await wait(3000);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('changes the period and the project from the menu and remembers both', async () => {
    board = (params) =>
      snapshot({
        days: params.days as number,
        project: params.project === 'p2' ? { id: 'p2', name: 'NHÀ BẾP', prefix: 'NHA' } : snapshot().project,
      });
    await open();
    fireEvent.click(screen.getByRole('button', { name: /^KAN last 7 days/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Show changes from: 7 days' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '30 days' }));
    await wait();
    expect(stored()).toMatchObject({ days: 30 });
    expect(asked()[asked().length - 1]).toEqual({ project: 'p1', days: 30 });

    fireEvent.click(screen.getByRole('button', { name: /^KAN last 30 days/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'NHÀ BẾP' }));
    await wait();
    expect(stored()).toMatchObject({ project: 'p2', days: 30 });
    expect(screen.getByRole('button', { name: /^NHÀ BẾP last 30 days/ })).toBeTruthy();
  });

  it('moves in the menu with the arrows and closes it with Escape, back on the chip', async () => {
    await open();
    const chip = screen.getByRole('button', { name: /^KAN last 7 days/ });
    fireEvent.click(chip);
    const menu = screen.getByRole('menu', { name: 'Project' });
    // the projects are one choice, the last row opens the periods
    const rows = [...menu.querySelectorAll('[role^="menuitem"]')];
    expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(rows[rows.length - 1]);
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(rows[0]);
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(chip);
    fireEvent.click(chip);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('says that another project waits, and lists it first', async () => {
    board = () => snapshot({ projects: [KAN, { ...NHA, waits: 2 }] });
    await open();
    fireEvent.click(screen.getByRole('button', { name: '2 wait in NHÀ BẾP' }));
    expect(screen.getAllByRole('menuitemradio')[0].textContent).toBe('NHÀ BẾP, 2 wait');
  });

  it('offers all tickets and a new one when nothing changed in the period', async () => {
    board = (params) =>
      snapshot({
        days: params.days as number,
        columns: params.days === 'all' ? columns(ticket('KAN-1'), ticket('KAN-2')) : columns(),
      });
    await open();
    expect(screen.getByRole('heading', { name: 'Nothing changed in 7 days' })).toBeTruthy();
    const card = within(screen.getByText('2 older tickets in KAN.').closest('section') as HTMLElement);
    fireEvent.click(card.getByRole('button', { name: 'New ticket' }));
    expect(homeAction).toHaveBeenLastCalledWith({ command: 'new-ticket', project: 'p1' });
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    await wait();
    expect(stored()).toMatchObject({ days: 'all' });
    expect(screen.getByRole('button', { name: /^KAN all time/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^KAN-2,/ })).toBeTruthy();
  });

  it('says so when the project has no ticket at all', async () => {
    board = (params) => snapshot({ days: params.days as number, columns: columns() });
    await open();
    expect(screen.getByRole('heading', { name: 'No ticket yet.' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show all' })).toBeNull();
  });

  it('asks for a first project when there is none', async () => {
    board = () => snapshot({ project: null, projects: [], columns: columns() });
    await open();
    expect(screen.getByRole('heading', { name: 'No project yet' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open board' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add a project' }));
    expect(homeAction).toHaveBeenLastCalledWith({ command: 'new-project' });
  });

  it('forgets a project that is not there any more', async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ version: 1, project: 'gone', days: 7, movement: 'full' }));
    board = (params) =>
      params.project === 'gone' ? Object.assign(new Error('404'), { response: { status: 404 } }) : snapshot();
    await open();
    await wait();
    expect(stored()).toMatchObject({ project: 'p1' });
    expect(screen.getByRole('button', { name: /^KAN-1,/ })).toBeTruthy();
  });

  it('says that it cannot read the board, and reads it on "Try again"', async () => {
    board = () => new Error('refused');
    await open();
    expect(screen.getByRole('alert').textContent).toContain("Couldn't read the board.");
    expect(screen.getByRole('button', { name: 'To do' }).hasAttribute('disabled')).toBe(true);
    board = () => snapshot();
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' }));
    await wait();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: /^KAN-1,/ })).toBeTruthy();
  });

  it('keeps the last board when the server goes away, and nothing on it opens', async () => {
    vi.setSystemTime(new Date(2026, 9, 14, 14, 32));
    await open();
    board = () => new Error('refused');
    await wait(5000);
    expect(screen.getByRole('status').textContent).toBe('Not connected since 14:32');
    expect(screen.getByRole('button', { name: /^KAN-1,/ }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'New ticket' }).hasAttribute('disabled')).toBe(true);
    board = () => snapshot();
    await wait(5000);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('button', { name: /^KAN-1,/ }).hasAttribute('disabled')).toBe(false);
  });

  it('holds a change while the pointer is on the board, until "Show now" or a rest', async () => {
    const { container } = await open();
    const area = container.querySelector('.board-area') as HTMLElement;
    fireEvent.pointerEnter(area);
    board = () => snapshot({ columns: columns(ticket('KAN-1', { status: 'done' })) });
    await wait(5000);
    expect(screen.getByRole('status').textContent).toContain('1 change waits while the pointer is on the board');
    expect(screen.getByRole('button', { name: 'todo, 1' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show now' }));
    expect(screen.getByRole('button', { name: 'done, 1' })).toBeTruthy();

    fireEvent.pointerEnter(area);
    board = () => snapshot({ columns: columns(ticket('KAN-1', { status: 'review' })) });
    await wait(5000);
    expect(screen.getByRole('button', { name: 'done, 1' })).toBeTruthy();
    // ten seconds without a movement of the pointer
    await wait(5000);
    expect(screen.getByRole('button', { name: 'review, 1' })).toBeTruthy();
  });

  it('reads nothing while the page is hidden, and at once when it is shown', async () => {
    await open();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    const before = get.mock.calls.length;
    await wait(20_000);
    expect(get.mock.calls).toHaveLength(before);
    expect(screen.getByRole('main').className).toBe('desk');
    visibility.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await wait();
    expect(get.mock.calls).toHaveLength(before + 1);
    expect(screen.getByRole('main').className).toBe('desk is-live');
  });
});
