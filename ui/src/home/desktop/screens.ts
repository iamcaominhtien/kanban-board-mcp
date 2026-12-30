/**
 * Home on the desktop, each screen with its own setup (`desktop/home-screen-book.js`): what the app says of the screens,
 * and where a page keeps its settings.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Layout, Movement } from '../settings';
import { SETTINGS_CHANGED, SETTINGS_KEY, settingsSeen, settingsStorage } from '../settings';
import type { Period } from '../types';

/** A screen as the app has it: which it is, and the setup it shows (its own, or the one it follows). */
export interface ScreenSetup {
  key: string;
  name: string;
  match: { label: string; internal: boolean; w: number; h: number };
  show: 'home' | 'nothing';
  /** The screen whose setup this one shows. */
  same_as: string | null;
  layout: Layout;
  /** A project's id, `all` for all runs, or `null` for the one shown last. */
  project: string | null;
  /** The project the screen showed last. */
  last: string | null;
  days: Period;
  movement: Movement;
  /** The painting of this screen; read it with `paintingOf`. */
  background: string;
  lock: 'board' | 'numbers' | 'picture';
  set_up: boolean;
  hello_shown: boolean;
  connected: boolean;
  /** A mirrored copy of another screen's picture: not connected, and not drawn or said to be unplugged. */
  copy?: boolean;
  main: boolean;
  /** The set-up screen this one may be, while that is asked. */
  ask: string | null;
  rect: { x: number; y: number; width: number; height: number };
  /** How much the system's panel takes from the bottom of the screen. */
  inset: number;
}

export interface ScreensView {
  /** The screen of this page; the main one for a window that is no screen's. */
  key: string;
  main: boolean;
  mirrored: boolean;
  screens: ScreenSetup[];
  /** This page is one behind the desktop's icons. */
  desktop: boolean;
  /** The questions are another screen's. */
  elsewhere: boolean;
  /** This screen's setup has just come back. */
  restored: boolean;
}

/** One thing done from the part "Screens". */
export type ScreenAction =
  | { do: 'change'; key: string; change: Partial<ScreenSetup> }
  | { do: 'copy' | 'swap'; key: string; from: string }
  | { do: 'forget'; key: string }
  | { do: 'undo' };

const bridge = () => window.electronAPI?.homeScreens;

const asked = () => new URLSearchParams(window.location.search);

/** Whether the page is one the app drew for the desktop: a screen's own, or the window opened for the settings. */
export const desktopPage = (): boolean => bridge() !== undefined && (asked().has('screen') || asksSettings());

/** Whether this page stands behind the desktop, on a screen of its own. */
export const screenPage = (): boolean => bridge() !== undefined && asked().has('screen');

/** Whether the app opened this window for its settings, which then have the part "Screens". */
export const asksSettings = (): boolean => asked().has('settings');

export interface Screens {
  /** `null` where there are no screens to set up: a browser, or an app without Home on the desktop. */
  view: ScreensView | null;
  /** Does one thing to the screens; `false` when it could not be stored. */
  act: (action: ScreenAction) => boolean;
  /** Answers "Is this Screen 2?" for the screen `key`, or for the page's own. */
  answer: (yes: boolean, key?: string) => void;
  /** Asks the app for the screens again. */
  read: () => void;
}

/** The screens as the app says them, kept up to date; a change of this page's settings reaches them too. */
export function useScreens(): Screens {
  const [view, setView] = useState<ScreensView | null>(() => bridge()?.view() ?? null);

  useEffect(
    () =>
      bridge()?.onChange((next) => {
        setView(next);
        const before = settingsSeen();
        // the settings of this screen changed in another window: Home reads them again, as for the browser's store
        if (settingsStorage().getItem(SETTINGS_KEY) !== before) {
          window.dispatchEvent(new StorageEvent('storage', { key: SETTINGS_KEY }));
        }
      }),
    [],
  );

  const read = useCallback(() => {
    setView(bridge()?.view() ?? null);
    window.dispatchEvent(new Event(SETTINGS_CHANGED));
  }, []);

  const act = useCallback(
    (action: ScreenAction) => {
      const done = bridge()?.act(action) !== false;
      read();
      return done;
    },
    [read],
  );

  const answer = useCallback(
    (yes: boolean, key?: string) => {
      bridge()?.answer(yes, key);
      read();
    },
    [read],
  );

  return { view, act, answer, read };
}

/** This page's screen. */
export const ownScreen = (view: ScreensView | null): ScreenSetup | undefined =>
  view?.screens.find((screen) => screen.key === view.key);

/** Whether there is more than one screen, so that each has its own setup to show. */
export const severalScreens = (view: ScreensView | null): boolean =>
  Boolean(view?.desktop && (view.mirrored || view.screens.filter((s) => s.connected).length > 1));
