/**
 * What Board AI did and what it asks, in the panel Board health (design/detail: desk.panel.* and suggestion.panel.*):
 * the card of what needs a yes, the card of what was done, one suggestion opened, and the question before a team
 * starts or stops.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { onlineManager } from '@tanstack/react-query';
import { currentActor } from '../notifications/notificationUi';
import { AiAvatar } from '../ai/aiUi';
import { LineIcon } from '../ui/LineIcon';
import { useTicket } from '../../api/tickets';
import { useMembers } from '../../api/members';
import { useAssist } from './AssistContext';
import type { BoardAction, BoardActionKind, BoardActions } from '../../types/assist';
import { clockText, dayText } from './roundText';
import {
  afterNo,
  afterUndo,
  afterYes,
  alwaysAsks,
  alwaysMeans,
  changedSince,
  changes,
  comesFrom,
  lastSeen,
  ofCheckIn,
  doneText,
  doneWhy,
  fromNowOn,
  goneWords,
  mayAlways,
  noMeans,
  notAgain,
  personName,
  question,
  reasonText,
  standsNow,
  startsTeam,
  stopsWork,
  teamName,
  undoneRow,
  undoneWords,
  whoGets,
  yesMeans,
  yesText,
} from './suggestionText';
import { changeSentence } from './boardActivity';
import { Line, Skeleton } from './deskParts';
import { move, useLeaving } from './motion';
import { useListFocus } from './useListFocus';
import type { Asking, Doing, Problem, SuggestionAnswers } from './useSuggestionAnswers';

/** How many suggestions show before "Show all". */
const SHOWN = 5;

/** How long a line about an answer, or about a change somebody else made, stands. */
const LINE_MS = 10_000;

/** Calls `end` once `key` has stood for {@link LINE_MS}; nothing while there is no key. */
function useLineEnds(key: string | undefined, end: () => void) {
  const latest = useRef(end);
  latest.current = end;
  useEffect(() => {
    if (!key) return;
    const timer = setTimeout(() => latest.current(), LINE_MS);
    return () => clearTimeout(timer);
  }, [key]);
}

export const READ_ONLY = 'You can read this project, not change it. A member who can change it answers here.';

/** Why a paused project takes no Yes that would start a team. */
const NO_TEAM = 'This project is paused, so no team can start';

/** What the button says of itself when it takes no press. */
function whyNot(online: boolean, noTeam: boolean): string | undefined {
  if (noTeam) return NO_TEAM;
  return online ? undefined : 'Not connected';
}

const LEARNED: Partial<Record<BoardActionKind, string>> = {
  tag: 'Three tags were undone in 14 days, so from now on I ask before I add one.',
  link: 'Three links were undone in 14 days, so from now on I ask before I link two.',
  comment: 'Three comments were undone in 14 days, so from now on I ask before I comment.',
  priority: 'Three priorities were undone in 14 days, so from now on I ask before I change one.',
};

const subscribeOnline = (told: () => void) => onlineManager.subscribe(told);
/** Whether requests can be made, as the query client sees it. */
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => onlineManager.isOnline());

/** That what shows is from before the connection was lost; nothing while connected. */
function Offline({ since }: { since: number }) {
  if (useOnline()) return null;
  return (
    <p className="bh-small-text bh-name">
      Not connected. This is what the board last said, at {clockText(new Date(since))}.
    </p>
  );
}

/** What the button of one answer says: that it works on it, that it can be tried again, or what it does. */
function buttonWord(doing: Doing, word: string, busy?: Doing, problem?: Problem, working = 'Wait a moment'): string {
  if (busy === doing) return working;
  return problem?.retry === doing ? 'Try again' : word;
}

/** The suggestions that wait, with those somebody else answered while this panel showed them. */
export function waiting(data: BoardActions | undefined, answers: SuggestionAnswers): BoardAction[] {
  const items = data?.items ?? [];
  const open = items.filter((i) => i.state === 'suggested');
  const gone = Object.values(answers.problems).flatMap((p) =>
    p.still && !open.some((i) => i.id === p.still?.id) ? [p.still] : [],
  );
  return [...open, ...gone];
}

/** `rows` with each one in the place it had before, and what is new at the end: nothing that is read moves. */
export function kept<T extends { id: string }>(rows: T[], before: string[]): T[] {
  const at = (row: T) => (before.includes(row.id) ? before.indexOf(row.id) : before.length);
  return [...rows].sort((a, b) => at(a) - at(b));
}

/** When a row was undone, decided or made: what "since your last visit" goes by. */
const movedAt = (row: BoardAction) => row.undoneAt ?? row.decidedAt ?? row.createdAt;

/** What was done: since `since`, the newest first, or without it what the last full round and the person did. */
function doneLately(data: BoardActions | undefined, since: string | undefined): BoardAction[] {
  const rows = (data?.items ?? []).filter((i) => i.state === 'done' || i.state === 'undone');
  if (!since) return rows.filter((i) => i.recent).reverse();
  const start = Date.parse(since);
  return rows
    .filter((i) => Date.parse(movedAt(i)) >= start)
    .sort((a, b) => Date.parse(movedAt(b)) - Date.parse(movedAt(a)));
}

