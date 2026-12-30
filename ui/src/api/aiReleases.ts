import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { BeforeGo, NewRelease, OpenRelease, Release, ReleaseOfTicket } from '../types/aiReleases';
import { client } from './client';

/** Everything that shows a release shares a prefix: a `release` event refreshes all of it. */
export const releaseKeys = {
  all: ['ai', 'releases'] as const,
  one: (key: string) => ['ai', 'releases', 'one', key] as const,
  open: (projectId: string) => ['ai', 'releases', 'open', projectId] as const,
  ofTicket: (ticketId: string) => ['ai', 'releases', 'ticket', ticketId] as const,
  beforeGo: (key: string) => ['ai', 'releases', 'before-go', key] as const,
};

/** A join runs the checks of the project and may take the server's 25 seconds to answer. */
const JOIN_TIMEOUT_MS = 60_000;
/** A push and a pull request take what the network takes. */
const GO_TIMEOUT_MS = 180_000;

export interface LineEdit {
  text: string;
  was: string | null;
  at?: number;
  /** The line was removed and the person puts it back, knowing that. */
  back?: true;
}

/** An answer the point offers, or words of one's own, with what the person read. */
export type PointPick = { question: string } & ({ option: string; label: string } | { text: string });

/** An open point with its suggestion, as the person read it. */
export interface SeenPoint {
  point: string;
  question: string;
  label: string;
}

const at = (key: string) => `/releases/${key}`;

export const releaseApi = {
  get: async (key: string) => (await client.get<Release>(at(key))).data,
  open: async (projectId: string) =>
    (await client.get<OpenRelease[]>('/releases', { params: { project_id: projectId } })).data,
  ofTicket: async (ticketId: string) =>
    (await client.get<ReleaseOfTicket | null>(`/tickets/${ticketId}/release`)).data || null,
  create: async (body: NewRelease) => (await client.post<Release>('/releases', body)).data,
  /**
   * `confirm`: approve although the project has nothing to check with. `anyway`: approve although a ticket is not ready
   * or was not read.
   */
  approve: async (key: string, confirm: boolean, anyway = false) =>
    (await client.post<Release>(`${at(key)}/approve`, { ...(confirm && { confirm }), ...(anyway && { anyway }) })).data,
  /** "Plan it" and "Plan it again". */
  plan: async (key: string) => (await client.post<Release>(`${at(key)}/plan`)).data,
  stopPlan: async (key: string) => (await client.post<Release>(`${at(key)}/plan/stop`)).data,
  /** "Read again": the reader reads what it has to. */
  check: async (key: string) => (await client.post<Release>(`${at(key)}/check`)).data,
  /** A ticket written in one sentence; the board makes it and adds it. */
  addByTitle: async (key: string, title: string) => (await client.post<Release>(`${at(key)}/tickets`, { title })).data,
  /** Takes a waiting ticket as it is, before it starts. */
  acceptAnyway: async (key: string, ticketId: string) =>
    (await client.post<Release>(`${at(key)}/tickets/${ticketId}/accept`)).data,
  /** The runs at work end; nothing joins and nothing new starts. */
  pause: async (key: string) => (await client.post<Release>(`${at(key)}/pause`)).data,
  /** Cancels the runs at work and pauses the release. */
  stop: async (key: string) => (await client.post<Release>(`${at(key)}/pause`, { stop: true })).data,
  goOn: async (key: string) => (await client.post<Release>(`${at(key)}/go-on`)).data,
  close: async (key: string) => (await client.post<Release>(`${at(key)}/close`)).data,
  /** One field of the goal; `was` is what it held when the person started. The field is named as the server names it. */
  writeGoal: async (key: string, field: string, value: string | string[], was: string | string[]) =>
    (await client.put<Release>(`${at(key)}/goal`, { field, value, was })).data,
  /**
   * One line of "Done when": `text` is what it says from now on, empty to take it away; `was` what it said, null for a
   * line that is added, under an id made here; `at` where a new line goes. Sent twice it is done once.
   */
  writeLine: async (key: string, id: string, edit: LineEdit) =>
    (await client.put<Release>(`${at(key)}/goal/lines/${id}`, edit)).data,
  ask: async (key: string, teamId: string) => (await client.post<Release>(`${at(key)}/ask`, { teamId })).data,
  stopAsking: async (key: string) => (await client.post<Release>(`${at(key)}/ask/stop`)).data,
  /** The question and the answer go along as they were read: a point the PM changed meanwhile is not answered. */
  answer: async (key: string, point: string, pick: PointPick) =>
    (await client.post<Release>(`${at(key)}/points/${point}/answer`, pick)).data,
  /** `givenAt`: when the answer that is taken back was given; a newer one stays. */
  reopen: async (key: string, point: string, givenAt: string) =>
    (await client.post<Release>(`${at(key)}/points/${point}/reopen`, { at: givenAt })).data,
  takeSuggestions: async (key: string, seen: SeenPoint[]) =>
    (await client.post<Release>(`${at(key)}/points/take-suggestions`, { seen })).data,
  /** Adds a ticket; one that is set aside or was moved out is tried once more. */
  add: async (key: string, ticketId: string) =>
    (await client.post<Release>(`${at(key)}/tickets`, { key: ticketId })).data,
  moveOut: async (key: string, ticketId: string) =>
    (await client.post<Release>(`${at(key)}/tickets/${ticketId}/move-out`)).data,
  /** The six lines before Go, the pictures, and what Go would do. */
  beforeGo: async (key: string) => (await client.get<BeforeGo>(`${at(key)}/before-go`)).data,
  /** A person's word that the files a Go was held back for are fine; `heldMark` is that of the list they saw. */
  filesFine: async (key: string, heldMark?: string) =>
    (await client.post<BeforeGo>(`${at(key)}/go/files-fine`, { heldMark })).data,
  /** Go: push and a pull request, or a local merge. It may take a while. */
  go: async (key: string) => (await client.post<BeforeGo>(`${at(key)}/go`, undefined, { timeout: GO_TIMEOUT_MS })).data,
  /** "Not yet": the words become a ticket of the release. The same `requestKey` makes one ticket. */
  notYet: async (key: string, text: string, requestKey: string) =>
    (await client.post<{ ticket: string }>(`${at(key)}/not-yet`, { text, requestKey })).data,
  /** "Make a ticket for it" under an open line. */
  fixLine: async (key: string, line: string) =>
    (await client.post<{ ticket: string }>(`${at(key)}/fix`, { line })).data,
  /** The pictures that were opened; without a list, every picture there is. */
  seen: async (key: string, pictures?: string[]) =>
    (await client.post<BeforeGo>(`${at(key)}/seen`, { ...(pictures && { pictures }) })).data,
  /** "Try again" after a last pass that did not finish. */
  lastPass: async (key: string) => (await client.post<BeforeGo>(`${at(key)}/last-pass`)).data,
  /** The answer to the bugs of two last passes. */
  bugs: async (key: string, choice: 'build' | 'leave') =>
    (await client.post<BeforeGo>(`${at(key)}/bugs`, { choice })).data,
  /**
   * Takes a ticket as it is, with the reason of the person who says so; `heldMark` is that of the held files they saw.
   */
  accept: async (key: string, ticketId: string, reason: string, heldMark?: string) =>
    (
      await client.post<Release>(
        `${at(key)}/tickets/${ticketId}/join`,
        { accept: true, reason, heldMark },
        { timeout: JOIN_TIMEOUT_MS },
      )
    ).data,
};

