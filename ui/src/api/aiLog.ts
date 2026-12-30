/** The log of what every AI did (GET /projects/{id}/ai/log): pages newest first, one entry, and what is new. */
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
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
  /** The title of the Docs page the entry is about, when it is still there. */
  pageTitle?: string;
  /** Since when the text of the entry is gone; who, what and when stay. */
  emptiedAt?: string;
  /** The number of days that emptied it, and whose yes that was. */
  emptiedDays?: number;
  emptiedBy?: string | null;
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
  care: (projectId: string) => ['ailog', 'care', projectId] as const,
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

/**
 * The pages being read. They stay as they are until the person asks for more. `below`: the list starts under this entry
 * number, not at the newest one.
 */
export function useLogPages(projectId: string, filters: LogFilters, below?: number) {
  return useInfiniteQuery({
    queryKey: [...logKeys.pages(projectId, filters), below ?? null],
    queryFn: ({ pageParam }) => fetchPage(projectId, filters, pageParam),
    initialPageParam: below,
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

export type Fault = 'changed' | 'missing' | 'swapped' | 'end';

/** The first wrong place of the log. */
export interface Broken {
  /** The number of the entry, or the first number that is not there. */
  seq: number;
  at: string | null;
  /** Of a missing entry: when the entry after it was written. */
  until: string | null;
  /** Of a lost end: the number the log ended with, and when the check before this one ran. */
  endedWith: number | null;
  since: string | null;
  fault: Fault;
  /** The project of the entry; null when the person cannot open it. */
  projectId: string | null;
  /** Whether the person asking can open the project of the entry. */
  open: boolean;
  entryId: string | null;
}

/** How long a project keeps the texts of its entries. */
export interface Keep {
  /** The days somebody said yes to (0: everything is kept); null while nobody has. */
  days: number | null;
  suggested: number;
  confirmedBy: string | null;
  confirmedAt: string | null;
  wouldEmpty: number;
  firstAt: string | null;
}

/** The check of the log and how long its texts are kept (GET /projects/{id}/ai/log/check). */
export interface LogCare {
  state: 'never' | 'running' | 'ok' | 'broken';
  checkedAt: string | null;
  /** When the last check could not be finished; the rest is what the one before found. */
  failedAt: string | null;
  entries: number | null;
  /** The entries from before the update, which no check reads. */
  unchecked?: number;
  nextAt: string;
  broken: Broken | null;
  keep: Keep;
  canChange: boolean;
  /** The person asking, as their yes is stored. */
  you: string;
}

/** What a number of days would empty. */
export interface Preview {
  wouldEmpty: number;
  firstAt: string | null;
}

/** The check and the days, asked again every two seconds while a check runs. */
export function useLogCare(projectId: string) {
  return useQuery({
    queryKey: logKeys.care(projectId),
    queryFn: async () => (await client.get<LogCare>(`/projects/${projectId}/ai/log/check`)).data,
    refetchInterval: (q) => (q.state.data?.state === 'running' ? 2000 : SAFETY_POLL_MS),
  });
}

/** What the person does to the check and to the days; each answer is shown at once. */
export function useLogCareActions(projectId: string) {
  const queries = useQueryClient();
  const show = (care: LogCare) => queries.setQueryData(logKeys.care(projectId), care);
  return {
    check: async () => show((await client.post<LogCare>(`/projects/${projectId}/ai/log/check`)).data),
    preview: async (days: number) =>
      (await client.get<Preview>(`/projects/${projectId}/ai/log/retention`, { params: { days } })).data,
    /** Fails with 409 when the number the person agreed to is not the number any more. */
    keep: async (days: number, wouldEmpty: number) =>
      show((await client.patch<LogCare>(`/projects/${projectId}/ai/log/retention`, { days, wouldEmpty })).data),
    reload: () => queries.invalidateQueries({ queryKey: logKeys.care(projectId) }),
  };
}
