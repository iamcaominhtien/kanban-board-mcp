// @vitest-environment jsdom
/** The ready layouts, the wish and the settings as a person uses them, on a server that only this test answers. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomeApp from '../HomeApp';
import { loadSettings, SETTINGS_KEY } from '../settings';
import type { HomeColumn, HomeSnapshot, HomeTicket } from '../types';
import { samePlaces } from './layouts';
import { suggestionOf } from './suggest';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../api/client', () => ({ client: api }));
vi.mock('../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));

const ticket = (key: string, working = false): HomeTicket => ({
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
  worker: working ? ({ state: 'work', name: 'Team' } as unknown as HomeTicket['worker']) : null,
  note: null,
  runId: null,
  startedAt: null,
  lastStepAt: null,
});

const STATUSES = ['backlog', 'todo', 'in-progress', 'review', 'testing', 'done'] as const;
const columns = (tickets: HomeTicket[]): HomeColumn[] =>
  STATUSES.map((status) => {
    const own = tickets.filter((t) => t.status === status);
    return { status, name: status === 'backlog' ? 'Backlog' : status, total: own.length, tickets: own };
  });

const snapshot = (over: Partial<HomeSnapshot> = {}): HomeSnapshot => ({
  at: '2026-10-14T14:32:00Z',
  project: { id: 'p1', name: 'KAN', prefix: 'KAN' },
  projects: [
    { id: 'p1', name: 'KAN', prefix: 'KAN', open: 2, waits: 0 },
    { id: 'p2', name: 'Kitchen', prefix: 'KIT', open: 1, waits: 0 },
  ],
  days: 7,
  columns: columns([ticket('KAN-1')]),
  reviews: [],
  ...over,
});

let data: HomeSnapshot;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 9, 14, 14, 32).getTime() });
  window.innerWidth = 1600;
  window.innerHeight = 1000;
  data = snapshot();
  api.get.mockImplementation((path: string) =>
    Promise.resolve({
      status: 200,
      data: path === '/api/home/wish' ? { ready: true, message: '' } : data,
      headers: {},
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  localStorage.clear();
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

async function open() {
  render(<HomeApp />);
  await wait();
}

const press = async (name: string | RegExp, role = 'button') => {
  fireEvent.click(screen.getByRole(role, { name }));
  await wait();
};

const widgets = () => [...document.querySelectorAll<HTMLElement>('.place[data-key]')].map((e) => e.dataset.key!);
const places = () =>
  [...document.querySelectorAll<HTMLElement>('.place[data-key]')].map(
    (e) => `${e.dataset.key} ${e.getAttribute('style')}`,
  );
const chooseLayout = async (name: string) => {
  await press('Layouts');
  await press(new RegExp(`^${name}\\.`));
};
const boardShown = () => screen.queryByRole('button', { name: /^KAN-1,/ }) !== null;
const stored = () => JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');

/** Takes a widget off through "Arrange widgets". */
async function takeOff(name: string) {
  await press('Layouts');
  await press('Arrange widgets');
  await press(`Take off ${name}`);
  await press('Done');
}

const wish = async (words: string) => {
  await press('Layouts');
  fireEvent.change(screen.getByLabelText('Or say what you want to see'), { target: { value: words } });
  await press('Ask AI');
};

const answer = {
  note: 'Tokens are on top.',
  places: [{ id: 'tokens', size: '2x1', col: 0, row: 0 }],
};

