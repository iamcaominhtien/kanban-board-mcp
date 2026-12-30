/** Which layout Home shows, what stands open over it, and a layout Claude proposed. Nothing moves by itself. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { SETTINGS_KEY, type HomeSettings, type Layout } from '../settings';
import type { Proposal } from './useWish';

/** What the header opens. */
export type Open = 'layouts' | 'settings' | null;

/** The part of the desktop app that tells whether the screen is shared (B10). */
type Told = { getHomeState?: () => Promise<{ sharing?: boolean | null }> };

/** Whether the desktop app says the screen is shared, asked when the menu opens. */
export function useShared(asked: boolean): boolean {
  const [shared, setShared] = useState(false);
  useEffect(() => {
    if (!asked) return undefined;
    let live = true;
    (window.electronAPI as Told | undefined)
      ?.getHomeState?.()
      .then((state) => live && setShared(state.sharing === true))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [asked]);
  return shared;
}

/** Which layout is shown and what stands open over it. */
export function useLayouts(settings: HomeSettings) {
  const start = settings.start ?? 'board-shelf';
  const [current, setCurrent] = useState<Layout>(start);
  const [open, setOpen] = useState<Open>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  /** Set after "Keep": takes the kept layout back. */
  const [kept, setKept] = useState<{ undo: () => boolean } | null>(null);
  /** The button that gets the focus once what stood open has gone. */
  const focus = useRef<string | null>(null);

  const clear = useCallback(() => {
    setProposal(null);
    setKept(null);
  }, []);

  // "Start with" is followed at once
  const last = useRef(start);
  useEffect(() => {
    if (last.current === start) return;
    last.current = start;
    setCurrent(start);
    clear();
  }, [start, clear]);

  // another window's change would be undone with the kept layout
  useEffect(() => {
    if (!kept) return undefined;
    const changed = (e: StorageEvent) => {
      if (e.key === SETTINGS_KEY || e.key === null) setKept(null);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [kept]);

  useEffect(() => {
    if (open || !focus.current) return;
    document.querySelector<HTMLElement>(`[data-focus="${focus.current}"]`)?.focus();
    focus.current = null;
  });

  const close = useCallback((to: 'layouts' | 'gear' | null) => {
    focus.current = to;
    setOpen(null);
  }, []);

  const choose = (layout: Layout) => {
    setCurrent(layout);
    clear();
    close('layouts');
  };

  const show = (what: Exclude<Open, null>) => {
    setKept(null);
    setOpen((was) => (was === what ? null : what));
  };

  const propose = (next: Proposal) => {
    setKept(null);
    setProposal(next);
    close(null);
  };

  return { current, open, proposal, kept, setKept, choose, show, close, propose, clear };
}
