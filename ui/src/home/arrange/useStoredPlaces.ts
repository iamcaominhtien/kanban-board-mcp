/**
 * The places of this window's ratio, as they are stored: the whole list of the ratio, of which a narrow window shows
 * part. A change is shown at once, also when it could not be stored: it is then pending until a write stores it. A
 * change another window stored is told apart from one of this window.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Place } from '../layout';
import { carried, narrowed } from '../places';
import { loadSettings, SETTINGS_KEY, type HomeSettings, type Layout, type RatioKey } from '../settings';
import { tidy, type Grid } from './grid';

const storedIn = (settings: HomeSettings, layout: Layout, ratio: RatioKey): Place[] | undefined =>
  settings.own?.[layout]?.[ratio];

const textOf = (places: Place[] | undefined): string => JSON.stringify(places ?? null);

/** The lists that could not be stored, by ratio. */
type Pending = Partial<Record<RatioKey, Place[]>>;

const readable = (): boolean => {
  try {
    window.localStorage.getItem(SETTINGS_KEY);
    return true;
  } catch {
    return false;
  }
};

export interface Store {
  /** What this window shows. */
  places: Place[];
  /** The whole list, as it is stored. */
  whole: Place[];
  /** A change could not be stored: it is gone when Home closes. */
  unsaved: boolean;
  /** The unstored change is one of this window's ratio, so it is on screen. */
  onScreen: boolean;
  /** Stores what could not be; `false` when it still cannot. */
  flush: () => boolean;
  /** Stores what a change of `places` means for the whole list; `false` when it could not be stored. */
  save: (places: Place[]) => boolean;
  /** Stores a whole list, to go back to one; `false` when it could not be stored. */
  restore: (whole: Place[]) => boolean;
  /** What is stored for this layout and ratio; `null` while it has its default places. */
  own: () => Place[] | null;
  /** Takes the stored list away, so the default places stand again; `false` when that could not be stored. */
  forget: () => boolean;
}

export interface StoreOptions {
  settings: HomeSettings;
  change: (part: Partial<HomeSettings>) => boolean;
  /** The layout on screen: each keeps its own places. */
  layout: Layout;
  ratio: RatioKey;
  /** The whole default list of the ratio. */
  defaults: Place[];
  /** The squares of the ratio's design. */
  design: Grid;
  /** How many squares across this window has. */
  cols: number;
  /** Another window stored other places for this ratio. */
  onOther: (places: Place[]) => void;
  /** Set for a page of design states: nothing is read or stored, and saving answers this. */
  sample?: { saves: boolean };
}

/** The places of one ratio and how they are stored. */
export function useStoredPlaces(options: StoreOptions): Store {
  const { settings, change, layout, ratio, defaults, design, cols, onOther, sample } = options;
  // what could not be stored, and what a page of states shows instead of the storage; the ref is ahead of the screen
  const [pending, setPending] = useState<Pending>({});
  const held = useRef<Pending>({});
  const hold = useCallback((next: Pending) => {
    held.current = next;
    setPending(next);
  }, []);
  const stored = sample ? undefined : storedIn(settings, layout, ratio);
  const whole = pending[ratio] ?? tidy(stored ?? defaults);
  const places = narrowed(whole, cols);

  /** What the storage held for each ratio when this window last read or wrote it. */
  const seen = useRef<Partial<Record<RatioKey, string>>>({});
  const shown = useRef<string>();
  if (shown.current !== `${layout} ${ratio}`) {
    // another layout has other places: what was seen of the last one says nothing about it
    if (shown.current && !shown.current.startsWith(`${layout} `)) seen.current = {};
    shown.current = `${layout} ${ratio}`;
    // a pending ratio keeps its entry: what another window stored meanwhile is still to be told apart
    if (!sample && !held.current[ratio]) seen.current[ratio] = textOf(storedIn(loadSettings(), layout, ratio));
  }
  const other = useRef({ onOther, defaults });
  other.current = { onOther, defaults };

  useEffect(() => {
    if (sample) return undefined;
    const changed = (e: StorageEvent) => {
      if (e.key !== SETTINGS_KEY && e.key !== null) return;
      const theirs = loadSettings();
      const left = { ...held.current };
      for (const one of new Set([ratio, ...(Object.keys(left) as RatioKey[])])) {
        const list = storedIn(theirs, layout, one);
        if (textOf(list) === seen.current[one]) continue;
        seen.current[one] = textOf(list);
        delete left[one];
        if (one === ratio) other.current.onOther(tidy(list ?? other.current.defaults));
      }
      hold(left);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [hold, layout, ratio, sample]);

  /** Writes `lists` over what is stored; those that cannot be written stay pending. */
  const write = useCallback(
    (lists: Pending) => {
      if (sample) {
        hold(lists);
        return sample.saves;
      }
      // from what is stored now, so the layout of another ratio stored by another window stays
      const own = loadSettings().own ?? {};
      const done = change({ own: { ...own, [layout]: { ...own[layout], ...lists } } });
      if (done) {
        const now = loadSettings();
        for (const one of Object.keys(lists) as RatioKey[]) seen.current[one] = textOf(storedIn(now, layout, one));
      }
      hold(done ? {} : lists);
      return done;
    },
    [change, hold, layout, sample],
  );

  const restore = (next: Place[]) => write({ ...held.current, [ratio]: next });
  const save = (next: Place[]) => restore(carried(design, whole, places, next, cols));
  const flush = () => write(held.current);
  const unsaved = !sample && Object.keys(pending).length > 0;
  const onScreen = unsaved && pending[ratio] !== undefined;

  const own = () => held.current[ratio] ?? storedIn(loadSettings(), layout, ratio) ?? null;

  const forget = () => {
    const kept = { ...held.current };
    delete kept[ratio];
    hold(kept);
    if (sample) return sample.saves;
    const all = loadSettings().own ?? {};
    const ratios = { ...all[layout] };
    delete ratios[ratio];
    const done = change({ own: { ...all, [layout]: ratios } });
    if (done) seen.current[ratio] = textOf(undefined);
    return done;
  };

  return { places, whole, unsaved, onScreen, save, restore, flush, own, forget };
}

/** Whether the stored layout can be read at all. */
export const canReadLayout = readable;
