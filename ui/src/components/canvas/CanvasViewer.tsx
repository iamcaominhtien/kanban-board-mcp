import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { boardFileUrl, useCanvas as useCanvasQuery, useCanvasThreads, type CanvasBoard } from '../../api/canvases';
import { useCanvas, type ViewCanvasRequest } from './CanvasContext';
import { BoardFrame, boardThumbUrl } from './BoardFrame';
import { CanvasIcon } from './CanvasIcon';
import { CommentsPanel } from './CommentsPanel';
import { NOTE_BG } from './CanvasStatic';
import { orderedBoards, stepBoard, widthFor } from './planeMath';
import { isDocumentResponsive } from './responsiveDetect';
import { useAnchoredPins } from './pinAnchor';
import { StreamPill } from '../workspace/StreamPill';
import { useSize } from './useWidth';
import styles from './Canvas.module.css';

type Width = 'desktop' | 'tablet' | 'phone';
const WIDTHS: Record<Width, number> = { desktop: 1280, tablet: 820, phone: 390 };

/**
 * Lightweight live thumbnail for the filmstrip and All-boards grid: only mounts a scaled mini iframe
 * once scrolled into view, cropped to the thumbnail's aspect ratio so tall artboards stay fast.
 */
function LiveThumb({ canvasId, board, w, h }: { canvasId: string; board: CanvasBoard; w: number; h: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin: '120px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);

  if (board.kind !== 'html' || !board.content) {
    return <img src={boardThumbUrl(canvasId, board)} alt="" loading="lazy" />;
  }
  const url = boardFileUrl(canvasId, board.id, board.content.rev, board.content.entry);
  const s = w / Math.max(1, board.w);
  const frameH = Math.min(board.h, Math.ceil(h / s));
  return (
    <span
      ref={ref}
      style={{
        display: 'block',
        width: '100%',
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        background: '#fff',
      }}
    >
      {seen && (
        <iframe
          src={url}
          title={board.name}
          tabIndex={-1}
          loading="lazy"
          style={{
            display: 'block',
            width: board.w,
            height: frameH,
            border: 0,
            background: '#fff',
            transform: `scale(${s})`,
            transformOrigin: '0 0',
            pointerEvents: 'none',
          }}
        />
      )}
    </span>
  );
}

interface Props {
  request: ViewCanvasRequest;
  /** `view` is the large view of an embed; `present` is the dark full screen. */
  mode: 'view' | 'present';
  me: string;
  onClose: () => void;
  /** Called with "Open canvas" (the editor). */
  onEdit?: (canvasId: string, boardId?: string) => void;
}

/**
 * The large view of a canvas, from an embed: step through the boards in order, a filmstrip, the width switch, the
 * comments panel and the all-boards grid (G). Read only for everyone, takes no lock. With `mode="present"` it is the
 * dark full screen for a meeting.
 * @param props.request - Which canvas, board and page tab.
 * @param props.mode - Large view or Present.
 * @param props.me - Who is looking.
 * @param props.onClose - Called on Close or Esc.
 * @param props.onEdit - Open the editor.
 */
export function CanvasViewer({ request, mode, me, onClose, onEdit }: Props) {
  const api = useCanvas();
  const q = useCanvasQuery(request.id);
  const c = q.data;
  const [page, setPage] = useState<string | undefined>(request.pageId);
  const [current, setCurrent] = useState<string | null>(request.boardId ?? null);
  const [chosen, setWidth] = useState<Width | null>(null);
  const [grid, setGrid] = useState(false);
  const [side, setSide] = useState(!!request.comments);
  const [notes, setNotes] = useState(false);
  const [interact, setInteract] = useState(false);
  const [zoomMode, setZoomMode] = useState<'auto' | 'fit' | 'fitWidth' | number>('auto');
  const [barVisible, setBarVisible] = useState(true);
  const [selThread, setSelThread] = useState<string | null>(request.threadId ?? null);
  const hideTimer = useRef<number | undefined>(undefined);
  const { ref: stageRef, size } = useSize<HTMLDivElement>();
  const present = mode === 'present';

  // opened at a board (a notification): its page tab, not the first one
  const startPage = request.boardId ? c?.doc.boards.find((b) => b.id === request.boardId)?.page : undefined;
  const pageId = page ?? startPage ?? c?.doc.pages[0]?.id;
  const list = useMemo(() => (c && pageId ? orderedBoards(c.doc, pageId) : []), [c, pageId]);
  const board: CanvasBoard | undefined = list.find((b) => b.id === current) ?? list[0];
  const index = board ? list.findIndex((b) => b.id === board.id) : -1;
  // until a width is picked, a page is drawn at the width its frame was made for (a phone frame as a phone)
  const width: Width = chosen ?? (board ? widthFor(board.w) : 'desktop');
  const threads = useCanvasThreads(request.id, !!c && (side || (present && notes)));

  const go = useCallback(
    (dir: 1 | -1) => {
      const next = stepBoard(list, board?.id ?? null, dir);
      if (next) setCurrent(next.id);
    },
    [list, board],
  );

  // Present: the small bar shows on mouse move and hides after 3 seconds
  useEffect(() => {
    if (!present) return;
    const show = () => {
      setBarVisible(true);
      window.clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(() => setBarVisible(false), 3000);
    };
    show();
    window.addEventListener('mousemove', show);
    return () => {
      window.removeEventListener('mousemove', show);
      window.clearTimeout(hideTimer.current);
    };
  }, [present]);

  const pad = present ? 24 : 64;
  // pins on the page: a pin that sits on an element follows it when the page is drawn at another width
  const boardRef = useRef<HTMLDivElement>(null);
  const [loadTick, setLoadTick] = useState(0);
  const [responsiveMap, setResponsiveMap] = useState<Record<string, boolean>>({});
  const boardKey = board ? `${board.id}:${board.content?.rev ?? 0}` : '';
  const isResponsive = board?.kind === 'html' && !!responsiveMap[boardKey];
  const bumpLoaded = useCallback(() => {
    setLoadTick((t) => t + 1);
    if (board?.kind === 'html' && boardKey) {
      try {
        const frameDoc = boardRef.current?.querySelector('iframe')?.contentDocument;
        if (frameDoc) {
          const resp = isDocumentResponsive(frameDoc);
          setResponsiveMap((prev) => (prev[boardKey] === resp ? prev : { ...prev, [boardKey]: resp }));
        }
      } catch {
        // ignore cross-origin access errors
      }
    }
  }, [board?.kind, boardKey]);
  const shownW = board ? (isResponsive ? WIDTHS[width] : board.w) : 0;
  const shown = board ? { ...board, w: present ? board.w : shownW } : undefined;
  const availW = Math.max(200, size.w - pad * 2);
  const availH = Math.max(200, size.h - (present ? 48 : 56));
  const fitScale = shown ? Math.max(0.05, Math.min(availW / shown.w, availH / shown.h, 1.6)) : 1;
  const fitWidthScale = shown ? Math.max(0.1, Math.min(availW / shown.w, 1.25)) : 1;
  const isTall = !!shown && shown.h > shown.w * 1.4;
  const autoScale = isTall && !present ? fitWidthScale : fitScale;
  const scale =
    typeof zoomMode === 'number'
      ? Math.max(0.1, Math.min(3, zoomMode))
      : zoomMode === 'fit'
        ? fitScale
        : zoomMode === 'fitWidth'
          ? fitWidthScale
          : autoScale;

  const zoomBy = useCallback(
    (factor: number) => {
      setZoomMode((prev) => {
        const cur =
          typeof prev === 'number' ? prev : prev === 'fit' ? fitScale : prev === 'fitWidth' ? fitWidthScale : autoScale;
        return Math.max(0.1, Math.min(3, cur * factor));
      });
    },
    [autoScale, fitScale, fitWidthScale],
  );

  // Reset zoom and scroll to top when switching boards
  useEffect(() => {
    setZoomMode('auto');
    stageRef.current?.scrollTo({ top: 0, left: 0 });
  }, [board?.id, stageRef]);

  // Ctrl/Cmd + wheel (and trackpad pinch) zooms the viewer stage
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [stageRef, zoomBy, grid, shown?.id]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable=true]')) {
        if (e.key === 'Escape') (target as HTMLElement).blur();
        return;
      }
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        if (grid) setGrid(false);
        else onClose();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        go(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        go(-1);
      } else if (e.key.toLowerCase() === 'g') {
        setGrid((v) => !v);
      } else if (e.key.toLowerCase() === 'i') {
        setInteract((v) => !v);
      } else if (e.key.toLowerCase() === 'p' && !present && c) {
        api.present({ id: c.id, boardId: board?.id, pageId });
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomBy(1.25);
      } else if (e.key === '-') {
        e.preventDefault();
        zoomBy(1 / 1.25);
      } else if (e.key === '0') {
        e.preventDefault();
        setZoomMode('auto');
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [go, grid, onClose, present, api, c, board, pageId, zoomBy]);
  const boardThreads = useMemo(
    () => (threads.data ?? []).filter((t) => !!board && t.boardId === board.id),
    [threads.data, board],
  );
  const pinAt = useAnchoredPins({
    threads: boardThreads,
    frameFor: () => boardRef.current?.querySelector('iframe') ?? null,
    sizeOf: () => (shown ? { w: shown.w, h: shown.h } : null),
    tick: `${loadTick}|${board?.id}|${shown?.w}x${shown?.h}`,
  });

  const near = useMemo(() => {
    if (!c || !board) return [];
    const ids = new Set(
      c.doc.arrows.filter((a) => a.from === board.id || a.to === board.id).flatMap((a) => [a.from, a.to]),
    );
    return c.doc.notes.filter((n) => ids.has(n.id));
  }, [c, board]);

  const empty = !!c && !list.length;
  let content;
  if (q.isLoading) content = <div style={{ margin: 'auto', color: '#9db3a5' }}>Loading…</div>;
  else if (q.isError || !c)
    content = (
      <div style={{ margin: 'auto', textAlign: 'center' }} data-testid="canvas-viewer-missing">
        <b>Canvas not found</b>
        <div style={{ color: '#9db3a5' }}>It was deleted, or you do not have access.</div>
      </div>
    );
  else if (empty) content = <div style={{ margin: 'auto', color: '#9db3a5' }}>This page has no frames yet.</div>;
  else if (grid) {
    content = (
      <div className={styles.gridView} data-testid="canvas-grid">
        {list.map((b, i) => (
          <button
            key={b.id}
            type="button"
            className={`${styles.gridCell} ${b.id === board?.id ? styles.gridCellOn : ''}`}
            onClick={() => {
              setCurrent(b.id);
              setGrid(false);
            }}
          >
            <span className={styles.gridThumb}>
              <LiveThumb canvasId={c.id} board={b} w={240} h={160} />
            </span>
            <div style={{ marginTop: 6, fontWeight: 700, fontSize: 13 }}>
              {i + 1} · {b.name}
            </div>
            <div style={{ color: '#9db3a5', fontSize: 12 }}>
              {Math.round(b.w)} x {Math.round(b.h)}
            </div>
          </button>
        ))}
      </div>
    );
  } else if (shown) {
    content = (
      <div className={styles.viewerStageWrap}>
        {list.length > 1 && (
          <>
            <button
              type="button"
              className={styles.navBtn}
              style={{ left: 14 }}
              aria-label="Previous board"
              onClick={() => go(-1)}
            >
              <CanvasIcon name="left" size={20} />
            </button>
            <button
              type="button"
              className={styles.navBtn}
              style={{ right: 14 }}
              aria-label="Next board"
              onClick={() => go(1)}
            >
              <CanvasIcon name="right" size={20} />
            </button>
          </>
        )}
        <div
          className={styles.viewerStage}
          ref={stageRef}
          style={present ? { background: '#0b120d', overflow: 'hidden' } : undefined}
        >
          <div className={styles.viewerStageInner} style={present ? { padding: 24 } : undefined}>
            <div
              className={styles.viewerBoard}
              data-testid="canvas-viewer-board"
              ref={boardRef}
              style={{ width: shown.w * scale, height: shown.h * scale }}
            >
              <BoardFrame
                canvasId={c.id}
                board={shown}
                scale={scale}
                live
                interactive={interact}
                onLoaded={bumpLoaded}
              />
              {(side || (present && notes)) &&
                !interact &&
                boardThreads.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`${styles.pin} ${selThread === t.id ? styles.pinOn : ''} ${t.status === 'resolved' ? styles.pinResolved : t.byAi ? styles.pinAi : ''}`}
                    style={{ left: `${(pinAt[t.id]?.x ?? t.x) * 100}%`, top: `${(pinAt[t.id]?.y ?? t.y) * 100}%` }}
                    onClick={() => {
                      setSelThread(t.id);
                      setSide(true);
                    }}
                    aria-label={`Comment ${t.number}`}
                    data-testid="canvas-viewer-pin"
                  >
                    {t.number}
                  </button>
                ))}
            </div>
            {present && notes && near.length > 0 && (
              <div
                style={{
                  position: 'fixed',
                  left: 24,
                  top: 24,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  maxWidth: 220,
                }}
              >
                {near.map((n) => (
                  <div
                    key={n.id}
                    style={{
                      background: NOTE_BG[n.color],
                      color: '#3a2e0a',
                      padding: '9px 10px',
                      borderRadius: 3,
                      font: "500 18px/1.15 'Caveat', cursive",
                      boxShadow: '0 3px 8px rgba(0,0,0,.3)',
                    }}
                  >
                    {n.text}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const tabs = c && c.doc.pages.length > 1 && (grid || !present) && (
    <div className={styles.tabs} style={{ background: '#0b120d', borderColor: '#1e2a22' }}>
      {c.doc.pages.map((p) => (
        <button
          key={p.id}
          type="button"
          className={`${styles.tab} ${p.id === pageId ? styles.tabOn : ''}`}
          onClick={() => {
            setPage(p.id);
            setCurrent(null);
          }}
        >
          {p.name}
        </button>
      ))}
    </div>
  );

  return createPortal(
    <div
      className={present ? styles.present : `${styles.root} ${styles.viewer}`}
      role="dialog"
      aria-modal="true"
      aria-label={c?.title ?? 'Canvas'}
      data-testid={present ? 'canvas-present' : 'canvas-viewer'}
      data-canvas-layer
      style={present ? { display: 'flex', flexDirection: 'column', alignItems: 'stretch' } : undefined}
    >
      {!present && (
        <div className={styles.viewerBar}>
          <span className={styles.chip}>
            <CanvasIcon name="canvas" size={12} /> CANVAS
          </span>
          <b style={{ fontSize: 15 }}>{c?.title ?? 'Canvas'}</b>
          {board && (
            <span className={styles.hint}>
              {index + 1} of {list.length} · {board.name}
            </span>
          )}
          <span className={styles.spacer} />
          {isResponsive ? (
            <div className={styles.segmented} role="group" aria-label="Page width">
              {(['desktop', 'tablet', 'phone'] as Width[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  aria-pressed={width === w}
                  onClick={() => setWidth(w)}
                  title={`${WIDTHS[w]} px`}
                >
                  <CanvasIcon name={w} size={14} /> {w[0].toUpperCase() + w.slice(1)}
                </button>
              ))}
            </div>
          ) : (
            board && (
              <span className={styles.hint} title="Fixed-width frame">
                {Math.round(board.w)} × {Math.round(board.h)}
              </span>
            )
          )}
          {!grid && shown && (
            <div className={styles.segmented} role="group" aria-label="Zoom">
              <button type="button" onClick={() => zoomBy(1 / 1.25)} title="Zoom out (-)" aria-label="Zoom out">
                −
              </button>
              <button
                type="button"
                onClick={() => setZoomMode((m) => (m === 1 ? 'auto' : 1))}
                title="Toggle 100% / Fit (0)"
                style={{ minWidth: 46, justifyContent: 'center' }}
              >
                {Math.round(scale * 100)}%
              </button>
              <button type="button" onClick={() => zoomBy(1.25)} title="Zoom in (+)" aria-label="Zoom in">
                +
              </button>
              <button
                type="button"
                onClick={() => setZoomMode((m) => (m === 'fit' ? 'fitWidth' : 'fit'))}
                title={zoomMode === 'fit' ? 'Fit width' : 'Fit whole page'}
              >
                {zoomMode === 'fit' ? 'Width' : 'Fit'}
              </button>
            </div>
          )}
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSm} ${grid ? styles.btnOn : ''}`}
            aria-pressed={grid}
            onClick={() => setGrid((v) => !v)}
            title="All boards (G)"
          >
            <CanvasIcon name="grid" size={14} /> All
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSm} ${interact ? styles.btnOn : ''}`}
            aria-pressed={interact}
            onClick={() => setInteract((v) => !v)}
            title="Click and type in the page, to try a prototype (I). Arrow keys and Esc work again when this is off."
            data-testid="canvas-interact"
          >
            <CanvasIcon name="present" size={14} /> Try it
          </button>
          {c && <StreamPill targetKind="canvas" targetId={c.id} />}
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSm} ${side ? styles.btnOn : ''}`}
            aria-pressed={side}
            onClick={() => setSide((v) => !v)}
          >
            <CanvasIcon name="comment" size={14} /> Comments
            {!!c?.openComments && <span className={styles.count}>{c.openComments}</span>}
          </button>
          {c && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSm}`}
              onClick={() => {
                api.present({ id: c.id, boardId: board?.id, pageId });
              }}
              title="Present (P)"
            >
              <CanvasIcon name="present" size={14} /> Present
            </button>
          )}
          {c?.canEdit && onEdit && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSm}`}
              onClick={() => onEdit(c.id, board?.id)}
              data-testid="canvas-open-editor"
            >
              Open canvas
            </button>
          )}
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSm}`}
            onClick={onClose}
            autoFocus
            data-testid="canvas-viewer-close"
          >
            Close
          </button>
        </div>
      )}
      {tabs}
      <div className={styles.viewerMain} style={{ position: 'relative' }}>
        {content}
        {!present && side && c && (
          <aside className={styles.viewerSide} data-testid="canvas-viewer-comments">
            <div className={styles.sideBody}>
              <CommentsPanel
                canvasId={c.id}
                title={c.title}
                threads={threads.data ?? []}
                boards={c.doc.boards}
                boardId={board?.id ?? null}
                selectedThread={selThread}
                onSelectThread={setSelThread}
                canComment={c.role !== 'viewer'}
                me={me}
                filters={['open', 'resolved', 'board']}
                newOnBoard
              />
            </div>
          </aside>
        )}
        {present && notes && side && c && (
          <aside className={styles.presentComments}>
            <CommentsPanel
              canvasId={c.id}
              title={c.title}
              threads={threads.data ?? []}
              boards={c.doc.boards}
              boardId={board?.id ?? null}
              selectedThread={selThread}
              onSelectThread={setSelThread}
              canComment={false}
              me={me}
              filters={['open']}
            />
          </aside>
        )}
      </div>
      {!present && list.length > 1 && !grid && c && (
        <div className={styles.filmstrip} data-testid="canvas-filmstrip">
          {list.map((b, i) => (
            <button
              key={b.id}
              type="button"
              className={styles.filmItem}
              onClick={() => setCurrent(b.id)}
              title={`${i + 1} · ${b.name}`}
              aria-label={b.name}
              aria-current={b.id === board?.id ? 'true' : undefined}
            >
              <span className={`${styles.film} ${b.id === board?.id ? styles.filmOn : ''}`}>
                <LiveThumb canvasId={c.id} board={b} w={84} h={56} />
              </span>
              {/* the board's name under its picture, as in the design (H1) */}
              <span className={`${styles.filmName} ${b.id === board?.id ? styles.filmNameOn : ''}`}>{b.name}</span>
            </button>
          ))}
        </div>
      )}
      {!present && <div className={styles.keysHint}>← → move · Space next · G all boards · P present · Esc close</div>}
      {present && (
        <div
          className={`${styles.presentBar} ${barVisible ? '' : styles.presentBarHidden}`}
          role="toolbar"
          aria-label="Present"
        >
          <button type="button" className={styles.pbBtn} onClick={() => go(-1)} aria-label="Previous">
            <CanvasIcon name="left" size={16} />
          </button>
          <span style={{ padding: '0 8px', fontWeight: 700 }} data-testid="present-position">
            {index + 1} / {list.length}
          </span>
          <button type="button" className={styles.pbBtn} onClick={() => go(1)} aria-label="Next">
            <CanvasIcon name="right" size={16} />
          </button>
          <span style={{ width: 1, height: 18, background: 'rgba(255,255,255,.2)', margin: '0 4px' }} />
          <button
            type="button"
            className={`${styles.pbBtn} ${interact ? styles.pbOn : ''}`}
            aria-pressed={interact}
            onClick={() => setInteract((v) => !v)}
            data-testid="present-interact"
          >
            Try it
          </button>
          <button
            type="button"
            className={`${styles.pbBtn} ${notes ? styles.pbOn : ''}`}
            aria-pressed={notes}
            onClick={() => setNotes((v) => !v)}
          >
            <CanvasIcon name="note" size={14} /> Notes
          </button>
          <button
            type="button"
            className={`${styles.pbBtn} ${side ? styles.pbOn : ''}`}
            aria-pressed={side}
            onClick={() => {
              setSide((v) => !v);
              setNotes(true);
            }}
          >
            <CanvasIcon name="comment" size={14} /> Comments
          </button>
          <button
            type="button"
            className={`${styles.pbBtn} ${grid ? styles.pbOn : ''}`}
            aria-pressed={grid}
            onClick={() => setGrid((v) => !v)}
            title="All boards (G)"
          >
            <CanvasIcon name="grid" size={14} />
          </button>
          <span style={{ width: 1, height: 18, background: 'rgba(255,255,255,.2)', margin: '0 4px' }} />
          <button type="button" className={styles.pbBtn} onClick={onClose} data-testid="present-exit">
            Exit
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
