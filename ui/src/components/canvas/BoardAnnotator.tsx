import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnchorKind, CanvasThread, PinAnchor } from '../../api/canvases';
import { anchorAt, resolveAnchor, selectorFor } from './pinAnchor';
import styles from './Canvas.module.css';

export type CommentDrawMode = 'pin' | 'element' | 'box' | 'freehand';

export interface CreatedAnnotation {
  kind: AnchorKind;
  x: number;
  y: number;
  anchor: PinAnchor | null;
}

interface HoverBox {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

interface Props {
  /** Logical board dimensions in pixels. */
  boardW: number;
  boardH: number;
  /** Rendered overlay dimensions in pixels (e.g. boardW * scale). */
  viewW: number;
  viewH: number;
  /** Live iframe element of this board (if HTML & loaded) for DOM element picking. */
  iframeEl?: HTMLIFrameElement | null;
  /** Dynamic getter for the board's live iframe (preferred when iframe mounts asynchronously). */
  getIframe?: () => HTMLIFrameElement | null;
  /** Threads pinned to this board. */
  threads: CanvasThread[];
  selectedThreadId: string | null;
  onSelectThread: (threadId: string) => void;
  /** Active creation mode, or null when only displaying existing annotations. */
  drawMode: CommentDrawMode | null;
  onCreate?: (ann: CreatedAnnotation) => void;
  /** Optional custom highlight color. */
  accent?: string;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

function downsample(pts: [number, number][], max = 200): [number, number][] {
  if (pts.length <= max) return pts;
  const last = pts.length - 1;
  const out: [number, number][] = [];
  for (let i = 0; i < max; i++) {
    out.push(pts[Math.floor((i * last) / (max - 1))]);
  }
  return out;
}

function pointsToSvgPath(pts: [number, number][], w: number, h: number): string {
  if (pts.length < 2) return '';
  return pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${(x * w).toFixed(1)},${(y * h).toFixed(1)}`).join(' ');
}

function getIframeDoc(iframeEl: HTMLIFrameElement | null): Document | null {
  try {
    return iframeEl?.contentDocument ?? null;
  } catch {
    return null;
  }
}

/** Shared overlay for rendering and creating 4-mode comment annotations (pin, element, box, freehand) on a board. */
export function BoardAnnotator({
  boardW,
  boardH,
  viewW,
  viewH,
  iframeEl,
  getIframe,
  threads,
  selectedThreadId,
  onSelectThread,
  drawMode,
  onCreate,
  accent = '#2e6f40',
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [hoverBox, setHoverBox] = useState<HoverBox | null>(null);
  const [dragBox, setDragBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [stroke, setStroke] = useState<[number, number][] | null>(null);
  const [, setAnchorTick] = useState(0);

  const getLiveIframe = useCallback((): HTMLIFrameElement | null => {
    const dyn = getIframe?.();
    if (dyn && dyn.isConnected) return dyn;
    if (iframeEl && iframeEl.isConnected) return iframeEl;
    return (hostRef.current?.parentElement?.querySelector('iframe') as HTMLIFrameElement | null) ?? null;
  }, [getIframe, iframeEl]);

  // Re-resolve DOM-anchored pins once the board iframe finishes loading and after a short layout settle delay.
  useEffect(() => {
    const bump = () => setAnchorTick((n) => n + 1);
    const live = getLiveIframe();
    if (live) live.addEventListener('load', bump);
    const t = window.setTimeout(bump, 700);
    return () => {
      if (live) live.removeEventListener('load', bump);
      window.clearTimeout(t);
    };
  }, [getLiveIframe, boardW, boardH]);

  useEffect(() => {
    if (!drawMode) {
      setHoverBox(null);
      setDragBox(null);
      setStroke(null);
    }
  }, [drawMode]);

  const toNorm = useCallback((clientX: number, clientY: number): [number, number] => {
    const r = hostRef.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return [0.5, 0.5];
    return [clamp01((clientX - r.left) / r.width), clamp01((clientY - r.top) / r.height)];
  }, []);

  const inspectElementAt = useCallback(
    (
      nx: number,
      ny: number,
    ): { el: Element; rect: { x: number; y: number; w: number; h: number }; label: string } | null => {
      const doc = getIframeDoc(getLiveIframe());
      if (!doc) return null;
      const px = nx * boardW;
      const py = ny * boardH;
      let el: Element | null = null;
      try {
        el = doc.elementFromPoint(px, py);
      } catch {
        return null;
      }
      if (!el || el === doc.documentElement || el === doc.body) return null;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return null;
      const tag = el.tagName.toLowerCase();
      const txt = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 28);
      return {
        el,
        rect: {
          x: clamp01(r.left / boardW),
          y: clamp01(r.top / boardH),
          w: clamp01(r.width / boardW),
          h: clamp01(r.height / boardH),
        },
        label: txt ? `<${tag}> "${txt}"` : `<${tag}>`,
      };
    },
    [getLiveIframe, boardW, boardH],
  );

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drawMode) return;
    const [nx, ny] = toNorm(e.clientX, e.clientY);
    if (drawMode === 'element') {
      const hit = inspectElementAt(nx, ny);
      setHoverBox(hit ? { ...hit.rect, label: hit.label } : null);
      return;
    }
    if (drawMode === 'box' && dragBox) {
      setDragBox((b) => (b ? { ...b, x1: nx, y1: ny } : null));
      return;
    }
    if (drawMode === 'freehand' && stroke) {
      setStroke((prev) => {
        if (!prev) return [[nx, ny]];
        const last = prev[prev.length - 1];
        const dist = Math.hypot((nx - last[0]) * viewW, (ny - last[1]) * viewH);
        if (dist < 3) return prev;
        return [...prev, [nx, ny]];
      });
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!drawMode || !onCreate) return;
    e.stopPropagation();
    e.preventDefault();
    const [nx, ny] = toNorm(e.clientX, e.clientY);

    if (drawMode === 'pin') {
      const doc = getIframeDoc(getLiveIframe());
      const a = doc ? anchorAt(doc, nx * boardW, ny * boardH, boardW) : null;
      onCreate({
        kind: 'point',
        x: nx,
        y: ny,
        anchor: a ? { ...a, kind: 'point' } : { kind: 'point', ox: 0.5, oy: 0.5, w: Math.round(boardW) },
      });
      return;
    }

    if (drawMode === 'element') {
      const hit = inspectElementAt(nx, ny);
      if (hit) {
        const text = (hit.el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
        onCreate({
          kind: 'element',
          x: hit.rect.x + hit.rect.w / 2,
          y: hit.rect.y,
          anchor: {
            kind: 'element',
            sel: selectorFor(hit.el),
            ...(text ? { text } : {}),
            ox: 0.5,
            oy: 0.5,
            w: Math.round(boardW),
            rect: hit.rect,
          },
        });
      } else {
        onCreate({
          kind: 'point',
          x: nx,
          y: ny,
          anchor: { kind: 'point', ox: 0.5, oy: 0.5, w: Math.round(boardW) },
        });
      }
      setHoverBox(null);
      return;
    }

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (drawMode === 'box') {
      setDragBox({ x0: nx, y0: ny, x1: nx, y1: ny });
    } else if (drawMode === 'freehand') {
      setStroke([[nx, ny]]);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!drawMode || !onCreate) return;
    if (drawMode === 'box' && dragBox) {
      e.stopPropagation();
      const x = Math.min(dragBox.x0, dragBox.x1);
      const y = Math.min(dragBox.y0, dragBox.y1);
      const w = Math.abs(dragBox.x1 - dragBox.x0);
      const h = Math.abs(dragBox.y1 - dragBox.y0);
      setDragBox(null);
      if (w * viewW >= 8 && h * viewH >= 8) {
        onCreate({
          kind: 'box',
          x,
          y,
          anchor: { kind: 'box', ox: 0.5, oy: 0.5, w: Math.round(boardW), rect: { x, y, w, h } },
        });
      }
      return;
    }
    if (drawMode === 'freehand' && stroke) {
      e.stopPropagation();
      const pts = downsample(stroke, 200);
      setStroke(null);
      if (pts.length >= 2) {
        onCreate({
          kind: 'freehand',
          x: pts[0][0],
          y: pts[0][1],
          anchor: { kind: 'freehand', ox: 0.5, oy: 0.5, w: Math.round(boardW), points: pts },
        });
      }
    }
  };

  const doc = getIframeDoc(getLiveIframe());

  return (
    <div
      ref={hostRef}
      data-testid="board-annotator"
      data-draw-mode={drawMode ?? 'none'}
      onPointerMove={onPointerMove}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerLeave={() => setHoverBox(null)}
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: drawMode ? 'auto' : 'none',
        cursor: drawMode ? (drawMode === 'element' ? 'pointer' : 'crosshair') : 'default',
        zIndex: 8,
      }}
    >
      {/* Existing freehand paths */}
      <svg
        width={viewW}
        height={viewH}
        viewBox={`0 0 ${viewW} ${viewH}`}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' }}
      >
        {threads.map((t) => {
          const pts = t.anchor?.points;
          if (!pts || pts.length < 2) return null;
          const active = t.id === selectedThreadId;
          return (
            <path
              key={`fh-${t.id}`}
              d={pointsToSvgPath(pts, viewW, viewH)}
              fill="none"
              stroke={active ? '#1d4ed8' : '#e11d48'}
              strokeWidth={active ? 3.5 : 2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={t.status === 'resolved' ? 0.35 : 0.9}
            />
          );
        })}
        {stroke && stroke.length >= 2 && (
          <path
            d={pointsToSvgPath(stroke, viewW, viewH)}
            fill="none"
            stroke="#e11d48"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>

      {/* Existing box & element outlines */}
      {threads.map((t) => {
        const a = t.anchor;
        const kind = a?.kind;
        const active = t.id === selectedThreadId;
        let rect = a?.rect ?? null;
        if (kind === 'element' && a?.sel && doc) {
          try {
            const el = doc.querySelector(a.sel);
            if (el) {
              const r = el.getBoundingClientRect();
              if (r.width || r.height) {
                rect = {
                  x: clamp01(r.left / boardW),
                  y: clamp01(r.top / boardH),
                  w: clamp01(r.width / boardW),
                  h: clamp01(r.height / boardH),
                };
              }
            }
          } catch {
            /* fall back to stored rect */
          }
        }

        // Compute pin badge coordinates
        let px = t.x * viewW;
        let py = t.y * viewH;
        if (rect) {
          px = rect.x * viewW;
          py = rect.y * viewH;
        } else if (a?.points && a.points.length > 0) {
          px = a.points[0][0] * viewW;
          py = a.points[0][1] * viewH;
        } else if (a && doc) {
          const resolved = resolveAnchor(doc, a);
          if (resolved) {
            px = (resolved.x / boardW) * viewW;
            py = (resolved.y / boardH) * viewH;
          }
        }

        return (
          <div key={t.id} style={{ display: 'contents' }}>
            {rect && (kind === 'box' || kind === 'element') && (
              <div
                data-testid={`annotation-${kind}-${t.number}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectThread(t.id);
                }}
                style={{
                  position: 'absolute',
                  left: rect.x * viewW,
                  top: rect.y * viewH,
                  width: Math.max(8, rect.w * viewW),
                  height: Math.max(8, rect.h * viewH),
                  border: active
                    ? '2px solid #1d4ed8'
                    : kind === 'element'
                      ? `2px solid ${accent}`
                      : '2px dashed #e11d48',
                  background: active
                    ? 'rgba(29, 78, 216, 0.12)'
                    : kind === 'element'
                      ? 'rgba(46, 111, 64, 0.1)'
                      : 'rgba(225, 29, 72, 0.08)',
                  borderRadius: 4,
                  pointerEvents: drawMode ? 'none' : 'auto',
                  cursor: 'pointer',
                  opacity: t.status === 'resolved' ? 0.35 : 1,
                }}
              />
            )}
            <button
              type="button"
              className={`${styles.pin} ${active ? styles.pinOn : ''} ${t.status === 'resolved' ? styles.pinResolved : t.byAi ? styles.pinAi : ''}`}
              style={{ left: px, top: py, pointerEvents: drawMode ? 'none' : 'auto' }}
              data-ui
              data-testid={`annotation-pin-${t.number}`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectThread(t.id);
              }}
              aria-label={`Comment ${t.number}`}
            >
              {t.number}
            </button>
          </div>
        );
      })}

      {/* Live element hover highlight */}
      {hoverBox && drawMode === 'element' && (
        <div
          data-testid="annotator-element-hover"
          style={{
            position: 'absolute',
            left: hoverBox.x * viewW,
            top: hoverBox.y * viewH,
            width: Math.max(4, hoverBox.w * viewW),
            height: Math.max(4, hoverBox.h * viewH),
            border: `2px solid ${accent}`,
            background: 'rgba(46, 111, 64, 0.14)',
            borderRadius: 3,
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              position: 'absolute',
              top: -22,
              left: 0,
              background: '#18221c',
              color: '#edf5ef',
              fontSize: 10.5,
              padding: '2px 6px',
              borderRadius: 4,
              whiteSpace: 'nowrap',
              boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
            }}
          >
            {hoverBox.label}
          </span>
        </div>
      )}

      {/* Live box drag preview */}
      {dragBox && drawMode === 'box' && (
        <div
          style={{
            position: 'absolute',
            left: Math.min(dragBox.x0, dragBox.x1) * viewW,
            top: Math.min(dragBox.y0, dragBox.y1) * viewH,
            width: Math.abs(dragBox.x1 - dragBox.x0) * viewW,
            height: Math.abs(dragBox.y1 - dragBox.y0) * viewH,
            border: '2px dashed #e11d48',
            background: 'rgba(225, 29, 72, 0.1)',
            borderRadius: 4,
            pointerEvents: 'none',
          }}
        />
      )}
    </div>
  );
}
