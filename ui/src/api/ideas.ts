import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { client } from './client';
import { keySlot, sendKeyed } from './requestKey';
import { SEND_NOW } from './sendNow';
import { extractError } from './extractError';
import type {
  ArchiveReason,
  AssumptionImpact,
  AssumptionState,
  EvidenceKind,
  Idea,
  IdeaActivity,
  IdeaComment,
  IdeaCounts,
  IdeaEvidenceItem,
  IdeaForTicket,
  IdeaLogEntry,
  IdeaRow,
  IdeaScope,
  IdeaSource,
  IdeaSourceRef,
  IdeaStage,
  LogKind,
  PromotePreview,
  SimilarItem,
} from '../types/idea';
import type { Ticket } from '../types';

const BASE = '/api/idea-tickets';

/** A rule of the Idea Space the server refused, with the code a screen can react to. */
export interface IdeaRuleError {
  status: number;
  code: string;
  message: string;
  extra: Record<string, unknown>;
}

/**
 * Read the {code, message} the Idea Space answers with when a rule stops a request.
 * @param err - What a request threw.
 * @returns The rule error; `code` is "error" when the failure was not a rule.
 */
export function ideaRuleError(err: unknown): IdeaRuleError {
  const e = err as { response?: { status?: number; data?: { detail?: unknown } } };
  const detail = e?.response?.data?.detail;
  if (detail && typeof detail === 'object') {
    const { code, message, ...extra } = detail as Record<string, unknown>;
    return {
      status: e.response?.status ?? 0,
      code: typeof code === 'string' ? code : 'error',
      message: typeof message === 'string' ? message : extractError(err),
      extra,
    };
  }
  return { status: e?.response?.status ?? 0, code: 'error', message: extractError(err), extra: {} };
}

// ─── queries ──────────────────────────────────────────────────────────────

export interface IdeaListParams {
  scope: IdeaScope;
  projectId?: string;
  stages?: IdeaStage[];
  active?: boolean;
  q?: string;
  source?: IdeaSource;
  tag?: string;
  sort?: 'readiness' | 'updated' | 'created' | 'votes' | 'title';
  /** Also say of each idea whether another one looks the same (`IdeaRow.similar`). */
  similar?: boolean;
}

/** Keys of the Idea Space queries; every mutation refreshes the whole `ideas` family. */
export const ideaKeys = {
  all: ['ideas'] as const,
  list: (p: IdeaListParams) => ['ideas', 'list', p] as const,
  counts: ['ideas', 'counts'] as const,
  one: (id: string) => ['ideas', 'one', id] as const,
  comments: (id: string) => ['ideas', 'comments', id] as const,
  log: (id: string) => ['ideas', 'log', id] as const,
  evidence: (id: string) => ['ideas', 'evidence', id] as const,
  activity: (id: string, filter?: string) => ['ideas', 'activity', id, filter ?? 'all'] as const,
  preview: (id: string, projectId?: string | null) => ['ideas', 'preview', id, projectId ?? ''] as const,
  byTicket: (ticketId: string) => ['ideas', 'by-ticket', ticketId] as const,
};

/** Ideas for the list, stages and matrix views. */
export function useIdeaList(params: IdeaListParams, enabled = true) {
  return useQuery({
    queryKey: ideaKeys.list(params),
    enabled: enabled && (params.scope !== 'project' || !!params.projectId),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const res = await client.get<IdeaRow[]>(`${BASE}/space`, {
        params: {
          scope: params.scope,
          project_id: params.projectId,
          stage: params.stages,
          active: params.active || undefined,
          q: params.q || undefined,
          source: params.source,
          tag: params.tag,
          sort: params.sort,
          similar: params.similar || undefined,
        },
        paramsSerializer: { indexes: null },
      });
      return res.data;
    },
  });
}

/** How often an open idea page says whether its reader is writing, and asks who else is. */
export const EDITING_BEAT_MS = 4000;

/** Who else is writing on the idea's page. The same call says that this person is, while `typing()` holds. */
export function usePageEditors(ideaId: string, typing: () => boolean, enabled: boolean) {
  return useQuery({
    queryKey: ['idea-editing', ideaId],
    queryFn: async () =>
      (await client.post<{ editors: string[] }>(`${BASE}/${ideaId}/editing`, { typing: typing() })).data.editors,
    refetchInterval: EDITING_BEAT_MS,
    enabled,
    retry: false,
    gcTime: 0,
  });
}

