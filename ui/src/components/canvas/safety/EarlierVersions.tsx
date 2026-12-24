import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  canvasFailure,
  fetchEarlier,
  type CanvasBoard,
  type EarlierEntry,
  type EarlierList,
} from '../../../api/canvases';
import { CanvasIcon } from '../CanvasIcon';
import { useLook } from '../shell/useLook';
import { useSize } from '../useWidth';
import { entryCaption, entryLine, entryTitle, lookAlike, madeByAi } from './earlierWords';
import { refusalWords } from './refusalWords';
import { VersionPreview } from './VersionPreview';
import styles from './safety.module.css';

interface Props {
  canvasId: string;
  /** The frame, or undefined once somebody has deleted it. */
  board: CanvasBoard | undefined;
  me: string;
  /** Brings the chosen version back; rejects with the server's refusal. */
  onBringBack: (entry: EarlierEntry, baseContentRev: number | null) => Promise<void>;
  onClose: () => void;
}

/** "Earlier versions of this frame": what was saved, a preview of each, and bringing back this frame only. */
export function EarlierVersions({ canvasId, board, me, onBringBack, onClose }: Props) {
  // the frame as last seen, so the view can still name it after it was deleted
  const last = useRef(board);
  if (board) last.current = board;
  const frame = last.current;
  const boardId = frame?.id ?? '';
  const contentRev = board?.content?.rev;
  const [list, setList] = useState<EarlierList | null>(null);
  const [failed, setFailed] = useState(false);
  const [gone, setGone] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const look = useLook();
  const asked = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const { ref: planeRef, size } = useSize<HTMLDivElement>();

  const load = useCallback(async () => {
    const mine = ++asked.current;
    setFailed(false);
    try {
      const out = await fetchEarlier(canvasId, boardId);
      if (mine !== asked.current) return;
      setList(out);
      setPicked((cur) =>
        out.entries.some((e) => e.rev === cur) ? cur : ((out.entries[1] ?? out.entries[0])?.rev ?? null),
      );
    } catch (e) {
      if (mine !== asked.current) return;
      if (canvasFailure(e).code === 'board_not_found') setGone(true);
      else setFailed(true);
    }
  }, [canvasId, boardId]);
  // read again when somebody else changes the frame while the list is open
  useEffect(() => {
    void load();
  }, [load, contentRev]);

  const deleted = gone || !board;
  const entries = list?.entries ?? [];
  const selected = entries.find((e) => e.rev === picked);
  const alike = lookAlike(entries, me);
  const loading = !list && !failed;
  const empty = !!list && entries.length <= 1;

  const close = useRef(onClose);
  close.current = onClose;
  const revs = useRef<number[]>([]);
  revs.current = entries.map((e) => e.rev);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const onRow = (document.activeElement as HTMLElement | null)?.getAttribute('role') === 'option';
        setPicked((cur) => {
          const at = revs.current.indexOf(cur as number);
          const next = revs.current[at + (e.key === 'ArrowDown' ? 1 : -1)] ?? cur;
          if (onRow) rootRef.current?.querySelector<HTMLElement>(`[data-rev="${next}"]`)?.focus();
          return next;
        });
      } else if (e.key === 'Tab') {
        const buttons = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []);
        if (!buttons.length) return;
        e.preventDefault();
        const at = buttons.indexOf(document.activeElement as HTMLElement);
        buttons[(at + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
      }
      // the view's keys are its own: the canvas behind it does not act on them
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      document.querySelector<HTMLElement>('[data-testid="canvas-plane"]')?.focus?.();
    };
  }, []);
  // the button to press is the one that has the focus once there is something to press
  useEffect(() => {
    rootRef.current?.querySelector<HTMLElement>('[data-focus]')?.focus();
  }, [loading, failed, empty, deleted]);

  const bring = async () => {
    if (!selected || !list) return;
    setBusy(true);
    setRefused(null);
    try {
      await onBringBack(selected, list.contentRev);
    } catch (e) {
      const why = canvasFailure(e);
      if (why.code === 'board_not_found') setGone(true);
      else {
        setRefused(refusalWords(why));
        if (why.code === 'board_conflict' || why.code === 'version_not_found') void load();
      }
      setBusy(false);
    }
  };

  const scale = frame
    ? Math.max(0.05, Math.min(1, ((size.w || 920) - 48) / frame.w, ((size.h || 550) - 140) / frame.h))
    : 1;

  let side;
  if (failed)
    side = (
      <>
        <div className={styles.verNothing}>Could not load the earlier versions. Nothing was changed.</div>
        <div className={styles.verFoot}>
          <button type="button" className={`${styles.btn} ${styles.primary}`} data-focus onClick={() => void load()}>
            Try again
          </button>
        </div>
      </>
    );
  else if (empty)
    side = (
      <>
        <div className={styles.verNothing}>No earlier versions yet. One is kept each time this frame is changed.</div>
        <div className={styles.verFoot}>
          <button type="button" className={styles.btn} data-focus onClick={onClose}>
            Close
          </button>
        </div>
      </>
    );
  else
    side = (
      <>
        {loading ? (
          <div className={styles.verRows} data-testid="canvas-earlier-loading" aria-label="Loading">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={styles.verSkeleton}>
                <span />
                <span />
              </div>
            ))}
          </div>
        ) : (
          <div className={styles.verRows} role="listbox" aria-label="Earlier versions">
            {entries.map((e) => (
              <button
                key={e.rev}
                type="button"
                role="option"
                aria-selected={e.rev === picked}
                className={styles.verRow}
                data-rev={e.rev}
                data-testid="canvas-earlier-row"
                onClick={() => {
                  setPicked(e.rev);
                  setRefused(null);
                }}
              >
                <CanvasIcon name={madeByAi(e) ? 'sparkle' : 'history'} size={15} />
                <span>
                  <b>{entryTitle(e, me)}</b>
                  <small>{entryLine(e, me, Date.now(), alike.has(e.rev))}</small>
                </span>
              </button>
            ))}
          </div>
        )}
        <div className={styles.verFoot}>
          {refused && (
            <div className={styles.refused} role="alert">
              <CanvasIcon name="warning" size={15} />
              <span>{refused}</span>
            </div>
          )}
          <button
            type="button"
            className={`${styles.btn} ${styles.primary}`}
            data-focus={(!loading && selected?.kind !== 'now') || undefined}
            disabled={loading || busy || !selected || selected.kind === 'now'}
            onClick={() => void bring()}
          >
            Bring back this version
          </button>
          <div className={styles.verHint}>How the frame looks now stays in this list.</div>
        </div>
      </>
    );

  return createPortal(
    <div
      ref={rootRef}
      className={`${styles.look} ${styles.versions}`}
      data-look={look}
      role="dialog"
      aria-modal="true"
      aria-label="Earlier versions of this frame"
      data-canvas-layer
      data-ui
      data-testid="canvas-earlier"
    >
      <div className={styles.verBar}>
        <h2>Earlier versions of this frame</h2>
        <span title={frame?.name}>{frame?.name}</span>
        <button type="button" className={styles.btn} onClick={onClose}>
          <CanvasIcon name="close" size={16} /> Close
        </button>
      </div>
      <div className={styles.verBody}>
        <div ref={planeRef} className={styles.verPlane}>
          {deleted ? (
            <div className={styles.gone} role="alert">
              <span>This frame was deleted. Bring it back from Recently deleted first.</span>
              <button type="button" className={styles.btn} data-focus onClick={onClose}>
                Close
              </button>
            </div>
          ) : (
            selected &&
            frame && (
              <>
                <div className={styles.verCaption}>
                  {entryCaption(selected, me, Date.now(), alike.has(selected.rev))}
                </div>
                <div className={styles.verFrame} data-testid="canvas-earlier-preview" data-rev={selected.rev}>
                  <VersionPreview
                    canvasId={canvasId}
                    board={frame}
                    rev={selected.rev}
                    entry={selected.entry}
                    scale={scale}
                  />
                </div>
                {!empty && (
                  <div className={styles.verHint}>A preview. Only this frame changes if you bring it back.</div>
                )}
              </>
            )
          )}
        </div>
        {!deleted && <div className={styles.verSide}>{side}</div>}
      </div>
    </div>,
    document.body,
  );
}
