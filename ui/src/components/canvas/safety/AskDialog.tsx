import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './safety.module.css';

export interface Choice {
  label: string;
  run: () => void;
  tone?: 'primary' | 'danger' | 'quiet';
  /** The one that has focus when the dialog opens: always the one that loses nothing. */
  focus?: boolean;
  disabled?: boolean;
}

interface Props {
  title: string;
  children: ReactNode;
  choices: Choice[];
  /** Escape, or a click outside. */
  onDismiss: () => void;
  wide?: boolean;
  /** `compare`: room for two previews side by side. */
  size?: 'compare';
  testId: string;
}

/** A question the canvas asks before something is replaced or removed. */
export function AskDialog({ title, children, choices, onDismiss, wide, size, testId }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    // the dialog's keys are its own: nothing behind it acts on them
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismiss.current();
      } else if (e.key === 'Tab') {
        const buttons = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
        if (!buttons.length) return;
        const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
        e.preventDefault();
        buttons[(at + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
      }
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      // what had the focus may be gone (a menu that closed): the canvas takes it then
      const there = before && before !== document.body && before.isConnected;
      (there ? before : document.querySelector<HTMLElement>('[data-testid="canvas-plane"]'))?.focus?.();
    };
  }, []);

  // after the effect above, which notes where the focus was; again when the button becomes usable
  const focusOff = choices.some((c) => c.focus && c.disabled);
  useEffect(() => {
    if (!focusOff) ref.current?.querySelector<HTMLButtonElement>('[data-focus]')?.focus();
  }, [focusOff]);

  return createPortal(
    <div
      className={`${styles.look} ${styles.scrim}`}
      data-canvas-layer
      data-ui
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div
        ref={ref}
        className={`${styles.dialog} ${wide ? styles.wide : ''} ${size ? styles[size] : ''}`}
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
      >
        <h3>{title}</h3>
        {children}
        <div className={styles.actions}>
          {choices.map((c) => (
            <button
              key={c.label}
              type="button"
              className={`${styles.btn} ${c.tone ? styles[c.tone] : ''}`}
              data-focus={c.focus || undefined}
              disabled={c.disabled}
              onClick={c.run}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
