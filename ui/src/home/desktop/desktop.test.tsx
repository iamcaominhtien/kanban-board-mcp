// @vitest-environment jsdom
/**
 * Home on the desktop: every state of `design/detail/desktop.html` that has a page is opened by its name and its words
 * looked for; then what the pages do with what the desktop app tells them.
 */
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DesktopScene } from '../kit/DesktopScene';
import { DESKTOP_STATES } from '../kit/desktopStates';
import { SLOW_MS, useSnapshot } from '../useSnapshot';
import { DesktopQuestion, LEAVE_MS } from './DesktopQuestion';
import { DesktopSettings } from './DesktopSettings';
import { DesktopLine, OFFLINE_AFTER_MS } from './DesktopLine';
import { useDeskHome } from './useDesktop';
import { paceOf, UNKNOWN_STATE, WORDS, type DesktopView, type Pace } from './view';

const get = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ client: { get, defaults: { adapter: undefined } } }));
vi.mock('../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));

// the UI's own CI job checks out ui/ alone: there the design folder is absent and only the check against it cannot run
const found = import.meta.glob<{ id: string }[]>('../../../../design/detail/states.json', {
  eager: true,
  import: 'default',
});
const design = Object.values(found)[0];

const sample = { projects: [], project: null, columns: [], days: 7 };

beforeEach(() => {
  get.mockReset();
  get.mockResolvedValue({ status: 200, data: sample, headers: {} });
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete window.electronAPI;
});

const view: DesktopView = {
  supported: true,
  on: true,
  displays: 'main',
  startWithComputer: true,
  introduced: true,
  paused: false,
  status: 'on',
  done: false,
  windowNews: false,
  otherWallpaper: false,
};

/** A desktop app that answers with `told` and keeps what the page asks of it. */
function app(told: DesktopView) {
  const desktop = {
    get: vi.fn().mockResolvedValue(told),
    set: vi.fn().mockResolvedValue(told),
    onChange: vi.fn().mockReturnValue(() => undefined),
    resume: vi.fn(),
    acknowledge: vi.fn(),
  };
  window.electronAPI = { homeDesktop: desktop, platform: 'linux', getBackendPort: vi.fn() };
  return desktop;
}

/** The words each state of the design has to show; an empty list is a state told apart by what is not there. */
const SHOWN: Record<string, string[]> = {
  'desktop.switch.off': [WORDS.name, WORDS.help],
  'desktop.switch.on': [WORDS.help, WORDS.startName],
  'desktop.switch.hover': [WORDS.help],
  'desktop.switch.focus': [WORDS.help],
  'desktop.switch.hidden': [],
  'desktop.switch.other_wallpaper': [WORDS.otherWallpaper],
  'desktop.switch.click_note': ['Click wallpaper to reveal desktop'],
  'desktop.first.page': ['Closing the window then hides it.', 'Not now', 'Turn on'],
  'desktop.first.permission': ['macOS will ask for one permission', 'Continue'],
  'desktop.first.denied': ['Home stays a window', 'OK'],
  'desktop.first.starting': [WORDS.starting],
  'desktop.first.done': [WORDS.done, 'OK'],
  'desktop.layer.on': [],
  'desktop.layer.icons_hidden': [],
  'desktop.layer.other_display': [],
  'desktop.layer.paused': [WORDS.paused, 'Resume'],
  'desktop.layer.remote': [],
  'desktop.layer.reconnecting': [WORDS.reconnecting],
  'desktop.layer.offline': [WORDS.offline, 'Try again'],
  'desktop.layer.window': [WORDS.window, 'OK'],
  'desktop.layer.empty': ['No project yet', 'Add a project to see its board.'],
};

describe('the states of the design', () => {
  it.runIf(design)('has a way to open every state that has a page', () => {
    const named = design.map((s) => s.id).filter((id) => /^desktop\.(switch|first|layer)\./.test(id));
    expect(Object.keys(DESKTOP_STATES).sort()).toEqual([...named].sort());
    expect(Object.keys(SHOWN).sort()).toEqual([...named].sort());
  });

  it.each(Object.entries(SHOWN))('opens %s with its words', async (id, words) => {
    const { container } = render(createElement(DesktopScene, { id }));
    await act(async () => undefined);
    for (const text of words) expect(container.textContent).toContain(text);
    if (id === 'desktop.switch.hidden') expect(screen.queryByRole('switch')).toBeNull();
    if (id === 'desktop.layer.other_display' || id === 'desktop.layer.remote') {
      // only the painting: no board, no widgets, no project
      expect(container.querySelector('.painting, svg, img')).not.toBeNull();
      expect(screen.queryByRole('button')).toBeNull();
    }
  });
});

describe('the first page', () => {
  it('has the focus on "Turn on", keeps Tab between its two buttons and takes Esc as "Not now"', () => {
    vi.useFakeTimers();
    const no = vi.fn();
    render(<DesktopQuestion saved onYes={() => undefined} onNo={no} />);
    const on = screen.getByRole('button', { name: 'Turn on' });
    const quiet = screen.getByRole('button', { name: 'Not now' });
    expect(document.activeElement).toBe(on);
    fireEvent.keyDown(on, { key: 'Tab' });
    expect(document.activeElement).toBe(quiet);
    fireEvent.keyDown(quiet, { key: 'Tab' });
    expect(document.activeElement).toBe(on);
    fireEvent.keyDown(on, { key: 'Escape' });
    expect(no).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(LEAVE_MS));
    expect(no).toHaveBeenCalledTimes(1);
  });

  it('says the wallpaper is saved where Home changes the setting', () => {
    render(<DesktopQuestion saved onYes={() => undefined} onNo={() => undefined} />);
    expect(screen.getByRole('dialog').textContent).toContain('saved, and put back when Home goes');
    expect(screen.getByRole('dialog').textContent).toContain('starts with your computer');
  });
});