function Key({ id, onLeave }: { id: string; onLeave: () => void }) {
  const ctx = useAssist();
  return (
    <button
      type="button"
      className="bai-key"
      title={`Open ${id}`}
      onClick={() => {
        onLeave();
        ctx?.onOpenTicket(id);
      }}
    >
      {id}
    </button>
  );
}

/** The words a comment would add, after `label` where nothing else says what they are. */
function Written({ item, label }: { item: BoardAction; label?: string }) {
  return (
    <blockquote className="bh-quote">
      {label}“{item.change.comment}”
    </blockquote>
  );
}

/** The word of a row's first button. */
function yesWord(item: BoardAction): string {
  if (item.kind === 'answer') return yesText(item);
  return item.kind === 'criteria' ? 'Read them' : 'Yes';
}

/** Yes (or "Read them", or "Answer on the ticket") and No of one row. */
function AskButtons({
  item,
  leaving,
  paused,
  readOnly,
  answers,
  onLeave,
}: {
  item: BoardAction;
  leaving?: boolean;
  paused: boolean;
  /** The person may only read the project. */
  readOnly: boolean;
  answers: SuggestionAnswers;
  onLeave: () => void;
}) {
  const busy = answers.busy[item.id];
  const problem = answers.problems[item.id];
  const title = question(item);
  const reads = item.kind === 'criteria';
  // a team that cannot go on waits for words, not for a Yes
  const words = item.kind === 'answer';
  const ctx = useAssist();
  const online = useOnline();
  const held = !!busy || !online || !!leaving || readOnly;
  const why = readOnly ? READ_ONLY : undefined;
  const noTeam = paused && startsTeam(item);
  const yes = buttonWord('yes', yesWord(item), busy, problem);
  const no = buttonWord('no', 'No', busy, problem);
  return (
    <div className="bai-acts">
      <button
        type="button"
        className="bai-btn bai-btn-primary"
        data-key="y"
        data-leads={words ? true : undefined}
        aria-label={`${yes}: ${title}`}
        title={words ? undefined : (why ?? whyNot(online, noTeam))}
        aria-disabled={!words && (held || noTeam)}
        onClick={() => {
          if (words) {
            onLeave();
            ctx?.onOpenTicket(item.ticketId);
          } else if (reads) answers.open(item.id);
          else if (!held && !noTeam) answers.yes(item);
        }}
      >
        {yes}
      </button>
      <button
        type="button"
        className="bai-btn"
        data-key="n"
        aria-label={`${no}: ${title}`}
        title={why ?? (online ? undefined : 'Not connected')}
        aria-disabled={held}
        onClick={() => !held && answers.no(item)}
      >
        {no}
      </button>
    </div>
  );
}

/** "Yes, and always do this" of one row: says Yes to this one, and lets Board AI do such a thing by itself. */
function AlwaysLink({ item, answers }: { item: BoardAction; answers: SuggestionAnswers }) {
  const online = useOnline();
  const held = !!answers.busy[item.id] || !online;
  return (
    <button
      type="button"
      className="bai-link"
      aria-label={`Yes, and always do this: ${question(item)}`}
      title={online ? alwaysMeans(item.kind) : 'Not connected'}
      aria-disabled={held}
      onClick={() => !held && answers.yes(item, true)}
    >
      Yes, and always do this
    </button>
  );
}

/** The reason of a row, or what a team said, before "Why?". */
function reasonOf(item: BoardAction): ReactNode {
  return item.kind === 'answer' ? <span className="bh-said">“{item.change.answer}”</span> : reasonText(item);
}

