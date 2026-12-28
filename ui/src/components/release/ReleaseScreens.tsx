/** The pages of a release: its goal while it is planned, the release itself once it runs, and links between them. */
import { useState } from 'react';
import { useRelease } from '../../api/aiReleases';
import type { Ticket } from '../../types';
import { ReleaseFrame, ReleasePage } from '../ai/release/ReleasePage';
import { Button, Note } from '../ai/release/releaseParts';
import { GoalPage } from './GoalPage';
import { NO_PLAN_YET } from './goalLogic';
import { ReleaseNav, type ReleaseTab } from './ReleaseNav';
import './goal.css';

interface ReleaseScreensProps {
  ticket: Ticket;
  allTickets?: Ticket[];
  onClose: () => void;
  onOpenTicket: (key: string) => void;
  onOpenAsTicket: () => void;
}

const SKELETON = (
  <div className="gl-home gl-loading" aria-busy="true">
    <span className="ck-sr">Loading</span>
    <div className="ck-skel" style={{ width: '80%' }} />
    <div className="ck-skel" style={{ width: '60%' }} />
    <div className="ck-skel" style={{ width: '40%' }} />
  </div>
);

/** The goal page or the release page of one release, whichever is chosen. */
export function ReleaseScreens(props: Readonly<ReleaseScreensProps>) {
  const { ticket, onClose, onOpenAsTicket } = props;
  const query = useRelease(ticket.id);
  const release = query.data;
  const [chosen, setChosen] = useState<ReleaseTab | null>(null);
  const [planned, setPlanned] = useState(false);
  // the page a release opens on is settled by its first answer: a later change does not take it away
  if (chosen === null && release) setChosen(release.state === 'draft' ? 'goal' : 'release');

  const nav = chosen && <ReleaseNav tab={chosen} draft={release?.state === 'draft'} onTab={(tab) => setChosen(tab)} />;

  if (chosen === 'release') {
    return (
      <ReleasePage
        {...props}
        nav={
          <div className="rl gl gl-above">
            {nav}
            {planned && release?.state === 'draft' && <Note>{NO_PLAN_YET}</Note>}
          </div>
        }
      />
    );
  }
  return (
    <ReleaseFrame ticket={ticket} onClose={onClose} onOpenAsTicket={onOpenAsTicket}>
      <div className="rl-scroll rl gl">
        {release && (
          <GoalPage
            release={release}
            since={query.dataUpdatedAt}
            nav={nav}
            onPlanned={() => {
              setPlanned(true);
              setChosen('release');
            }}
            onSeePlan={() => setChosen('release')}
          />
        )}
        {!release && !query.isError && SKELETON}
        {!release && query.isError && (
          <div className="gl-home gl-loading">
            <Note tone="bad">Couldn’t load the goal.</Note>
            <div>
              <Button focus onClick={() => void query.refetch()}>
                Try again
              </Button>
            </div>
          </div>
        )}
      </div>
    </ReleaseFrame>
  );
}
