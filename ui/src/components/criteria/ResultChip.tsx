import { useEffect, useRef, useState } from 'react';
import type { AcceptanceCriterion } from '../../types';
import styles from './criteria.module.css';
import { Icon } from './Icon';
import { Spinner } from './Lines';
import { actor, chipWords, when, type ChipKind } from './words';

const TONE: Record<ChipKind, string> = {
  pass: 'ok',
  plain: 'ok',
  older: 'warn',
  fail: 'bad',
  tick: 'plain',
  reading: 'grey',
  unknown: 'grey',
};
const ICON: Partial<Record<ChipKind, 'check' | 'clock' | 'close'>> = {
  pass: 'check',
  plain: 'check',
  older: 'clock',
  fail: 'close',
};
const CLOSE_MS = 120;

/** The chip at the right of a criterion, and the note it opens: how the criterion was checked. */
export function ResultChip({
  criterion,
  kind,
  onOpenRun,
}: {
  criterion: AcceptanceCriterion;
  kind: ChipKind;
  onOpenRun?: (runId: string) => void;
}) {
  const [open, setOpen] = useState<'no' | 'yes' | 'closing'>('no');
  const wrap = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const words = chipWords(kind, criterion.result?.commit);
  const content = (
    <>
      {ICON[kind] && <Icon name={ICON[kind]} />}
      {kind === 'reading' && <Spinner />}
      {words}
    </>
  );
  const className = `${styles.chip} ${styles[`chip_${TONE[kind]}`]}`;

  useEffect(() => {
    if (open !== 'closing') return undefined;
    const timer = window.setTimeout(() => setOpen('no'), CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (open !== 'yes') return undefined;
    pop.current?.focus();
    const outside = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen('closing');
    };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [open]);

  // nothing to read while git is asked, or when it cannot say
  if (kind === 'reading' || kind === 'unknown') return <span className={className}>{content}</span>;

  return (
    <div
      ref={wrap}
      className={styles.chipWrap}
      onBlur={(e) => {
        // tabbing away closes the note, as a click outside does
        if (open === 'yes' && e.relatedTarget && !wrap.current?.contains(e.relatedTarget)) setOpen('closing');
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || open !== 'yes') return;
        e.preventDefault(); // used here: the ticket stays open
        e.stopPropagation();
        setOpen('closing');
        chip.current?.focus();
      }}
    >
      <button
        ref={chip}
        type="button"
        key={kind}
        className={className}
        aria-haspopup="dialog"
        aria-expanded={open === 'yes'}
        onClick={() => setOpen(open === 'yes' ? 'closing' : 'yes')}
      >
        {content}
      </button>
      {open !== 'no' && (
        <div
          ref={pop}
          role="dialog"
          aria-label="Result of the check"
          tabIndex={-1}
          className={`${styles.pop} ${open === 'closing' ? styles.popClosing : ''}`}
        >
          <Note criterion={criterion} kind={kind} onOpenRun={onOpenRun} />
        </div>
      )}
    </div>
  );
}

function Note({
  criterion,
  kind,
  onOpenRun,
}: {
  criterion: AcceptanceCriterion;
  kind: ChipKind;
  onOpenRun?: (runId: string) => void;
}) {
  const result = criterion.result;
  if (!result) {
    return <p className={styles.noteText}>Nobody recorded how this was checked. The tick alone is no proof.</p>;
  }
  const long = (result.note?.length ?? 0) > 400;
  const commit = result.commit?.slice(0, 7);
  const older = kind === 'older' ? '. The branch has newer commits, so this has to be checked again.' : '';
  return (
    <>
      <p className={long ? styles.noteLong : styles.noteText} tabIndex={long ? 0 : undefined}>
        {result.note || 'No note was written.'}
      </p>
      <p className={styles.muted}>
        {actor(result.by)}, {when(result.at)}
      </p>
      {commit && (
        <p className={styles.muted}>
          On {commit}
          {older}
        </p>
      )}
      {result.runId && onOpenRun && (
        <p>
          <button type="button" className={styles.link} onClick={() => onOpenRun(result.runId as string)}>
            Open the run
          </button>
        </p>
      )}
    </>
  );
}
