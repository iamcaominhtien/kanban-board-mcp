import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { canvasKeys, setThreadStatus, type CanvasThread } from '../../../api/canvases';
import { CanvasCommentBody, filterThreads, type CommentFilter } from '../CommentsPanel';
import { AiBox } from './AiBox';
import { ShellIcon } from './ShellIcon';
import { CommentLine, ThreadHead, ThreadView, type ThreadContext } from './ThreadView';
import { oneLine } from './notify';
import { plainWords } from './plainWords';
import own from './Comments.module.css';
import styles from './Shell.module.css';

const CHIPS: { id: CommentFilter; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'board', label: 'This frame' },
  { id: 'mine', label: 'Mine' },
  { id: 'ai', label: 'Written by AI' },
];

/**
 * The Comments tab: who watches the comments, the filters, the threads newest first, and the thread that is open.
 * @param props.boardId - The selected frame, for "This frame".
 * @param props.onlyFrame - Asked from a frame's comment number: "This frame" is on. A new number asks again.
 * @param props.openThread - The thread shown in place of the list.
 */
export function CommentsTab({
  threads,
  boardId,
  onlyFrame,
  openThread,
  selected,
  onOpen,
  onAddComment,
  loading,
  ctx,
}: {
  threads: CanvasThread[];
  boardId: string | null;
  onlyFrame: number;
  openThread: CanvasThread | null;
  /** The thread whose card is open on the plane. */
  selected: string | null;
  onOpen: (id: string | null) => void;
  onAddComment: () => void;
  loading: boolean;
  ctx: ThreadContext;
}) {
  const qc = useQueryClient();
  const [done, setDone] = useState(false);
  const [more, setMore] = useState<Set<CommentFilter>>(() => new Set(onlyFrame ? ['board'] : []));
  const root = useRef<HTMLDivElement>(null);
  const kept = useRef(0);
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (!onlyFrame) return;
    setDone(false);
    setMore(new Set(['board']));
  }, [onlyFrame]);
  // back in the list, at the same place, on the card that was open
  const open = openThread?.id ?? null;
  useEffect(() => {
    const pane = root.current?.parentElement;
    if (!pane) return;
    if (open) {
      last.current = open;
      pane.scrollTop = 0;
      root.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    } else if (last.current) {
      pane.scrollTop = kept.current;
      root.current?.querySelector<HTMLElement>(`[data-card="${last.current}"]`)?.focus({ preventScroll: true });
      last.current = null;
    }
  }, [open]);

  const go = (id: string) => {
    kept.current = root.current?.parentElement?.scrollTop ?? 0;
    onOpen(id);
  };
  if (openThread)
    return (
      <div ref={root} style={{ display: 'contents' }} data-testid="canvas-comments">
        <button type="button" className={own.back} onClick={() => onOpen(null)} data-testid="canvas-all-comments">
          <ShellIcon name="left" size={14} /> All comments
        </button>
        <ThreadView key={openThread.id} t={openThread} place="panel" ctx={ctx} onClose={() => onOpen(null)} />
      </div>
    );

  const narrowed = new Set(more);
  if (!boardId) narrowed.delete('board'); // nothing is selected: "this frame" means nothing
  const shown = filterThreads(threads, new Set([done ? 'resolved' : 'open', ...narrowed]), boardId, ctx.me).sort(
    (a, b) => b.number - a.number,
  );
  const reopen = (t: CanvasThread) =>
    void setThreadStatus(t.id, 'open')
      .then(() => qc.invalidateQueries({ queryKey: canvasKeys.threads(ctx.canvasId) }))
      .catch((e: unknown) => ctx.say(oneLine('Could not reopen it', plainWords(e))));
  const nothing = (words: string, action: string | null, run: () => void, icon?: boolean) => (
    <>
      <p className={own.line}>{words}</p>
      {action && (
        <button type="button" className={`${styles.btn} ${styles.small}`} onClick={run}>
          {icon && <ShellIcon name="pin" size={14} />} {action}
        </button>
      )}
    </>
  );
  const empty = loading
    ? null
    : !threads.length
      ? ctx.canComment
        ? nothing('No comments yet. Press C, then click a spot on a frame.', 'Add a comment', onAddComment, true)
        : nothing('No comments yet.', null, onAddComment)
      : narrowed.size
        ? nothing('No comments match these filters.', 'Show all open comments', () => {
            setDone(false);
            setMore(new Set());
          })
        : done
          ? nothing('No resolved comments.', null, onAddComment)
          : nothing('Everything is resolved.', 'Show resolved', () => setDone(true));
  return (
    <div ref={root} style={{ display: 'contents' }} data-testid="canvas-comments">
      {ctx.canComment && <AiBox canvasId={ctx.canvasId} say={ctx.say} />}
      <div className={own.chips} role="group" aria-label="Filter comments">
        {CHIPS.map((f) => {
          const off = f.id === 'board' && !boardId;
          const on = f.id === 'open' ? !done : f.id === 'resolved' ? done : narrowed.has(f.id);
          return (
            <button
              key={f.id}
              type="button"
              className={`${own.chip} ${on ? own.chipOn : ''}`}
              aria-pressed={on}
              aria-disabled={off || undefined}
              data-hint={off ? 'Select a frame' : undefined}
              onClick={() => {
                if (off) return;
                if (f.id === 'open' || f.id === 'resolved') return setDone(f.id === 'resolved');
                setMore((cur) => {
                  const next = new Set(cur);
                  if (!next.delete(f.id)) next.add(f.id);
                  return next;
                });
              }}
            >
              {f.label}
            </button>
          );
        })}
      </div>
      {narrowed.has('board') && (
        <p className={own.line}>
          {shown.length} {shown.length === 1 ? 'comment' : 'comments'} on “{ctx.nameOf(boardId)}”.
        </p>
      )}
      {shown.map((t) => (
        <div key={t.id} style={{ display: 'contents' }}>
          <div
            role="button"
            tabIndex={0}
            className={`${own.card} ${own.cardClick} ${selected === t.id ? own.cardOn : ''}`}
            aria-label={`Comment ${t.number} on ${ctx.nameOf(t.boardId)}`}
            data-card={t.id}
            onClick={(e) => {
              // a link inside a comment opens the link
              if (!(e.target as HTMLElement).closest('a, button')) go(t.id);
            }}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
              e.preventDefault();
              e.stopPropagation();
              go(t.id);
            }}
            data-testid="canvas-thread"
          >
            <ThreadHead t={t} name={ctx.nameOf(t.boardId)} />
            {t.comments[0] && (
              <CommentLine c={t.comments[0]}>
                <CanvasCommentBody body={t.comments[0].body} onImageClick={() => go(t.id)} />
              </CommentLine>
            )}
            {t.comments.length > 1 && (
              <p className={own.line}>
                {t.comments.length - 1} {t.comments.length === 2 ? 'reply' : 'replies'}
              </p>
            )}
          </div>
          {t.status === 'resolved' && ctx.canComment && (
            <button type="button" className={`${styles.btn} ${styles.small}`} onClick={() => reopen(t)}>
              Reopen
            </button>
          )}
        </div>
      ))}
      {!shown.length && empty}
      {loading &&
        [1, 2].map((i) => (
          <div key={i} className={own.card} aria-hidden="true">
            <span className={styles.skel} style={{ width: '60%' }} />
            <span className={styles.skel} style={{ width: '90%' }} />
            <span className={styles.skel} style={{ width: '35%' }} />
          </div>
        ))}
    </div>
  );
}
