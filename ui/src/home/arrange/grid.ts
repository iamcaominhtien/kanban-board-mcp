/**
 * The moves of arranging on the grid of widgets, without a screen: every function takes the places and returns new
 * ones, or `null` when the move finds no room. No two places it returns share a square.
 */
import { keyOf, type Place, type WidgetSize } from '../layout';

/** The squares a shelf may use: rows are counted from the bottom. */
export interface Grid {
  cols: number;
  rows: number;
}

/** A move that found room. */
export interface Moved {
  places: Place[];
  /** The keys of the widgets that took the place the moved one left. */
  swapped: string[];
}

export type Direction = 'left' | 'right' | 'up' | 'down';

/** A size's width and height in squares. */
export const dims = (size: WidgetSize): [number, number] => {
  const [wide, tall] = size.split('x').map(Number);
  return [wide, tall];
};

/** Whether two places share a square. */
export function overlaps(a: Place, b: Place): boolean {
  const [aw, ah] = dims(a.size);
  const [bw, bh] = dims(b.size);
  return a.col < b.col + bw && b.col < a.col + aw && a.row < b.row + bh && b.row < a.row + ah;
}

/** Whether a place ends inside the grid. */
export function inside(grid: Grid, place: Place): boolean {
  const [wide, tall] = dims(place.size);
  return place.col >= 0 && place.row >= 0 && place.col + wide <= grid.cols && place.row + tall <= grid.rows;
}

const fitsAmong = (grid: Grid, taken: readonly Place[], place: Place): boolean =>
  inside(grid, place) && !taken.some((other) => overlaps(place, other));

/** The first free place for `widget`, row by row from the bottom left. */
export function freeSpot(grid: Grid, taken: readonly Place[], widget: Place): Place | null {
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const place = { ...widget, col, row };
      if (fitsAmong(grid, taken, place)) return place;
    }
  }
  return null;
}

/** The places without the widget `key`. */
export const without = (places: readonly Place[], key: string): Place[] => places.filter((p) => keyOf(p) !== key);

const found = (places: readonly Place[], key: string): Place | undefined => places.find((p) => keyOf(p) === key);

/** The same places in the same order, with those of `changed` in place of the ones with their key. */
function replaced(places: readonly Place[], changed: readonly Place[]): Place[] {
  const next = new Map(changed.map((p) => [keyOf(p), p]));
  const known = new Set(places.map(keyOf));
  return [...places.map((p) => next.get(keyOf(p)) ?? p), ...changed.filter((p) => !known.has(keyOf(p)))];
}

const same = (a: Place | undefined, b: Place): boolean => a?.col === b.col && a.row === b.row && a.size === b.size;

/**
 * What a change made on the shelf of a narrow window means for the whole list: what was taken off goes, what was moved,
 * sized or added stands where it was put, and the rest keeps the place it has in the whole list. What then lies under a
 * changed one moves to a free square, above the rows of the grid if need be, so that nothing is lost.
 * @param whole - The list as it is stored.
 * @param before - What the window showed of it.
 * @param after - What it shows now.
 */
export function merged(
  grid: Grid,
  whole: readonly Place[],
  before: readonly Place[],
  after: readonly Place[],
): Place[] {
  const was = new Map(before.map((p) => [keyOf(p), p]));
  const changed = after.filter((p) => !same(was.get(keyOf(p)), p));
  const gone = new Set(before.map(keyOf));
  after.forEach((p) => gone.delete(keyOf(p)));
  const next = replaced(
    whole.filter((p) => !gone.has(keyOf(p))),
    changed,
  );
  const fresh = new Set(changed.map(keyOf));
  const covered = next.filter((p) => !fresh.has(keyOf(p)) && changed.some((other) => overlaps(p, other)));
  const taken = next.filter((p) => !covered.includes(p));
  const tall = { cols: grid.cols, rows: grid.rows + next.length * 2 };
  for (const place of covered) taken.push(freeSpot(tall, taken, place) ?? place);
  return replaced(next, taken);
}

/** A new widget on the first free place. */
export function add(grid: Grid, places: readonly Place[], widget: Omit<Place, 'col' | 'row'>): Place[] | null {
  const spot = freeSpot(grid, places, { ...widget, col: 0, row: 0 });
  return spot && [...places, spot];
}

/**
 * Puts `mover` where it says and finds a place for what was there: the place it came from, else the first free one.
 * @param from - Where the mover stood; `null` for one that comes from the gallery.
 */
