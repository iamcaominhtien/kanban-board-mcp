/**
 * What Board AI did and what it asks, in the panel Board health (design/detail: desk.panel.* and suggestion.panel.*):
 * the card of what needs a yes, the card of what was done, one suggestion opened, and the question before a team
 * starts or stops.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { currentActor } from '../notifications/notificationUi';
import { LineIcon } from '../ui/LineIcon';
import { useAssist } from './AssistContext';
import type { BoardAction, BoardActionKind, BoardActions } from '../../types/assist';
import { clockText } from './roundText';
import {
  afterNo,
  afterUndo,
  afterYes,
  alwaysAsks,
  alwaysMeans,
  changes,
  doneText,
  doneWhy,
  fromNowOn,
  mayAlways,
  noMeans,
  question,
  startsTeam,
  whoGets,
  yesMeans,
  yesText,
} from './suggestionText';
import type { Asking, SuggestionAnswers } from './useSuggestionAnswers';

/** How many suggestions show before "Show all". */
const SHOWN = 5;

export const READ_ONLY = 'You can read this project, not change it. A member who can change it answers here.';

const LEARNED: Partial<Record<BoardActionKind, string>> = {
  tag: 'Three tags were undone in 14 days, so from now on I ask before I add one.',
  link: 'Three links were undone in 14 days, so from now on I ask before I link two.',
  comment: 'Three comments were undone in 14 days, so from now on I ask before I comment.',
  priority: 'Three priorities were undone in 14 days, so from now on I ask before I change one.',
};

/** The suggestions that wait, with those somebody else answered while this panel showed them. */
export function waiting(data: BoardActions | undefined, answers: SuggestionAnswers): BoardAction[] {
  const items = data?.items ?? [];
  const open = items.filter((i) => i.state === 'suggested');
  const gone = Object.values(answers.problems).flatMap((p) =>
    p.still && !open.some((i) => i.id === p.still?.id) ? [p.still] : [],
  );
  return [...open, ...gone];
}

const doneLately = (data: BoardActions | undefined) =>
  (data?.items ?? []).filter((i) => i.recent && (i.state === 'done' || i.state === 'undone')).reverse();

