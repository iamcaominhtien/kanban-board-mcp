/**
 * Where everything stands on Home, in board pixels. Home is drawn at the design size of the nearest ratio and scaled
 * as one piece (`design/detail/desk.js`), so every number here is one of the design.
 */
import type { HomeColumn, Status } from './types';

export const CELL = 140;
export const GAP = 14;
export const PITCH = CELL + GAP;
/** The height of a half card. */
export const HALF = 63;
/** A half card and the gap under it. */
export const STEP = HALF + GAP;
/** From one column to the next. */
export const COLUMN_PITCH = 308;
/** From a column head to its first card. */
export const HEAD_TO_CARDS = 77;
/** From one band of columns to the next on an upright screen. */
export const BAND = 462;
/** The space under the shelf. */
const BOTTOM = 86;

export type Ratio = '16x10' | '16x9' | '21x9' | '9x16';

/** The design width, height and number of squares across of each ratio. */
const RATIOS: Record<Ratio, readonly [number, number, number]> = {
  '16x10': [1600, 1000, 10],
  '16x9': [1920, 1080, 12],
  '21x9': [2560, 1080, 16],
  '9x16': [1080, 1920, 6],
};

/** How many squares across the design of a ratio has. */
export const designCols = (ratio: Ratio): number => RATIOS[ratio][2];

/** The design box of one window. */
export interface Box {
  ratio: Ratio;
  /** Squares across. */
  cols: number;
  /** The box in board pixels. */
  width: number;
  height: number;
  /** What one board pixel is on screen: the CSS `zoom` of the box. */
  zoom: number;
  /** Where the grid starts and ends. */
  left: number;
  right: number;
  /** Where the column heads stand. */
  head: number;
  /** Set for a layout without a board: the widgets may stand in this many rows. */
  free?: number;
  /** The fewest rows the shelf has, when the layout wants another number than usual. */
  least?: number;
  /** Where the column heads stand with the usual shelf, when the layout moved them down. */
  usual?: number;
}

function ratioOf(r: number): Ratio {
  if (r > 2) return '21x9';
  if (r > 1.7) return '16x9';
  return r >= 1 ? '16x10' : '9x16';
}

/**
 * The design box for a window.
 * @param innerWidth - The window's width in CSS pixels.
 * @param innerHeight - The window's height in CSS pixels.
 * @param textZoom - The text zoom of the app; it grows the whole of Home. The window's CSS pixels already hold it, so
 *   the scale is chosen as for the window without it.
 */
export function boxOf(innerWidth: number, innerHeight: number, textZoom = 1): Box {
  const ratio = ratioOf(innerWidth / innerHeight);
  const [designWidth, designHeight, cols] = RATIOS[ratio];
  const fitted = Math.min((innerWidth * textZoom) / designWidth, (innerHeight * textZoom) / designHeight);
  const scale = Math.min(1.6, Math.max(0.8, fitted));
  const width = Math.round(innerWidth / scale);
  const height = Math.round(innerHeight / scale);
  // a narrow box holds fewer squares, never a cut one
  const fit = Math.min(cols, Math.max(6, Math.floor((width - 2 * 37 + GAP) / PITCH)));
  const left = Math.round((width - (fit * PITCH - GAP)) / 2);
  // the board keeps room for five half cards over two rows of widgets; an upright screen has two bands of columns
  const under = ratio === '9x16' ? 6 * PITCH - GAP + BAND : 5 * PITCH - GAP;
  const head = Math.max(158, height - BOTTOM - under);
  return { ratio, cols: fit, width, height, zoom: scale, left, right: left + fit * PITCH - GAP, head };
}

/** A widget's size in squares. */
export type WidgetSize = '1x1' | '2x1' | '3x1' | '2x2' | '4x1' | '6x1' | '6x2';