/** Counts for the project switcher, the stage filters and the sidebar badge. */
export function useIdeaCounts() {
  return useQuery({
    queryKey: ideaKeys.counts,
    queryFn: async () => (await client.get<IdeaCounts>(`${BASE}/counts`)).data,
  });
}

/** How many Inbox ideas the caller sorted in the last 7 days, by decision (the empty Triage inbox, ICT-9). */
export interface SortedThisWeek {
  total: number;
  kept: number;
  parked: number;
  merged: number;
  archived: number;
  days: number;
}

/** The caller's sorting of the last 7 days; refreshed with every other idea query after a move. */
export function useSortedThisWeek(scope: IdeaScope, projectId?: string, enabled = true) {
  return useQuery({
    queryKey: ['ideas', 'sorted-this-week', scope, projectId ?? ''] as const,
    enabled: enabled && (scope !== 'project' || !!projectId),
    queryFn: async () =>
      (
        await client.get<SortedThisWeek>(`${BASE}/sorted-this-week`, {
          params: { scope, project_id: scope === 'project' ? projectId : undefined },
        })
      ).data,
  });
}

/** "You sorted 7 ideas this week: 3 kept, 2 parked, 1 merged, 1 archived." (zero decisions left out), or null. */
export function sortedThisWeekLine(s: SortedThisWeek | undefined): string | null {
  if (!s || s.total <= 0) return null;
  const parts = (['kept', 'parked', 'merged', 'archived'] as const).filter((k) => s[k] > 0).map((k) => `${s[k]} ${k}`);
  return `You sorted ${s.total} idea${s.total === 1 ? '' : 's'} this week: ${parts.join(', ')}.`;
}

/** One idea in full. */
export function useIdea(id: string | null) {
  return useQuery({
    queryKey: ideaKeys.one(id ?? ''),
    enabled: !!id,
    queryFn: async () => (await client.get<Idea>(`${BASE}/${id}`)).data,
  });
}

/** Query: the comments of an idea. */
export function useIdeaComments(id: string) {
  return useQuery({
    queryKey: ideaKeys.comments(id),
    queryFn: async () => (await client.get<IdeaComment[]>(`${BASE}/${id}/comments`)).data,
  });
}

/** Query: the research log of an idea. */
export function useIdeaLog(id: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ideaKeys.log(id),
    queryFn: async () => (await client.get<IdeaLogEntry[]>(`${BASE}/${id}/log`)).data,
  });
}

/** Query: the evidence of an idea, each piece once. */
export function useIdeaEvidence(id: string) {
  return useQuery({
    queryKey: ideaKeys.evidence(id),
    queryFn: async () => (await client.get<IdeaEvidenceItem[]>(`${BASE}/${id}/evidence`)).data,
  });
}

/** Query: who changed what on an idea, optionally filtered by kind of change. */
export function useIdeaActivity(id: string, filter?: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ideaKeys.activity(id, filter),
    queryFn: async () => (await client.get<IdeaActivity>(`${BASE}/${id}/activity`, { params: { filter } })).data,
  });
}

/** What Promote would create; nothing is written. */
export function usePromotePreview(id: string, projectId?: string | null, enabled = true) {
  return useQuery({
    queryKey: ideaKeys.preview(id, projectId),
    enabled,
    // the form stays on screen while the preview for another project loads
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await client.get<PromotePreview>(`${BASE}/${id}/promote/preview`, {
          params: { project_id: projectId ?? undefined },
        })
      ).data,
  });
}

/** The idea a ticket started as and the assumption it tests. */
export function useIdeaForTicket(ticketId: string) {
  return useQuery({
    queryKey: ideaKeys.byTicket(ticketId),
    enabled: !!ticketId,
    queryFn: async () => (await client.get<IdeaForTicket>(`${BASE}/by-ticket/${ticketId}`)).data,
  });
}

/**
 * Ideas, tickets and Docs that look like a text (a local search, no model).
 * @param text - Title and text typed so far; nothing is searched below 3 characters, the shortest word that counts.
 * @param opts.exclude - An idea to leave out.
 * @param opts.projectId - Project whose tickets and Docs are searched.
 * @param opts.kinds - Which kinds to search; all of them when not given.
 * @param opts.limit - How many matches of all kinds together (5 when not given, at most 20).
 */
