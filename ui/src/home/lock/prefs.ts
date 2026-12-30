/** What the person chose for the lock screen; kept with Home's settings on this computer. */
import type { WidgetSize } from '../layout';

export type LockShow = 'board' | 'numbers' | 'picture';
export type LockTitles = 'shown' | 'hidden';

export interface LockPick {
  id: string;
  size: WidgetSize;
}

export interface LockPrefs {
  show?: LockShow;
  titles?: LockTitles;
  /** The widgets under the board in the order they were turned on; missing until one was turned on or off. */
  widgets?: LockPick[];
}

export const MOST_WIDGETS = 6;
export const MOST_SQUARES = 10;

const pick = (name: string, id: string, size: WidgetSize) => ({ name, id, size });

/** The widgets that can stand on the lock screen, in the order the settings show them (`LkEdit`). */
export const PICKS = [
  pick('At work', 'at_work', '2x1'),
  pick('To answer', 'your_turn', '1x1'),
  pick('To review', 'review', '1x1'),
  pick('Overdue', 'overdue', '1x1'),
  pick('Done today', 'done_today', '1x1'),
  pick('Claude usage', 'claude_usage', '1x1'),
  pick('Claude usage', 'claude_usage', '2x1'),
  pick('Checks', 'checks', '2x1'),
  pick('Tokens this week', 'tokens', '2x1'),
  pick('Context used', 'context', '2x1'),
  pick('While you were away', 'away', '2x1'),
  pick('Day so far', 'day_so_far', '4x1'),
];

/** The five of `LkNames`. */
const FIRST: LockPick[] = [
  { id: 'your_turn', size: '1x1' },
  { id: 'review', size: '1x1' },
  { id: 'overdue', size: '1x1' },
  { id: 'claude_usage', size: '2x1' },
  { id: 'done_today', size: '1x1' },
];

/** The counts of the look Numbers, in the order `LkNums` draws them; it takes no pick. */
export const NUMBER_WIDGETS: LockPick[] = [
  { id: 'at_work', size: '2x1' },
  { id: 'your_turn', size: '1x1' },
  { id: 'review', size: '1x1' },
  { id: 'overdue', size: '1x1' },
  { id: 'done_today', size: '1x1' },
  { id: 'claude_usage', size: '1x1' },
];

/** From this design width on, a new install shows "Day so far" too, as `Lk219` draws it. */
const ROOMY = 1900;

/** Whether two picks are the same widget at the same size. */
export const sameWidget = (a: LockPick, b: LockPick): boolean => a.id === b.id && a.size === b.size;

/** What tells two picks apart: Claude usage stands in two sizes. */
export const keyOfPick = (p: LockPick): string => `${p.id}:${p.size}`;

/** Returns the squares of the row the picks take together. */
export const squaresOf = (picks: readonly LockPick[]): number =>
  picks.reduce((sum, p) => sum + Number(p.size.split('x')[0]) * Number(p.size.split('x')[1]), 0);

/** Returns the widgets under the board on a screen `width` design pixels wide: those chosen, else the usual ones. */
export function widgetsOf(prefs: LockPrefs | undefined, width: number): LockPick[] {
  if (prefs?.widgets) return prefs.widgets;
  if (width < ROOMY) return FIRST;
  return [...FIRST.slice(0, 4), { id: 'day_so_far', size: '4x1' }, FIRST[4]];
}

/** Whether `add` still fits beside `picks`. */
export const hasRoom = (picks: readonly LockPick[], add: LockPick): boolean =>
  picks.length < MOST_WIDGETS && squaresOf([...picks, add]) <= MOST_SQUARES;

const isKnown = (value: unknown): value is LockPick =>
  PICKS.some((p) => p.id === (value as LockPick | null)?.id && p.size === (value as LockPick).size);

/** The stored choice, without what this version does not know and without what does not fit. */
export function readLock(stored: LockPrefs | undefined): LockPrefs & { show: LockShow; titles: LockTitles } {
  const show = stored?.show === 'numbers' || stored?.show === 'picture' ? stored.show : 'board';
  // anything but a clear "shown" or nothing at all hides: a title must never show by a mistake
  const titles = stored?.titles === undefined || stored.titles === 'shown' ? 'shown' : 'hidden';
  if (!Array.isArray(stored?.widgets)) return { show, titles };
  const widgets = stored.widgets
    .filter(isKnown)
    .reduce<LockPick[]>(
      (kept, p) => (hasRoom(kept, p) && !kept.some((k) => sameWidget(k, p)) ? [...kept, p] : kept),
      [],
    );
  return { show, titles, widgets };
}
