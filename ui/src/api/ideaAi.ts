import { useIsMutating, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { client } from './client';
import { ideaKeys, ideaRuleError } from './ideas';
import type { ArchiveReason, AssumptionImpact, IdeaScope, IdeaStage, SimilarItem } from '../types/idea';

const BASE = '/api/idea-ai';

export interface IdeaAiSettings {
  enabled: boolean;
  triageAdvice: boolean;
  weeklyGrooming: boolean;
  ask: boolean;
  readDocs: boolean;
  readRepo: boolean;
  dailyCap: number;
}

/** Whether AI help can answer now, and the switches behind it. */
export interface IdeaAiStatus {
  state: 'on' | 'off' | 'unavailable' | 'cap';
  message: string;
  settings: IdeaAiSettings;
  member: string | null;
  /** Who answers, as the Shape panel names it: the AI team, else "Claude Code". */
  runner?: string;
  spentToday: number;
  cap: number;
  /** An idea with no project: no repository to read, so no effort guess. */
  limited: boolean;
  hints: Record<'advice' | 'shape' | 'exists' | 'grooming' | 'ask' | 'ticket', number>;
}

export interface IdeaAdvice {
  id: string;
  ideaId: string;
  /** `none`: the AI read the idea and had no suggestion ("No suggestion: not sure", IAI-1); listed only on request. */
  action: 'keep' | 'park' | 'merge' | 'archive' | 'none';
  reason: string;
  confidence: 'high' | 'medium' | 'low';
  targetId: string | null;
  targetTitle: string | null;
  archiveReason: ArchiveReason | null;
  parkDays: number | null;
  cost: number;
  createdAt: string;
  /** The idea changed after the AI read it, or the idea to merge into is not open any more. */
  stale: boolean;
  /** Set when the idea to merge into has left the open ideas (then `stale` too). */
  targetGone?: boolean;
  /** Set when the reasons were left out because this person cannot open what they were made from. */
  hidden?: boolean;
  /** The short points behind the action; empty for older advice and for a person who may not read its sources. */
  reasons?: string[];
  /** How many ideas and Docs pages the AI was given; no count for older advice. */
  ideasRead?: number | null;
  docsRead?: number;
  /** How alike the idea and the one to merge into are, 0 to 1. */
  similarity?: number | null;
  targetStage?: IdeaStage | null;
  targetVotes?: number;
}

export interface ShapeResult {
  kind: 'problem' | 'assumptions' | 'tests' | 'effort' | 'exists' | 'ask';
  ai: true;
  member: string;
  memberId: string;
  cost: number;
  model?: string;
  problem?: string;
  idea?: string;
  assumptions?: { text: string; impact: AssumptionImpact; cheapestTest: string }[];
  tests?: { assumptionId: string; test: string }[];
  effort?: string;
  why?: string;
  files?: string[];
  summary?: string;
  items?: ExistingItem[];
  found?: SimilarItem[];
  answer?: string;
}

/** One thing "Check what already exists" found. `kind` is what the board knows it as; `other` is nothing on it. */
export interface ExistingItem {
  id: string;
  title: string;
  why: string;
  kind: 'idea' | 'ticket' | 'doc' | 'repo' | 'other';
}

/** A next step an Ask answer offers (IAI-3). "Create test ticket" opens the create dialog filled in; nothing is made
 * until the person creates it there. */
export interface AskAction {
  kind: 'create_test_ticket' | 'open_idea';
  ideaId: string;
  ideaTitle: string;
  assumptionId?: string;
  assumptionText?: string;
  title?: string;
}

/** An idea, ticket or Docs page an answer used, with the board's own title. */
export interface AskSource {
  /** Absent in answers from before sources had kinds: an idea. */
  kind?: 'idea' | 'ticket' | 'doc';
  id: string;
  title: string;
  stage?: IdeaStage;
  status?: string;
}

export interface AskResult {
  answer: string;
  sources: AskSource[];
  assumptionsRead?: number;
  /** Absent in answers from before IAI-3. */
  actions?: AskAction[];
  ideasRead: number;
  member: string;
  cost: number;
}

export interface PreparedTicket {
  title: string;
  description: string;
  acceptanceCriteria: string[];
  subTickets: string[];
  member: string;
  cost: number;
}

/** What the Review of a finding opens. */
export interface DigestTarget {
  type: 'idea' | 'ticket';
  id: string;
  title: string;
}

/** One finding of a digest: "stale", "merge", "tests", "parked" or "waiting". */
export interface DigestItem {
  kind: string;
  ideaIds: string[];
  text: string;
  /** Absent in digests of an older app. */
  targets?: DigestTarget[];
}

export interface IdeaDigest {
  id: string;
  projectId: string | null;
  text: string;
  items: DigestItem[];
  /** The AI added a sentence. */
  ai: boolean;
  cost: number;
  ideasRead: number;
  createdAt: string;
}

const key = {
  status: (projectId: string | null) => ['ideas', 'ai', 'status', projectId ?? ''] as const,
  advice: (ids: string[], includeNone = false) =>
    (includeNone ? ['ideas', 'ai', 'advice', ids, 'with-none'] : ['ideas', 'ai', 'advice', ids]) as readonly unknown[],
  digest: (projectId: string | null) => ['ideas', 'ai', 'digest', projectId ?? ''] as const,
};

/** Query: whether AI help is available for a project (null: ideas with no project). */
export function useIdeaAiStatus(projectId: string | null) {
  // while a switch is being saved, a refresh (the board refreshes on every server event) must not put the old value back
  const saving = useIsMutating({ mutationKey: ['idea-ai-settings'] }) > 0;
  return useQuery({
    queryKey: key.status(projectId),
    enabled: !saving,
    queryFn: async () =>
      (await client.get<IdeaAiStatus>(`${BASE}/status`, { params: { project_id: projectId ?? undefined } })).data,
  });
}

/** Mutation: change the AI switches of a project; the switch moves at once and goes back if the server refuses. */
export function useUpdateIdeaAiSettings(projectId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ['idea-ai-settings'],
    mutationFn: async (patch: Partial<IdeaAiSettings>) =>
      (await client.put<IdeaAiStatus>(`${BASE}/settings`, patch, { params: { project_id: projectId ?? undefined } }))
        .data,
    onMutate: (patch) => {
      void qc.cancelQueries({ queryKey: key.status(projectId) });
      const before = qc.getQueryData<IdeaAiStatus>(key.status(projectId));
      if (before) qc.setQueryData(key.status(projectId), { ...before, settings: { ...before.settings, ...patch } });
      return { before };
    },
    onError: (_e, _patch, ctx) => ctx?.before && qc.setQueryData(key.status(projectId), ctx.before),
    onSuccess: (data) => qc.setQueryData(key.status(projectId), data),
  });
}