/** A release that can still change by itself. */
const isMoving = (release: Release | undefined) => release?.state === 'running' || release?.state === 'paused';

/**
 * No event says that the PM's run has ended, or a run of the plan, so the release is asked for again while one of them
 * goes on.
 */
const ASKING_POLL_MS = 2_000;
const BEFORE_GO_POLL_MS = 5_000;

const isPlanning = (release: Release | undefined) =>
  ['planning', 'checking', 'answering'].includes(release?.planning?.state ?? '');

function pollMs(release: Release | undefined): number | false {
  if (release?.asking === 'asking' || release?.asking === 'waiting' || isPlanning(release)) return ASKING_POLL_MS;
  return isMoving(release) ? 10_000 : false;
}

/** One release; asked again every few seconds while it is on its way, in case an event was lost. */
export function useRelease(key: string) {
  // One retry, not three: the event stream asks again every few seconds while the board is down, and each time starts
  // the retries over, so with three of them the page would never learn that the board does not answer.
  const retry = useQueryClient().getDefaultOptions().queries?.retry ?? 1;
  return useQuery({
    retry,
    queryKey: releaseKeys.one(key),
    queryFn: () => releaseApi.get(key),
    refetchInterval: (q) => pollMs(q.state.data),
  });
}

/** The open releases of a project: which tickets are taken. `enabled`: false keeps to what is known already. */
export function useOpenReleases(projectId: string, enabled = true) {
  return useQuery({ queryKey: releaseKeys.open(projectId), queryFn: () => releaseApi.open(projectId), enabled });
}

/** The open release a ticket is in, null when it is in none. */
export function useReleaseOfTicket(ticketId: string) {
  return useQuery({ queryKey: releaseKeys.ofTicket(ticketId), queryFn: () => releaseApi.ofTicket(ticketId) });
}

/** The list before Go; asked again while it can still change by itself. */
export function useBeforeGo(key: string) {
  const retry = useQueryClient().getDefaultOptions().queries?.retry ?? 1;
  return useQuery({
    retry,
    queryKey: releaseKeys.beforeGo(key),
    queryFn: () => releaseApi.beforeGo(key),
    refetchInterval: (q) => (q.state.data?.state === 'released' ? false : BEFORE_GO_POLL_MS),
  });
}
