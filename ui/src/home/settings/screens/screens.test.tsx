// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGiven } from '../../call/useGiven';
import type { ScreenSetup, ScreensView } from '../../desktop/screens';
import type { DesktopView } from '../../desktop/view';
import { lineView, useChoices } from './useScreenHome';
import HomeApp from '../../HomeApp';
import { BACKUP_KEY, loadSettings, SETTINGS_KEY, useHomeSettings } from '../../settings';
import type { HomeSnapshot } from '../../types';
import { alike, nameOf, onMap, placed } from './names';
import { app, board, SETTINGS, setup, viewOf } from './testScreens';

const get = vi.hoisted(() => vi.fn());
vi.mock('../../../api/client', () => ({ client: { get } }));
vi.mock('../../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));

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

/** One of several screens that look alike, standing at `x`. */
const dell = (key: string, x: number) =>
  setup(key, {
    name: 'DELL',
    match: { label: 'DELL', internal: false, w: 1920, h: 1080 },
    rect: { x, y: 0, width: 1920, height: 1080 },
  });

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

  it('writes nothing to the browser store on a screen’s page that the app no longer answers', () => {
    const { bridge } = app(viewOf([setup('s1')]));
    // as when the app closes the page: it is not heard any more
    bridge.settings.mockReturnValue(null as never);
    const hook = renderHook(() => useHomeSettings());
    let stored = true;
    act(() => {
      stored = hook.result.current[1]({ days: 30 });
    });
    expect(stored).toBe(false);
    expect(localStorage.getItem(SETTINGS_KEY)).toBeNull();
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

  it('does not start a call that the app says is another screen’s, though the view does not say so yet', async () => {
    const question = {
      id: 'q1',
      projectId: 'p1',
      ticketId: 'KAN-1',
      asker: { kind: 'team', team: 'Frontend team', role: 'pm' },
      level: 'stops',
      state: 'open',
      text: 'Which name?',
      options: [],
      askedAt: '2026-10-14T14:00:00Z',
    };
    for (const theirs of [false, true]) {
      const { bridge } = app(viewOf([setup('s1'), setup('s2')]));
      bridge.asking.mockReturnValue(theirs);
      bridge.read.mockResolvedValue({
        status: 200,
        etag: '"2"',
        body: JSON.stringify({ ...board, questions: [question] }),
      });
      await open();
      await wait(1000);
      expect(document.querySelector('.call-caller') === null).toBe(theirs);
      cleanup();
      localStorage.clear();
    }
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
    expect(bridge.answer).toHaveBeenCalledWith(true, undefined);
  });

  it('keeps no one-switch for other displays with one screen', async () => {
    app(viewOf([setup('s1')]));
    await open();
    await press('Settings, Home and lock screen');
    expect(screen.queryByRole('heading', { name: 'Screens' })).toBeNull();
    expect(screen.getByRole('button', { name: /^Project at start:/ })).toBeTruthy();
  });
});

describe('a page that does not know its screen is set up', () => {
  it.each([
    ['the app says nothing of the screens', null],
    ['the list does not have this screen', viewOf([setup('s2')], { key: 's1' })],
  ])('shows the painting and nothing of the board when %s', async (_why, view) => {
    const { bridge } = app(view as ScreensView);
    await open();
    expect(screen.queryByRole('button', { name: /^KAN/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Settings, Home and lock screen' })).toBeNull();
    expect(bridge.read).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });
});

describe('the normal window the app opens for the settings', () => {
  it('opens Settings with the screens, also when none of them shows Home', async () => {
    window.history.replaceState(null, '', '/?home=1&desktop=window&settings=1');
    app(viewOf([setup('s1', { show: 'nothing' }), setup('s2', { show: 'nothing' })], { desktop: false }));
    await open();
    expect(screen.getByRole('dialog', { name: /^Settings/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Screens' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Show:/ })).toBeTruthy();
    expect(screen.queryByText('This is the screen you are on.')).toBeNull();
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

  it('draws no box for a mirrored copy, and still knows it by name', async () => {
    const laptop = setup('s1', { connected: false, main: false, copy: true });
    const tv = setup('s2', { name: 'TV', main: true, same_as: 's1' });
    // the window the app opens may stand for the copy
    await openPanel(viewOf([laptop, tv], { key: 's1', mirrored: true }));
    expect([...document.querySelectorAll('.mon')].map((box) => box.getAttribute('title'))).toEqual(['TV']);
    expect(screen.getByRole('heading', { name: 'Setup of TV' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Same as: Built-in/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Forget this screen' })).toBeNull();
  });

  it('fades the map again when what stands on it changes, without drawing its boxes anew', async () => {
    const { bridge, told } = await openPanel();
    const map = () => document.querySelector('.desk-map-in') as HTMLElement;
    const first = map();
    expect(first.className).toBe('desk-map-in');
    await press(/^DELL, 1920/);
    expect(map().className).toBe('desk-map-in is-turn-a');
    const box = screen.getByRole('button', { name: /^DELL, 1920/ });
    told.view = viewOf([...two().screens, setup('s3', { name: 'TV' })]);
    await act(async () => {
      (bridge.onChange.mock.calls as unknown[][]).forEach(([cb]) => (cb as (v: ScreensView) => void)(told.view));
    });
    expect(map().className).toBe('desk-map-in is-turn-b');
    expect(map()).toBe(first);
    expect(box.isConnected).toBe(true);
    // the numbers come by themselves; the map fades again when they have gone
    await press('Show numbers');
    expect(map().className).toBe('desk-map-in is-turn-b');
    await wait(3100);
    expect(map().className).toBe('desk-map-in is-turn-a');
  });

  it('says in words why "Copy from…" and "Same as" are off', async () => {
    await openPanel(viewOf([setup('s1'), setup('s2', { set_up: false, name: 'TV' })]));
    expect(screen.getByText('Copy from is off: no other screen is set up.')).toBeTruthy();
    cleanup();
    await openPanel(viewOf([setup('s1'), setup('s2', { name: 'TV', same_as: 's1' })]));
    expect(screen.getByText('TV follows this screen')).toBeTruthy();
  });

  it('keeps the focus on "Copy from…" when a press outside closes its menu', async () => {
    await openPanel();
    await press(/^DELL, 1920/);
    await press('Copy from…');
    // a press on empty ground would move the focus to the panel
    expect(fireEvent.pointerDown(screen.getByRole('heading', { name: 'Screens' }))).toBe(false);
    expect(screen.queryByRole('menu', { name: 'Copy from' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copy from…' }));
    await press('Copy from…');
    // a press on another control moves it there, as anywhere else
    expect(fireEvent.pointerDown(screen.getByRole('button', { name: 'Show numbers' }))).toBe(true);
  });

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
    const { bridge } = await openPanel(viewOf([dell('s1', 0), dell('s2', 1920)]));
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

  it('has a painting for each screen', async () => {
    const { bridge } = await openPanel(viewOf([setup('s1'), setup('s2')]));
    await press(/^Background:/);
    await press('Sunflowers', 'option');
    expect(bridge.act).toHaveBeenLastCalledWith({ do: 'change', key: 's1', change: { background: 'flowers' } });
  });

  it('has a lock screen choice for each screen, also for one that shows nothing', async () => {
    const { bridge } = await openPanel(viewOf([setup('s1', { show: 'nothing' }), setup('s2')]));
    await press(/^Lock screen: Board/);
    await press('Numbers only', 'option');
    expect(bridge.act).toHaveBeenLastCalledWith({ do: 'change', key: 's1', change: { lock: 'numbers' } });
    expect(screen.getByRole('button', { name: 'Lock screen widgets: choose' })).toBeTruthy();
  });

  it('answers for the screen that is chosen, not for the page', async () => {
    const asked = setup('s2', { name: 'Screen 2', connected: false });
    const { bridge } = await openPanel(
      viewOf([setup('s1'), asked, setup('s3', { set_up: false, ask: 's2', name: 'Screen 3' })]),
    );
    await press(/^Built-in, /);
    // while it asks, the new screen stands under the name it asks about
    await press(/^Screen 2, /);
    await press('Yes');
    expect(bridge.answer).toHaveBeenCalledWith(true, 's3');
  });

  it('keeps Undo after a copy made a new screen set up', async () => {
    const fresh = setup('s2', { set_up: false, hello_shown: false });
    const { bridge, told } = app(viewOf([setup('s1'), fresh], { key: 's2' }));
    bridge.act.mockImplementation(() => {
      told.view = viewOf([setup('s1'), setup('s2')], { key: 's2' });
      return true;
    });
    await open();
    await press('Set up this screen');
    await press('Copy from…');
    await press('Built-in', 'menuitem');
    await wait(200);
    expect(screen.getByText('Copied from Built-in.')).toBeTruthy();
    await press('Undo');
    expect(bridge.act).toHaveBeenLastCalledWith({ do: 'undo' });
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

describe('what the app and the page both write', () => {
  const two = () => viewOf([setup('s1'), setup('s2')]);
  async function opened() {
    const made = app(two());
    await open();
    await press('Settings, Home and lock screen');
    const tell = () =>
      act(async () =>
        (made.bridge.onChange.mock.calls as unknown[][]).forEach(([cb]) => (cb as (v: ScreensView) => void)(two())),
      );
    return { ...made, tell };
  }

  it('does not take its own write for one made in another window', async () => {
    const { tell } = await opened();
    await press('Backlog column', 'switch');
    await tell();
    expect(screen.queryByText('Changed in another window.')).toBeNull();
  });

  it('says so when the settings were changed elsewhere', async () => {
    const { told, tell } = await opened();
    told.settings = { ...told.settings, days: 30 };
    await tell();
    expect(screen.getByText('Changed in another window.')).toBeTruthy();
  });

  it('takes over settings it cannot read with the titles hidden, and keeps them aside', () => {
    const { bridge, told } = app(two());
    told.adopt = true;
    localStorage.setItem(SETTINGS_KEY, 'not json');
    loadSettings();
    expect(bridge.adopt.mock.calls[0]?.[0]?.lock).toEqual({ titles: 'hidden' });
    expect(localStorage.getItem(BACKUP_KEY)).toBe('not json');
  });

  it('makes a project chosen on an "All runs" screen take its place', () => {
    const change = vi.fn(() => true);
    const choices = renderHook(() => useChoices({ ...SETTINGS, allRuns: true }, change, false));
    choices.result.current.project('p2');
    expect(change).toHaveBeenCalledWith({ project: 'p2', startProject: 'p2' });
  });
});

describe('what is one for every screen', () => {
  it('offers the widgets and titles of the lock screen, not what each screen shows', async () => {
    const { told } = app(viewOf([setup('s1', { lock: 'picture' }), setup('s2')]));
    told.settings = { ...SETTINGS, lock: { show: 'picture' } };
    await open();
    await press('Settings, Home and lock screen');
    await press('Lock screen widgets: choose');
    expect(screen.queryByRole('radiogroup', { name: 'What it shows' })).toBeNull();
    expect(screen.queryByText('What it shows')).toBeNull();
    expect(screen.getByText('Ticket titles')).toBeTruthy();
  });

  it('keeps the lines about the desktop for the leftmost Home when the main screen shows nothing', () => {
    const lines = { done: true, windowNews: true } as DesktopView;
    const page = (main: ScreenSetup['show']) =>
      viewOf([setup('s1', { show: main }), setup('s2')], { key: 's2', main: false });
    expect(lineView(lines, page('nothing'))).toEqual(lines);
    expect(lineView(lines, page('home'))).toEqual({ done: false, windowNews: false });
  });
});

describe('screens that share or look alike', () => {
  const openPanel = async (view: ScreensView) => {
    app(view);
    await open();
    await press('Settings, Home and lock screen');
  };

  it('says of three equal screens that they look alike', async () => {
    await openPanel(viewOf([dell('s1', 0), dell('s2', 1920), dell('s3', 3840)]));
    expect(screen.getByText('These screens look alike. Show numbers to tell them apart.')).toBeTruthy();
  });

  it('offers only a screen that was set up as one to follow', async () => {
    await openPanel(viewOf([setup('s1'), setup('s2', { set_up: false })]));
    await press(/^Same as:/);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Its own✓']);
  });

  it('keeps the setup of a screen that another one follows', async () => {
    await openPanel(viewOf([setup('s1'), setup('s2', { same_as: 's1' })]));
    const same = screen.getByRole('button', { name: /^Same as:/ });
    expect(same.getAttribute('aria-disabled')).toBe('true');
    expect(same.getAttribute('title')).toBe('DELL follows this screen');
  });

  it('gives "Yes" the focus, on the painting and in Settings', async () => {
    const asked = setup('s2', { name: 'Screen 2', connected: false });
    app(viewOf([setup('s1'), asked, setup('s3', { set_up: false, ask: 's2' })], { key: 's3' }));
    await open();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Yes' }));
  });
});

describe('screens the app does not tell of', () => {
  it('says so with "Try again" in focus, and reads them again', async () => {
    window.history.replaceState(null, '', '/?home=1&desktop=window&settings=1');
    const { bridge } = app(null as never);
    await open();
    const words = "Couldn't read the screens. Every screen keeps its Home.";
    expect(screen.getByText(words)).toBeTruthy();
    const again = () => screen.getByRole('button', { name: 'Try again' });
    expect(document.activeElement).toBe(again());
    await press('Try again');
    // loading
    expect(screen.queryByText(words)).toBeNull();
    await wait(200);
    expect(document.activeElement).toBe(again());
    bridge.view.mockReturnValue(viewOf([setup('s1'), setup('s2')], { desktop: false }));
    await press('Try again');
    await wait(200);
    expect(screen.getByRole('heading', { name: 'Setup of Built-in' })).toBeTruthy();
  });
});

describe('the map', () => {
  it('keeps what stands above another above it, though the boxes are higher than their share', () => {
    const at = (key: string, x: number, y: number, width = 1920, height = 1080) =>
      setup(key, { rect: { x, y, width, height } });
    const boxes = (screens: ScreenSetup[]) =>
      Object.fromEntries(placed(onMap(screens)).list.map((p) => [p.screen.key, p]));
    const stack = boxes([at('s1', 0, 0), at('s2', 0, 1080)]);
    expect(stack.s2.left).toBe(stack.s1.left);
    expect(stack.s2.top).toBeGreaterThanOrEqual(stack.s1.top + stack.s1.height);
    const grid = boxes([0, 1, 2, 3, 4, 5].map((i) => at(`s${i + 1}`, (i % 3) * 1920, i < 3 ? 0 : 1080)));
    expect([grid.s4.left, grid.s5.left, grid.s6.left]).toEqual([grid.s1.left, grid.s2.left, grid.s3.left]);
    expect(grid.s4.top).toBeGreaterThanOrEqual(grid.s1.top + grid.s1.height);
    const desk = boxes([at('s1', 204, 1080, 1512, 982), at('s2', 0, 0)]);
    expect(desk.s1.top).toBeGreaterThanOrEqual(desk.s2.top + desk.s2.height);
    expect(desk.s1.left).toBeLessThan(desk.s2.left + desk.s2.width);
  });

  it('draws six screens inside the room of the panel, none narrow, low or on another', () => {
    const at = (key: string, x: number, y: number, width: number, height: number) =>
      setup(key, { rect: { x, y, width, height } });
    const six = [
      at('s1', 0, 0, 1512, 982),
      at('s2', 1512, 0, 3440, 1440),
      at('s3', 4952, 0, 1080, 1920),
      at('s4', 6032, 0, 1920, 1080),
      at('s5', 1512, 1440, 3840, 2160),
      at('s6', 0, 982, 1280, 1024),
    ];
    const { list, width } = placed(onMap(six));
    expect(width).toBeLessThanOrEqual(624);
    for (const [i, one] of list.entries()) {
      expect(one.width).toBeGreaterThanOrEqual(94);
      expect(one.height).toBeGreaterThanOrEqual(86);
      for (const other of list.slice(i + 1)) {
        const apartX = one.left + one.width <= other.left || other.left + other.width <= one.left;
        const apartY = one.top + one.height <= other.top || other.top + other.height <= one.top;
        expect(apartX || apartY).toBe(true);
      }
    }
  });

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
