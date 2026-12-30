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
  | { command: 'new-project' }
  /** Asks Board AI this in a new chat: it costs what a question costs, so only a click on Home may send it. */
  | { command: 'ask-board-ai'; project: string; text: string }
  | { command: 'open-board-ai'; project: string };

/** Where the words of a question wait for the tab that opens: an address must not be able to send one. */
const ASK_KEY = 'kb.home.ask.';

/** Keeps the question for the new tab and returns the name it is kept under. */
function keepQuestion(text: string): string {
  const name = crypto.getRandomValues(new Uint32Array(2)).join('-');
  try {
    // one whose tab never opened would stay for ever
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith(ASK_KEY))
      .forEach((key) => window.localStorage.removeItem(key));
    window.localStorage.setItem(ASK_KEY + name, text);
  } catch {
    // nothing can be kept: the tab opens the panel with no question
  }
  return name;
}

/** The kept question, once: `null` for a name nothing is kept under, such as one typed into an address. */
function takeQuestion(name: string): string | null {
  try {
    const text = window.localStorage.getItem(ASK_KEY + name);
    window.localStorage.removeItem(ASK_KEY + name);
    return text;
  } catch {
    return null;
  }
}

/** The address of the app, as a query, that does what `action` asks. */
export function addressOf(action: HomeAction): string {
  const query = new URLSearchParams();
  if (action.command !== 'new-project') query.set('proj', action.project);
  if (action.command === 'open-ticket') {
    query.set('ticket', action.ticket);
    // the app reads `ticket` by itself and says nothing when there is none: this has it ask
    query.set('from', 'home');
  }
  if (action.command === 'open-column') query.set('column', action.status);
  if (action.command === 'new-ticket') query.set('new', 'ticket');
  if (action.command === 'new-project') query.set('new', 'project');
  if (action.command === 'open-board-ai') query.set('ask', '');
  if (action.command === 'ask-board-ai') query.set('ask', keepQuestion(action.text));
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
 * @param url - The page's address; `new`, `column`, `from` and `ask` are removed from it.
 */
export function takeAsked(url: URL): HomeAction | null {
  const wanted = url.searchParams.get('new');
  const status = url.searchParams.get('column');
  const project = url.searchParams.get('proj') ?? '';
  const card = url.searchParams.get('from') === 'home' ? url.searchParams.get('ticket') : null;
  url.searchParams.delete('new');
  url.searchParams.delete('column');
  url.searchParams.delete('from');
  const ask = url.searchParams.get('ask');
  url.searchParams.delete('ask');
  if (ask !== null) {
    const text = ask ? takeQuestion(ask) : null;
    return text ? { command: 'ask-board-ai', project, text } : { command: 'open-board-ai', project };
  }
  if (card) return { command: 'open-ticket', project, ticket: card };
  if (wanted === 'project') return { command: 'new-project' };
  if (wanted === 'ticket') return { command: 'new-ticket', project };
  return status ? { command: 'open-column', project, status } : null;
}

/** How often, and how many times, the board is looked at again for a column that is not drawn yet. */
const LOOK_MS = 100;
const LOOKS = 50;
/** How many times a column that was found is looked at again: the board grows while its tickets arrive. */
const SETTLE = 10;

/**
 * Scrolls the board to the column of `status` as soon as it is on the page, and keeps it there for a second more; a
 * column that never comes is given up after a few seconds.
 */
export function showColumn(status: string, looks = LOOKS): void {
  const columns = [...document.querySelectorAll<HTMLElement>('[data-column-id]')];
  const column = columns.find((el) => el.dataset.columnId === status);
  column?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  const left = column ? Math.min(looks - 1, SETTLE) : looks - 1;
  if (left >= 0) setTimeout(() => showColumn(status, left), LOOK_MS);
}