export function settle(grid: Grid, places: readonly Place[], mover: Place, from: Place | null): Moved | null {
  if (!inside(grid, mover)) return null;
  const others = without(places, keyOf(mover));
  const hit = others.filter((p) => overlaps(p, mover));
  const taken = [...others.filter((p) => !overlaps(p, mover)), mover];
  const swapped: string[] = [];
  const changed = [mover];
  for (const other of hit) {
    const back = from && { ...other, col: from.col, row: from.row };
    let spot = back && fitsAmong(grid, taken, back) ? back : null;
    if (spot) swapped.push(keyOf(other));
    spot ??= freeSpot(grid, taken, other);
    if (!spot) return null;
    taken.push(spot);
    changed.push(spot);
  }
  return { places: replaced(places, changed), swapped };
}

/** Where `a` and the one widget `b` in its way end up when they trade sides along the way `a` moves. */
function traded(a: Place, b: Place, way: Direction): [Place, Place] {
  const [aw, ah] = dims(a.size);
  const [bw, bh] = dims(b.size);
  if (way === 'right')
    return [
      { ...a, col: b.col + bw - aw },
      { ...b, col: a.col },
    ];
  if (way === 'left')
    return [
      { ...a, col: b.col },
      { ...b, col: a.col + aw - bw },
    ];
  if (way === 'up')
    return [
      { ...a, row: b.row + bh - ah },
      { ...b, row: a.row },
    ];
  return [
    { ...a, row: b.row },
    { ...b, row: a.row + ah - bh },
  ];
}

export const STEPS: Record<Direction, readonly [number, number]> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, 1],
  down: [0, -1],
};

/**
 * One square further, for the arrow keys. A single widget in the way trades sides with the moved one.
 * @returns `null` at the edge of the grid and when what is in the way finds no other place.
 */
export function nudge(grid: Grid, places: readonly Place[], key: string, way: Direction): Moved | null {
  const from = found(places, key);
  if (!from) return null;
  const [dc, dr] = STEPS[way];
  const target = { ...from, col: from.col + dc, row: from.row + dr };
  if (!inside(grid, target)) return null;
  const others = without(places, key);
  const hit = others.filter((p) => overlaps(p, target));
  if (hit.length === 1) {
    const [mover, other] = traded(from, hit[0], way);
    const rest = without(others, keyOf(other));
    if (fitsAmong(grid, rest, mover) && fitsAmong(grid, [...rest, mover], other)) {
      return { places: replaced(places, [mover, other]), swapped: [keyOf(other)] };
    }
  }
  return settle(grid, places, target, from);
}

/** A widget at another size: it keeps its bottom left corner, else takes the first free place. */
export function resize(grid: Grid, places: readonly Place[], key: string, size: WidgetSize): Place[] | null {
  const from = found(places, key);
  if (!from) return null;
  const next = { ...from, size };
  const others = without(places, key);
  const spot = fitsAmong(grid, others, next) ? next : freeSpot(grid, others, next);
  return spot && replaced(places, [spot]);
}

/** The next size in the widget's own order, the first one after the last. */
export function cycleSize(sizes: readonly WidgetSize[], size: WidgetSize): WidgetSize {
  return sizes[(sizes.indexOf(size) + 1) % sizes.length];
}

const area = (size: WidgetSize): number => dims(size)[0] * dims(size)[1];

/** The next larger (`by` 1) or smaller (`by` -1) size, `null` when there is none. */
export function stepSize(sizes: readonly WidgetSize[], size: WidgetSize, by: 1 | -1): WidgetSize | null {
  const ordered = [...sizes].sort((a, b) => area(a) - area(b));
  return ordered[ordered.indexOf(size) + by] ?? null;
}

/** What can be drawn of stored places: the first of each widget, and none on top of an earlier one. */
export function tidy(places: readonly Place[]): Place[] {
  const kept: Place[] = [];
  for (const place of places) {
    if (!kept.some((other) => keyOf(other) === keyOf(place) || overlaps(other, place))) kept.push(place);
  }
  return kept;
}

/** The squares nothing covers, in the first `rows` rows. */
export function freeSquares(cols: number, rows: number, places: readonly Place[]): [number, number][] {
  const squares: [number, number][] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const square: Place = { id: '', size: '1x1', col, row };
      if (!places.some((p) => overlaps(p, square))) squares.push([col, row]);
    }
  }
  return squares;
}

/** The rows the places use, from the bottom. */
export const rowsUsed = (places: readonly Place[]): number =>
  places.reduce((most, p) => Math.max(most, p.row + dims(p.size)[1]), 0);