export function useSimilar(
  text: string,
  opts: { exclude?: string; projectId?: string | null; kinds?: SimilarItem['kind'][]; limit?: number } = {},
) {
  const q = text.trim();
  return useQuery({
    queryKey: ['ideas', 'similar', q, opts.exclude ?? '', opts.projectId ?? '', opts.kinds ?? [], opts.limit ?? 0],
    enabled: q.length >= 3,
    placeholderData: keepPreviousData,
    queryFn: async () =>
      (
        await client.get<SimilarItem[]>(`${BASE}/similar`, {
          params: {
            text: q,
            exclude: opts.exclude,
            project_id: opts.projectId ?? undefined,
            kinds: opts.kinds,
            limit: opts.limit,
          },
          paramsSerializer: { indexes: null },
        })
      ).data,
  });
}

/**
 * The best match of each kind for a text. Each kind is searched on its own: many tickets with the same words would
 * otherwise crowd out the idea that is the same.
 * @param opts.source - The place the text came from, which is no match.
 */
export function useBestMatches(
  text: string,
  opts: { exclude?: string; projectId?: string | null; source?: string } = {},
): Partial<Record<SimilarItem['kind'], SimilarItem>> {
  const { source, ...rest } = opts;
  const idea = useSimilar(text, { ...rest, kinds: ['idea'], limit: 1 }).data;
  const ticket = useSimilar(text, { ...rest, kinds: ['ticket'], limit: 2 }).data;
  const doc = useSimilar(text, { ...rest, kinds: ['doc'], limit: 2 }).data;
  const best = (found?: SimilarItem[]) => found?.find((s) => s.id !== source);
  return { idea: best(idea), ticket: best(ticket), doc: best(doc) };
}

/** Tags used by the ideas and tickets that look like the text. */
export function useTagSuggestions(text: string, exclude?: string) {
  const q = text.trim();
  return useQuery({
    queryKey: ['ideas', 'tags', q, exclude ?? ''],
    enabled: q.length >= 4,
    queryFn: async () => (await client.get<string[]>(`${BASE}/tag-suggestions`, { params: { text: q, exclude } })).data,
  });
}

// ─── mutations ────────────────────────────────────────────────────────────

/** A mutation that refreshes every Idea Space query (and the tickets, which promote and tests change). */
function useIdeaMutation<V, R>(
  fn: (v: V) => Promise<R>,
  networkMode: 'online' | 'always' = 'online',
  /** Takes the answer into the cache before the lists are read again. */
  keep?: (qc: QueryClient, answer: R) => void,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    networkMode,
    onSuccess: (answer) => {
      keep?.(qc, answer);
      qc.invalidateQueries({ queryKey: ideaKeys.all });
      qc.invalidateQueries({ queryKey: ['tickets'] });
      qc.invalidateQueries({ queryKey: ['ticket'] });
    },
    onError: (e) => {
      // somebody was faster: show what they did
      const { code } = ideaRuleError(e);
      if (code === 'moved_since' || code === 'owner_only') qc.invalidateQueries({ queryKey: ideaKeys.all });
    },
  });
}

export interface NewIdea {
  title: string;
  description?: string;
  projectId?: string | null;
  tags?: string[];
  source?: IdeaSource;
  sourceRef?: IdeaSourceRef;
  /** Written in Quick add; the idea's activity says so. */
  quick?: boolean;
}

/** A dialog that saves cannot be closed until the server answers: after this it is told that none came. */
const SAVE_TIMEOUT_MS = 120_000;

/** Mutation: add an idea to the Inbox. */
export function useCreateIdea() {
  return useIdeaMutation(
    async (data: NewIdea) => (await client.post<Idea>(BASE, data, { timeout: SAVE_TIMEOUT_MS })).data,
    SEND_NOW.networkMode,
  );
}

export interface StageMove {
  id: string;
  to: IdeaStage;
  /** The stage the decision was made in: the server refuses it when the idea has left that stage since. */
  from?: IdeaStage;
  parkUntil?: string;
  parkNote?: string;
  archiveReason?: ArchiveReason;
  archiveNote?: string;
  force?: boolean;
  via?: string;
  projectId?: string;
  /** Yes to a `projectId` the person can only view. */
  acceptViewOnly?: boolean;
  /** Takes the idea out of its project ("No project"). */
  clearProject?: boolean;
  tags?: string[];
}

