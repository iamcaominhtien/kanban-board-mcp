/**
 * The page of a release from "Running" on (design/detail/releasepage.md, board `AutoRelease`): the goal and the road in
 * its head, the tickets by story and the pictures on the left, and on the right what needs the person, the list before
 * Go, the choices and Go.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { chosenActor } from '../../../api/actorHeader';
import { useRelease } from '../../../api/aiReleases';
import { useOnline } from '../../../hooks/useOnline';
import type { Ticket } from '../../../types';
import type { Release } from '../../../types/aiReleases';
import { openNeedsYou } from '../../aiteam/runLink';
import { useNow } from '../../ai/aiUi';
import { ChosenForYou } from '../../ai/rules/ChosenForYou';
import { BeforeGo, type BeforeGoParts } from '../../ai/release/BeforeGo';
import { countWords, isEnded, PAUSED_WHY, RELEASE_CHIP, standingOf } from '../../ai/release/releaseLogic';
import { Button, Note, StateChip, TextLink } from '../../ai/release/releaseParts';
import {
  HeadButtons,
  Notes,
  ReleaseDialogs,
  StandingLines,
  useKeptFocus,
  type Asking,
} from '../../ai/release/ReleaseView';
import { useReleaseActions, type ReleaseActions } from '../../ai/release/useReleaseActions';
import { AsideCards } from './AsideCards';
import { usePictureFocus } from './focusPicture';
import { groups, road } from './pageLogic';
import { QuestionsLine } from './QuestionsLine';
import { Road } from './Road';
import { TicketGroups } from './TicketGroups';
import '../goal.css';
import '../../ai/release/release.css';
import './page.css';

/** How long "KAN-208 joined just now." stays. */
const JOINED_MS = 10_000;

/** The goal in three lines, and all of it on demand. */
function Goal({ text }: Readonly<{ text: string }>) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [all, setAll] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || all) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [text, all]);
  return (
    <>
      <p className={all ? 'rp-goal' : 'rp-goal is-clamped'} ref={ref}>
        {text}
      </p>
      {long && (
        <button type="button" className="rp-head-link" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show less' : 'Show all'}
        </button>
      )}
    </>
  );
}

function Head({
  release,
  nav,
  offline,
  actions,
  onAsk,
}: Readonly<{
  release: Release;
  nav: ReactNode;
  offline: boolean;
  actions: ReleaseActions;
  onAsk: (asking: Asking) => void;
}>) {
  const approve = () => {
    actions.forget();
    if (release.noChecks) actions.setAskChecks(true);
    else void actions.approve(false);
  };
  return (
    <header className="rp-head">
      <div className="rp-head-words">
        {nav}
        <div className="rp-sub">
          <span>
            Release {release.version}, branch <span className="rl-mono">{release.branch}</span>
          </span>
          <StateChip chip={RELEASE_CHIP[release.state]} mark={release.state} />
        </div>
        <h1 className="rp-title" data-release-title tabIndex={-1}>
          {release.title}
        </h1>
        <Goal text={release.goal.goal} />
        {release.canChange && !isEnded(release) && (
          <div className="rp-page-row-acts" key={release.state}>
            <HeadButtons release={release} offline={offline} actions={actions} onApprove={approve} onAsk={onAsk} />
          </div>
        )}
      </div>
      <Road
        version={release.version}
        count={countWords(release)}
        stones={road(release)}
        glyph={release.tickets.find((t) => t.state === 'at_work' && t.work?.glyph)?.work?.glyph}
      />
    </header>
  );
}

/** "KAN-208 joined just now." for a moment after a ticket turns in while the page is open. */
function useJoined(release: Release): string | null {
  const before = useRef<Set<string> | null>(null);
  const [joined, setJoined] = useState<string | null>(null);
  useEffect(() => {
    const now = new Set(release.tickets.filter((t) => t.state === 'in').map((t) => t.key));
    const fresh = before.current && [...now].filter((key) => !before.current?.has(key));
    before.current = now;
    if (fresh?.length) setJoined(fresh.join(', '));
  }, [release]);
  useEffect(() => {
    if (!joined) return;
    const timer = window.setTimeout(() => setJoined(null), JOINED_MS);
    return () => window.clearTimeout(timer);
  }, [joined]);
  return joined;
}

/** Whether the window is as narrow as a phone, where the card of a set-aside ticket comes before the tickets. */
function useNarrow(): boolean {
  const query = () => window.matchMedia?.('(width <= 600px)');
  const [narrow, setNarrow] = useState(() => !!query()?.matches);
  useEffect(() => {
    const media = query();
    if (!media) return undefined;
    const listener = () => setNarrow(media.matches);
    media.addEventListener?.('change', listener);
    return () => media.removeEventListener?.('change', listener);
  }, []);
  return narrow;
}

/** Scrolls the page only: `scrollIntoView` also moves the frame of the app, which then stays shifted. */
function bringIntoView(el: HTMLElement) {
  const scroller = el.closest<HTMLElement>('.rl-scroll');
  if (!scroller) return;
  const at = el.getBoundingClientRect();
  scroller.scrollTop += at.top - scroller.getBoundingClientRect().top - (scroller.clientHeight - at.height) / 2;
}