describe('the ready layouts', () => {
  it('changes to Side and back, and leaves Board and shelf as it was', async () => {
    await open();
    const before = places();
    await chooseLayout('Side');
    expect(boardShown()).toBe(false);
    await takeOff('Review');
    expect(widgets()).not.toContain('review');
    await chooseLayout('Board and shelf');
    expect(boardShown()).toBe(true);
    expect(places()).toEqual(before);
    await chooseLayout('Side');
    expect(widgets()).not.toContain('review');
    expect(stored().own.side['16:10'].map((p: { id: string }) => p.id)).not.toContain('review');
    expect(stored().own['board-shelf']).toBeUndefined();
  });

  it('keeps the changes of one screen ratio apart from another', async () => {
    await open();
    await takeOff('Review');
    expect(Object.keys(stored().own['board-shelf'])).toEqual(['16:10']);
    cleanup();
    window.innerHeight = 900;
    await open();
    expect(widgets()).toContain('review');
  });

  it('resets only the layout on screen, after asking', async () => {
    await open();
    await takeOff('Review');
    await chooseLayout('Side');
    await takeOff('Overdue');
    await press('Layouts');
    await press('Reset');
    expect(screen.getByRole('dialog', { name: 'Reset Side?' })).toBeTruthy();
    await press('Cancel');
    expect(widgets()).not.toContain('overdue');
    await press('Reset');
    fireEvent.click(screen.getByRole('dialog', { name: 'Reset Side?' }).querySelector('.bt:not(.bt-sand)')!);
    await wait();
    expect(widgets()).toContain('overdue');
    expect(screen.getByText('Side is as it was at first.')).toBeTruthy();
    expect(stored().own['board-shelf']['16:10'].map((p: { id: string }) => p.id)).not.toContain('review');
  });

  it('never moves a widget by itself, also when a suggestion applies', async () => {
    await open();
    const before = places();
    data = snapshot({ questions: [{ id: 'q' }, { id: 'r' }, { id: 's' }] as HomeSnapshot['questions'] });
    await wait(60_000);
    expect(places()).toHaveLength(before.length);
    await press('Layouts');
    expect(screen.getByText('3 questions wait for you.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Board and shelf\./ }).getAttribute('aria-pressed')).toBe('true');
    await press(/^Suggested now: Your turn/);
    expect(boardShown()).toBe(false);
  });
});

describe('a wish', () => {
  it('shows what Claude proposes and stores nothing until Keep; Put back restores', async () => {
    api.post.mockResolvedValue({ data: answer });
    await open();
    const before = places();
    await wish('tokens');
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(widgets()).toEqual(['tokens']);
    expect(stored()?.own).toBeUndefined();
    await press('Put back');
    expect(places()).toEqual(before);
    expect(stored()?.own).toBeUndefined();
  });

  it('keeps the layout, and Put back after it gives the old one again', async () => {
    api.post.mockResolvedValue({ data: answer });
    await open();
    const before = places();
    await wish('tokens');
    await press('Keep');
    expect(screen.getByText('Kept as your own layout')).toBeTruthy();
    expect(stored().own['board-shelf']['16:10']).toEqual(answer.places);
    await press('Put back');
    expect(places()).toEqual(before);
    expect(stored().own['board-shelf']['16:10']).toBeUndefined();
  });

  it('changes nothing and says why when Home cannot draw it', async () => {
    const detail = 'Home has no calendar widget. Nothing changed.';
    api.post.mockRejectedValue({ response: { status: 422, data: { detail } } });
    await open();
    const before = places();
    await wish('my calendar');
    expect(screen.getByText(detail)).toBeTruthy();
    expect(places()).toEqual(before);
    expect(stored()?.own).toBeUndefined();
  });

  it('is off with the reason without a Claude account, and sends nothing', async () => {
    const message = 'No Claude account on this computer. Sign in with claude to ask.';
    api.get.mockImplementation((path: string) =>
      Promise.resolve({
        status: 200,
        data: path === '/api/home/wish' ? { ready: false, message } : data,
        headers: {},
      }),
    );
    await open();
    await press('Layouts');
    expect(screen.getByText(message)).toBeTruthy();
    expect((screen.getByLabelText('Or say what you want to see') as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull();
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('the settings', () => {
  const settings = () => press('Settings, Home and lock screen');

  it('offer the paintings under "Background", and draw a stored name they do not know as the first', async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ background: 'no-such-painting' }));
    await open();
    expect(document.querySelector('.desk')?.getAttribute('data-painting')).toBe('starry');
    await settings();
    await press('Background: The Starry Night');
    const list = screen.getByRole('listbox', { name: 'Background' });
    expect(list.querySelector('[aria-selected="true"]')?.textContent).toBe('The Starry Night✓');
    expect(list.querySelector('img')?.getAttribute('src')).toContain('starry-night');
    await press(/The Starry Night/, 'option');
    expect(stored().background).toBe('starry');
  });

  it('change the painting at once, with its own still and drawings', async () => {
    await open();
    await settings();
    await press('Background: The Starry Night');
    await press(/Impression, Sunrise/, 'option');
    expect(stored().background).toBe('sunrise');
    expect(document.querySelector('.desk')?.getAttribute('data-painting')).toBe('sunrise');
    expect(document.querySelector('.desk-paint')?.getAttribute('src')).toContain('sunrise-16x');
  });

  it('follow a new period at once and remember it', async () => {
    await open();
    await settings();
    await press(/^Show changes from:/);
    await press('30 days', 'option');
    expect(stored().days).toBe(30);
    expect(api.get.mock.calls.slice(-1)[0]?.[1]).toMatchObject({ params: { days: 30 } });
    await press('Done');
    expect(document.activeElement?.getAttribute('data-focus')).toBe('gear');
  });

  it('open Home with the layout of "Start with"', async () => {
    await open();
    await settings();
    await press(/^Start with:/);
    await press('Shelf', 'option');
    expect(boardShown()).toBe(false);
    cleanup();
    await open();
    expect(boardShown()).toBe(false);
  });

  it('open Home on the chosen project', async () => {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ version: 1, days: 7, movement: 'full', project: 'p1', startProject: 'p2' }),
    );
    await open();
    expect(loadSettings().project).toBe('p2');
  });

  it('leave the Backlog column out when it is turned off', async () => {
    window.innerHeight = 900;
    data = snapshot({ columns: columns([ticket('KAN-1'), { ...ticket('KAN-9'), status: 'backlog' }]) });
    await open();
    expect(screen.getByRole('button', { name: /^KAN-9,/ })).toBeTruthy();
    await settings();
    await press('Backlog column', 'switch');
    expect(screen.queryByRole('button', { name: /^KAN-9,/ })).toBeNull();
  });

  it('take the suggestion and the wish out when turned off', async () => {
    await open();
    await settings();
    await press('Suggest a layout', 'switch');
    await press('Ask AI for a layout', 'switch');
    await press('Done');
    await press('Layouts');
    expect(screen.queryByText(/^Suggested now/)).toBeNull();
    expect(screen.getByText('Ask AI for a layout is off in Settings.')).toBeTruthy();
    expect(api.get.mock.calls.map(([path]) => path)).not.toContain('/api/home/wish');
  });

  it('keep what the version before stored', async () => {
    const old = {
      version: 1,
      project: 'p1',
      days: 14,
      movement: 'calm',
      layout: 'board-shelf',
      own: { 'board-shelf': { '16:10': [{ id: 'tokens', size: '2x1', col: 0, row: 0 }] } },
    };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(old));
    await open();
    expect(widgets()).toEqual(['tokens']);
    expect(loadSettings()).toEqual(old);
    expect(localStorage.getItem('kb.home.v1.bak')).toBeNull();
  });
});

