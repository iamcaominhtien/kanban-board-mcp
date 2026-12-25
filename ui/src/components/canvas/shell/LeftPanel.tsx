import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { ShellIcon, type ShellIconName } from './ShellIcon';
import styles from './Shell.module.css';

export type LeftList = 'pages' | 'frames' | 'layers' | 'deleted';

const LISTS: { id: LeftList; name: string; icon: ShellIconName; testId: string }[] = [
  { id: 'pages', name: 'Pages', icon: 'page', testId: 'canvas-page-menu-btn' },
  { id: 'frames', name: 'Frames', icon: 'frame', testId: 'canvas-tab-boards' },
  { id: 'layers', name: 'Layers', icon: 'layers', testId: 'canvas-tab-layers' },
  { id: 'deleted', name: 'Recently deleted', icon: 'trash', testId: 'canvas-recently-deleted' },
];

/** The left panel folded to icons. */
export function Rail({
  open,
  canEdit,
  pageName,
  deletedCount,
  onOpen,
}: {
  open: LeftList | null;
  canEdit: boolean;
  pageName: string;
  /** How many frames and pages can be brought back. */
  deletedCount: number;
  onOpen: (list: LeftList) => void;
}) {
  return (
    <nav className={styles.rail} aria-label="Lists" data-rail data-testid="canvas-rail">
      {LISTS.filter((l) => canEdit || (l.id !== 'deleted' && l.id !== 'layers')).map((l) => (
        <button
          key={l.id}
          type="button"
          className={`${styles.btn} ${styles.icon} ${styles.ghost} ${open === l.id ? styles.on : ''}`}
          aria-label={l.id === 'deleted' && deletedCount ? `${l.name}, ${deletedCount}` : l.name}
          aria-expanded={open === l.id}
          data-hint={
            l.id === 'pages'
              ? `Pages · ${pageName}`
              : l.id === 'deleted' && deletedCount
                ? `${l.name} · ${deletedCount}`
                : l.name
          }
          data-hint-side="right"
          data-list={l.id}
          onClick={() => onOpen(l.id)}
          data-testid={l.testId}
        >
          <ShellIcon name={l.icon} />
          {l.id === 'deleted' && deletedCount > 0 && (
            <span className={styles.railCount} aria-hidden="true">
              {deletedCount}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}

/**
 * One list over the plane, beside the folded panel. It takes the focus, and a click anywhere else closes it (the Escape
 * key is the editor's, in its own order).
 */
export function FlyOut({
  label,
  stays,
  onClose,
  children,
  testId,
}: {
  label: string;
  /** A press beside it leaves it open. */
  stays?: boolean;
  onClose: () => void;
  children: ReactNode;
  testId: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = stays ? () => undefined : onClose;
  useEffect(() => {
    if (!ref.current?.contains(document.activeElement))
      ref.current
        ?.querySelector<HTMLElement>('[aria-current], [aria-pressed="true"], button:not([aria-disabled]), input')
        ?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      // its own icon closes it itself; menus, dialogs and messages opened from the list belong to it
      if (
        ref.current?.contains(t) ||
        t.closest('[data-rail], [role="menu"], [data-canvas-layer][data-ui], [role="status"]')
      )
        return;
      close.current();
    };
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, []);
  return (
    <section
      ref={ref}
      className={`${styles.left} ${styles.fly}`}
      aria-label={label}
      data-ui
      data-fly
      data-testid={testId}
    >
      {children}
    </section>
  );
}

/** The row at the foot of the open left panel. */
export function DeletedRow({ count, on, onOpen }: { count: number; on: boolean; onOpen: () => void }) {
  return (
    <div className={`${styles.row} ${styles.foot} ${on ? styles.rowOn : ''}`}>
      <button type="button" className={styles.rowMain} onClick={onOpen} data-testid="canvas-recently-deleted">
        <ShellIcon name="trash" />
        <span className={styles.rowName}>Recently deleted</span>
      </button>
      {count > 0 && <span className={styles.rowCount}>{count}</span>}
    </div>
  );
}
