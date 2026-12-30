/** The log of what every AI did (GET /projects/{id}/ai/log): pages newest first, one entry, and what is new. */
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { client } from './client';
import { SAFETY_POLL_MS } from './pollIntervals';

export type Ending = 'done' | 'refused' | 'failed' | 'undone' | 'at_work';

export interface LogEntry {
  id: string;
  projectId?: string;
  seq: number;
  memberId: string | null;
  memberName: string;
  onBehalfOf: string | null;
  runId: string | null;
  runNumber: number | null;
  action: string;
  target: string | null;
  result: string;
  /** What the writer of the entry kept. Its keys arrive in camel case. */
  detail: Record<string, unknown>;
  createdAt: string;
  redactions: number;
  ending: Ending;
}

export interface OneEntry extends LogEntry {
  actionId?: string;
  /** The team of the entry was removed. */
  memberGone?: boolean;
  /** The ticket of the entry is not there any more. */
  ticketGone?: boolean;
  canUndo?: boolean;
  undoWhy?: 'no_right' | 'already_undone' | null;
}

export interface LogCounts {
  total: number;
  done: number;
  refused: number;
  failed: number;
  undone: number;
  atWork: number;
}

export interface LogPage {
  entries: LogEntry[];
  counts: LogCounts;
  nextBefore: number | null;
  /** The person asking, as their yes is stored. */
  you: string;
}

export interface EntryAnswer {
  entry: OneEntry;
  around: LogEntry[];
  you: string;
}

/** The filters, under the names of the route. */
export interface LogFilters {
  member?: string;
  action?: string;
  result?: Ending;
  ticket?: string;
  since?: string;
  until?: string;
}

/** Outside `['ai']`: an event must not reload the pages that are being read. */
export const logKeys = {
  pages: (projectId: string, f: LogFilters) => ['ailog', 'pages', projectId, f] as const,
  head: (projectId: string, f: LogFilters) => ['ailog', 'head', projectId, f] as const,
  entry: (entryId: string) => ['ailog', 'entry', entryId] as const,
};

/**
 * For a refetch of "everything": not the pages of the log that is being read, or new entries would push down what the
 * person reads. They wait behind "Show N new entries".
 */
export const NOT_THE_PAGES_BEING_READ = {
  predicate: (q: { queryKey: readonly unknown[] }) => !(q.queryKey[0] === 'ailog' && q.queryKey[1] === 'pages'),
};

async function fetchPage(projectId: string, f: LogFilters, before?: number) {
  const params = { ...f, before };
  return (await client.get<LogPage>(`/projects/${projectId}/ai/log`, { params })).data;
}

/** The pages being read. They stay as they are until the person asks for more. */
export function useLogPages(projectId: string, filters: LogFilters) {
  return useInfiniteQuery({
    queryKey: logKeys.pages(projectId, filters),
    queryFn: ({ pageParam }) => fetchPage(projectId, filters, pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: 'always',
  });
}

/** The newest page as it is now: it says how many entries wait, and what the counts are. */
export function useLogHead(projectId: string, filters: LogFilters) {
  return useQuery({
    queryKey: logKeys.head(projectId, filters),
    queryFn: () => fetchPage(projectId, filters),
    refetchInterval: SAFETY_POLL_MS / 3,
  });
}

/** One entry with what was around it; null asks for nothing. */
export function useLogEntry(entryId: string | null) {
  return useQuery({
    queryKey: logKeys.entry(entryId ?? ''),
    queryFn: async () => (await client.get<EntryAnswer>(`/ai/log/${entryId}`)).data,
    enabled: !!entryId,
  });
}
