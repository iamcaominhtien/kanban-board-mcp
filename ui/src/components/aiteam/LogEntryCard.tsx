/** An entry that is open in its place: why, what changed, for whom, the run, what was around it, and Undo. */
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLogEntry, type LogEntry, type OneEntry } from '../../api/aiLog';
import { assistApi } from '../../api/assist';
import { extractError } from '../../api/extractError';
import { personName } from '../assist/suggestionText';
import { keptText, type Taken } from '../assist/useSuggestionAnswers';
import { FocusButton } from './FocusButton';
import { changeOf, fieldWords, gap, sentenceOf } from './logWords';
import { clockTime, dayMonth, dayName, LogFace, Skeleton } from './logParts';

const PUT_BACK = 'Put back. Board AI leaves this kind of change on the ticket alone for 30 days.';
const RIGHT = 'You can read this project, not change it.';
/** The kinds Board AI may carry out by itself, as "You allow …" names them. */
const ALLOWED: Record<string, string> = {
  board_ai_tag: 'tags',
  board_ai_link: 'links',
  board_ai_comment: 'comments',
  board_ai_priority: 'changes of priority',
  board_ai_restart: 'stopping a team that does not answer',
};
/** What the server answers when an Undo would stop a team and the person was not asked. */
const ASK_FIRST = 'A team is at work.';
const ARROWS: Record<string, string> = {
  priority: 'Priority',
  due_date: 'Due',
  status: 'Status',
  assignee: 'Given to',
  start_date: 'Starts',
  tags: 'Tags',
};

interface Props {
  entry: LogEntry;
  you: string;
  offline: boolean;
  /** What the last Undo came to; the list keeps it, so that it outlasts the card. */
  said?: Said;
  onSaid: (said: Said) => void;
  onClose: () => void;
  onOpenTicket: (ticketId: string) => void;
  onOpenRun: (runId: string) => void;
  /** After an Undo, so that the list shows how the entry ended. */
  onChanged: () => void;
  /** What the check found wrong with this entry; it stands in place of what the entry says. */
  wrong?: [string, string][];
}

type Fact = [string, React.ReactNode];

/** The old and the new value of a short field. */
function Change({ field, old, next }: { field: string; old: string; next: string }) {
  return (
    <span className="lg-change">
      {field}: <span className="lg-old">{old}</span> → <span className="lg-new">{next}</span>
    </span>
  );
}

/** An AI from outside: each short field it changed as old → new, then the names of the other fields. */
function outsideChanges(changes: { field: string; old: unknown; new: unknown }[], fields: unknown[]): React.ReactNode {
  const shown = new Set<unknown>(changes.map((c) => c.field));
  const others = fields.filter((f) => !shown.has(f));
  return (
    <span key="changes" className="lg-changes">
      {changes.map((c) => (
        <Change
          key={c.field}
          field={ARROWS[c.field] ?? fieldWords(c.field)}
          old={fieldWords(c.old)}
          next={fieldWords(c.new)}
        />
      ))}
      {others.length > 0 ? <span>{others.map(fieldWords).join(', ')}</span> : null}
    </span>
  );
}

/** The fields of a change: old → new for a short one, "written" for a text. */
function changedFacts(entry: LogEntry): Fact[] {
  const change = changeOf(entry);
  const field = typeof change.field === 'string' ? change.field : '';
  if (ARROWS[field]) {
    const old = fieldWords(entry.detail.oldName ?? change.old);
    const next = fieldWords(entry.detail.newName ?? change.new);
    return [['What changed', <Change key="change" field={ARROWS[field]} old={old} next={next} />]];
  }
  const link = change.link as { ticketId?: string } | undefined;
  if (link?.ticketId) return [['What changed', <Change key="change" field="Links" old="None" next={link.ticketId} />]];
  if (typeof change.duplicateOf === 'string')
    return [['What changed', `Closed as a duplicate of ${change.duplicateOf}`]];
  if (typeof change.tag === 'string') return [['What changed', `Tags: added ${change.tag}`]];
  if (typeof change.comment === 'string') return [['What changed', 'A comment was written.']];
  if (Array.isArray(change.criteria)) return [['What changed', 'The criteria were written.']];
  const { from, to, fields, changes, what } = entry.detail as Record<string, unknown>;
  if (Array.isArray(changes) && Array.isArray(fields)) return [['What changed', outsideChanges(changes, fields)]];
  if (Array.isArray(fields)) return [['What changed', fields.map(fieldWords).join(', ')]];
  if (from !== undefined && to !== undefined) return [['What changed', `${fieldWords(from)} → ${fieldWords(to)}`]];
  if (typeof what === 'string') return [['What changed', what]];
  return [];
}