/** The open triage advice of some ideas; with `includeNone` also the ideas the AI was not sure about. */
export async function readAdvice(ideaIds: string[], includeNone = true): Promise<IdeaAdvice[]> {
  const params = includeNone ? { idea_ids: ideaIds, include_none: true } : { idea_ids: ideaIds };
  return (await client.get<IdeaAdvice[]>(`${BASE}/advice`, { params, paramsSerializer: { indexes: null } })).data;
}

/** Query: the open triage advice of some ideas; with `includeNone` also the ideas the AI was not sure about. */
export function useIdeaAdvice(ideaIds: string[], enabled: boolean, includeNone = false) {
  return useQuery({
    queryKey: key.advice(ideaIds, includeNone),
    enabled: enabled && ideaIds.length > 0,
    queryFn: () => readAdvice(ideaIds, includeNone),
  });
}

/** The most ideas one advice request takes. */
export const ADVICE_CHUNK = 30;

/** What came of asking for advice on any number of ideas. */
export interface AdviceOutcome {
  advice: IdeaAdvice[];
  /** Ids the AI read and was not sure about. */
  none: string[];
  errors: { ideaId: string; code: string; message: string }[];
  /** The ids with no advice because a request failed: ask these again. */
  left: string[];
  /** Why the requests stopped before the end, when one was refused or did not come back. */
  stopped?: { code: string; message: string };
}

