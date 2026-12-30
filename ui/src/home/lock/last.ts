/** The last answer of the board the lock page read: a saved picture uses it when the board cannot be reached. */
import type { HomeSnapshot } from '../types';

let last: { data: HomeSnapshot; at: number } | null = null;

/** Keeps the latest reading in memory, for a picture asked for while the server cannot be reached. */
export const keepReading = (data: HomeSnapshot, at: number): void => {
  last = { data, at };
};

/** Returns the reading kept last; `null` before any. */
export const lastReading = () => last;
