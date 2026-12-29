/**
 * The places of this window's ratio, as they are stored: the whole list of the ratio, of which a narrow window shows
 * part. A change is shown at once, also when it could not be stored: it is then pending until a write stores it. A
 * change another window stored is told apart from one of this window.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Place } from '../layout';
import { carried, narrowed } from '../places';
import { loadSettings, SETTINGS_KEY, type HomeSettings, type RatioKey } from '../settings';
import { tidy, type Grid } from './grid';

const storedIn = (settings: HomeSettings, ratio: RatioKey): Place[] | undefined =>
  settings.own?.['board-shelf']?.[ratio];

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
}

export interface StoreOptions {
  settings: HomeSettings;
  change: (part: Partial<HomeSettings>) => boolean;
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
  const { settings, change, ratio, defaults, design, cols, onOther, sample } = options;
  // what could not be stored, and what a page of states shows instead of the storage; the ref is ahead of the screen
  const [pending, setPending] = useState<Pending>({});
  const held = useRef<Pending>({});
  const hold = useCallback((next: Pending) => {
    held.current = next;
    setPending(next);
  }, []);
  const stored = sample ? undefined : storedIn(settings, ratio);
  const whole = pending[ratio] ?? tidy(stored ?? defaults);
  const places = narrowed(whole, cols);

  /** What the storage held for each ratio when this window last read or wrote it. */
  const seen = useRef<Partial<Record<RatioKey, string>>>({});
  const shown = useRef<RatioKey>();
  if (shown.current !== ratio) {
    shown.current = ratio;
    // a pending ratio keeps its entry: what another window stored meanwhile is still to be told apart
    if (!sample && !held.current[ratio]) seen.current[ratio] = textOf(storedIn(loadSettings(), ratio));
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
        const list = storedIn(theirs, one);
        if (textOf(list) === seen.current[one]) continue;
        seen.current[one] = textOf(list);
        delete left[one];
        if (one === ratio) other.current.onOther(tidy(list ?? other.current.defaults));
      }
      hold(left);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [hold, ratio, sample]);

  /** Writes `lists` over what is stored; those that cannot be written stay pending. */
  const write = useCallback(
    (lists: Pending) => {
      if (sample) {
        hold(lists);
        return sample.saves;
      }
      // from what is stored now, so the layout of another ratio stored by another window stays
      const own = loadSettings().own ?? {};
      const done = change({
        layout: 'board-shelf',
        own: { ...own, 'board-shelf': { ...own['board-shelf'], ...lists } },
      });
      if (done) {
        const now = loadSettings();
        for (const one of Object.keys(lists) as RatioKey[]) seen.current[one] = textOf(storedIn(now, one));
      }
      hold(done ? {} : lists);
      return done;
    },
    [change, hold, sample],
  );

  const restore = (next: Place[]) => write({ ...held.current, [ratio]: next });
  const save = (next: Place[]) => restore(carried(design, whole, places, next, cols));
  const flush = () => write(held.current);
  const unsaved = !sample && Object.keys(pending).length > 0;
  const onScreen = unsaved && pending[ratio] !== undefined;

  return { places, whole, unsaved, onScreen, save, restore, flush };
}

/** Whether the stored layout can be read at all. */
export const canReadLayout = readable;