/**
 * Mutation: read Inbox ideas and suggest Keep, Park, Merge or Archive for each, `ADVICE_CHUNK` ideas at a time.
 * Nothing is applied. It does not throw: what was received stays, and what failed is in the outcome.
 */
export function useRequestAdvice() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['ideas', 'ai'] });
    qc.invalidateQueries({ queryKey: ideaKeys.counts });
  };
  return useMutation({
    mutationFn: async (v: { ids: string[]; onProgress?: (done: number) => void }): Promise<AdviceOutcome> => {
      const out: AdviceOutcome = { advice: [], none: [], errors: [], left: [] };
      for (let at = 0; at < v.ids.length; at += ADVICE_CHUNK) {
        const ideaIds = v.ids.slice(at, at + ADVICE_CHUNK);
        v.onProgress?.(at);
        try {
          const res = (
            await client.post<Omit<AdviceOutcome, 'left'> & { unread?: string[] }>(`${BASE}/advice`, { ideaIds })
          ).data;
          out.advice.push(...res.advice);
          out.none.push(...res.none);
          out.errors.push(...res.errors);
          out.left.push(...res.errors.map((e) => e.ideaId));
          refresh();
          // the server stopped part way: what it had read is here, the rest is left
          if (res.stopped) {
            out.stopped = res.stopped;
            out.left.push(...(res.unread ?? []), ...v.ids.slice(at + ADVICE_CHUNK));
            break;
          }
        } catch (e) {
          out.stopped = ideaRuleError(e);
          out.left.push(...v.ids.slice(at));
          break;
        }
      }
      return out;
    },
    onSettled: refresh,
  });
}

/** Mutation: mark a piece of advice accepted or ignored. */
export function useAdviceState() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; state: 'accepted' | 'ignored' }) =>
      (await client.post(`${BASE}/advice/${v.id}/state`, { state: v.state })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ideas', 'ai', 'advice'] }),
  });
}

export interface ShapeRequest {
  ideaId: string;
  kind: ShapeResult['kind'];
  question?: string;
  /** What was asked in the same panel before, oldest first, so a follow-up is understood. */
  earlier?: { question: string; answer: string }[];
  /** Names the request so Stop can end it (IP-16). */
  requestId?: string;
}

/** The Shape request ("Shape with AI"): drafts come back, nothing is changed. */
export async function requestShape(v: ShapeRequest): Promise<ShapeResult> {
  return (await client.post<ShapeResult>(`${BASE}/shape`, v)).data;
}

/** Stop a running Shape request; false when it had already ended. */
export async function stopShape(requestId: string): Promise<boolean> {
  return (await client.post<{ stopped: boolean }>(`${BASE}/shape/${encodeURIComponent(requestId)}/stop`)).data.stopped;
}

