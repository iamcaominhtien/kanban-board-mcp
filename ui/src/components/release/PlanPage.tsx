/** The plan of a release as a page (issue #496), drawn from design/detail/plan.html: its tickets and one Approve. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { chosenActor } from '../../api/actorHeader';
import { useOnline } from '../../hooks/useOnline';
import { openSettingsAt } from '../aiteam/settingsLink';
import type { Release, ReleaseTicket } from '../../types/aiReleases';
import { hourWords, personWords } from '../ai/code/checksLogic';
import { LOST, NO_RIGHT } from '../ai/release/releaseLogic';
import { Button, Note, StateChip, TextLink, focusNow } from '../ai/release/releaseParts';
import { NoChecksWindow } from '../ai/release/ReleaseWindows';
import { TicketQuestions } from '../ai/questions/TicketQuestions';
import { NotReadyWindow } from './NotReadyWindow';
import { PlanRow } from './PlanRow';
import { FADE_IN, FRESH, Leaves, RISE, leave, useChange } from './moves';
import {
  FAILED_NOTE,
  GOAL_CHANGED_NOTE,
  NO_TICKET_NOTE,
  NOT_READ_NOTE,
  NOT_STARTED_NOTE,
  TEAM_ASKS,
  TOO_MANY_NOTE,
  WAIT_FOR_BA,
  WAIT_FOR_CHECK,
  confirmWords,
  goalChanged,
  openForPlan,
  planned,
  readingWords,
  saysGoalChanged,
  saysNotRead,
  ticketChip,
  titleChips,
  tooMany,
} from './planLogic';
import { usePlanActions, type PlanActions } from './usePlan';
import './goal.css';
import './plan.css';

/** How long the line about what somebody else did stays. */
const BY_OTHER_MS = 10_000;

/**
 * The name of somebody else who did something while the page is open (with `onOpen`, or a moment before it opened);
 * null again after 10 s. `after` runs then.
 */
function useByOther(by: string | null, at: string | null, onOpen: boolean, after?: () => void): string | null {
  const me = chosenActor() ?? 'user';
  const [shown, setShown] = useState<string | null>(null);
  const seen = useRef(onOpen && at && Date.now() - Date.parse(at) < BY_OTHER_MS ? null : at);
  const then = useRef(after);
  then.current = after;
  useEffect(() => {
    if (at === seen.current) return;
    seen.current = at;
    if (by && at && by !== me) setShown(by);
  }, [by, at, me]);
  useEffect(() => {
    if (!shown) return;
    const timer = globalThis.setTimeout(() => {
      setShown(null);
      then.current?.();
    }, BY_OTHER_MS);
    return () => globalThis.clearTimeout(timer);
  }, [shown, at]);
  return shown;
}

function Working({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <output className="gl-working">
      <span className="ck-spin" />
      {children}
    </output>
  );
}

const Skeleton = () => (
  <div className="gl-stack" aria-busy="true">
    <span className="ck-sr">Loading</span>
    <div className="ck-skel" style={{ width: '80%' }} />
    <div className="ck-skel" style={{ width: '60%' }} />
    <div className="ck-skel" style={{ width: '40%' }} />
  </div>
);

/** What "Read again" was last pressed for: one ticket, or with a null key every unread one. */
type ReadOnceMore = { key: string | null } | null;

/** What the run of the plan is doing, above the tickets. */
function Doing({ release, onceMore }: Readonly<{ release: Release; onceMore: boolean }>) {
  const { state, again, why } = release.planning;
  if (state === 'planning')
    return (
      <>
        <Working>{again ? 'PM and BA are changing the plan' : 'PM and BA are writing the plan'}</Working>
        <p className="gl-muted">
          {again ? 'The tickets you have are kept, and nothing is made twice.' : 'You can close the page.'}
        </p>
        {why && <p className="gl-muted">{why}</p>}
        {!planned(release).length && <Skeleton />}
      </>
    );
  if (state !== 'checking' && state !== 'answering') return null;
  const waits = why && <p className="gl-muted">{why}</p>;
  if (state === 'answering' || goalChanged(release)) return <>{waits}</>;
  const words = readingWords(release, onceMore);
  return (
    <>
      <Working>{words}</Working>
      {!words.endsWith('the new ticket') && (
        <p className="gl-muted">This run only reads: it changes no ticket and no file.</p>
      )}
      {waits}
    </>
  );
}

