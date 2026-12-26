import { useMembers } from '../../api/members';
import type { Idea } from '../../types/idea';
import { currentActor } from '../notifications/notificationUi';

/**
 * Who may change what someone wrote on an idea: its author, the idea's owner or a project owner. The server's rule,
 * repeated here so a control that would be refused is not offered.
 * @param idea - The idea the words are on.
 * @returns A check for one author's words.
 */
export function useMayChangeWords(idea: Idea): (author: string | null | undefined) => boolean {
  const members = useMembers(idea.projectId ?? '').data;
  const me = currentActor().toLowerCase();
  const isMe = (name: string | null | undefined) => !!name && name.toLowerCase() === me;
  // the board's own user is a project owner everywhere; a project with no member list is open to everyone
  const projectOwner =
    me === 'user' ||
    (!!idea.projectId &&
      !!members &&
      (members.length === 0 || members.some((m) => isMe(m.name) && m.role === 'admin')));
  return (author) => projectOwner || isMe(author) || isMe(idea.owner);
}

/**
 * What this person may do in a project, for controls that are about the project rather than one idea.
 * @param projectId - The project, or null for none (only the server can tell then, so everything is offered).
 * @returns `write`: a member or owner; `own`: a project owner.
 */
export function useProjectRights(projectId: string | null): { write: boolean; own: boolean } {
  const members = useMembers(projectId ?? '').data;
  const me = currentActor().toLowerCase();
  if (!projectId || me === 'user' || !members || members.length === 0) return { write: true, own: true };
  const role = members.find((m) => m.name.toLowerCase() === me)?.role;
  return { write: me === 'agent' || role === 'member' || role === 'admin', own: role === 'admin' };
}

/** Whether the person acting was given the Viewer role in the project: a name the member list lacks is not one. */
export function useIsViewer(projectId: string | null): boolean {
  const members = useMembers(projectId ?? '').data;
  const me = currentActor().toLowerCase();
  return !!projectId && !!members?.some((m) => m.name.toLowerCase() === me && m.role === 'viewer');
}