describe('the Settings card', () => {
  it('shows nothing where Home cannot go behind the desktop', async () => {
    app({ ...view, supported: false });
    const { container } = render(<DesktopSettings />);
    await act(async () => undefined);
    expect(container.textContent).toBe('');
  });

  it('lets the page go before "Turn on" does its work, once however often it is pressed', () => {
    vi.useFakeTimers();
    const yes = vi.fn();
    const { container } = render(<DesktopQuestion saved onYes={yes} onNo={() => undefined} />);
    const on = screen.getByRole('button', { name: 'Turn on' });
    fireEvent.click(on);
    fireEvent.click(on);
    expect(container.querySelector('.home-veil')?.className).toContain('is-leaving');
    expect(yes).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(LEAVE_MS));
    expect(yes).toHaveBeenCalledTimes(1);
  });

  it('asks on the first page before it turns Home on, then turns it on', async () => {
    const desktop = app({ ...view, on: false, introduced: false, status: 'off' });
    render(<DesktopSettings />);
    fireEvent.click(await screen.findByRole('switch', { name: WORDS.name }));
    expect(desktop.set).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    await vi.waitFor(() => expect(desktop.set).toHaveBeenCalledWith({ on: true }));
    await act(async () => undefined);
  });

  it('warns of another wallpaper app before Home is turned on, too', async () => {
    app({ ...view, on: false, status: 'off', otherWallpaper: true });
    render(<DesktopSettings />);
    expect((await screen.findByRole('alert')).textContent).toBe(WORDS.otherWallpaper);
  });

  it('turns Home off at once, and changes only "Start with the computer" with its own switch', async () => {
    const desktop = app(view);
    render(<DesktopSettings />);
    const start = await screen.findByRole('switch', { name: WORDS.startName });
    await act(async () => {
      fireEvent.click(start);
    });
    expect(desktop.set).toHaveBeenLastCalledWith({ startWithComputer: false });
    await act(async () => {
      fireEvent.click(screen.getByRole('switch', { name: WORDS.name }));
    });
    expect(desktop.set).toHaveBeenLastCalledWith({ on: false });
  });
});

