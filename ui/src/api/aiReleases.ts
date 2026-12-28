import { useQuery } from '@tanstack/react-query';
import type { NewRelease, OpenRelease, Release, ReleaseOfTicket } from '../types/aiReleases';
import { client } from './client';

/** Everything that shows a release shares a prefix: a `release` event refreshes all of it. */
export const releaseKeys = {
  all: ['ai', 'releases'] as const,
  one: (key: string) => ['ai', 'releases', 'one', key] as const,
  open: (projectId: string) => ['ai', 'releases', 'open', projectId] as const,
  ofTicket: (ticketId: string) => ['ai', 'releases', 'ticket', ticketId] as const,
};

/** A join runs the checks of the project and may take the server's 25 seconds to answer. */
const JOIN_TIMEOUT_MS = 60_000;

const at = (key: string) => `/releases/${key}`;

export const releaseApi = {
  get: async (key: string) => (await client.get<Release>(at(key))).data,
  open: async (projectId: string) =>
    (await client.get<OpenRelease[]>('/releases', { params: { project_id: projectId } })).data,
  ofTicket: async (ticketId: string) =>
    (await client.get<ReleaseOfTicket | null>(`/tickets/${ticketId}/release`)).data || null,
  create: async (body: NewRelease) => (await client.post<Release>('/releases', body)).data,
  /** `confirm`: approve although the project has nothing to check with. */
  approve: async (key: string, confirm: boolean) =>
    (await client.post<Release>(`${at(key)}/approve`, confirm ? { confirm } : {})).data,
  goOn: async (key: string) => (await client.post<Release>(`${at(key)}/go-on`)).data,
  close: async (key: string) => (await client.post<Release>(`${at(key)}/close`)).data,
  /** One field of the goal; `was` is what it held when the person started. The field is named as the server names it. */
  writeGoal: async (key: string, field: string, value: string | string[], was: string | string[]) =>
    (await client.put<Release>(`${at(key)}/goal`, { field, value, was })).data,
  ask: async (key: string, teamId: string) => (await client.post<Release>(`${at(key)}/ask`, { teamId })).data,
  stopAsking: async (key: string) => (await client.post<Release>(`${at(key)}/ask/stop`)).data,
  answer: async (key: string, point: string, pick: { option: string } | { text: string }) =>
    (await client.post<Release>(`${at(key)}/points/${point}/answer`, pick)).data,
  reopen: async (key: string, point: string) => (await client.post<Release>(`${at(key)}/points/${point}/reopen`)).data,
  takeSuggestions: async (key: string) => (await client.post<Release>(`${at(key)}/points/take-suggestions`)).data,
  /** Adds a ticket; one that is set aside or was moved out is tried once more. */
  add: async (key: string, ticketId: string) =>
    (await client.post<Release>(`${at(key)}/tickets`, { key: ticketId })).data,
  moveOut: async (key: string, ticketId: string) =>
    (await client.post<Release>(`${at(key)}/tickets/${ticketId}/move-out`)).data,
  /** Takes a ticket as it is, with the reason of the person who says so. */
  accept: async (key: string, ticketId: string, reason: string) =>
    (
      await client.post<Release>(
        `${at(key)}/tickets/${ticketId}/join`,
        { accept: true, reason },
        { timeout: JOIN_TIMEOUT_MS },
      )
    ).data,
};

/** A release that can still change by itself. */
const isMoving = (release: Release | undefined) => release?.state === 'running' || release?.state === 'paused';

/** No event says that the PM's run has ended, so the goal is asked for again while the PM reads it. */
const ASKING_POLL_MS = 2_000;

function pollMs(release: Release | undefined): number | false {
  if (release?.asking === 'asking' || release?.asking === 'waiting') return ASKING_POLL_MS;
  return isMoving(release) ? 10_000 : false;
}

/** One release; asked again every few seconds while it is on its way, in case an event was lost. */
export function useRelease(key: string) {
  return useQuery({
    queryKey: releaseKeys.one(key),
    queryFn: () => releaseApi.get(key),
    refetchInterval: (q) => pollMs(q.state.data),
  });
}

/** The open releases of a project: which tickets are taken. */
export function useOpenReleases(projectId: string) {
  return useQuery({ queryKey: releaseKeys.open(projectId), queryFn: () => releaseApi.open(projectId) });
}

/** The open release a ticket is in, null when it is in none. */
export function useReleaseOfTicket(ticketId: string) {
  return useQuery({ queryKey: releaseKeys.ofTicket(ticketId), queryFn: () => releaseApi.ofTicket(ticketId) });
}
