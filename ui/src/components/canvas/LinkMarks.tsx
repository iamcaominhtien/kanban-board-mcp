/**
 * The links of the open frame, drawn over the plane: a dashed arrow and "Goes to …" for the selected element, a small
 * mark on the others. They are no part of the canvas, so they can't be moved and are never in a downloaded picture.
 */
import { useEffect, useState } from 'react';
import type { CanvasBoard, CanvasDoc, DeletedEntry } from '../../api/canvases';
import type { PartsView } from './edit/parts';
import { linkOf, linkState, linkedIn, titleFrom, type LinkState } from './links';
import { ShellIcon } from './shell/ShellIcon';
import styles from './LinkMarks.module.css';

/** A box in screen pixels of the plane. */
export interface PlaneBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

const goes = (doc: CanvasDoc, state: LinkState, from: CanvasBoard) =>
  state.kind === 'frame'
    ? `Goes to ${titleFrom(doc, state.board, from.page)}`
    : state.kind === 'deleted'
      ? `Link broken: “${state.name}” was deleted`
      : 'Link broken: that frame is not on this canvas';

/** A curve from one box to another, leaving and arriving on the sides that face each other. */
export function arrowPath(a: PlaneBox, b: PlaneBox): string {
  const beside = b.left >= a.left + a.width || b.left + b.width <= a.left;
  if (beside) {
    const right = b.left >= a.left + a.width;
    const x1 = right ? a.left + a.width : a.left;
    const y1 = a.top + a.height / 2;
    const x2 = right ? b.left : b.left + b.width;
    const y2 = Math.min(b.top + b.height - 12, Math.max(b.top + 12, y1 - a.height * 2));
    const mid = (x1 + x2) / 2;
    return `M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`;
  }
  const below = b.top > a.top;
  const x1 = a.left + a.width / 2;
  const y1 = below ? a.top + a.height : a.top;
  const x2 = Math.min(b.left + b.width - 12, Math.max(b.left + 12, x1));
  const y2 = below ? b.top : b.top + b.height;
  const mid = (y1 + y2) / 2;
  return `M${x1} ${y1} C${x1} ${mid} ${x2} ${mid} ${x2} ${y2}`;
}

/** The arrow, the pill and the badges that show on the plane where the elements of a frame go. */
export function LinkMarks({
  view,
  doc,
  deleted,
  board,
  boxOf,
  zoom,
  onShow,
}: {
  view: PartsView;
  doc: CanvasDoc;
  deleted: DeletedEntry[];
  /** The open frame. */
  board: CanvasBoard;
  boxOf: (b: CanvasBoard) => PlaneBox;
  zoom: number;
  /** Bring the frame a link goes to into sight. */
  onShow: (to: CanvasBoard) => void;
}) {
  // what the frame scrolls moves its elements without changing the page
  const [, redraw] = useState(0);
  useEffect(() => {
    const d = view.doc;
    const f = () => redraw((n) => n + 1);
    d.addEventListener('scroll', f, true);
    return () => d.removeEventListener('scroll', f, true);
  }, [view.doc]);

  const frame = boxOf(board);
  const picked = view.sel.length === 1 && linkOf(view.sel[0]) ? view.sel[0] : null;
  const place = (el: Element): PlaneBox | null => {
    const r = el.getBoundingClientRect();
    // scrolled out of the frame, or not shown
    if ((!r.width && !r.height) || r.right < 0 || r.bottom < 0 || r.left > board.w || r.top > board.h) return null;
    return {
      left: frame.left + r.left * zoom,
      top: frame.top + r.top * zoom,
      width: r.width * zoom,
      height: r.height * zoom,
    };
  };
  const state = picked ? linkState(doc, linkOf(picked), deleted) : null;
  const from = picked ? place(picked) : null;
  const target = state?.kind === 'frame' && state.board.page === board.page && state.board.id !== board.id;
  const broken = !!state && state.kind !== 'frame';

  return (
    <div className={styles.layer} data-testid="canvas-links">
      {from && state?.kind === 'frame' && target && (
        <svg className={styles.arrow} aria-hidden="true" data-testid="canvas-link-arrow">
          <defs>
            <marker
              id="kb-link-tip"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="9"
              markerHeight="9"
              orient="auto"
            >
              <path d="M1 1 9 5 1 9" fill="none" strokeWidth="1.6" />
            </marker>
          </defs>
          <path d={arrowPath(from, boxOf(state.board))} markerEnd="url(#kb-link-tip)" />
        </svg>
      )}
      {state && (
        <button
          type="button"
          className={`${styles.pill} ${broken ? styles.broken : ''}`}
          style={{ left: frame.left + frame.width / 2, top: frame.top + frame.height + 12 }}
          // nothing to go to when it is broken: the panel says what to do
          disabled={broken}
          onClick={() => state.kind === 'frame' && onShow(state.board)}
          data-ui
          data-testid="canvas-link-pill"
        >
          <ShellIcon name={broken ? 'warning' : 'link'} size={13} />
          <span>{goes(doc, state, board)}</span>
        </button>
      )}
      {linkedIn(view.doc.body).map((el, i) => {
        if (el === picked || view.sel.includes(el as HTMLElement)) return null;
        const at = place(el);
        if (!at) return null;
        const s = linkState(doc, linkOf(el), deleted);
        const words = goes(doc, s, board);
        return (
          <span
            key={i}
            className={`${styles.badge} ${s.kind === 'frame' ? '' : styles.broken}`}
            style={{ left: at.left + at.width, top: at.top }}
            title={words}
            role="img"
            aria-label={words}
            data-testid="canvas-link-badge"
          >
            <ShellIcon name="link" size={12} />
          </span>
        );
      })}
    </div>
  );
}
