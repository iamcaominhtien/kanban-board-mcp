import type { CanvasFailure } from '../../../api/canvases';

/** What to tell a person when a version could not be brought back. */
export function refusalWords(why: CanvasFailure): string {
  if (why.code === 'board_locked')
    return why.holder
      ? `${why.holder} is editing this frame. Try again when they finish.`
      : 'Someone is editing a frame. Try again when they finish.';
  if (why.code === 'board_conflict') return 'This frame has just been changed. Look at the list again, then try.';
  if (why.code === 'version_not_found') return 'That version is no longer in the list. Pick another one.';
  // the answer may be lost after the save went through, so nothing is promised about the frame
  if (why.code === 'offline') return 'Could not reach the app. Check the frame before you try again.';
  return 'Could not bring it back. Nothing was changed.';
}