/** Move an idea to another stage (Keep, Park, Archive, Restore, drag). */
export function useMoveIdea() {
  return useIdeaMutation(
    async ({ id, ...body }: StageMove) => (await client.post<Idea>(`${BASE}/${id}/stage`, body)).data,
    SEND_NOW.networkMode,
  );
}

/**
 * Mutation: take back the stage moves of some ideas, one after the other. It never throws: the answer says how many
 * came back and why the others did not.
 * @param moves - Each idea with the `stageChangedAt` its move answered with; a later move is then left alone.
 */
export function useUndoIdeaMoves() {
  return useIdeaMutation(async (moves: { id: string; at: string | null }[]) => {
    const refused: (IdeaRuleError & { id: string })[] = [];
    for (const { id, at } of moves) {
      try {
        await client.post<Idea>(`${BASE}/${id}/undo`, undefined, { params: at ? { at } : undefined });
      } catch (e) {
        refused.push({ id, ...ideaRuleError(e) });
      }
    }
    return { undone: moves.length - refused.length, refused };
  });
}

/**
 * Mutation: park several ideas until the same date; answers with the ones it parked.
 * @param from - The stage they were in: one that has left it since is left alone.
 */
export function useParkMany() {
  return useIdeaMutation(
    async (v: { ids: string[]; from?: IdeaStage; parkUntil: string; parkNote?: string }) =>
      (await client.post<Idea[]>(`${BASE}/park-many`, v)).data,
    SEND_NOW.networkMode,
  );
}

/** Mutation: merge an idea into another; its text and votes go there. */
export function useMergeIdea() {
  return useIdeaMutation(
    async ({ id, ...body }: { id: string; intoId: string; from?: IdeaStage }) =>
      (await client.post<Idea>(`${BASE}/${id}/merge`, body)).data,
    SEND_NOW.networkMode,
  );
}

/** Mutation: undo the merge of `sourceId` into an idea (within 10 minutes); answers with that idea. */
export function useUndoMerge() {
  return useIdeaMutation(
    async (v: { targetId: string; sourceId: string }) =>
      (await client.post<Idea>(`${BASE}/${v.targetId}/undo-merge`, undefined, { params: { source: v.sourceId } })).data,
  );
}

/** Mutation: add or remove your "I want this" on an idea. */
export function useVote() {
  return useIdeaMutation(
    async (v: { id: string; on?: boolean; voter?: string }) =>
      (await client.post<Idea>(`${BASE}/${v.id}/vote`, { on: v.on ?? true, voter: v.voter })).data,
  );
}

export interface PagePatch {
  body?: string;
  details?: string;
  title?: string;
  tags?: string[];
  owner?: string | null;
  effortGuess?: string | null;
  workspaceRetention?: 'open_then_30' | '30_days' | 'forever';
  ai?: boolean;
  /** The `bodyRev` that `body` was written on: the server refuses the save if the page moved on. */
  baseRev?: number;
  /** A version of the page text that was not kept, recorded in the activity. */
  setAside?: string;
}

/** Mutation: edit the page text, title, tags, owner, effort guess or workspace retention of an idea. */
export function useEditIdeaPage() {
  return useIdeaMutation(
    async ({ id, ...body }: PagePatch & { id: string }) => (await client.patch<Idea>(`${BASE}/${id}/page`, body)).data,
    // sent even when the browser says it is offline: a save must fail and be seen to fail, not wait unsaid
    'always',
    // the page it answers with is shown at once: a read that fails must not leave the old text up
    (qc, idea) => {
      if (idea?.id) qc.setQueryData(ideaKeys.one(idea.id), idea);
    },
  );
}

/** Mutation: give an idea a project, move it, or take it out of its project. */
export function useSetIdeaProject() {
  return useIdeaMutation(
    // `acceptViewOnly`: the person was told they cannot change the idea or move it back after this
    async (v: { id: string; projectId: string | null; acceptViewOnly?: boolean }) =>
      (
        await client.put<Idea>(`${BASE}/${v.id}/project`, {
          projectId: v.projectId,
          ...(v.acceptViewOnly && { acceptViewOnly: true }),
        })
      ).data,
    SEND_NOW.networkMode,
  );
}

