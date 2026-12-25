import { useEffect, useRef, useState } from 'react';
import { boardFileUrl, type CanvasBoard } from '../../api/canvases';
import { boardThumbUrl } from './BoardFrame';

/**
 * Lightweight live thumbnail for HTML boards: only mounts a scaled mini iframe once scrolled into view,
 * cropped to the thumbnail's aspect ratio so long board lists stay fast.
 */
export function LiveBoardThumb({
  canvasId,
  board,
  w,
  h,
}: {
  canvasId: string;
  board: CanvasBoard;
  w: number;
  h: number;
}) {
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
    return <img src={boardThumbUrl(canvasId, board)} alt="" loading="lazy" draggable={false} />;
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
