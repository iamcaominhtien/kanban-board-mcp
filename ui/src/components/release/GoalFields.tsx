/** The left column of the goal page: every text of it, and the editor a click opens (`goal.field.*`). */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Note, TextLink } from '../ai/release/releaseParts';
import type { ReleaseGoal } from '../../types/aiReleases';
import { COULD_NOT_SAVE, FIELDS, NOT_WRITTEN, asText, fromText, type FieldKey, type FieldValue } from './goalLogic';
import type { GoalActions } from './useGoal';

/** How long "Line deleted" keeps its Undo. */
const UNDO_MS = 10_000;

const focusNow = (el: HTMLTextAreaElement | HTMLInputElement | HTMLButtonElement | null) => el?.focus();

type Trouble = { said: string | null; again: () => void } | null;

interface EditorProps {
  label: string;
  start: string;
  /** What is kept now, to show beside the person's words when somebody else saved first. */
  now: string;
  long: boolean;
  onSave: (text: string) => Promise<{ said: string | null } | null>;
  onClose: () => void;
  onDelete?: () => void;
}

/** An open text: Enter saves, Esc leaves it as it was, and words that could not be kept stay here. */
function Editor({ label, start, now, long, onSave, onClose, onDelete }: Readonly<EditorProps>) {
  const [text, setText] = useState(start);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>(null);
  const save = async () => {
    setBusy(true);
    const failed = await onSave(text);
    setBusy(false);
    if (failed) setTrouble({ said: failed.said, again: () => void save() });
    else onClose();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !long) {
      e.preventDefault();
      if (!busy) void save();
    }
  };
  const field = {
    className: 'rl-field',
    'aria-label': trouble?.said ? 'Your words' : label,
    value: text,
    readOnly: busy,
    ref: focusNow,
    onKeyDown,
  };
  return (
    <div className="gl-stack">
      {trouble?.said && (
        <>
          <Note tone="warn">{trouble.said}</Note>
          <p className="gl-muted">Your words are kept here. The text now says: “{now}”</p>
        </>
      )}
      {trouble && !trouble.said && (
        <Note tone="bad" action={<TextLink onClick={trouble.again}>Try again</TextLink>}>
          {COULD_NOT_SAVE}
        </Note>
      )}
      {long ? (
        <textarea {...field} rows={3} onChange={(e) => setText(e.target.value)} />
      ) : (
        <input {...field} onChange={(e) => setText(e.target.value)} />
      )}
      <div className="gl-row">
        {trouble?.said ? (
          <>
            <Button small onClick={onClose}>
              Use theirs
            </Button>
            <Button small primary busy={busy} onClick={() => void save()}>
              Save mine
            </Button>
          </>
        ) : (
          <>
            <Button small primary busy={busy} onClick={() => void save()}>
              Save
            </Button>
            <Button small why={busy ? 'Saving' : null} onClick={onClose}>
              Cancel
            </Button>
            {onDelete && (
              <Button small why={busy ? 'Saving' : null} onClick={onDelete}>
                Delete
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

interface TextFieldProps {
  field: FieldKey;
  value: FieldValue;
  read: boolean;
  actions: GoalActions;
}

/** One text of the goal. A click opens its editor. */
function TextField({ field, value, read, actions }: Readonly<TextFieldProps>) {
  const [open, setOpen] = useState<{ was: FieldValue; tried: boolean } | null>(null);
  const { label } = FIELDS[field];
  const text = asText(value);
  const big = field === 'goal';
  const classes = [big ? 'gl-goal' : 'gl-text', !text && 'is-none'].filter(Boolean).join(' ');
  const save = async (typed: string) => {
    if (!open) return null;
    // after a refusal the person has seen what is there now, and saves over that
    const was = open.tried ? value : open.was;
    const saved = await actions.write(field, fromText(field, typed, value), was);
    if (saved.ok) return null;
    setOpen({ was: open.was, tried: saved.said !== null });
    return saved;
  };
  return (
    <div className="gl-stack">
      <h2 className="gl-label">{label}</h2>
      {open && !read && (
        <Editor
          label={label}
          start={asText(open.was)}
          now={text}
          long={!big}
          onSave={save}
          onClose={() => setOpen(null)}
        />
      )}
      {!open && !read && (
        <button
          type="button"
          className={`gl-edit ${classes}`}
          aria-label={`${label}: ${text || NOT_WRITTEN}`}
          onClick={() => setOpen({ was: value, tried: false })}
        >
          {text || NOT_WRITTEN}
        </button>
      )}
      {read && <p className={classes}>{text || NOT_WRITTEN}</p>}
    </div>
  );
}

/** The goal before anything is written: the field stands open, and leaving it saves what was typed. */
function FirstGoal({ actions }: Readonly<{ actions: GoalActions }>) {
  const [text, setText] = useState('');
  const [trouble, setTrouble] = useState<string | null>(null);
  const sending = useRef(false);
  const save = async () => {
    if (!text.trim() || sending.current) return;
    sending.current = true;
    const saved = await actions.write('goal', text.trim(), '');
    sending.current = false;
    setTrouble(saved.ok ? null : (saved.said ?? COULD_NOT_SAVE));
  };
  return (
    <div className="gl-stack">
      {trouble && <Note tone="bad">{trouble}</Note>}
      <label className="gl-label" htmlFor="gl-first-goal">
        The goal
      </label>
      <textarea
        id="gl-first-goal"
        className="rl-field"
        rows={2}
        placeholder="Write the goal in one sentence"
        value={text}
        ref={focusNow}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => void save()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void save();
          }
        }}
      />
    </div>
  );
}

interface LinesProps {
  lines: string[];
  read: boolean;
  actions: GoalActions;
}

type OpenLine = { line: string | null; was: string[] } | null;

/** "Done when": a line each, changed, deleted with Undo, or added. */
function DoneWhen({ lines, read, actions }: Readonly<LinesProps>) {
  const [open, setOpen] = useState<OpenLine>(null);
  const [deleted, setDeleted] = useState<{ line: string; at: number } | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  useEffect(() => {
    if (!deleted) return;
    const timer = window.setTimeout(() => setDeleted(null), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [deleted]);

  const save = async (typed: string) => {
    if (!open) return null;
    const next = typed.trim();
    // the line is put into the list as it is now, so a line somebody added meanwhile stays; when this very line was
    // changed, the list the person started from is sent and the server says who changed it
    const gone = open.line !== null && !lines.includes(open.line);
    const base = gone ? open.was : lines;
    const value = open.line === null ? [...base, next] : base.map((line) => (line === open.line ? next : line));
    const saved = await actions.write('doneWhen', value.filter(Boolean), gone ? open.was : lines);
    if (saved.ok) return null;
    if (saved.said !== null) setOpen({ line: null, was: lines });
    return saved;
  };
  const remove = async (line: string) => {
    setOpen(null);
    setTrouble(null);
    const at = lines.indexOf(line);
    const saved = await actions.write(
      'doneWhen',
      lines.filter((other) => other !== line),
      lines,
    );
    if (saved.ok) setDeleted({ line, at });
    else setTrouble(saved.said ?? COULD_NOT_SAVE);
  };
  const undo = async () => {
    if (!deleted) return;
    const value = [...lines];
    value.splice(deleted.at, 0, deleted.line);
    const saved = await actions.write('doneWhen', value, lines);
    if (saved.ok) setDeleted(null);
    else setTrouble(saved.said ?? COULD_NOT_SAVE);
  };
  const editor = (start: string, onDelete?: () => void) => (
    <Editor
      label="Line of “Done when”"
      start={start}
      now={lines.join(' / ')}
      long={false}
      onSave={save}
      onClose={() => setOpen(null)}
      onDelete={onDelete}
    />
  );
  // the line under the editor may have been changed or taken away by somebody else
  const openGone = open?.line != null && !lines.includes(open.line);

  return (
    <div className="gl-stack">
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
      {openGone && !read && editor(open.line ?? '')}
      {lines.length === 0 && !open && (
        <p className="gl-muted">{read ? NOT_WRITTEN : 'No line yet. Add how you will know it is done.'}</p>
      )}
      <ul className="gl-lines">
        {lines.map((line) => (
          <li key={line}>
            {!read && open?.line === line ? (
              editor(line, () => void remove(line))
            ) : (
              <Line line={line} read={read} onOpen={() => setOpen({ line, was: lines })} />
            )}
          </li>
        ))}
      </ul>
      {open && open.line === null && !read && editor('')}
      {!read && (
        <div>
          <TextLink onClick={() => setOpen({ line: null, was: lines })}>Add a line</TextLink>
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
}: Readonly<{ goal: ReleaseGoal; read: boolean; actions: GoalActions }>) {
  const field = (key: Exclude<FieldKey, 'doneWhen'>) => (
    <TextField field={key} value={goal[key]} read={read} actions={actions} />
  );
  return (
    <>
      {!goal.goal && !read ? <FirstGoal actions={actions} /> : field('goal')}
      {field('forWhom')}
      {field('example')}
      <div className="gl-grid">
        <DoneWhen lines={goal.doneWhen} read={read} actions={actions} />
        <div className="gl-stack">
          {field('notThisTime')}
          {field('rejectIf')}
          {field('mustNotBreak')}
        </div>
      </div>
    </>
  );
}
