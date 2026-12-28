/** The left column of the goal page: every text of it, and the editor a click opens (`goal.field.*`). */
import { useEffect, useRef } from 'react';
import type { Release } from '../../types/aiReleases';
import { DoneWhen } from './DoneWhen';
import { Editor, afterSave, type Draft } from './GoalEditor';
import { FIELDS, NOT_WRITTEN, asText, fromText, writtenByHand, type FieldKey, type FieldValue } from './goalLogic';
import type { GoalActions } from './useGoal';
import { useKept } from './useKept';

interface TextFieldProps {
  field: Exclude<FieldKey, 'doneWhen'>;
  value: FieldValue;
  read: boolean;
  actions: GoalActions;
  releaseKey: string;
  warn: string | null;
}

type OpenText = (Draft & { was: FieldValue }) | null;

const hasUnsaved = (open: OpenText) => open !== null && open.text !== asText(open.was);

/** The person is in another field, or at work on this page: an editor that opens by itself leaves the focus there. */
const busyElsewhere = () =>
  document.activeElement?.closest('input, textarea, select, [contenteditable="true"], .gl-home') != null;

/** One text of the goal. A click opens its editor; the goal itself stands open until something is written. */
function TextField({ field, value, read, actions, releaseKey, warn }: Readonly<TextFieldProps>) {
  const [open, setOpen] = useKept<OpenText>(`${releaseKey}/${field}`, null, hasUnsaved);
  // after the editor closes the focus goes back to the text it came from
  const back = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  // the person has just opened it: only then does its editor take the focus from somebody typing elsewhere
  const opened = useRef(false);
  useEffect(() => {
    if (!back.current || !button.current) return;
    back.current = false;
    if (document.activeElement === document.body) button.current.focus();
  });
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
    // the first goal is kept on leaving the field, and an empty field is nothing to keep
    if (!shown || (first && !shown.text.trim())) return;
    // after a refusal the person has seen what is there now, and saves over that
    const was = shown.trouble?.conflict ? value : shown.was;
    const wanted = fromText(field, shown.text, value);
    const saved = await actions.write(field, wanted, was);
    back.current = saved.ok;
    if (saved.ok) opened.current = false;
    setOpen((now) => now && afterSave(now, shown.text, wanted, saved));
  };

  return (
    <div className="gl-stack">
      <h2 className="gl-label">{label}</h2>
      {shown && (
        <Editor
          label={label}
          draft={shown}
          // the same words as before: the change has not reached this window yet
          now={text === asText(shown.was) ? null : text}
          tall
          multiline={!big}
          off={read}
          focus={opened.current || !busyElsewhere()}
          saveOnLeave={first && !shown.trouble}
          placeholder={first ? 'Write the goal in one sentence' : undefined}
          onChange={(typed) => setOpen((now) => ({ ...(now ?? shown), text: typed }))}
          onSave={save}
          warn={warn}
          onClose={() => {
            back.current = true;
            opened.current = false;
            setOpen(() => null);
          }}
        />
      )}
      {!shown && !read && (
        <button
          ref={button}
          type="button"
          className={`gl-edit ${classes}`}
          aria-label={`${label}: ${text || NOT_WRITTEN}`}
          onClick={() => {
            opened.current = true;
            setOpen(() => ({ was: value, text, trouble: null }));
          }}
        >
          {text || NOT_WRITTEN}
        </button>
      )}
      {!shown && read && <p className={classes}>{text || NOT_WRITTEN}</p>}
    </div>
  );
}

interface GoalFieldsProps {
  release: Release;
  read: boolean;
  actions: GoalActions;
  warn: string | null;
}

/** The texts of the goal page, open for change unless `read`. */
export function GoalFields({ release, read, actions, warn }: Readonly<GoalFieldsProps>) {
  const { goal } = release;
  const shared = { read, actions, releaseKey: release.key, warn };
  const field = (key: Exclude<FieldKey, 'doneWhen'>) => <TextField field={key} value={goal[key]} {...shared} />;
  return (
    <>
      {field('goal')}
      {field('forWhom')}
      {field('example')}
      <div className="gl-grid">
        <DoneWhen lines={release.lines} untouched={!release.said && !writtenByHand(release)} {...shared} />
        <div className="gl-stack">
          {field('notThisTime')}
          {field('rejectIf')}
          {field('mustNotBreak')}
        </div>
      </div>
    </>
  );
}
