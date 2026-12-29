/**
 * What Home remembers on this computer, in `localStorage` under `kb.home.v1`. Every window of Home follows a change
 * made in another one. Text this version cannot read is kept under `kb.home.v1.bak` (the next one under `.bak.2`, and
 * so on), and the defaults are used.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Period } from './types';

/**
 * How Home moves: `full` as designed, `calm` only the character something happened to, `still` nothing at all.
 */
export type Movement = 'full' | 'calm' | 'still';

export const MOVEMENTS: readonly Movement[] = ['full', 'calm', 'still'];

export const SETTINGS_KEY = 'kb.home.v1';
export const BACKUP_KEY = 'kb.home.v1.bak';

export interface HomeSettings {
  version: 1;
  /** The project Home shows; `null` lets the server pick. */
  project: string | null;
  days: Period;
  movement: Movement;
}

export const DEFAULTS: HomeSettings = { version: 1, project: null, days: 7, movement: 'full' };
export const PERIODS: readonly Period[] = [1, 7, 14, 30];

function isSettings(value: unknown): value is HomeSettings {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Partial<HomeSettings>;
  return (
    v.version === 1 &&
    (v.project === null || typeof v.project === 'string') &&
    (v.days === 'all' || PERIODS.includes(v.days as Period)) &&
    MOVEMENTS.includes(v.movement as Movement)
  );
}

/** The settings in `text`; `null` when this version cannot read it. */
export function parseSettings(text: string): HomeSettings | null {
  try {
    const value: unknown = JSON.parse(text);
    return isSettings(value) ? value : null;
  } catch {
    return null;
  }
}

/** Keeps `text` aside without writing over another one kept before. */
function setAside(storage: Storage, text: string) {
  let key = BACKUP_KEY;
  let n = 1;
  while (![null, text].includes(storage.getItem(key))) {
    n += 1;
    key = `${BACKUP_KEY}.${n}`;
  }
  storage.setItem(key, text);
}

/** Reads the settings; what cannot be read is set aside under the backup key first, so it is not written over. */
export function loadSettings(storage: Storage = window.localStorage): HomeSettings {
  try {
    const text = storage.getItem(SETTINGS_KEY);
    if (text === null) return DEFAULTS;
    const found = parseSettings(text);
    if (found) return found;
    setAside(storage, text);
    storage.removeItem(SETTINGS_KEY);
  } catch {
    // storage that is off or full: Home works with the defaults and remembers nothing
  }
  return DEFAULTS;
}

/** The settings and a way to change some of them; a change in another window of Home arrives here too. */
export function useHomeSettings(): [HomeSettings, (change: Partial<HomeSettings>) => void] {
  const [settings, setSettings] = useState(() => loadSettings());

  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (e.key === SETTINGS_KEY || e.key === null) setSettings(loadSettings());
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);

  const change = useCallback((part: Partial<HomeSettings>) => {
    // from what is stored now, so a change made in another window is not undone
    const next = { ...loadSettings(), ...part };
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      // not remembered, still shown
    }
    setSettings(next);
  }, []);

  return [settings, change];
}