/** Makes every write to the storage fail; returns how to let them through again. */
function failingStorage() {
  const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('full');
  });
  return () => spy.mockRestore();
}

const ids = (layout: string) => stored()?.own?.[layout]?.['16:10']?.map((p: { id: string }) => p.id);

describe('what a layout keeps is its own', () => {
  it('does not write a change that could not be stored into another layout', async () => {
    await open();
    await chooseLayout('Side');
    await takeOff('Overdue');
    await chooseLayout('Board and shelf');
    const mend = failingStorage();
    await takeOff('Review');
    mend();
    await chooseLayout('Side');
    expect(widgets()).not.toContain('open_board');
    expect(widgets()).toContain('review');
    await takeOff('Apps');
    expect(ids('side')).not.toContain('apps');
    expect(ids('side')).not.toContain('open_board');
    expect(ids('board-shelf')).not.toContain('review');
    expect(ids('board-shelf')).toContain('open_board');
  });

  it('offers no "Put back" of a kept wish once something else was changed', async () => {
    api.post.mockResolvedValue({ data: answer });
    await open();
    await wish('tokens');
    await press('Keep');
    await press('Widgets');
    await press('Done');
    expect(screen.queryByText('Kept as your own layout')).toBeNull();
  });

  it('keeps the rest out of reach while a proposal is shown', async () => {
    api.post.mockResolvedValue({ data: answer });
    await open();
    await wish('tokens');
    for (const name of ['Widgets', 'Layouts', 'Settings, Home and lock screen']) {
      expect(screen.getByRole('button', { name }).closest('[inert]')).toBeTruthy();
    }
    expect(document.querySelector('.place')?.closest('[inert]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Keep' }).closest('[inert]')).toBeNull();
  });

  it('keeps the layout on screen when Reset cannot be stored', async () => {
    await open();
    await takeOff('Review');
    const mend = failingStorage();
    await press('Layouts');
    await press('Reset');
    fireEvent.click(screen.getByRole('dialog', { name: /^Reset/ }).querySelector('.bt:not(.bt-sand)')!);
    await wait();
    expect(screen.getByText("Couldn't save Home.")).toBeTruthy();
    expect(widgets()).not.toContain('review');
    mend();
  });

  it('stores no ticket of the day with a layout, and keeps every square when a ticket leaves', async () => {
    const doing = (key: string) => ({ ...ticket(key), status: 'in-progress' as const });
    data = snapshot({ columns: columns([doing('KAN-1'), doing('KAN-2'), doing('KAN-3')]) });
    await open();
    await chooseLayout('Shelf');
    const at = () =>
      places()
        .filter((p) => p.startsWith('ticket'))
        .map((p) => p.split(' ').slice(1).join(' '));
    const before = at();
    expect(before).toHaveLength(3);
    await takeOff('Overdue');
    expect(JSON.stringify(stored().own.shelf)).not.toContain('KAN-');
    data = snapshot({ columns: columns([doing('KAN-3')]) });
    await wait(60_000);
    expect(at()).toEqual(before);
  });

  it('closes the menu when "Layouts" is pressed again', async () => {
    await open();
    await press('Layouts');
    const button = screen.getByRole('button', { name: 'Layouts' });
    fireEvent.blur(document.activeElement!, { relatedTarget: button });
    fireEvent.click(button);
    await wait();
    expect(screen.queryByRole('dialog', { name: 'Layouts' })).toBeNull();
  });

  it('keeps Tab inside the settings and the Reset question', async () => {
    await open();
    await press('Settings, Home and lock screen');
    expect(document.querySelector('.place')?.closest('[inert]')).toBeTruthy();
    await press('Done');
    await press('Layouts');
    await press('Reset');
    const dialog = screen.getByRole('dialog', { name: /^Reset/ });
    const [cancel, reset] = [...dialog.querySelectorAll('button')];
    expect(document.activeElement).toBe(reset);
    fireEvent.keyDown(reset, { key: 'Tab' });
    expect(document.activeElement).toBe(cancel);
    fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(reset);
  });

  it('does not suggest the layout on screen', async () => {
    await open();
    await chooseLayout('Picture');
    await press('Layouts');
    expect(screen.queryByText(/^Suggested now/)).toBeNull();
  });
});

