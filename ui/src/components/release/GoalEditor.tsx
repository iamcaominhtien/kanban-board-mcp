/** The open editor of a text of the goal page (`goal.field.editing` and the states around it). */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Note, TextLink, useFadeAway } from '../ai/release/releaseParts';
import { composing } from './composing';
import { COULD_NOT_DELETE, COULD_NOT_SAVE } from './goalLogic';
import type { Saved } from './useGoal';

/**
 * What a person has typed and not yet kept. It lives in the part of the page that owns the text, not in the editor,
 * so a refresh, a line that moved or a lost connection never takes the words away.
 */
export interface Draft {
  text: string;
  trouble: Trouble | null;
}

interface Trouble {
  said: string | null;
  /** Somebody else was first. */
  conflict: boolean;
  /** What was refused is a delete. */
  deleting?: true;
  /** The person had typed nothing of their own when it was refused, so there are no words to keep. */
  nothingMine?: boolean;
}

/**
 * The draft after its save was answered; null when nothing is left to keep. Words typed while the save was on its way
 * stay, and are saved over what has just been kept (`was`). `nothingMine`: there are no words of the person in it.
 */
export function afterSave<D extends Draft & { was: unknown }>(
  draft: D,
  sent: string,
  was: D['was'],
  saved: Saved,
  nothingMine = false,
): D | null {
  if (!saved.ok) return { ...draft, trouble: { said: saved.said, conflict: saved.conflict, nothingMine } };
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

/** Rows enough to read a line that has grown long, without a field that fills the page. */
const lineRows = (text: string) => Math.min(6, Math.max(1, Math.ceil(text.length / 38)));

/** The button that leaves things as somebody else has them. */
const theirsWords = (nothingMine: boolean, now: string | null) => {
  if (!nothingMine) return 'Use theirs';
  // what stands there is not known yet, so there is nothing to keep or to leave out
  if (now === null) return 'Close';
  return now ? 'Keep it' : 'Leave it out';
};

/** Whether the focus is here, or nowhere: then moving it takes it from nobody. */
export const mayTakeFocus = (box: HTMLElement | null) =>
  document.activeElement === document.body || (box?.contains(document.activeElement) ?? false);

type EditorTrouble = NonNullable<Draft['trouble']>;

/** Why the words are not saved: somebody else was first, or it failed. */
function Trouble({
  trouble,
  tall,
  now,
  onAgain,
}: Readonly<{ trouble: EditorTrouble; tall: boolean; now: string | null; onAgain: () => void }>) {
  if (!trouble.conflict) {
    return (
      <Note tone="bad" action={<TextLink onClick={onAgain}>Try again</TextLink>}>
        {trouble.said ?? (trouble.deleting ? COULD_NOT_DELETE : COULD_NOT_SAVE)}
      </Note>
    );
  }
  return (
    <>
      <Note tone="warn">{trouble.said}</Note>
      <p className="gl-muted">
        {!trouble.nothingMine && 'Your words are kept here. '}
        {nowWords(tall, now)}
      </p>
    </>
  );
}

interface ChoicesProps {
  trouble: Draft['trouble'];
  now: string | null;
  busy: boolean;
  off: boolean | undefined;
  onSave: () => void;
  onClose: () => void;
  onDelete?: () => void;
}

/** What can be done with the open text: save or leave it, or, after a refusal, whose words stay. */
function Choices({ trouble, now, busy, off, onSave, onClose, onDelete }: Readonly<ChoicesProps>) {
  const why = busy ? 'Saving' : null;
  const offWhy = off ? 'Not to be saved now' : null;
  const nothingMine = Boolean(trouble?.nothingMine);
  const gone = nothingMine && now === '';
  return (
    <div className="gl-row">
      {trouble?.conflict ? (
        <>
          <Button small why={why} onClick={onClose}>
            {theirsWords(nothingMine, now)}
          </Button>
          {(gone || !nothingMine) && (
            <Button small primary busy={busy} why={offWhy} onClick={onSave}>
              {gone ? 'Put it back' : 'Save mine'}
            </Button>
          )}
        </>
      ) : (
        <>
          <Button small primary busy={busy} why={offWhy} onClick={onSave}>
            Save
          </Button>
          <Button small why={why} onClick={onClose}>
            Cancel
          </Button>
        </>
      )}
      {onDelete && (!trouble?.conflict || trouble.deleting) && (
        <Button small why={why ?? offWhy} onClick={onDelete}>
          Delete
        </Button>
      )}
    </div>
  );
}

/** An open text: Enter saves, Esc leaves it as it was, and words that could not be kept stay here. */
export function Editor(props: Readonly<EditorProps>) {
  const { label, draft, now, tall, multiline, off, placeholder, onChange, onClose, onDelete } = props;
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const focus = useRef(props.focus);
  // words that stand here unsaved without the person in the field are not saved behind their back: they get buttons
  const [left, setLeft] = useState(draft.text.trim() !== '');
  if (off && !left) setLeft(true);
  const saveOnLeave = Boolean(props.saveOnLeave) && !(left && draft.text.trim());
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
  const { trouble } = draft;
  const again = () => {
    if (!trouble?.deleting) save();
    else if (onDelete) void send(onDelete);
    // the line is gone by now, which is what was wanted
    else close();
  };
  const nothingMine = Boolean(trouble?.conflict && trouble.nothingMine);
  const loading = nothingMine && now === null;
  useEffect(() => {
    if (!trouble || loading || !mayTakeFocus(box.current)) return;
    // to the words that were refused; without any, or when nothing came back, to what can be done now
    const first = nothingMine ? '.rl-btn' : '.rl-link';
    const target = nothingMine || trouble.said === null ? box.current?.querySelector<HTMLElement>(first) : null;
    (target ?? input.current)?.focus();
  }, [trouble, nothingMine, loading]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (composing(e.nativeEvent)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!busy) close();
    } else if (e.key === 'Enter' && !e.shiftKey && !multiline) {
      e.preventDefault();
      // after a refusal a second Enter would save over words nobody has read: "Save mine" says so on purpose
      if (!trouble?.conflict) save();
    }
  };
  const close = () => {
    onClose();
    // the first goal stays open and empty, so the person stays in it; any other field goes away now
    input.current?.focus();
  };
  return (
    <div className="gl-stack gl-fade" ref={box}>
      {props.warn && <Note tone="warn">{props.warn}</Note>}
      {trouble && <Trouble trouble={trouble} tall={tall} now={now} onAgain={again} />}
      {!nothingMine && (
        <textarea
          ref={input}
          className={`rl-field${tall ? '' : ' gl-line-field'}`}
          aria-label={trouble?.conflict ? 'Your words' : label}
          rows={tall ? 3 : lineRows(draft.text)}
          placeholder={placeholder}
          value={draft.text}
          readOnly={busy || off}
          onChange={(e) => onChange(e.target.value)}
          onBlur={saveOnLeave ? save : undefined}
          onKeyDown={onKeyDown}
        />
      )}
      {saveOnLeave && busy && (
        <output className="gl-working">
          <span className="ck-spin" /> Saving
        </output>
      )}
      {!saveOnLeave && (
        // a new row for a new choice: a key pressed twice never lands on a button that has just taken another's place
        <Choices
          key={trouble?.conflict ? 'refused' : 'open'}
          trouble={trouble}
          now={now}
          busy={busy}
          off={off}
          onSave={save}
          onClose={close}
          onDelete={onDelete && (() => void send(onDelete))}
        />
      )}
    </div>
  );
}
