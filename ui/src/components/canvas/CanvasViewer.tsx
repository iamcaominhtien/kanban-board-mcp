import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  addThread,
  boardFileUrl,
  canvasFailure,
  canvasKeys,
  useCanvas as useCanvasQuery,
  useCanvasThreads,
  type CanvasBoard,
} from '../../api/canvases';
import { useCanvas, type ViewCanvasRequest } from './CanvasContext';
import { BoardFrame, boardThumbUrl } from './BoardFrame';
import { BoardAnnotator, type CommentDrawMode, type CreatedAnnotation } from './BoardAnnotator';
import { CanvasCommentComposer } from './CanvasCommentComposer';
import { CanvasIcon } from './CanvasIcon';
import { CommentsPanel } from './CommentsPanel';
import { NOTE_BG } from './CanvasStatic';
import { PageMenu } from './PageMenu';
import { orderedBoards, stepBoard } from './planeMath';
import { isDocumentResponsive } from './responsiveDetect';
import { StreamPill } from '../workspace/StreamPill';
import { useToast } from '../Toast';
import { useCanvasMentions } from './useCanvasMentions';
import { useSize } from './useWidth';
import {
  DeviceFrame,
  ViewportControls,
  defaultViewportFor,
  effectiveViewportDims,
  type ViewportState,
} from './ViewportControls';
import styles from './Canvas.module.css';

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
  const qc = useQueryClient();
  const toast = useToast();
  const q = useCanvasQuery(request.id);
  const c = q.data;
  const mentions = useCanvasMentions(request.id, me);
  const [page, setPage] = useState<string | undefined>(request.pageId);
  const [current, setCurrent] = useState<string | null>(request.boardId ?? null);
  const [viewport, setViewport] = useState<ViewportState>(() => defaultViewportFor(1280));
  const [viewportTouched, setViewportTouched] = useState(false);
  const [grid, setGrid] = useState(false);
  const [side, setSide] = useState(!!request.comments);
  const [showFilmstrip, setShowFilmstrip] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [commentMode, setCommentMode] = useState<CommentDrawMode | null>(null);
  const [pendingAnn, setPendingAnn] = useState<CreatedAnnotation | null>(null);
  const [pendingBody, setPendingBody] = useState('');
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
  const threads = useCanvasThreads(request.id, !!c);

  useEffect(() => {
    if (board && !viewportTouched) {
      setViewport(defaultViewportFor(board.w));
    }
  }, [board, viewportTouched]);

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

  const pad = present ? 16 : 24;
  // pins on the page: a pin that sits on an element follows it when the page is drawn at another width
  const boardRef = useRef<HTMLDivElement>(null);
  const [, setLoadTick] = useState(0);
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
  const vpDims = effectiveViewportDims(viewport);
  const shownW = board ? (isResponsive && vpDims.w > 0 ? vpDims.w : board.w) : 0;
  const shownH = board ? (isResponsive && vpDims.h > 0 && viewport.showFrame ? vpDims.h : board.h) : 0;
  const shown = board ? { ...board, w: present ? board.w : shownW, h: present ? board.h : shownH } : undefined;
  const availW = Math.max(200, size.w - pad * 2);
  const availH = Math.max(200, size.h - (present ? 40 : 48));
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

  // Reset zoom, scroll, and any open annotation draft when switching boards
  useEffect(() => {
    setZoomMode('auto');
    setPendingAnn(null);
    setPendingBody('');
    if (typeof stageRef.current?.scrollTo === 'function') {
      stageRef.current.scrollTo({ top: 0, left: 0 });
    }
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
        if (document.querySelector('[data-testid="canvas-image-lightbox"]')) {
          return;
        }
        e.stopPropagation();
        e.preventDefault();
        if (pendingAnn) {
          setPendingAnn(null);
          setPendingBody('');
        } else if (commentMode) {
          setCommentMode(null);
        } else if (showShortcuts) {
          setShowShortcuts(false);
        } else if (grid) {
          setGrid(false);
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        go(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        go(-1);
      } else if (e.key.toLowerCase() === 'g') {
        setGrid((v) => !v);
      } else if (e.key.toLowerCase() === 'f' && !present) {
        setFocusMode((v) => !v);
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
  }, [go, grid, onClose, present, api, c, board, pageId, zoomBy, commentMode, pendingAnn, showShortcuts]);
  const boardThreads = useMemo(
    () => (threads.data ?? []).filter((t) => !!board && t.boardId === board.id),
    [threads.data, board],
  );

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
          <div className={styles.viewerStageInner} style={{ padding: present ? 16 : '16px 24px 72px' }}>
            <DeviceFrame
              category={viewport.category}
              showFrame={!present && isResponsive && viewport.showFrame}
              rotated={viewport.rotated}
              title={shown.name}
            >
              <div
                className={styles.viewerBoard}
                data-testid="canvas-viewer-board"
                ref={boardRef}
                style={{ width: shown.w * scale, height: shown.h * scale, position: 'relative' }}
              >
                <BoardFrame
                  canvasId={c.id}
                  board={shown}
                  scale={scale}
                  live
                  interactive={interact}
                  onLoaded={bumpLoaded}
                />
                {!interact && (!present || notes || side) && (
                  <BoardAnnotator
                    boardW={shown.w}
                    boardH={shown.h}
                    viewW={shown.w * scale}
                    viewH={shown.h * scale}
                    iframeEl={boardRef.current?.querySelector('iframe') ?? null}
                    threads={boardThreads}
                    selectedThreadId={selThread}
                    onSelectThread={(tid) => {
                      setSelThread(tid);
                      setSide(true);
                    }}
                    drawMode={!present && c.role !== 'viewer' ? commentMode : null}
                    onCreate={(ann) => {
                      setPendingAnn(ann);
                      setPendingBody('');
                    }}
                  />
                )}
              </div>
            </DeviceFrame>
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

  const submitPendingAnnotation = async () => {
    if (!c || !board || !pendingAnn || !pendingBody.trim()) return;
    try {
      const created = await addThread(c.id, {
        body: mentions.store(pendingBody.trim()),
        boardId: board.id,
        x: pendingAnn.x,
        y: pendingAnn.y,
        anchor: pendingAnn.anchor,
      });
      setPendingAnn(null);
      setPendingBody('');
      setCommentMode(null);
      setSelThread(created.id);
      setSide(true);
      void qc.invalidateQueries({ queryKey: canvasKeys.threads(c.id) });
    } catch (e) {
      toast.error('Comment failed', canvasFailure(e).message);
    }
  };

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
      {!present && !focusMode && (
        <div
          className={styles.viewerBar}
          data-testid="viewer-header"
          style={{ flexWrap: 'nowrap', height: 44, minHeight: 44, padding: '0 10px', gap: 6, overflow: 'visible' }}
        >
          <span className={styles.chip} style={{ flexShrink: 0 }}>
            <CanvasIcon name="canvas" size={12} />
          </span>
          <b
            style={{
              fontSize: 13.5,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: 160,
              flexShrink: 1,
            }}
            title={c?.title ?? 'Canvas'}
          >
            {c?.title ?? 'Canvas'}
          </b>
          {c && c.doc.pages.length > 0 && (
            <PageMenu
              pages={c.doc.pages}
              boards={c.doc.boards}
              pageId={pageId ?? null}
              direction="down"
              testIdPrefix="viewer"
              onSelect={(pid) => {
                setPage(pid);
                setCurrent(null);
              }}
            />
          )}
          {board && (
            <span
              className={styles.hint}
              style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 180 }}
              title={`${index + 1} of ${list.length} · ${board.name}`}
            >
              {board.name}
            </span>
          )}
          <span className={styles.spacer} />
          {isResponsive ? (
            <ViewportControls
              value={viewport}
              compact
              onChange={(next) => {
                setViewport(next);
                setViewportTouched(true);
              }}
            />
          ) : (
            board && (
              <span className={styles.hint} title="Fixed-width frame" style={{ whiteSpace: 'nowrap', fontSize: 11.5 }}>
                {Math.round(board.w)} × {Math.round(board.h)}
              </span>
            )
          )}
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSm} ${interact ? styles.btnOn : ''}`}
            aria-pressed={interact}
            onClick={() => {
              setInteract((v) => !v);
              setCommentMode(null);
            }}
            title="Click and type in the page, to try a prototype (I)"
            data-testid="canvas-interact"
            style={{ flexShrink: 0 }}
          >
            <CanvasIcon name="present" size={13} /> Try it
          </button>
          {c && <StreamPill targetKind="canvas" targetId={c.id} />}
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSm} ${side ? styles.btnOn : ''}`}
            aria-pressed={side}
            onClick={() => setSide((v) => !v)}
            style={{ flexShrink: 0 }}
          >
            <CanvasIcon name="comment" size={13} />
            {!!c?.openComments && <span className={styles.count}>{c.openComments}</span>}
          </button>
          {c && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSm}`}
              onClick={() => api.present({ id: c.id, boardId: board?.id, pageId })}
              title="Present (P)"
              aria-label="Present"
              style={{ flexShrink: 0 }}
            >
              <CanvasIcon name="present" size={13} />
            </button>
          )}
          {c?.canEdit && onEdit && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSm}`}
              onClick={() => onEdit(c.id, board?.id)}
              data-testid="canvas-open-editor"
              title="Open full canvas editor"
              style={{ flexShrink: 0 }}
            >
              Canvas
            </button>
          )}
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSm}`}
            onClick={() => setFocusMode(true)}
            title="Focus mode — hide header (F)"
            aria-label="Focus mode"
            data-testid="viewer-focus-btn"
            style={{ flexShrink: 0 }}
          >
            ⤢
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSm}`}
            onClick={onClose}
            autoFocus
            data-testid="canvas-viewer-close"
            style={{ flexShrink: 0 }}
          >
            Close
          </button>
        </div>
      )}
      <div className={styles.viewerMain} style={{ position: 'relative' }}>
        {content}
        {!present && pendingAnn && c && board && (
          <div
            data-testid="viewer-annotation-composer"
            style={{
              position: 'fixed',
              bottom: 74,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 380,
              maxWidth: '92vw',
              background: '#fff',
              border: '1px solid #c7d2cb',
              borderRadius: 12,
              boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
              padding: 10,
              zIndex: 130,
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 600, color: '#2e6f40', marginBottom: 6 }}>
              New {pendingAnn.kind} comment on “{board.name}”
            </div>
            <CanvasCommentComposer
              compact
              autoFocus
              value={pendingBody}
              onChange={setPendingBody}
              projectId={c.projectId}
              members={mentions.suggest}
              submitLabel="Post comment"
              testId="viewer-ann-input"
              onCancel={() => {
                setPendingAnn(null);
                setPendingBody('');
              }}
              onSubmit={() => void submitPendingAnnotation()}
            />
          </div>
        )}
        {!present && side && c && (
          <aside className={styles.viewerSide} data-testid="canvas-viewer-comments">
            <div className={styles.sideBody}>
              <CommentsPanel
                canvasId={c.id}
                title={c.title}
                projectId={c.projectId}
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
      {!present && showFilmstrip && list.length > 1 && !grid && c && (
        <div
          className={styles.filmstrip}
          data-testid="canvas-filmstrip"
          style={{
            position: 'fixed',
            bottom: 66,
            left: '50%',
            transform: 'translateX(-50%)',
            maxWidth: '90vw',
            borderRadius: 12,
            boxShadow: '0 14px 36px rgba(0,0,0,0.55)',
            border: '1px solid #2b3c31',
            zIndex: 85,
          }}
        >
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
              <span className={`${styles.filmName} ${b.id === board?.id ? styles.filmNameOn : ''}`}>{b.name}</span>
            </button>
          ))}
        </div>
      )}
      {!present && c && (
        <div
          data-testid="viewer-dock"
          style={{
            position: 'fixed',
            bottom: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: '5px 8px',
            borderRadius: 14,
            background: 'rgba(20, 29, 23, 0.94)',
            border: '1px solid #2e4035',
            boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
            color: '#edf5ef',
            zIndex: 90,
            fontSize: 12,
          }}
        >
          {list.length > 1 && (
            <>
              <button
                type="button"
                className={styles.pbBtn}
                onClick={() => go(-1)}
                title="Previous board (←)"
                aria-label="Previous board"
              >
                ‹
              </button>
              <span style={{ padding: '0 4px', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                {index + 1}/{list.length}
              </span>
              <button
                type="button"
                className={styles.pbBtn}
                onClick={() => go(1)}
                title="Next board (→)"
                aria-label="Next board"
              >
                ›
              </button>
              <button
                type="button"
                className={`${styles.pbBtn} ${showFilmstrip ? styles.pbOn : ''}`}
                aria-pressed={showFilmstrip}
                onClick={() => setShowFilmstrip((v) => !v)}
                title="Toggle board filmstrip"
                data-testid="viewer-filmstrip-toggle"
              >
                Filmstrip
              </button>
            </>
          )}
          <button
            type="button"
            className={`${styles.pbBtn} ${grid ? styles.pbOn : ''}`}
            aria-pressed={grid}
            onClick={() => setGrid((v) => !v)}
            title="All boards grid (G)"
          >
            <CanvasIcon name="grid" size={13} /> All
          </button>
          {!grid && shown && (
            <>
              <span style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.16)', margin: '0 2px' }} />
              <button type="button" className={styles.pbBtn} onClick={() => zoomBy(1 / 1.25)} title="Zoom out (-)">
                −
              </button>
              <button
                type="button"
                className={styles.pbBtn}
                onClick={() => setZoomMode((m) => (m === 1 ? 'auto' : 1))}
                title="Toggle 100% / Fit (0)"
                style={{ minWidth: 42, justifyContent: 'center', fontVariantNumeric: 'tabular-nums' }}
              >
                {Math.round(scale * 100)}%
              </button>
              <button type="button" className={styles.pbBtn} onClick={() => zoomBy(1.25)} title="Zoom in (+)">
                +
              </button>
              <button
                type="button"
                className={styles.pbBtn}
                onClick={() => setZoomMode((m) => (m === 'fit' ? 'fitWidth' : 'fit'))}
                title={zoomMode === 'fit' ? 'Fit width' : 'Fit whole page'}
              >
                {zoomMode === 'fit' ? 'Width' : 'Fit'}
              </button>
            </>
          )}
          {!grid && c.role !== 'viewer' && !interact && (
            <>
              <span style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.16)', margin: '0 2px' }} />
              {(
                [
                  ['pin', 'Pin', 'Pin comment at point'],
                  ['element', 'Element', 'Comment on a specific DOM element'],
                  ['box', 'Box', 'Draw a rectangle region to comment'],
                  ['freehand', 'Draw', 'Freehand draw to comment'],
                ] as const
              ).map(([m, label, hint]) => (
                <button
                  key={m}
                  type="button"
                  className={`${styles.pbBtn} ${commentMode === m ? styles.pbOn : ''}`}
                  aria-pressed={commentMode === m}
                  title={hint}
                  data-testid={`viewer-comment-mode-${m}`}
                  onClick={() => setCommentMode((cur) => (cur === m ? null : m))}
                >
                  {label}
                </button>
              ))}
            </>
          )}
          <span style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.16)', margin: '0 2px' }} />
          {focusMode && (
            <button
              type="button"
              className={`${styles.pbBtn} ${styles.pbOn}`}
              onClick={() => setFocusMode(false)}
              title="Exit focus mode (F)"
              style={{ whiteSpace: 'nowrap' }}
            >
              Show bar
            </button>
          )}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className={`${styles.pbBtn} ${showShortcuts ? styles.pbOn : ''}`}
              onClick={() => setShowShortcuts((v) => !v)}
              title="Keyboard shortcuts"
              aria-label="Keyboard shortcuts"
            >
              ?
            </button>
            {showShortcuts && (
              <div
                style={{
                  position: 'absolute',
                  bottom: 'calc(100% + 10px)',
                  right: 0,
                  width: 240,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: '#18221c',
                  border: '1px solid #2e4035',
                  boxShadow: '0 12px 30px rgba(0,0,0,0.5)',
                  fontSize: 11.5,
                  lineHeight: 1.7,
                  color: '#dbe8df',
                }}
              >
                <div>
                  <b>← / → / Space</b> — Prev / Next board
                </div>
                <div>
                  <b>G</b> — All boards grid
                </div>
                <div>
                  <b>F</b> — Focus mode (hide header)
                </div>
                <div>
                  <b>I</b> — Try it (interactive)
                </div>
                <div>
                  <b>P</b> — Present mode
                </div>
                <div>
                  <b>+ / − / 0</b> — Zoom / Fit
                </div>
                <div>
                  <b>Esc</b> — Close
                </div>
              </div>
            )}
          </div>
        </div>
      )}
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
