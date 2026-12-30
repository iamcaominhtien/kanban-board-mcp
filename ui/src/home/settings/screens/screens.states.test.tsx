// @vitest-environment jsdom
/**
 * Every state `design/detail/states.json` names for the screens is opened once, and its words are looked for. A state
 * added to the design without a way to open it fails the first test. Names of screens and projects are the design's
 * samples. The row "Background" is not there yet (it comes with the piece that brings other paintings).
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScreenSetup, ScreensView } from '../../desktop/screens';
import HomeApp from '../../HomeApp';
import type { HomeSnapshot } from '../../types';
import { app, board, setup, viewOf } from './testScreens';

const get = vi.hoisted(() => vi.fn());
vi.mock('../../../api/client', () => ({ client: { get } }));
vi.mock('../../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));

// the UI's own CI job checks out ui/ alone: there the design folder is absent and only the check against it cannot run
const found = import.meta.glob<{ id: string }[]>('../../../../../design/detail/states.json', {
  eager: true,
  import: 'default',
});
const design = Object.values(found)[0];

const PROJECT = { id: 'p1', name: 'Kanban Redesign', prefix: 'KAN', open: 2, waits: 0 };
const SHOP = 'Cửa hàng trực tuyến của gia đình chúng tôi';
const snapshot: HomeSnapshot = {
  ...board,
  project: PROJECT,
  projects: [PROJECT, { id: 'p2', name: SHOP, prefix: 'SHOP', open: 1, waits: 0 }],
  columns: [{ status: 'todo', name: 'To do', total: 1, tickets: [] }],
};

const named = (key: string, name: string, x: number, over: Partial<ScreenSetup> = {}) =>
  setup(key, {
    name,
    match: { label: name, internal: key === 's1', w: 1920, h: 1080 },
    rect: { x, y: 0, width: 1920, height: 1080 },
    ...over,
  });
const laptop = (over: Partial<ScreenSetup> = {}) => named('s1', 'Built-in', 0, over);
const wide = (over: Partial<ScreenSetup> = {}) => named('s2', 'DELL U3423WE', 1920, over);
const two = (first: Partial<ScreenSetup> = {}, second: Partial<ScreenSetup> = {}, over: Partial<ScreensView> = {}) =>
  viewOf([laptop(first), wide(second)], over);
const fresh = (over: Partial<ScreenSetup> = {}) =>
  viewOf([laptop(), wide({ set_up: false, hello_shown: false, layout: 'picture', ...over })], {
    key: 's2',
    main: false,
  });
/** A screen without a name beside another, which may be "Screen 2"; `on` is the screen of the page. */
const asking = (on = 's3') =>
  viewOf(
    [
      laptop(),
      named('s2', 'Screen 2', 1920, { connected: false }),
      named('s3', 'Screen 3', 1920, { set_up: false, ask: 's2' }),
    ],
    { key: on, main: on === 's1' },
  );