describe('the suggestion', () => {
  const questions = (n: number) => Array.from({ length: n }, () => ({})) as HomeSnapshot['questions'];
  const working = (n: number) => columns(Array.from({ length: n }, (_, i) => ticket(`KAN-${i}`, true)));

  it.each([
    ['more than two questions', snapshot({ questions: questions(3) }), 20, true, 'turn'],
    ['three tickets being worked on', snapshot({ columns: working(3), questions: questions(2) }), 20, true, 'board'],
    ['a shared screen', snapshot({ questions: questions(1) }), 10, true, 'picture'],
    ['the evening', snapshot({ questions: questions(1) }), 19, false, 'picture'],
    ['nothing waiting', snapshot(), 10, false, 'picture'],
    ['a question and no rule', snapshot({ questions: questions(1) }), 18, false, undefined],
  ])('follows %s', (_, board, hour, shared, layout) => {
    expect(suggestionOf(board, hour, shared)?.layout).toBe(layout);
  });

  it('compares layouts whatever the order', () => {
    const a = { id: 'tokens', size: '2x1' as const, col: 0, row: 0 };
    const b = { id: 'apps', size: '1x1' as const, col: 2, row: 0 };
    expect(samePlaces([a, b], [b, a])).toBe(true);
    expect(samePlaces([a], [{ ...a, col: 1 }])).toBe(false);
  });
});

