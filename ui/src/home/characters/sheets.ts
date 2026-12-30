/** The sheets, loaded when first needed and kept decoded, at most `KEPT` of them. */
import { useEffect, useRef, useState } from 'react';
import type { Answers } from './answers';
import type { CastState, Sheet } from './cast';
import { compose } from './compose';
import { boxOf } from '../layout';
import { sizes } from '../useSized';

const FILES = import.meta.glob<string>('../assets/characters/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

const file = (sheet: Sheet, state: CastState, what: 'art' | 'mask') =>
  FILES[`../assets/characters/${sheet}_${state}_${what}.webp`];

/**
 * How many finished sheets stay: one that nobody shows is freed first, the longest unused one before the others. More
 * stay only while more are on screen.
 */
export const KEPT = 24;

/** The largest a character is drawn, in board pixels (`RestingTeams`); a face shows less of a frame no larger. */
const LARGEST = 166;
/** The height of a frame in the files. */
const FRAME = 320;

/**
 * The tallest a frame is drawn on this screen, in its own pixels: behind the icons the sheets are made that small.
 * `undefined` where they keep the size of their files.
 */
export function frameHeight(largest: number = LARGEST): number | undefined {
  if (!sizes()) return undefined;
  const zoom = window.electronAPI?.getZoomFactor?.() ?? 1;
  const board = boxOf(window.innerWidth, window.innerHeight, zoom).zoom;
  return Math.min(FRAME, Math.ceil(largest * board * (window.devicePixelRatio || 1)));
}

interface Entry {
  url: Promise<string>;
  users: number;
}

const kept = new Map<string, Entry>();

function drop(key: string, entry: Entry) {
  kept.delete(key);
  entry.url.then((url) => URL.revokeObjectURL(url)).catch(() => undefined);
}

function trim() {
  for (const [key, entry] of kept) {
    if (kept.size <= KEPT) return;
    if (entry.users === 0) drop(key, entry);
  }
}

/** For the page of states: no sheet arrives (`hang`) or none can be loaded (`fail`). */
let blocked: 'hang' | 'fail' | null = null;

/** Makes sheets hang or fail; `null` lets them load again. */
export function blockSheets(how: typeof blocked) {
  blocked = how;
}

function drawn(sheet: Sheet, state: CastState, color: string, frame?: number): Promise<string> {
  if (blocked === 'hang') return new Promise(() => undefined);
  if (blocked === 'fail') return Promise.reject(new Error('blocked'));
  const art = file(sheet, state, 'art');
  const mask = file(sheet, state, 'mask');
  return frame ? compose(art, mask, color, frame) : compose(art, mask, color);
}

function take(
  sheet: Sheet,
  state: CastState,
  color: string,
  frame: number | undefined,
  letGo: boolean,
): [Entry, () => void] {
  const key = `${sheet}_${state}_${color}_${frame ?? FRAME}`;
  let entry = kept.get(key);
  if (entry) kept.delete(key);
  else entry = { url: drawn(sheet, state, color, frame), users: 0 };
  // the last used one is last in the map
  kept.set(key, entry);
  entry.users += 1;
  const held = entry;
  // a failure is not kept: the next reading tries again
  held.url.catch(() => kept.get(key) === held && kept.delete(key));
  trim();
  return [held, () => release(key, held, letGo)];
}

function release(key: string, entry: Entry, letGo: boolean) {
  entry.users -= 1;
  if (letGo && entry.users === 0 && kept.get(key) === entry) drop(key, entry);
  trim();
}

/** For tests: how many sheets are kept. */
export const keptSheets = (): number => kept.size;

/** Forgets every sheet. */
export function forgetSheets() {
  for (const [key, entry] of kept) drop(key, entry);
}

export interface Loaded {
  /** The finished sheet; `null` while the first one loads or when it failed. */
  url: string | null;
  failed: boolean;
  /** What `url` shows: the last sheet stays while another loads. */
  state: CastState;
  /** Which picture `url` is: it changes with the role, the state and the colour, not with the size it is made at. */
  of: string;
}

/**
 * The sheet of a role and state in a team's colour.
 * @param wanted - `false` draws nothing and loads nothing.
 * @param reading - Changes with each new answer of the board: a sheet that failed is tried again then, and at each
 *   answer `answers` tells of.
 * @param largest - Set for a character drawn larger than the others: its side in board pixels. Such a sheet is not kept
 *   once nothing shows it.
 */
export function useSheet(
  sheet: Sheet,
  state: CastState,
  color: string,
  wanted: boolean,
  reading: string,
  answers?: Answers,
  largest?: number,
): Loaded {
  const frame = frameHeight(largest);
  const letGo = largest !== undefined;
  const key = `${sheet}_${state}_${color}`;
  const [found, setFound] = useState<Loaded & { key: string }>({ key, of: key, url: null, failed: false, state });
  const [seen, setSeen] = useState(reading);
  const [again, setAgain] = useState(0);
  if (seen !== reading) {
    setSeen(reading);
    if (found.failed) setAgain(again + 1);
  }
  const { failed } = found;
  useEffect(() => (failed ? answers?.subscribe(() => setAgain((n) => n + 1)) : undefined), [failed, answers]);
  // lets go of the sheet that is shown, which is held until the next one is there
  const shown = useRef<() => void>();
  useEffect(
    () => () => {
      shown.current?.();
      shown.current = undefined;
    },
    [],
  );
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    let handedOn = false;
    const [entry, done] = take(sheet, state, color, frame, letGo);
    const show = (url: string | null) => {
      if (!live) return;
      handedOn = true;
      shown.current?.();
      shown.current = done;
      setFound({ key, of: key, url, failed: url === null, state });
    };
    entry.url.then(show, () => show(null));
    return () => {
      live = false;
      if (!handedOn) done();
    };
  }, [sheet, state, color, key, wanted, again, frame, letGo]);
  if (found.key === key || found.url) return found;
  return { url: null, failed: false, state, of: key };
}
