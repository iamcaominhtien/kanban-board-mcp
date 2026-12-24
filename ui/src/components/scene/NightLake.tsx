/** The canvas of the night lake: sized to its box, animated gently, still when motion is not wanted. */
import { useEffect, useRef } from 'react';
import { drawNightLake } from './nightLake';
import type { SceneState } from './sceneState';

const FRAME_MS = 1000 / 30;

/**
 * Fills its positioned parent with the picture. No frames run while the page is hidden; with "reduce motion" one
 * still frame is painted; without a canvas the parent's own background shows.
 */
export function NightLake({ state, paused }: { state: SceneState; paused?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // one clock for the life of the picture, so a new count does not move everything back to the start
  const startRef = useRef<number | null>(null);
  const { sky, lanterns, fireflies, windows } = state;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const scene: SceneState = { sky, lanterns, fireflies, windows };
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const start = (startRef.current ??= performance.now());
    let frame = 0;
    let last = 0;

    const paint = (now: number) => {
      const { clientWidth: w, clientHeight: h } = canvas;
      if (!w || !h) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const [pw, ph] = [Math.round(w * ratio), Math.round(h * ratio)];
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawNightLake(ctx, w, h, scene, still?.matches ? 0 : (now - start) / 1000);
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      // a little slack so a 60 Hz screen draws every second tick; carrying the due time keeps any screen at 30
      if (now - last < FRAME_MS - 4) return;
      last = Math.max(last + FRAME_MS, now - FRAME_MS);
      paint(now);
    };
    const run = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      if (document.hidden || paused) return;
      paint(performance.now());
      if (!still?.matches) frame = requestAnimationFrame(tick);
    };
    const resized = () => paint(performance.now());

    run();
    document.addEventListener('visibilitychange', run);
    still?.addEventListener?.('change', run);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resized);
    observer?.observe(canvas);
    if (!observer) window.addEventListener('resize', resized);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', run);
      still?.removeEventListener?.('change', run);
      observer?.disconnect();
      window.removeEventListener('resize', resized);
    };
  }, [sky, lanterns, fireflies, windows, paused]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      data-testid="night-lake"
      data-sky={sky}
      data-lanterns={lanterns}
      data-fireflies={fireflies}
      data-windows={windows}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', background: '#0b1530' }}
    />
  );
}