describe('what the tester found', () => {
  it('offers no "Put back" once another window changed the settings', async () => {
    api.post.mockResolvedValue({ data: answer });
    await open();
    await wish('tokens');
    await press('Keep');
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: SETTINGS_KEY }));
    });
    expect(screen.queryByRole('button', { name: 'Put back' })).toBeNull();
  });

  it('shows no ticket twice when a layout has more places than tickets', async () => {
    const doing = (key: string, working: boolean): HomeTicket => ({ ...ticket(key, working), status: 'in-progress' });
    data = snapshot({ columns: columns([doing('KAN-1', true), doing('KAN-2', false)]) });
    await open();
    await chooseLayout('Side');
    const tiles = [...document.querySelectorAll('.place[data-key^="ticket"]')].map((e) => e.textContent ?? '');
    expect(tiles).toHaveLength(3);
    expect(tiles.filter((t) => t.includes('Title of KAN-1'))).toHaveLength(1);
  });

  it('gives the focus back to "Layouts" once the header is in reach again', async () => {
    api.post.mockResolvedValue({ data: answer });
    await open();
    await wish('tokens');
    const reached: boolean[] = [];
    const real = HTMLElement.prototype.focus;
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement) {
      if (this.dataset.focus === 'layouts') reached.push(this.closest('[inert]') === null);
      real.call(this);
    });
    await press('Put back');
    expect(reached).toEqual([true]);
  });

  it('says something over a proposal that came with no note', async () => {
    api.post.mockResolvedValue({ data: { ...answer, note: '' } });
    await open();
    await wish('tokens');
    expect(screen.getByText("Claude's layout for your wish.")).toBeTruthy();
  });

  it('keeps Tab in the settings from Done to the last switch and back', async () => {
    await open();
    await press('Settings, Home and lock screen');
    const done = screen.getByRole('button', { name: 'Done' });
    const last = screen.getByRole('switch', { name: 'Ask AI for a layout' });
    done.focus();
    fireEvent.keyDown(done, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(done);
  });

  it('keeps the keys in the settings after a click on its empty part or its corner', async () => {
    await open();
    await press('Settings, Home and lock screen');
    const panel = screen.getByRole('dialog', { name: 'Settings, Home & lock screen' });
    const done = screen.getByRole('button', { name: 'Done' });
    const last = screen.getByRole('switch', { name: 'Ask AI for a layout' });
    panel.focus();
    fireEvent.keyDown(panel, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
    // the corner lies outside the rounded panel, so the focus falls to the page
    last.blur();
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(document.activeElement).toBe(done);
    done.blur();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await wait();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes only the open list with Escape, not the settings around it', async () => {
    await open();
    await press('Settings, Home and lock screen');
    fireEvent.click(screen.getByRole('button', { name: /^Movement/ }));
    await wait();
    fireEvent.keyDown(screen.getByRole('listbox', { name: 'Movement' }), { key: 'Escape' });
    await wait();
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Settings, Home & lock screen' })).toBeTruthy();
  });

  it('draws its panels as dialogs, none of them over the rest of the page', async () => {
    await open();
    await press('Settings, Home and lock screen');
    expect(screen.getByRole('dialog').matches('dialog[open]')).toBe(true);
    await press('Done');
    await press('Layouts');
    expect(screen.getByRole('dialog').matches('dialog[open]')).toBe(true);
    await press('Reset');
    expect(screen.getByRole('dialog', { name: /^Reset/ }).matches('dialog[open]')).toBe(true);
  });

  it('gives the focus back to Reset after Cancel', async () => {
    await open();
    await press('Layouts');
    await press('Reset');
    await press('Cancel');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Reset' }));
  });

  it('opens the list of a choice beside its own row', async () => {
    await open();
    await press('Settings, Home and lock screen');
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(300);
    await press(/^Start with:/);
    expect(screen.getByRole('listbox', { name: 'Start with' }).style.top).toBe('300px');
  });

  it('has the rows of Home on the desktop with the others under "Computer"', async () => {
    const view = { supported: true, on: false, displays: 'main', startWithComputer: false, introduced: true };
    const desktop = {
      get: vi.fn().mockResolvedValue(view),
      set: vi.fn().mockResolvedValue({ ...view, on: true }),
      onChange: vi.fn(() => () => {}),
    };
    window.electronAPI = { homeDesktop: desktop, platform: 'linux', getBackendPort: vi.fn() } as never;
    try {
      await open();
      await press('Settings, Home and lock screen');
      await press('Home on the desktop', 'switch');
      expect(desktop.set).toHaveBeenCalledWith({ on: true });
      // each screen has its own setup now, so there is no one switch for the others
      expect(screen.queryByRole('button', { name: /^Other displays:/ })).toBeNull();
    } finally {
      delete window.electronAPI;
    }
  });
});

