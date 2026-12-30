// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGiven } from '../../call/useGiven';
import type { ScreenSetup, ScreensView } from '../../desktop/screens';
import HomeApp from '../../HomeApp';
import { loadSettings, SETTINGS_KEY, type HomeSettings } from '../../settings';
import type { HomeSnapshot } from '../../types';
import { alike, nameOf, onMap, placed } from './names';

const get = vi.hoisted(() => vi.fn());
vi.mock('../../../api/client', () => ({ client: { get } }));
vi.mock('../../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));

const setup = (key: string, over: Partial<ScreenSetup> = {}): ScreenSetup => ({
  key,
  name: key === 's1' ? 'Built-in' : 'DELL',
  match: { label: key === 's1' ? '' : 'DELL', internal: key === 's1', w: 1920, h: 1080 },
  show: 'home',
  same_as: null,
  layout: 'board-shelf',
  project: null,
  last: 'p1',
  days: 7,
  movement: 'full',
  lock: 'board',
  set_up: true,
  hello_shown: true,
  connected: true,
  main: key === 's1',
  ask: null,
  rect: { x: key === 's1' ? 0 : 1920, y: 0, width: 1920, height: 1080 },
  inset: 0,
  ...over,
});

const viewOf = (screens: ScreenSetup[], over: Partial<ScreensView> = {}): ScreensView => ({
  key: 's1',
  main: true,
  mirrored: false,
  screens,
  desktop: true,
  elsewhere: false,
  restored: false,
  ...over,
});

const SETTINGS: HomeSettings = { version: 1, project: 'p1', days: 7, movement: 'full' };

const board: HomeSnapshot = {
  at: '2026-10-14T14:32:00Z',
  project: { id: 'p1', name: 'KAN', prefix: 'KAN' },
  projects: [{ id: 'p1', name: 'KAN', prefix: 'KAN', open: 2, waits: 0 }],
  days: 7,
  // One ticket in all, so the page does not go on to ask what is older.
  columns: [{ status: 'todo', name: 'todo', total: 1, tickets: [] }],
  reviews: [],
};

/** The app as a page behind the desktop sees it. */
function app(view: ScreensView) {
  const told = { view, settings: { ...SETTINGS }, adopt: false };
  const bridge = {
    settings: vi.fn(() => ({ settings: told.settings, adopt: told.adopt })),
    view: vi.fn(() => told.view),
    adopt: vi.fn((before: HomeSettings | null) => {
      told.settings = before ?? told.settings;
      told.adopt = false;
      return true;
    }),
    write: vi.fn((next: HomeSettings) => ((told.settings = next), true)),
    act: vi.fn((_action: unknown) => true),
    answer: vi.fn(() => true),
    helloShown: vi.fn(),
    asking: vi.fn(),
    showNumbers: vi.fn(),
    onChange: vi.fn(() => () => {}),
    onOpenSettings: vi.fn(() => () => {}),
    read: vi.fn(async () => ({ status: 200, etag: '"1"', body: JSON.stringify(board) })),
  };
  window.electronAPI = { homeScreens: bridge } as unknown as Window['electronAPI'];
  return { bridge, told };
}

beforeEach(() => {
  vi.useFakeTimers();
  window.innerWidth = 1600;
  window.innerHeight = 1000;
  window.history.replaceState(null, '', '/?home=1&desktop=main&screen=s1');
  get.mockResolvedValue({ status: 200, data: board, headers: { etag: 'W/"1"' } });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  localStorage.clear();
  delete window.electronAPI;
  window.history.replaceState(null, '', '/');
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const press = async (name: string | RegExp, role = 'button') => {
  fireEvent.click(screen.getByRole(role, { name }));
  await wait();
};
async function open() {
  render(<HomeApp />);
  await wait(200);
}

describe('settings of a screen', () => {
  it('takes over what was remembered before, once, and leaves it in the browser', () => {
    const { bridge, told } = app(viewOf([setup('s1')]));
    told.adopt = true;
    const before = JSON.stringify({ ...SETTINGS, days: 30 });
    localStorage.setItem(SETTINGS_KEY, before);
    expect(loadSettings().days).toBe(30);
    expect(loadSettings().days).toBe(30);
    expect(bridge.adopt).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(SETTINGS_KEY)).toBe(before);
  });

  it('is the browser store where the app has no screens', () => {
    const { bridge } = app(viewOf([setup('s1')]));
    bridge.settings.mockReturnValue(null as never);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...SETTINGS, days: 14 }));
    expect(loadSettings().days).toBe(14);
  });
});