/** Mutation: answer "Did it work as expected?" on a shipped idea. */
export function useRecordOutcome() {
  return useIdeaMutation(
    async (v: { id: string; outcome: 'worked' | 'partly' | 'no'; note?: string }) =>
      (await client.post<Idea>(`${BASE}/${v.id}/outcome`, { outcome: v.outcome, note: v.note })).data,
  );
}

/** Mutation: delete an idea for good. */
export function useDeleteIdea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => client.delete(`${BASE}/${id}`),
    onSuccess: (_r, id) => {
      // the deleted idea's own queries (page, comments, log, …) are not refetched: they would answer 404 while its
      // page is still open. Removing them would not help: the open page would make them again and fetch. They are
      // dropped from the cache once nothing uses them.
      const own = (key: readonly unknown[]) => key[0] === 'ideas' && key[2] === id;
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'ideas' && !own(q.queryKey) });
      qc.invalidateQueries({ queryKey: ['tickets'] });
      qc.invalidateQueries({ queryKey: ['ticket'] });
    },
  });
}

// assumptions

/** Mutation: add an assumption to an idea. */
export function useAddAssumption() {
  return useIdeaMutation(
    async (v: { id: string; text: string; impact?: AssumptionImpact; ai?: boolean }) =>
      (
        await client.post<Idea>(`${BASE}/${v.id}/assumption-records`, {
          text: v.text,
          impact: v.impact ?? 'medium',
          ai: v.ai,
        })
      ).data,
  );
}

/** Mutation: change an assumption's text, impact, status or test ticket. */
export function useEditAssumption() {
  return useIdeaMutation(
    async ({
      id,
      assumptionId,
      ...body
    }: {
      id: string;
      assumptionId: string;
      text?: string;
      impact?: AssumptionImpact;
      status?: AssumptionState;
      testTicketId?: string | null;
    }) => (await client.patch<Idea>(`${BASE}/${id}/assumption-records/${assumptionId}`, body)).data,
  );
}

/** Mutation: delete an assumption and its evidence. */
export function useDeleteAssumption() {
  return useIdeaMutation(
    async (v: { id: string; assumptionId: string }) =>
      (await client.delete<Idea>(`${BASE}/${v.id}/assumptions/${v.assumptionId}`)).data,
  );
}

/** Mutation: create a ticket that tests an assumption, linked both ways. */
export function useCreateTestTicket() {
  return useIdeaMutation(
    (v: { id: string; assumptionId: string; title?: string; assignee?: string; test?: string }) =>
      // one key for the assumption, whichever of the screens' buttons asked: a second press makes nothing new
      sendKeyed(
        keySlot(`test-ticket:${v.id}:${v.assumptionId}`),
        async (requestKey) =>
          (
            await client.post<{ idea: Idea; ticket: Ticket }>(
              `${BASE}/${v.id}/assumption-records/${v.assumptionId}/test-ticket`,
              { title: v.title, assignee: v.assignee, test: v.test, requestKey },
              { timeout: SAVE_TIMEOUT_MS },
            )
          ).data,
      ),
    SEND_NOW.networkMode,
  );
}

/** Mutation: answer what a test showed: validated, disproved or not sure. */
export function useResolveAssumption() {
  return useIdeaMutation(
    async (v: { id: string; assumptionId: string; outcome: 'validated' | 'disproved' | 'unsure' }) =>
      (await client.post<Idea>(`${BASE}/${v.id}/assumption-records/${v.assumptionId}/resolve`, { outcome: v.outcome }))
        .data,
  );
}

// evidence, comments, log

/** Mutation: attach a piece of evidence to one or more assumptions. */
export function useAddEvidence() {
  return useIdeaMutation(
    async (v: { id: string; assumptionIds: string[]; kind: EvidenceKind; ref: string; title?: string }) =>
      (
        await client.post<Idea>(`${BASE}/${v.id}/evidence`, {
          assumptionIds: v.assumptionIds,
          kind: v.kind,
          ref: v.ref,
          // the server takes 300 characters; a page can title a link with more
          title: [...(v.title ?? '')].slice(0, 300).join(''),
        })
      ).data,
  );
}

