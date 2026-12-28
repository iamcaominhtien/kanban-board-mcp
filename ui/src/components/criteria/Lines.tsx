import { useEffect, useRef, type ReactNode } from 'react';
import styles from './criteria.module.css';
import { Icon } from './Icon';

type Tone = 'bad' | 'warn' | 'plain';

/** One line that says what happened to the list or a row; a failure is an alert. */
export function Line({
  tone,
  icon,
  children,
  onRetry,
}: {
  tone: Tone;
  icon?: 'warning' | 'clock' | 'lock';
  children: ReactNode;
  onRetry?: () => void;
}) {
  const retry = useRef<HTMLButtonElement>(null);
  // the focus goes to "Try again", but never out of a field somebody is writing in
  useEffect(() => {
    if (!document.activeElement?.matches('input:not([type="checkbox"]), textarea, [contenteditable="true"]'))
      retry.current?.focus();
  }, []);
  const inside = (
    <>
      <Icon name={icon ?? (tone === 'plain' ? 'clock' : 'warning')} />
      <span className={styles.grow}>{children}</span>
      {onRetry && (
        <button ref={retry} type="button" className={styles.lineLink} onClick={onRetry}>
          Try again
        </button>
      )}
    </>
  );
  const toneClass = styles[`line_${tone}`];
  const className = `${styles.line} ${toneClass}`;
  if (tone === 'bad') {
    return (
      <div role="alert" className={className}>
        {inside}
      </div>
    );
  }
  return <output className={className}>{inside}</output>;
}

/** Grey bars while something loads. */
export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <output className={styles.skeleton}>
      <span className={styles.sr}>Loading</span>
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} className={styles.bar} />
      ))}
    </output>
  );
}

/** The turning ring of something at work. */
export function Spinner() {
  return <span className={styles.spin} aria-hidden="true" />;
}