/** One row of "Needs your yes". */
function AskRow({
  item,
  leaving,
  canChange,
  paused,
  answers,
  onLeave,
}: {
  item: BoardAction;
  /** It has just left the list and only moves out: it takes no press and is not read out. */
  leaving?: boolean;
  canChange: boolean;
  paused: boolean;
  answers: SuggestionAnswers;
  onLeave: () => void;
}) {
  const problem = answers.problems[item.id];
  const title = question(item);
  // somebody else was first: the row says so, and then leaves
  useLineEnds(problem?.still && problem.text, () => move(() => answers.forget(item.id)));
  return (
    <li
      className={leaving ? 'bai-row is-ask is-leaving' : 'bai-row is-ask'}
      aria-hidden={leaving || undefined}
      data-row={leaving ? undefined : 'ask'}
      data-testid={`suggestion-${item.kind}`}
    >
      <div className="bai-grow">
        <h3 className="bai-ask">{title}</h3>
        <p className="bai-small bai-name">{item.ticketTitle}</p>
        <p>
          {reasonOf(item)}{' '}
          {!problem?.still && (
            <button
              type="button"
              className="bai-link"
              data-why={item.id}
              aria-label={`Why: ${title}`}
              onClick={() => answers.open(item.id)}
            >
              Why?
            </button>
          )}
        </p>
        <div className="bai-more">
          {changes(item).map((change) => (
            <span key={change.field} className="bai-change">
              <span>{change.field}</span>
              <span className="bai-old">{change.from}</span>
              <span className="bai-sr">becomes</span>
              <LineIcon name="arrow" size={14} />
              <span className="bai-new">{change.to}</span>
            </span>
          ))}
          {item.kind === 'comment' && <Written item={item} label="Comment: " />}
          {item.kind === 'restart' && <span>It goes on in the same conversation. Nothing it wrote is lost.</span>}
          {problem?.still && (
            <span className="bai-name" role="alert">
              {problem.text}
            </span>
          )}
          {canChange && !leaving && !problem?.still && mayAlways(item) && <AlwaysLink item={item} answers={answers} />}
          {alwaysAsks(item.kind) && item.kind !== 'answer' && !problem?.still && (
            <span className="bai-lock">
              <LineIcon name="lock" size={14} />
              Always asks you
            </span>
          )}
          {(startsTeam(item) || item.kind === 'restart') && !problem?.still && (
            <span className="bai-plan">Uses your Claude plan</span>
          )}
          {stopsWork(item) && <span className="bai-lock">Stops the team at work</span>}
          {paused && startsTeam(item) && <span className="bai-lock">{NO_TEAM}</span>}
        </div>
        {problem && !problem.still && (
          <p className="bai-small bai-name" role="alert">
            {problem.text}
          </p>
        )}
      </div>
      {!problem?.still && (
        <AskButtons
          item={item}
          leaving={leaving}
          paused={paused}
          readOnly={!canChange}
          answers={answers}
          onLeave={onLeave}
        />
      )}
    </li>
  );
}

/** One row of "Done for you". */
function DoneRow({
  item,
  canChange,
  answers,
  onLeave,
  onSettings,
}: {
  item: BoardAction;
  canChange: boolean;
  answers: SuggestionAnswers;
  onLeave: () => void;
  onSettings: () => void;
}) {
  const row = useRef<HTMLLIElement>(null);
  const busy = answers.busy[item.id];
  const problem = answers.problems[item.id];
  const undone = item.state === 'undone';
  const learned = answers.learned?.id === item.id ? LEARNED[answers.learned.kind] : undefined;
  const justSaid = answers.answered?.id === item.id && answers.answered.doing === 'yes' && !answers.openId;

  const started = startsTeam(item);
  useEffect(() => {
    // the button that was pressed is gone: the Yes of the next suggestion takes the focus, so that Y and N go on
    // answering; after the last one, and for a team just started, the Undo of the row that came here
    if (!justSaid) return;
    // somebody who went on to type keeps the focus where it is
    const at = document.activeElement;
    if (at && at !== document.body && !at.matches('h2, h3') && !at.closest('[data-row], [role="alertdialog"]')) return;
    const dialog = row.current?.closest('dialog');
    const yes = started ? null : dialog?.querySelector<HTMLElement>('[data-row="ask"] [data-key="y"]');
    (yes ?? row.current?.querySelector<HTMLElement>('[data-key="u"]'))?.focus();
  }, [justSaid, started]);

  const online = useOnline();
  const held = !!busy || !online;
  const offline = online ? undefined : 'Not connected';
  const stops = startsTeam(item) && item.runActive;
  const undo = buttonWord('undo', 'Undo', busy, problem, stops ? 'Stopping' : 'Undoing');

  return (
    <li ref={row} className="bai-row" data-row="done" data-testid={`done-${item.kind}`}>
      <span className={undone ? 'bai-tick is-off' : 'bai-tick'} aria-hidden="true">
        <LineIcon name={undone ? 'minus' : 'check'} size={14} />
      </span>
      <div className="bai-grow">
        <p className="bai-name">{doneText(item)}</p>
        <p className="bai-small">
          <Key id={item.ticketId} onLeave={onLeave} /> {doneWhy(item, currentActor())}
        </p>
        {undone && (
          <output className="bai-small bai-name">
            {undoneRow(item, currentActor(), learned)}
            {learned && (
              <>
                {' '}
                <button type="button" className="bai-link" onClick={onSettings}>
                  Change this in Settings
                </button>
              </>
            )}
          </output>
        )}
        {problem && (
          <p className="bai-small bai-name" role="alert">
            {problem.changedBy ? changedSince(item, problem.changedBy) : problem.text}
          </p>
        )}
      </div>
      {!undone && !problem?.kept && !ofCheckIn(item) && (
        <button
          type="button"
          className="bai-btn"
          data-key="u"
          aria-label={`${problem?.retry === 'undo' ? 'Try again' : 'Undo'}: ${doneText(item)}, ${item.ticketId}`}
          title={canChange ? offline : READ_ONLY}
          aria-disabled={held || !canChange}
          onClick={() => canChange && !held && answers.undo(item)}
        >
          {!busy && <LineIcon name="undo" size={13} />}
          {busy && <span className="bai-spin" aria-hidden="true" />}
          {undo}
        </button>
      )}
    </li>
  );
}