/** Brings the person to the picture the note was about, once it is there. */
function usePicture(release: Release, onOpenTicket: (key: string) => void): ReactNode {
  const [wanted, done] = usePictureFocus(release.key);
  const ticket = release.tickets.find((t) => t.key === wanted);
  const pictured = !!ticket?.picture;
  useEffect(() => {
    if (!wanted || !pictured) return undefined;
    const look = () => {
      const shot = document.querySelector<HTMLElement>(`button[data-shot="${CSS.escape(wanted)}"]`);
      if (shot) {
        bringIntoView(shot);
        shot.focus({ preventScroll: true });
      }
      // the pictures are here and this one may not be among them: the page must not jump to it later
      const settled = !!document.querySelector('button[data-shot]');
      if (settled) done();
      return settled;
    };
    if (look()) return undefined;
    // the pictures of the list before Go come on their own, without this part being drawn again
    const watch = new MutationObserver(() => {
      if (look()) watch.disconnect();
    });
    watch.observe(document.body, { childList: true, subtree: true });
    return () => watch.disconnect();
  });
  if (!ticket || ticket.picture) return null;
  return (
    <section className="rp-stack">
      <p>No picture yet: {ticket.title}</p>
      <div className="rp-page-row-acts">
        <Button
          focus
          onClick={() => {
            done();
            onOpenTicket(ticket.key);
          }}
        >
          Open the ticket
        </Button>
      </div>
    </section>
  );
}

interface AutoReleasePageProps {
  /** The ticket of the release. */
  ticket: Ticket;
  allTickets?: Ticket[];
  nav: ReactNode;
  onOpenTicket: (key: string) => void;
}

interface BodyProps extends AutoReleasePageProps {
  release: Release;
  since: number;
  lost: boolean;
}

function Body({ release, since, lost, ticket, allTickets = [], nav, onOpenTicket }: Readonly<BodyProps>) {
  const online = useOnline();
  const actions = useReleaseActions(ticket.id);
  const [asking, setAsking] = useState<Asking>(null);
  const [toFocus, setToFocus] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const now = Math.max(useNow(60_000), since);
  const me = chosenActor() ?? 'user';
  const offline = !online || lost;
  const viewer = { me, now, quiet: offline || !release.canChange };
  const joined = useJoined(release);
  const picture = usePicture(release, onOpenTicket);

  // a ticket that was added or accepted gets the focus once its row is there
  useLayoutEffect(() => {
    if (!toFocus || asking) return;
    const title = root.current?.querySelector<HTMLElement>(`[data-row-title="${CSS.escape(toFocus)}"]`);
    if (!title) return;
    setToFocus(null);
    title.focus();
  }, [toFocus, asking, release]);

  // what goes on is what the road and the rows say: only why nothing new starts is said above them
  const standing = { ...standingOf(release, now), line: undefined };

  const onFocus = useKeptFocus(root);
  const narrow = useNarrow();
  const cards = (
    <AsideCards
      projectId={ticket.projectId}
      release={release}
      viewer={viewer}
      offline={offline}
      actions={actions}
      onAccept={(key) => setAsking({ what: 'accept', ticket: key })}
      accepting={asking?.what === 'accept'}
    />
  );
  let change: 'on' | 'off' | 'none' = offline ? 'off' : 'on';
  if (!release.canChange || isEnded(release)) change = 'none';

  const page = ({ list, pictures, bar }: BeforeGoParts) => (
    <div className="rp-page-cols go-look">
      <div className="rp-main">
        {narrow && cards}
        <Notes release={release} offline={offline} since={since} me={me} actions={actions} />
        <StandingLines standing={standing} quiet={viewer.quiet} onAnswer={openNeedsYou} ready={false} page />
        {joined && <Note>{joined} joined just now.</Note>}
        <TicketGroups
          release={release}
          groups={groups(release, allTickets)}
          me={me}
          now={now}
          onOpenTicket={onOpenTicket}
        />
        {picture}
        {pictures}
      </div>
      <aside className="rp-side" aria-label="What needs you">
        {!narrow && cards}
        {list}
        <QuestionsLine release={release} />
        <ChosenForYou
          ticketId={release.key}
          onOpen={onOpenTicket}
          variant="page"
          change={change}
          empty={release.chose?.length ? 'Nothing left to change.' : undefined}
        />
        {bar}
      </aside>
    </div>
  );

  return (
    <div className="gl-home rp-home" ref={root} onFocus={onFocus}>
      <Head release={release} nav={nav} offline={offline} actions={actions} onAsk={setAsking} />
      <BeforeGo
        releaseKey={ticket.id}
        onOpenTicket={onOpenTicket}
        holdNotYet={release.state === 'paused' ? PAUSED_WHY : null}
      >
        {page}
      </BeforeGo>
      <ReleaseDialogs
        release={release}
        allTickets={allTickets}
        actions={actions}
        asking={asking}
        setAsking={setAsking}
        onDone={setToFocus}
      />
    </div>
  );
}

const bars = (
  <div className="rp-stack">
    <div className="ck-skel" style={{ width: '80%' }} />
    <div className="ck-skel" style={{ width: '60%' }} />
    <div className="ck-skel" style={{ width: '40%' }} />
  </div>
);

/** The page, with its own loading and failure while the release is not here. */
export function AutoReleasePage(props: Readonly<AutoReleasePageProps & { version?: string }>) {
  const query = useRelease(props.ticket.id);
  const release = query.data;
  const heading = props.version ? `Release ${props.version}` : props.ticket.title;
  return (
    <div className="rl-scroll rl gl">
      {release && <Body {...props} release={release} since={query.dataUpdatedAt} lost={query.isError} />}
      {!release && (
        <div className="gl-home rp-home rp-waiting" aria-busy={!query.isError}>
          {props.nav}
          <h1 className="rp-small">{heading}</h1>
          {query.isError ? (
            <Note
              tone="bad"
              action={
                <TextLink focus onClick={() => void query.refetch()}>
                  Try again
                </TextLink>
              }
            >
              Couldn&apos;t load the release.
            </Note>
          ) : (
            <>
              <span className="ck-sr">Loading</span>
              {bars}
              {bars}
            </>
          )}
        </div>
      )}
    </div>
  );
}
