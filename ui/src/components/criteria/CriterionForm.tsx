import { useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { TicketRefSuggester } from '../docs/RefSuggester';
import styles from './criteria.module.css';
import { Line } from './Lines';
import { checkLength, MAX_CHECK } from './words';

export interface FormAi {
  textRef: RefObject<HTMLTextAreaElement>;
  onInput: () => void;
  /** True when the key was used by the AI help. */
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => boolean;
}

/** The two fields of a criterion: what must be true, and how to check it. */
export function CriterionForm({
  initialText = '',
  initialCheck = '',
  isNew = false,
  ai,
  failed,
  onRetry,
  onSave,
  onCancel,
}: {
  initialText?: string;
  initialCheck?: string;
  isNew?: boolean;
  ai?: FormAi;
  failed?: string;
  /** Sends again what could not be saved. */
  onRetry?: () => void;
  onSave: (text: string, check: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [check, setCheck] = useState(initialCheck);
  const ownRef = useRef<HTMLTextAreaElement>(null);
  const textRef = ai?.textRef ?? ownRef;
  const length = checkLength(check);
  const tooLong = length > MAX_CHECK;

  function save() {
    if (!text.trim() || tooLong) return;
    onSave(text.trim(), check.trim());
    if (isNew) {
      setText('');
      setCheck('');
      textRef.current?.focus();
    }
  }

  function keys(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (ai?.onKeyDown(e)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault(); // used here: the ticket stays open
      onCancel();
      return;
    }
    // Enter saves, it makes no new line
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      save();
    }
  }

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label className={styles.label}>
        What must be true
        <textarea
          ref={textRef}
          rows={1}
          autoFocus
          className={`${styles.field} ${styles.fieldShort}`}
          value={text}
          data-ai-editor={ai ? true : undefined}
          onChange={(e) => {
            setText(e.target.value);
            ai?.onInput();
          }}
          onKeyDown={keys}
        />
      </label>
      {ai && <TicketRefSuggester targetRef={textRef} />}
      <label className={styles.label}>
        How to check it
        <textarea
          className={styles.field}
          value={check}
          aria-invalid={tooLong || undefined}
          onChange={(e) => setCheck(e.target.value)}
          onKeyDown={keys}
        />
      </label>
      {tooLong && (
        <Line tone="bad">
          The check has {length} characters. At most {MAX_CHECK} fit.
        </Line>
      )}
      {failed && (
        <Line tone="bad" onRetry={onRetry}>
          {failed}
        </Line>
      )}
      {!isNew && <span className={styles.muted}>Changing the words takes the result away.</span>}
      <div className={styles.rowEnd}>
        <button type="button" className={styles.btn} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          className={`${styles.btn} ${styles.btnMain}`}
          aria-disabled={tooLong || undefined}
          title={tooLong ? 'The check is too long' : undefined}
        >
          {isNew ? 'Add' : 'Save'}
        </button>
      </div>
    </form>
  );
}
