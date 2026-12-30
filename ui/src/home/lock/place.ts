/** Where the rows of the lock screen stand: centred, and onto rows above when the window is narrow. */
import type { Box } from '../layout';

const GAP = 14;
const ROW = 140;

export interface Spot {
  x: number;
  y: number;
}

/** The left top corner of each of `widths`, the lowest row at `y`. */
export function placeRow(box: Box, widths: readonly number[], y: number): Spot[] {
  const rows: number[][] = [[]];
  let used = 0;
  for (const width of widths) {
    if (used && used + GAP + width > box.width - 32) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push(width);
    used += (used ? GAP : 0) + width;
  }
  return rows.flatMap((row, i) => {
    const across = row.reduce((sum, w) => sum + w, 0) + GAP * (row.length - 1);
    let x = Math.round((box.width - across) / 2);
    const top = y - (rows.length - 1 - i) * (ROW + GAP);
    return row.map((width) => {
      const at = { x, y: top };
      x += width + GAP;
      return at;
    });
  });
}

/** How many rows those widths take. */
export const rowsOf = (box: Box, widths: readonly number[]): number =>
  new Set(placeRow(box, widths, 0).map((at) => at.y)).size;
