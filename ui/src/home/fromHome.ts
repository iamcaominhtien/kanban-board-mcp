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
}
