/** Where the parts of a call stand (`design/detail/cast.js`, `places`): CallTry at 1600×1000, moved with the window. */

export interface Room {
  width: number;
  height: number;
  /** Where the column heads stand. */
  head: number;
}

type Point = [number, number];

export interface Places {
  /** Narrower than this design can stand side by side: the parts are stacked. */
  upright: boolean;
  caller: Point;
  card: Point;
  /** How far above the bottom a tall card ends. */
  foot: number;
  row: Point;
  take: Point;
  /** The first line of an answer; the next ones stand `step` further. */
  line: Point;
  step: number;
  list: Point;
}

const UPRIGHT_UNDER = 1340;
/** From one who waits to the next. */
export const APART = 136;

/** Where each part of a call stands on a window of this size, in the pixels of the design box. */
export function placesOf({ width, height, head }: Room): Places {
  if (width < UPRIGHT_UNDER) {
    const row = Math.round((width - 4 * APART) / 2);
    return {
      upright: true,
      caller: [20, height - 1240],
      card: [Math.round((width - 620) / 2), height - 780],
      foot: 386,
      row: [row, height - 370],
      take: [row, height - 150],
      line: [Math.round((width - 560) / 2), head - 126],
      step: -68,
      list: [Math.round((width - 640) / 2), height - 1140],
    };
  }
  const dx = Math.round((width - 1600) / 2);
  const dy = height - 1000;
  return {
    upright: false,
    caller: [70 + dx, 330 + dy],
    card: [520 + dx, 420 + dy],
    foot: 210,
    row: [1172 + dx, 664 + dy],
    take: [520 + dx, 806 + dy],
    line: [520 + dx, 60],
    step: 68,
    list: [520 + dx, 300 + Math.max(dy, -200)],
  };
}
