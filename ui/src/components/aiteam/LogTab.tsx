/** AI Team › Log: what every AI did, newest first, in plain words (design/detail/log.md, `log.page`, `log.entry`). */
import { Fragment, useEffect, useRef, useState } from 'react';
import { useAiTeams } from '../../api/ai';
import {
  useLogCare,
  useLogCareActions,
  useLogEntry,
  useLogHead,
  useLogPages,
  type Broken,
  type LogCounts,
  type LogEntry,
  type LogFilters,
} from '../../api/aiLog';
import { useOnline } from '../../hooks/useOnline';
import { FocusButton } from './FocusButton';
import { LogCheck, LogGap } from './LogCheck';
import { shownFacts } from './logCareWords';
import { LogEntryCard, type Said } from './LogEntryCard';
import { LogKeep } from './LogKeep';
import { openRun } from './runLink';
import { ENDING_WORDS, WHAT, gap, sentenceOf } from './logWords';
import {
  DAYS,
  WHOLE_KEY,
  buildLogLink,
  dayValue,
  daysOf,
  rangeOf,
  rangeWords,
  readLogState,
  syncLogAddress,
  type Days,
} from './logAddress';
import { clockTime, dayName, LogFace, Skeleton } from './logParts';
import './aiLog.css';

interface Props {
  projectId: string;
  onOpenTicket: (ticketId: string) => void;
}

const NOT_HERE =
  'What an AI only read. What people changed on tickets by hand. Secrets are hidden before an entry is written.';

const OFFLINE = 'Not connected';
/** How many numbers above a wrong place "Show it" still lists. */
const ABOVE_SHOWN = 3;

const count = (n: number) => n.toLocaleString('en-US');

/** The button for what came meanwhile. One page is asked, so a full one says no number. */
function newWords(waiting: number): string {
  if (waiting === 1) return 'Show 1 new entry';
  return waiting >= 50 ? 'Show new entries' : `Show ${waiting} new entries`;
}

function countWords(c: LogCounts): string {
  const parts: [number, string][] = [
    [c.done, 'done'],
    [c.refused, 'refused'],
    [c.failed, 'failed'],
    [c.undone, 'undone'],
    [c.atWork, 'at work'],
  ];
  return parts
    .filter(([n]) => n > 0)
    .map(([n, word]) => `${count(n)} ${word}`)
    .join(', ');
}

function Pick({
  label,
  value,
  options,
  onPick,
  off,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onPick: (value: string) => void;
  off?: boolean;
}) {
  return (
    <select
      className="lg-field"
      aria-label={label}
      value={value}
      disabled={off}
      title={off ? OFFLINE : undefined}
      onChange={(e) => onPick(e.target.value)}
    >
      {options.map(([v, name]) => (
        <option key={v} value={v}>
          {name}
        </option>
      ))}
    </select>
  );
}

interface TicketProps {
  value: string;
  onSearch: (ticket: string) => void;
  off: boolean;
}

function TicketField({ value, onSearch, off }: TicketProps) {
  const [typed, setTyped] = useState(value);
  useEffect(() => setTyped(value), [value]);
  const change = (next: string) => {
    setTyped(next);
    if (next === '' || WHOLE_KEY.test(next)) onSearch(next);
  };
  return (
    <label className="lg-label lg-row">
      {'Ticket'}
      <input
        className="lg-field lg-key"
        placeholder="Type a key"
        value={typed}
        disabled={off}
        title={off ? OFFLINE : undefined}
        onChange={(e) => change(e.target.value.trim())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onSearch(typed);
        }}
      />
    </label>
  );
}

interface FilterProps {
  projectId: string;
  filters: LogFilters;
  onFilters: (filters: LogFilters) => void;
  counts: LogCounts | undefined;
  loading: boolean;
  off: boolean;
}

