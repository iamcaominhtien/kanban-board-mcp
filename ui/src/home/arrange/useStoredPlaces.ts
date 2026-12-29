/**
 * The places of this window's ratio, as they are stored: the whole list of the ratio, of which a narrow window shows
 * part. A change is shown at once, also when it could not be stored, and a change another window stored is told apart
 * from one of this window.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Place } from '../layout';
import { narrowed } from '../places';
import { loadSettings, SETTINGS_KEY, type HomeSettings, type RatioKey } from '../settings';
import { merged, tidy, type Grid } from './grid';

const storedIn = (settings: HomeSettings, ratio: RatioKey): Place[] | undefined =>
  settings.own?.['board-shelf']?.[ratio];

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
  /** What is shown could not be stored: it is gone when Home closes. */
  unsaved: boolean;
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
  // what could not be stored, and what a page of states shows instead of the storage
  const [kept, setKept] = useState<{ ratio: RatioKey; places: Place[] } | null>(null);
  const stored = sample ? undefined : storedIn(settings, ratio);
  const whole = kept?.ratio === ratio ? kept.places : tidy(stored ?? defaults);
  const places = narrowed(whole, cols);

  /** What this window last saw in the storage for the ratio. */
  const seen = useRef({ ratio, text: '' });
  if (seen.current.ratio !== ratio || seen.current.text === '') {
    seen.current = { ratio, text: JSON.stringify(stored ?? null) };
  }
  const other = useRef({ onOther, defaults });
  other.current = { onOther, defaults };

  useEffect(() => {
    if (sample) return undefined;
    const changed = (e: StorageEvent) => {
      if (e.key !== SETTINGS_KEY && e.key !== null) return;
      const theirs = storedIn(loadSettings(), ratio);
      const text = JSON.stringify(theirs ?? null);
      if (text === seen.current.text) return;
      seen.current = { ratio, text };
      setKept(null);
      other.current.onOther(tidy(theirs ?? other.current.defaults));
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [ratio, sample]);

  const restore = useCallback(
    (next: Place[]) => {
      if (sample) {
        setKept({ ratio, places: next });
        return sample.saves;
      }
      // from what is stored now, so the layout of another ratio stored by another window stays
      const own = loadSettings().own ?? {};
      seen.current = { ratio, text: JSON.stringify(next) };
      const done = change({
        layout: 'board-shelf',
        own: { ...own, 'board-shelf': { ...own['board-shelf'], [ratio]: next } },
      });
      setKept(done ? null : { ratio, places: next });
      return done;
    },
    [change, ratio, sample],
  );

  const save = (next: Place[]) => restore(merged(design, whole, places, next));

  return { places, whole, unsaved: !sample && kept?.ratio === ratio, save, restore };
}

/** Whether the stored layout can be read at all. */
export const canReadLayout = readable;
