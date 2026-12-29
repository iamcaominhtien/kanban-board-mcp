/** "What AI may do without you" (issue #498): what the team decides alone, and when the morning note is sent. */
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { aloneKey, saveAlone, useAlone } from '../../../api/aiAlone';
import { useDialogFocus } from '../../../hooks/useDialogFocus';
import { useOnline } from '../../../hooks/useOnline';
import type { AloneChange, AloneSettings } from '../../../types/aiAlone';
import { useChangedBy } from '../alone/AloneSection';
import { hourWords, personWords } from '../code/checksLogic';
import { useEscape } from '../questions/useEscape';
import { NO_RIGHT } from '../release/releaseLogic';
import { Button, Dialog, focusNow, Note, TextLink } from '../release/releaseParts';
import { LineIcon } from '../../ui/LineIcon';
import {
  alwaysWaits,
  changed,
  COLUMNS,
  FAILED,
  fingerprint,
  guardWords,
  LONGEST,
  showing,
  waitSentence,
  type Column,
} from './rulesLogic';
import '../../release/goal.css';
import './rules.css';

/** The sentence a person is writing: its words as they were, null for a new one. A place in the list would point at
 * another sentence once somebody else changed the list. */
interface Editing {
  column: Column;
  original: string | null;
}

/** Where the sentence being written stands now: past the end for a new one, and for one that is no longer there. */
const placeOf = (list: string[], original: string | null) => {
  const at = original === null ? -1 : list.indexOf(original);
  return at < 0 ? list.length : at;
};

/** What the last change came to. */
type Outcome = 'deleting' | 'saving' | 'added' | 'saved' | { failed: AloneChange } | null;

/** Saves a change and keeps what came of it. */
function useSave(projectId: string) {
  const qc = useQueryClient();
  const [outcome, setOutcome] = useState<Outcome>(null);
  const save = async (change: AloneChange, doing: Outcome, done: Outcome) => {
    setOutcome(doing);
    try {
      qc.setQueryData(aloneKey(projectId), await saveAlone(projectId, change));
      setOutcome(done);
      return true;
    } catch {
      setOutcome({ failed: change });
      void qc.invalidateQueries({ queryKey: aloneKey(projectId) });
      return false;
    }
  };
  return { outcome, save, clear: () => setOutcome(null) };
}

function Editor({
  start,
  isNew,
  last,
  busy,
  onSave,
  onDelete,
  onCancel,
}: Readonly<{
  start: string;
  isNew: boolean;
  /** The only sentence of its list. */
  last: boolean;
  busy: boolean;
  onSave: (text: string) => void;
  onDelete: () => void;
  onCancel: () => void;
}>) {
  const [text, setText] = useState(start);
  const ref = useRef<HTMLFormElement>(null);
  useEscape(ref, (e) => {
    e.preventDefault();
    e.stopPropagation();
    onCancel();
  });
  const off = busy ? 'Saving' : null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy && text.trim()) onSave(text.trim());
  };
  return (
    <li>
      <form className="ar-edit" ref={ref} onSubmit={submit}>
        <input
          className="rl-field"
          aria-label="A sentence of the rules"
          maxLength={LONGEST}
          value={text}
          readOnly={busy}
          ref={focusNow}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="ar-row">
          <Button submit primary small busy={busy} why={text.trim() ? null : 'Write a sentence first'}>
            {isNew ? 'Add' : 'Save'}
          </Button>
          <Button small why={off} onClick={onCancel}>
            Cancel
          </Button>
          {!isNew && (
            <Button small why={off} onClick={onDelete}>
              Delete
            </Button>
          )}
        </div>
        {last && <p>This is the last sentence of the list.</p>}
      </form>
    </li>
  );
}

function Card({
  kind,
  title,
  who,
  sub,
  lock = false,
  children,
}: Readonly<{ kind: string; title: string; who: string; sub: string; lock?: boolean; children: ReactNode }>) {
  return (
    <section className={`ar-card ar-${kind}`}>
      <h2>
        {lock && <LineIcon name="lock" size={18} />}
        <span>{title}</span>
      </h2>
      <p className="ar-who">{who}</p>
      <p>{sub}</p>
      <ul>{children}</ul>
    </section>
  );
}

