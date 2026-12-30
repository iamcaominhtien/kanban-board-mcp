/** Opening the Log tab on a filter or an entry from anywhere in the app (issue #541: the links under an answer). */
import { buildLogLink, type LogState } from './logAddress';

export const OPEN_LOG_EVENT = 'kanban:open-log';

/**
 * Show AI Team › Log of `projectId` on this state. The log of another project than the open one is opened by loading
 * its address.
 */
export function openLog(projectId: string, openProjectId: string, state: LogState): void {
  const address = buildLogLink(projectId, state);
  if (projectId !== openProjectId) {
    window.location.assign(address);
    return;
  }
  window.history.replaceState(window.history.state, '', address);
  window.dispatchEvent(new CustomEvent(OPEN_LOG_EVENT));
}