describe('a page behind the desktop', () => {
  it('reads the board through the app, and tells it of the open questions', async () => {
    const { bridge } = app(viewOf([setup('s1')]));
    await open();
    expect(bridge.read).toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^KAN last 7 days/ })).toBeTruthy();
    expect(bridge.asking).toHaveBeenLastCalledWith([]);
  });

  it('shows the painting and one line on a screen nobody set up, until Settings or a minute', async () => {
    const { bridge } = app(viewOf([setup('s1'), setup('s2', { set_up: false, hello_shown: false })], { key: 's2' }));
    await open();
    expect(screen.queryByRole('button', { name: /^KAN/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Set up this screen' })).toBeTruthy();
    expect(bridge.helloShown).toHaveBeenCalled();
    expect(bridge.read).not.toHaveBeenCalled();
    await wait(60_000);
    expect(screen.queryByRole('button', { name: 'Set up this screen' })).toBeNull();
    expect(screen.getByText('This screen shows the painting only')).toBeTruthy();
  });

  it('opens Settings on the new screen, with that screen chosen', async () => {
    app(viewOf([setup('s1'), setup('s2', { set_up: false, hello_shown: false })], { key: 's2' }));
    await open();
    await press('Set up this screen');
    expect(screen.getByRole('dialog', { name: /^Settings/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Setup of DELL' })).toBeTruthy();
    expect(screen.getByText('Until you set it up, it shows the painting only.')).toBeTruthy();
  });

  it('asks on a screen without a name whether it is one it knows', async () => {
    const asked = setup('s2', { name: 'Screen 2', connected: false });
    const { bridge } = app(viewOf([setup('s1'), asked, setup('s3', { set_up: false, ask: 's2' })], { key: 's3' }));
    await open();
    expect(screen.getByText('Is this Screen 2?')).toBeTruthy();
    await press('Yes');
    expect(bridge.answer).toHaveBeenCalledWith(true);
  });

  it('keeps no one-switch for other displays with one screen', async () => {
    app(viewOf([setup('s1')]));
    await open();
    await press('Settings, Home and lock screen');
    expect(screen.queryByRole('heading', { name: 'Screens' })).toBeNull();
    expect(screen.getByRole('button', { name: /^Project at start:/ })).toBeTruthy();
  });
});

describe('the part "Screens"', () => {
  const two = () => viewOf([setup('s1'), setup('s2')]);
  const openPanel = async (view = two()) => {
    const made = app(view);
    await open();
    await press('Settings, Home and lock screen');
    return made;
  };

  it('changes one row of the chosen screen', async () => {
    const { bridge } = await openPanel();
    await press(/^DELL, 1920/);
    await press(/^Layout:/);
    await press(/^Picture/, 'option');
    expect(bridge.act).toHaveBeenLastCalledWith({ do: 'change', key: 's2', change: { layout: 'picture' } });
  });

  it('turns every choice but Show off on a screen that shows nothing, with the reason', async () => {
    const { bridge } = await openPanel(viewOf([setup('s1', { show: 'nothing' }), setup('s2')]));
    const layout = screen.getByRole('button', { name: /^Layout:/ });
    expect(layout.getAttribute('aria-disabled')).toBe('true');
    expect(layout.getAttribute('title')).toBe('This screen shows nothing');
    fireEvent.click(layout);
    expect(screen.queryByRole('listbox')).toBeNull();
    await press(/^Show:/);
    await press(/^Home/, 'option');
    expect(bridge.act).toHaveBeenLastCalledWith({ do: 'change', key: 's1', change: { show: 'home' } });
  });

  it('copies another screen and can take it back', async () => {
    const { bridge } = await openPanel();
    await press('Copy from…');
    await press('DELL', 'menuitem');
    expect(bridge.act).toHaveBeenLastCalledWith({ do: 'copy', key: 's1', from: 's2' });
    await press('Undo');
    expect(bridge.act).toHaveBeenLastCalledWith({ do: 'undo' });
  });

  it('swaps two screens that look alike, and shows the numbers', async () => {
    const twin = (key: string, x: number) =>
      setup(key, {
        name: 'DELL',
        match: { label: 'DELL', internal: false, w: 1920, h: 1080 },
        rect: { x, y: 0, width: 1920, height: 1080 },
      });
    const { bridge } = await openPanel(viewOf([twin('s1', 0), twin('s2', 1920)]));
    expect(screen.getByRole('heading', { name: 'Setup of DELL, left' })).toBeTruthy();
    await press('Swap');
    expect(bridge.act).toHaveBeenLastCalledWith({ do: 'swap', key: 's1', from: 's2' });
    await press('Show numbers');
    expect(bridge.showNumbers).toHaveBeenCalled();
  });

  it('numbers the screens on the map from left to right while they show theirs, then takes them off', async () => {
    await openPanel(viewOf([setup('s2'), setup('s1'), setup('s3', { connected: false, name: 'TV' })]));
    await press('Show numbers');
    const numbers = () => [...document.querySelectorAll('.mon-num')].map((n) => n.textContent);
    expect(numbers()).toEqual(['1', '2']);
    expect(screen.getByText(/Each screen shows its number for/).textContent).toContain('3 s');
    await wait(1000);
    expect(screen.getByText(/Each screen shows its number for/).textContent).toContain('2 s');
    // a second click starts the three seconds again
    await press('Show numbers');
    await wait(2500);
    expect(numbers()).toEqual(['1', '2']);
    await wait(500);
    expect(numbers()).toEqual([]);
    expect(screen.queryByText(/Each screen shows its number for/)).toBeNull();
  });

  it('has a lock screen choice for each screen, also for one that shows nothing', async () => {
    const { bridge } = await openPanel(viewOf([setup('s1', { show: 'nothing' }), setup('s2')]));
    await press(/^Lock screen: Board/);
    await press('Numbers only', 'option');
    expect(bridge.act).toHaveBeenLastCalledWith({ do: 'change', key: 's1', change: { lock: 'numbers' } });
    expect(screen.getByRole('button', { name: 'Lock screen widgets: choose' })).toBeTruthy();
  });

  it('forgets an unplugged screen', async () => {
    const { bridge } = await openPanel(
      viewOf([setup('s1'), setup('s2'), setup('s3', { connected: false, name: 'TV' })]),
    );
    await press(/^TV, Unplugged/);
    expect(screen.getByText('Its setup is kept for when it comes back.')).toBeTruthy();
    await press('Forget this screen');
    expect(bridge.act).toHaveBeenLastCalledWith({ do: 'forget', key: 's3' });
  });
});

describe('the map', () => {
  it('keeps the places, names the twins and leaves a narrow screen readable', () => {
    const above = setup('s2', { rect: { x: 0, y: -1080, width: 1920, height: 1080 } });
    const narrow = setup('s3', { rect: { x: 1920, y: 0, width: 400, height: 1920 }, name: 'Tall' });
    const all = [setup('s1'), above, narrow];
    const { list, width } = placed(onMap(all));
    const at = Object.fromEntries(list.map((p) => [p.screen.key, p]));
    expect(at.s2.top).toBeLessThan(at.s1.top);
    expect(at.s3.width).toBeGreaterThanOrEqual(94);
    expect(width).toBeLessThanOrEqual(700);
    const twin = (key: string, y: number) =>
      setup(key, {
        name: 'DELL',
        match: { label: 'X', internal: false, w: 1, h: 1 },
        rect: { x: 0, y, width: 1, height: 1 },
      });
    const stacked = [twin('s1', 0), twin('s2', 10)];
    expect(alike(stacked[0], stacked)).toHaveLength(2);
    expect(stacked.map((s) => nameOf(s, stacked))).toEqual(['DELL, top', 'DELL, bottom']);
  });
});

describe('a call', () => {
  it('stays away from a screen whose turn it is not', () => {
    const snapshot: HomeSnapshot = {
      ...board,
      questions: [
        {
          id: 'q1',
          projectId: 'p1',
          ticketId: 'KAN-1',
          level: 'stops',
          asker: { kind: 'team', team: 'Frontend team', role: 'pm' },
          text: 'Which?',
          options: [],
          state: 'open',
          askedAt: '2026-10-14T14:00:00Z',
        } as never,
      ],
    };
    const around = { snapshot, away: false, dragging: false, unlisted: new Set<string>() };
    const here = renderHook((elsewhere: boolean) => useGiven({ ...around, elsewhere }), { initialProps: true });
    expect(here.result.current.given.open).toEqual([]);
    expect(here.result.current.holding).toBe(false);
    here.rerender(false);
    expect(here.result.current.given.open.map((q) => q.id)).toEqual(['q1']);
    expect(here.result.current.given.catching).toBe(false);
  });
});
