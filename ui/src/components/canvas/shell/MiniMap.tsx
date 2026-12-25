import { useRef } from 'react';
import { boundsOf, type Rect, type View } from '../planeMath';
import styles from './Shell.module.css';

export const MAP = { w: 152, h: 96, pad: 10 };

/** The scale and place of the drawing in the map, for the things on the page. */
export function mapScale(items: Rect[]): { k: number; x: number; y: number } | null {
  const b = boundsOf(items);
  if (!b) return null;
  const k = Math.min((MAP.w - 2 * MAP.pad) / Math.max(1, b.w), (MAP.h - 2 * MAP.pad) / Math.max(1, b.h), 0.2);
  return { k, x: b.x - (MAP.w / k - b.w) / 2, y: b.y - (MAP.h / k - b.h) / 2 };
}

/** The outline of what is on screen, kept whole inside the map even when the view is elsewhere. */
export function mapBox(seen: Rect, m: { k: number; x: number; y: number }) {
  const edge = 2;
  const clamp = (v: number, max: number) => Math.max(edge, Math.min(v, max - edge));
  const left = clamp((seen.x - m.x) * m.k, MAP.w - 8);
  const top = clamp((seen.y - m.y) * m.k, MAP.h - 8);
  const right = Math.max(left + 8, clamp((seen.x + seen.w - m.x) * m.k, MAP.w));
  const bottom = Math.max(top + 8, clamp((seen.y + seen.h - m.y) * m.k, MAP.h));
  return { left, top, width: right - left, height: bottom - top };
}

/** Everything on the page, small, with the part that is on screen; press or drag to move there. */
export function MiniMap({
  frames,
  notes,
  view,
  size,
  onCentre,
}: {
  frames: Rect[];
  notes: Rect[];
  view: View;
  /** The part of the plane that no panel covers, in screen pixels. */
  size: { w: number; h: number };
  /** Bring this point of the plane to the middle. */
  onCentre: (x: number, y: number) => void;
}) {
  const kept = useRef<{ k: number; x: number; y: number } | null>(null); // the scale stays while dragging
  const m = kept.current ?? mapScale([...frames, ...notes]);
  if (!m) return null;
  const go = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    onCentre((e.clientX - r.left) / m.k + m.x, (e.clientY - r.top) / m.k + m.y);
  };
  const at = (r: Rect, least: number) => ({
    left: (r.x - m.x) * m.k,
    top: (r.y - m.y) * m.k,
    width: Math.max(least, r.w * m.k),
    height: Math.max(least, r.h * m.k),
  });
  return (
    <div
      className={styles.map}
      role="img"
      aria-label="Map of this page"
      data-ui
      data-testid="canvas-minimap"
      onPointerDown={(e) => {
        kept.current = m;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        go(e);
      }}
      onPointerMove={(e) => kept.current && go(e)}
      onPointerUp={() => (kept.current = null)}
      onPointerCancel={() => (kept.current = null)}
    >
      {[...frames.map((r) => at(r, 3)), ...notes.map((r) => at(r, 2))].map((s, i) => (
        <span key={i} className={styles.mapItem} style={s} />
      ))}
      <span
        className={styles.mapBox}
        style={mapBox({ x: view.x, y: view.y, w: size.w / view.zoom, h: size.h / view.zoom }, m)}
        data-testid="canvas-minimap-box"
      />
    </div>
  );
}
