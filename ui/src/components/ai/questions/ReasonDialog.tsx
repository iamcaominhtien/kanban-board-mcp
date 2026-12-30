import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Question, QuestionOption } from '../../../types/questions';
import { useRelease } from '../../../api/aiReleases';
import { AcceptingFiles } from '../release/HeldFiles';
import { acceptsHeldFiles, countsMoreFiles } from '../release/releaseLogic';
import css from './questionCard.module.css';
import { STEADY_MS } from './steady';
import { useEscape } from './useEscape';
import { reasonTitle } from './words';

/** The held files of a ticket that are too many for the line about them: the release's page has them all. */
function AllHeld({
  release,
  ticket,
  missing,
  onListed,
}: Readonly<{ release: string; ticket: string; missing: string[]; onListed: () => void }>) {
  const { data } = useRelease(release);
  const files = data?.tickets.find((one) => one.key === ticket)?.heldFiles;
  useEffect(() => {
    if (data) onListed();
  }, [data, onListed]);
  return acceptsHeldFiles(missing, files) ? <AcceptingFiles files={files} /> : null;
}

/** The window of an option that needs a reason: nothing is sent before the reason is there. */
export function ReasonDialog({
  question,
  option,
  reason,
  onReason,
  onCancel,
  onSend,
}: {
  question: Question;
  option: QuestionOption;
  reason: string;
  onReason: (reason: string) => void;
  onCancel: () => void;
  onSend: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEscape(dialog, (e) => {
    e.stopPropagation();
    onCancel();
  });
  const [listed, setListed] = useState(false);
  const onListed = useCallback(() => setListed(true), []);
  const title = reasonTitle(option.label, question.ticketId);
  const missing = question.action?.missing ?? [];
  const release = question.action?.version;
  // held files the line only counts: nothing is accepted before the person has the list of them
  const unlisted = !!release && countsMoreFiles(missing) && !listed;
  const why =
    (!reason.trim() && 'Write a reason first') || (unlisted && 'The list of held files is not here yet') || '';
  // the second click of a double click on the option was not meant for this window
  const shown = useRef(performance.now());
  const send = (e: MouseEvent) => {
    if (!e.detail || performance.now() - shown.current >= STEADY_MS) onSend();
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
        {release && acceptsHeldFiles(missing) && <AcceptingFiles />}
        {release && countsMoreFiles(missing) && question.action?.release && question.ticketId && (
          <AllHeld release={question.action.release} ticket={question.ticketId} missing={missing} onListed={onListed} />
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
        {why && (
          <p className={css.muted}>{reason.trim() ? `${why}.` : 'Write a reason first. It is kept with the ticket.'}</p>
        )}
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
