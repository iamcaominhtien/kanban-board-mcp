/** What the app's window does when Home asks it for something. */
import type { HomeAction } from './actions';

export interface AppSurface {
  /** The New Ticket form holds words nobody has saved. */
  draft: boolean;
  /** Shows that form again and says why nothing else was opened. */
  keepDraft: () => void;
  addProject: () => void;
  openTicket: (ticket: string) => void;
  /** Closes the ticket window over the board. */
  closeTicket: () => void;
  showBoard: (project: string) => void;
  hasProject: (project: string) => boolean;
  /** Says that the project asked for is not there any more. */
  projectGone: () => void;
  newTicket: () => void;
  showColumn: (status: string) => void;
  /** Opens the Board AI panel of the project; with `text`, asks it in a new chat. */
  boardAi: (project: string, text?: string) => void;
}

/** What showing the ticket of a card needs of the app. */
export interface CardSurface {
  /** Asks the server for the ticket. */
  read: (ticket: string) => Promise<{ projectId: string }>;
  /** False once something else was clicked on Home. */
  latest: () => boolean;
  /** Read when the answer is there: the New Ticket form may have been typed in while waiting. */
  draft: () => boolean;
  keepDraft: () => void;
  /** Shows the ticket in its project. */
  show: (project: string) => void;
  say: (title: string, words: string) => void;
}

/** Opens the ticket a card of Home names, once the server says it is there. */
export async function openCard(id: string, app: CardSurface): Promise<void> {
  let ticket;
  try {
    ticket = await app.read(id);
  } catch (error) {
    const status = (error as { response?: { status?: number } } | null)?.response?.status;
    const why = status === 404 ? 'It may have been deleted.' : 'The server did not answer.';
    if (app.latest()) app.say(`${id} could not be opened`, why);
    return;
  }
  if (!app.latest()) return;
  if (app.draft()) return app.keepDraft();
  app.show(ticket.projectId);
}

/** Does `action` with what the app can do. */
export function doFromHome(action: HomeAction, app: AppSurface): void {
  // another ticket, project or window over that form would throw its words away
  if (app.draft) return app.keepDraft();
  if (action.command === 'new-project') return app.addProject();
  if (action.command === 'open-ticket') return app.openTicket(action.ticket);
  // the app would show its first project in its place, and write the new ticket there
  if (!app.hasProject(action.project)) return app.projectGone();
  app.closeTicket();
  app.showBoard(action.project);
  if (action.command === 'new-ticket') app.newTicket();
  else if (action.command === 'open-column') app.showColumn(action.status);
  else if (action.command === 'ask-board-ai') app.boardAi(action.project, action.text);
  else if (action.command === 'open-board-ai') app.boardAi(action.project);
}