function Sentences({
  column,
  settings,
  off,
  editing,
  busy,
  onEdit,
  onSave,
  onDelete,
  onCancel,
  onTime,
}: Readonly<{
  column: Column;
  settings: AloneSettings;
  /** Nothing can be changed now. */
  off: boolean;
  editing: Editing | null;
  busy: boolean;
  onEdit: (original: string | null) => void;
  onSave: (text: string) => void;
  onDelete: () => void;
  onCancel: () => void;
  onTime: () => void;
}>) {
  const list = settings.mayDecide[column];
  const here = editing?.column === column ? placeOf(list, editing.original) : null;
  const editor = (start: string, isNew: boolean) => (
    <Editor
      key={editing?.original ?? ''}
      start={start}
      isNew={isNew}
      last={!isNew && list.length === 1}
      busy={busy}
      onSave={onSave}
      onDelete={onDelete}
      onCancel={onCancel}
    />
  );
  return (
    <Card kind={column} title={COLUMNS[column].title} who="Asked of the AI" sub={COLUMNS[column].sub}>
      {column === 'defaults' && (
        <li>
          <span className="ar-line">{waitSentence(settings.questionWaitMinutes)}</span>
          {!off && <TextLink onClick={onTime}>Change the time</TextLink>}
        </li>
      )}
      {showing(column, settings).map(({ text, at }) => {
        if (here === at) return editor(text, false);
        return (
          <li key={at}>
            {off ? (
              <span className="ar-line">{text}</span>
            ) : (
              <button type="button" className="ar-line" onClick={() => onEdit(text)}>
                {text}
              </button>
            )}
          </li>
        );
      })}
      {here === list.length && editor('', true)}
      {!off && here !== list.length && (
        <li>
          <TextLink onClick={() => onEdit(null)}>Add a sentence</TextLink>
        </li>
      )}
    </Card>
  );
}

function Point({ head, text }: Readonly<{ head: string; text: string }>) {
  return (
    <div className="ar-stack">
      <h3>{head}</h3>
      <p className="ar-muted">{text}</p>
    </div>
  );
}

/** The time of the note: typed, then saved with Enter or "Save"; Esc puts the old one back. */
function NoteTime({
  stored,
  off,
  busy,
  onSave,
}: Readonly<{ stored: string; off: boolean; busy: boolean; onSave: (time: string) => void }>) {
  const [draft, setDraft] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const time = draft ?? stored;
  const dirty = draft !== null && draft !== stored;
  const good = time === '' || /^([01]?\d|2[0-3]):[0-5]\d$/.test(time);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // a time that is none is not kept: the old one comes back, and a line says why
    if (!off && dirty && !good) {
      setRefused(true);
      setDraft(null);
    }
    if (!off && dirty && good) {
      // the server wants two digits for the hour
      onSave(time === '' ? time : time.padStart(5, '0'));
      setDraft(null);
    }
  };
  const ref = useRef<HTMLFormElement>(null);
  useEscape(ref, (e) => {
    if (draft === null) return;
    // the old time comes back; the page stays open
    e.preventDefault();
    e.stopPropagation();
    setDraft(null);
  });
  return (
    <form className="ar-stack" ref={ref} onSubmit={submit}>
      <label className="ar-time">
        <span>Sent once a day, at</span>
        <input
          className="rl-field"
          value={time}
          onBlur={() => {
            if (off || !dirty || good) return;
            setRefused(true);
            setDraft(null);
          }}
          inputMode="numeric"
          readOnly={off}
          aria-invalid={good ? undefined : true}
          onChange={(e) => {
            setRefused(false);
            setDraft(e.target.value);
          }}
        />
      </label>
      {dirty && (
        <div className="ar-row">
          <Button submit primary small busy={busy} why={good ? null : 'Write a time such as 08:00'}>
            Save
          </Button>
        </div>
      )}
      {refused && <p role="alert">Write a time such as 08:00. Nothing was changed.</p>}
      {time === '' && <p>Off. No note is sent.</p>}
    </form>
  );
}

