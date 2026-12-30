/**
 * The six ready layouts: where their widgets stand on each screen ratio (`design/detail/layouts.html`, `LAYS`), and
 * what each does with the board. Every layout keeps the person's own changes for each ratio.
 */
import { listed } from '../widgets/cardsOf';
import { designCols, freeRows, keyOf, mostRows, PITCH, rowsAsked, type Box, type Place, type Ratio } from '../layout';
import { defaultPlaces, narrowed } from '../places';
import type { Layout } from '../settings';
import type { HomeSnapshot } from '../types';

export interface LayoutKind {
  name: string;
  /** What the menu says under the name. */
  sub: string;
  /** Whether the columns of the board are drawn. */
  board: boolean;
}

export const KINDS: Record<Layout, LayoutKind> = {
  'board-shelf': { name: 'Board and shelf', sub: 'Everything at once', board: true },
  board: { name: 'Board', sub: 'While teams work', board: true },
  shelf: { name: 'Shelf', sub: 'Picture first', board: false },
  turn: { name: 'Your turn', sub: 'Morning, or back from a break', board: false },
  side: { name: 'Side', sub: 'Windows in the middle', board: false },
  picture: { name: 'Picture', sub: 'Rest, or sharing the screen', board: false },
};

type Line = readonly [string, Place['size'], number, number];

/** The layouts other than "Board and shelf", as the design places them on ten squares; row 0 at the bottom. */
const PLACED: Record<Exclude<Layout, 'board-shelf'>, Line[]> = {
  board: [
    ['your_turn', '3x1', 0, 0],
    ['overdue', '1x1', 3, 0],
    ['claude_usage', '2x1', 4, 0],
    ['tokens', '2x1', 6, 0],
    ['apps', '1x1', 8, 0],
    ['new_ticket', '1x1', 9, 0],
  ],
  shelf: [
    ['your_turn', '2x2', 0, 0],
    ['ticket', '2x1', 2, 1],
    ['ticket', '2x1', 2, 0],
    ['ticket', '2x1', 4, 1],
    ['claude_usage', '2x1', 4, 0],
    ['review', '1x1', 6, 1],
    ['overdue', '1x1', 7, 1],
    ['tokens', '2x1', 6, 0],
    ['apps', '1x1', 8, 1],
    ['new_ticket', '1x1', 9, 1],
    ['open_board', '2x1', 8, 0],
  ],
  turn: [
    ['your_turn', '2x2', 0, 0],
    ['review', '2x1', 2, 1],
    ['checks', '2x1', 4, 1],
    ['waiting_on', '2x1', 6, 1],
    ['next_up', '2x1', 8, 1],
    ['ready_to_close', '2x1', 2, 0],
    ['away', '2x1', 4, 0],
    ['day_so_far', '4x1', 6, 0],
  ],
  side: [
    ['ticket', '2x1', 0, 4],
    ['ticket', '2x1', 0, 3],
    ['ticket', '2x1', 0, 2],
    ['your_turn', '2x2', 0, 0],
    ['review', '1x1', 2, 4],
    ['overdue', '1x1', 2, 3],
    ['claude_usage', '1x1', 2, 2],
    ['apps', '1x1', 2, 1],
    ['new_ticket', '1x1', 2, 0],
  ],
  picture: [
    ['your_turn', '1x1', 0, 0],
    ['review', '1x1', 1, 0],
    ['claude_usage', '1x1', 2, 0],
  ],
};

/** The tickets the Ticket widgets of a layout show: those a team or an outside AI is at first. */
function ticketKeys(snapshot: HomeSnapshot | null): string[] {
  const all = listed(snapshot, 'in-progress', 'review');
  const worked = all.filter(({ ticket }) => ticket.worker);
  return [...worked, ...all.filter(({ ticket }) => !ticket.worker)].map(({ card }) => card.key);
}

/** Gives each Ticket its ticket; one there is no ticket for is left out, but never the first. */
function withTickets(places: Place[], snapshot: HomeSnapshot | null): Place[] {
  const keys = ticketKeys(snapshot);
  let n = 0;
  return places.flatMap((place) => {
    if (place.id !== 'ticket') return [place];
    const ticket = keys[n];
    n += 1;
    if (ticket) return [{ ...place, ticket }];
    return n === 1 ? [place] : [];
  });
}

/** The same widgets in the same order on an upright screen: each on the first free square, from the top row down. */
function upright(lines: Line[]): Line[] {
  const cols = designCols('9x16');
  const rows = 4;
  const taken = new Set<string>();
  const placed: Line[] = [];
  for (const [id, size] of lines) {
    const [wide, tall] = size.split('x').map(Number);
    const squaresAt = (col: number, row: number) =>
      Array.from({ length: wide * tall }, (_, i) => `${col + (i % wide)},${row + Math.floor(i / wide)}`);
    const spots = Array.from({ length: rows * cols }, (_, i) => [i % cols, rows - 1 - Math.floor(i / cols)]);
    const free = spots.find(
      ([col, row]) => col + wide <= cols && row + tall <= rows && squaresAt(col, row).every((s) => !taken.has(s)),
    );
    if (!free) continue;
    squaresAt(free[0], free[1]).forEach((s) => taken.add(s));
    placed.push([id, size, free[0], free[1]]);
  }
  // they stand on the floor of the screen
  const lowest = Math.min(...placed.map((line) => line[3]));
  return placed.map(([id, size, col, row]) => [id, size, col, row - lowest]);
}

/**
 * The default places of a layout.
 * @param cols - How many squares across the window has.
 * @param snapshot - Names the tickets the Ticket widgets show.
 */
export function placesOf(layout: Layout, ratio: Ratio, cols: number, snapshot: HomeSnapshot | null): Place[] {
  if (layout === 'board-shelf') return defaultPlaces(ratio, cols);
  const lines = ratio === '9x16' ? upright(PLACED[layout]) : PLACED[layout];
  const places = lines.map(([id, size, col, row]) => ({ id, size, col, row }));
  return narrowed(withTickets(places, snapshot), cols);
}

/**
 * The window's design box as a layout uses it: without a board the widgets may stand higher, and the board of
 * "Board" stands a row lower while its widgets fill one row only.
 * @param places - What the layout shows.
 */
export function boxFor(box: Box, layout: Layout, places: readonly Place[]): Box {
  if (!KINDS[layout].board) return { ...box, free: freeRows(box) };
  if (layout !== 'board') return box;
  const usual = box.ratio === '9x16' ? 3 : 2;
  const low = { ...box, least: 1, usual: box.head };
  const rows = Math.min(mostRows(low), rowsAsked(low, places));
  return { ...low, head: box.head + Math.max(0, usual - rows) * PITCH };
}

/** Whether two lists say the same: nothing to reset then. */
export const samePlaces = (a: readonly Place[], b: readonly Place[]): boolean => {
  const words = (list: readonly Place[]) =>
    list
      .map((p) => `${keyOf(p)} ${p.size} ${p.col} ${p.row}`)
      .sort((x, y) => x.localeCompare(y))
      .join('|');
  return words(a) === words(b);
};
