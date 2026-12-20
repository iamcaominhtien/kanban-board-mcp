import { useQuery, useQueryClient } from '@tanstack/react-query';
import { client } from './client';
import { resolveOrigin } from './resolveOrigin';

export type StreamTargetKind = 'canvas' | 'doc';
export type StreamDeliveryMode = 'batch' | 'realtime';
export type StreamSubscriberStatus = 'listening' | 'working';

export interface StreamCommentEvent {
  id: string;
  targetKind: StreamTargetKind;
  targetId: string;
  threadId: string;
  commentId: string | null;
  author: string;
  body: string;
  boardId: string | null;
  quote: string | null;
  isReply: boolean;
  createdAt: string;
}

export interface StreamSubscriber {
  id: string;
  agentName: string;
  sessionId: string | null;
  status: StreamSubscriberStatus;
  connectedAt: string;
  queuedCount: number;
  activeThreadIds: string[];
}

export interface CommentStreamState {
  targetKind: StreamTargetKind;
  targetId: string;
  mode: StreamDeliveryMode;
  subscribers: StreamSubscriber[];
  pending: StreamCommentEvent[];
  pendingCount: number;
}

export const streamKeys = {
  one: (kind: StreamTargetKind, id: string) => ['comment-streams', kind, id] as const,
};

/** Read the live comment stream state for a canvas or doc page. */
export async function getCommentStream(kind: StreamTargetKind, id: string): Promise<CommentStreamState> {
  return (await client.get<CommentStreamState>(`/comment-streams/${kind}/${encodeURIComponent(id)}`)).data;
}

/** Switch delivery mode between `batch` (default) and `realtime`. */
export async function setCommentStreamMode(
  kind: StreamTargetKind,
  id: string,
  mode: StreamDeliveryMode,
): Promise<CommentStreamState> {
  return (await client.patch<CommentStreamState>(`/comment-streams/${kind}/${encodeURIComponent(id)}`, { mode })).data;
}

/** Flush all pending batch comments to connected AI subscribers (or one specific subscriber). */
export async function flushCommentStream(
  kind: StreamTargetKind,
  id: string,
  subscriberId?: string,
): Promise<{ delivered: number; subscribers: number }> {
  return (
    await client.post<{ delivered: number; subscribers: number }>(
      `/comment-streams/${kind}/${encodeURIComponent(id)}/flush`,
      subscriberId ? { subscriberId } : {},
    )
  ).data;
}

/** Disconnect an AI subscriber from a target stream. */
export async function disconnectStreamSubscriber(kind: StreamTargetKind, id: string, subId: string): Promise<void> {
  await client.delete(`/comment-streams/${kind}/${encodeURIComponent(id)}/subscribers/${encodeURIComponent(subId)}`);
}

/** Subscribe to live stream state (auto-invalidated by SSE + 15s fallback poll). */
export function useCommentStream(kind: StreamTargetKind, id: string | null | undefined) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: streamKeys.one(kind, id ?? ''),
    queryFn: () => getCommentStream(kind, id!),
    enabled: !!id,
    refetchInterval: 15000,
  });
  const refresh = () => {
    if (id) void qc.invalidateQueries({ queryKey: streamKeys.one(kind, id) });
  };
  return { ...query, refresh };
}

/** Build a short, self-contained prompt to paste into any AI chat so it listens and replies automatically. */
export function streamSubscribeSnippet(kind: StreamTargetKind, id: string): string {
  const origin = resolveOrigin() || window.location.origin;
  const replyHint =
    kind === 'canvas'
      ? `reply to each \`thread_id\` via Kanban MCP (or REST \`POST ${origin}/canvases/threads/<thread_id>/replies\` with \`{"body":"...","author":"<your AI name>","is_ai":true}\`)`
      : `reply to each \`thread_id\` via Kanban MCP`;
  return [
    `Listen to my comments on Kanban ${kind} \`${id}\` (${origin}) using your own AI name (e.g. Claude, Antigravity, Codex):`,
    `1. Subscribe once: \`POST ${origin}/comment-streams/${kind}/${id}/subscribe\` with \`{"agent_name":"<your AI name>"}\` to get \`subscriber.id\` ($SUB).`,
    `2. Run in background (waits indefinitely until a comment arrives): \`curl -s "${origin}/comment-streams/${kind}/${id}/subscribers/$SUB/wait?timeout=0"\``,
    `3. When it returns \`events\`, ${replyHint}, then start step 2 again. If it returns \`disconnected: true\` (\`do_not_reconnect: true\`), the user disconnected you intentionally — stop listening and do NOT re-subscribe.`,
  ].join('\n');
}
