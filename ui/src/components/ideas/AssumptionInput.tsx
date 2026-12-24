import { useEffect, useRef, useState } from 'react';
import { ideaRuleError } from '../../api/ideas';
import { MAX_ASSUMPTION } from './evidence';
import { useDraft } from './useDraft';

/** A text the server refused, and why. */
interface Refused {
  text: string;
  reason: string;
}

/**
 * The field an assumption is written in. Enter saves. When editing, Escape leaves the text as it was; when adding, it
 * asks before it throws a text away. A text that is too long, or that the server refuses, stays with the reason.
 * @param props.initial - The text being edited; none for a new assumption, whose field then stays for the next one.
 * @param props.draftKey - Where a text that is not saved yet is kept while another tab is shown.
 * @param props.onSave - Saves the text; rejects when it could not be saved.
 * @param props.onClose - Called when the field is done with: for a new assumption once everything in it is saved.
 * @param props.onLost - Told about a text that is refused after the field has gone, so that it can still be shown.
 */
export function AssumptionInput({
  label,
  initial,
  draftKey,
  saveLabel,
  onSave,
  onClose,
  onLost,
}: {
  label: string;
  initial?: string;
  draftKey?: string;
  saveLabel: string;
  onSave: (text: string) => Promise<unknown>;
  onClose: () => void;
  onLost?: (text: string, reason: string) => void;
}) {
  const adding = initial === undefined;
  const [text, write] = useDraft(draftKey, initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [refused, setRefused] = useState<Refused[]>([]);
  // what there is now, for the answers that come back later
  const now = useRef({ text, refused: [] as Refused[], waiting: 0, gone: false, onLost });
  now.current.text = text;
  now.current.onLost = onLost;
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // counted as the server does: an emoji is one character
  const length = [...text.trim()].length;
  const over = length > MAX_ASSUMPTION;

  useEffect(() => {
    const el = field.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
    const live = now.current;
    live.gone = false;
    return () => {
      live.gone = true;
      for (const r of live.refused) live.onLost?.(r.text, r.reason);
    };
  }, []);
  // grows with the text
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text]);

  function keep(list: Refused[]) {
    now.current.refused = list;
    setRefused(list);
  }

  /** Saves a new assumption after those before it. A refused one is listed under the field, where the next one may
   * already be being written. */
  function send(value: string) {
    now.current.waiting++;
    queue.current = queue.current
      .then(() => onSave(value))
      .catch((e) => {
        const reason = ideaRuleError(e).message;
        if (now.current.gone) now.current.onLost?.(value, reason);
        else keep([...now.current.refused, { text: value, reason }]);
      })
      .finally(() => now.current.waiting--);
  }

  /** "Done": saves what is written, and closes once nothing is left to save. */
  async function finish() {
    const value = text.trim();
    if (over || busy) return;
    setError(null);
    if (value) {
      write('');
      send(value);
    }
    if (now.current.waiting) {
      setBusy(true);
      await queue.current;
      if (now.current.gone) return;
      setBusy(false);
    }
    if (!now.current.text.trim() && !now.current.refused.length) onClose();
  }

  function escape() {
    if (!adding) return onClose();
    const left = [text.trim(), ...refused.map((r) => r.text)].filter(Boolean);
    if (!left.length) return void finish();
    if (window.confirm(`Discard ${left.map((t) => `“${t}”`).join(' and ')}? It is not saved.`)) {
      write('');
      keep([]);
      onClose();
    }
  }

  async function save() {
    const value = text.trim();
    if (!value || over || busy) return;
    if (value === initial) return onClose();
    setError(null);
    if (adding) {
      // the field is free for the next one at once: letters typed while this one is saved must not be lost
      write('');
      field.current?.focus();
      send(value);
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
          write(e.target.value.replace(/\n+/g, ' '));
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
            escape();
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
      <button type="button" className="is-btn is-btn-sm" disabled={adding && busy} onClick={adding ? finish : onClose}>
        {!adding ? 'Cancel' : busy ? 'Saving…' : 'Done'}
      </button>
      {(over || error) && (
        <div className="is-ev-error" role="alert">
          {over ? `${length} of ${MAX_ASSUMPTION} characters. Shorten it to save.` : error}
        </div>
      )}
      {refused.map((r, i) => {
        const rest = () => keep(refused.filter((_, at) => at !== i));
        return (
          <div key={i} className="is-ev-error is-a-refused" role="alert">
            <span className="is-grow">
              “{r.text}” was not added: {r.reason}
            </span>
            <button
              type="button"
              className="is-btn is-btn-sm"
              onClick={() => {
                rest();
                send(r.text);
              }}
            >
              Try again
            </button>
            <button type="button" className="is-btn is-btn-sm" onClick={rest}>
              Discard
            </button>
          </div>
        );
      })}
    </div>
  );
}
