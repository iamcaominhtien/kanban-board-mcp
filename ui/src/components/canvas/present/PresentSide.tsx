import { useEffect, useRef, useState } from 'react';
import type { CanvasThread } from '../../../api/canvases';
import { CanvasCommentBody } from '../CommentsPanel';
import { AiBox } from '../shell/AiBox';
import { ShellIcon } from '../shell/ShellIcon';
import { CommentLine, ThreadHead, ThreadView, type ThreadContext } from '../shell/ThreadView';
import own from '../shell/Comments.module.css';
import shell from '../shell/Shell.module.css';
import styles from './Present.module.css';

/** The threads of the frames, by the order of the frames and then by their number. */
export function inFrameOrder(threads: CanvasThread[], frames: string[]): CanvasThread[] {
  const at = (t: CanvasThread) => frames.indexOf(t.boardId ?? '');
  return threads.filter((t) => at(t) >= 0).sort((a, b) => at(a) - at(b) || a.number - b.number);
}

/**
 * The open comment before or after where the person is, across every frame.
 * @returns `undefined` at either end.
 */
export function neighbour(
  open: CanvasThread[],
  frames: string[],
  boardId: string,
  selected: string | null,
  dir: 1 | -1,
): CanvasThread | undefined {
  const i = open.findIndex((t) => t.id === selected);
  if (i >= 0) return open[i + dir];
  const here = frames.indexOf(boardId);
  const after = open.findIndex((t) => frames.indexOf(t.boardId ?? '') >= here);
  if (dir === 1) return after < 0 ? undefined : open[after];
  return open[(after < 0 ? open.length : after) - 1];
}

/** The comments of the frame shown: read, answer, resolve, and step through every open one. */
export function PresentSide({
  threads,
  frames,
  boardId,
  pageId,
  selected,
  onSelect,
  onGo,
  onClose,
  sheet,
  loading,
  ctx,
}: {
  threads: CanvasThread[];
  /** Every frame's id, in order. */
  frames: string[];
  boardId: string | null;
  /** The page shown: comments on the canvas itself belong to it. */
  pageId: string | null;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Show a comment that may be on another frame. */
  onGo: (t: CanvasThread) => void;
  onClose: () => void;
  /** Shown as a sheet from below, on a phone. */
  sheet?: boolean;
  loading: boolean;
  ctx: ThreadContext;
}) {
  const [done, setDone] = useState(false);
  const here = threads.filter((t) => t.boardId === boardId).sort((a, b) => a.number - b.number);
  // pinned on the canvas, not on a frame: they are listed with every frame of their page
  const loose = threads.filter((t) => !t.boardId && (!t.page || t.page === pageId)).sort((a, b) => a.number - b.number);
  const picked = here.find((t) => t.id === selected) ?? loose.find((t) => t.id === selected);
  // the selected thread decides which of the two lists is shown
  const resolved = picked ? picked.status === 'resolved' : done;
  const wanted = (t: CanvasThread) => (t.status === 'resolved') === resolved;
  const shown = here.filter(wanted);
  const onCanvas = loose.filter(wanted);
  const open = inFrameOrder(
    threads.filter((t) => t.status === 'open'),
    frames,
  );
  // the panel opens, and shows another frame, on that frame's first comment; one closed by hand stays closed
  const shownFor = useRef<string | null>(null);
  useEffect(() => {
    if (loading || !boardId || shownFor.current === boardId) return;
    shownFor.current = boardId;
    const first = open.find((t) => t.boardId === boardId);
    // one that was just sent is not in the list yet: it keeps the place
    const elsewhere = !selected || threads.some((t) => t.id === selected);
    if (!done && !picked && first && elsewhere) onSelect(first.id);
  });
  const at = picked ? shown.indexOf(picked) + 1 : 0;
  const card = (t: CanvasThread) =>
    t.id === selected ? (
      <ThreadView key={t.id} t={t} place="panel" ctx={ctx} onClose={() => onSelect(null)} />
    ) : (
      <div
        key={t.id}
        role="button"
        tabIndex={0}
        className={`${own.card} ${own.cardClick}`}
        aria-label={`Comment ${t.number}`}
        data-testid="present-thread"
        onClick={(e) => {
          if (!(e.target as HTMLElement).closest('a, button')) onSelect(t.id);
        }}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          e.stopPropagation();
          onSelect(t.id);
        }}
      >
        <ThreadHead t={t} name={ctx.nameOf(t.boardId)} />
        {t.comments[0] && (
          <CommentLine c={t.comments[0]}>
            <CanvasCommentBody body={t.comments[0].body} onImageClick={() => onSelect(t.id)} />
          </CommentLine>
        )}
        {t.comments.length > 1 && (
          <p className={own.line}>
            {t.comments.length - 1} {t.comments.length === 2 ? 'reply' : 'replies'}
          </p>
        )}
      </div>
    );
  const step = (dir: 1 | -1) => (boardId ? neighbour(open, frames, boardId, selected, dir) : undefined);
  const prev = step(-1);
  const next = step(1);
  const move = (label: string, to: CanvasThread | undefined, dir: 'left' | 'right') => (
    <button type="button" className={`${shell.btn} ${shell.small}`} disabled={!to} onClick={() => to && onGo(to)}>
      <ShellIcon name={dir} size={14} /> {label}
    </button>
  );
  return (
    <aside className={styles.side} aria-label="Comments" data-testid="present-comments">
      <div className={styles.sideHead}>
        <h2>Comments</h2>
        <button type="button" className={styles.icon} aria-label="Close comments" onClick={onClose}>
          <ShellIcon name={sheet ? 'close' : 'right'} size={14} />
        </button>
      </div>
      <div className={styles.sideBody}>
        {ctx.canComment && <AiBox canvasId={ctx.canvasId} say={ctx.say} />}
        {!loading && threads.length === 0 ? (
          <p className={own.line}>No comments yet.</p>
        ) : (
          <>
            <p className={own.line} data-testid="present-comments-count">
              On this frame · {at ? `${at} of ${shown.length}` : shown.length}
            </p>
            <div className={own.chips} role="group" aria-label="Filter comments">
              {[false, true].map((r) => (
                <button
                  key={String(r)}
                  type="button"
                  className={`${own.chip} ${resolved === r ? own.chipOn : ''}`}
                  aria-pressed={resolved === r}
                  onClick={() => {
                    setDone(r);
                    onSelect(null);
                  }}
                >
                  {r ? 'Resolved' : 'Open'}
                </button>
              ))}
            </div>
          </>
        )}
        {shown.map(card)}
        {!loading && threads.length > 0 && shown.length === 0 && (
          <p className={own.line}>No {resolved ? 'resolved' : 'open'} comments on this frame.</p>
        )}
        {onCanvas.length > 0 && (
          <>
            <p className={own.line}>On the canvas · {onCanvas.length}</p>
            {onCanvas.map(card)}
          </>
        )}
        {open.length > 0 && (
          <div className={styles.pair}>
            {move('Previous', prev, 'left')}
            {move('Next', next, 'right')}
          </div>
        )}
      </div>
    </aside>
  );
}
