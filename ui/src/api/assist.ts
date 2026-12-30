import { useQuery } from '@tanstack/react-query';
import { client } from './client';
import type {
  AssigneeSuggestion,
  AssistDraft,
  AssistErrorBody,
  AssistState,
  BoardAction,
  BoardActionKind,
  BoardActions,
  BoardMode,
  Checkin,
  CheckinLine,
  Desk,
  ChatDetail,
  ChatMessage,
  Chat,
  ChatScope,
  HealthPanel,
  InsightChip,
  ScopeState,
  SimilarTicket,
} from '../types/assist';

export const assistKeys = {
  state: (projectId: string) => ['assist', 'state', projectId] as const,
  chats: (projectId: string, q: string) => ['assist', 'chats', projectId, q] as const,
  chat: (id: string) => ['assist', 'chat', id] as const,
  message: (id: string) => ['assist', 'message', id] as const,
  draft: (id: string) => ['assist', 'draft', id] as const,
  health: (projectId: string) => ['assist', 'health', projectId] as const,
  desk: (projectId: string, since: string) => ['assist', 'desk', projectId, since] as const,
  chips: (projectId: string) => ['assist', 'chips', projectId] as const,
  actions: (projectId: string) => ['assist', 'actions', projectId] as const,
  checkin: (ticketId: string) => ['assist', 'checkin', ticketId] as const,
  docDrafts: (projectId: string, docId: string) => ['assist', 'doc-drafts', projectId, docId] as const,
  scope: (kind: string, id: string) => ['assist', 'scope', kind, id] as const,
};

const ACTIVE_MSG = ['queued', 'thinking', 'streaming', 'rate_limited'];

/** "How it goes" on a ticket; the board announces a change, and the time it tells of moves on by itself. */
export function useCheckinLine(ticketId: string) {
  return useQuery({
    queryKey: assistKeys.checkin(ticketId),
    queryFn: async () => (await client.get<CheckinLine>(`/tickets/${ticketId}/ask-team`)).data,
    enabled: !!ticketId,
    refetchInterval: (q) => (q.state.data?.checkin?.state === 'asked' ? 5000 : 30000),
  });
}

/** Board AI state for a project: Board AI, features, budget, unseen insights (dock, settings, entry points). */
export function useAssistState(projectId: string | null | undefined) {
  return useQuery({
    queryKey: assistKeys.state(projectId ?? ''),
    queryFn: async () => (await client.get<AssistState>(`/projects/${projectId}/ai/assist`)).data,
    enabled: !!projectId,
    refetchInterval: 30000,
  });
}

/** The person's chats (B3). */
export function useChats(projectId: string, q: string, enabled = true) {
  return useQuery({
    queryKey: assistKeys.chats(projectId, q),
    queryFn: async () =>
      (
        await client.get<{ chats: Chat[]; count: number; monthCost: number; keepDays: number }>(
          `/projects/${projectId}/ai/assist/chats`,
          { params: { q: q || undefined } },
        )
      ).data,
    enabled: !!projectId && enabled,
  });
}

/** One chat; polls while an answer is being written. */
export function useChat(id: string | null) {
  return useQuery({
    queryKey: assistKeys.chat(id ?? ''),
    queryFn: async () => (await client.get<ChatDetail>(`/ai/assist/chats/${id}`)).data,
    enabled: !!id,
    refetchInterval: (q) => (q.state.data?.messages.some((m) => ACTIVE_MSG.includes(m.state)) ? 400 : false),
  });
}

/** One draft; polls while it is being written. */
export function useDraft(id: string | null | undefined) {
  return useQuery({
    queryKey: assistKeys.draft(id ?? ''),
    queryFn: async () => (await client.get<AssistDraft>(`/ai/assist/drafts/${id}`)).data,
    enabled: !!id,
    refetchInterval: (q) => (q.state.data?.status === 'pending' ? 500 : false),
  });
}

/** The Board health panel. */
export function useHealth(projectId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: assistKeys.health(projectId ?? ''),
    queryFn: async () => (await client.get<HealthPanel>(`/projects/${projectId}/ai/assist/health`)).data,
    enabled: !!projectId && enabled,
    refetchInterval: (q) => {
      if (q.state.data?.drafts.some((d) => d.status === 'pending')) return 600;
      // a round that is being made ends with an event; this is for a page that missed it
      return q.state.data?.rounds?.some((r) => r.kind === 'full' && !r.endedAt) ? 2000 : 60000;
    },
  });
}