function Notes({
  settings,
  offlineSince,
  outcome,
  changedBy,
  onAgain,
}: Readonly<{
  settings: AloneSettings;
  offlineSince: number | null;
  outcome: Outcome;
  changedBy: string | null;
  onAgain: (change: AloneChange) => void;
}>) {
  if (offlineSince !== null)
    return <Note tone="warn">Not connected. This is what the board last said, at {hourWords(offlineSince)}.</Note>;
  if (!settings.canChange) return <Note icon="lock">{NO_RIGHT}</Note>;
  if (outcome === 'deleting' || outcome === 'saving')
    return <output className="ar-working">{outcome === 'deleting' ? 'Deleting' : 'Saving'}</output>;
  if (outcome === 'added' || outcome === 'saved')
    return <output className="ar-muted">{outcome === 'added' ? 'Added by you' : 'Changed by you'}</output>;
  if (outcome)
    return (
      <Note
        tone="bad"
        action={
          <TextLink focus onClick={() => onAgain(outcome.failed)}>
            Try again
          </TextLink>
        }
      >
        {FAILED}
      </Note>
    );
  return changedBy ? <Note>Changed by {personWords(changedBy)} just now.</Note> : null;
}

function Rules({
  projectId,
  settings,
  offlineSince,
  onTime,
}: Readonly<{ projectId: string; settings: AloneSettings; offlineSince: number | null; onTime: () => void }>) {
  const { outcome, save, clear } = useSave(projectId);
  const changedBy = useChangedBy(projectId, fingerprint(settings));
  const [editing, setEditing] = useState<Editing | null>(null);
  const [asking, setAsking] = useState<Column | null>(null);
  const off = offlineSince !== null || !settings.canChange;
  const busy = outcome === 'saving' || outcome === 'deleting';

  const store = async (column: Column, list: string[], doing: Outcome, done: Outcome) => {
    if (await save({ mayDecide: { ...settings.mayDecide, [column]: list } }, doing, done)) setEditing(null);
  };
  const onSave = (column: Column) => (text: string) => {
    if (!editing) return;
    const list = settings.mayDecide[column];
    const at = placeOf(list, editing.original);
    const done = at >= list.length ? 'added' : 'saved';
    void store(column, changed(list, at, text), 'saving', done);
  };
  const onDelete = (column: Column) => () => {
    if (!editing) return;
    const current = settings.mayDecide[column];
    const at = placeOf(current, editing.original);
    // somebody else removed it already
    if (at >= current.length) {
      setEditing(null);
      return;
    }
    const list = changed(current, at, null);
    // a list cannot stay empty without a question
    if (!list.length) setAsking(column);
    else void store(column, list, 'deleting', null);
  };
  const sentences = (column: Column) => (
    <Sentences
      column={column}
      settings={settings}
      off={off}
      editing={off ? null : editing}
      busy={busy}
      onEdit={(original) => {
        clear();
        setEditing({ column, original });
      }}
      onSave={onSave(column)}
      onDelete={onDelete(column)}
      onCancel={() => setEditing(null)}
      onTime={onTime}
    />
  );
  return (
    <>
      <Notes
        settings={settings}
        offlineSince={offlineSince}
        outcome={outcome}
        changedBy={changedBy}
        onAgain={(change) => void save(change, 'saving', 'saved')}
      />
      <div className="ar-cards">
        {sentences('decides')}
        {sentences('defaults')}
        <Card
          kind="waits"
          title="Always waits for you"
          who="Enforced by the board"
          sub="Hard to undo, or seen by others."
          lock
        >
          {alwaysWaits(settings.baseBranch).map((line) => (
            <li key={line.text}>
              <span className="ar-line ar-fixed">
                {line.text}
                <small>{line.stops ? 'the board stops this' : 'asked of the AI'}</small>
              </span>
            </li>
          ))}
          <li className="ar-guard">
            <p>{guardWords(settings.baseBranch)}</p>
          </li>
        </Card>
      </div>
      <section className="ar-stack">
        <h2>When something is stuck</h2>
        <div className="ar-three">
          <Point
            head="Three tries, then aside"
            text="A ticket that fails the Done check three times is set aside with what was tried and what is missing. The others go on."
          />
          <Point
            head="Never the same try twice"
            text="Before a new try it writes down what is different this time. If nothing is, it stops."
          />
          <Point
            head="It calls when the road is blocked"
            text="If every ticket that is left waits for one that is set aside, the team stops and calls you at once."
          />
        </div>
      </section>
      <section className="ar-stack">
        <h2>The morning note</h2>
        <p className="ar-muted">
          Three lines, once a day, only if something happened. It takes the place of a daily meeting.
        </p>
        <div className="ar-two">
          <div className="ar-paper">
            <div className="ar-stack">
              <span>Tuesday, 8:00, Frontend team</span>
              <h3>3 tickets joined 5.12 last night</h3>
              <p>
                <b>Next:</b> links, then the speed check.
                <br />
                <b>Needs you:</b> nothing yet.
                <br />
                <b>Chosen for you:</b> short words in the address. 3 tickets build on it.
              </p>
            </div>
            <NoteTime
              stored={settings.morningNote}
              off={off}
              busy={outcome === 'saving'}
              onSave={(time) => void save({ morningNote: time }, 'saving', 'saved')}
            />
          </div>
          <div className="ar-stack">
            <Point
              head="Numbers from the board, not from the AI"
              text="What joined and what waits is counted by the board. No AI writes it."
            />
            <Point
              head="Lessons stay few"
              text="What you send back becomes a test if it can. The rest is a one-line lesson, with a limit on how many are kept."
            />
          </div>
        </div>
      </section>
      {asking && (
        <Dialog
          title="Bring back the default sentences?"
          onClose={() => setAsking(null)}
          buttons={
            <>
              <Button onClick={() => setAsking(null)}>Keep my sentence</Button>
              <Button
                primary
                focus
                onClick={() => {
                  const column = asking;
                  setAsking(null);
                  void store(column, settings.mayDecideDefaults[column], 'saving', 'saved');
                }}
              >
                Bring them back
              </Button>
            </>
          }
        >
          <p>This list is empty, so the team would decide nothing on its own.</p>
        </Dialog>
      )}
    </>
  );
}

