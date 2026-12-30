/**
 * What Home remembers on this computer, in `localStorage` under `kb.home.v1`. Every window of Home follows a change
 * made in another one. Text this version cannot read is kept under `kb.home.v1.bak` (the next one under `.bak.2`, and
 * so on), and the defaults are used. Where only some stored places cannot be read, the rest stays.
 */
import { useCallback, useEffect, useState } from 'react';
import { screenPage } from './desktop/screens';
import type { Place, Ratio, WidgetSize } from './layout';
import type { LockPrefs } from './lock/prefs';
import type { Period } from './types';

/**
 * How Home moves: `full` as designed, `calm` only the character something happened to, `still` nothing at all.
 */
export type Movement = 'full' | 'calm' | 'still';

export const MOVEMENTS: readonly Movement[] = ['full', 'calm', 'still'];

export const SETTINGS_KEY = 'kb.home.v1';
export const BACKUP_KEY = 'kb.home.v1.bak';
/** Fired on the window when this page changed its settings by another way than `useHomeSettings`. */
export const SETTINGS_CHANGED = 'kb:home-settings';

/** The ready layouts of Home, in the order the menu shows them; "board-shelf" is the usual one. */
export const LAYOUTS = ['board-shelf', 'board', 'shelf', 'turn', 'side', 'picture'] as const;
export type Layout = (typeof LAYOUTS)[number];

/** The ratio as the file names it. */
export type RatioKey = '16:10' | '16:9' | '21:9' | '9:16';

/** The name a ratio has in the file. */
export const ratioKey = (ratio: Ratio): RatioKey => ratio.replace('x', ':') as RatioKey;

/** The places the person chose, for each layout and each screen ratio. */
export type Own = Partial<Record<Layout, Partial<Record<RatioKey, Place[]>>>>;

export interface HomeSettings {
  version: 1;
  /** Written by B8a when a widget was arranged; nothing reads it: `start` says what Home opens with. */
  layout?: Layout;
  /** The layout Home opens with; "Board and shelf" when missing. */
  start?: Layout;
  /** The project Home shows when it opens; missing for the one shown last. */
  startProject?: string;
  /** Set by the app for a screen whose project is "All runs": a project chosen on Home takes its place. */
  allRuns?: boolean;
  /** `false` leaves the Backlog column out, also where there is room for it. */
  backlog?: boolean;
  /** `false` takes the suggestion out of the Layouts menu. */
  suggest?: boolean;
  /** `false` turns the wish to AI off. */
  askAi?: boolean;
  /** The lock screen; read it with `readLock`, which leaves out what this version does not know. */
  lock?: LockPrefs;
  /** The painting of Home, lock and call; read it with `paintingOf`, which shows The Starry Night for the rest. */
  background?: string;
  /** Missing until a widget was arranged: the ratio without an entry has the default places. */
  own?: Own;
  /** The project Home shows; `null` lets the server pick. */
  project: string | null;
  days: Period;
  movement: Movement;
}

export const DEFAULTS: HomeSettings = { version: 1, project: null, days: 7, movement: 'full' };
/** What a text that cannot be read gives: the defaults, with the titles hidden on the lock screen. */
const UNREADABLE: HomeSettings = { ...DEFAULTS, lock: { titles: 'hidden' } };
export const PERIODS: readonly Period[] = [1, 7, 14, 30];

const SIZES: ReadonlySet<string> = new Set<WidgetSize>(['1x1', '2x1', '3x1', '2x2', '4x1', '6x1', '6x2']);

const isCount = (n: unknown): boolean => Number.isInteger(n) && (n as number) >= 0;

const isText = (value: unknown): boolean => value === undefined || typeof value === 'string';

function isPlace(value: unknown): value is Place {
  if (typeof value !== 'object' || value === null) return false;
  const p = value as Partial<Place>;
  return (
    typeof p.id === 'string' &&
    SIZES.has(p.size as string) &&
    isCount(p.col) &&
    isCount(p.row) &&
    (p.auto === undefined || isCount(p.auto)) &&
    isText(p.ticket) &&
    isText(p.column) &&
    isText(p.columnName)
  );
}

type Entries = Record<string, unknown>;

const isObject = (value: unknown): value is Entries =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The entries of `value` as `read` gives them, without those it gives nothing for. */
function readEach(value: Entries, read: (entry: unknown) => unknown): Entries {
  const entries = Object.entries(value).map(([name, entry]) => [name, read(entry)]);
  return Object.fromEntries(entries.filter(([, entry]) => entry !== undefined));
}

const readPlaces = (value: unknown) => (Array.isArray(value) ? value.filter(isPlace) : undefined);
const readRatios = (value: unknown) => (isObject(value) ? readEach(value, readPlaces) : undefined);

const isLayout = (value: unknown): boolean => value === undefined || LAYOUTS.includes(value as Layout);

function isSettings(value: unknown): value is HomeSettings {
  if (!isObject(value)) return false;
  const v = value as Partial<HomeSettings>;
  return (
    v.version === 1 &&
    (v.project === null || typeof v.project === 'string') &&
    (v.days === 'all' || PERIODS.includes(v.days as Period)) &&
    MOVEMENTS.includes(v.movement as Movement) &&
    isLayout(v.layout) &&
    isLayout(v.start) &&
    isText(v.startProject) &&
    (v.lock === undefined || isObject(v.lock)) &&
    [v.backlog, v.suggest, v.askAi, v.allRuns].every((on) => on === undefined || typeof on === 'boolean')
  );
}