beforeEach(() => {
  vi.useFakeTimers();
  window.innerWidth = 1600;
  window.innerHeight = 1000;
  window.history.replaceState(null, '', '/?home=1&desktop=main&screen=s1');
  get.mockResolvedValue({ status: 200, data: snapshot, headers: { etag: 'W/"1"' } });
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

/** Home on the screen the view is of. */
async function home(view: ScreensView | null, answer?: (made: ReturnType<typeof app>) => void) {
  const made = app(view as ScreensView);
  made.bridge.read.mockResolvedValue({ status: 200, etag: '"1"', body: JSON.stringify(snapshot) });
  answer?.(made);
  window.history.replaceState(null, '', `/?home=1&desktop=main&screen=${view?.key ?? 's1'}`);
  render(<HomeApp />);
  await wait(200);
  return made;
}

/** Home with Settings open. */
async function settings(view: ScreensView, answer?: (made: ReturnType<typeof app>) => void) {
  const made = await home(view, answer);
  await press('Settings, Home and lock screen');
  return made;
}

/** The window the app opens for the settings, which is where screens it cannot tell of are said. */
async function unread() {
  app(null as unknown as ScreensView);
  window.history.replaceState(null, '', '/?home=1&desktop=window&settings=1');
  render(<HomeApp />);
  await wait(200);
}

const shows = (...words: string[]) => {
  const dialog = document.body;
  const said = [...dialog.querySelectorAll('[aria-label]')].map((node) => node.getAttribute('aria-label'));
  const text = `${dialog.textContent} ${said.join(' ')}`;
  for (const word of words) expect(text).toContain(word);
};

const to = (view: ScreensView) => (made: ReturnType<typeof app>) =>
  made.bridge.act.mockImplementation(() => {
    made.told.view = view;
    return true;
  });

const OPEN: Record<string, () => Promise<void>> = {
  'list.loading': async () => {
    await unread();
    await press('Try again');
    shows('Screens', 'Every screen');
    expect(document.querySelector('.panel-settings .gal-loading')).toBeTruthy();
  },
  'list.failed': async () => {
    await unread();
    shows("Couldn't read the screens. Every screen keeps its Home.", 'Try again', 'Every screen');
  },
  'list.one': async () => {
    await settings(viewOf([laptop()]));
    shows('Look', 'Lock screen');
    expect(screen.queryByRole('heading', { name: 'Screens' })).toBeNull();
  },
  'list.two': async () => {
    await settings(two());
    shows('Screens', 'Built-in', 'DELL U3423WE', 'Show numbers', 'Copy from…', 'Same as', 'Lock screen', 'Board');
    shows('Every screen');
  },
  'list.chosen_main': async () => {
    await settings(two());
    await press(/^Built-in, /);
    shows('This is the screen you are on.', 'Board and shelf');
  },
  'list.chosen_new': async () => {
    await home(fresh({ name: 'Screen 2' }));
    await press('Set up this screen');
    shows('Until you set it up, it shows the painting only.', 'Setup of Screen 2', 'Picture');
  },
  'list.hover': async () => {
    await settings(two());
    fireEvent.pointerOver(screen.getByRole('button', { name: /^Built-in, / }));
    shows('Screens', 'Built-in');
  },
  'list.focus': async () => {
    await settings(two());
    const mon = screen.getByRole('button', { name: /^Built-in, / });
    mon.focus();
    expect(document.activeElement).toBe(mon);
    shows('Screens', 'Built-in');
  },
  'list.numbers': async () => {
    await settings(two());
    await press('Show numbers');
    shows('Each screen shows its number for');
  },
  'list.copy_menu': async () => {
    await settings(two());
    await press('Copy from…');
    shows('Copy from…');
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'DELL U3423WE' }));
  },
  'list.copied': async () => {
    await settings(two({}, {}, { key: 's2', main: false }));
    await press('Copy from…');
    await press('Built-in', 'menuitem');
    shows('Copied from Built-in.');
  },
  'list.same_as': async () => {
    await settings(two({}, { same_as: 's1' }, { key: 's2', main: false }));
    shows('This screen follows Built-in.', 'Copy from is off while this screen follows Built-in.', 'Same as');
  },
  'list.show_nothing': async () => {
    await settings(two({}, { show: 'nothing' }));
    await press(/^DELL U3423WE, /);
    shows('Home leaves this screen to the system.', 'Nothing');
  },
  'list.three': async () => {
    const tall = named('s3', 'DELL P2419H', 3840, { project: 'all', layout: 'side' });
    await settings(viewOf([laptop(), wide(), tall]));
    await press(/^DELL P2419H, /);
    shows('DELL P2419H', 'All runs', 'Side');
  },
  'list.six': async () => {
    const names = ['DELL P2419H', 'EPSON PJ', 'LG HDR 4K', 'Screen 6'];
    await settings(viewOf([laptop(), wide(), ...names.map((name, i) => named(`s${i + 3}`, name, 3840 + i * 1920))]));
    shows('EPSON PJ', 'LG HDR 4K');
    expect(document.querySelectorAll('.mon')).toHaveLength(6);
  },
  'list.long': async () => {
    const long = 'Màn hình phòng họp tầng ba, bên cửa sổ';
    await settings(viewOf([laptop(), named('s2', long, 1920, { project: 'p2' })]));
    await press(/^Màn hình/);
    shows(long, SHOP);
  },
  'list.equal': async () => {
    await settings(viewOf([named('s1', 'DELL', 0), named('s2', 'DELL', 1920, {})].map(sameLook)));
    shows('These two screens look alike. Show numbers to tell them apart.', 'Swap');
  },
  'list.swapped': async () => {
    await settings(viewOf([named('s1', 'DELL', 0), named('s2', 'DELL', 1920, {})].map(sameLook)));
    await press('Swap');
    shows('Swapped. Each setup moved to the other screen.');
  },
  'list.unnamed': async () => {
    await settings(asking('s1'));
    shows('Is this Screen 2?', 'Yes', 'No', 'Setup of Screen 2');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Yes' }));
    // two boxes: the screen that asks stands under the name it may be
    expect([...document.querySelectorAll('.mon')].map((box) => box.getAttribute('title'))).toEqual([
      'Built-in',
      'Screen 2',
    ]);
  },
  'list.unnamed_no': async () => {
    const refused = viewOf([laptop(), named('s3', 'Screen 3', 1920, { set_up: false })]);
    await settings(asking('s1'), (made) =>
      made.bridge.answer.mockImplementation(() => {
        made.told.view = refused;
        return true;
      }),
    );
    await press('No');
    shows('Kept as a new screen. Its old setup is still saved.');
  },
  'list.mirrored': async () => {
    await settings(viewOf([laptop()], { mirrored: true }));
    shows('Mirrored screens show one Home.');
  },
  'list.unplugged': async () => {
    await settings(viewOf([laptop(), wide(), named('s3', 'DELL P2419H', 3840, { connected: false })]));
    await press(/^DELL P2419H, Unplugged/);
    shows('Unplugged', 'Its setup is kept for when it comes back.', 'Forget this screen');
  },
  'list.forgotten': async () => {
    await settings(viewOf([laptop(), wide(), named('s3', 'DELL P2419H', 3840, { connected: false })]), to(two()));
    await press(/^DELL P2419H, Unplugged/);
    await press('Forget this screen');
    shows('The screen is forgotten. Plugged in again, it is a new screen.');
  },
  'list.deleted': async () => {
    await settings(two({}, { project: 'gone', last: 'p1' }));
    await press(/^DELL U3423WE, /);
    shows('The project of this screen was deleted. It shows Kanban Redesign now.');
  },
  'first.new': async () => {
    await home(fresh());
    shows('New screen', 'Set up this screen');
  },
  'first.pointer': async () => {
    await home(fresh());
    fireEvent.pointerOver(screen.getByRole('button', { name: 'Set up this screen' }));
    shows('Set up this screen');
  },
  'first.pressed': async () => {
    await home(fresh());
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Set up this screen' }));
    shows('Set up this screen');
  },
  'first.focus': async () => {
    await home(fresh());
    const button = screen.getByRole('button', { name: 'Set up this screen' });
    button.focus();
    expect(document.activeElement).toBe(button);
  },
  'first.gone': async () => {
    await home(fresh({ hello_shown: true }));
    shows('This screen shows the painting only');
    expect(screen.queryByRole('button', { name: 'Set up this screen' })).toBeNull();
  },
  'first.ask': async () => {
    await home(asking());
    shows('Is this Screen 2?', 'Yes', 'No');
  },
  'first.restored': async () => {
    await home(viewOf([laptop(), wide()], { key: 's2', main: false, restored: true }));
    shows('Its setup is back.', 'To do');
  },
};

/** Two screens the system tells apart by their place alone. */
const sameLook = (one: ScreenSetup) => ({ ...one, match: { ...one.match, internal: false } });

describe('the design states of the screens', () => {
  it.skipIf(!design)('has a way to open every state of the design', () => {
    const ids = design.map((s) => s.id).filter((id) => id.startsWith('screens.'));
    expect(ids.length).toBeGreaterThan(30);
    expect(ids.filter((id) => !OPEN[id.slice('screens.'.length)])).toEqual([]);
  });

  it.each(Object.entries(OPEN))('screens.%s', async (_id, open) => {
    await open();
  });
});

describe('after "Yes" to "Is this Screen 2?"', () => {
  it('stays on that screen, puts the focus on its box and says that its setup is back', async () => {
    const back = viewOf([laptop(), named('s2', 'Screen 2', 1920, {})]);
    await settings(asking('s1'), (made) =>
      made.bridge.answer.mockImplementation(() => {
        made.told.view = back;
        return true;
      }),
    );
    await press('Yes');
    shows('Its setup is back.', 'Setup of Screen 2');
    expect(document.activeElement?.getAttribute('title')).toBe('Screen 2');
    expect(document.activeElement?.getAttribute('aria-pressed')).toBe('true');
  });
});
