/** The pages of a release: its goal while it is planned, the release itself once it runs, and links between them. */
import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { releaseApi, releaseKeys, useOpenReleases, useRelease } from '../../api/aiReleases';
import type { Ticket } from '../../types';
import { ReleaseFrame, ReleasePage } from '../ai/release/ReleasePage';
import { Note, TextLink } from '../ai/release/releaseParts';
import { GoalPage } from './GoalPage';
import { PlanPage } from './PlanPage';
import { AutoReleasePage } from './page/AutoReleasePage';
import { hasPlan } from './planLogic';
import { ReleaseNav, type ReleaseTab } from './ReleaseNav';
import './goal.css';

interface ReleaseScreensProps {
  ticket: Ticket;
  allTickets?: Ticket[];
  onClose: () => void;
  onOpenTicket: (key: string) => void;
  onOpenAsTicket: () => void;
}

const bars = (...widths: string[]) => (
  <div className="gl-stack">
    {widths.map((width) => (
      <div key={width} className="ck-skel" style={{ width }} />
    ))}
  </div>
);

const skeleton = (title: string, nav: ReactNode) => (
  <div className="gl-home" aria-busy="true">
    <div className="gl-head">
      <span className="ck-sr">Loading</span>
      {nav}
      <div className="gl-title">
        <h1>{title}</h1>
      </div>
    </div>
    <div className="gl-main">{bars('80%', '60%', '40%')}</div>
    <div className="gl-side">{bars('80%', '60%')}</div>
  </div>
);

/** The page a release opens on: a draft on its plan once it has one, else on its goal; a release that runs on itself. */
function firstTab(state: string, plan: boolean): ReleaseTab {
  if (state !== 'draft') return 'release';
  return plan ? 'plan' : 'goal';
}

/** The tab before the release has answered, from what the list of the project says of it. */
function tabFromList(listed: { planned?: boolean } | undefined, past: boolean): ReleaseTab | null {
  if (listed?.planned) return 'plan';
  // one that is past its draft opens on itself
  return past ? 'release' : null;
}

/**
 * Whether the page of the board is the one to show: for a release that is on its way, has tickets and was made with a
 * goal. While it is not here yet, `past` says whether it is past its draft.
 */
function isOnItsWay(release: ReturnType<typeof useRelease>['data'], past: boolean): boolean {
  if (!release) return past;
  return release.state !== 'draft' && release.tickets.length > 0 && !!release.goal?.goal?.trim();
}

/** The goal, the plan or the release page of one release, whichever is chosen. */
export function ReleaseScreens(props: Readonly<ReleaseScreensProps>) {
  const { ticket, onClose, onOpenAsTicket, onOpenTicket } = props;
  const qc = useQueryClient();
  const query = useRelease(ticket.id);
  const release = query.data;
  // while the release is on its way, or does not come, the list of the project knows its version
  const listed = useOpenReleases(ticket.projectId, !release).data?.find((one) => one.key === ticket.id);
  const title = listed ? `Release ${listed.version}, ${ticket.title}` : ticket.title;
  const [chosen, setChosen] = useState<ReleaseTab | null>(null);
  const plan = release ? hasPlan(release) : !!listed?.planned;
  // the page a release opens on is settled by its first answer: a later change does not take it away
  if (chosen === null && release) setChosen(firstTab(release.state, plan));

  // a draft with a plan opens on it: its links and title are there while the release is on its way, or does not come
  const past = !!listed && listed.state !== 'draft';
  const tab = chosen ?? tabFromList(listed, past);
  const nav = tab && <ReleaseNav tab={tab} plan={plan} onTab={setChosen} />;
  const onPlan = tab === 'plan';
  const heading = onPlan && listed ? `The plan of release ${listed.version}` : title;

  /** "See the plan" after a changed goal: the waiting tickets are checked again. */
  const seePlan = () => {
    setChosen('plan');
    void releaseApi
      .check(ticket.id)
      .then((now) => qc.setQueryData(releaseKeys.one(ticket.id), now))
      // the plan page says how things stand, and offers "Read again"
      .catch(() => undefined);
  };

  if (tab === 'release' && isOnItsWay(release, past)) {
    return (
      <ReleaseFrame ticket={ticket} onClose={onClose} onOpenAsTicket={onOpenAsTicket}>
        <AutoReleasePage {...props} nav={nav} version={listed?.version} />
      </ReleaseFrame>
    );
  }
  if (!release && !query.isError && !listed) {
    return (
      <ReleaseFrame ticket={ticket} onClose={onClose} onOpenAsTicket={onOpenAsTicket}>
        <div className="rl-scroll rl gl">{skeleton(heading, nav)}</div>
      </ReleaseFrame>
    );
  }
  if (chosen === 'release') {
    return <ReleasePage {...props} nav={<div className="rl gl gl-above">{nav}</div>} />;
  }
  return (
    <ReleaseFrame ticket={ticket} onClose={onClose} onOpenAsTicket={onOpenAsTicket}>
      <div className="rl-scroll rl gl">
        {release && chosen === 'goal' && (
          <GoalPage
            release={release}
            since={query.dataUpdatedAt}
            lost={query.isError}
            nav={nav}
            onPlanned={() => setChosen('plan')}
            onSeePlan={seePlan}
          />
        )}
        {release && chosen === 'plan' && (
          <PlanPage
            release={release}
            since={query.dataUpdatedAt}
            lost={query.isError}
            nav={nav}
            onOpenTicket={onOpenTicket}
            onApproved={() => setChosen('release')}
            onStopped={() => setChosen('goal')}
          />
        )}
        {!release && !query.isError && skeleton(heading, nav)}
        {!release && query.isError && (
          <div className="gl-home gl-loading">
            {nav}
            <h1>{heading}</h1>
            <Note
              tone="bad"
              action={
                <TextLink focus onClick={() => void query.refetch()}>
                  Try again
                </TextLink>
              }
            >
              {onPlan ? 'Couldn’t load the plan.' : 'Couldn’t load the goal.'}
            </Note>
          </div>
        )}
      </div>
    </ReleaseFrame>
  );
}