/** The PM or the reader asks the owner: the question opens above the tickets. */
function TeamAsks({ release }: Readonly<{ release: Release }>) {
  const [open, setOpen] = useState(false);
  const { asksRunId } = release.planning;
  if (!asksRunId) return null;
  return (
    <div className="gl-stack">
      <p>{TEAM_ASKS}</p>
      <div className="gl-row">
        <StateChip chip={{ text: 'Waits for your answer', tone: 'warn' }} mark="asks" />
        <Button small onClick={() => setOpen((was) => !was)}>
          Answer
        </Button>
      </div>
      {open && <TicketQuestions projectId={release.projectId} ticketId={release.key} runId={asksRunId} />}
    </div>
  );
}

/** The lines that say what happened to the plan. */
function Notes({
  release,
  actions,
  approvedBy,
  changedBy,
  canAct,
  adding,
  onReadAgain,
}: Readonly<{
  release: Release;
  actions: PlanActions;
  approvedBy: string | null;
  changedBy: string | null;
  canAct: boolean;
  adding: boolean;
  onReadAgain: (key: string | null) => void;
}>) {
  const { problem } = actions;
  const { state, why } = release.planning;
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
          {problem.text}
        </Note>
      )}
      {approvedBy && <Note>{personWords(approvedBy)} approved the plan just now.</Note>}
      {changedBy && (
        <Leaves>
          <Note>Changed by {personWords(changedBy)} just now.</Note>
        </Leaves>
      )}
      {saysGoalChanged(release) && <Note>{GOAL_CHANGED_NOTE}</Note>}
      {state === 'failed' && <Note tone="bad">{FAILED_NOTE}</Note>}
      {state === 'idle' && !adding && !planned(release).length && openForPlan(release) && (
        <Note tone="warn">{NO_TICKET_NOTE}</Note>
      )}
      {saysNotRead(release) && (
        <Note tone="warn" action={canAct && <TextLink onClick={() => onReadAgain(null)}>Read again</TextLink>}>
          {release.planning.readFailed ? NOT_READ_NOTE : NOT_STARTED_NOTE}
        </Note>
      )}
      {state === 'idle' && why && <Note tone="warn">{why}</Note>}
      {tooMany(release) && <Note tone="warn">{TOO_MANY_NOTE}</Note>}
    </>
  );
}

/** As much of a ticket's one sentence as the field takes. */
const LONGEST_TITLE = 200;

/** "Add a ticket" and its one field. */
function AddTicket({
  busy,
  off,
  onAdd,
  onOpen,
}: Readonly<{
  busy: boolean;
  off: string | null;
  onAdd: (title: string) => Promise<boolean>;
  onOpen: (open: boolean) => void;
}>) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  /** The form was closed: what opened it takes the focus back. */
  const [closed, setClosed] = useState(false);
  const show = (next: boolean) => {
    setOpen(next);
    onOpen(next);
    if (next) return;
    setTitle('');
    setClosed(true);
  };
  const add = async () => {
    if (!title.trim() || off) return;
    if (await onAdd(title.trim())) show(false);
  };
  if (!open)
    return (
      <div className="gl-row">
        <TextLink focus={closed} onClick={() => show(true)}>
          Add a ticket
        </TextLink>
      </div>
    );
  return (
    <Leaves grows>
      <form
        className="gl-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <label className="rl-label">
          <span>The ticket in one sentence</span>
          <input
            className="rl-field"
            ref={focusNow}
            autoComplete="off"
            maxLength={LONGEST_TITLE}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
              // Esc leaves the form, not the page
              e.preventDefault();
              e.stopPropagation();
              show(false);
            }}
          />
        </label>
        {title.length >= LONGEST_TITLE && <p className="gl-muted">A title holds {LONGEST_TITLE} characters here.</p>}
        <div className="gl-row">
          <Button primary small submit busy={busy} why={title.trim() ? off : 'Write the ticket in one sentence first.'}>
            Add the ticket
          </Button>
          <Button small onClick={() => show(false)}>
            Cancel
          </Button>
        </div>
      </form>
    </Leaves>
  );
}

