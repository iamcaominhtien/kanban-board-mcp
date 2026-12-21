import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  addThread,
  canvasFailure,
  canvasKeys,
  canvasMarkdown,
  deleteComment,
  editComment,
  replyThread,
  setThreadStatus,
  type CanvasBoard,
  type CanvasDelivery,
  type CanvasThread,
} from '../../api/canvases';
import { useCommentStream } from '../../api/commentStreams';
import { actorInitials, actorName, relativeTime } from '../../utils/relativeTime';
import { toFriendly } from '../../utils/mentionText';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { useToast } from '../Toast';
import { CanvasIcon } from './CanvasIcon';
import { CanvasCommentComposer } from './CanvasCommentComposer';
import { useCanvasMentions } from './useCanvasMentions';
import styles from './Canvas.module.css';

export type CommentFilter = 'open' | 'resolved' | 'board' | 'mine' | 'ai';

interface Props {
  canvasId: string;
  title: string;
  threads: CanvasThread[];
  boards: CanvasBoard[];
  /** The board whose threads "Only this board" keeps. */
  boardId: string | null;
  selectedThread: string | null;
  onSelectThread: (id: string | null) => void;
  canComment: boolean;
  /** Who is looking, for "Only mine" and delete. */
  me: string;
  /** What became of the AI teams a new comment mentioned (the editor's pin box posts it), by thread. */
  notes?: Record<string, CanvasDelivery[]>;
  /** Start a new thread on the board in view (the large view has no pin tool). */
  newOnBoard?: boolean;
  /** Optional project id to enable [[Docs]] and #ticket suggestions in the composer. */
  projectId?: string | null;
  filters?: CommentFilter[];
  dark?: boolean;
}

const LABEL: Record<CommentFilter, string> = {
  open: 'Open',
  resolved: 'Resolved',
  board: 'Only this board',
  mine: 'Only mine',
  ai: 'Written by AI',
};

/** Whether a thread passes the filters. Open is on by default; the others narrow it. */
export function filterThreads(threads: CanvasThread[], on: Set<CommentFilter>, boardId: string | null, me: string) {
  return threads.filter((t) => {
    if (on.has('open') && !on.has('resolved') && t.status !== 'open') return false;
    if (on.has('resolved') && !on.has('open') && t.status !== 'resolved') return false;
    if (on.has('board') && t.boardId !== boardId) return false;
    if (on.has('mine') && t.createdBy !== me && !t.comments.some((c) => c.author === me)) return false;
    if (on.has('ai') && !t.byAi) return false;
    return true;
  });
}

/** Preserve single line breaks outside fenced code blocks so plain comments keep their line breaks in Markdown. */
function preserveLineBreaks(text: string): string {
  let fenced = false;
  return text
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
      return fenced || !line.trim() ? line : `${line}  `;
    })
    .join('\n');
}

const COLLAPSE_CHARS = 1200;
const COLLAPSE_LINES = 8;

function anchorBadge(t: CanvasThread): string {
  const k = t.anchor?.kind;
  if (k === 'element') return 'Element';
  if (k === 'box') return 'Box';
  if (k === 'freehand') return 'Draw';
  if (k === 'point' || t.anchor?.sel || t.anchor?.text) return 'Pin';
  return t.boardId ? 'Frame' : 'Plane';
}