/** A widget's place on the shelf: its column, and its row counted from the bottom. */
export interface Place {
  id: string;
  size: WidgetSize;
  col: number;
  row: number;
  /** The key of the ticket, for a Ticket widget that was asked for one. */
  ticket?: string;
  /** The status of the column, for a One column widget that was asked for one. */
  column?: string;
  /** The name of that column, as the board called it. */
  columnName?: string;
  /** A Ticket of a ready layout that picks its ticket itself: the how-manieth of them it is, from 0. */
  auto?: number;
}

/** What tells two places apart: Ticket and One column may stand more than once, with another ticket or column. */
export const keyOf = (place: Pick<Place, 'id' | 'ticket' | 'column' | 'auto'>): string => {
  if (place.auto !== undefined) return `${place.id}#${place.auto}`;
  const about = place.ticket ?? place.column;
  return about === undefined ? place.id : `${place.id}:${about}`;
};

const squares = (size: WidgetSize): [number, number] => {
  const [a, b] = size.split('x').map(Number);
  return [a, b];
};

/** The rows of widgets that leave a column room for two half cards: a low window drops the upper ones. */
export function shelfRows(box: Box, asked: number): number {
  if (box.free !== undefined) return Math.min(asked, box.free);
  const head = box.usual ?? box.head;
  let rows = asked;
  while (rows > 0 && head + HEAD_TO_CARDS + 2 * STEP > box.height - BOTTOM - rows * PITCH + GAP) rows -= 1;
  return rows;
}

/** The most rows widgets may stand in: 3, 4 on an upright screen, more without a board. */
export const mostRows = (box: Box): number => box.free ?? (box.ratio === '9x16' ? 4 : 3);

/** The rows of widgets a board-less screen holds under the header. */
export const freeRows = (box: Box): number => Math.floor((box.height - BOTTOM - 90 + GAP) / PITCH);

/** The rows the shelf wants: two, three on an upright screen, more when a widget is put higher. */
export function rowsAsked(box: Box, places: readonly Place[]): number {
  const upright = box.ratio === '9x16';
  const used = places.map((p) => p.row + squares(p.size)[1]);
  return Math.min(mostRows(box), Math.max(box.least ?? (upright ? 3 : 2), ...used));
}

/** Whether a place ends inside the columns and rows this window has: what does not fit is not drawn. */
export function fits(box: Box, place: Place): boolean {
  const [wide, tall] = squares(place.size);
  return place.col + wide <= box.cols && place.row + tall <= shelfRows(box, mostRows(box));
}

/** The left top corner of a place. */
export function slot(box: Box, place: Place): [number, number] {
  const tall = squares(place.size)[1];
  return [box.left + place.col * PITCH, box.height - BOTTOM - CELL - (place.row + tall - 1) * PITCH];
}

/** The statuses a narrow window keeps, the first ones longest. */
const KEEP: Status[] = ['in-progress', 'review', 'todo', 'testing', 'done', 'backlog'];

/** The columns this window shows: Backlog too from 12 squares, fewer than five when they would be cut. */
export function shownColumns(box: Box, columns: readonly HomeColumn[]): HomeColumn[] {
  const list = columns.filter((c) => c.status !== 'backlog' || box.cols >= 12);
  const room = box.ratio === '9x16' ? 6 : Math.floor(box.cols / 2);
  if (list.length <= room) return list;
  const kept = new Set(KEEP.filter((s) => list.some((c) => c.status === s)).slice(0, room));
  return list.filter((c) => kept.has(c.status));
}

/** Where column `index` stands. */
export function columnAt(box: Box, index: number): { x: number; head: number; cards: number } {
  const perBand = box.ratio === '9x16' ? 3 : 6;
  const band = Math.floor(index / perBand);
  const head = box.head + band * BAND;
  return { x: box.left + (index % perBand) * COLUMN_PITCH, head, cards: head + HEAD_TO_CARDS };
}

/** Where the cards of column `index` have to stop, for a shelf of `rows` rows. */
export function floorOf(box: Box, index: number, rows: number): number {
  if (box.ratio === '9x16' && index < 3) return box.head + BAND;
  return box.height - BOTTOM - rows * PITCH + GAP - (rows ? 0 : PITCH);
}
