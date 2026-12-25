import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import safety from '../safety/safety.module.css';
import { useDialogKeys } from './useDialogKeys';
import { useLook } from './useLook';
import styles from './Shell.module.css';

export interface AskedField {
  label: string;
  value: string;
  maxLength?: number;
}

/**
 * Asks for one or more words or numbers, in place of the browser's own box.
 * @param props.problem - Says what is wrong with what was typed, or null: the button is off while it is not null; an empty text shows nothing.
 * @param props.onDone - Called with what was typed, in the order of `fields`.
 */
export function FieldDialog({
  title,
  fields,
  submit,
  problem,
  onDone,
  onClose,
  testId,
  children,
}: {
  /** Shown above the fields: a preview of what is named. */
  children?: ReactNode;
  title: string;
  fields: AskedField[];
  submit: string;
  problem?: (values: string[]) => string | null;
  onDone: (values: string[]) => void;
  onClose: () => void;
  testId: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const look = useLook();
  const [values, setValues] = useState(() => fields.map((f) => f.value));
  useDialogKeys(ref, onClose);
  const wrong = problem?.(values) ?? null;
  return createPortal(
    <div
      className={`${safety.look} ${safety.scrim}`}
      data-look={look}
      data-canvas-layer
      data-ui
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        ref={ref}
        className={safety.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
        onSubmit={(e) => {
          e.preventDefault();
          if (wrong === null) onDone(values);
        }}
      >
        <h3>{title}</h3>
        {children}
        {fields.map((f, i) => (
          <label key={f.label} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontWeight: 600 }}>
            {f.label}
            <input
              className={styles.field}
              value={values[i]}
              maxLength={f.maxLength}
              autoFocus={i === 0}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setValues((v) => v.map((x, k) => (k === i ? e.target.value : x)))}
            />
          </label>
        ))}
        {wrong && (
          <p role="status" className={styles.danger}>
            {wrong}
          </p>
        )}
        <div className={safety.actions}>
          <button type="button" className={safety.btn} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={`${safety.btn} ${safety.primary}`} disabled={wrong !== null}>
            {submit}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
