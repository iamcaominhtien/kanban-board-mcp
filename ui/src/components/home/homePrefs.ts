/** The Home and lock screen settings, kept in this browser. */
import { useSyncExternalStore } from 'react';

/** Minutes without input before the screen locks; 0 = never. */
export const IDLE_CHOICES = [0, 1, 5, 15, 30] as const;
export type IdleMinutes = (typeof IDLE_CHOICES)[number];

export interface HomePrefs {
  startOnHome: boolean;
  idleMinutes: IdleMinutes;
  showTitles: boolean;
}

const KEYS = {
  startOnHome: 'kb.home.startOnHome',
  idleMinutes: 'kb.lock.idleMinutes',
  showTitles: 'kb.lock.showTitles',
} as const;

const CHANGED = 'kb:home-prefs';

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The settings as stored; a missing or unknown value is the default (off). */
export function readHomePrefs(): HomePrefs {
  const minutes = Number(stored(KEYS.idleMinutes));
  return {
    startOnHome: stored(KEYS.startOnHome) === '1',
    idleMinutes: IDLE_CHOICES.find((m) => m === minutes) ?? 0,
    showTitles: stored(KEYS.showTitles) === '1',
  };
}

/** Stores one setting and tells every reader. */
export function writeHomePref<K extends keyof HomePrefs>(key: K, value: HomePrefs[K]): void {
  try {
    localStorage.setItem(KEYS[key], typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
  } catch {
    /* storage full or blocked: the setting does not stick */
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** The settings, re-rendering the caller when one changes. */
export function useHomePrefs(): HomePrefs {
  const snapshot = useSyncExternalStore(subscribe, () => JSON.stringify(readHomePrefs()));
  return JSON.parse(snapshot) as HomePrefs;
}
