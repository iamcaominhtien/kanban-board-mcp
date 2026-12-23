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
  /** A call of this AI is open now, so a comment sent reaches it at once. */
  waiting?: boolean;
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
  // one session per copy: after a disconnect, the next copied command may listen again
  const session = Math.random().toString(36).slice(2, 12);
  const replyHint =
    kind === 'canvas'
      ? `reply to each \`thread_id\` via Kanban MCP (or REST \`POST ${origin}/canvases/threads/<thread_id>/replies\` with \`{"body":"...","author":"<your AI name>","is_ai":true}\`)`
      : `reply to each \`thread_id\` via Kanban MCP`;
  return [
    `Listen to my comments on Kanban ${kind} \`${id}\` (${origin}).`,
    `1. Run this as a background command, with your own AI name, one word, in agent= (curl.exe in PowerShell): \`curl -sS --noproxy 127.0.0.1,localhost "${origin}/comment-streams/${kind}/${id}/listen?agent=AI&session=${session}"\`. It returns when I send comments.`,
    `2. When it returns \`events\`, ${replyHint}, then run it again. If it returns \`disconnected: true\` (\`do_not_reconnect: true\`), stop listening and do not run this command again.`,
  ].join('\n');
}
