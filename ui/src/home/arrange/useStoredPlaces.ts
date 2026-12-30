/**
 * The places of this window's ratio, as they are stored: the whole list of the ratio, of which a narrow window shows
 * part. A change is shown at once, also when it could not be stored: it is then pending until a write stores it. A
 * change another window stored is told apart from one of this window.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Place } from '../layout';
import { carried, narrowed } from '../places';
import {
  loadSettings,
  settingsStorage,
  SETTINGS_KEY,
  type HomeSettings,
  type Layout,
  type RatioKey,
} from '../settings';
import { tidy, type Grid } from './grid';

const storedIn = (settings: HomeSettings, layout: Layout, ratio: RatioKey): Place[] | undefined =>
  settings.own?.[layout]?.[ratio];

const textOf = (places: Place[] | undefined): string => JSON.stringify(places ?? null);

/** One list: a layout's places of one ratio. */
type ListKey = `${Layout} ${RatioKey}`;

const partsOf = (key: ListKey) => key.split(' ') as [Layout, RatioKey];

const listOf = (settings: HomeSettings, key: ListKey) => storedIn(settings, ...partsOf(key));

/** The lists that could not be stored: each is written back to its own layout and ratio. */
type Pending = Partial<Record<ListKey, Place[]>>;

const readable = (): boolean => {
  try {
    settingsStorage().getItem(SETTINGS_KEY);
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
  const key: ListKey = `${layout} ${ratio}`;
  const stored = sample ? undefined : listOf(settings, key);
  const whole = pending[key] ?? tidy(stored ?? defaults);
  const places = narrowed(whole, cols);

  /** What the storage held for each list when this window last read or wrote it. */
  const seen = useRef<Partial<Record<ListKey, string>>>({});
  const shown = useRef<ListKey>();
  if (shown.current !== key) {
    shown.current = key;
    // a pending list keeps its entry: what another window stored meanwhile is still to be told apart
    if (!sample && !held.current[key]) seen.current[key] = textOf(listOf(loadSettings(), key));
  }
  const other = useRef({ onOther, defaults });
  other.current = { onOther, defaults };

  useEffect(() => {
    if (sample) return undefined;
    const changed = (e: StorageEvent) => {
      if (e.key !== SETTINGS_KEY && e.key !== null) return;
      const theirs = loadSettings();
      const left = { ...held.current };
      for (const one of new Set([key, ...(Object.keys(left) as ListKey[])])) {
        const list = listOf(theirs, one);
        if (textOf(list) === seen.current[one]) continue;
        seen.current[one] = textOf(list);
        delete left[one];
        if (one === key) other.current.onOther(tidy(list ?? other.current.defaults));
      }
      hold(left);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [hold, key, sample]);

  /** Writes `lists` over what is stored; those that cannot be written stay pending. */
  const write = useCallback(
    (lists: Pending) => {
      if (sample) {
        hold(lists);
        return sample.saves;
      }
      // from what is stored now, so the list of another ratio stored by another window stays
      const own = { ...loadSettings().own };
      for (const one of Object.keys(lists) as ListKey[]) {
        const [which, at] = partsOf(one);
        own[which] = { ...own[which], [at]: lists[one] };
      }
      const done = change({ own });
      if (done) {
        const now = loadSettings();
        for (const one of Object.keys(lists) as ListKey[]) seen.current[one] = textOf(listOf(now, one));
      }
      hold(done ? {} : lists);
      return done;
    },
    [change, hold, sample],
  );

  const restore = (next: Place[]) => write({ ...held.current, [key]: next });
  const save = (next: Place[]) => restore(carried(design, whole, places, next, cols));
  const flush = () => write(held.current);
  const unsaved = !sample && Object.keys(pending).length > 0;
  const onScreen = unsaved && pending[key] !== undefined;

  const own = () => held.current[key] ?? listOf(loadSettings(), key) ?? null;

  const forget = () => {
    const left = { ...held.current };
    delete left[key];
    if (sample) {
      hold(left);
      return sample.saves;
    }
    const all = loadSettings().own ?? {};
    const ratios = { ...all[layout] };
    delete ratios[ratio];
    if (!change({ own: { ...all, [layout]: ratios } })) {
      // what could not be taken away stays on screen, as it will be after a reload
      change({ own: all });
      return false;
    }
    hold(left);
    seen.current[key] = textOf(undefined);
    return true;
  };

  return { places, whole, unsaved, onScreen, save, restore, flush, own, forget };
}

/** Whether the stored layout can be read at all. */
export const canReadLayout = readable;
