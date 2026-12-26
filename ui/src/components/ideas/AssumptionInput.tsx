import { useEffect, useRef, useState } from 'react';
import { ideaRuleError } from '../../api/ideas';
import { MAX_ASSUMPTION } from './evidence';
import { keyed } from './keyed';
import { readDraft, useDraft } from './useDraft';

/** A text the server refused, and why. */
interface Refused {
  text: string;
  reason: string;
}

/** Where the refused texts of a field are kept, so that they are still listed after another tab was shown. */
export const refusedKey = (draftKey: string) => `${draftKey}:refused`;
const parse = (kept: string): Refused[] => (kept ? (JSON.parse(kept) as Refused[]) : []);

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
  draftKey: string;
  saveLabel: string;
  onSave: (text: string) => Promise<unknown>;
  onClose: () => void;
  onLost?: (text: string, reason: string) => void;
}) {
  const adding = initial === undefined;
  const [text, write, clear] = useDraft(draftKey, initial);
  const [kept, setKept] = useDraft(refusedKey(draftKey));
  const refused = parse(kept);
  const [busy, setBusy] = useState(false);
  // why the edit was refused, kept like the text, so that it is still said after another tab was shown
  const [error, setError] = useDraft(`${draftKey}:why`);
  const field = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const now = useRef({ waiting: 0, gone: false });
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // counted as the server does: an emoji is one character
  const length = [...text.trim()].length;
  const over = length > MAX_ASSUMPTION;
  const closing = busy ? 'Saving…' : 'Done';

  useEffect(() => {
    const el = field.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
    const live = now.current;
    live.gone = false;
    return () => {
      live.gone = true;
    };
  }, []);
  // grows with the text
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text]);

  // a refused text can be listed below the edge of the window
  useEffect(() => {
    if (kept) root.current?.scrollIntoView?.({ block: 'nearest' });
  }, [kept]);

  const keep = (list: Refused[]) => setKept(list.length ? JSON.stringify(list) : '');
  // read again each time: the answers come back later
  const keptNow = () => parse(readDraft(refusedKey(draftKey)));

  /** Saves a new assumption after those before it. A refused one is listed under the field, where the next one may
   * already be being written. */
  function send(value: string) {
    now.current.waiting++;
    queue.current = queue.current
      .then(() => onSave(value))
      .catch((e) => {
        const reason = ideaRuleError(e).message;
        keep([...keptNow(), { text: value, reason }]);
        if (now.current.gone) onLost?.(value, reason);
      })
      .finally(() => now.current.waiting--);
  }

  /** "Done": saves what is written, and closes once nothing is left to save. */
  async function finish() {
    const value = text.trim();
    if (over || busy) return;
    setError('');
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
    if (!readDraft(draftKey).trim() && !keptNow().length) onClose();
  }

  /** Closes and forgets what was written. */
  function leave() {
    clear();
    setError('');
    keep([]);
    onClose();
  }

  function escape() {
    if (!adding) return leave();
    const left = [text.trim(), ...refused.map((r) => r.text)].filter(Boolean);
    if (!left.length) return void finish();
    const quoted = left.map((t) => `“${t}”`).join(' and ');
    if (window.confirm(`Discard ${quoted}? It is not saved.`)) leave();
  }

  async function save() {
    const value = text.trim();
    if (!value || over || busy) return;
    if (value === initial) return leave();
    setError('');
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
      clear(text);
      setError('');
      onClose();
    } catch (e) {
      if (now.current.gone) onLost?.(value, ideaRuleError(e).message);
      setError(ideaRuleError(e).message);
      setBusy(false);
    }
  }

  return (
    <div ref={root} className="is-a-input">
      <textarea
        ref={field}
        className="is-textarea"
        rows={1}
        value={text}
        readOnly={busy && !adding}
        aria-label={label}
        aria-invalid={over || undefined}
        placeholder="We believe …"
        onChange={(e) => {
          write(e.target.value.replace(/\n+/g, ' '));
          setError('');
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
      <button type="button" className="is-btn is-btn-sm" disabled={adding && busy} onClick={adding ? finish : leave}>
        {adding ? closing : 'Cancel'}
      </button>
      {(over || error) && (
        <div className="is-ev-error" role="alert">
          {over ? `${length} of ${MAX_ASSUMPTION} characters. Shorten it to save.` : error}
        </div>
      )}
      {keyed(refused, (r) => r.text).map(([key, r], i) => {
        const rest = () => {
          keep(refused.filter((_, at) => at !== i));
          field.current?.focus();
        };
        return (
          <div key={key} className="is-ev-error is-a-refused" role="alert">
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
