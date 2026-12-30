/** How the settings say their values. */
import type { Movement } from '../settings';
import type { Period } from '../types';

export const MOVEMENT_WORDS: Record<Movement, string> = { full: 'Full', calm: 'Calm', still: 'Still' };

/** "Today", "7 days", "All time". */
export const dayWords = (days: Period): string => {
  if (days === 'all') return 'All time';
  return days === 1 ? 'Today' : `${days} days`;
};