/** Back from the open suggestion, its "Why?" takes the focus, unless something else already has it. */
function useReturnFocus({ returnTo, returned }: SuggestionAnswers) {
  useEffect(() => {
    if (!returnTo) return;
    if (document.activeElement === document.body) {
      const why = document.querySelector<HTMLElement>(`[data-why="${returnTo}"]`);
      (why ?? document.querySelector<HTMLElement>('[data-testid="needs-yes"] h2'))?.focus();
    }
    returned();
  }, [returnTo, returned]);
}

/** "yesterday at 17:40" */
function sinceText(since: string): string {
  const at = new Date(since);
  return `${dayText(at)} at ${clockText(at)}`;
}

const COUNTS = ['', 'one', 'two', 'three', 'four'];

/** What the card says of its rows: nothing happened by itself, also when somebody else answered some of them. */
function standingWords(shown: number, open: number): string {
  if (!shown) return 'Nothing waits for you.';
  if (shown === open || !open) return 'Nothing here has happened yet.';
  if (open === 1) return 'The other one has not happened yet.';
  return `The other ${COUNTS[open] ?? open} have not happened yet.`;
}

/**
 * The two columns of the page: "Needs your yes" between what stands before and after it, and "Done for you" above the
 * rest of the right column. The keys of both lists are kept here.
 */
export function SuggestionCards({
  data,
  checked,
  quiet,
  paused,
  answers,
  onLeave,
  onSettings,
  since,
  logHref,
  off,
  held,
  before,
  after,
  side,
  swapSide,
}: {
  data: BoardActions | undefined;
  /** "Not here" was chosen: nothing is asked, and what was done keeps its Undo. */
  off?: boolean;
  /** The person's visit before this one: "Done for you" starts there. */
  since?: string;
  /** Where "See all in the log" leads. */
  logHref?: string;
  /** A full round has ended, so "nothing waits" is something to say. */
  checked: boolean;
  /** Nothing is stuck or late and nothing was found: no card that says 0. */
  quiet: boolean;
  /** Everything AI of the project is paused. */
  paused: boolean;
  answers: SuggestionAnswers;
  onLeave: () => void;
  onSettings: () => void;
  /** Stands in the place of "Needs your yes" while the list is read, and when it could not be. */
  held?: ReactNode;
  before?: ReactNode;
  after?: ReactNode;
  side?: ReactNode;
  /** `side` stands alone in the right column, in place of "Done for you". */
  swapSide?: boolean;
}) {
  const [all, setAll] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const cards = useListFocus();
  useEffect(() => {
    // "Show all": the focus goes to the first of those that just appeared
    if (!all) return;
    const row = list.current?.querySelectorAll<HTMLElement>('[data-row]')[SHOWN];
    (row?.querySelector<HTMLElement>('[data-key="y"]') ?? row?.querySelector('button'))?.focus();
  }, [all]);
  useReturnFocus(answers);
  const placed = useRef<string[]>([]);
  const asks = kept(waiting(data, answers), placed.current);
  useEffect(() => {
    placed.current = asks.map((row) => row.id);
  });
  const done = doneLately(data, since);
  const canChange = data?.canChange ?? false;
  // what was just refused is said once more, with what follows from a No
  const said = answers.answered;
  const refused = said?.doing === 'no' ? data?.items.find((i) => i.id === said.id && i.state === 'refused') : undefined;
  const always =
    said?.doing === 'yes' && said.always ? data?.items.find((i) => i.id === said.id && i.state === 'done') : undefined;
  useLineEnds(refused?.id, () => move(answers.quiet));
  const shownAsks = useLeaving(all ? asks : asks.slice(0, SHOWN));
  const open = asks.filter((i) => i.state === 'suggested').length;
  const some = checked || asks.length > 0 || done.length > 0 || !!refused;
  const nothing = quiet && !asks.length && !done.length && !refused;
  let words: ReactNode = standingWords(asks.length, open);
  if (refused) {
    words = ofCheckIn(refused) ? (
      `${afterNo(refused)}. ${notAgain(refused)}`
    ) : (
      <>
        {refused.ticketId} stays as it is{asks.length ? '. I' : ', and I'} do not ask this about it again for 30 days.
      </>
    );
  } else if (always) {
    words = (
      <>
        Done. {fromNowOn(always.kind)}{' '}
        <button type="button" className="bai-link" onClick={onSettings}>
          Change this in Settings
        </button>
      </>
    );
  }
  const saying = !!refused || !!always;
  return (
    <div className="bai-home-cols" ref={cards}>
      <div className="bai-home-main">
        {before}
        {!off &&
          (held ??
            (some && !nothing && (
              <section className="bai-card is-need is-paper" data-testid="needs-yes">
                <div className="bai-top">
                  <h2 className="bai-home-h2" tabIndex={-1}>
                    Needs your yes
                  </h2>
                  <span className="bai-count">{open}</span>
                </div>
                <p className={saying ? 'bai-small bai-name' : 'bai-small'} role={saying ? 'status' : undefined}>
                  {words}
                </p>
                {shownAsks.length > 0 && (
                  <ul className="bai-rows" ref={list} aria-label="Needs your yes">
                    {shownAsks.map((item) => (
                      <AskRow
                        key={item.id}
                        item={item}
                        leaving={item.leaving}
                        canChange={canChange}
                        paused={paused}
                        answers={answers}
                        onLeave={onLeave}
                      />
                    ))}
                  </ul>
                )}
                {asks.length > SHOWN && (
                  <p>
                    <button type="button" className="bai-link" aria-expanded={all} onClick={() => setAll((v) => !v)}>
                      {all ? `Show ${SHOWN}` : `Show all ${asks.length}`}
                    </button>
                  </p>
                )}
                {asks.length > 0 && canChange && (
                  <p className="bai-keys">
                    <kbd>↑</kbd>
                    <kbd>↓</kbd> move, <kbd>Y</kbd> yes, <kbd>N</kbd> no
                  </p>
                )}
              </section>
            )))}
        {after}
      </div>
      <div className="bai-home-side">
        {some && !nothing && !swapSide && (
          <section className="bai-card is-done is-paper" data-testid="done-for-you">
            <div className="bai-top">
              <h2 className="bai-home-h2">Done for you</h2>
              <span className="bai-count">{done.filter((i) => i.state === 'done').length}</span>
            </div>
            <p className="bai-small">
              {since ? `Since you were here ${sinceText(since)}.` : 'In the last full round, and your yes since then.'}
            </p>
            {done.length > 0 ? (
              <ul className="bai-rows" aria-label="Done for you">
                {done.map((item) => (
                  <DoneRow
                    key={item.id}
                    item={item}
                    canChange={canChange}
                    answers={answers}
                    onLeave={onLeave}
                    onSettings={onSettings}
                  />
                ))}
              </ul>
            ) : (
              <p>Nothing was changed.</p>
            )}
            <div className="bai-top">
              <span className="bai-grow">
                {logHref && (
                  <a className="bai-link" href={logHref}>
                    See all in the log
                  </a>
                )}
              </span>
              {canChange && done.some((i) => i.state === 'done' && !ofCheckIn(i)) && (
                <span className="bai-keys">
                  <kbd>U</kbd> undo
                </span>
              )}
            </div>
          </section>
        )}
        {side}
      </div>
    </div>
  );
}

