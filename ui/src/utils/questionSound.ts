/**
 * One sound for the questions of one minute, however many places would play it: Home, the toasts and the browser's
 * notices, in every tab of this browser.
 */
const KEY = 'kb.question.sound';
export const QUIET_MS = 60_000;

/** Whether a question may sound now; saying yes starts the quiet minute. */
export function claimQuestionSound(now: number = Date.now()): boolean {
  try {
    const last = Number(localStorage.getItem(KEY));
    if (last <= now && now - last < QUIET_MS) return false;
    localStorage.setItem(KEY, String(now));
  } catch {
    // no storage: a sound too many is better than none
  }
  return true;
}
