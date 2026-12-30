/** What having a setup for each screen changes about Home: whose turn a call is, and what a choice on Home stores. */
import { useCallback, useEffect, useRef } from 'react';
import { calls } from '../../call/entries';
import { ownScreen, severalScreens, useScreens, type ScreensView } from '../../desktop/screens';
import type { DesktopView } from '../../desktop/view';
import type { HomeSettings, Layout } from '../../settings';
import type { HomeSnapshot } from '../../types';

type Change = (part: Partial<HomeSettings>) => boolean;

/** The app's lines about the desktop are said on the main screen alone. */
export function lineView(view: DesktopView | null, screens: ScreensView | null): DesktopView | null {
  if (!view || !screens?.desktop || screens.main) return view;
  return { ...view, done: false, windowNews: false };
}

/** The screens, with what Home needs of them. */
export function useScreenHome() {
  const screens = useScreens();
  const { view } = screens;
  const me = ownScreen(view);
  return {
    screens,
    /** A screen nobody has set up shows the painting and one line. */
    fresh: view?.desktop && me && !me.set_up ? me : null,
    elsewhere: view?.elsewhere === true,
    restored: view?.restored === true,
    several: severalScreens(view),
  };
}

/** Tells the app of the open questions, so that one screen has the AI step forward. */
export function useAsking(data: HomeSnapshot | null) {
  const ids = JSON.stringify((data?.questions ?? []).filter(calls).map((q) => q.id));
  useEffect(() => {
    window.electronAPI?.homeScreens?.asking(JSON.parse(ids) as string[]);
  }, [ids]);
}

/**
 * The choices made on Home itself, as they are stored. With several screens what is chosen on Home is this screen's
 * setup: the project it starts with and the layout too.
 */
export function useChoices(settings: HomeSettings, change: Change, several: boolean) {
  const pinned = several && Boolean(settings.startProject);
  const project = useCallback(
    (id: string) => change({ project: id, ...(pinned && { startProject: id }) }),
    [change, pinned],
  );
  const layout = useCallback((start: Layout) => several && change({ start }), [change, several]);
  return { project, layout };
}

/** "Home settings" in the menu and the tray opens the panel on this page. */
export function useAskedSettings(open: () => void) {
  const latest = useRef(open);
  latest.current = open;
  useEffect(() => window.electronAPI?.homeScreens?.onOpenSettings(() => latest.current()), []);
}
