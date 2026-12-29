// @vitest-environment jsdom
/** What a person could lose or be misled by: each of these was seen on the built screen. */
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showColumn, type HomeAction } from './actions';
import { doFromHome, type AppSurface } from './fromHome';
import HomeApp from './HomeApp';
import { Line } from './notices';
import { SETTINGS_KEY } from './settings';
import type { HomeColumn, HomeProject, HomeSnapshot, HomeTicket, Status } from './types';
import { changesBetween, useHeld } from './useHeld';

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
const STATUSES: Status[] = ['backlog', 'todo', 'in-progress', 'review', 'testing', 'done'];

const columns = (...tickets: HomeTicket[]): HomeColumn[] =>
  STATUSES.map((status) => {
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

let board: (params: Ask['params']) => HomeSnapshot | Error | 'never';
const homeAction = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  window.innerWidth = 1600;
  window.innerHeight = 1000;
  window.electronAPI = { homeAction } as unknown as Window['electronAPI'];
  board = () => snapshot();
  get.mockImplementation((_path: string, { params }: Ask) => {
    const answer = board(params);
    if (answer === 'never') return new Promise(() => undefined);
    if (answer instanceof Error) return Promise.reject(answer);
    return Promise.resolve({ status: 200, data: answer, headers: {} });
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  localStorage.clear();
  document.body.innerHTML = '';
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  delete window.electronAPI;
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

async function open() {
  const view = render(<HomeApp />);
  await wait();
  return view;
}

const gone = () => Object.assign(new Error('404'), { response: { status: 404 } });
const chip = () => screen.getByRole('button', { name: /(last \d+ days|today|all time|Loading)/ });

describe('a project that is deleted while Home shows it', () => {
  it('gives way to another one instead of being asked for over and over', async () => {
    await open();
    board = (params) =>
      params.project === 'p1' ? gone() : snapshot({ project: { id: 'p2', name: 'NHÀ BẾP', prefix: 'NHA' } });
    await wait(5000);
    await wait(100);
    expect(get.mock.calls.length).toBeLessThan(6);
    expect(chip().textContent).toContain('NHÀ BẾP');
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}').project).toBe('p2');
  });
});

describe('changes under a resting pointer', () => {
  const todo = (...tickets: HomeTicket[]) => columns(...tickets);

  it('counts a card that only moves up its own column, so it waits too', () => {
    const before = todo(ticket('KAN-1', { updatedAt: '1' }), ticket('KAN-2', { updatedAt: '1' }));
    const after = todo(ticket('KAN-2', { updatedAt: '2' }), ticket('KAN-1', { updatedAt: '1' }));
    expect(changesBetween(before, after)).toBe(1);
    expect(changesBetween(before, todo(...before[1].tickets.slice().reverse()))).toBe(1);
    expect(changesBetween(before, todo(ticket('KAN-1', { updatedAt: '9' }), before[1].tickets[1]))).toBe(0);
  });

  it('lets go when the board cannot be clicked any more', () => {
    const first = todo(ticket('KAN-1'));
    const hook = renderHook(({ latest, off }) => useHeld(latest, 'q', off), {
      initialProps: { latest: first, off: false },
    });
    act(() => hook.result.current.handlers.onPointerEnter());
    hook.rerender({ latest: first, off: true });
    const next = todo(ticket('KAN-1', { status: 'done' }));
    hook.rerender({ latest: next, off: false });
    expect(hook.result.current.columns).toBe(next);
  });
});

describe('a project whose tickets are all in Backlog', () => {
  const backlog = () =>
    snapshot({
      columns: columns(ticket('KAN-1', { status: 'backlog' }), ticket('KAN-2', { status: 'backlog' })),
    });

  it('is not called empty, and the menu leads to the column a narrow screen does not show', async () => {
    board = () => backlog();
    await open();
    expect(screen.queryByRole('heading', { name: /Nothing changed|No ticket/ })).toBeNull();
    fireEvent.click(chip());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Backlog, 2 tickets' }));
    expect(homeAction).toHaveBeenLastCalledWith({ command: 'open-column', project: 'p1', status: 'backlog' });
  });

  it('has no such row where the column is on screen', async () => {
    window.innerWidth = 1920;
    window.innerHeight = 1080;
    board = () => backlog();
    await open();
    fireEvent.click(chip());
    expect(screen.queryByRole('menuitem', { name: /^Backlog,/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'backlog, 2' })).toBeTruthy();
  });
});

describe('the menu', () => {
  it('has a row that opens the periods, said as such', async () => {
    await open();
    fireEvent.click(chip());
    const row = screen.getByRole('menuitem', { name: 'Show changes from: 7 days' });
    expect(row.getAttribute('aria-haspopup')).toBe('menu');
  });
});

describe('a board that cannot be read any more', () => {
  it('keeps saying which period it shows, and offers no other', async () => {
    board = (params) => (params.days === 7 ? snapshot() : new Error('refused'));
    await open();
    fireEvent.click(chip());
    fireEvent.click(screen.getByRole('menuitem', { name: /^Show changes from/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '30 days' }));
    await wait();
    expect(chip().textContent).toContain('last 7 days');
    expect(chip().hasAttribute('disabled')).toBe(true);
  });

  it('gives the focus to "Try again" when nothing was ever read', async () => {
    board = () => new Error('refused');
    await open();
    expect(document.activeElement).toBe(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' }));
  });
});

describe('a project with no ticket', () => {
  it('says nothing about the period before it knows whether older tickets exist', async () => {
    board = (params) => (params.days === 'all' ? 'never' : snapshot({ columns: columns() }));
    await open();
    expect(screen.queryByRole('heading', { name: /Nothing changed/ })).toBeNull();
  });
});

describe('the project the app shows', () => {
  it('is read again when the app changes it', async () => {
    localStorage.setItem('activeProjectId', 'p1');
    await open();
    const widget = () => screen.getByRole('button', { name: /Open board/ }).parentElement as HTMLElement;
    expect(widget().textContent).not.toContain('KAN');
    localStorage.setItem('activeProjectId', 'p2');
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'activeProjectId' })));
    expect(widget().textContent).toContain('KAN');
  });
});

