import type { ReactNode } from 'react';

/** What a big drawing says: "Your turn", work going on, or what Claude can do. */
export type Big = 'warm' | 'work' | 'help';

/** What a day of the token week is: the highest, today, or another. */
export type Day = 'highest' | 'today' | 'plain';

/**
 * The drawings of one painting (`design/home/build/boards/themes.py`), in the places where The Starry Night draws
 * its star, its moon, its cypress and its house. Each is in the pixels of the widget's art.
 */
export interface Drawings {
  /** The large mark around (`x`, `y`), about `r` in radius. */
  big: (x: number, y: number, r: number, kind: Big) => ReactNode;
  small: (x: number, y: number, r: number) => ReactNode;
  /** The mark at the tip of a ticket's line; `waits` when it waits for the person. */
  tip: (x: number, y: number, waits: boolean) => ReactNode;
  /** The 5 hours: `used` is 0 to 1, `r` the radius of the disc. */
  usage: (x: number, y: number, r: number, used: number) => ReactNode;
  /** A day of the week, `w` wide from `x`, standing on `base`, `h` tall. */
  day: (x: number, base: number, w: number, h: number, day: Day) => ReactNode;
  /** A house of a pull request in a box 64 wide and 68 tall: `lit` its window, `roof`, and the mark on it. */
  check: (lit: string, roof: string, mark: ReactNode) => ReactNode;
}
