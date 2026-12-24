import { useEffect, useRef, useState } from 'react';
import { ideaRuleError } from '../../api/ideas';
import { MAX_ASSUMPTION } from './evidence';

/**
 * The field an assumption is written in. Enter saves, Escape leaves it as it was. A text that is too long, or that the
 * server refuses, stays in the field with the reason under it.
 * @param props.initial - The text being edited; none for a new assumption, whose field then stays for the next one.
 * @param props.onSave - Saves the text; rejects when it could not be saved.
 * @param props.onClose - Called when the field is done with.
 */
export function AssumptionInput({
  label,
  initial,
  saveLabel,
  onSave,
  onClose,
}: {
  label: string;
  initial?: string;
  saveLabel: string;
  onSave: (text: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [text, setText] = useState(initial ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // counted as the server does: an emoji is one character
  const length = [...text.trim()].length;
  const over = length > MAX_ASSUMPTION;

  useEffect(() => {
    const el = field.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  // grows with the text
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text]);

  async function save() {
    const value = text.trim();
    if (!value || over || busy) return;
    if (value === initial) return onClose();
    setError(null);
    if (initial === undefined) {
      // the field is free for the next one at once: letters typed while this one is saved must not be lost
      setText('');
      field.current?.focus();
      // in the order they were written
      const saved = queue.current.then(() => onSave(value));
      queue.current = saved.catch(() => undefined);
      await saved.catch((e) => {
        setText((next) => (next.trim() ? `${value} ${next}` : value));
        setError(ideaRuleError(e).message);
      });
      return;
    }
    setBusy(true);
    try {
      await onSave(value);
      onClose();
    } catch (e) {
      setError(ideaRuleError(e).message);
      setBusy(false);
    }
  }

  return (
    <div className="is-a-input" onClick={(e) => e.stopPropagation()}>
      <textarea
        ref={field}
        className="is-textarea"
        rows={1}
        value={text}
        aria-label={label}
        aria-invalid={over || undefined}
        placeholder="We believe …"
        onChange={(e) => {
          setText(e.target.value.replace(/\n+/g, ' '));
          setError(null);
        }}
        onKeyDown={(e) => {
          // the Enter that ends a Vietnamese or Japanese word is not a save
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            void save();
          } else if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
      />
      <button
        type="button"
        className="is-btn is-btn-sm is-btn-primary"
        disabled={!length || over || busy}
        onClick={save}
      >
        {saveLabel}
      </button>
      <button type="button" className="is-btn is-btn-sm" onClick={onClose}>
        {initial === undefined ? 'Done' : 'Cancel'}
      </button>
      {(over || error) && (
        <div className="is-ev-error" role="alert">
          {over ? `${length} of ${MAX_ASSUMPTION} characters. Shorten it to save.` : error}
        </div>
      )}
    </div>
  );
}
