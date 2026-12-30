/** The question before texts are emptied for good: it says what a yes does today. */
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Preview } from '../../api/aiLog';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { askWords } from './logCareWords';
import './aiLog.css';

interface Props {
  days: number;
  /** The days kept now, when the question shortens them. */
  instead?: number;
  preview: Preview;
  onNo: () => void;
  onYes: () => void;
}

/** The dialog with its yes and its "Not now". */
export function EmptyAsk({ days, instead, preview, onNo, onYes }: Readonly<Props>) {
  const ref = useRef<HTMLDialogElement>(null);
  const no = useRef<HTMLButtonElement>(null);
  const title = useId();
  // the hook reads the opener while rendering and gives the focus back to it; then "Not now" takes it
  useDialogFocus(ref, onNo, undefined, true);
  useEffect(() => no.current?.focus(), []);
  // Escape closes the question, not the window under it
  useEffect(() => {
    const el = ref.current;
    const keep = (e: KeyboardEvent) => {
      if (e.key === 'Escape') e.stopPropagation();
    };
    el?.addEventListener('keydown', keep);
    return () => el?.removeEventListener('keydown', keep);
  }, []);
  const words = askWords(days, preview);
  return createPortal(
    <div className="lg-scrim">
      <dialog open className="lg-dialog" aria-modal="true" aria-labelledby={title} ref={ref} tabIndex={-1}>
        <h2 id={title}>
          {instead ? `Keep texts for ${days} days instead of ${instead}?` : `Empty old texts after ${days} days?`}
        </h2>
        <p>
          {words.bold ? <b>{words.bold} </b> : null}
          {words.rest}
        </p>
        <p>Who, what and when stay. Refusals keep their text for 365 days.</p>
        <div className="lg-row lg-dialog-end">
          <button type="button" className="lg-btn" ref={no} onClick={onNo}>
            Not now
          </button>
          <button type="button" className="lg-btn lg-primary" onClick={onYes}>
            Empty after {days} days
          </button>
        </div>
      </dialog>
    </div>,
    document.body,
  );
}