/** Mutation: remove a piece of evidence. */
export function useDeleteEvidence() {
  return useIdeaMutation(
    async (v: { id: string; evidenceId: string }) =>
      (await client.delete<Idea>(`${BASE}/${v.id}/evidence/${v.evidenceId}`)).data,
  );
}

/** Mutation: comment on an idea. */
export function useAddComment() {
  return useIdeaMutation(
    async (v: { id: string; body: string; ai?: boolean }) =>
      (await client.post<IdeaComment>(`${BASE}/${v.id}/comments`, { body: v.body, ai: v.ai })).data,
  );
}

/** Mutation: edit a comment of an idea. */
export function useEditComment() {
  return useIdeaMutation(
    async (v: { id: string; commentId: string; body: string }) =>
      (await client.patch<IdeaComment>(`${BASE}/${v.id}/comments/${v.commentId}`, { body: v.body })).data,
  );
}

/** Mutation: delete a comment of an idea. */
export function useDeleteComment() {
  return useIdeaMutation(async (v: { id: string; commentId: string }) =>
    client.delete(`${BASE}/${v.id}/comments/${v.commentId}`),
  );
}

/** Mutation: add an entry to the research log. */
export function useAddLogEntry() {
  return useIdeaMutation(
    async (v: {
      id: string;
      kind: LogKind;
      body: string;
      assumptionId?: string | null;
      attachments?: { name: string; url: string }[];
      ticketId?: string | null;
      ai?: boolean;
      /** The AI that wrote it, when `ai` is true: the entry is then in its name. */
      aiMember?: string;
    }) => {
      const { id, ...body } = v;
      return (await client.post<IdeaLogEntry>(`${BASE}/${id}/log`, body)).data;
    },
  );
}

/**
 * Mutation: write a text as a file in the idea's workspace folder. A file that is already there is kept (409
 * `file_exists`) unless `overwrite` is set.
 */
export function useSaveToWorkspace() {
  return useIdeaMutation(
    async (v: { id: string; path: string; content: string; overwrite?: boolean; aiMember?: string }) => {
      const { id, ...body } = v;
      return (await client.post<{ path: string; size: number }>(`${BASE}/${id}/workspace/save`, body)).data;
    },
  );
}

/** Mutation: edit, re-kind or pin a log entry. */
export function useEditLogEntry() {
  return useIdeaMutation(
    async ({
      id,
      entryId,
      ...body
    }: {
      id: string;
      entryId: string;
      body?: string;
      kind?: LogKind;
      pinned?: boolean;
      /** The attachments the entry is to have. */
      attachments?: { name: string; url: string }[];
    }) => (await client.patch<IdeaLogEntry>(`${BASE}/${id}/log/${entryId}`, body)).data,
  );
}

/** Mutation: delete a log entry. */
export function useDeleteLogEntry() {
  return useIdeaMutation(async (v: { id: string; entryId: string }) =>
    client.delete(`${BASE}/${v.id}/log/${v.entryId}`),
  );
}

/** Mutation: turn a log entry into evidence for an assumption. */
export function useLogAsEvidence() {
  return useIdeaMutation(
    async (v: { id: string; entryId: string; assumptionId: string }) =>
      (await client.post<Idea>(`${BASE}/${v.id}/log/${v.entryId}/evidence`, { assumptionId: v.assumptionId })).data,
  );
}

// promote

export interface PromoteRequest {
  id: string;
  projectId?: string | null;
  title?: string;
  type?: 'bug' | 'feature' | 'task' | 'chore';
  priority?: 'low' | 'medium' | 'high' | 'critical';
  status?: 'backlog' | 'todo' | 'in-progress' | 'review' | 'testing';
  description?: string;
  subTickets?: string[];
  acknowledgeNotReady?: boolean;
  workspace?: 'move' | 'copy' | 'leave';
  /** Yes to a second ticket although an earlier one of the idea still exists. */
  secondTicket?: boolean;
}

/** Mutation: create the ticket (and sub-tickets) from an idea. */
export function usePromoteIdea() {
  return useIdeaMutation(
    async ({ id, ...body }: PromoteRequest) =>
      (
        await client.post<{ idea: Idea; ticket: Ticket; subTickets: Ticket[] }>(`${BASE}/${id}/promote`, body, {
          timeout: SAVE_TIMEOUT_MS,
        })
      ).data,
    SEND_NOW.networkMode,
  );
}
