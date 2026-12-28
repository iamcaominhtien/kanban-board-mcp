import { useQuery } from '@tanstack/react-query';
import type { Check, CheckFolder, CheckStart } from '../types/aiChecks';
import { client } from './client';

/** The rows and the folder of one ticket share a prefix: an `ai.check` event refreshes both. */
export const checkKeys = {
  rows: (ticketId: string) => ['ai', 'checks', ticketId, 'rows'] as const,
  folder: (ticketId: string) => ['ai', 'checks', ticketId, 'folder'] as const,
  ticket: (ticketId: string) => ['ai', 'checks', ticketId] as const,
};

export const checkApi = {
  list: async (ticketId: string) => (await client.get<Check[]>(`/tickets/${ticketId}/checks`)).data,
  folder: async (ticketId: string) => (await client.get<CheckFolder>(`/tickets/${ticketId}/checks/folder`)).data,
  start: async (ticketId: string) => (await client.post<CheckStart>(`/tickets/${ticketId}/checks`)).data,
  cancel: async (checkId: string) => (await client.post<Check>(`/checks/${checkId}/cancel`)).data,
};

/** A row that still waits or runs. */
export const isUnfinished = (c: Check) => c.state === 'queued' || c.state === 'running';

/** The newest check of a ticket; asked again every few seconds while one is on its way, in case an event was lost. */
export function useChecks(ticketId: string) {
  return useQuery({
    queryKey: checkKeys.rows(ticketId),
    queryFn: () => checkApi.list(ticketId),
    refetchInterval: (q) => (q.state.data?.some?.(isUnfinished) ? 5_000 : false),
  });
}

/** Where the ticket's folder is and what a check would run. A commit made in a terminal sends no event: ask again. */
export function useCheckFolder(ticketId: string, enabled = true) {
  return useQuery({
    queryKey: checkKeys.folder(ticketId),
    queryFn: () => checkApi.folder(ticketId),
    refetchInterval: 10_000,
    enabled,
  });
}
