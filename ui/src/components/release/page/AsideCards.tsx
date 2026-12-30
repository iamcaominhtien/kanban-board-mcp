/**
 * The card of a set-aside ticket (design/detail/releasepage.md, `releasepage.aside.*`): why it is set aside and what can
 * be done. Where the board asks about it, the answer is its question, with ten seconds to take it back. A card stays and
 * says what happened until the page is loaded again.
 */
import { useEffect, useRef, useState } from 'react';
import { chosenActor } from '../../../api/actorHeader';
import { useTicketQuestions } from '../../../api/questions';
import type { Release, ReleaseTicket } from '../../../types/aiReleases';
import type { Question } from '../../../types/questions';
import { lateLine, useSecondsLeft } from '../../ai/questions/QuestionCard';
import { TenSeconds } from '../../ai/questions/parts';
import { useCardActions } from '../../ai/questions/useCardActions';
import { OWNER } from '../../ai/questions/words';
import { AiAvatar } from '../../ai/aiUi';
import { questionOf } from '../../ai/release/AskedRow';
import { PAUSED_WHY, rowView, who, type Viewer } from '../../ai/release/releaseLogic';
import { Button, Note, TextLink } from '../../ai/release/releaseParts';
import type { ReleaseActions } from '../../ai/release/useReleaseActions';
import { hourWords } from '../../ai/code/checksLogic';
import { isAside, isHeld, pageSaid } from './pageLogic';

type Choice = 'leave' | 'once';
/** What the board's question can be answered with: "Accept anyway" is pressed in Needs you, or through the window. */
type Answer = Choice | 'accept';

const WORDS: Record<Answer, string> = { leave: 'Leave it for later', once: 'Try once more', accept: 'Accept anyway' };
const FAILED: Record<Answer, string> = {
  accept: "Couldn't accept it. Nothing was changed.",
  leave: "Couldn't move it out. Nothing was changed.",
  once: "Couldn't start another try. Nothing was changed.",
};

interface CardProps {
  projectId: string;
  release: Release;
  ticket: ReleaseTicket;
  viewer: Viewer;
  offline: boolean;
  actions: ReleaseActions;
  onAccept: () => void;
  /** The window of "Accept anyway" is open: it says itself why it failed. */
  accepting?: boolean;
}

/** The buttons of a card, and why one of them is off. */
function Answers({
  ticket,
  paused,
  off,
  busy,
  onPick,
  onAccept,
}: Readonly<{
  ticket: ReleaseTicket;
  paused: boolean;
  off: string | null;
  /** The answer on its way. */
  busy: Answer | null;
  onPick: (choice: Choice) => void;
  onAccept: () => void;
}>) {
  const moving = busy === 'leave' ? 'It is being moved out' : null;
  const starting = busy === 'once' ? 'Another try is being started' : null;
  const accepting = busy === 'accept' ? 'It is being accepted' : null;
  const sending = moving ?? starting ?? accepting;
  const held = off ?? sending ?? (paused ? PAUSED_WHY : null);
  return (
    <>
      <div className="rp-page-row-acts">
        <Button primary why={off ?? starting ?? accepting} busy={busy === 'leave'} onClick={() => onPick('leave')}>
          {WORDS.leave}
        </Button>
        <Button why={held} busy={busy === 'once'} onClick={() => onPick('once')}>
          {WORDS.once}
        </Button>
        {/* what cannot join is not accepted: the two branches have to come together first */}
        {ticket.reason?.code !== 'accept_conflict' && (
          <Button why={held} busy={busy === 'accept'} onClick={onAccept}>
            Accept anyway
          </Button>
        )}
      </div>
      {paused && <p className="rp-aside-why">{PAUSED_WHY}</p>}
    </>
  );
}

