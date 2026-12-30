/** An entry that is open in its place: why, what changed, for whom, the run, what was around it, and Undo. */
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLogEntry, type LogEntry, type OneEntry } from '../../api/aiLog';
import { assistApi } from '../../api/assist';
import { extractError } from '../../api/extractError';
import { FocusButton } from './FocusButton';
import { openRun } from './runLink';
import { ENDING_WORDS, changeOf, fieldWords, sentenceOf } from './logWords';
import { clockTime, dayName, LogFace, Skeleton } from './logParts';

const RIGHT = 'You can read this project, not change it.';
/** What the server answers when an Undo would stop a team and the person was not asked. */
const ASK_FIRST = 'A team is at work.';
const ARROWS: Record<string, string> = {
  priority: 'Priority',
  due_date: 'Due',
  status: 'Status',
  assignee: 'Given to',
};

interface Props {
  entry: LogEntry;
  you: string;
  offline: boolean;
  onClose: () => void;
  onOpenTicket: (ticketId: string) => void;
  /** After an Undo, so that the list shows how the entry ended. */
  onChanged: () => void;
}

type Fact = [string, React.ReactNode];

/** The fields of a change: old → new for a short one, "written" for a text. */
function changedFacts(entry: LogEntry): Fact[] {
  const change = changeOf(entry);
  const field = typeof change.field === 'string' ? change.field : '';
  if (ARROWS[field]) {
    const old = fieldWords(entry.detail.oldName ?? change.old);
    const next = fieldWords(entry.detail.newName ?? change.new);
    return [['What changed', `${ARROWS[field]}: ${old} → ${next}`]];
  }
  if (typeof change.tag === 'string') return [['What changed', `Tags: added ${change.tag}`]];
  if (typeof change.comment === 'string') return [['What changed', 'A comment was written.']];
  if (Array.isArray(change.criteria)) return [['What changed', 'The criteria were written.']];
  const { from, to, fields, what } = entry.detail as Record<string, unknown>;
  if (Array.isArray(fields)) return [['What changed', fields.map(fieldWords).join(', ')]];
  if (from !== undefined && to !== undefined) return [['What changed', `${fieldWords(from)} → ${fieldWords(to)}`]];
  if (typeof what === 'string') return [['What changed', what]];
  return [];
}

function whoDecided(entry: LogEntry, you: string): string | null {
  if (!entry.action.startsWith('board_ai_')) return null;
  if (entry.result === 'done') return 'By itself. You allow this kind of change in Settings.';
  if (!entry.onBehalfOf) return null;
  return `${entry.onBehalfOf === you ? 'You' : entry.onBehalfOf}, at ${clockTime(entry.createdAt)}.`;
}

function howMade(entry: LogEntry): string | null {
  if (entry.detail.by === 'ai') return 'AI found it, and the board checked it.';
  return entry.detail.by ? 'The board counted it, without AI.' : null;
}

const words = (value: unknown) => (typeof value === 'string' && value ? value : null);

/** The text of an entry that could look like something to press. */
function looksLikeMarkup(entry: LogEntry): boolean {
  return /<|https?:\/\//.test(JSON.stringify(entry.detail));
}

/** Only the lines the entry has something for. */
function present(facts: [string, string | null][]): Fact[] {
  return facts.filter((f): f is [string, string] => f[1] !== null);
}

function saidFacts(entry: LogEntry): Fact[] {
  const d = entry.detail;
  return present([
    ['Why', words(d.reason)],
    ['Question', words(d.question)],
    ['Answer', words(d.answer)],
  ]);
}

function decidedFacts(entry: LogEntry, you: string): Fact[] {
  return present([
    ['Who decided', whoDecided(entry, you)],
    ['How', howMade(entry)],
    ['For', entry.onBehalfOf ? `${entry.onBehalfOf === you ? 'You' : entry.onBehalfOf}.` : null],
  ]);
}

function ticketsOf(entry: LogEntry): string[] {
  const link = changeOf(entry).link as { ticketId?: string } | undefined;
  return [entry.target, link?.ticketId].filter((id): id is string => !!id && /^[A-Z][A-Z0-9]*-\d+$/.test(id));
}

function factsOf(entry: LogEntry, you: string, onOpenTicket: (id: string) => void): Fact[] {
  const facts: Fact[] = [...saidFacts(entry), ...changedFacts(entry), ...decidedFacts(entry, you)];
  if (entry.runId) {
    const run = entry.runId;
    facts.push([
      'Run',
      <button key="run" type="button" className="lg-link" onClick={() => openRun(run)}>
        Open the run
      </button>,
    ]);
  }
  const tickets = ticketsOf(entry);
  if (tickets.length) {
    facts.push([
      'Ticket',
      tickets.map((id) => (
        <button key={id} type="button" className="lg-link" onClick={() => onOpenTicket(id)}>
          {id}
        </button>
      )),
    ]);
  }
  if (entry.redactions > 0) {
    const secrets = entry.redactions === 1 ? '1 secret' : `${entry.redactions} secrets`;
    facts.push(['Hidden', `${secrets} hidden before this was written.`]);
  }
  if (looksLikeMarkup(entry)) facts.push(['Shown as', 'Text only. Nothing in an entry can be clicked or run.']);
  return facts;
}

function Facts({ list }: { list: Fact[] }) {
  return (
    <dl className="lg-facts">
      {list.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What the server answered to an Undo that was not made. */
function refusal(err: unknown): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } }).response?.data?.detail;
  if (detail && typeof detail === 'object') {
    const { reason, by } = detail as { reason?: string; by?: string };
    if (reason === 'changed') return `Changed by ${by ?? 'somebody'} since. Nothing was changed.`;
    if (reason === 'already') return 'Already undone. Nothing was changed.';
  }
  return 'Couldn’t undo this. Nothing was changed.';
}