describe('a line that goes', () => {
  it('leaves a copy that fades, which nothing reads or clicks', async () => {
    HTMLElement.prototype.animate = vi.fn(() => ({ cancel: () => undefined }) as Animation);
    const { container, rerender } = render(
      <main className="desk is-live">
        <Line>Saved</Line>
      </main>,
    );
    rerender(<main className="desk is-live" />);
    await wait();
    const ghost = container.querySelector('[data-ghost]');
    expect(ghost?.getAttribute('aria-hidden')).toBe('true');
    expect(ghost?.hasAttribute('inert')).toBe(true);
    expect(vi.mocked(HTMLElement.prototype.animate).mock.calls[0]?.[1]).toMatchObject({ duration: 180 });
  });

  it('is simply gone when Home stands still', async () => {
    HTMLElement.prototype.animate = vi.fn(() => ({ cancel: () => undefined }) as Animation);
    const { container, rerender } = render(
      <main className="desk">
        <Line>Saved</Line>
      </main>,
    );
    rerender(<main className="desk" />);
    await wait();
    expect(container.querySelector('.hello')).toBeNull();
  });
});

describe('what Home asks the app', () => {
  const surface = (draft: boolean) => {
    const calls: string[] = [];
    const say =
      (word: string) =>
      (value = '') =>
        void calls.push(value ? `${word} ${value}` : word);
    const app: AppSurface = {
      draft,
      keepDraft: say('keep'),
      addProject: say('add'),
      openTicket: say('ticket'),
      closeTicket: say('close'),
      showBoard: say('board'),
      newTicket: say('new'),
      showColumn: say('column'),
    };
    return { app, calls };
  };
  const run = (action: HomeAction, draft = false) => {
    const { app, calls } = surface(draft);
    doFromHome(action, app);
    return calls;
  };

  it('never throws away a new ticket that is being written', () => {
    const all: HomeAction[] = [
      { command: 'open-board', project: 'p2' },
      { command: 'open-column', project: 'p2', status: 'review' },
      { command: 'new-ticket', project: 'p2' },
      { command: 'open-ticket', project: 'p2', ticket: 'NHA-1' },
      { command: 'new-project' },
    ];
    for (const action of all) expect(run(action, true)).toEqual(['keep']);
  });

  it('closes the ticket that covers the board before it shows what was asked', () => {
    expect(run({ command: 'open-board', project: 'p2' })).toEqual(['close', 'board p2']);
    expect(run({ command: 'new-ticket', project: 'p2' })).toEqual(['close', 'board p2', 'new']);
    expect(run({ command: 'open-column', project: 'p2', status: 'review' })).toEqual([
      'close',
      'board p2',
      'column review',
    ]);
    expect(run({ command: 'open-ticket', project: 'p2', ticket: 'NHA-1' })).toEqual(['ticket NHA-1']);
    expect(run({ command: 'new-project' })).toEqual(['add']);
  });

  it('scrolls to a column that is drawn a moment later', async () => {
    const scrolled = vi.fn();
    showColumn('review');
    await wait(300);
    const column = document.createElement('div');
    column.dataset.columnId = 'review';
    column.scrollIntoView = scrolled;
    document.body.append(column);
    await wait(200);
    expect(scrolled).toHaveBeenCalledTimes(1);
    await wait(10_000);
    expect(scrolled).toHaveBeenCalledTimes(1);
  });
});
