/** What the desktop app tells a page about Home on the desktop, kept up to date. */
import { useEffect, useState } from 'react';
import {
  paceOf,
  UNKNOWN_STATE,
  type DesktopRole,
  type DesktopScene,
  type DesktopView,
  type Pace,
  type SystemState,
} from './view';

const ROLES: ReadonlySet<DesktopRole> = new Set<DesktopRole>(['main', 'painting', 'window']);

/** The role this window was opened with (`?desktop=`); `null` for Home as an ordinary window. */
export function desktopRole(search: string = window.location.search): DesktopRole | null {
  const asked = new URLSearchParams(search).get('desktop') as DesktopRole | null;
  return asked && ROLES.has(asked) ? asked : null;
}

/** The switch and the layer; `null` in a browser, and until the app has answered. */
export function useDesktopView(): DesktopView | null {
  const [view, setView] = useState<DesktopView | null>(null);
  useEffect(() => {
    const desktop = window.electronAPI?.homeDesktop;
    if (!desktop) return undefined;
    let live = true;
    const stop = desktop.onChange((next) => setView(next));
    desktop
      .get()
      .then((now) => live && setView(now))
      // no row and no layer for what cannot be read
      .catch(() => undefined);
    return () => {
      live = false;
      stop();
    };
  }, []);
  return view;
}

/** What the system says about the moment; every value `null` where nobody says. */
export function useSystemState(): SystemState {
  const [state, setState] = useState<SystemState>(UNKNOWN_STATE);
  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.onHomeState) return undefined;
    let live = true;
    let told = false;
    const stop = api.onHomeState((next) => {
      told = true;
      setState(next);
    });
    // what was told meanwhile is newer than this answer
    void api.getHomeState?.().then((now) => live && !told && setState(now));
    return () => {
      live = false;
      stop();
    };
  }, []);
  return state;
}

/** What being on the desktop changes about Home. */
export interface DeskHome {
  role: DesktopRole | null;
  view: DesktopView | null;
  /** The desktop's icons lie over this page: it is really behind them, not a page of design states. */
  underIcons: boolean;
  /** Only the painting: another display, or someone else looks at the screen. */
  painting: boolean;
  /** Home is being put behind the icons: the board is not there yet. */
  starting: boolean;
  /** Nothing moves: on battery, paused, or while nobody can see it, whatever the Movement setting says. */
  still: boolean;
  pace: Pace;
  link: DesktopScene['link'];
  /** Full screen, sharing, Focus, or a locked or covered screen. */
  away: boolean;
}

const SCENE_VIEW: DesktopView = {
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

/** @param scene - Stands in for the desktop app, for a page of design states. */
export function useDeskHome(scene?: DesktopScene): DeskHome {
  const told = useDesktopView();
  const system = useSystemState();
  const role = scene?.role ?? desktopRole();
  const view = scene ? { ...SCENE_VIEW, ...scene.view } : told;
  const state = scene ? { ...UNKNOWN_STATE, ...scene.state } : system;
  // the Home window is an ordinary window: none of this holds there
  const layered = role === 'main' || role === 'painting';
  const paused = layered && view?.paused === true;
  const pace: Pace = layered ? paceOf(state, paused) : 'live';
  return {
    role,
    view: role ? view : null,
    underIcons: role === 'main' && !scene,
    painting: role === 'painting' || (layered && state.sharing === true),
    starting: layered && view?.status === 'starting',
    // not painted is not enough: a page that animates keeps the graphics process busy
    still: layered && (pace !== 'live' || state.battery === true),
    // others see the screen, or nobody does: nothing may call
    away: [state.covered, state.fullscreen, state.sharing, state.focus, state.locked].includes(true),
    pace,
    link: scene?.link,
  };
}