/** What keeps the plan from being planned again while a run is on it. */
const BUSY_WITH: Partial<Record<Release['planning']['state'], string>> = {
  checking: WAIT_FOR_CHECK,
  answering: WAIT_FOR_BA,
};

/** Whether "Stop" is offered under Approve: the BA writes, or the reader waits to start or for an answer. */
function canStopReading({ state, why, asksRunId }: Release['planning']): boolean {
  if (state === 'answering') return true;
  return state === 'checking' && !!(why || asksRunId);
}

/** The right column's buttons: Stop while the team works, Plan it again, Approve. */
function Acts({
  release,
  actions,
  off,
  adding,
  onApprove,
  onStop,
}: Readonly<{
  release: Release;
  actions: PlanActions;
  off: string | null;
  adding: boolean;
  onApprove: () => void;
  onStop: () => void;
}>) {
  const { state } = release.planning;
  const busy = actions.busy.has('approve');
  const approving = useRef<HTMLDivElement>(null);
  useChange(approving, busy, () => FADE_IN);
  const planAgain = (primary: boolean, why: string | null) => (
    <Button primary={primary} busy={actions.busy.has('plan')} why={why} onClick={() => void actions.plan()}>
      Plan it again
    </Button>
  );
  const stop = (
    <div className="gl-row">
      <Button icon="stop" busy={actions.busy.has('stop')} why={off} onClick={onStop}>
        Stop
      </Button>
    </div>
  );
  if (state === 'planning') return stop;
  const none = !planned(release).length && state === 'idle';
  if (none && adding) return null;
  if (state === 'failed' || none) return <div className="gl-stack gl-plan">{planAgain(true, off)}</div>;
  // the BA's writing does not hold up Approve: the person is asked first, as for any ticket that is not ready
  const why = off ?? (state === 'checking' ? WAIT_FOR_CHECK : (release.blocked?.text ?? null));
  return (
    <div className="gl-stack">
      {state === 'checking' && goalChanged(release) && <Working>{readingWords(release)}</Working>}
      <div className="gl-stack gl-plan" ref={approving}>
        <Button primary busy={busy} why={why} onClick={onApprove}>
          Approve
        </Button>
      </div>
      {!busy && !off && why && (
        <p className="gl-muted">
          {why}{' '}
          {release.blocked?.code === 'no_folder' && state !== 'checking' && (
            <TextLink onClick={() => openSettingsAt({ page: 'ai', setting: 'ai-repos' })}>Open the setting</TextLink>
          )}
        </p>
      )}
      {planAgain(false, off ?? BUSY_WITH[state] ?? null)}
      <p className="gl-muted">{busy ? 'The release is being approved.' : 'You approve once. Then the team starts.'}</p>
      {canStopReading(release.planning) && stop}
    </div>
  );
}

