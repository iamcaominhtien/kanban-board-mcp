import { useQuery } from '@tanstack/react-query';
import { chosenActor } from '../../../api/actorHeader';
import { listMembers, memberKeys } from '../../../api/members';

/** Whether the person acting is a member who may only read this project; the board's own user never is. */
export function useReadOnly(projectId: string): boolean {
  const actor = chosenActor();
  const members = useQuery({
    queryKey: memberKeys.all(projectId),
    queryFn: () => listMembers(projectId),
    enabled: !!actor && !!projectId,
  });
  if (!actor) return false;
  return !!members.data?.some((m) => m.kind !== 'ai' && m.name === actor && m.role === 'viewer');
}