/** The place of "Needs your yes" while the list is read, and when it could not be. */
export function SuggestionsAbsent({ failed, onRetry }: Readonly<{ failed: boolean; onRetry: () => void }>) {
  if (!failed) {
    return (
      <section className="bai-card is-need is-paper" data-testid="needs-yes-loading">
        <h2 className="bai-home-h2">Needs your yes</h2>
        <Skeleton />
      </section>
    );
  }
  return (
    <section className="bai-card is-need is-paper" data-testid="needs-yes-failed">
      <h2 className="bai-home-h2">Needs your yes</h2>
      <Line
        tone="bad"
        after={
          <button type="button" className="bai-link" onClick={onRetry}>
            Try again
          </button>
        }
      >
        Couldn&apos;t load what needs your yes.
      </Line>
    </section>
  );
}

/** The tickets a reason counts: the ticket itself, and those that make it urgent. */
function Evidence({ item, onLeave }: { item: BoardAction; onLeave: () => void }) {
  // only a priority counts tickets that wait for this one; for any other kind they stand side by side
  const waits = item.kind === 'priority';
  const own = item.evidence.find((e) => e.ticketId === item.ticketId);
  const others = item.evidence.filter((e) => e !== own);
  const card = (ticket: { ticketId: string; title: string; line: string }) => (
    <div className="bh-ticket" key={ticket.ticketId}>
      <Key id={ticket.ticketId} onLeave={onLeave} />
      <p className="bh-name">{ticket.title}</p>
      {ticket.line && <p className="bh-small-text">{ticket.line}</p>}
    </div>
  );
  if (item.kind === 'restart') {
    const stopped = { ticketId: item.ticketId, title: item.ticketTitle ?? '', line: lastSeen(item) };
    return <div className="bh-evidence">{card(stopped)}</div>;
  }
  if (!waits && item.evidence.length) return <div className="bh-evidence is-pairs">{item.evidence.map(card)}</div>;
  return (
    <div className={others.length ? 'bh-evidence has-others' : 'bh-evidence'}>
      {card(
        own ?? {
          ticketId: item.ticketId,
          title: item.ticketTitle ?? '',
          line: item.kind === 'criteria' ? 'No criteria' : '',
        },
      )}
      {others.length > 0 && (
        <>
          {/* the tickets that wait point at the one they wait for */}
          <svg className="bh-wire" viewBox="0 0 24 100" preserveAspectRatio="none" aria-hidden="true">
            <path vectorEffect="non-scaling-stroke" d="M24 25H12V75H24M12 50H2M7 45L2 50L7 55" />
          </svg>
          <div className="bh-evidence-others">{others.map(card)}</div>
        </>
      )}
    </div>
  );
}

/** What a field of the white card is called: "Due date of KAN-120"; the link of a duplicate is just "Link". */
function paperLabel(item: BoardAction, field: string): string {
  if (item.kind === 'duplicate' && field === 'Link') return field;
  return `${field === 'Due' ? 'Due date' : field} of ${item.ticketId}`;
}