/** The tickets of the plan, each with what can be done with it as the plan stands. */
function Tickets({
  release,
  actions,
  editable,
  off,
  added,
  onceMore,
  onReadAgain,
  onOpenTicket,
}: Readonly<{
  release: Release;
  actions: PlanActions;
  editable: boolean;
  off: string | null;
  /** A ticket was added here: the last one of the list takes the focus. */
  added: boolean;
  onceMore: ReadOnceMore;
  onReadAgain: (key: string | null) => void;
  onOpenTicket: (key: string) => void;
}>) {
  const tickets = planned(release);
  const { state, again } = release.planning;
  const list = useRef<HTMLOListElement>(null);
  const taken = tickets.filter((t) => t.ready?.accepted).length;
  useChange(list, `${state} ${taken}`, (before) => {
    // the first tickets rise into place; tickets a new planning changed stand out for a moment
    if (!before.startsWith('planning') || state !== 'checking') return FADE_IN;
    return again ? FRESH : RISE;
  });
  if (!tickets.length) return null;
  const changed = goalChanged(release);
  // while the line above says the tickets were not read, nothing is accepted and no ticket has a link of its own
  const canAccept = editable && !changed && state !== 'planning' && !saysNotRead(release);
  const canRead = editable && !off && state === 'idle' && !saysNotRead(release);

  const row = (ticket: ReleaseTicket, index: number) => {
    const { ready } = ticket;
    const unread = !!ready && !ready.read && !ready.missing.length;
    const unknown = state === 'planning' || (state === 'failed' && !ready?.read);
    return (
      <PlanRow
        key={ticket.key}
        ticket={ticket}
        number={index + 1}
        chip={ticketChip(ticket, release)}
        projectId={release.projectId}
        releaseKey={release.key}
        quiet={unknown}
        canAccept={canAccept}
        off={off}
        accepting={actions.busy.has(`accept-${ticket.key}`)}
        byHand={editable && changed}
        onReadAgain={canRead && unread ? () => onReadAgain(ticket.key) : null}
        readingOnceMore={onceMore?.key === ticket.key && !!ready?.reading}
        takeFocus={added && index === tickets.length - 1}
        onOpen={() => onOpenTicket(ticket.key)}
        onAccept={() => void actions.accept(ticket.key)}
      />
    );
  };
  return (
    <ol className="pl-list" ref={list}>
      {tickets.map((ticket, index) => row(ticket, index))}
    </ol>
  );
}

/** The window "Approve" opens first: about the tickets, or about a project with nothing to check with. */
function ApproveWindows({ release, actions }: Readonly<{ release: Release; actions: PlanActions }>) {
  const close = () => actions.setAsking(null);
  if (actions.asking === 'checks')
    return <NoChecksWindow onClose={close} onApprove={() => void actions.approve(true)} />;
  if (actions.asking !== 'tickets') return null;
  return <NotReadyWindow quick release={release} onClose={close} onApprove={() => void actions.approve(false, true)} />;
}

/** Whether "Add a ticket" is offered: a draft the person can change, with nothing running or unread on it. */
function canAddTo(release: Release, editable: boolean): boolean {
  const { state } = release.planning;
  if (!editable || release.state !== 'draft') return false;
  if (state !== 'idle' && state !== 'answering') return false;
  return !planned(release).some((t) => t.ready && !t.ready.accepted && !t.ready.read);
}

/** Why a form that is already open cannot send now; null when a ticket may be added. */
function heldAdding(release: Release, editable: boolean): string | null {
  if (canAddTo(release, editable)) return null;
  const { state } = release.planning;
  if (state === 'planning') return 'Wait for the team';
  return state === 'checking' ? WAIT_FOR_CHECK : 'A ticket cannot be added now.';
}

interface PlanPageProps {
  release: Release;
  /** When the board last answered, as milliseconds. */
  since: number;
  /** The board did not answer the last time it was asked. */
  lost?: boolean;
  nav: ReactNode;
  onOpenTicket: (key: string) => void;
  /** The release was approved: its own page is next. */
  onApproved: () => void;
  /** The first planning was stopped: the goal is next. */
  onStopped: () => void;
}

