/**
 * The default layout, "Board and shelf": eleven places from the left, row 0 at the bottom, on each ratio
 * (`design/detail/desk.js`). A place whose widget is not built yet stays free.
 */
import { merged, type Grid } from './arrange/grid';
import { keyOf, type Place, type Ratio } from './layout';
import { widgetOf } from './widgets';

type Line = readonly [string, Place['size'], number, number];

const LEFT: Line[] = [
  ['your_turn', '2x2', 0, 0],
  ['checks', '2x1', 2, 1],
  ['ready_to_close', '2x1', 2, 0],
  ['waiting_on', '2x1', 4, 1],
  ['claude_usage', '2x1', 4, 0],
];

const SHELVES: Record<Ratio, Line[]> = {
  '16x10': [
    ...LEFT,
    ['review', '1x1', 6, 1],
    ['overdue', '1x1', 7, 1],
    ['tokens', '2x1', 6, 0],
    ['apps', '1x1', 8, 1],
    ['new_ticket', '1x1', 9, 1],
    ['open_board', '2x1', 8, 0],
  ],
  '16x9': [
    ...LEFT,
    ['next_up', '2x1', 6, 1],
    ['tokens', '2x1', 6, 0],
    ['review', '1x1', 8, 1],
    ['overdue', '1x1', 9, 1],
    ['context', '2x1', 8, 0],
    ['done_today', '1x1', 10, 1],
    ['new_ticket', '1x1', 11, 1],
    ['open_board', '1x1', 10, 0],
    ['apps', '1x1', 11, 0],
  ],
  '21x9': [
    ...LEFT,
    ['next_up', '2x1', 6, 1],
    ['tokens', '2x1', 6, 0],
    ['day_so_far', '4x1', 8, 0],
    ['people', '2x1', 8, 1],
    ['just_now', '2x1', 10, 1],
    ['review', '1x1', 12, 1],
    ['overdue', '1x1', 13, 1],
    ['context', '2x1', 12, 0],
    ['done_today', '1x1', 14, 1],
    ['new_ticket', '1x1', 15, 1],
    ['open_board', '1x1', 14, 0],
    ['apps', '1x1', 15, 0],
  ],
  '9x16': [
    ['your_turn', '2x2', 0, 1],
    ['checks', '2x1', 2, 2],
    ['waiting_on', '2x1', 4, 2],
    ['ready_to_close', '2x1', 2, 1],
    ['claude_usage', '2x1', 4, 1],
    ['tokens', '2x1', 0, 0],
    ['review', '1x1', 2, 0],
    ['overdue', '1x1', 3, 0],
    ['open_board', '2x1', 4, 0],
  ],
};

/**
 * The widgets Home cannot do without: where the window has too few squares for their place they move in from the
 * right. What stood there is not drawn.
 */
const KEPT = new Set(['new_ticket', 'open_board']);

/** What a window of `cols` squares shows of a list: the `KEPT` widgets moved in, and what they cover left out. */
export function narrowed(list: readonly Place[], cols: number): Place[] {
  const inward = (place: Place) => Math.min(place.col, cols - Number(place.size[0]));
  const kept = list.filter((place) => KEPT.has(place.id));
  // those that fit where they are keep their squares; the others move in around them
  const taken = kept.filter((place) => inward(place) === place.col);
  const moved = new Map<Place, Place>();
  for (const place of kept.filter((one) => inward(one) !== one.col)) {
    let col = inward(place);
    while (col > 0 && taken.some((other) => overlap({ ...place, col }, other))) col -= 1;
    moved.set(place, { ...place, col });
    taken.push({ ...place, col });
  }
  const covers = (place: Place) => [...moved.values()].some((other) => overlap(place, other));
  return list.map((place) => moved.get(place) ?? place).filter((place) => KEPT.has(place.id) || !covers(place));
}

/**
 * What a change made in a window of `cols` squares means for the whole list, so that the window then draws what the
 * change left: a `KEPT` widget that would be drawn elsewhere is stored where it was drawn.
 * @param design - The squares of the ratio's design.
 * @param whole - The list as it is stored.
 * @param before - What the window showed of it.
 * @param after - What it shows now.
 * @param cols - How many squares across the window has.
 */
export function carried(
  design: Grid,
  whole: readonly Place[],
  before: readonly Place[],
  after: readonly Place[],
  cols: number,
): Place[] {
  const pinned = new Set<string>();
  for (;;) {
    const from = before.filter((p) => !pinned.has(keyOf(p)));
    const next = merged(design, whole, from, after);
    const drawn = new Map(narrowed(next, cols).map((p) => [keyOf(p), p]));
    const slid = after.filter((p) => {
      const now = drawn.get(keyOf(p));
      return KEPT.has(p.id) && !pinned.has(keyOf(p)) && (now?.col !== p.col || now.row !== p.row);
    });
    if (!slid.length) return next;
    slid.forEach((p) => pinned.add(keyOf(p)));
  }
}

/** The places of a ratio, in a window of `cols` squares. */
export function defaultPlaces(ratio: Ratio, cols: number): Place[] {
  const places: Place[] = SHELVES[ratio].map(([id, size, col, row]) => ({ id, size, col, row }));
  return narrowed(places, cols);
}

/** Whether two places share a square. */
function overlap(a: Place, b: Place): boolean {
  const [aw, ah] = a.size.split('x').map(Number);
  const [bw, bh] = b.size.split('x').map(Number);
  return a.col < b.col + bw && b.col < a.col + aw && a.row < b.row + bh && b.row < a.row + ah;
}

/** The first free place for `size`, column by column from the left and from the bottom row up. */
function freePlace(taken: readonly Place[], id: string, size: Place['size'], cols: number, rows: number): Place | null {
  const [wide, tall] = size.split('x').map(Number);
  for (let col = 0; col + wide <= cols; col++) {
    for (let row = 0; row + tall <= rows; row++) {
      const place = { id, size, col, row };
      if (!taken.some((other) => overlap(place, other))) return place;
    }
  }
  return null;
}

/**
 * `?home=1&widgets=next_up:2x1,release:6x1` shows those widgets as a shelf of their own, for looking at them before the
 * gallery can place them. Nothing is stored; what finds no room in the window is left out.
 * @param query - The address's query, with or without `?`.
 * @param cols - How many columns the window has.
 * @param rows - How many rows the shelf may have.
 * @returns `null` when the address asks for no widgets.
 */
export function placesAsked(query: string, cols: number, rows: number): Place[] | null {
  const asked = new URLSearchParams(query).get('widgets');
  if (!asked) return null;
  const places: Place[] = [];
  for (const entry of asked.split(',')) {
    const [id, size] = entry.split(':');
    const widget = widgetOf(id);
    // one the registry does not draw would leave a hole, and a second of the same would clash with the first
    if (places.some((other) => other.id === id)) continue;
    const known = widget?.sizes.find((s) => s === size);
    const place = known && freePlace(places, id, known, cols, rows);
    if (place) places.push(place);
  }
  return places;
}
