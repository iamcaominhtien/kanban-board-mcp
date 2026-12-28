/** The open editor of a text of the goal page (`goal.field.editing` and the states around it). */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Note, TextLink, useFadeAway } from '../ai/release/releaseParts';
import { COULD_NOT_SAVE } from './goalLogic';
import type { Saved } from './useGoal';

/**
 * What a person has typed and not yet kept. It lives in the part of the page that owns the text, not in the editor,
 * so a refresh, a line that moved or a lost connection never takes the words away.
 */
export interface Draft {
  text: string;
  trouble: { said: string | null; conflict: boolean } | null;
}

/**
 * The draft after its save was answered; null when nothing is left to keep. Words typed while the save was on its way
 * stay, and are saved over what has just been kept (`was`).
 */
export function afterSave<D extends Draft & { was: unknown }>(
  draft: D,
  sent: string,
  was: D['was'],
  saved: Saved,
): D | null {
  if (!saved.ok) return { ...draft, trouble: { said: saved.said, conflict: saved.conflict } };
  return draft.text === sent ? null : { ...draft, was, trouble: null };
}

interface EditorProps {
  label: string;
  draft: Draft;
  /** What is kept now, to show beside the person's words when somebody else saved first; null when not known yet. */
  now: string | null;
  /** More than one line can be read at once. */
  tall: boolean;
  /** Enter makes a new line and does not save. */
  multiline: boolean;
  /** Offline, being planned or closed: the words stay to be read, and nothing is sent. */
  off: boolean;
  /** The person has just opened it. */
  focus: boolean;
  /** Leaving the field saves it: it has no buttons. */
  saveOnLeave?: boolean;
  placeholder?: string;
  /** What saving will do to a running release, said where the person types. */
  warn: string | null;
  onChange: (text: string) => void;
  onSave: () => Promise<void>;
  onClose: () => void;
  onDelete?: () => Promise<void>;
}

const nowWords = (tall: boolean, now: string | null) => {
  if (now === null) return '';
  if (tall) return `The text now says: “${now}”`;
  return now ? `The line now says: “${now}”` : 'The line was removed meanwhile.';
};

/** An open text: Enter saves, Esc leaves it as it was, and words that could not be kept stay here. */
export function Editor(props: Readonly<EditorProps>) {
  const { label, draft, now, tall, multiline, off, placeholder, onChange, onClose, onDelete } = props;
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const focus = useRef(props.focus);
  useFadeAway(box);
  useEffect(() => {
    if (focus.current) input.current?.focus();
  }, []);
  const send = async (call: () => Promise<void>) => {
    if (busy || off) return;
    setBusy(true);
    await call();
    setBusy(false);
  };
  const save = () => void send(props.onSave);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!busy) onClose();
    } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !multiline) {
      e.preventDefault();
      save();
    }
  };
  const { trouble } = draft;
  const why = busy ? 'Saving' : null;
  const offWhy = off ? 'Not to be saved now' : null;
  return (
    <div className="gl-stack gl-fade" ref={box}>
      {props.warn && <Note tone="warn">{props.warn}</Note>}
      {trouble?.conflict && (
        <>
          <Note tone="warn">{trouble.said}</Note>
          <p className="gl-muted">Your words are kept here. {nowWords(tall, now)}</p>
        </>
      )}
      {trouble && !trouble.conflict && (
        <Note tone="bad" action={<TextLink onClick={save}>Try again</TextLink>}>
          {trouble.said ?? COULD_NOT_SAVE}
        </Note>
      )}
      <textarea
        ref={input}
        className="rl-field"
        aria-label={trouble?.conflict ? 'Your words' : label}
        rows={tall ? 3 : 1}
        placeholder={placeholder}
        value={draft.text}
        readOnly={busy || off}
        onChange={(e) => onChange(e.target.value)}
        onBlur={props.saveOnLeave ? save : undefined}
        onKeyDown={onKeyDown}
      />
      {props.saveOnLeave && busy && (
        <output className="gl-working">
          <span className="ck-spin" />
          Saving
        </output>
      )}
      {!props.saveOnLeave && (
        <div className="gl-row">
          {trouble?.conflict ? (
            <>
              <Button small why={why} onClick={onClose}>
                Use theirs
              </Button>
              <Button small primary busy={busy} why={offWhy} onClick={save}>
                Save mine
              </Button>
            </>
          ) : (
            <>
              <Button small primary busy={busy} why={offWhy} onClick={save}>
                Save
              </Button>
              <Button small why={why} onClick={onClose}>
                Cancel
              </Button>
              {onDelete && (
                <Button small why={why ?? offWhy} onClick={() => void send(onDelete)}>
                  Delete
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
