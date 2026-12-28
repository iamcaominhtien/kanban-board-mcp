/** The left column of the goal page: every text of it, and the editor a click opens (`goal.field.*`). */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Note, TextLink, useFadeAway } from '../ai/release/releaseParts';
import type { ReleaseGoal } from '../../types/aiReleases';
import { COULD_NOT_SAVE, FIELDS, NOT_WRITTEN, asText, fromText, type FieldKey, type FieldValue } from './goalLogic';
import type { GoalActions } from './useGoal';
import { useKept } from './useKept';

/** How long "Line deleted" keeps its Undo. */
const UNDO_MS = 10_000;

/**
 * What a person has typed and not yet kept. It lives in the part of the page that owns the text, not in the editor,
 * so a refresh, a line that moved or a lost connection never takes the words away.
 */
interface Draft {
  text: string;
  trouble: { said: string | null; conflict: boolean } | null;
}

interface EditorProps {
  label: string;
  draft: Draft;
  /** What is kept now, to show beside the person's words when somebody else saved first. */
  now: string;
  /** More than one line can be read at once. */
  tall: boolean;
  /** Enter makes a new line and does not save. */
  multiline: boolean;
  /** Offline, being planned or closed: the words stay to be read, and nothing is sent. */
  off: boolean;
  placeholder?: string;
  /** What saving will do to a running release, said where the person types. */
  warn: string | null;
  onChange: (text: string) => void;
  onSave: () => Promise<void>;
  onClose: () => void;
  onDelete?: () => void;
  onBlur?: () => void;
}

const nowWords = (tall: boolean, now: string) => {
  if (tall) return `The text now says: “${now}”`;
  return now ? `The line now says: “${now}”` : 'The line was removed meanwhile.';
};