function Why({ release, ticket, viewer }: Readonly<Pick<CardProps, 'release' | 'ticket' | 'viewer'>>) {
  const view = rowView(ticket, release, viewer);
  return (
    <>
      {view.say.map((line) => (
        <p key={line}>{pageSaid(line)}</p>
      ))}
      {view.list.length > 0 && (
        <ul className="rp-missing">
          {view.list.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </>
  );
}

/** When the board answers for the person; not while the clock stands. */
function goesOnWords(q: Question, paused: boolean): string | null {
  const suggested = q.options.find((o) => o.suggested)?.label;
  if (paused || q.state !== 'open' || !q.defaultAt || !suggested) return null;
  const words = suggested.charAt(0).toLowerCase() + suggested.slice(1);
  return `At ${hourWords(Date.parse(q.defaultAt))} it goes on with the suggestion: ${words}.`;
}

interface AskedProps extends CardProps {
  question: Question;
}

/** A card whose buttons answer the board's question. */
function AskedCard({ question, release, ticket, viewer, offline, onAccept, actions: here }: Readonly<AskedProps>) {
  const actions = useCardActions(question);
  /** An answer from this card: what comes of it is this window's own doing. */
  const answer = (key: string) => {
    here.mine.set(ticket.key, Date.now());
    void actions.send({ key });
  };
  const left = useSecondsLeft(question);
  const paused = release.state === 'paused';
  const buttons = useRef<HTMLDivElement>(null);
  const undone = actions.notice === 'undone' && question.state === 'open';
  useEffect(() => {
    if (undone) buttons.current?.querySelector('button')?.focus();
  }, [undone]);
  const failure = actions.failure?.kind === 'send' ? actions.failure : null;
  const failed = failure?.body.key as Choice | undefined;
  const picked = actions.pending?.key ?? question.answer?.key;
  // only who answered takes it back, and only while this window may and can reach the board
  const mine = question.answeredBy === (chosenActor() ?? OWNER);
  if (question.state === 'answering' && mine && release.canChange && !offline) {
    return (
      <>
        <Why release={release} ticket={ticket} viewer={viewer} />
        <TenSeconds
          words={question.options.find((o) => o.key === picked)?.label ?? ''}
          left={left}
          undoing={actions.undoing}
          onItsWay
          onUndo={() => void actions.undo()}
          focus={actions.answeredHere}
        />
        {actions.failure?.kind === 'undo' && <Note tone="bad">Couldn&apos;t take it back.</Note>}
      </>
    );
  }
  // answered, and the board has not carried it out yet: the choice stays said and nothing else can be pressed
  const waiting =
    question.state === 'answering' ||
    ((question.state === 'answered' || question.state === 'defaulted') && !question.action?.result);
  if (waiting) {
    const choice: Answer = picked === 'once' || picked === 'accept' ? picked : 'leave';
    // leaving is carried out during a pause too; the others start work
    const when = paused && choice !== 'leave' ? 'It starts when the release goes on.' : 'It is being done.';
    return (
      <>
        {actions.notice === 'late' && <Note tone="warn">{lateLine(question)}</Note>}
        <Why release={release} ticket={ticket} viewer={viewer} />
        <p>{`${WORDS[choice]}. ${when}`}</p>
        <Answers ticket={ticket} paused={paused} off={null} busy={choice} onPick={() => {}} onAccept={onAccept} />
      </>
    );
  }
  const goesOn = goesOnWords(question, paused);
  return (
    <>
      {failed && (
        <Note
          tone="bad"
          action={
            <TextLink focus onClick={() => answer(failed)}>
              Try again
            </TextLink>
          }
        >
          {FAILED[failed]}
        </Note>
      )}
      <Why release={release} ticket={ticket} viewer={viewer} />
      {goesOn && <p>{goesOn}</p>}
      {release.canChange && (
        <div className="rp-answers" ref={buttons}>
          <Answers
            ticket={ticket}
            paused={paused}
            off={offline ? 'Not connected' : null}
            busy={(actions.pending?.key as Choice | undefined) ?? null}
            onPick={answer}
            onAccept={onAccept}
          />
        </div>
      )}
    </>
  );
}

/** A card of a ticket the board asks nothing about: its buttons act at once. */
function PlainCard({ release, ticket, viewer, offline, actions, onAccept }: Readonly<CardProps>) {
  const problem = actions.rowProblems[ticket.key];
  const [pressed, setPressed] = useState<Choice>('leave');
  const press = (choice: Choice) => {
    setPressed(choice);
    void (choice === 'leave' ? actions.moveOut(ticket.key) : actions.tryAgain(ticket.key));
  };
  return (
    <>
      {problem && (
        <Note
          tone="bad"
          action={
            problem.again && (
              <TextLink focus onClick={problem.again}>
                Try again
              </TextLink>
            )
          }
        >
          {/* nothing came back: the card has its own words for it */}
          {problem.again ? FAILED[pressed] : problem.text}
        </Note>
      )}
      <Why release={release} ticket={ticket} viewer={viewer} />
      {release.canChange && (
        <Answers
          ticket={ticket}
          paused={release.state === 'paused'}
          off={offline ? 'Not connected' : null}
          busy={null}
          onPick={press}
          onAccept={onAccept}
        />
      )}
    </>
  );
}

/** The answer to the board's newest question about the ticket, when it could not be carried out. */
function failedAnswer(rows: Question[] | undefined, release: Release, ticket: ReleaseTicket): Answer | null {
  const about = rows?.filter(
    (q) => q.ticketId === ticket.key && q.action?.kind === 'release_ticket' && q.action.release === release.key,
  );
  // a later question means the ticket was set aside again: what failed before that is over
  const newest = about?.reduce<Question | undefined>((a, b) => (a && a.askedAt > b.askedAt ? a : b), undefined);
  let key: string | undefined;
  if (newest?.action?.result && newest.action.failed) key = newest.answer?.key ?? 'leave';
  // asked again at once because it failed: the board says so on the new question
  else if (newest?.state === 'open') key = newest.action?.unmet;
  if (!key) return null;
  return key === 'once' || key === 'accept' ? key : 'leave';
}

function AsideCard(props: Readonly<CardProps>) {
  const { projectId, release, ticket, actions, onAccept } = props;
  const { data, isLoading } = useTicketQuestions(projectId, ticket.key);
  const question = questionOf(data, release, ticket);
  const failed = failedAnswer(data, release, ticket);
  const notAccepted = props.accepting ? undefined : actions.acceptProblems[ticket.key];
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!notAccepted) return undefined;
    // after the closing window has handed the focus back to the button that opened it
    const timer = window.setTimeout(() =>
      section.current?.querySelector<HTMLButtonElement>('.rl-note button')?.focus(),
    );
    return () => window.clearTimeout(timer);
  }, [notAccepted]);
  const again = () => {
    if (failed === 'accept') onAccept();
    else void (failed === 'once' ? actions.tryAgain(ticket.key) : actions.moveOut(ticket.key));
  };
  return (
    <section className="rp-aside" data-ticket={ticket.key} aria-label={`Set aside: ${ticket.key}`} ref={section}>
      <div className="rp-aside-head">
        <h2 className="rp-h3">Set aside: {ticket.key}</h2>
        <span aria-hidden="true">
          <AiAvatar size={30} glyph={ticket.work?.glyph} />
        </span>
      </div>
      {failed && (
        <Note
          tone="bad"
          action={
            <TextLink focus onClick={again}>
              Try again
            </TextLink>
          }
        >
          {FAILED[failed]}
        </Note>
      )}
      {notAccepted && (
        <Note tone="bad" action={<TextLink onClick={onAccept}>Try again</TextLink>}>
          {notAccepted}
        </Note>
      )}
      {question && <AskedCard key={question.id} {...props} question={question} />}
      {/* no button that acts at once while it is not known whether the board asks */}
      {!question && !isLoading && <PlainCard {...props} />}
    </section>
  );
}

