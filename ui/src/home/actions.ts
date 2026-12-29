/**
 * What a click on Home asks the app to do. In the desktop app the app's own window is asked and comes to the front; in
 * a browser a new tab is opened at the address the app reads.
 */

/** One thing for the app to do, always in the project Home shows. */
export type HomeAction =
  | { command: 'open-ticket'; project: string; ticket: string }
  | { command: 'open-board'; project: string }
  | { command: 'open-column'; project: string; status: string }
  | { command: 'new-ticket'; project: string }
  | { command: 'new-project' };

/** The address of the app, as a query, that does what `action` asks. */
export function addressOf(action: HomeAction): string {
  const query = new URLSearchParams();
  if (action.command !== 'new-project') query.set('proj', action.project);
  if (action.command === 'open-ticket') query.set('ticket', action.ticket);
  if (action.command === 'open-column') query.set('column', action.status);
  if (action.command === 'new-ticket') query.set('new', 'ticket');
  if (action.command === 'new-project') query.set('new', 'project');
  return `?${query.toString()}`;
}

/** Asks the app to do `action`. */
export function askApp(action: HomeAction): void {
  const desktop = window.electronAPI?.homeAction;
  if (desktop) {
    desktop({ ...action });
    return;
  }
  window.open(new URL(addressOf(action), window.location.href).toString(), '_blank', 'noopener');
}

/**
 * What an address of the app asks for beyond what the app reads by itself (`proj`, `ticket`), taken out of `url`.
 * @param url - The page's address; `new` and `column` are removed from it.
 */
export function takeAsked(url: URL): HomeAction | null {
  const wanted = url.searchParams.get('new');
  const status = url.searchParams.get('column');
  const project = url.searchParams.get('proj') ?? '';
  url.searchParams.delete('new');
  url.searchParams.delete('column');
  if (wanted === 'project') return { command: 'new-project' };
  if (wanted === 'ticket') return { command: 'new-ticket', project };
  return status ? { command: 'open-column', project, status } : null;
}

/** How often, and how many times, the board is looked at again for a column that is not drawn yet. */
const LOOK_MS = 100;
const LOOKS = 50;

/** Scrolls the board to the column of `status`, as soon as it is on the page; a few seconds later it gives up. */
export function showColumn(status: string, looks = LOOKS): void {
  const columns = [...document.querySelectorAll<HTMLElement>('[data-column-id]')];
  const column = columns.find((el) => el.dataset.columnId === status);
  if (column) column.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  else if (looks > 0) setTimeout(() => showColumn(status, looks - 1), LOOK_MS);
}
