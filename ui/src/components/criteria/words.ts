import type { AcceptanceCriterion } from '../../types';
import type { Freshness } from '../../api/tickets';

export const MAX_CHECK = 500;

/** What the chip of a criterion says about its result. */
export type ChipKind = 'pass' | 'plain' | 'older' | 'fail' | 'tick' | 'reading' | 'unknown';

/** `undefined`: the board is still asking git; `unknown`: git cannot say. */
export type KnownState = Freshness | 'unknown' | undefined;

/**
 * The chip a criterion has, or null for none. It follows the result, never the tick: a tick alone only says
 * "Ticked without a check".
 */
export function chipKind(criterion: AcceptanceCriterion, state: KnownState): ChipKind | null {
  const result = criterion.result;
  if (!result) return criterion.done ? 'tick' : null;
  if (result.status === 'fail') return 'fail';
  if (state === 'older' || state === 'unknown') return state;
  if (!result.commit) return 'plain';
  return state === 'fresh' ? 'pass' : 'reading';
}

/** The words of a chip; `commit` is shown with 7 characters. */
export function chipWords(kind: ChipKind, commit?: string | null): string {
  const words: Record<ChipKind, string> = {
    pass: `Passed on ${(commit ?? '').slice(0, 7)}`,
    plain: 'Passed',
    older: 'Passed on an older version',
    fail: 'Failed',
    tick: 'Ticked without a check',
    reading: 'Passed, reading the version',
    unknown: 'Passed, version not known',
  };
  return words[kind];
}

/** "26 Dec, 14:20" */
export function when(iso: string): string {
  const date = new Date(iso);
  const day = `${date.getDate()} ${date.toLocaleString('en-GB', { month: 'short' })}`;
  return `${day}, ${clock(date)}`;
}

/** "14:25" */
export function clock(date: Date): string {
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/** The board stores a person without a name as "user". */
export function actor(by: string): string {
  return by === 'user' ? 'You' : by;
}

/** Length as the server counts it: code points of the trimmed text. */
export function checkLength(check: string): number {
  return [...check.trim()].length;
}