/** How long after a press here a change of the ticket counts as its outcome: the ten seconds and a few looks. */
const OWN_MS = 60_000;

/** What became of a ticket that had a card on this page. */
type Done = 'left' | 'back' | 'again';

function DoneCard({
  version,
  ticket,
  done,
  offline,
  canChange,
  actions,
}: Readonly<{
  version: string;
  ticket: ReleaseTicket;
  done: Done;
  offline: boolean;
  canChange: boolean;
  actions: ReleaseActions;
}>) {
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // the button that was pressed is gone: the focus goes to what can be done next, else to what came of it. A change
    // that came from elsewhere moves nothing.
    if (Date.now() - (actions.mine.get(ticket.key) ?? 0) > OWN_MS) return;
    const now = document.activeElement;
    if (now !== document.body && !now?.hasAttribute('data-release-title')) return;
    const next = done === 'left' ? head.current?.parentElement?.querySelector('button') : head.current;
    next?.focus();
  }, [done, actions.mine, ticket.key]);
  const [busy, setBusy] = useState(false);
  const problem = actions.rowProblems[ticket.key];
  const retry = () => {
    setBusy(true);
    void actions.tryAgain(ticket.key).finally(() => setBusy(false));
  };
  const said = {
    left: `${ticket.key} moved out of ${version}. Its branch stays.`,
    back: `${ticket.key} is in ${version} again. It waits for its turn.`,
    again: `${ticket.key} is at work, one more try.`,
  }[done];
  return (
    <section className="rp-aside is-done" data-ticket={ticket.key} aria-label={ticket.key}>
      <h2 className="rp-h3" ref={head} tabIndex={-1}>
        {ticket.key}
      </h2>
      <p>{said}</p>
      {done === 'left' && problem && (
        <Note tone="bad" action={problem.again && <TextLink onClick={retry}>Try again</TextLink>}>
          {problem.again ? FAILED.once : problem.text}
        </Note>
      )}
      {done === 'left' && canChange && (
        <div className="rp-page-row-acts">
          <Button why={offline ? 'Not connected' : null} busy={busy} onClick={retry}>
            Try once more
          </Button>
        </div>
      )}
    </section>
  );
}