describe('what the second round found', () => {
  const desktop = (over: object = {}) => {
    const view = { supported: true, on: false, displays: 'main', startWithComputer: false, introduced: false, ...over };
    const api = {
      get: vi.fn().mockResolvedValue(view),
      set: vi.fn().mockResolvedValue({ ...view, on: true }),
      onChange: vi.fn(() => () => {}),
    };
    window.electronAPI = { homeDesktop: api, platform: 'linux', getBackendPort: vi.fn() } as never;
    return api;
  };
  afterEach(() => {
    delete window.electronAPI;
    window.history.replaceState(null, '', '/');
  });

  it('asks its question outside the scaled screen and gives the focus back to the switch', async () => {
    desktop();
    await open();
    await press('Settings, Home and lock screen');
    const turn = screen.getByRole('switch', { name: 'Home on the desktop' });
    turn.focus();
    await press('Home on the desktop', 'switch');
    expect(screen.getByRole('dialog', { name: 'Home on the desktop' }).closest('.desk')).toBeNull();
    await press('Not now');
    await wait(500);
    expect(document.activeElement).toBe(turn);
  });

  it.each(['?home=1&desktop=main&again=1', '?home=1&desktop=painting'])(
    'does not go back to the start project in the window %s',
    async (search) => {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...loadSettings(), startProject: 'p2', project: 'p1' }));
      window.history.replaceState(null, '', search);
      // no reading of the board, which would store its own project over the start one
      api.get.mockImplementation(() => new Promise(() => {}));
      await open();
      expect(stored().project).toBe('p1');
    },
  );

  it('keeps a Ticket that Claude returns empty picking its own', async () => {
    const doing = (key: string): HomeTicket => ({ ...ticket(key, true), status: 'in-progress' });
    data = snapshot({ columns: columns([doing('KAN-1'), doing('KAN-2')]) });
    const at = (col: number) => ({ id: 'ticket', size: '2x1', col, row: 0 });
    api.post.mockResolvedValue({
      data: { note: 'Three.', places: [{ ...at(0), ticket: 'KAN-1' }, { ...at(2), ticket: 'KAN-2' }, at(4)] },
    });
    await open();
    await chooseLayout('Side');
    await wish('tickets');
    await press('Keep');
    expect(stored().own.side['16:10'].map((p: { auto?: number }) => p.auto)).toEqual([0, 1, 2]);
  });

  it('sends a wish typed before the account was looked at', async () => {
    api.get.mockImplementation((path: string) =>
      path === '/api/home/wish' ? new Promise(() => {}) : Promise.resolve({ status: 200, data, headers: {} }),
    );
    api.post.mockResolvedValue({ data: answer });
    await open();
    await press('Layouts');
    const field = screen.getByLabelText('Or say what you want to see');
    fireEvent.change(field, { target: { value: 'tokens' } });
    expect(screen.getByRole('button', { name: 'Ask AI' }).hasAttribute('disabled')).toBe(false);
  });

  it('keeps the resting teams out of reach behind the settings', async () => {
    await open();
    await press('Settings, Home and lock screen');
    expect(document.querySelector('dialog[aria-modal]')?.getAttribute('tabindex')).toBe('-1');
  });
});

describe('what the third round found', () => {
  it('keeps the Ticket places that have no ticket yet when a wish is kept', async () => {
    data = snapshot({ columns: columns([{ ...ticket('KAN-1', true), status: 'in-progress' }]) });
    await open();
    await chooseLayout('Side');
    // Claude is told only of the Ticket that shows one, and answers with what it was told
    api.post.mockImplementation((_: string, body: { current: object[] }) =>
      Promise.resolve({ data: { note: 'As it was.', places: body.current } }),
    );
    await wish('the same');
    await press('Keep');
    const tickets = stored().own.side['16:10'].filter((p: { id: string }) => p.id === 'ticket');
    expect(tickets.map((p: { auto?: number }) => p.auto)).toEqual([0, 1, 2]);
  });
});
