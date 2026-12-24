import { useRef } from 'react';
import { composing } from './names';
import styles from './Shell.module.css';

/**
 * A name typed in place: Enter or leaving keeps it, Escape puts the old one back, an empty name keeps the old one, and
 * a word that an input method is still building keeps both keys.
 */
export function NameField({
  value,
  label,
  onDone,
  className,
  testId,
  empty,
}: {
  value: string;
  label: string;
  /** The new name, or null when it stays as it was. */
  onDone: (name: string | null) => void;
  className?: string;
  testId?: string;
  /** An empty name is an answer too: it is given as `''`. */
  empty?: boolean;
}) {
  const over = useRef(false);
  const finish = (name: string | null) => {
    if (over.current) return;
    over.current = true;
    const next = name?.trim() ?? '';
    onDone((next || (empty && name !== null)) && next !== value ? next : null);
  };
  return (
    <input
      autoFocus
      data-ui
      className={className ?? `${styles.field} ${styles.rowField}`}
      defaultValue={value}
      aria-label={label}
      data-testid={testId}
      maxLength={120}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => finish(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (composing(e)) return;
        if (e.key === 'Enter') finish(e.currentTarget.value);
        else if (e.key === 'Escape') finish(null);
      }}
    />
  );
}
