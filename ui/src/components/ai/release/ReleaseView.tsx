import { useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { chosenActor } from '../../../api/actorHeader';
import { useRelease } from '../../../api/aiReleases';
import { useOnline } from '../../../hooks/useOnline';
import type { Ticket } from '../../../types';
import type { Release } from '../../../types/aiReleases';
import { openNeedsYou } from '../../aiteam/runLink';
import { openSettingsAt } from '../../aiteam/settingsLink';
import { LineIcon } from '../../ui/LineIcon';
import { AiBoardContext, useNow } from '../aiUi';
import { requestAnswerFocus } from '../answerFocus';
import { hourWords } from '../code/checksLogic';
import { Fold, Leaving } from '../code/checksMotion';
import { NotReadyWindow } from '../../release/NotReadyWindow';
import {
  ADD_FIRST,
  APPROVING,
  LOST,
  NO_RIGHT,
  NO_TICKETS,
  PAUSING,
  releaseChip,
  STOPPING,
  closedNote,
  countWords,
  isEnded,
  pauseWords,
  rowView,
  standingOf,
  type RowAction,
  type Standing,
} from './releaseLogic';
import { Button, Note, StateChip, TextLink } from './releaseParts';
import { AskedRow } from './AskedRow';
import { BeforeGo } from './BeforeGo';
import { AcceptWindow, AddWindow, CloseWindow, NoChecksWindow, StopWindow, openCommands } from './ReleaseWindows';
import { useJustNow } from './useJustNow';
import { useReleaseActions, type ReleaseActions } from './useReleaseActions';

export type Asking = { what: 'close' } | { what: 'stop' } | { what: 'add' } | { what: 'accept'; ticket: string } | null;

const SKELETON = (
  <div className="rl-stack" aria-busy="true">
    <span className="ck-sr">Loading</span>
    <div className="ck-skel" style={{ width: '80%' }} />
    <div className="ck-skel" style={{ width: '60%' }} />
    <div className="ck-skel" style={{ width: '40%' }} />
  </div>
);

/** The buttons of the release: what its state allows, each with why it is off. */
export function HeadButtons({
  release,
  offline,
  actions,
  onApprove,
  onAsk,
}: Readonly<{
  release: Release;
  offline: boolean;
  actions: ReleaseActions;
  onApprove: () => void;
  onAsk: (asking: Asking) => void;
}>) {
  const { state, pauseReason, blocked } = release;
  const approving = actions.busy === 'approve';
  const approves = state === 'draft' || (state === 'paused' && pauseReason?.code === 'goal');
  const lost = offline ? LOST : null;
  const others = approving ? APPROVING : lost;
  const { busy } = actions;
  const nothingLeft = release.tickets.every((t) => t.state === 'moved_out') ? ADD_FIRST : null;
  return (
    <>
      {approves && (
        <Button primary busy={approving} why={lost ?? blocked?.text} onClick={onApprove}>
          Approve
        </Button>
      )}
      {state === 'paused' && !approves && (
        <Button primary busy={actions.busy === 'go-on'} why={lost ?? nothingLeft} onClick={() => void actions.goOn()}>
          Go on
        </Button>
      )}
      {state === 'running' && (
        <>
          <Button
            icon="pause"
            busy={busy === 'pause'}
            why={lost ?? (busy === 'stop' ? STOPPING : null)}
            onClick={() => void actions.pause()}
          >
            Pause
          </Button>
          <Button
            icon="stop"
            busy={busy === 'stop'}
            why={lost ?? (busy === 'pause' ? PAUSING : null)}
            onClick={() => onAsk({ what: 'stop' })}
          >
            Stop
          </Button>
        </>
      )}
      <Button icon="plus" why={others} onClick={() => onAsk({ what: 'add' })}>
        Add ticket
      </Button>
      <Button why={others} onClick={() => onAsk({ what: 'close' })}>
        Close
      </Button>
    </>
  );
}

/** The one line that says why the release is where it is, and where to go. */
function headNote(
  release: Release,
  me: string,
  teams: ReactNode,
  signIn: ReactNode,
  turnFoldersOn: () => void,
): ReactNode {
  const { state, blocked, pauseReason } = release;
  if (state === 'closed') return <Note icon={release.approvedAt ? 'branch' : 'minus'}>{closedNote(release, me)}</Note>;
  if (state === 'paused') {
    const links: Partial<Record<string, ReactNode>> = {
      team: teams,
      no_team: teams,
      team_unwell: pauseReason?.text.includes('is signed out') ? signIn : teams,
      could_not_run: <TextLink onClick={openCommands}>Open the commands</TextLink>,
    };
    return (
      <Note tone="warn" icon="pause" action={links[pauseReason?.code ?? '']}>
        {pauseWords(release, me)}
      </Note>
    );
  }
  if (state === 'draft' && blocked && blocked.code !== 'no_tickets') {
    const turnOn = <TextLink onClick={turnFoldersOn}>Turn it on</TextLink>;
    return <Note action={blocked.code === 'no_folder' ? turnOn : undefined}>{blocked.text}</Note>;
  }
  return null;
}

/** Takes the person to the list before Go, under the tickets. */
function toBeforeGo() {
  const head = document.getElementById('before-go-head');
  head?.scrollIntoView?.({ block: 'start' });
  head?.focus({ preventScroll: true });
}

/** The states in which the list before Go is part of the page. */
const GOES_OUT = new Set(['running', 'paused', 'ready', 'handed_over', 'released']);

/** What goes on in a release that is on its way, and why nothing new starts. */
export function StandingLines({
  standing,
  quiet,
  onAnswer,
  ready,
  page = false,
}: Readonly<{
  standing: Standing;
  quiet: boolean;
  onAnswer: () => void;
  ready: boolean;
  /** As the release page draws it: the chip first, and "Answer" as a link in the line. */
  page?: boolean;
}>) {
  const { note, strong, line, asks } = standing;
  const keep = (
    <TextLink onClick={() => openSettingsAt({ page: 'ai', setting: 'ai-alone' })}>Change what you keep</TextLink>
  );
  const answer = page && asks && !quiet ? <TextLink onClick={onAnswer}>Answer</TextLink> : undefined;
  let action = note?.link === 'keep' ? keep : undefined;
  action ??= answer;
  return (
    <>
      {page && asks && <StateChip chip={{ text: 'Waits for your answer', tone: 'warn' }} mark="asks" />}
      {page && strong && <StateChip chip={{ text: strong, tone: 'work', icon: 'pause' }} mark="rests" />}
      {note && (
        <Note tone={note.tone} icon={note.icon} action={action}>
          {note.text}
        </Note>
      )}
      {!page && asks && (
        <div className="rl-line">
          <StateChip chip={{ text: 'Waits for your answer', tone: 'warn' }} mark="asks" />
          {!quiet && (
            <Button small onClick={onAnswer}>
              Answer
            </Button>
          )}
        </div>
      )}
      {!page && strong && (
        <p>
          <b>{strong}</b>
        </p>
      )}
      {line && (
        <p>
          {line} {ready && <TextLink onClick={toBeforeGo}>Before it goes out</TextLink>}
        </p>
      )}
    </>
  );
}

/** What stands above the list: no connection, no right, what failed, and why the release stands where it does. */
export function Notes({
  release,
  offline,
  since,
  me,
  actions,
}: Readonly<{ release: Release; offline: boolean; since: number; me: string; actions: ReleaseActions }>) {
  const { openAiPage, openAiTab } = useContext(AiBoardContext);
  const { headProblem } = actions;
  const teams = <TextLink onClick={() => openAiPage?.()}>Open the teams</TextLink>;
  const signIn = <TextLink onClick={() => openAiTab?.('accounts')}>Sign in</TextLink>;
  const what = headNote(release, me, teams, signIn, () => void actions.turnFoldersOn(release.projectId));
  const retry = headProblem?.again && (
    <TextLink focus onClick={headProblem.again}>
      Try again
    </TextLink>
  );
  // it could not go on because the team is still gone
  const gone = release.state === 'paused' && ['team', 'no_team'].includes(release.pauseReason?.code ?? '');
  return (
    <>
      <Fold show={offline}>
        <Note tone="warn">Not connected. This is what the board last said, at {hourWords(since)}.</Note>
      </Fold>
      <Fold show={!release.canChange && !offline}>
        <Note icon="lock">{NO_RIGHT}</Note>
      </Fold>
      <Fold show={!!headProblem}>
        <Note tone="bad" action={retry || (gone && teams)}>
          {headProblem?.text}
        </Note>
      </Fold>
      <Fold show={!!what && !headProblem}>{what}</Fold>
    </>
  );
}

/**
 * When the control that had the focus leaves the page, the focus goes to the title of its ticket, or to the title of
 * the release: never to the top of the page.
 */
export function useKeptFocus(root: RefObject<HTMLElement | null>) {
  const last = useRef<{ el: HTMLElement; row: string | null } | null>(null);
  useLayoutEffect(() => {
    const was = last.current;
    if (!was || !root.current) return;
    const gone = !was.el.isConnected || !!was.el.closest('[inert]');
    const now = document.activeElement;
    if (!gone || (now && now !== document.body && now !== was.el)) return;
    last.current = null;
    focusTitle(root.current, was.row);
  });
  return (e: { target: EventTarget }) => {
    const el = e.target as HTMLElement;
    if (!root.current?.contains(el)) return;
    last.current = { el, row: el.closest<HTMLElement>('[data-row]')?.dataset.row ?? null };
  };
}

function focusTitle(root: HTMLElement, row: string | null) {
  const title = row && root.querySelector<HTMLElement>(`[data-row-title="${CSS.escape(row)}"]`);
  (title || root.querySelector<HTMLElement>('[data-release-title]'))?.focus();
}

/**
 * The windows a release asks with: no checks, not every ticket ready, stop, close, add and accept. `onDone` is told
 * which ticket was added or accepted, once its window is closed.
 */
export function ReleaseDialogs({
  release,
  allTickets,
  actions,
  asking,
  setAsking,
  onDone,
}: Readonly<{
  release: Release;
  allTickets: Ticket[];
  actions: ReleaseActions;
  asking: Asking;
  setAsking: (asking: Asking) => void;
  onDone: (key: string) => void;
}>) {
  const me = chosenActor() ?? 'user';
  const accepting = asking?.what === 'accept' ? asking.ticket : null;
  const taken = release.tickets.find((t) => t.key === accepting);
  // the answer comes when the ticket has joined; the window closes as soon as the board has the word
  if (accepting && taken && (taken.accepted || taken.state === 'in')) {
    setAsking(null);
    onDone(accepting);
  }
  const closeWindow = () => setAsking(null);
  const add = async (key: string) => {
    const why = await actions.add(key);
    if (!why) {
      setAsking(null);
      onDone(key);
    }
    return why;
  };
  const close = async () => {
    const why = await actions.close();
    if (!why) setAsking(null);
    return why;
  };
  return (
    <>
      {actions.askChecks && <NoChecksWindow onClose={actions.forget} onApprove={() => void actions.approve(true)} />}
      {actions.askTickets && (
        <NotReadyWindow
          release={release}
          onClose={actions.forget}
          onApprove={() => void actions.approve(false, true)}
        />
      )}
      {asking?.what === 'stop' && release.state === 'running' && (
        <StopWindow
          release={release}
          onClose={closeWindow}
          onStop={() => {
            closeWindow();
            void actions.stop();
          }}
        />
      )}
      {asking?.what === 'close' && <CloseWindow release={release} onClose={closeWindow} onConfirm={close} />}
      {asking?.what === 'add' && (
        <AddWindow release={release} allTickets={allTickets} onClose={closeWindow} onAdd={add} />
      )}
      {taken && accepting && (
        <AcceptWindow
          release={release}
          ticket={taken}
          me={me}
          onClose={closeWindow}
          onAccept={(reason, heldMark) => actions.accept(accepting, reason, heldMark)}
        />
      )}
    </>
  );
}

interface ReleaseViewProps {
  /** The ticket of the release. */
  ticket: Ticket;
  allTickets: Ticket[];
  onOpenTicket: (key: string) => void;
  /** The goal and the criteria, above the list. */
  children?: ReactNode;
  /** The column beside them. */
  side?: ReactNode;
}

/**
 * A release (design/detail/release.md): its state and its buttons, the line that says why it stands where it does, and
 * its tickets, each with how far it is. The board writes all of it; a person approves, adds, accepts, moves out, closes.
 */
export function ReleaseView({ ticket, allTickets, onOpenTicket, children, side }: Readonly<ReleaseViewProps>) {
  const query = useRelease(ticket.id);
  const online = useOnline();
  const actions = useReleaseActions(ticket.id);
  const [asking, setAsking] = useState<Asking>(null);
  const [retrying, setRetrying] = useState(false);
  const [waited, setWaited] = useState(false);
  if (!waited && query.isPending) setWaited(true);
  const root = useRef<HTMLDivElement>(null);
  const onFocus = useKeptFocus(root);
  const release = query.data;
  const justNow = useJustNow(release, actions.mine);
  const now = useNow(60_000);
  const [toFocus, setToFocus] = useState<string | null>(null);
  // a ticket that was added gets the focus once its row is there; one that is accepted, once its window is closed
  useLayoutEffect(() => {
    if (!toFocus || asking || !root.current || !release?.tickets.some((t) => t.key === toFocus)) return;
    setToFocus(null);
    focusTitle(root.current, toFocus);
  }, [toFocus, asking, release]);
  if (!release) {
    const retry = async () => {
      setRetrying(true);
      await query.refetch();
      setRetrying(false);
    };
    const lost = query.isError && !retrying;
    return (
      <Frame>
        <header className="rl-head">
          <h1 className="rl-title">{ticket.title}</h1>
        </header>
        <div className="rl-body">
          {lost ? (
            <Note
              tone="bad"
              action={
                <TextLink focus onClick={() => void retry()}>
                  Try again
                </TextLink>
              }
            >
              Couldn&apos;t load the release.
            </Note>
          ) : (
            SKELETON
          )}
          {lost && <Leaving>{SKELETON}</Leaving>}
        </div>
      </Frame>
    );
  }

  const me = chosenActor() ?? 'user';
  const offline = !online || query.isError;
  const quiet = offline || !release.canChange;
  const viewer = { me, now: Math.max(now, query.dataUpdatedAt), quiet };
  const onApprove = () => {
    // a new press asks again: what an earlier window was told does not carry over
    actions.forget();
    if (release.noChecks) actions.setAskChecks(true);
    else void actions.approve(false);
  };
  const onAction = (key: string) => (action: RowAction) => {
    if (action === 'accept') setAsking({ what: 'accept', ticket: key });
    else if (action === 'leave') void actions.moveOut(key);
    else void actions.tryAgain(key);
  };
  const answer = (key: string) => {
    onOpenTicket(key);
    requestAnswerFocus(key);
  };
  const list = release.tickets.length ? (
    <ul className="rl-tickets" key="list">
      {release.tickets.map((t) => (
        <AskedRow
          key={t.key}
          projectId={ticket.projectId}
          release={release}
          ticket={t}
          view={rowView(t, release, viewer)}
          justNow={justNow[t.key] ?? null}
          problem={actions.rowProblems[t.key] ?? null}
          onOpen={() => onOpenTicket(t.key)}
          onAnswer={() => answer(t.key)}
          onAction={onAction(t.key)}
        />
      ))}
    </ul>
  ) : (
    <p className="rl-muted rl-empty" key="empty">
      {NO_TICKETS}
    </p>
  );
  const buttons = release.canChange && !isEnded(release);

  return (
    <Frame rootRef={root} onFocus={onFocus} fresh={waited}>
      <header className="rl-head">
        <span className="rl-flag">
          <LineIcon name="flag" size={16} color="#6D5DD3" />
        </span>
        <div className="rl-grow rl-stack">
          <div>
            <h1 className="rl-title" data-release-title tabIndex={-1}>
              {release.title}
            </h1>
            <p className="rl-muted rl-second">
              <span className="rl-mono">{release.key}</span> · Release {release.version}, branch{' '}
              <span className="rl-mono">{release.branch}</span>
            </p>
          </div>
          <div className="rl-line">
            <StateChip chip={releaseChip(release)} mark={release.state} />
            <span className="rl-muted">{countWords(release)}</span>
            {release.prNumber && release.prUrl && (
              <a className="rl-link" href={release.prUrl} target="_blank" rel="noreferrer">
                Pull request #{release.prNumber}
              </a>
            )}
          </div>
        </div>
        {buttons && (
          <div className="rl-acts rl-head-acts" key={release.state}>
            <HeadButtons
              release={release}
              offline={offline}
              actions={actions}
              onApprove={onApprove}
              onAsk={setAsking}
            />
          </div>
        )}
      </header>
      <div className="rl-body">
        {waited && <Leaving>{SKELETON}</Leaving>}
        <Notes release={release} offline={offline} since={query.dataUpdatedAt} me={me} actions={actions} />
        <StandingLines
          standing={standingOf(release, viewer.now)}
          quiet={quiet}
          onAnswer={openNeedsYou}
          ready={release.state === 'ready'}
        />
        <div className="rl-page">
          <div className="rl-main">
            {children}
            <section>
              <h2 className="rl-caps">Tickets</h2>
              {list}
            </section>
            {GOES_OUT.has(release.state) && <BeforeGo releaseKey={ticket.id} onOpenTicket={onOpenTicket} />}
          </div>
          {side}
        </div>
      </div>
      <ReleaseDialogs
        release={release}
        allTickets={allTickets}
        actions={actions}
        asking={asking}
        setAsking={setAsking}
        onDone={setToFocus}
      />
    </Frame>
  );
}

function Frame({
  children,
  rootRef,
  onFocus,
  fresh = false,
}: Readonly<{
  children: ReactNode;
  rootRef?: RefObject<HTMLDivElement | null>;
  onFocus?: (e: { target: EventTarget }) => void;
  /** It takes the place of the loading page. */
  fresh?: boolean;
}>) {
  return (
    <div
      className={`rl rl-window${fresh ? ' rl-window-fresh' : ''}`}
      ref={rootRef as RefObject<HTMLDivElement>}
      onFocusCapture={onFocus}
    >
      {children}
    </div>
  );
}