function Key({ id, onLeave }: { id: string; onLeave: () => void }) {
  const ctx = useAssist();
  return (
    <button
      type="button"
      className="bh-key"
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

/** The words a comment would add. */
function Written({ item }: { item: BoardAction }) {
  return <blockquote className="bh-quote">“{item.change.comment}”</blockquote>;
}

/** One row of "Needs your yes". */
function AskRow({ item, canChange, answers }: { item: BoardAction; canChange: boolean; answers: SuggestionAnswers }) {
  const busy = answers.busy[item.id];
  const problem = answers.problems[item.id];
  const title = question(item);
  const reads = item.kind === 'criteria';
  return (
    <li className="bh-row bh-ask" data-testid={`suggestion-${item.kind}`}>
      <div className="bh-words">
        <h4 className="bh-question">{title}</h4>
        <p className="bh-small-text bh-name">{item.ticketTitle}</p>
        <p>
          {item.reason}{' '}
          {!problem?.still && (
            <button type="button" className="bh-why" aria-label={`Why: ${title}`} onClick={() => answers.open(item.id)}>
              Why?
            </button>
          )}
        </p>
        <div className="bh-change-line">
          {changes(item).map((change) => (
            <span key={change.field} className="bh-change">
              <span>{change.field}</span>
              <span className="bh-old">{change.from}</span>
              <span className="bh-sr">becomes</span>
              <LineIcon name="chevronRight" size={14} />
              <span className="bh-new">{change.to}</span>
            </span>
          ))}
          {item.kind === 'comment' && <Written item={item} />}
          {alwaysAsks(item.kind) && (
            <span className="bh-lock">
              <LineIcon name="lock" size={14} /> Always asks you
            </span>
          )}
          {startsTeam(item) && <span className="bh-plan">Uses your Claude plan</span>}
        </div>
        {problem && (
          <p className="bh-problem" role="alert">
            {problem.text}
          </p>
        )}
      </div>
      {canChange && !problem?.still && (
        <div className="bh-acts">
          <button
            type="button"
            className="bh-btn bh-btn-main"
            aria-label={`${reads ? 'Read them' : 'Yes'}: ${title}`}
            aria-disabled={!!busy}
            onClick={() => {
              if (busy) return;
              if (reads) answers.open(item.id);
              else answers.yes(item);
            }}
          >
            {reads ? 'Read them' : 'Yes'}
          </button>
          <button
            type="button"
            className="bh-btn"
            aria-label={`No: ${title}`}
            aria-disabled={!!busy}
            onClick={() => !busy && answers.no(item)}
          >
            No
          </button>
        </div>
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
}: {
  item: BoardAction;
  canChange: boolean;
  answers: SuggestionAnswers;
  onLeave: () => void;
}) {
  const row = useRef<HTMLLIElement>(null);
  const busy = answers.busy[item.id];
  const problem = answers.problems[item.id];
  const undone = item.state === 'undone';
  const learned = answers.learned?.id === item.id ? LEARNED[answers.learned.kind] : undefined;
  const justSaid = answers.answered?.id === item.id && answers.answered.doing === 'yes' && !answers.openId;

  useEffect(() => {
    // the row a Yes just moved here takes the focus: the button that was pressed is gone
    if (justSaid) row.current?.focus();
  }, [justSaid]);

  return (
    <li ref={row} tabIndex={-1} className="bh-row" data-testid={`done-${item.kind}`}>
      <span className={undone ? 'bh-tick is-off' : 'bh-tick'} aria-hidden="true">
        <LineIcon name={undone ? 'minus' : 'check'} size={14} />
      </span>
      <div className="bh-words">
        <p className="bh-name">{doneText(item)}</p>
        <p className="bh-small-text">
          <Key id={item.ticketId} onLeave={onLeave} /> {doneWhy(item, currentActor())}
        </p>
        {undone && (
          <output className="bh-small-text bh-name bh-line">
            {afterUndo(item)}.{learned && ` ${learned}`}
          </output>
        )}
        {problem && (
          <p className="bh-problem" role="alert">
            {problem.text}
          </p>
        )}
      </div>
      {canChange && !undone && (
        <button
          type="button"
          className="bh-btn"
          aria-label={`Undo: ${doneText(item)}, ${item.ticketId}`}
          aria-disabled={!!busy}
          onClick={() => !busy && answers.undo(item)}
        >
          <LineIcon name="undo" size={13} /> {busy ? 'Undoing' : 'Undo'}
        </button>
      )}
    </li>
  );
}

/** "Needs your yes" and "Done for you"; nothing while Board AI neither did nor asked anything. */
export function SuggestionCards({
  data,
  answers,
  onLeave,
}: {
  data: BoardActions | undefined;
  answers: SuggestionAnswers;
  onLeave: () => void;
}) {
  const [all, setAll] = useState(false);
  const asks = waiting(data, answers);
  const done = doneLately(data);
  const canChange = data?.canChange ?? false;
  if (!asks.length && !done.length) return null;
  const open = asks.filter((i) => i.state === 'suggested').length;
  return (
    <>
      <section className="bh-card is-need" data-testid="needs-yes">
        <div className="bh-top">
          <h3 className="bh-h">Needs your yes</h3>
          {open > 0 && <span className="bh-count">{open}</span>}
        </div>
        <p className="bh-small-text">{asks.length ? 'Nothing here has happened yet.' : 'Nothing waits for you.'}</p>
        {asks.length > 0 && !canChange && <p className="bh-small-text bh-name">{READ_ONLY}</p>}
        {asks.length > 0 && (
          <ul className="bh-rows">
            {(all ? asks : asks.slice(0, SHOWN)).map((item) => (
              <AskRow key={item.id} item={item} canChange={canChange} answers={answers} />
            ))}
          </ul>
        )}
        {asks.length > SHOWN && (
          <p>
            <button type="button" className="bh-why" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? `Show ${SHOWN}` : `Show all ${asks.length}`}
            </button>
          </p>
        )}
      </section>
      {done.length > 0 && (
        <section className="bh-card is-done" data-testid="done-for-you">
          <div className="bh-top">
            <h3 className="bh-h">Done for you</h3>
            <span className="bh-count">{done.filter((i) => i.state === 'done').length}</span>
          </div>
          <p className="bh-small-text">In the last full round, and your yes since then.</p>
          <ul className="bh-rows">
            {done.map((item) => (
              <DoneRow key={item.id} item={item} canChange={canChange} answers={answers} onLeave={onLeave} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** The tickets a reason counts: the ticket itself, and those that make it urgent. */
function Evidence({ item, onLeave }: { item: BoardAction; onLeave: () => void }) {
  const own = item.evidence.find((e) => e.ticketId === item.ticketId);
  const others = item.evidence.filter((e) => e !== own);
  const card = (ticket: { ticketId: string; title: string; line: string }) => (
    <div className="bh-ticket" key={ticket.ticketId}>
      <Key id={ticket.ticketId} onLeave={onLeave} />
      <p className="bh-name">{ticket.title}</p>
      {ticket.line && <p className="bh-small-text">{ticket.line}</p>}
    </div>
  );
  return (
    <div className={others.length ? 'bh-evidence has-others' : 'bh-evidence'}>
      {card(
        own ?? {
          ticketId: item.ticketId,
          title: item.ticketTitle ?? '',
          line: item.kind === 'criteria' ? 'Not started, no criteria' : '',
        },
      )}
      {others.length > 0 && <div className="bh-evidence-others">{others.map(card)}</div>}
    </div>
  );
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
  const rows = changes(item);
  return rows.map((change) => (
    <div key={change.field} className="bh-paper">
      <span className="bh-name">
        {change.field} of {item.ticketId}
      </span>
      <span className="bh-paper-old">{change.from}</span>
      <span className="bh-sr">becomes</span>
      <LineIcon name="chevronRight" size={18} />
      <span className="bh-paper-new">{change.to}</span>
      {rows.length === 1 && <span className="bh-small-text bh-paper-only">Nothing else</span>}
    </div>
  ));
}

/** What the change does, and the buttons that answer it. */
function Ask({ item, canChange, answers }: { item: BoardAction; canChange: boolean; answers: SuggestionAnswers }) {
  const main = useRef<HTMLButtonElement>(null);
  const busy = answers.busy[item.id];
  const problem = answers.problems[item.id];
  useEffect(() => main.current?.focus(), []);
  return (
    <>
      <h4 className="bh-part">What changes</h4>
      <p className="bh-small-text">Nothing has changed yet.</p>
      <Paper item={item} />
      {problem && (
        <p className="bh-problem" role="alert">
          {problem.text}
        </p>
      )}
      {!canChange && <p className="bh-name">{READ_ONLY}</p>}
      {canChange && !problem?.still && (
        <>
          <div className="bh-acts">
            <button
              ref={main}
              type="button"
              className="bh-btn bh-btn-main"
              aria-disabled={!!busy}
              onClick={() => !busy && answers.yes(item)}
            >
              {busy === 'yes' ? 'Wait a moment' : yesText(item)}
            </button>
            <button type="button" className="bh-btn" aria-disabled={!!busy} onClick={() => !busy && answers.no(item)}>
              No
            </button>
          </div>
          <p className="bh-small-text">
            <b>Yes:</b> {yesMeans(item)}
          </p>
          <p className="bh-small-text">
            <b>No:</b> {noMeans(item)}
          </p>
          {mayAlways(item) && (
            <div className="bh-always">
              <p className="bh-small-text">
                <b>Yes, and always do this:</b> {alwaysMeans(item.kind)}
              </p>
              <button
                type="button"
                className="bh-btn"
                aria-disabled={!!busy}
                onClick={() => !busy && answers.yes(item, true)}
              >
                Always do this
              </button>
            </div>
          )}
          {alwaysAsks(item.kind) && (
            <p className="bh-lock">
              <LineIcon name="lock" size={14} /> This one always asks you. You cannot turn that off.
            </p>
          )}
        </>
      )}
    </>
  );
}

/** How the open suggestion ended. */
function Ended({
  item,
  answers,
  onSettings,
}: {
  item: BoardAction;
  answers: SuggestionAnswers;
  onSettings: () => void;
}) {
  const back = useRef<HTMLButtonElement>(null);
  const busy = answers.busy[item.id];
  const problem = answers.problems[item.id];
  const at = item.decidedAt ? clockText(new Date(item.decidedAt)) : '';
  const always = answers.answered?.id === item.id && answers.answered.always;
  useEffect(() => back.current?.focus(), [item.state]);
  const heading = {
    done: afterYes(item),
    undone: afterUndo(item),
    refused: afterNo(item),
    gone: 'This no longer fits',
    suggested: '',
  }[item.state];
  // what was not done, or was taken back, has another mark than what was done
  const off = item.state !== 'done';
  return (
    <>
      <span className={off ? 'bh-tick is-off' : 'bh-tick'} aria-hidden="true">
        <LineIcon name={off ? 'minus' : 'check'} size={14} />
      </span>
      <div className="bh-words">
        <h3 className="bh-open-title">{heading}</h3>
        {item.state === 'done' && item.decidedBy && (
          <p>
            {item.decidedBy === currentActor() ? 'You' : item.decidedBy} said yes at {at}. The activity of the ticket
            says so, suggested by Board AI.
          </p>
        )}
        {item.state === 'done' && always && (
          <p>
            {fromNowOn(item.kind)}{' '}
            <button type="button" className="bh-why" onClick={onSettings}>
              Change this in Settings
            </button>
          </p>
        )}
        {item.state === 'refused' && <p>{noMeans(item)}</p>}
        {item.state === 'gone' && <p>{item.ticketId} changed meanwhile. Nothing was changed.</p>}
        {problem && (
          <p className="bh-problem" role="alert">
            {problem.text}
          </p>
        )}
        <div className="bh-acts">
          <button ref={back} type="button" className="bh-btn bh-btn-main" onClick={answers.close}>
            Back to the list
          </button>
          {item.state === 'done' && (
            <button type="button" className="bh-btn" aria-disabled={!!busy} onClick={() => !busy && answers.undo(item)}>
              <LineIcon name="undo" size={13} /> {busy ? 'Undoing' : 'Undo'}
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/** One suggestion, opened from "Why?": the reason, what would change, and the answer. */
export function SuggestionOpen({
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
  if (item.state !== 'suggested') {
    const tone = item.state === 'done' || item.state === 'undone' ? 'is-done' : 'is-plain';
    return (
      <section className={`bh-card ${tone} bh-open bh-ended`} data-testid="suggestion-open">
        <Ended item={item} answers={answers} onSettings={onSettings} />
      </section>
    );
  }
  return (
    <section className="bh-card is-need bh-open" data-testid="suggestion-open">
      <div className="bh-top">
        <h3 className="bh-open-title">{question(item)}</h3>
        <button type="button" className="bh-btn" onClick={answers.close}>
          Close
        </button>
      </div>
      <h4 className="bh-part">Why</h4>
      <p>{item.reason}</p>
      <Evidence item={item} onLeave={onLeave} />
      <Ask item={item} canChange={canChange} answers={answers} />
    </section>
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
  useEffect(() => notNow.current?.focus(), []);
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
  return (
    <div className="bh-ask-over" onClick={answers.cancelAsk} role="presentation">
      <div className="bh-ask-box" role="alertdialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h3 className="bh-h">{title}</h3>
        <p>{words}</p>
        {what === 'start' && <span className="bh-plan">Uses your Claude plan</span>}
        <div className="bh-acts">
          <button ref={notNow} type="button" className="bh-btn" onClick={answers.cancelAsk}>
            Not now
          </button>
          <button type="button" className="bh-btn bh-btn-main" onClick={answers.confirmAsk}>
            {yes}
          </button>
        </div>
      </div>
    </div>
  );
}
