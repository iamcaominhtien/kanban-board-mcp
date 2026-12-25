import type { EarlierEntry } from '../../../api/canvases';
import { capital, savedSpan, savedWhen } from './when';

/** What a version is called in the list, the preview and the message after it is brought back. */
export function entryTitle(e: EarlierEntry, me: string): string {
  switch (e.kind) {
    case 'now':
      return 'Now';
    case 'ai':
      return 'Changed by AI';
    case 'added':
      return 'Added';
    case 'before_hand_edit':
      return e.by === me ? 'Before you edited by hand' : `Before ${e.by} edited by hand`;
    case 'edits':
      if (!e.by) return 'Earlier edits';
      return e.by === me ? 'Your edits' : `${e.by}'s edits`;
  }
}

/**
 * The versions whose name and time read the same as another one's: they are told apart by the seconds.
 * @param entries - The whole list.
 * @returns Their revisions.
 */
export function lookAlike(entries: EarlierEntry[], me: string, now = Date.now()): Set<number> {
  const read = entries.map((e) => `${entryTitle(e, me)}|${entryLine(e, me, now)}`);
  return new Set(entries.filter((_, i) => read.indexOf(read[i]) !== read.lastIndexOf(read[i])).map((e) => e.rev));
}

/** The second line of a version in the list: how "now" came to be, or when an earlier one was saved. */
export function entryLine(e: EarlierEntry, me: string, now = Date.now(), seconds = false): string {
  if (e.kind !== 'now') {
    const span = savedSpan(e.from, e.at, now, seconds);
    return e.changes > 1 ? `${span} · ${e.changes} changes` : span;
  }
  const when = savedWhen(e.at, now, seconds);
  let how = '';
  if (e.ai) how = e.why === 'add' ? 'Added by AI' : 'Changed by AI';
  else if (e.why === 'bring_back') how = 'Brought back';
  else if (e.why === 'add') how = 'Added';
  else if (e.by) how = e.by === me ? 'Your edits' : `${e.by}'s edits`;
  return how ? `${how} · ${when}` : capital(when);
}

/** The line above the preview: which version is shown and when it was saved. */
export function entryCaption(e: EarlierEntry, me: string, now = Date.now(), seconds = false): string {
  return `${entryTitle(e, me)} · ${savedWhen(e.at, now, seconds)}`;
}

/** True when AI made what the version shows (its line carries the AI mark). */
export const madeByAi = (e: EarlierEntry) => e.kind === 'ai' || (e.kind === 'now' && e.ai);