function DayField({ filters, onFilters, off }: Pick<FilterProps, 'filters' | 'onFilters' | 'off'>) {
  const [oneDay, setOneDay] = useState(false);
  const days: Days = oneDay ? 'one' : daysOf(filters);
  return (
    <>
      <Pick
        label="Which days"
        value={days}
        options={days === 'range' ? [...DAYS, ['range', rangeWords(filters)] as [Days, string]] : DAYS}
        off={off}
        onPick={(value) => {
          setOneDay(value === 'one');
          if (value !== 'one') onFilters({ ...filters, since: undefined, until: undefined, ...rangeOf(value as Days) });
        }}
      />
      {days === 'one' ? (
        <input
          type="date"
          className="lg-field"
          aria-label="Day"
          value={dayValue(filters.since)}
          onChange={(e) =>
            onFilters({ ...filters, since: undefined, until: undefined, ...rangeOf('one', e.target.value) })
          }
        />
      ) : null}
    </>
  );
}

function Filters({ projectId, filters, onFilters, counts, loading, off }: FilterProps) {
  const teams = useAiTeams(projectId, true);
  const who: [string, string][] = [
    ['', 'Everybody'],
    ['board-ai', 'Board AI'],
    ...(teams.data ?? []).map((t): [string, string] => [t.id, t.name]),
  ];
  const ended: [string, string][] = [['', 'Ended any way'], ...Object.entries(ENDING_WORDS)];
  const set = (patch: LogFilters) => onFilters({ ...filters, ...patch });
  const filtered = Object.values(filters).some(Boolean);
  return (
    <div className="lg-filters" data-testid="log-filters">
      <Pick
        off={off}
        label="Who"
        value={filters.member ?? ''}
        options={who}
        onPick={(v) => set({ member: v || undefined })}
      />
      <Pick
        off={off}
        label="What"
        value={filters.action ?? ''}
        options={WHAT}
        onPick={(v) => set({ action: v || undefined })}
      />
      <Pick
        label="How it ended"
        value={filters.result ?? ''}
        options={ended}
        off={off}
        onPick={(v) => set({ result: (v || undefined) as LogFilters['result'] })}
      />
      <DayField filters={filters} onFilters={onFilters} off={off} />
      <TicketField
        off={off}
        value={filters.ticket ?? ''}
        onSearch={(t) => set({ ticket: t.toUpperCase() || undefined })}
      />
      {filtered ? (
        <button type="button" className="lg-btn" aria-label="Clear the filters" onClick={() => onFilters({})}>
          Clear
        </button>
      ) : null}
      <p className="lg-count" data-testid="log-count">
        {counts ? (
          <>
            <b>{counts.total === 1 ? '1 entry' : `${count(counts.total)} entries`}</b>{' '}
            <span className="lg-muted">{countWords(counts)}</span>
          </>
        ) : (
          <b>{loading ? 'Loading' : 'No number'}</b>
        )}
      </p>
    </div>
  );
}

function Line({ entry, you, onOpen }: { entry: LogEntry; you: string; onOpen: () => void }) {
  const words = sentenceOf(entry, you);
  const { who, did, face } = words;
  return (
    <button
      type="button"
      id={`log-line-${entry.id}`}
      className="lg-line-btn"
      aria-expanded="false"
      onClick={onOpen}
      data-testid="log-line"
    >
      <span className="lg-time">{clockTime(entry.createdAt)}</span>
      <LogFace face={face} who={who} />
      <span className="lg-words">
        <b>{who}</b>
        {gap(words)}
        {did}
      </span>
      <span className="lg-end">{ENDING_WORDS[entry.ending]} ›</span>
    </button>
  );
}

function byDay(entries: LogEntry[]): [string, LogEntry[]][] {
  const days: [string, LogEntry[]][] = [];
  for (const entry of entries) {
    const name = dayName(entry.createdAt);
    const last = days[days.length - 1];
    if (last?.[0] === name) last[1].push(entry);
    else days.push([name, [entry]]);
  }
  return days;
}