/** A fresh id for a Shape request. */
export function newRequestId(): string {
  return `shape-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** What a person changed in a draft before adding it; a field left out is as the AI wrote it. */
export interface ShapeEdit {
  problem?: string;
  idea?: string;
  assumptions?: { text: string; impact: AssumptionImpact }[];
  /** By assumption id. */
  tests?: Record<string, string>;
  effort?: string;
}

/** What was done with an answer, so that nothing is saved or posted twice when the panel is opened again. */
export interface AiSaved {
  savedAs?: string;
  logged?: 'research' | 'finding';
  logging?: boolean;
  posted?: boolean;
  posting?: boolean;
}

/** One question to Shape with AI and what came of it. */
export interface ShapeTurn {
  id: number;
  kind: ShapeResult['kind'];
  /** What the person pressed, shown as their message. */
  title: string;
  question?: string;
  result?: ShapeResult;
  error?: string;
  /** Stopped by the person (IP-16): nothing was drafted. */
  stopped?: boolean;
  requestId?: string;
  startedAt?: number;
  /** What the AI could read when it was asked, to know which answers may be sent again. */
  reads?: { docs: boolean; repo: boolean };
  /** The project the idea was in when it was asked. */
  projectId?: string | null;
  /** What of the draft was already added, so that nothing is added twice. */
  added?: string[];
  /** What of the draft is being saved now: it cannot be sent again, and is not yet added. */
  pending?: string[];
  edit?: ShapeEdit;
  editing?: boolean;
  /** For an answer: where it was saved and posted. */
  saved?: AiSaved;
  /** Asked for on Keep and not shown yet: the idea opens with the panel. */
  unseen?: boolean;
}

/**
 * Where the Shape conversation of an idea is kept (in memory for this session): it outlives the panel, so closing it,
 * or an answer that arrives while it is closed, loses nothing.
 */
export const keptKey = (ideaId: string) => ['ideas', 'ai', 'kept-suggestions', ideaId] as const;

/** Change the conversation of an idea. */
export function writeShapeTurns(qc: QueryClient, ideaId: string, change: (all: ShapeTurn[]) => ShapeTurn[]) {
  // nothing may collect it while the panel is closed
  qc.setQueryDefaults(keptKey(ideaId), { gcTime: Infinity });
  qc.setQueryData<ShapeTurn[]>(keptKey(ideaId), (all) => change(all ?? []));
}

/** The conversation of an idea as it is now. */
export const readShapeTurns = (qc: QueryClient, ideaId: string): ShapeTurn[] =>
  qc.getQueryData<ShapeTurn[]>(keptKey(ideaId)) ?? [];

/** Query: the Shape conversation of an idea. */
export function useShapeTurns(ideaId: string): ShapeTurn[] {
  return (
    useQuery({
      queryKey: keptKey(ideaId),
      queryFn: async () => [] as ShapeTurn[],
      enabled: false,
      staleTime: Infinity,
      gcTime: Infinity,
    }).data ?? []
  );
}

/** What a Shape request on an idea would be given to read. */
export interface ShapeReading {
  docs: number;
  tickets: number;
  /** The name of the folder whose file names are listed; null when none would be. */
  repo: string | null;
}

/** Query: the counts of the "Reading" chips; `reads` are the switches, so that a change asks again. */
export function useShapeReading(ideaId: string, reads: string, enabled: boolean) {
  return useQuery({
    queryKey: ['ideas', 'ai', 'reading', ideaId, reads],
    enabled,
    // a search through every ticket and page: not asked again each time the panel is opened
    staleTime: 60_000,
    queryFn: async () => (await client.get<ShapeReading>(`${BASE}/reading/${encodeURIComponent(ideaId)}`)).data,
  });
}

/** Query: what a running request has done so far, asked every second while it runs. */
export function useShapeProgress(requestId: string | undefined) {
  return useQuery({
    queryKey: ['shape-progress', requestId ?? ''],
    enabled: !!requestId,
    refetchInterval: 1000,
    queryFn: async () =>
      (
        await client.get<{ steps?: string[]; cost?: number | null }>(
          `${BASE}/shape/${encodeURIComponent(requestId ?? '')}/progress`,
        )
      ).data,
  });
}

/** Mutation: draft the ticket text, acceptance criteria and a split for the Promote dialog. */
export function usePrepareTicket() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ideaId: string) =>
      (await client.post<PreparedTicket>(`${BASE}/prepare-ticket`, { ideaId })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ideas', 'ai', 'status'] }),
  });
}

/** Mutation: ask a question about the ideas in view. */
export function useAskIdeas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      signal,
      ...v
    }: {
      question: string;
      projectId?: string;
      scope: IdeaScope;
      signal?: AbortSignal;
    }) => (await client.post<AskResult>(`${BASE}/ask`, v, { signal })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ideas', 'ai', 'status'] }),
  });
}

/** Query: the newest weekly digest. */
export function useIdeaDigest(projectId: string | null) {
  return useQuery({
    queryKey: key.digest(projectId),
    queryFn: async () =>
      (await client.get<IdeaDigest | null>(`${BASE}/digest`, { params: { project_id: projectId ?? undefined } })).data,
  });
}

/** Mutation: write the digest now. */
export function useRunDigest(projectId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => (await client.post<IdeaDigest>(`${BASE}/digest/run`, { projectId })).data,
    onSuccess: (d) => qc.setQueryData(key.digest(projectId), d),
  });
}
