import { useEffect, useRef } from 'react';
import type { CanvasBoard, CanvasDoc } from '../../../api/canvases';
import { orderedBoards } from '../planeMath';
import { orderedPages } from '../shell/names';
import { ShellIcon } from '../shell/ShellIcon';
import { LiveThumb } from './LiveThumb';
import styles from './Present.module.css';

/** Every frame of the canvas, grouped by page. Arrow keys move between them, Enter shows one. */
export function AllFrames({
  canvasId,
  doc,
  current,
  onPick,
  onBack,
}: {
  canvasId: string;
  doc: CanvasDoc;
  current: string | null;
  onPick: (id: string) => void;
  onBack: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const cells = () => [...(ref.current?.querySelectorAll<HTMLButtonElement>('[data-frame]') ?? [])];
  useEffect(() => {
    const on = cells().find((c) => c.getAttribute('aria-current')) ?? cells()[0];
    on?.focus();
    // once, when it opens
  }, []);
  return (
    <div
      ref={ref}
      className={styles.all}
      data-testid="present-grid"
      onKeyDown={(e) => {
        const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : null;
        const back = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : null;
        const by = dir ?? back;
        if (!by) return;
        const list = cells();
        const at = list.indexOf(document.activeElement as HTMLButtonElement);
        e.preventDefault();
        list[Math.min(list.length - 1, Math.max(0, at + by))]?.focus();
      }}
    >
      <div className={styles.allHead}>
        <h2>All frames</h2>
        <button type="button" className={styles.button} onClick={onBack}>
          <ShellIcon name="close" size={14} /> Back to the frame
        </button>
      </div>
      {orderedPages(doc.pages).map((p) => {
        const frames = orderedBoards(doc, p.id);
        if (!frames.length) return null;
        return (
          <section key={p.id}>
            <h3>{p.name}</h3>
            <div className={styles.cells}>
              {frames.map((b: CanvasBoard) => (
                <button
                  key={b.id}
                  type="button"
                  data-frame={b.id}
                  className={styles.cell}
                  aria-current={b.id === current ? 'true' : undefined}
                  onClick={() => onPick(b.id)}
                >
                  <span className={styles.thumb}>
                    <LiveThumb canvasId={canvasId} board={b} w={208} h={140} />
                  </span>
                  <span>{b.name}</span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
