import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  canvasKeys,
  canvasMarkdown,
  deleteComment,
  editComment,
  replyThread,
  setThreadStatus,
  type CanvasDelivery,
  type CanvasThread,
} from '../../../api/canvases';
import { useCommentStream } from '../../../api/commentStreams';
import { keySlot, keyUsed, sendKeyed } from '../../../api/requestKey';
import { actorInitials, actorName, relativeTime } from '../../../utils/relativeTime';
import { toFriendly } from '../../../utils/mentionText';
import { AiWaiting } from '../../workspace/AiWaiting';
import { CanvasCommentComposer } from '../CanvasCommentComposer';
import { CanvasCommentBody, anchorBadge } from '../CommentsPanel';
import { AskDialog } from '../safety/AskDialog';
import { useCanvasMentions } from '../useCanvasMentions';
import { ShellIcon } from './ShellIcon';
import { copyText } from './copyText';
import { LINK_COPIED, oneLine, type Say } from './notify';
import { plainWords } from './plainWords';
import own from './Comments.module.css';
import styles from './Shell.module.css';

export interface ThreadContext {
  canvasId: string;
  title: string;
  projectId?: string | null;
  me: string;
  canComment: boolean;
  nameOf: (boardId: string | null) => string;
  say: Say;
  hideMessage: () => void;
  /** What became of the AI teams a comment mentioned, by thread. */
  notes: Record<string, CanvasDelivery[]>;
  setNotes: (thread: string, notes: CanvasDelivery[]) => void;
  /** Words not sent yet, a reply by its thread and a changed comment by `editKey`: they stay while the panel is closed. */
  drafts: Record<string, string>;
  /** `null` forgets them. */
  setDraft: (thread: string, words: string | null) => void;
}

/** Under which name the changed words of a comment are kept among the drafts. */
export const editKey = (comment: string) => `edit:${comment}`;

