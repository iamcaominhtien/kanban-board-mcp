/** What having a setup for each screen changes about Home: whose turn a call is, and what a choice on Home stores. */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { calls } from '../../call/entries';
import { asksSettings, desktopPage, ownScreen, severalScreens, useScreens } from '../../desktop/screens';
import type { ScreensView } from '../../desktop/screens';
import type { DesktopView } from '../../desktop/view';
import type { HomeSettings, Layout } from '../../settings';
import type { HomeSnapshot } from '../../types';
import { leftToRight } from './names';

type Change = (part: Partial<HomeSettings>) => boolean;

/** Whether the app's lines about the desktop are this screen's to say: the main one's, or else the leftmost Home's. */
function saysTheLines(screens: ScreensView): boolean {
  const homes = screens.screens.filter((s) => s.connected && s.set_up && s.show === 'home').sort(leftToRight);
  const speaker = homes.find((s) => s.main) ?? homes[0];
  return speaker ? speaker.key === screens.key : screens.main;
}

/** The app's lines about the desktop are said on one screen alone. */
export function lineView(view: DesktopView | null, screens: ScreensView | null): DesktopView | null {
  if (!view || !screens?.desktop || saysTheLines(screens)) return view;
  return { ...view, done: false, windowNews: false };
}

/** The screens, with what Home needs of them. */
export function useScreenHome() {
  const screens = useScreens();
  const { view } = screens;
  const me = view?.desktop ? ownScreen(view) : undefined;
  const fresh = me && !me.set_up ? me : null;
  // a page made for one screen shows nothing of the board until the app says that this screen is set up
  const unsure = !me && desktopPage() && new URLSearchParams(window.location.search).has('screen');
  return {
    screens,
    /** A screen nobody has set up shows the painting and one line. */
    fresh,
    unsure,
    restored: view?.restored === true,
    several: severalScreens(view),
  };
}

/**
 * Tells the app of the open questions, so that one screen has the AI step forward.
 *
 * @returns Whether the questions are another screen's. It is asked while the page draws: what `view` says of it may
 *   still be from before these questions, and a call started then would stand on two screens.
 */
export function useAsking(data: HomeSnapshot | null, view: ScreensView | null): boolean {
  const ids = JSON.stringify((data?.questions ?? []).filter(calls).map((q) => q.id));
  const reply = useMemo(
    () => ({ theirs: window.electronAPI?.homeScreens?.asking(JSON.parse(ids) as string[]), view }),
    [ids, view],
  );
  return reply.theirs ?? reply.view?.elsewhere === true;
}

/**
 * The choices made on Home itself, as they are stored. With several screens what is chosen on Home is this screen's
 * setup: the project it starts with and the layout too.
 */
export function useChoices(settings: HomeSettings, change: Change, several: boolean) {
  // "All runs" is a choice of the screen's setup too, and a project chosen on Home takes its place
  const pinned = Boolean(settings.allRuns) || (several && Boolean(settings.startProject));
  const project = useCallback(
    (id: string) => change({ project: id, ...(pinned && { startProject: id }) }),
    [change, pinned],
  );
  const layout = useCallback((start: Layout) => several && change({ start }), [change, several]);
  return { project, layout };
}

/** "Home settings" in the menu and the tray opens the panel on this page, or in a window opened for it. */
export function useAskedSettings(open: () => void) {
  const latest = useRef(open);
  latest.current = open;
  useEffect(() => {
    if (asksSettings()) latest.current();
    return window.electronAPI?.homeScreens?.onOpenSettings(() => latest.current());
  }, []);
}