/** The plan page of one release: the tickets on the left, the goal and Approve on the right. */
export function PlanPage({
  release,
  since,
  lost = false,
  nav,
  onOpenTicket,
  onApproved,
  onStopped,
}: Readonly<PlanPageProps>) {
  const page = useRef<HTMLDivElement>(null);
  const leaving = useRef(false);
  /** The page fades before another screen takes its place. */
  const leavePage = (to: () => void) => {
    leaving.current = true;
    leave(page.current, () => {
      leaving.current = false;
      to();
    });
  };
  const actions = usePlanActions(release.key, () => leavePage(onApproved));
  // the browser may be on the network while the board does not answer
  const online = useOnline() && !lost;
  const [onceMore, setOnceMore] = useState<ReadOnceMore>(null);
  const checking = release.planning.state === 'checking';
  const wasChecking = useRef(checking);
  useEffect(() => {
    if (wasChecking.current && !checking) setOnceMore(null);
    wasChecking.current = checking;
  }, [checking]);
  const readAgain = async (key: string | null) => {
    if (await actions.check()) setOnceMore({ key });
  };
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  /** A form that opens takes the focus: no ticket that arrives later is to take it from there. */
  const openForm = (open: boolean) => {
    setAdding(open);
    if (open) setAdded(false);
  };
  // while the person is writing a ticket, somebody else's approval does not turn the page
  const approvedBy = useByOther(release.approvedBy, release.approvedAt, false, () => {
    if (!adding) leavePage(onApproved);
  });
  const changedBy = useByOther(release.changed?.by ?? null, release.changed?.at ?? null, true);

  const off = online ? null : LOST;
  // a page that is on its way out does not come in again
  useChange(page, release.planning.state === 'planning', () => (leaving.current ? null : FADE_IN));
  const editable = release.canChange && openForPlan(release);

  const approve = () => {
    if (confirmWords(release)) actions.setAsking('tickets');
    else void actions.approve(false, false);
  };
  const add = async (title: string) => {
    setAdded(false);
    setOnceMore(null);
    const done = await actions.add(title);
    setAdded(done);
    return done;
  };
  const stop = async () => {
    // the first planning goes back to the goal; a change of the plan, and a stop of what reads it, stay
    const { again, state } = release.planning;
    const leaves = state === 'planning' && !again;
    // said before the answer is drawn: the page is not to come in while it goes
    if (leaves) leaving.current = true;
    const done = await actions.stop();
    if (leaves && done) leavePage(onStopped);
    else if (leaves) leaving.current = false;
  };

  return (
    <div className="gl-home" ref={page}>
      <div className="gl-head">
        {!online && (
          <Leaves>
            <Note tone="warn">Not connected. This is what the board last said, at {hourWords(since)}.</Note>
          </Leaves>
        )}
        {!release.canChange && (
          <Leaves>
            <Note icon="lock">{NO_RIGHT}</Note>
          </Leaves>
        )}
        {nav}
        <div className="gl-title">
          <h1>The plan of release {release.version}</h1>
          <span className="gl-row">
            {titleChips(release).map((chip) => (
              <StateChip key={chip.text} chip={chip} mark={chip.text} />
            ))}
          </span>
        </div>
      </div>
      <div className="gl-main">
        <Notes
          release={release}
          actions={actions}
          approvedBy={approvedBy}
          changedBy={changedBy}
          canAct={editable && !off}
          adding={adding}
          onReadAgain={(key) => void readAgain(key)}
        />
        <Doing release={release} onceMore={!!onceMore} />
        <TeamAsks release={release} />
        <Tickets
          release={release}
          actions={actions}
          editable={editable}
          off={off}
          added={added}
          onceMore={onceMore}
          onReadAgain={(key) => void readAgain(key)}
          onOpenTicket={onOpenTicket}
        />
        {/* an open form stays whatever somebody else does: its words are the person's */}
        {(adding || canAddTo(release, editable)) && (
          <AddTicket
            busy={actions.busy.has('add')}
            off={off ?? heldAdding(release, editable)}
            onAdd={add}
            onOpen={openForm}
          />
        )}
      </div>
      <div className="gl-side">
        <div className="gl-stack">
          <h2 className="gl-label">The goal</h2>
          <p className="pl-goal">{release.goal.goal}</p>
          <p className="gl-muted">The first ticket is the thinnest slice that works.</p>
        </div>
        {editable && (
          <Acts
            release={release}
            actions={actions}
            off={off}
            adding={adding}
            onApprove={approve}
            onStop={() => void stop()}
          />
        )}
      </div>
      <ApproveWindows release={release} actions={actions} />
    </div>
  );
}
