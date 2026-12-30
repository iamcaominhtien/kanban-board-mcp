import { useEffect, useRef, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Question, QuestionOption } from '../../../types/questions';
import { AcceptingFiles } from '../release/HeldFiles';
import { acceptsHeldFiles } from '../release/releaseLogic';
import css from './questionCard.module.css';
import { STEADY_MS } from './steady';
import { useEscape } from './useEscape';
import { reasonTitle } from './words';

/** The window of an option that needs a reason: nothing is sent before the reason is there. */
export function ReasonDialog({
  question,
  option,
  reason,
  changed,
  onReason,
  onCancel,
  onSend,
}: {
  question: Question;
  option: QuestionOption;
  reason: string;
  /** Why the window is back: what the board said when the held files were not those it had shown. */
  changed?: string | null;
  onReason: (reason: string) => void;
  onCancel: () => void;
  /** `heldMark` is that of the held files the window showed. */
  onSend: (heldMark?: string) => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEscape(dialog, (e) => {
    e.stopPropagation();
    onCancel();
  });
  const title = reasonTitle(option.label, question.ticketId);
  const release = question.action?.version;
  const held = question.action?.why?.held;
  const lines = question.action?.missing ?? [];
  // the sentence about held files is among what is read, so no file is accepted unseen
  const missing = held && !lines.includes(held.said) ? [...lines, held.said] : lines;
  const fine = !!release && acceptsHeldFiles(missing, held?.files);
  const why = reason.trim() ? '' : 'Write a reason first';
  // the second click of a double click on the option was not meant for this window
  const shown = useRef(performance.now());
  const send = (e: MouseEvent) => {
    if (!e.detail || performance.now() - shown.current >= STEADY_MS) onSend(fine ? held?.mark : undefined);
  };
  useEffect(() => field.current?.focus(), []);
  return createPortal(
    <div className={`${css.scope} ${css.scrim}`}>
      <dialog ref={dialog} open className={css.dialog} aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {missing.length > 0 && (
          <div>
            <p>
              {release ? `It joins release ${release} although this is missing:` : 'It joins although this is missing:'}
            </p>
            <ul className={css.missing}>
              {missing.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}
        {fine && <AcceptingFiles files={held?.files} />}
        {changed && (
          <p className={`${css.note} ${css.bad}`} role="alert">
            {changed}
          </p>
        )}
        <label className={css.label}>
          Why is it good enough?{' '}
          <textarea
            ref={field}
            className={css.field}
            value={reason}
            maxLength={8000}
            onChange={(e) => onReason(e.target.value)}
          />
        </label>
        {why && <p className={css.muted}>Write a reason first. It is kept with the ticket.</p>}
        <div className={css.end}>
          <button type="button" className={css.button} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={`${css.button} ${css.primary}`}
            aria-disabled={why ? true : undefined}
            title={why || undefined}
            onClick={why ? undefined : send}
          >
            {option.label}
          </button>
        </div>
      </dialog>
    </div>,
    document.body,
  );
}
