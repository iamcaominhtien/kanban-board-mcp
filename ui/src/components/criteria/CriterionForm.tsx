import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { TicketRefSuggester } from '../docs/RefSuggester';
import styles from './criteria.module.css';
import { Line, Spinner } from './Lines';
import { checkLength, MAX_CHECK } from './words';

export interface FormAi {
  textRef: RefObject<HTMLTextAreaElement>;
  onInput: () => void;
  /** True when the key was used by the AI help. */
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => boolean;
}

/** What a form changed: a field left as it was is not sent, so another window's change to it stays. */
export interface CriterionChange {
  text?: string;
  check?: string;
}

/**
 * The two fields of a criterion: what must be true, and how to check it. The typed words stay in the form until the
 * board has taken them.
 */
export function CriterionForm({
  initialText = '',
  initialCheck = '',
  isNew = false,
  ai,
  onSave,
  onCancel,
}: {
  initialText?: string;
  initialCheck?: string;
  isNew?: boolean;
  ai?: FormAi;
  /** Returns a promise that fails when the board did not take it. */
  onSave: (change: CriterionChange) => unknown;
  /** Also called after an edit was saved: the form is done. */
  onCancel: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [check, setCheck] = useState(initialCheck);
  // what the form opened with: the ticket may change under it
  const [opened] = useState({ text: initialText, check: initialCheck });
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');
  const sending = useRef(false);
  const alive = useRef(true);
  const ownRef = useRef<HTMLTextAreaElement>(null);
  const textRef = ai?.textRef ?? ownRef;
  const length = checkLength(check);
  const tooLong = length > MAX_CHECK;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // a form opens with the keyboard in it
  useEffect(() => {
    textRef.current?.focus();
  }, [textRef]);

  function change(): CriterionChange {
    if (isNew) return { text: text.trim(), check: check.trim() };
    const changed: CriterionChange = {};
    if (text.trim() !== opened.text) changed.text = text.trim();
    if (check.trim() !== opened.check) changed.check = check.trim();
    return changed;
  }

  async function save() {
    if (!text.trim() || tooLong || sending.current) return;
    const sent = change();
    if (sent.text === undefined && sent.check === undefined) {
      onCancel();
      return;
    }
    sending.current = true;
    setState('saving');
    try {
      await onSave(sent);
    } catch {
      sending.current = false;
      if (alive.current) setState('failed');
      return;
    }
    sending.current = false;
    if (!alive.current) return;
    if (!isNew) {
      onCancel();
      return;
    }
    setState('idle');
    setText('');
    setCheck('');
    textRef.current?.focus();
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
      void save();
    }
  }

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className={styles.label}>
        <span>What must be true</span>
        <textarea
          ref={textRef}
          rows={1}
          className={`${styles.field} ${styles.fieldShort}`}
          value={text}
          data-ai-editor={ai ? true : undefined}
          onChange={(e) => {
            setText(e.target.value);
            ai?.onInput();
          }}
          onKeyDown={keys}
          // what is typed during a save would be lost with it
          readOnly={state === 'saving'}
        />
      </label>
      {ai && <TicketRefSuggester targetRef={textRef} />}
      <label className={styles.label}>
        <span>How to check it</span>
        <textarea
          className={styles.field}
          value={check}
          aria-invalid={tooLong || undefined}
          onChange={(e) => setCheck(e.target.value)}
          onKeyDown={keys}
          readOnly={state === 'saving'}
        />
      </label>
      {tooLong && (
        <Line tone="bad">
          The check has {length} characters. At most {MAX_CHECK} fit.
        </Line>
      )}
      {state === 'failed' && (
        <Line tone="bad" onRetry={() => void save()}>
          {isNew ? "Couldn't save. The criterion was not added." : "Couldn't save. The criterion is as it was before."}
        </Line>
      )}
      {!isNew && <span className={styles.muted}>Changing the words takes the result away.</span>}
      <div className={styles.rowEnd}>
        {state === 'saving' && (
          <output className={styles.muted}>
            <Spinner /> Saving
          </output>
        )}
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