function useUndo(actionId: string | undefined, entryId: string, onChanged: () => void) {
  const qc = useQueryClient();
  const [ask, setAsk] = useState(false);
  const [line, setLine] = useState<{ text: string; bad: boolean } | null>(null);
  const run = useMutation({
    mutationFn: (confirmed: boolean) => assistApi.boardUndo(actionId ?? '', confirmed),
    onSuccess: () => {
      setLine({ text: 'Put back. Board AI leaves this kind of change on the ticket alone for 30 days.', bad: false });
      void qc.invalidateQueries({ queryKey: ['ailog', 'entry', entryId] });
      onChanged();
    },
    onError: (err) => {
      if (extractError(err).startsWith(ASK_FIRST)) return setAsk(true);
      setLine({ text: refusal(err), bad: true });
      void qc.invalidateQueries({ queryKey: ['ailog', 'entry', entryId] });
    },
  });
  return { ask, setAsk, line, run };
}

function AroundIt({ entry, around, you }: { entry: LogEntry; around: LogEntry[]; you: string }) {
  if (!around.length) return null;
  const all = [...around, entry].sort((a, b) => a.seq - b.seq);
  return (
    <div>
      <h4 className="lg-label">Around it</h4>
      <ul className="lg-around">
        {all.map((e) => {
          const { who, did } = sentenceOf(e, you);
          const otherDay = dayName(e.createdAt) !== dayName(entry.createdAt);
          return (
            <li key={e.id} aria-current={e.id === entry.id ? 'true' : undefined}>
              <span className="lg-time">{clockTime(e.createdAt)}</span>
              <span>
                {otherDay ? `${dayName(e.createdAt)}, ` : ''}
                {who} {did}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Answer({ text, bad }: { text: string; bad: boolean }) {
  if (bad) {
    return (
      <p className="lg-line" role="alert">
        {text}
      </p>
    );
  }
  return <output className="lg-line">{text}</output>;
}

/** The open entry, in the place of its line. */
export function LogEntryCard({ entry, you, offline, onClose, onOpenTicket, onChanged }: Props) {
  const query = useLogEntry(entry.id);
  const full: OneEntry = query.data?.entry ?? entry;
  const { ask, setAsk, line, run } = useUndo(full.actionId, entry.id, onChanged);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    const card = ref.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    card?.addEventListener('keydown', onKey);
    return () => card?.removeEventListener('keydown', onKey);
  }, [onClose]);
  const { who, did, face } = sentenceOf(full, you);
  const undoable = full.actionId && full.undoWhy !== 'already_undone';
  const undoRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // once the answer is there the focus goes to "Undo" when it can be pressed, else to "Close"
  const loaded = query.isSuccess;
  const canUndo = !!full.canUndo;
  useEffect(() => {
    if (!loaded) return;
    (canUndo ? undoRef : closeRef).current?.focus({ preventScroll: true });
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const blocked = !full.canUndo || run.isPending || offline;
  let why: string | undefined;
  if (full.undoWhy === 'no_right') why = RIGHT;
  else if (offline) why = 'Not connected';
  return (
    <section className="lg-card" ref={ref} tabIndex={-1} aria-label={`${who} ${did}`} data-testid="log-entry">
      <div className="lg-card-head">
        <span className="lg-time">{clockTime(full.createdAt)}</span>
        <LogFace face={face} who={who} />
        <h3 className="lg-h3">
          {who} {did}
        </h3>
        <span className="lg-row">
          {undoable ? (
            <button
              ref={undoRef}
              type="button"
              className="lg-btn"
              aria-disabled={blocked}
              title={why}
              onClick={() => !blocked && run.mutate(false)}
            >
              {run.isPending ? 'Undoing' : 'Undo'}
            </button>
          ) : null}
          <button ref={closeRef} type="button" className="lg-btn" onClick={onClose}>
            Close
          </button>
        </span>
      </div>
      <p className="lg-ended">{ENDING_WORDS[full.ending]}</p>
      <Facts list={factsOf(full, you, onOpenTicket)} />
      {full.undoWhy === 'no_right' ? <p className="lg-line">{RIGHT}</p> : null}
      {line ? <Answer {...line} /> : null}
      {ask ? (
        <fieldset className="lg-ask">
          <legend>Undo, and stop the team?</legend>
          <p>The team is at work on {full.target}. What it wrote so far stays in its branch.</p>
          <span className="lg-row">
            <button type="button" className="lg-btn" onClick={() => setAsk(false)}>
              Not now
            </button>
            <button
              type="button"
              className="lg-btn lg-primary"
              onClick={() => {
                setAsk(false);
                run.mutate(true);
              }}
            >
              Stop the team
            </button>
          </span>
        </fieldset>
      ) : null}
      {query.isLoading ? (
        <div aria-busy="true">
          <p className="lg-muted">Loading what was around it…</p>
          <Skeleton />
        </div>
      ) : null}
      {query.isError ? (
        <div>
          <p className="lg-line" role="alert">
            Couldn’t load what was around it.
          </p>
          <FocusButton className="lg-btn" onClick={() => void query.refetch()}>
            Try again
          </FocusButton>
        </div>
      ) : null}
      <AroundIt entry={full} around={query.data?.around ?? []} you={you} />
    </section>
  );
}
