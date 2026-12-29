/**
 * The default layout, "Board and shelf": eleven places from the left, row 0 at the bottom, on each ratio
 * (`design/detail/desk.js`). A place whose widget is not built yet stays free.
 */
import type { Place, Ratio } from './layout';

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
    ['day_so_far', '2x1', 8, 0],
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

/** The places of a ratio, in a window of `cols` squares. */
export function defaultPlaces(ratio: Ratio, cols: number): Place[] {
  const places: Place[] = SHELVES[ratio].map(([id, size, col, row]) => ({
    id,
    size,
    col: KEPT.has(id) ? Math.min(col, cols - Number(size[0])) : col,
    row,
  }));
  const kept = places.filter((place) => KEPT.has(place.id));
  return places.filter((place) => KEPT.has(place.id) || !kept.some((other) => overlap(place, other)));
}

/** Whether two places share a square. */
function overlap(a: Place, b: Place): boolean {
  const [aw, ah] = a.size.split('x').map(Number);
  const [bw, bh] = b.size.split('x').map(Number);
  return a.col < b.col + bw && b.col < a.col + aw && a.row < b.row + bh && b.row < a.row + ah;
}