/** A ticket the board cannot join yet: its reason, as the plain list says it. */
function HeldCard({ ticket, viewer }: Readonly<{ ticket: ReleaseTicket; viewer: Viewer }>) {
  return (
    <section className="rp-aside" data-ticket={ticket.key} aria-label={`Cannot join yet: ${ticket.key}`}>
      <h2 className="rp-h3">Cannot join yet: {ticket.key}</h2>
      {ticket.accepted && <p>{`Accepted by ${who(ticket.accepted.by, viewer.me)}.`}</p>}
      <Note tone="bad">{ticket.reason?.text}</Note>
    </section>
  );
}

/** What a card says once its ticket is not set aside any more; null when the card goes. */
function after(ticket: ReleaseTicket, before: Done | null): Done | null {
  if (ticket.state === 'moved_out') return 'left';
  if (ticket.state === 'in' || ticket.accepted) return null;
  const atWork = ticket.state === 'at_work' || ticket.state === 'checking';
  if (!atWork && (before === 'left' || before === 'back')) return 'back';
  return 'again';
}

/** One card for each ticket set aside, and those of this visit that say what happened. */
export function AsideCards(
  props: Readonly<Omit<CardProps, 'ticket' | 'onAccept'> & { onAccept: (key: string) => void }>,
) {
  const { release, offline, actions, onAccept } = props;
  const [seen, setSeen] = useState<ReadonlyMap<string, Done | null>>(new Map());
  const next = new Map(seen);
  for (const t of release.tickets) {
    if (isAside(t)) next.set(t.key, null);
    else if (seen.has(t.key)) next.set(t.key, after(t, seen.get(t.key) ?? null));
  }
  if (next.size !== seen.size || [...next].some(([key, done]) => seen.get(key) !== done)) setSeen(next);
  // a closed release takes no answer
  if (release.state === 'closed') return null;
  return (
    <>
      {release.tickets.map((ticket) => {
        if (isAside(ticket))
          return <AsideCard key={ticket.key} {...props} ticket={ticket} onAccept={() => onAccept(ticket.key)} />;
        if (isHeld(ticket, release)) return <HeldCard key={ticket.key} ticket={ticket} viewer={props.viewer} />;
        const done = next.get(ticket.key);
        return (
          done && (
            <DoneCard
              key={ticket.key}
              version={release.version}
              ticket={ticket}
              done={done}
              offline={offline}
              canChange={release.canChange}
              actions={actions}
            />
          )
        );
      })}
    </>
  );
}
