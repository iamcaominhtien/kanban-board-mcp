/** The screens, the board and the app's bridge that the tests of this folder give the page. */
import { vi } from 'vitest';
import type { ScreenSetup, ScreensView } from '../../desktop/screens';
import type { HomeSettings } from '../../settings';
import type { HomeSnapshot } from '../../types';

/** A screen as the app tells of it, with what `over` changes. */
export const setup = (key: string, over: Partial<ScreenSetup> = {}): ScreenSetup => ({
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
  background: 'starry',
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

/** The view of a page on the screen `s1`, with what `over` changes. */
export const viewOf = (screens: ScreenSetup[], over: Partial<ScreensView> = {}): ScreensView => ({
  key: 's1',
  main: true,
  mirrored: false,
  screens,
  desktop: true,
  elsewhere: false,
  restored: false,
  ...over,
});

export const SETTINGS: HomeSettings = { version: 1, project: 'p1', days: 7, movement: 'full' };

export const board: HomeSnapshot = {
  at: '2026-10-14T14:32:00Z',
  project: { id: 'p1', name: 'KAN', prefix: 'KAN' },
  projects: [{ id: 'p1', name: 'KAN', prefix: 'KAN', open: 2, waits: 0 }],
  days: 7,
  // One ticket in all, so the page does not go on to ask what is older.
  columns: [{ status: 'todo', name: 'todo', total: 1, tickets: [] }],
  reviews: [],
};

/** The app as a page behind the desktop sees it. */
export function app(view: ScreensView) {
  const told = { view, settings: { ...SETTINGS }, adopt: false };
  const bridge = {
    settings: vi.fn(() => ({ settings: told.settings, adopt: told.adopt })),
    view: vi.fn(() => told.view),
    adopt: vi.fn((before: HomeSettings | null) => {
      told.settings = before ?? told.settings;
      told.adopt = false;
      return true;
    }),
    write: vi.fn((next: HomeSettings) => {
      told.settings = next;
      return true;
    }),
    act: vi.fn((_action: unknown) => true),
    answer: vi.fn(() => true),
    helloShown: vi.fn(),
    asking: vi.fn(),
    showNumbers: vi.fn(),
    onChange: vi.fn(() => () => {}),
    onOpenSettings: vi.fn(() => () => {}),
    read: vi.fn(() => Promise.resolve({ status: 200, etag: '"1"', body: JSON.stringify(board) })),
  };
  window.electronAPI = { homeScreens: bridge } as unknown as Window['electronAPI'];
  return { bridge, told };
}