/** The desk of Board AI. `since`: where "Done for you" starts; while it is not known nothing is read. */
export function useDesk(projectId: string | null | undefined, since: string | null) {
  return useQuery({
    queryKey: assistKeys.desk(projectId ?? '', since ?? ''),
    queryFn: async () =>
      (await client.get<Desk>(`/projects/${projectId}/board-ai`, { params: { since: since ?? undefined } })).data,
    enabled: !!projectId && !!since,
    placeholderData: (before) => before,
    refetchInterval: 60000,
  });
}

/** What Board AI changed and suggests on this board. */
export function useBoardActions(projectId: string | null | undefined) {
  return useQuery({
    queryKey: assistKeys.actions(projectId ?? ''),
    queryFn: async () => (await client.get<BoardActions>(`/projects/${projectId}/board-ai/actions`)).data,
    enabled: !!projectId,
    refetchInterval: 60000,
  });
}

/** Insight chips for board cards. */
export function useInsightChips(projectId: string | null | undefined) {
  return useQuery({
    queryKey: assistKeys.chips(projectId ?? ''),
    queryFn: async () => (await client.get<InsightChip[]>(`/projects/${projectId}/ai/assist/chips`)).data,
    enabled: !!projectId,
    refetchInterval: 60000,
  });
}

/**
 * The chat panel's state for one thing (a ticket, a page, an idea): what it reads, who answers, whether the person
 * may ask, and the cost of an answer or a run.
 */
export function useScopeState(scope: ChatScope | null, enabled = true) {
  return useQuery({
    queryKey: assistKeys.scope(scope?.kind ?? '', scope?.id ?? ''),
    queryFn: async () => (await client.get<ScopeState>(`/ai/scopes/${scope!.kind}/${scope!.id}`)).data,
    enabled: !!scope && enabled,
    refetchInterval: 20000,
  });
}

/** Drafts made for a doc (dashed blocks in the editor). */
export function useDocDrafts(projectId: string, docId: string | null | undefined) {
  return useQuery({
    queryKey: assistKeys.docDrafts(projectId, docId ?? ''),
    queryFn: async () =>
      (await client.get<AssistDraft[]>(`/projects/${projectId}/ai/assist/drafts`, { params: { doc_id: docId } })).data,
    enabled: !!projectId && !!docId,
    refetchInterval: (q) => (q.state.data?.some((d) => d.status === 'pending') ? 600 : false),
  });
}

/** The coded error a Board AI request failed with (not configured, over budget, viewer, conflict…). */
export function assistError(err: unknown): AssistErrorBody | null {
  const data = (err as { response?: { data?: AssistErrorBody } })?.response?.data;
  return data && typeof data === 'object' && 'code' in data ? data : null;
}