function Empty({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  if (filtered) {
    return (
      <div>
        <h2 className="lg-h2">Nothing fits these filters</h2>
        <p>Take one filter away, or clear them all.</p>
        <button type="button" className="lg-btn" onClick={onClear}>
          Clear the filters
        </button>
      </div>
    );
  }
  return (
    <div>
      <h2 className="lg-h2">No AI has done anything yet</h2>
      <p>The first entry comes when a team starts, or when Board AI tidies.</p>
    </div>
  );
}

interface OlderProps {
  pages: ReturnType<typeof useLogPages>;
  filtered: boolean;
  off: boolean;
  /** Ask for the next page. */
  onOlder: () => void;
}

function Older({ pages, filtered, off, onOlder }: OlderProps) {
  if (pages.isFetchNextPageError) {
    return (
      <p className="lg-line lg-bad" role="alert">
        Couldn’t load older entries.{' '}
        <FocusButton className="lg-link" onClick={onOlder}>
          Try again
        </FocusButton>
      </p>
    );
  }
  if (!pages.hasNextPage) {
    return (
      <p className="lg-muted">
        {filtered ? 'These are all the entries that fit.' : 'This is the first entry of this project.'}
      </p>
    );
  }
  return (
    <button
      type="button"
      className="lg-btn"
      aria-disabled={off || pages.isFetchingNextPage}
      title={off ? OFFLINE : undefined}
      onClick={() => !off && !pages.isFetchingNextPage && onOlder()}
    >
      {pages.isFetchingNextPage ? 'Loading' : 'Show older'}
    </button>
  );
}

interface ElsewhereProps {
  projectId: string;
  id: string;
  render: (entry: LogEntry) => React.ReactNode;
}

/** The entry of the address when it is not on the loaded pages. */
function OpenElsewhere({ projectId, id, render }: ElsewhereProps) {
  const query = useLogEntry(id);
  const entry = query.data?.entry;
  // an address may name the entry of another project
  if (!entry || (entry.projectId && entry.projectId !== projectId)) return null;
  return <>{render(entry)}</>;
}

interface DaysProps {
  entries: LogEntry[];
  you: string;
  open: string | null;
  onOpen: (id: string) => void;
  card: (entry: LogEntry) => React.ReactNode;
  /** The number that is not there, and what stands in its place. */
  gapAt?: { seq: number; node: React.ReactNode };
}

/** The entries under the names of their days; the open one as its card. */
function DayList({ entries, you, open, onOpen, card, gapAt }: DaysProps) {
  // newest first: the gap stands above the first entry with a smaller number
  const below = gapAt && entries.find((e) => e.seq < gapAt.seq)?.id;
  const days = byDay(entries).map(([name, list]) => (
    <section key={name}>
      <h2 className="lg-h2">{name}</h2>
      <ul className="lg-lines">
        {list.map((entry) => (
          <Fragment key={entry.id}>
            {entry.id === below ? <li>{gapAt?.node}</li> : null}
            <li>
              {entry.id === open ? card(entry) : <Line entry={entry} you={you} onOpen={() => onOpen(entry.id)} />}
            </li>
          </Fragment>
        ))}
      </ul>
    </section>
  ));
  // with no entry before it on the list, the place of the gap stands on its own at the end
  return (
    <>
      {days}
      {gapAt && !below ? gapAt.node : null}
    </>
  );
}

interface Shows {
  projectId: string;
  found: Broken | null | undefined;
  /** The wrong entry of the address the tab was opened on. */
  start: number | undefined;
  setFilters: (filters: LogFilters) => void;
  setOpen: (id: string | null) => void;
}

/**
 * The wrong place "Show it" opened: the list goes to its day, and it stays so while the check still names it. One of
 * another project is shown on that project's log.
 */
function useShown({ projectId, found, start, setFilters, setOpen }: Shows) {
  const [seq, setSeq] = useState<number | null>(start ?? null);
  const showIt = (broken: Broken) => {
    const filters = broken.at ? rangeOf('one', dayValue(broken.at)) : {};
    if (broken.projectId && broken.projectId !== projectId) {
      const state = { filters, entry: broken.entryId, wrong: broken.seq };
      window.location.assign(buildLogLink(broken.projectId, state));
      return;
    }
    setFilters(filters);
    setOpen(broken.entryId);
    setSeq(broken.seq);
  };
  const closeShown = () => {
    setSeq(null);
    setFilters({});
    setOpen(null);
  };
  return { shown: found && found.seq === seq ? found : null, seq, setShown: setSeq, showIt, closeShown };
}

/** The right column: the check, how long texts are kept, and what the log does not hold. */
function Side(props: {
  projectId: string;
  care: ReturnType<typeof useLogCare>;
  /** The log itself is on the screen: only then does the check say on its own that it could not be loaded. */
  logShown: boolean;
  offline: boolean;
  empty: boolean;
  shown: boolean;
  onShow: (broken: Broken) => void;
}) {
  const { projectId, care, offline, empty } = props;
  const actions = useLogCareActions(projectId);
  // nothing to keep or to empty while the log has no entry
  const keeps = care.data && !(empty && care.data.keep.days === null);
  return (
    <aside className="lg-side">
      {care.data ? (
        <LogCheck
          care={care.data}
          empty={empty}
          offline={offline}
          shown={props.shown}
          onShow={props.onShow}
          onCheck={actions.check}
        />
      ) : null}
      {care.isError && !care.data && props.logShown ? (
        <p className="lg-line lg-bad" role="alert">
          Couldn’t load the check of the log.{' '}
          <button type="button" className="lg-link" onClick={() => void care.refetch()}>
            Try again
          </button>
        </p>
      ) : null}
      {keeps ? <LogKeep care={care.data} offline={offline} actions={actions} /> : null}
      <section className="lg-care">
        <h2 className="lg-h2">What is not here</h2>
        <p>{NOT_HERE}</p>
      </section>
    </aside>
  );
}

/** How many of `latest` came after the newest of the first page shown; none before there is one. */
function waitingFor(first: { entries: LogEntry[] } | undefined, latest: LogEntry[] = []): number {
  if (!first) return 0;
  const top = first.entries[0]?.seq ?? 0;
  return latest.filter((e) => e.seq > top).length;
}

interface NoticesProps {
  online: boolean;
  /** When the list was last read. */
  at: number;
  /** The entries that came meanwhile. */
  waiting: number;
  onReload: () => void;
}

/** What stands over the list: that the board is not connected, and that there are new entries. */
function Notices({ online, at, waiting, onReload }: Readonly<NoticesProps>) {
  const since = at ? `, at ${clockTime(new Date(at).toISOString())}` : '';
  return (
    <>
      {!online ? (
        <output className="lg-line lg-warn">Not connected. This is what the board last said{since}.</output>
      ) : null}
      {waiting > 0 ? (
        <div className="lg-waiting">
          <button
            type="button"
            className="lg-btn"
            aria-disabled={!online}
            title={online ? undefined : OFFLINE}
            onClick={() => online && onReload()}
          >
            {newWords(waiting)}
          </button>
        </div>
      ) : null}
    </>
  );
}

/** The list while it is read, and when it could not be. */
function Loading({ pages, onRetry }: Readonly<{ pages: ReturnType<typeof useLogPages>; onRetry: () => void }>) {
  return (
    <>
      {pages.isLoading ? (
        <div aria-busy="true">
          <p className="lg-muted">Loading</p>
          <Skeleton />
        </div>
      ) : null}
      {pages.isError && !pages.data ? (
        <p className="lg-line lg-bad" role="alert">
          Couldn’t load the log.{' '}
          <FocusButton
            className="lg-link"
            onClick={() => {
              void pages.refetch();
              onRetry();
            }}
          >
            Try again
          </FocusButton>
        </p>
      ) : null}
    </>
  );
}

/** `id` when the entries loaded do not hold it, `null` while none are loaded. */
function notAmong(id: string | null, loaded: LogEntry[] | undefined): string | null {
  if (!id || !loaded || loaded.some((e) => e.id === id)) return null;
  return id;
}

/** What the tab showed when a run was opened from it, so that coming back finds it again. */
const leftForARun = new Map<string, ReturnType<typeof readLogState>>();

/** The tab: filters, the days, their entries and what the log does not hold. */
export function LogTab({ projectId, onOpenTicket }: Props) {
  const [start] = useState(() => leftForARun.get(projectId) ?? readLogState(window.location.search));
  useEffect(() => {
    leftForARun.delete(projectId);
  }, [projectId]);
  const [filters, setFilters] = useState<LogFilters>(start.filters);
  const [open, setOpen] = useState<string | null>(start.entry);
  useEffect(() => () => syncLogAddress(projectId, null), [projectId]);
  const online = useOnline();
  const care = useLogCare(projectId);
  const found = care.data?.broken;
  const { shown, seq, setShown, showIt, closeShown } = useShown({
    projectId,
    found,
    start: start.wrong,
    setFilters,
    setOpen,
  });
  // the wrong place stands near the top, also on a day with more entries than a page holds
  const anchor = shown ? shown.seq + ABOVE_SHOWN + 1 : undefined;
  const pages = useLogPages(projectId, filters, anchor);
  const head = useLogHead(projectId, filters);
  useEffect(
    () => syncLogAddress(projectId, { filters, entry: open, wrong: seq ?? undefined }),
    [projectId, filters, open, seq],
  );
  // how a line ended follows the newest answer; nothing on the screen moves for it
  const ends = new Map(head.data?.entries.map((e) => [e.id, e.ending]));
  const entries = (pages.data?.pages.flatMap((p) => p.entries) ?? []).map((e) => ({
    ...e,
    ending: ends.get(e.id) ?? e.ending,
  }));
  const you = pages.data?.pages[0]?.you ?? '';
  // a list that starts further down has newer entries by its nature, not because they just came
  const waiting = anchor ? 0 : waitingFor(pages.data?.pages[0], head.data?.entries);
  const counts = head.data?.counts ?? pages.data?.pages[0]?.counts;
  const filtered = Object.values(filters).some(Boolean);
  const [said, setSaid] = useState<Record<string, Said>>({});
  // an entry asked for by its address may be older than the pages loaded
  const elsewhere = notAmong(open, pages.data && entries);
  const reload = () => {
    void pages.refetch();
    void head.refetch();
  };
  // a closed entry gives the focus back to its line
  const closed = useRef<string | null>(null);
  useEffect(() => {
    if (open || !closed.current) return;
    document.getElementById(`log-line-${closed.current}`)?.focus({ preventScroll: true });
    closed.current = null;
  }, [open]);
  // older entries: the focus goes to the first one that came in
  const main = useRef<HTMLDivElement>(null);
  const [from, setFrom] = useState<number | null>(null);
  useEffect(() => {
    if (from === null || entries.length <= from) return;
    main.current?.querySelectorAll<HTMLElement>('.lg-lines > li button')[from]?.focus();
    setFrom(null);
  }, [from, entries.length]);
  const older = () => {
    setFrom(entries.length);
    void pages.fetchNextPage();
  };
  const gapAt =
    shown?.fault === 'missing' && pages.data
      ? { seq: shown.seq, node: <LogGap broken={shown} onClose={closeShown} /> }
      : undefined;
  const card = (entry: LogEntry) => (
    <LogEntryCard
      entry={entry}
      you={you}
      offline={!online}
      said={said[entry.id]}
      onSaid={(answer) => setSaid((before) => ({ ...before, [entry.id]: answer }))}
      wrong={entry.id === shown?.entryId ? shownFacts(shown) : undefined}
      onClose={() => {
        if (entry.id === shown?.entryId) return closeShown();
        closed.current = entry.id;
        setOpen(null);
      }}
      onOpenTicket={onOpenTicket}
      onOpenRun={(runId) => {
        leftForARun.set(projectId, { filters, entry: entry.id });
        openRun(runId);
      }}
      onChanged={reload}
    />
  );
  return (
    <div className="lg" data-testid="at-log">
      <Filters
        projectId={projectId}
        filters={filters}
        onFilters={(next) => {
          setFilters(next);
          setOpen(null);
          setShown(null);
        }}
        counts={counts}
        loading={pages.isLoading}
        off={!online}
      />
      <div className="lg-cols">
        <div className="lg-main" ref={main}>
          <Notices online={online} at={pages.dataUpdatedAt} waiting={waiting} onReload={reload} />
          {elsewhere ? <OpenElsewhere projectId={projectId} id={elsewhere} render={card} /> : null}
          <Loading pages={pages} onRetry={() => void care.refetch()} />
          {pages.data && entries.length === 0 ? <Empty filtered={filtered} onClear={() => setFilters({})} /> : null}
          <DayList entries={entries} you={you} open={open} onOpen={setOpen} card={card} gapAt={gapAt} />
          {entries.length > 0 ? <Older pages={pages} filtered={filtered} off={!online} onOlder={older} /> : null}
        </div>
        <Side
          projectId={projectId}
          care={care}
          logShown={!!pages.data}
          offline={!online}
          empty={!filtered && counts?.total === 0}
          shown={!!shown}
          onShow={showIt}
        />
      </div>
    </div>
  );
}