function whoDecided(entry: LogEntry, you: string): string | null {
  if (!entry.action.startsWith('board_ai_')) return null;
  if (entry.result === 'done') {
    const kind = ALLOWED[entry.action] ?? 'this kind of change';
    return `By itself. You allow ${kind} in the settings of Board AI.`;
  }
  if (!entry.onBehalfOf) return null;
  return `${entry.onBehalfOf === you ? 'You' : entry.onBehalfOf}, at ${clockTime(entry.createdAt)}.`;
}

function howMade(entry: LogEntry): string | null {
  // on a run, `by` is who stopped or restarted it
  if (!entry.action.startsWith('board_ai_')) return null;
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
    // a check-in of Board AI keeps the team's words with its change
    ['Answer', words(d.answer) ?? words(changeOf(entry).answer)],
  ]);
}

/** For whom: not on a change of Board AI, where "Who decided" says it. */
function forWhom(entry: LogEntry, you: string): string | null {
  if (entry.action.startsWith('board_ai_') || !entry.onBehalfOf) return null;
  const name = entry.onBehalfOf === 'board' ? 'The board' : personName(entry.onBehalfOf, you);
  if (entry.action !== 'run_queued') return `${name}.`;
  return `${name}. ${name} started it at ${clockTime(entry.createdAt)}.`;
}

function decidedFacts(entry: LogEntry, you: string): Fact[] {
  return present([
    ['Who decided', whoDecided(entry, you)],
    ['How', howMade(entry)],
    ['For', forWhom(entry, you)],
  ]);
}

function ticketsOf(entry: LogEntry): string[] {
  const link = changeOf(entry).link as { ticketId?: string } | undefined;
  const { duplicateOf } = changeOf(entry);
  return [entry.target, link?.ticketId, duplicateOf].filter(
    (id): id is string => typeof id === 'string' && /^[A-Z][A-Z0-9]*-\d+$/.test(id),
  );
}

interface Openers {
  onOpenTicket: (ticketId: string) => void;
  onOpenRun: (runId: string) => void;
}

/** What stands in place of the text of an entry the nightly job emptied. */
function emptiedFacts(entry: LogEntry, since: string, you: string): Fact[] {
  const who = entry.emptiedBy ? personName(entry.emptiedBy, you) : 'An admin';
  const chose = entry.emptiedDays ? ` ${who} chose ${entry.emptiedDays} days.` : '';
  return [
    ['Text', `Emptied on ${dayMonth(since)}.${chose}`],
    ['What stays', 'Who, what, when and how it ended.'],
  ];
}