/** An open text: Enter saves, Esc leaves it as it was, and words that could not be kept stay here. */
function Editor(props: Readonly<EditorProps>) {
  const { label, draft, now, tall, multiline, off, placeholder, onChange, onClose, onDelete } = props;
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useFadeAway(box);
  useEffect(() => input.current?.focus(), []);
  const save = async () => {
    if (busy || off) return;
    setBusy(true);
    await props.onSave();
    setBusy(false);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!busy) onClose();
    } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !multiline) {
      e.preventDefault();
      void save();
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
        <Note tone="bad" action={<TextLink onClick={() => void save()}>Try again</TextLink>}>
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
        onBlur={props.onBlur}
        onKeyDown={onKeyDown}
      />
      {!props.onBlur && (
        <div className="gl-row">
          {trouble?.conflict ? (
            <>
              <Button small why={why} onClick={onClose}>
                Use theirs
              </Button>
              <Button small primary busy={busy} why={offWhy} onClick={() => void save()}>
                Save mine
              </Button>
            </>
          ) : (
            <>
              <Button small primary busy={busy} why={offWhy} onClick={() => void save()}>
                Save
              </Button>
              <Button small why={why} onClick={onClose}>
                Cancel
              </Button>
              {onDelete && (
                <Button small why={why ?? offWhy} onClick={onDelete}>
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

interface TextFieldProps {
  field: FieldKey;
  value: FieldValue;
  read: boolean;
  actions: GoalActions;
  releaseKey: string;
  warn: string | null;
}

type OpenText = (Draft & { was: FieldValue }) | null;

/** One text of the goal. A click opens its editor; the goal itself stands open until something is written. */
function TextField({ field, value, read, actions, releaseKey, warn }: Readonly<TextFieldProps>) {
  const [open, setOpen] = useKept<OpenText>(`${releaseKey}/${field}`, null);
  // after the editor closes the focus goes back to the text it came from
  const back = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!back.current || !button.current) return;
    back.current = false;
    if (document.activeElement === document.body) button.current.focus();
  });
  const close = () => {
    back.current = true;
    setOpen(null);
  };
  const { label } = FIELDS[field];
  const text = asText(value);
  const big = field === 'goal';
  const classes = [big ? 'gl-goal' : 'gl-text', !text && 'is-none'].filter(Boolean).join(' ');
  const first = big && !text && !read;
  const draft: OpenText = open ?? (first ? { was: value, text: '', trouble: null } : null);
  // nothing typed yet, and somebody else wrote the goal: show theirs
  const untouched = big && open !== null && !open.text.trim() && asText(open.was) === '' && text !== '';
  const shown = untouched ? null : draft;

  const save = async () => {
    if (!shown) return;
    // the first goal is kept on leaving the field, and an empty field is nothing to keep
    if (first && !shown.text.trim()) return;
    // after a refusal the person has seen what is there now, and saves over that
    const was = shown.trouble?.conflict ? value : shown.was;
    const saved = await actions.write(field, fromText(field, shown.text, value), was);
    if (saved.ok) close();
    else setOpen({ ...shown, trouble: { said: saved.said, conflict: saved.conflict } });
  };

  return (
    <div className="gl-stack">
      <h2 className="gl-label">{label}</h2>
      {shown && (
        <Editor
          label={label}
          draft={shown}
          now={text}
          tall
          multiline={!big}
          off={read}
          placeholder={first ? 'Write the goal in one sentence' : undefined}
          onChange={(typed) => setOpen({ ...shown, text: typed })}
          onSave={save}
          warn={warn}
          onClose={close}
          onBlur={first && !shown.trouble ? () => void save() : undefined}
        />
      )}
      {!shown && !read && (
        <button
          ref={button}
          type="button"
          className={`gl-edit ${classes}`}
          aria-label={`${label}: ${text || NOT_WRITTEN}`}
          onClick={() => setOpen({ was: value, text, trouble: null })}
        >
          {text || NOT_WRITTEN}
        </button>
      )}
      {!shown && read && <p className={classes}>{text || NOT_WRITTEN}</p>}
    </div>
  );
}

interface LinesProps {
  lines: string[];
  read: boolean;
  actions: GoalActions;
  releaseKey: string;
  warn: string | null;
}

/** `index` is null for a line being added; `original` is what the line said when the person opened it. */
type OpenLine = Draft & { id: number; index: number | null; original: string; was: string[] };

/** A key for each line that stays with it, also when two lines say the same. */
function keyed(lines: string[]) {
  const seen = new Map<string, number>();
  return lines.map((line, index) => {
    const nth = seen.get(line) ?? 0;
    seen.set(line, nth + 1);
    return { line, index, key: `${nth} ${line}` };
  });
}

/** Where the line under the editor stands now; null when it was changed or taken away meanwhile. */
function placeOf(open: OpenLine, lines: string[]): number | null {
  if (open.index === null) return null;
  if (lines[open.index] === open.original) return open.index;
  const found = lines.indexOf(open.original);
  return found < 0 ? null : found;
}

/** The list to send, and the list it was made from. */
function saving(open: OpenLine, lines: string[]) {
  const typed = open.text.trim();
  if (open.index === null) return { value: [...lines, typed], was: lines };
  const at = placeOf(open, lines);
  // "Save mine": the person has seen the line that stands there now and replaces it
  const seen = open.trouble?.conflict ? Math.min(open.index, lines.length) : null;
  const target = at ?? seen;
  // the list the person started from is sent, so the server says who changed the line
  const base = target === null ? open.was : lines;
  const value = [...base];
  value[target ?? open.index] = typed;
  return { value, was: base };
}

/** "Done when": a line each, changed, deleted with Undo, or added. Every open line stays open with its words. */
function DoneWhen({ lines, read, actions, releaseKey, warn }: Readonly<LinesProps>) {
  const [open, setOpen] = useKept<OpenLine[]>(`${releaseKey}/lines`, []);
  const [deleted, setDeleted] = useState<{ line: string; at: number } | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // the line, or "Add a line", that gets the focus when its editor is gone
  const back = useRef<number | 'add' | null>(null);
  useEffect(() => {
    if (!deleted) return;
    const timer = globalThis.setTimeout(() => setDeleted(null), UNDO_MS);
    return () => globalThis.clearTimeout(timer);
  }, [deleted]);
  useEffect(() => {
    const target = back.current;
    if (target === null) return;
    back.current = null;
    if (document.activeElement !== document.body) return;
    const found =
      target === 'add' ? null : root.current?.querySelectorAll<HTMLElement>('.gl-lines > li > button')[target];
    (found ?? root.current?.querySelector<HTMLElement>('.gl-add button'))?.focus();
  });

  const change = (next: OpenLine) => setOpen(open.map((other) => (other.id === next.id ? next : other)));
  const close = (one: OpenLine) => {
    back.current = placeOf(one, lines) ?? 'add';
    setOpen(open.filter((other) => other.id !== one.id));
  };
  const remove = async (at: number, one: OpenLine) => {
    close(one);
    setTrouble(null);
    const saved = await actions.write(
      'doneWhen',
      lines.filter((_, i) => i !== at),
      lines,
    );
    if (saved.ok) setDeleted({ line: lines[at], at });
    else setTrouble(saved.said ?? COULD_NOT_SAVE);
  };
  const save = async (one: OpenLine) => {
    const at = placeOf(one, lines);
    // a line saved empty is a deleted line, and can be put back
    if (!one.text.trim()) {
      if (at === null) close(one);
      else await remove(at, one);
      return;
    }
    const { value, was } = saving(one, lines);
    const saved = await actions.write('doneWhen', value.filter(Boolean), was);
    if (saved.ok) close(one);
    else change({ ...one, trouble: { said: saved.said, conflict: saved.conflict } });
  };
  const undo = async () => {
    if (!deleted) return;
    setTrouble(null);
    const value = [...lines];
    value.splice(deleted.at, 0, deleted.line);
    const saved = await actions.write('doneWhen', value, lines);
    if (saved.ok) setDeleted(null);
    else setTrouble(saved.said ?? COULD_NOT_SAVE);
  };
  const start = (index: number | null, line: string) => {
    if (index === null && open.some((one) => one.index === null)) return;
    const id = Math.max(0, ...open.map((one) => one.id)) + 1;
    setOpen([...open, { id, index, original: line, was: lines, text: line, trouble: null }]);
  };
  const editor = (one: OpenLine, at: number | null) => (
    <Editor
      key={one.id}
      label="Line of “Done when”"
      draft={one}
      now={(one.index !== null && lines[one.index]) || ''}
      tall={false}
      multiline={false}
      off={read}
      warn={warn}
      onChange={(text) => change({ ...one, text })}
      onSave={() => save(one)}
      onClose={() => close(one)}
      onDelete={at === null ? undefined : () => void remove(at, one)}
    />
  );
  const placed = new Map<number, OpenLine>();
  const gone: OpenLine[] = [];
  const added: OpenLine[] = [];
  for (const one of open) {
    const at = placeOf(one, lines);
    if (one.index === null) added.push(one);
    else if (at === null || placed.has(at)) gone.push(one);
    else placed.set(at, one);
  }

  return (
    <div className="gl-stack" ref={root}>
      <h2 className="gl-label">Done when</h2>
      {trouble && <Note tone="bad">{trouble}</Note>}
      {deleted && (
        <Note
          action={
            <TextLink focus onClick={() => void undo()}>
              Undo
            </TextLink>
          }
        >
          Line deleted
        </Note>
      )}
      {gone.map((one) => editor(one, null))}
      {lines.length === 0 && open.length === 0 && <p className="gl-muted">{NOT_WRITTEN}</p>}
      <ul className="gl-lines">
        {keyed(lines).map(({ line, index, key }) => {
          const one = placed.get(index);
          return (
            <li key={key}>
              {one ? editor(one, index) : <Line line={line} read={read} onOpen={() => start(index, line)} />}
            </li>
          );
        })}
      </ul>
      {added.map((one) => editor(one, null))}
      {!read && (
        <div className="gl-add">
          <TextLink onClick={() => start(null, '')}>Add a line</TextLink>
        </div>
      )}
    </div>
  );
}

function Line({ line, read, onOpen }: Readonly<{ line: string; read: boolean; onOpen: () => void }>) {
  const words = (
    <>
      <i aria-hidden="true" />
      <span>{line}</span>
    </>
  );
  if (read) return <p className="gl-line">{words}</p>;
  return (
    <button type="button" className="gl-line" onClick={onOpen}>
      {words}
    </button>
  );
}

/** The texts of the goal page, open for change unless `read`. */
export function GoalFields({
  goal,
  read,
  actions,
  releaseKey,
  warn,
}: Readonly<{ goal: ReleaseGoal; read: boolean; actions: GoalActions; releaseKey: string; warn: string | null }>) {
  const shared = { read, actions, releaseKey, warn };
  const field = (key: Exclude<FieldKey, 'doneWhen'>) => <TextField field={key} value={goal[key]} {...shared} />;
  return (
    <>
      {field('goal')}
      {field('forWhom')}
      {field('example')}
      <div className="gl-grid">
        <DoneWhen lines={goal.doneWhen} {...shared} />
        <div className="gl-stack">
          {field('notThisTime')}
          {field('rejectIf')}
          {field('mustNotBreak')}
        </div>
      </div>
    </>
  );
}
