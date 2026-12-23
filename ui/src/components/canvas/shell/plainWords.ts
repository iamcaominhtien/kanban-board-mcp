import { canvasFailure } from '../../../api/canvases';

/** Words of the trade that the editor never shows outside the code view and "Advanced" (gh-374). */
export const TRADE_WORDS =
  /\b(react|scripts?|html|sources?|static copy|css|tokens?|revisions?|lock(ed|s)?|class(es)?|cdn|boards?)\b|\b[a-z]+_[a-z_]+\b|\b(cv|b|p|th)_[0-9a-f]{6,}\b/i;

const WORDS: Record<string, string> = {
  offline: 'Check your connection, then try again.',
  board_locked: 'Someone is editing a frame. Try again when they finish.',
  no_page: 'A frame needs a page, for example index.html.',
  read_only: 'You can look at this canvas, not change it.',
  board_conflict: 'This frame has just been changed. Look at it again, then try.',
};

/** What a refused or failed request means, in words for somebody who does not build software. */
export function plainWords(error: unknown): string {
  const f = canvasFailure(error);
  if (WORDS[f.code]) return WORDS[f.code];
  if (f.status === 413) return 'The file is too big.';
  if (f.status === 401 || f.status === 403) return WORDS.read_only;
  if (f.status >= 400 && f.status < 500 && f.message && !TRADE_WORDS.test(f.message) && !/\b\d{3}\b/.test(f.message))
    return f.message;
  return 'Try again in a moment.';
}
