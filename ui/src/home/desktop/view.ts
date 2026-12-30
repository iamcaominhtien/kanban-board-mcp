/**
 * Home on the desktop as the pages see it: what the desktop app says (`desktop/home.js`), what the system says about
 * the moment (`desktop/home-state.js`), and the words of the design for both (`design/detail/desktop.html`).
 */

/** What a window behind the desktop is: all of Home, only the painting, or the window Home fell back to. */
export type DesktopRole = 'main' | 'painting' | 'window';

/** The `home-state` channel. A value the system does not give is `null`. */
export interface SystemState {
  covered: boolean | null;
  fullscreen: boolean | null;
  sharing: boolean | null;
  focus: boolean | null;
  locked: boolean | null;
  battery: boolean | null;
  /** When the screen was last unlocked, in milliseconds since 1970. */
  unlockedAt: number | null;
}

export const UNKNOWN_STATE: SystemState = {
  covered: null,
  fullscreen: null,
  sharing: null,
  focus: null,
  locked: null,
  battery: null,
  unlockedAt: null,
};

/** The switch and the layer behind the desktop, as the app knows them. */
export interface DesktopView {
  /** False where Home cannot go behind the desktop: nothing of it is offered. */
  supported: boolean;
  on: boolean;
  displays: 'main' | 'all';
  startWithComputer: boolean;
  /** The first page was answered once. */
  introduced: boolean;
  paused: boolean;
  status: 'off' | 'starting' | 'on' | 'window';
  /** Home just went behind the desktop for the first time: it says so once. */
  done: boolean;
  /** Home could not stay behind the desktop and opened as a window: it says so once. */
  windowNews: boolean;
  /** Another app draws the wallpaper. */
  otherWallpaper: boolean;
  /** macOS: a click on the wallpaper also shows the desktop (B17). */
  clickNote?: boolean;
}

/** A design state to draw without a desktop app (`?home=1&kit=1&state=desktop.…`). */
export interface DesktopScene {
  role: DesktopRole;
  view?: Partial<DesktopView>;
  state?: Partial<SystemState>;
  /** The server does not answer: for a moment, or for long. */
  link?: 'lost' | 'offline';
}

/** How often Home reads the board: as always, once a minute while covered, not at all while locked or paused. */
export type Pace = 'live' | 'slow' | 'rest';

/** The pace for what the system says and whether Home is paused. */
export const paceOf = (state: SystemState, paused: boolean): Pace => {
  if (paused || state.locked === true) return 'rest';
  return state.covered === true || state.fullscreen === true ? 'slow' : 'live';
};

export const WORDS = {
  name: 'Home on the desktop',
  help: 'Home stands behind your icons, in place of the wallpaper.',
  startName: 'Start with the computer',
  startHelp: 'At log-in, Home stands on the desktop and no window opens.',
  otherWallpaper: 'Another app draws your wallpaper. Both cannot show: turn one off.',
  clickNote:
    'A click on the wallpaper also shows the desktop. “Click wallpaper to reveal desktop” in System Settings changes that.',
  starting: 'Turning on…',
  done: 'Home is on your desktop. Turn it off from the menu bar or tray icon.',
  paused: 'Home is paused.',
  reconnecting: 'Reconnecting to the app…',
  offline: 'The app does not answer. What you see may be old.',
  window: "Home couldn't stay behind the desktop. It is open as a window.",
} as const;