export const assistApi = {
  updateSettings: async (projectId: string, body: Record<string, unknown>) =>
    (await client.patch<AssistState>(`/projects/${projectId}/ai/assist`, body)).data,
  createChat: async (
    projectId: string,
    body: { scope: string; ticketId?: string | null; docId?: string | null; fresh?: boolean },
  ) => (await client.post<ChatDetail>(`/projects/${projectId}/ai/assist/chats`, body)).data,
  patchChat: async (
    id: string,
    body: { scope?: string; ticketId?: string | null; docId?: string | null; includeDoc?: string },
  ) => (await client.patch<ChatDetail>(`/ai/assist/chats/${id}`, body)).data,
  deleteChat: async (id: string) => {
    await client.delete(`/ai/assist/chats/${id}`);
  },
  /** Tell the board this chat is open and in front of its owner (every ~15 s): a run that ends meanwhile sends no "AI finished". */
  seen: async (id: string) => {
    await client.post(`/ai/assist/chats/${id}/seen`);
  },
  /** The person's saved chat about one thing (created on first use), or a fresh one. Private to the asker. */
  scopeChat: async (scope: ChatScope, fresh = false) =>
    (await client.post<ChatDetail>(`/ai/scopes/${scope.kind}/${scope.id}/chat`, { fresh })).data,
  send: async (
    chatId: string,
    body: {
      text: string;
      draft?: boolean;
      sendAll?: boolean;
      docIds?: string[];
      filters?: Record<string, unknown>;
      /** Kept for the old API shape: the chat no longer has modes (a ticket's team answers, the assistant answers otherwise). */
      mode?: 'ask' | 'work';
      memberId?: string | null;
      memberForm?: Record<string, unknown>;
    },
  ) => (await client.post<{ user: ChatMessage; ai: ChatMessage }>(`/ai/assist/chats/${chatId}/messages`, body)).data,
  /** Share a ticket chat answer with the team as a comment (the AI badge, who asked). */
  postAsComment: async (messageId: string, text?: string) =>
    (
      await client.post<{ commentId: string; ticketId: string }>(`/ai/assist/messages/${messageId}/post-comment`, {
        text,
      })
    ).data,
  /** "Undo all": put back what the answer changed; what someone else changed since is left and named. */
  undo: async (messageId: string) => (await client.post<ChatMessage>(`/ai/assist/messages/${messageId}/undo`)).data,
  stop: async (messageId: string) => (await client.post<ChatMessage>(`/ai/assist/messages/${messageId}/stop`)).data,
  feedback: async (messageId: string, thumb: 'up' | 'down' | null, reason = '') =>
    (await client.post<ChatMessage>(`/ai/assist/messages/${messageId}/feedback`, { thumb, reason })).data,
  retry: async (messageId: string, sendAll = false, goOn = false) =>
    (await client.post<ChatMessage>(`/ai/assist/messages/${messageId}/retry`, { sendAll, continue: goOn })).data,
  discard: async (id: string) => (await client.post<AssistDraft>(`/ai/assist/drafts/${id}/discard`)).data,
  cancel: async (id: string) => (await client.post<AssistDraft>(`/ai/assist/drafts/${id}/cancel`)).data,
  regenerate: async (id: string, body: { feedback?: string; field?: string; allowMore?: boolean } = {}) =>
    (await client.post<AssistDraft>(`/ai/assist/drafts/${id}/regenerate`, body)).data,
  edit: async (id: string, payload: Record<string, unknown>) =>
    (await client.patch<AssistDraft>(`/ai/assist/drafts/${id}`, { payload })).data,
  similar: async (projectId: string, text: string) =>
    (await client.get<SimilarTicket[]>(`/projects/${projectId}/ai/assist/similar`, { params: { text } })).data,
  assignees: async (projectId: string, params: { text?: string; ticketId?: string }) =>
    (
      await client.get<AssigneeSuggestion[]>(`/projects/${projectId}/ai/assist/assignees`, {
        params: { text: params.text, ticket_id: params.ticketId },
      })
    ).data,
  /** Yes to a suggestion; `always` sets its kind to "Does it" when the change worked. */
  /** `confirmed`: the person was asked once more, so a team may start. */
  boardYes: async (id: string, always = false, confirmed = false) =>
    (await client.post<BoardAction>(`/board-ai/actions/${id}/yes`, { always, confirmed })).data,
  /** "Ask the team": looks and asks at once. */
  askTeam: async (ticketId: string) => (await client.post<Checkin>(`/tickets/${ticketId}/ask-team`)).data,
  boardNo: async (id: string) => (await client.post<BoardAction>(`/board-ai/actions/${id}/no`)).data,
  /** Takes a change back; `learned` is the kind that went back to "Asks me" by it. */
  boardUndo: async (id: string, confirmed = false) => {
    const url = `/board-ai/actions/${id}/undo`;
    return (await client.post<{ action: BoardAction; learned: BoardActionKind | null }>(url, { confirmed })).data;
  },
  runHealth: async (projectId: string) => (await client.post(`/projects/${projectId}/ai/assist/health/run`)).data,
  /** Notes that the person looks at the desk and returns when they did before. */
  visit: async (projectId: string) =>
    (await client.post<{ since: string | null }>(`/projects/${projectId}/board-ai/visit`)).data,
  /** One of the three choices. `first`: from the first look, where the choice of somebody else stands. */
  choose: async (projectId: string, mode: BoardMode, first: boolean) => {
    await client.post(`/projects/${projectId}/board-ai/choose`, { mode, first });
  },
  healthSeen: async (projectId: string) => {
    await client.post(`/projects/${projectId}/ai/assist/health/seen`);
  },
  snoozeAll: async (projectId: string) => {
    await client.post(`/projects/${projectId}/ai/assist/health/snooze-all`);
  },
  insight: async (id: string, action: 'act' | 'snooze' | 'dismiss' | 'restore', hours = 24) =>
    (await client.post(`/ai/assist/insights/${id}/${action}`, { hours })).data,
};
