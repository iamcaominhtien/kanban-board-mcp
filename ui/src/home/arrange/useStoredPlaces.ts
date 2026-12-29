/**
 * The places of this window's ratio, as they are stored. A change is shown at once, also when it could not be stored,
 * and a change another window stored is told apart from one of this window.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Place } from '../layout';
import { loadSettings, SETTINGS_KEY, type HomeSettings, type RatioKey } from '../settings';
import { tidy } from './grid';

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
  places: Place[];
  /** Stores the places and shows them; `false` when they could not be stored. */
  save: (places: Place[]) => boolean;
}

export interface StoreOptions {
  settings: HomeSettings;
  change: (part: Partial<HomeSettings>) => boolean;
  ratio: RatioKey;
  defaults: Place[];
  /** Another window stored other places for this ratio. */
  onOther: (places: Place[]) => void;
  /** Set for a page of design states: nothing is read or stored, and saving answers this. */
  sample?: { saves: boolean };
}

/** The places of one ratio and how they are stored. */
export function useStoredPlaces({ settings, change, ratio, defaults, onOther, sample }: StoreOptions): Store {
  // what could not be stored, and what a page of states shows instead of the storage
  const [kept, setKept] = useState<{ ratio: RatioKey; places: Place[] } | null>(null);
  const stored = sample ? undefined : storedIn(settings, ratio);
  const places = kept?.ratio === ratio ? kept.places : tidy(stored ?? defaults);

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

  const save = useCallback(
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

  return { places, save };
}

/** Whether the stored layout can be read at all. */
export const canReadLayout = readable;
