import { useQuery } from '@tanstack/react-query';
import type { OutsideAi } from '../types/outside';
import { client } from './client';

export const outsideKeys = {
  list: (projectId: string) => ['ai', 'outside', projectId] as const,
};

/** How often the list is read again: a call that only reads announces nothing, and "3 min ago" moves on. */
export const OUTSIDE_POLL_MS = 15_000;

/** The list shows those that called in this long; the server gives all. */
export const SHOWN_FOR_MS = 24 * 60 * 60 * 1000;

/** Whether an AI from outside has ever called this project's board: the page then says who, or how to connect one. */
export function useHasOutsideAi(projectId: string): boolean {
  const { data } = useOutsideAis(projectId);
  return Array.isArray(data) && data.length > 0;
}

/** The AIs from outside that have called the board, the newest call first. */
export function useOutsideAis(projectId: string) {
  return useQuery({
    queryKey: outsideKeys.list(projectId),
    queryFn: async () => (await client.get<OutsideAi[]>(`/projects/${projectId}/outside-ais`)).data,
    enabled: !!projectId,
    refetchInterval: OUTSIDE_POLL_MS,
  });
}