function CanvasCommentBody({ body, onImageClick }: { body: string; onImageClick: (src: string, alt: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = body.length > COLLAPSE_CHARS || body.split('\n').length > COLLAPSE_LINES;
  const md = useMemo(() => preserveLineBreaks(body), [body]);
  return (
    <div
      className={styles.commentText}
      onClick={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.tagName === 'IMG') {
          e.stopPropagation();
          const img = target as HTMLImageElement;
          onImageClick(img.src, img.alt || 'Attachment');
        }
      }}
    >
      <div
        style={
          isLong && !expanded
            ? { maxHeight: 168, overflow: 'hidden', maskImage: 'linear-gradient(180deg, #000 72%, transparent 100%)' }
            : undefined
        }
      >
        <MarkdownRenderer>{md}</MarkdownRenderer>
      </div>
      {isLong && (
        <button
          type="button"
          data-testid="canvas-comment-expand"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
          style={{
            border: 'none',
            background: 'transparent',
            color: '#2e6f40',
            fontSize: 11.5,
            fontWeight: 600,
            padding: '2px 0',
            cursor: 'pointer',
          }}
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}

/**
 * The Comments tab: every thread of the canvas with filters, reply, resolve and "Create ticket". Selecting a thread
 * selects its board and brings the pin forward on the plane.
 * @param props - Threads, the board in view, who is looking, and what may be done.
 */
export function CommentsPanel(props: Props) {
  const {
    canvasId,
    title,
    threads,
    boards,
    boardId,
    selectedThread,
    onSelectThread,
    canComment,
    me,
    notes,
    filters,
    newOnBoard,
    projectId,
  } = props;
  const mentions = useCanvasMentions(canvasId, me);
  const { data: stream } = useCommentStream('canvas', canvasId);
  const [mine, setMine] = useState<Record<string, CanvasDelivery[]>>({});
  const sent = { ...notes, ...mine };
  const qc = useQueryClient();
  const toast = useToast();
  const [on, setOn] = useState<Set<CommentFilter>>(new Set(['open']));
  const [draft, setDraft] = useState('');
  const [reply, setReply] = useState<Record<string, string>>({});
  const [replyOpen, setReplyOpen] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setLightbox(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [lightbox]);
  const shown = filterThreads(threads, on, boardId, me);
  const refresh = () => void qc.invalidateQueries({ queryKey: canvasKeys.threads(canvasId) });
  const nameOf = (id: string | null) => boards.find((b) => b.id === id)?.name ?? 'The plane';
  const toggle = (f: CommentFilter) =>
    setOn((cur) => {
      const next = new Set(cur);
      if (next.has(f)) next.delete(f);
      else next.add(f);
      if (f === 'open' && next.has('open')) next.delete('resolved');
      if (f === 'resolved' && next.has('resolved')) next.delete('open');
      if (!next.has('open') && !next.has('resolved')) next.add('open');
      return next;
    });
  const run = async (fn: () => Promise<unknown>) => {
    try {
      const out = (await fn()) as CanvasThread | undefined;
      // the line says what the newest post did: a later post with no team in it clears it
      if (out?.id) setMine((cur) => ({ ...cur, [out.id]: out.deliveries ?? [] }));
      refresh();
    } catch (e) {
      toast.error('Comment failed', canvasFailure(e).message);
    }
  };
  const createTicket = async (t: CanvasThread) => {
    try {
      const { client } = await import('../../api/client');
      const first = toFriendly(t.comments[0]?.body ?? '');
      const proj = (await client.get<{ projectId: string | null }>(`/canvases/${canvasId}`)).data.projectId;
      if (!proj) throw new Error('This canvas is not in a project.');
      const r = await client.post<{ id: string; key?: string }>(`/projects/${proj}/tickets`, {
        title: first.replace(/\s+/g, ' ').slice(0, 80) || 'Canvas comment',
        description: `${first}\n\n${canvasMarkdown({ id: canvasId, title }, t.boardId ?? undefined)}`,
      });
      toast.success('Ticket created', r.data.key ?? r.data.id);
    } catch (e) {
      toast.error('Could not create the ticket', canvasFailure(e).message);
    }
  };

  return (
    <div data-testid="canvas-comments">
      <div className={styles.filters} role="group" aria-label="Filter comments">
        {(filters ?? (['open', 'resolved', 'board', 'mine', 'ai'] as CommentFilter[])).map((f) => (
          <button
            key={f}
            type="button"
            className={`${styles.filter} ${on.has(f) ? styles.filterOn : ''}`}
            aria-pressed={on.has(f)}
            onClick={() => toggle(f)}
          >
            {LABEL[f]}
          </button>
        ))}
      </div>
      {newOnBoard && canComment && (
        <div className={styles.thread}>
          <CanvasCommentComposer
            value={draft}
            onChange={setDraft}
            placeholder={`Comment on “${nameOf(boardId)}”… (paste images, Markdown, @mention, [[doc]], #ticket)`}
            projectId={projectId}
            members={mentions.suggest}
            testId="canvas-new-comment"
            onSubmit={() =>
              void run(async () => {
                const out = await addThread(canvasId, {
                  body: mentions.store(draft.trim()),
                  boardId,
                  x: 0.5,
                  y: 0.5,
                });
                setDraft('');
                return out;
              })
            }
          />
        </div>
      )}
      {!shown.length && <div className={styles.hint}>No comments here yet.</div>}
      {shown.map((t) => (
        <div
          key={t.id}
          className={`${styles.thread} ${selectedThread === t.id ? styles.threadOn : ''}`}
          onClick={() => onSelectThread(t.id)}
          data-testid="canvas-thread"
        >
          <div className={styles.threadHead}>
            <span
              className={`${styles.pin}`}
              style={{
                position: 'static',
                transform: 'none',
                background: t.status === 'resolved' ? '#9aa8a0' : t.byAi ? '#5b3aa6' : '#8a6a12',
              }}
            >
              {t.number}
            </span>
            <span>“{nameOf(t.boardId)}”</span>
            <span
              data-testid="canvas-anchor-badge"
              style={{
                fontSize: 10,
                fontWeight: 600,
                padding: '1px 6px',
                borderRadius: 999,
                background: '#eef3ef',
                color: '#3a4a3e',
              }}
            >
              {anchorBadge(t)}
            </span>
            {t.status === 'resolved' && <span className={styles.hint}>Resolved</span>}
          </div>
          {t.comments.map((c) => (
            <div key={c.id} className={styles.comment}>
              <span className={`${styles.avatar} ${c.isAi ? styles.avatarAi : ''}`}>{actorInitials(c.author)}</span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                  <span className={styles.commentName}>{actorName(c.author)}</span>
                  {c.isAi && (
                    <span
                      className={styles.chip}
                      style={{ marginLeft: 2, height: 18, background: '#efe8fb', color: '#5b3aa6' }}
                    >
                      AI
                    </span>
                  )}
                  <span className={styles.commentTime} title={c.createdAt}>
                    {relativeTime(c.createdAt)}
                    {c.editedAt ? ' (edited)' : ''}
                  </span>
                </div>
                {editingId === c.id ? (
                  <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 4 }}>
                    <CanvasCommentComposer
                      compact
                      autoFocus
                      value={editDraft}
                      onChange={setEditDraft}
                      projectId={projectId}
                      members={mentions.suggest}
                      submitLabel="Save"
                      testId="canvas-edit-comment"
                      onCancel={() => setEditingId(null)}
                      onSubmit={() =>
                        void run(async () => {
                          const out = await editComment(c.id, mentions.store(editDraft.trim()));
                          setEditingId(null);
                          return out;
                        })
                      }
                    />
                  </div>
                ) : (
                  <CanvasCommentBody body={c.body} onImageClick={(src, alt) => setLightbox({ src, alt })} />
                )}
                {c.author === me && editingId !== c.id && (
                  <div style={{ display: 'inline-flex', gap: 2, marginTop: 2 }}>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      style={{ width: 22, height: 22 }}
                      aria-label="Edit comment"
                      data-testid={`canvas-comment-edit-${c.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(c.id);
                        setEditDraft(toFriendly(c.body));
                      }}
                    >
                      <CanvasIcon name="edit" size={12} />
                    </button>
                    {t.comments[0]?.id === c.id && (
                      <button
                        type="button"
                        className={styles.iconBtn}
                        style={{ width: 22, height: 22 }}
                        aria-label="Delete thread"
                        onClick={(e) => {
                          e.stopPropagation();
                          void run(() => deleteComment(c.id));
                        }}
                      >
                        <CanvasIcon name="trash" size={13} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
          {(() => {
            const workingOn = (stream?.subscribers ?? []).filter((s) => s.activeThreadIds?.includes(t.id));
            if (workingOn.length === 0) return null;
            return (
              <div className={styles.aiWaiting} data-testid="canvas-ai-waiting">
                <span className={styles.aiWaitingDots} aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                <span>{workingOn.map((s) => s.agentName).join(', ')} received · waiting for reply…</span>
              </div>
            );
          })()}
          {canComment && t.status === 'open' && (
            <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 6 }}>
              {replyOpen[t.id] || (reply[t.id] ?? '').length > 0 ? (
                <CanvasCommentComposer
                  compact
                  autoFocus
                  placeholder="Write a reply… (paste images, Markdown, @mention)"
                  value={reply[t.id] ?? ''}
                  onChange={(v) => setReply((r) => ({ ...r, [t.id]: v }))}
                  projectId={projectId}
                  members={mentions.suggest}
                  submitLabel="Reply"
                  testId={`canvas-reply-${t.id}`}
                  onCancel={() => {
                    setReplyOpen((o) => ({ ...o, [t.id]: false }));
                    setReply((r) => ({ ...r, [t.id]: '' }));
                  }}
                  onSubmit={() => {
                    const text = (reply[t.id] ?? '').trim();
                    if (!text) return;
                    const body = mentions.store(text);
                    void run(async () => {
                      const out = await replyThread(t.id, body);
                      setReply((r) => ({ ...r, [t.id]: '' }));
                      setReplyOpen((o) => ({ ...o, [t.id]: false }));
                      return out;
                    });
                  }}
                />
              ) : (
                <input
                  type="text"
                  readOnly
                  className={styles.input}
                  placeholder="Reply… (Markdown, paste image, @mention)"
                  onFocus={() => setReplyOpen((o) => ({ ...o, [t.id]: true }))}
                  onClick={() => setReplyOpen((o) => ({ ...o, [t.id]: true }))}
                  style={{ cursor: 'text' }}
                />
              )}
            </div>
          )}
          {(sent[t.id] ?? []).map((d) => (
            <div key={d.memberId} className={styles.hint} data-testid="canvas-delivery">
              {d.result === 'delivered' ? `Sent to ${d.name}` : `Not sent to ${d.name}: ${d.reason ?? ''}`}
            </div>
          ))}
          <div className={styles.threadActions}>
            {canComment && (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSm}`}
                onClick={(e) => {
                  e.stopPropagation();
                  void run(() => setThreadStatus(t.id, t.status === 'open' ? 'resolved' : 'open'));
                }}
              >
                {t.status === 'open' ? 'Resolve' : 'Reopen'}
              </button>
            )}
            {canComment && (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSm}`}
                onClick={(e) => {
                  e.stopPropagation();
                  void createTicket(t);
                }}
              >
                Create ticket
              </button>
            )}
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSm}`}
              onClick={(e) => {
                e.stopPropagation();
                void navigator.clipboard
                  ?.writeText(canvasMarkdown({ id: canvasId, title }, t.boardId ?? undefined))
                  .then(() => toast.success('Link copied'));
              }}
            >
              Copy link
            </button>
          </div>
        </div>
      ))}
      {lightbox &&
        createPortal(
          <div
            data-testid="canvas-image-lightbox"
            onClick={() => setLightbox(null)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              background: 'rgba(10, 15, 12, 0.86)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 24,
              cursor: 'zoom-out',
            }}
          >
            <img
              src={lightbox.src}
              alt={lightbox.alt}
              onClick={(e) => e.stopPropagation()}
              style={{
                maxWidth: '92vw',
                maxHeight: '90vh',
                borderRadius: 10,
                boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
                background: '#fff',
              }}
            />
          </div>,
          document.body,
        )}
    </div>
  );
}