/** Asks before words that were not sent are thrown away. */
export function DiscardDialog({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  return (
    <AskDialog
      testId="canvas-discard-comment"
      title="Discard this comment?"
      onDismiss={onKeep}
      choices={[
        { label: 'Keep writing', focus: true, run: onKeep },
        { label: 'Discard', tone: 'danger', run: onDiscard },
      ]}
    >
      <p>The words you wrote are not sent yet.</p>
    </AskDialog>
  );
}

/** A comment's author, time and words. */
export function CommentLine({ c, children }: { c: CanvasThread['comments'][number]; children: React.ReactNode }) {
  return (
    <div className={own.comment}>
      <span className={`${own.avatar} ${c.isAi ? own.avatarAi : ''}`}>{c.isAi ? 'AI' : actorInitials(c.author)}</span>
      <div className={own.said}>
        <div className={own.who}>
          <b>{actorName(c.author)}</b>
          {c.isAi && <span className={own.ai}>AI</span>}
          <span>
            {relativeTime(c.createdAt)}
            {c.editedAt ? ' (edited)' : ''}
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}

/** The number, the frame and the kind of a thread. */
export function ThreadHead({ t, name, children }: { t: CanvasThread; name: string; children?: React.ReactNode }) {
  const done = t.status === 'resolved';
  return (
    <div className={own.head}>
      <span className={`${own.num} ${done ? own.numDone : ''}`}>
        {done ? <ShellIcon name="check" size={12} /> : t.number}
      </span>
      <b data-hint={name} data-hint-cut>
        {name}
      </b>
      <span className={`${own.kind} ${children ? '' : own.end}`} data-testid="canvas-anchor-badge">
        {anchorBadge(t)}
      </span>
      {done && !children && <b className={own.kind}>Resolved</b>}
      {children}
    </div>
  );
}

/**
 * One thread to read and answer: in the Comments tab (`panel`) or in a card beside its pin (`card`).
 * @param props.onClose - Back to the list, or the card closes.
 */
export function ThreadView({
  t,
  place,
  ctx,
  onClose,
}: {
  t: CanvasThread;
  place: 'panel' | 'card';
  ctx: ThreadContext;
  onClose: () => void;
}) {
  const { canvasId, canComment, me, say } = ctx;
  const qc = useQueryClient();
  const mentions = useCanvasMentions(ctx.canComment ? canvasId : null, me);
  const { data: stream } = useCommentStream('canvas', canvasId);
  const [asking, setAsking] = useState<'delete' | 'reply' | { edit: string } | null>(null);
  const [ticket, setTicket] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picture, setPicture] = useState<{ src: string; alt: string } | null>(null);
  const reply = ctx.drafts[t.id] ?? '';
  const first = t.comments[0];
  const refresh = () => void qc.invalidateQueries({ queryKey: canvasKeys.threads(canvasId) });
  const run = async (fn: () => Promise<unknown>, words = 'Could not send. Your words are still here') => {
    setBusy(true);
    try {
      const out = (await fn()) as CanvasThread | undefined;
      // the line says what the newest post did: a later post with no team in it clears it
      if (out?.id) ctx.setNotes(out.id, out.deliveries ?? []);
      refresh();
      return true;
    } catch (e) {
      say(oneLine(words, plainWords(e)));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const send = () => {
    const words = reply.trim();
    if (!words || busy) return;
    void run(async () => {
      const out = await replyThread(t.id, mentions.store(words));
      ctx.setDraft(t.id, '');
      return out;
    });
  };
  const resolve = async () => {
    if (!(await run(() => setThreadStatus(t.id, 'resolved'), 'Could not resolve it'))) return;
    onClose();
    say('Comment resolved', {
      label: 'Undo',
      run: () => {
        ctx.hideMessage();
        void run(() => setThreadStatus(t.id, 'open'), 'Could not undo');
      },
    });
  };
  const makeTicket = async () => {
    setBusy(true);
    try {
      const { client } = await import('../../../api/client');
      const words = toFriendly(first?.body ?? '');
      const proj = (await client.get<{ projectId: string | null }>(`/canvases/${canvasId}`)).data.projectId;
      if (!proj) throw new Error('This canvas is not in a project.');
      // kept by the thread, not the card: the card closes on a click outside, and pressing again is the same create
      const r = await sendKeyed(keySlot(`canvas-comment:${t.id}`), (requestKey) =>
        client.post<{ id: string; key?: string }>(`/projects/${proj}/tickets`, {
          title: words.replace(/\s+/g, ' ').slice(0, 80) || 'Canvas comment',
          description: `${words}\n\n${canvasMarkdown({ id: canvasId, title: ctx.title }, t.boardId ?? undefined)}`,
          requestKey,
        }),
      );
      setTicket(r.data.key ?? r.data.id);
      say(`Ticket created: ${r.data.key ?? r.data.id}`);
    } catch (e) {
      const used = keyUsed(e);
      say(
        used
          ? `${used.ticket_id} was already created for this comment.`
          : oneLine('Could not create the ticket', plainWords(e)),
      );
    } finally {
      setBusy(false);
    }
  };
  const copyLink = () =>
    void copyText(canvasMarkdown({ id: canvasId, title: ctx.title }, t.boardId ?? undefined)).then((ok) =>
      say(ok ? LINK_COPIED : 'Could not copy. Allow this page to use the clipboard, then try again.'),
    );

  const card = place === 'card';
  const mayDelete = canComment && first?.author === me;
  const head = card ? (
    <ThreadHead t={t} name={ctx.nameOf(t.boardId)}>
      <button
        type="button"
        className={`${styles.mini} ${own.end}`}
        aria-label="Copy link"
        data-hint="Copy link"
        onClick={copyLink}
      >
        <ShellIcon name="link" size={14} />
      </button>
      {mayDelete && (
        <button
          type="button"
          className={styles.mini}
          aria-label="Delete thread"
          data-hint="Delete thread"
          onClick={() => setAsking('delete')}
        >
          <ShellIcon name="trash" size={14} />
        </button>
      )}
      <button
        type="button"
        className={styles.mini}
        aria-label="Close the comment"
        data-hint="Close"
        onClick={() => (reply.trim() ? setAsking('reply') : onClose())}
      >
        <ShellIcon name="close" size={14} />
      </button>
    </ThreadHead>
  ) : (
    <ThreadHead t={t} name={ctx.nameOf(t.boardId)} />
  );
  const comments = t.comments.map((c) => (
    <CommentLine key={c.id} c={c}>
      {ctx.drafts[editKey(c.id)] !== undefined ? (
        <CanvasCommentComposer
          compact
          autoFocus
          value={ctx.drafts[editKey(c.id)]}
          onChange={(words) => ctx.setDraft(editKey(c.id), words)}
          projectId={ctx.projectId}
          members={mentions.suggest}
          placeholder="Write a comment…"
          submitLabel="Save"
          testId="canvas-edit-comment"
          onCancel={() =>
            ctx.drafts[editKey(c.id)] === toFriendly(c.body)
              ? ctx.setDraft(editKey(c.id), null)
              : setAsking({ edit: c.id })
          }
          onSubmit={() =>
            void run(async () => {
              const out = await editComment(c.id, mentions.store(ctx.drafts[editKey(c.id)].trim()));
              ctx.setDraft(editKey(c.id), null);
              return out;
            })
          }
        />
      ) : (
        <CanvasCommentBody body={c.body} onImageClick={(src, alt) => setPicture({ src, alt })} />
      )}
      {canComment && c.author === me && ctx.drafts[editKey(c.id)] === undefined && (
        <div className={own.links}>
          <button
            type="button"
            className={own.link}
            aria-label="Edit comment"
            onClick={() => ctx.setDraft(editKey(c.id), toFriendly(c.body))}
            data-testid={`canvas-comment-edit-${c.id}`}
          >
            Edit
          </button>
          {!card && first?.id === c.id && (
            <button type="button" className={own.link} aria-label="Delete thread" onClick={() => setAsking('delete')}>
              Delete
            </button>
          )}
        </div>
      )}
    </CommentLine>
  ));
  const after = (
    <>
      {(ctx.notes[t.id] ?? []).map((d) => (
        <p
          key={d.memberId}
          className={`${own.line} ${d.result === 'delivered' ? '' : own.bad}`}
          data-testid="canvas-delivery"
        >
          {d.result === 'delivered' ? `Sent to ${d.name}` : `Not sent to ${d.name}: ${d.reason ?? ''}`}
        </p>
      ))}
      <AiWaiting stream={stream} threadId={t.id} testId="canvas-ai-waiting" />
    </>
  );
  const open = t.status === 'open';
  return (
    <div
      style={{ display: 'contents' }}
      data-thread-view={place}
      data-testid={card ? 'canvas-thread-card' : 'canvas-thread-open'}
    >
      {card ? (
        <>
          {head}
          {comments}
          {after}
        </>
      ) : (
        <div className={`${own.card} ${own.cardOn}`}>
          {head}
          {comments}
          {after}
        </div>
      )}
      {canComment && open && (
        <CanvasCommentComposer
          compact
          quiet
          placeholder="Write a reply…"
          value={reply}
          onChange={(words) => ctx.setDraft(t.id, words)}
          projectId={ctx.projectId}
          members={mentions.suggest}
          submitLabel="Reply"
          disabled={busy}
          testId={`canvas-reply-${t.id}`}
          onCancel={() => (reply.trim() ? setAsking('reply') : onClose())}
          onSubmit={send}
        />
      )}
      {canComment && open && (
        <div className={own.pair}>
          <button
            type="button"
            className={`${styles.btn} ${styles.small}`}
            disabled={busy}
            onClick={() => void resolve()}
          >
            <ShellIcon name="check" size={14} /> Resolve
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.small}`}
            disabled={busy || !!ticket}
            onClick={() => void makeTicket()}
          >
            {ticket ?? (
              <>
                <ShellIcon name="plus" size={14} /> Create ticket
              </>
            )}
          </button>
        </div>
      )}
      {!open && (
        <div className={own.done}>
          <ShellIcon name="check" size={14} /> Resolved
          {canComment && (
            <button
              type="button"
              className={`${styles.btn} ${styles.small}`}
              disabled={busy}
              onClick={() => void run(() => setThreadStatus(t.id, 'open'), 'Could not reopen it')}
            >
              Reopen
            </button>
          )}
        </div>
      )}
      {!card && (
        <button type="button" className={`${styles.btn} ${styles.small}`} onClick={copyLink}>
          <ShellIcon name="link" size={14} /> Copy link
        </button>
      )}
      {asking === 'delete' && first && (
        <AskDialog
          testId="canvas-delete-thread"
          title="Delete this thread?"
          onDismiss={() => setAsking(null)}
          choices={[
            { label: 'Cancel', focus: true, run: () => setAsking(null) },
            {
              label: 'Delete',
              tone: 'danger',
              run: () => {
                setAsking(null);
                void run(() => deleteComment(first.id), 'Could not delete it').then((ok) => ok && onClose());
              },
            },
          ]}
        >
          <p>The comment and its replies are removed for everyone.</p>
        </AskDialog>
      )}
      {asking && asking !== 'delete' && (
        <DiscardDialog
          onKeep={() => setAsking(null)}
          onDiscard={() => {
            setAsking(null);
            if (asking !== 'reply') ctx.setDraft(editKey(asking.edit), null);
            else {
              ctx.setDraft(t.id, '');
              onClose();
            }
          }}
        />
      )}
      {picture && <Picture {...picture} onClose={() => setPicture(null)} />}
    </div>
  );
}

/** A picture of a comment, large. Escape or a click closes it. */
function Picture({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  return createPortal(
    <div
      data-testid="canvas-image-lightbox"
      data-canvas-layer
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      tabIndex={-1}
      ref={(el) => el?.focus()}
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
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
        outline: 'none',
      }}
    >
      <img src={src} alt={alt} style={{ maxWidth: '92vw', maxHeight: '90vh', borderRadius: 12, background: '#fff' }} />
    </div>,
    document.body,
  );
}