function factsOf(entry: OneEntry, you: string, { onOpenTicket, onOpenRun }: Openers): Fact[] {
  if (entry.emptiedAt) return emptiedFacts(entry, entry.emptiedAt, you);
  const facts: Fact[] = [...saidFacts(entry), ...changedFacts(entry), ...decidedFacts(entry, you)];
  if (entry.runId) {
    const run = entry.runId;
    facts.push([
      'Run',
      <button key="run" type="button" className="lg-link" onClick={() => onOpenRun(run)}>
        Open the run
      </button>,
    ]);
  }
  if (entry.memberGone) facts.push(['Who', 'This member is not in the project any more. The name stays here.']);
  const gone = entry.ticketGone ? entry.target : null;
  if (gone) facts.push(['Ticket', `${gone} is not there any more. Its key stays here.`]);
  const tickets = ticketsOf(entry).filter((id) => id !== gone);
  if (tickets.length) {
    facts.push([
      gone ? 'Other ticket' : 'Ticket',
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

/** The names and values of an open entry. */
export function Facts({ list }: { list: Fact[] }) {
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

/** What the last Undo of an entry came to. */
export interface Said {
  text: string;
  bad: boolean;
  /** The change stays: Undo is not offered again. */
  kept?: boolean;
}

/** What the server answered to an Undo that was not made. */
function refusal(err: unknown): Said {
  const response = (err as { response?: { status?: number; data?: { detail?: unknown } } }).response;
  const detail = response?.data?.detail;
  if (detail && typeof detail === 'object' && (detail as Taken).reason) {
    return { text: keptText(detail as Taken), bad: true, kept: true };
  }
  const status = response?.status ?? 0;
  if (status >= 400 && status < 500) {
    const why = extractError(err).replace(/\.$/, '');
    return { text: `The board says no: ${why}. Nothing was changed.`, bad: true };
  }
  return { text: 'Couldn’t undo this. Nothing was changed.', bad: true };
}

function useUndo(actionId: string | undefined, entryId: string, onSaid: (said: Said) => void, onChanged: () => void) {
  const qc = useQueryClient();
  const [ask, setAsk] = useState(false);
  const run = useMutation({
    mutationFn: (confirmed: boolean) => assistApi.boardUndo(actionId ?? '', confirmed),
    onSuccess: () => {
      onSaid({ text: PUT_BACK, bad: false });
      void qc.invalidateQueries({ queryKey: ['ailog', 'entry', entryId] });
      onChanged();
    },
    onError: (err) => {
      if (extractError(err).startsWith(ASK_FIRST)) return setAsk(true);
      onSaid(refusal(err));
      void qc.invalidateQueries({ queryKey: ['ailog', 'entry', entryId] });
    },
  });
  return { ask, setAsk, run };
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
      <p className="lg-line lg-bad" role="alert">
        {text}
      </p>
    );
  }
  return <output className="lg-line">{text}</output>;
}

/**
 * Scrolls the list that holds the card, and nothing around it: `scrollIntoView` would also move the page, and put the
 * heading and the tabs under the top bar.
 */
function bringIntoList(card: HTMLElement) {
  let list = card.parentElement;
  while (list && !/auto|scroll/.test(getComputedStyle(list).overflowY)) list = list.parentElement;
  if (!list) return;
  const [at, frame] = [card.getBoundingClientRect(), list.getBoundingClientRect()];
  if (at.top < frame.top || at.bottom > frame.bottom) list.scrollTop += at.top - frame.top - 8;
}

/** The open entry, in the place of its line. */
export function LogEntryCard(props: Props) {
  const { entry, you, offline, said, onSaid, onClose, onOpenTicket, onOpenRun, onChanged, wrong } = props;
  const query = useLogEntry(entry.id);
  const full: OneEntry = query.data?.entry ?? entry;
  const { ask, setAsk, run } = useUndo(full.actionId, entry.id, onSaid, onChanged);
  const ref = useRef<HTMLElement>(null);
  // an entry opened by its address may lie far down the list; one already in view does not move
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    if (ref.current) bringIntoList(ref.current);
  }, []);
  useEffect(() => {
    const card = ref.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    card?.addEventListener('keydown', onKey);
    return () => card?.removeEventListener('keydown', onKey);
  }, [onClose]);
  const words = sentenceOf(full, you);
  const { who, did, face } = words;
  // a change on a ticket that is gone cannot be put back
  const undoable = !wrong && full.actionId && full.undoWhy !== 'already_undone' && !full.ticketGone && !said?.kept;
  // said again when the entry is opened later or somebody else put it back; it wins over an Undo that seemed to fail
  const putBack = full.undoWhy === 'already_undone' && !said?.kept && (!said || said.bad);
  const answer = putBack ? { text: 'Put back.', bad: false } : said;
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
          {who}
          {gap(words)}
          {did}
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
      {full.undoWhy === 'no_right' ? <p className="lg-line">{RIGHT}</p> : null}
      {answer ? <Answer text={answer.text} bad={answer.bad} /> : null}
      <Facts list={wrong ?? factsOf(full, you, { onOpenTicket, onOpenRun })} />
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
      {query.isLoading && !wrong ? (
        <div aria-busy="true">
          <p className="lg-muted">Loading what was around it…</p>
          <Skeleton />
        </div>
      ) : null}
      {query.isError ? (
        <div>
          <p className="lg-line lg-bad" role="alert">
            Couldn’t load what was around it.
          </p>
          <FocusButton className="lg-btn" onClick={() => void query.refetch()}>
            Try again
          </FocusButton>
        </div>
      ) : null}
      {wrong ? null : <AroundIt entry={full} around={query.data?.around ?? []} you={you} />}
    </section>
  );
}