/** The page over the settings. `onTime` leads to the waiting time, which is set in Settings. */
export function RulesPage({
  projectId,
  onClose,
  onTime,
}: Readonly<{ projectId: string; onClose: () => void; onTime: () => void }>) {
  const query = useAlone(projectId);
  const online = useOnline();
  const ref = useRef<HTMLDialogElement>(null);
  useDialogFocus(ref, undefined, undefined, true);
  useEscape(ref, (e) => {
    e.preventDefault();
    e.stopPropagation();
    onClose();
  });
  const settings = query.data;
  const offline = !online || (query.isError && !!settings);
  const body = () => {
    if (settings)
      return (
        <Rules
          key={projectId}
          projectId={projectId}
          settings={settings}
          offlineSince={offline ? query.dataUpdatedAt : null}
          onTime={onTime}
        />
      );
    if (query.isError && !query.isFetching)
      return (
        <Note
          tone="bad"
          action={
            <TextLink focus onClick={() => void query.refetch()}>
              Try again
            </TextLink>
          }
        >
          Couldn&apos;t load the rules.
        </Note>
      );
    return (
      <div className="ar-stack" aria-busy="true">
        <span className="ck-sr">Loading</span>
        <div className="ck-skel" style={{ width: '80%' }} />
        <div className="ck-skel" style={{ width: '60%' }} />
      </div>
    );
  };
  return createPortal(
    <dialog
      open
      className="rl ar"
      aria-modal="true"
      // a native dialog has no role attribute: the screen behind still leaves Esc to it
      data-over-board
      aria-label="What AI may do without you"
      ref={ref}
      tabIndex={-1}
    >
      <div className="ar-page">
        <div>
          <TextLink onClick={onClose}>Back to Settings</TextLink>
        </div>
        <div className="ar-stack">
          <h1>What AI may do without you</h1>
          <p className="ar-muted">
            Set once for a project. The team reads it before every ticket, and the board itself stops what is marked so.
          </p>
        </div>
        {body()}
      </div>
    </dialog>,
    document.body,
  );
}