/** What a text holds: the settings, and whether all of it could be read. */
interface Found {
  settings: HomeSettings;
  whole: boolean;
}

/** The settings in `text`; `null` when this version cannot read it. */
export function parseSettings(text: string): Found | null {
  try {
    const value: unknown = JSON.parse(text);
    if (!isObject(value) || value.version !== 1) return null;
    const { own, ...rest } = value;
    // what a file does not name is as it is without a file
    const settings: unknown = { ...DEFAULTS, ...rest };
    if (!isSettings(settings)) return null;
    if (own === undefined) return { settings, whole: true };
    const kept = isObject(own) ? readEach(own, readRatios) : undefined;
    return { settings: { ...settings, own: kept as Own }, whole: JSON.stringify(kept) === JSON.stringify(own) };
  } catch {
    return null;
  }
}

/** Keeps `text` aside without writing over another one kept before. */
function setAside(storage: Kept, text: string) {
  let key = BACKUP_KEY;
  let n = 1;
  while (![null, text].includes(storage.getItem(key))) {
    n += 1;
    key = `${BACKUP_KEY}.${n}`;
  }
  storage.setItem(key, text);
}

/** Sets `text` aside when not all of it can be read, so that nothing is written over it without a backup. */
function keepUnread(storage: Kept) {
  const text = storage.getItem(SETTINGS_KEY);
  if (text !== null && !parseSettings(text)?.whole) setAside(storage, text);
}

type Kept = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The screen's settings as this page last read or wrote them. */
let seen: string | null = null;
/** The text of them, to tell a change made elsewhere from one of this page. */
export const settingsSeen = (): string | null => seen;

/**
 * The screen's own setup, spoken as the browser's store is: in the desktop app each screen has settings of its own
 * (`desktop/home-screen-book.js`). `null` in a browser, and in an app without screens to set up.
 */
function screenStore(): Kept | null {
  const app = window.electronAPI?.homeScreens;
  let told = app?.settings();
  if (!app || !told) return null;
  return {
    getItem(key) {
      if (key !== SETTINGS_KEY) return window.localStorage.getItem(key);
      told = app.settings() ?? told;
      if (told?.adopt) {
        // the first time: what Home remembered before is taken over, and stays in the browser's store as it was
        // read as the browser reads it: what cannot be read is kept aside, and titles stay hidden
        const before = window.localStorage.getItem(SETTINGS_KEY);
        app.adopt(before === null ? null : loadSettings(window.localStorage));
        told = app.settings() ?? told;
      }
      seen = told ? JSON.stringify(told.settings) : null;
      return seen;
    },
    setItem(key, value) {
      if (key !== SETTINGS_KEY) return window.localStorage.setItem(key, value);
      if (!app.write(JSON.parse(value))) throw new Error('the screen settings were not stored');
      // as the app now has it, so that its own write is not taken for one made elsewhere
      told = app.settings() ?? told;
      seen = told ? JSON.stringify(told.settings) : null;
    },
    removeItem: (key) => window.localStorage.removeItem(key),
  };
}

/**
 * The browser's store for a page of a screen while the app does not answer it, as when it closes the page: read, and
 * never written, since the settings of a screen are the app's to keep.
 */
const unwritten: Kept = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem(key, value) {
    if (key === SETTINGS_KEY) throw new Error('the app does not answer');
    window.localStorage.setItem(key, value);
  },
  removeItem: (key) => window.localStorage.removeItem(key),
};

/** Where this page's settings are kept. */
export const settingsStorage = (): Kept => screenStore() ?? (screenPage() ? unwritten : window.localStorage);

/** Reads the settings; what cannot be read is set aside under the backup key first, so it is not written over. */
export function loadSettings(storage: Kept = settingsStorage()): HomeSettings {
  let found: Found | null = null;
  let text: string | null = null;
  try {
    text = storage.getItem(SETTINGS_KEY);
    if (text === null) return DEFAULTS;
    found = parseSettings(text);
    if (!found?.whole) {
      setAside(storage, text);
      // nothing of it can be read, so also not whether titles were hidden on the lock screen: they stay hidden
      storage.setItem(SETTINGS_KEY, JSON.stringify(found?.settings ?? UNREADABLE));
    }
  } catch {
    // storage that is off or full: what was read is shown, else the defaults
  }
  if (found) return found.settings;
  // the storage could not be read at all: what was chosen about titles is not known either
  return UNREADABLE;
}

/**
 * The settings and a way to change some of them; a change in another window of Home arrives here too. The change
 * returns whether it was stored.
 */
export function useHomeSettings(): [HomeSettings, (change: Partial<HomeSettings>) => boolean] {
  const [settings, setSettings] = useState(() => loadSettings());

  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (e.key === SETTINGS_KEY || e.key === null) setSettings(loadSettings());
    };
    const own = () => setSettings(loadSettings());
    window.addEventListener('storage', changed);
    window.addEventListener(SETTINGS_CHANGED, own);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener(SETTINGS_CHANGED, own);
    };
  }, []);

  const change = useCallback((part: Partial<HomeSettings>) => {
    // from what is stored now, so a change made in another window is not undone
    const next = { ...loadSettings(), ...part };
    let stored = true;
    try {
      const storage = settingsStorage();
      keepUnread(storage);
      storage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      stored = false;
    }
    // shown also when it could not be remembered
    setSettings(next);
    return stored;
  }, []);

  return [settings, change];
}
