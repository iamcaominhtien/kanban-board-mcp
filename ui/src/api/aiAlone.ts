import { useQuery } from '@tanstack/react-query';
import type { AloneChange, AloneSettings } from '../types/aiAlone';
import { client } from './client';

/** Where the settings of a project are kept. */
export const aloneKey = (projectId: string) => ['ai', 'alone', projectId] as const;

/** The usage moves while teams work, and nothing says so. */
const USAGE_POLL_MS = 60_000;

const at = (projectId: string) => `/projects/${projectId}/ai/alone`;

/** What the team may do while it works alone, and how much of each Claude account is used. */
export function useAlone(projectId: string) {
  return useQuery({
    queryKey: aloneKey(projectId),
    queryFn: async () => (await client.get<AloneSettings>(at(projectId))).data,
    refetchInterval: USAGE_POLL_MS,
    retry: 1,
  });
}

/** Stores the values that are sent, all of them or none. */
export const saveAlone = async (projectId: string, change: AloneChange) =>
  (await client.patch<AloneSettings>(at(projectId), change)).data;