/** The white card that shows what a Yes would write; nothing else is touched. */
function Paper({ item }: { item: BoardAction }) {
  if (item.kind === 'criteria') {
    return (
      <div className="bh-paper">
        <ol className="bh-lines">
          {(item.change.criteria ?? []).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </div>
    );
  }
  if (item.kind === 'comment') {
    return (
      <div className="bh-paper">
        <Written item={item} />
      </div>
    );
  }
  if (item.kind === 'restart') {
    return (
      <div className="bh-paper">The run stops and goes on in the same conversation. Nothing it wrote is lost.</div>
    );
  }
  const rows = changes(item);
  return rows.map((change) => (
    <div key={change.field} className="bh-paper">
      <span className="bh-name">{paperLabel(item, change.field)}</span>
      <span className="bh-paper-old">{change.from}</span>
      <span className="bh-sr">becomes</span>
      <LineIcon name="arrow" size={18} />
      <span className="bh-paper-new">{change.to}</span>
      {rows.length === 1 && <span className="bh-small-text bh-paper-only">Nothing else</span>}
    </div>
  ));
}

/** What a team that cannot go on said, as it says it: its face, its name and time, and its words. */
function TeamSaid({ item }: Readonly<{ item: BoardAction }>) {
  const { data: members } = useMembers(useAssist()?.projectId ?? '');
  const name = item.change.team ?? '';
  const color = members?.find((m) => m.name === name)?.color;
  const at = item.change.answeredAt;
  return (
    <div className="bh-say">
      <span className="bh-say-face" aria-hidden="true">
        <AiAvatar size={40} color={color} round />
      </span>
      <div className="bh-say-words">
        <p>
          <b>{teamName(name)}</b> {at && clockText(new Date(at))}
        </p>
        <blockquote className="bh-quote bh-bubble">“{item.change.answer}”</blockquote>
      </div>
    </div>
  );
}

/** What the change does, and the buttons that answer it. */
function Ask({
  item,
  canChange,
  paused,
  answers,
  onLeave,
}: {
  item: BoardAction;
  canChange: boolean;
  paused: boolean;
  answers: SuggestionAnswers;
  onLeave: () => void;
}) {
  const main = useRef<HTMLButtonElement>(null);
  const busy = answers.busy[item.id];
  const problem = answers.problems[item.id];
  const online = useOnline();
  // somebody who only reads sees the same answers, all of them off; the reason stands above the card
  const held = !!busy || !online || !canChange;
  const noTeam = paused && startsTeam(item);
  const why = canChange ? whyNot(online, noTeam) : READ_ONLY;
  const words = item.kind === 'answer';
  const ctx = useAssist();
  const say = () => {
    if (words) {
      onLeave();
      ctx?.onOpenTicket(item.ticketId);
    } else if (!held && !noTeam) answers.yes(item);
  };
  useEffect(() => main.current?.focus(), []);
  return (
    <>
      {/* an answer changes nothing by itself: what the team said stands above */}
      {!words && (
        <>
          <h4 className="bh-part">What changes</h4>
          <p className="bh-small-text">Nothing has changed yet.</p>
          <Paper item={item} />
        </>
      )}
      {problem && (
        <p className="bh-problem" role="alert">
          {problem.text}
        </p>
      )}
      {!problem?.still && (
        <>
          <div className="bh-acts">
            <button
              ref={main}
              type="button"
              className="bh-btn bh-btn-main"
              title={words ? undefined : why}
              aria-disabled={!words && (held || noTeam)}
              onClick={say}
            >
              {buttonWord('yes', yesText(item), busy, problem)}
            </button>
            <button type="button" className="bh-btn" aria-disabled={held} onClick={() => !held && answers.no(item)}>
              {buttonWord('no', 'No', busy, problem)}
            </button>
            {(startsTeam(item) || item.kind === 'restart') && <span className="bh-plan">Uses your Claude plan</span>}
          </div>
          {noTeam && <p className="bh-small-text bh-name">{NO_TEAM}</p>}
          <div className="bh-means">
            <p className="bh-small-text">
              <b>{words ? 'Answer:' : 'Yes:'}</b> {yesMeans(item)}
            </p>
            <p className="bh-small-text">
              <b>No:</b> {noMeans(item)}
            </p>
          </div>
          {mayAlways(item) && (
            <div className="bh-always">
              <p className="bh-small-text">
                <b>Yes, and always do this:</b> {alwaysMeans(item.kind)}
              </p>
              <button
                type="button"
                className="bh-btn"
                aria-disabled={held}
                onClick={() => !held && answers.yes(item, true)}
              >
                Always do this
              </button>
            </div>
          )}
          {alwaysAsks(item.kind) && !words && (
            <p className="bh-lock">
              <LineIcon name="lock" size={14} /> This one always asks you. You cannot turn that off.
            </p>
          )}
          {ofCheckIn(item) && <p className="bh-small-text bh-name">{comesFrom(item)}</p>}
        </>
      )}
    </>
  );
}

/** What stands under the title of a suggestion that ended. */
function EndedWords({ item, problem }: { item: BoardAction; problem?: Problem }) {
  const first = problem?.first;
  if (first) {
    const stands = first.said === 'yes' ? afterYes(item).replace(/ now$/, '') : afterNo(item);
    return (
      <p>
        {stands} since {first.at}. Your click changed nothing.
      </p>
    );
  }
  if (item.state === 'undone') return <p>{undoneWords(item)}</p>;
  if (item.state === 'refused') return <p>{notAgain(item)}</p>;
  if (item.state === 'gone') return <p>{goneWords(item)}</p>;
  // an Undo that did not happen says why itself
  const notUndone = problem?.changedBy || problem?.retry === 'undo';
  if (!item.decidedBy || (notUndone && !startsTeam(item))) return null;
  const who = personName(item.decidedBy, currentActor());
  const at = item.decidedAt ? clockText(new Date(item.decidedAt)) : '';
  if (ofCheckIn(item)) {
    return (
      <p>
        {who} said yes at {at}. It stopped and went on in the same conversation.
      </p>
    );
  }
  const back = item.kind === 'assign' ? ' and takes the ticket back from it' : '';
  return (
    <p>
      {who} said yes at {at}.{' '}
      {startsTeam(item)
        ? `Undo stops the team${back}; what it wrote so far stays in its branch.`
        : 'The activity of the ticket says so, suggested by Board AI.'}
    </p>
  );
}

/** How the open suggestion ended. */
function Ended({
  item,
  next,
  answers,
  onSettings,
}: {
  item: BoardAction;
  /** The next suggestion that waits, if any. */
  next?: BoardAction;
  answers: SuggestionAnswers;
  onSettings: () => void;
}) {
  const back = useRef<HTMLButtonElement>(null);
  const busy = answers.busy[item.id];
  const problem = answers.problems[item.id];
  const online = useOnline();
  const held = !!busy || !online;
  const always = answers.answered?.id === item.id && answers.answered.always;
  // the plain card after a Yes is drawn for the panel with the way back and Undo only (suggestion.panel.done); every
  // other end is the card of the open suggestion, which goes on to the next one
  const plain = item.state === 'done' && !problem && !always && !startsTeam(item) && !ofCheckIn(item);
  const goOn = plain ? undefined : next;
  const onward = useRef<HTMLButtonElement>(null);
  useEffect(() => (onward.current ?? back.current)?.focus(), [item.state]);
  let heading = {
    done: afterYes(item),
    undone: afterUndo(item),
    refused: afterNo(item),
    gone: 'This no longer fits',
    suggested: '',
  }[item.state];
  if (problem?.first) heading = `${problem.first.who} already said ${problem.first.said}`;
  else if (problem?.changedBy) heading = standsNow(item) ?? 'This was changed since';
  // what was not done, or was taken back, has another mark than what was done
  const off = item.state !== 'done';
  return (
    <>
      <span className={off ? 'bh-tick is-off' : 'bh-tick'} aria-hidden="true">
        <LineIcon name={off ? 'minus' : 'check'} size={14} />
      </span>
      <div className="bh-words">
        <h3 className="bh-open-title">{heading}</h3>
        <EndedWords item={item} problem={problem} />
        {item.state === 'done' && always && (
          <p>
            {fromNowOn(item.kind)}{' '}
            <button type="button" className="bh-btn" onClick={onSettings}>
              Change this in Settings
            </button>
          </p>
        )}
        {problem && !problem.first && item.state !== 'gone' && (
          <p className="bh-problem" role="alert">
            {problem.text}
          </p>
        )}
        <div className="bh-acts">
          {goOn && (
            <button ref={onward} type="button" className="bh-btn bh-btn-main" onClick={() => answers.open(goOn.id)}>
              Open the next one
            </button>
          )}
          <button ref={back} type="button" className={goOn ? 'bh-btn' : 'bh-btn bh-btn-main'} onClick={answers.close}>
            Back to the list
          </button>
          {item.state === 'done' && !problem?.kept && !problem?.first && !ofCheckIn(item) && (
            <button type="button" className="bh-btn" aria-disabled={held} onClick={() => !held && answers.undo(item)}>
              <LineIcon name="undo" size={13} />{' '}
              {buttonWord('undo', 'Undo', busy, undefined, startsTeam(item) && item.runActive ? 'Stopping' : 'Undoing')}
            </button>
          )}
        </div>
        {!next && !plain && <p className="bh-small-text">Nothing else waits for you.</p>}
      </div>
    </>
  );
}

/**
 * That somebody changed the ticket while its suggestion is open: who and what, for a short while. What was there when
 * it opened is not news, and neither is what the person looking did.
 */
function JustChanged({ ticketId }: { ticketId: string }) {
  const { data } = useTicket(ticketId);
  const { data: members } = useMembers(useAssist()?.projectId ?? '');
  const [opened] = useState(() => Date.now());
  const [over, setOver] = useState<string>();
  const last = [...(data?.activityLog ?? [])]
    .reverse()
    .find((e) => e.actor !== currentActor() && Date.parse(e.at) > opened);
  useLineEnds(last?.at, () => setOver(last?.at));
  if (!last || last.at === over) return null;
  const name = (id: string) => members?.find((m) => m.id === id)?.name ?? id;
  return <output className="bh-small-text bh-name bh-line">{changeSentence(last, name)} · Changed just now</output>;
}

/** One suggestion, opened from "Why?": the reason, what would change, and the answer. */
export function SuggestionOpen({
  item,
  next,
  canChange,
  paused,
  updatedAt,
  answers,
  onLeave,
  onSettings,
}: {
  item: BoardAction;
  /** The next suggestion that waits, if any. */
  next?: BoardAction;
  canChange: boolean;
  /** Everything AI of the project is paused. */
  paused: boolean;
  /** When the list was last read, in milliseconds. */
  updatedAt: number;
  answers: SuggestionAnswers;
  onLeave: () => void;
  onSettings: () => void;
}) {
  if (item.state !== 'suggested') {
    const tone = item.state === 'done' || item.state === 'undone' ? 'is-done' : 'is-plain';
    return (
      <section className={`bh-card ${tone} bh-open bh-ended`} data-testid="suggestion-open">
        <Ended item={item} next={next} answers={answers} onSettings={onSettings} />
      </section>
    );
  }
  return (
    <>
      <Offline since={updatedAt} />
      {!canChange && <p className="bh-banner">{READ_ONLY}</p>}
      <JustChanged ticketId={item.ticketId} />
      <section className="bh-card is-need bh-open" data-testid="suggestion-open">
        <div className="bh-top">
          <h3 className="bh-open-title">{question(item)}</h3>
          <button type="button" className="bh-btn" onClick={answers.close}>
            Close
          </button>
        </div>
        <h4 className="bh-part">Why</h4>
        <p>{reasonText(item)}</p>
        {item.kind === 'answer' ? <TeamSaid item={item} /> : <Evidence item={item} onLeave={onLeave} />}
        <Ask item={item} canChange={canChange} paused={paused} answers={answers} onLeave={onLeave} />
      </section>
    </>
  );
}

/** How long the team of `item` has been at work, as "for 3 minutes"; empty when not known. */
function atWork(item: BoardAction): string {
  if (!item.runSince) return '';
  const minutes = Math.max(1, Math.round((Date.now() - new Date(item.runSince).getTime()) / 60_000));
  return ` for ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

/** The question asked once more before a team starts, or before an Undo stops one. */
export function AskOnce({ asking, answers }: { asking: Asking; answers: SuggestionAnswers }) {
  const notNow = useRef<HTMLButtonElement>(null);
  const over = useRef<HTMLDivElement>(null);
  const { cancelAsk } = answers;
  // a click beside the question closes it; the keyboard has Esc and "Not now"
  useEffect(() => {
    const around = over.current;
    const beside = (e: MouseEvent) => e.target === around && cancelAsk();
    // Tab goes between its two buttons and nowhere else
    const within = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !around) return;
      const buttons = [...around.querySelectorAll('button')];
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      buttons[(at + (e.shiftKey ? buttons.length - 1 : 1)) % buttons.length]?.focus();
    };
    around?.addEventListener('click', beside);
    document.addEventListener('keydown', within);
    return () => {
      around?.removeEventListener('click', beside);
      document.removeEventListener('keydown', within);
    };
  }, [cancelAsk]);
  useEffect(() => {
    const asker = document.activeElement;
    notNow.current?.focus();
    // closed again, the focus goes back to the button that asked, if it is still there: not when something else
    // has taken the focus meanwhile, nor into a row that is moving out
    return () => {
      const free = !document.activeElement || document.activeElement === document.body;
      if (free && asker instanceof HTMLElement && asker.isConnected && !asker.closest('.is-leaving')) asker.focus();
    };
  }, []);
  const { item, what } = asking;
  const team = whoGets(item);
  let title: string;
  let words: ReactNode;
  let yes: string;
  if (what === 'start') {
    title = question(item);
    words =
      'The team starts at once and works until the ticket is done or it has a question. You can stop it on the ticket.';
    yes = item.kind === 'start' ? 'Start the team' : 'Give it to the team';
  } else {
    title = `Undo, and stop ${team}?`;
    words = `The team is at work on ${item.ticketId}${atWork(item)}. What it wrote so far stays in its branch.`;
    yes = 'Stop the team';
  }
  if (asking.sending) yes = what === 'start' ? 'Starting' : 'Stopping';
  return (
    <div ref={over} className="bh-ask-over">
      <div className="bh-ask-box" role="alertdialog" aria-label={title}>
        <h3 className="bh-h">{title}</h3>
        <p>{words}</p>
        {what === 'start' && <span className="bh-plan">Uses your Claude plan</span>}
        <div className="bh-acts">
          <button
            ref={notNow}
            type="button"
            className="bh-btn"
            title={asking.sending ? 'Wait a moment' : undefined}
            aria-disabled={asking.sending}
            onClick={answers.cancelAsk}
          >
            Not now
          </button>
          <button
            type="button"
            className="bh-btn bh-btn-main"
            aria-disabled={asking.sending}
            onClick={answers.confirmAsk}
          >
            {yes}
          </button>
        </div>
      </div>
    </div>
  );
}
