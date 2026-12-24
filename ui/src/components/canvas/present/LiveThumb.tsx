import { useEffect, useRef, useState } from 'react';
import { boardFileUrl, type CanvasBoard } from '../../../api/canvases';
import { boardThumbUrl } from '../BoardFrame';

function scrollerOf(el: Element): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(p);
    if (/auto|scroll/.test(`${overflowX} ${overflowY}`)) return p;
  }
  return null;
}

/**
 * Lightweight live thumbnail for the filmstrip and All-boards grid: a scaled mini iframe is there only while it is
 * near the view, cropped to the thumbnail's aspect ratio, so that a canvas with many tall frames stays fast.
 */
export function LiveThumb({ canvasId, board, w, h }: { canvasId: string; board: CanvasBoard; w: number; h: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      // the last one says where it is now
      (entries) => setSeen(entries[entries.length - 1].isIntersecting),
      // the margin counts inside the strip or the grid that scrolls, not only at the window's edge
      { root: scrollerOf(el), rootMargin: '400px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [board.kind, board.content]);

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
