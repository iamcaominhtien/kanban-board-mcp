/**
 * The idea whose page is open, kept for this tab only, so that a reload comes back to it: the app has no address of
 * its own for a page.
 */
const KEY = 'ideas:open';

/** Keeps the open idea of this project; `null` when none is open. */
export function keepOpenIdea(ideaId: string | null, projectId: string) {
  try {
    if (ideaId) sessionStorage.setItem(KEY, JSON.stringify({ id: ideaId, projectId }));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: a reload lands on the board */
  }
}

/** The idea that was open in this tab when the page was left, if it was in this project. */
export function openIdeaBefore(projectId: string): string | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { id?: string; projectId?: string } | null;
    return kept?.projectId === projectId ? (kept.id ?? null) : null;
  } catch {
    return null;
  }
}