describe('the line about the desktop', () => {
  const line = (part: Partial<DesktopView>, lost = false, onRetry = () => undefined) => (
    <DesktopLine left={0} view={{ ...view, ...part }} lost={lost} onRetry={onRetry} />
  );

  it('resumes from the paused line, and says once what was read', () => {
    const desktop = app(view);
    const { rerender } = render(line({ paused: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(desktop.resume).toHaveBeenCalled();
    rerender(line({ done: true }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'OK' }));
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(desktop.acknowledge).toHaveBeenCalledTimes(1);
    rerender(line({}));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('takes Esc on a line with "OK" as read, as the keyboard behind the icons sends it', () => {
    const desktop = app(view);
    render(line({ done: true }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'OK' }), { key: 'Escape' });
    expect(desktop.acknowledge).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole('button', { name: 'OK' }), { key: 'a' });
    expect(desktop.acknowledge).toHaveBeenCalledTimes(1);
  });

  it('stands in the middle behind the real desktop, where the icons of the left corner do not cover it', () => {
    expect(renderHook(() => useDeskHome({ role: 'main' })).result.current.underIcons).toBe(false);
    window.history.pushState({}, '', '/?home=1&desktop=main');
    expect(renderHook(() => useDeskHome()).result.current.underIcons).toBe(true);
    window.history.pushState({}, '', '/?home=1&desktop=window');
    expect(renderHook(() => useDeskHome()).result.current.underIcons).toBe(false);
    window.history.pushState({}, '', '/');
    app(view);
    render(<DesktopLine left={40} middle view={{ ...view, paused: true }} lost={false} onRetry={() => undefined} />);
    expect(screen.getByRole('status').className).toContain('is-middle');
    expect(screen.getByRole('status').getAttribute('style')).toBeNull();
  });

  it('says it reconnects, and only after a while that what is shown may be old', () => {
    vi.useFakeTimers();
    const retry = vi.fn();
    render(line({}, true, retry));
    expect(screen.getByRole('status').textContent).toBe(WORDS.reconnecting);
    act(() => vi.advanceTimersByTime(OFFLINE_AFTER_MS));
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain(WORDS.offline);
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe(WORDS.reconnecting);
  });
});

describe('how often Home reads behind the desktop', () => {
  it('rests while locked or paused and slows down while covered', () => {
    expect(paceOf(UNKNOWN_STATE, false)).toBe('live');
    expect(paceOf({ ...UNKNOWN_STATE, covered: true }, false)).toBe('slow');
    expect(paceOf({ ...UNKNOWN_STATE, fullscreen: true }, false)).toBe('slow');
    expect(paceOf({ ...UNKNOWN_STATE, locked: true }, false)).toBe('rest');
    expect(paceOf(UNKNOWN_STATE, true)).toBe('rest');
  });

  it('holds still whenever nobody can see it, so that nothing is drawn behind the cover', () => {
    const still = (state: Partial<typeof UNKNOWN_STATE>) =>
      renderHook(() => useDeskHome({ role: 'main', state })).result.current.still;
    expect(still({})).toBe(false);
    for (const state of [{ covered: true }, { fullscreen: true }, { locked: true }, { battery: true }]) {
      expect(still(state), JSON.stringify(state)).toBe(true);
    }
    // the Home window is an ordinary window: none of this holds there
    expect(renderHook(() => useDeskHome({ role: 'window', state: { covered: true } })).result.current.still).toBe(
      false,
    );
  });

  function Reader({ pace }: { pace: Pace }) {
    useSnapshot({ project: null, days: 7 }, true, () => undefined, pace);
    return null;
  }

  it('reads no board for a screen that shows only the painting', async () => {
    get.mockClear();
    render(createElement(DesktopScene, { id: 'desktop.layer.other_display' }));
    await act(async () => undefined);
    expect(get).not.toHaveBeenCalled();
  });

  it('reads the board once for a page opened while resting, so a paused Home is not empty', async () => {
    vi.useFakeTimers();
    get.mockClear();
    render(<Reader pace="rest" />);
    await act(() => vi.advanceTimersByTimeAsync(SLOW_MS * 3));
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('asks once a minute while slow, not at all while resting, and at once when live again', async () => {
    vi.useFakeTimers();
    const { rerender } = render(<Reader pace="live" />);
    await act(async () => undefined);
    rerender(<Reader pace="slow" />);
    get.mockClear();
    await act(() => vi.advanceTimersByTimeAsync(SLOW_MS - 5000));
    expect(get).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(get).toHaveBeenCalledTimes(1);
    rerender(<Reader pace="rest" />);
    get.mockClear();
    await act(() => vi.advanceTimersByTimeAsync(SLOW_MS * 3));
    expect(get).not.toHaveBeenCalled();
    await act(async () => rerender(<Reader pace="live" />));
    expect(get).toHaveBeenCalledTimes(1);
  });
});
