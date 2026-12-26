import type { IdeaRow } from '../../types/idea';
import { StateCard, inboxSince } from './ideaShared';
import { plural } from '../docs/docsShared';

/** Days in the Inbox after which an idea is said to wait too long (the server's `WAITING_DAYS`). */
export const WAITING_DAYS = 14;

/** The Inbox ideas that have waited too long and that this person may move. */
export function tooLong(inbox: IdeaRow[]): IdeaRow[] {
  const limit = Date.now() - WAITING_DAYS * 86400000;
  return inbox.filter((i) => i.stage === 'inbox' && i.canEdit && Date.parse(inboxSince(i)) < limit);
}

/**
 * "4 ideas have been waiting more than 14 days", on the home view and in Triage (idea-capture-triage/08). Nothing is
 * drawn when no idea waits that long, or for somebody who may not move them.
 */
export function WaitingBanner({
  inbox,
  busy,
  onTriage,
  onParkAll,
}: {
  /** The ideas in the Inbox. */
  inbox: IdeaRow[];
  busy: boolean;
  /** Triage now, starting with this idea. */
  onTriage: (first: IdeaRow) => void;
  onParkAll: (ideas: IdeaRow[]) => void;
}) {
  const waiting = tooLong(inbox);
  if (waiting.length === 0) return null;
  const oldest = waiting.reduce((a, b) => (Date.parse(inboxSince(b)) < Date.parse(inboxSince(a)) ? b : a), waiting[0]);
  return (
    <StateCard
      tone="warn"
      icon="clock"
      testId="waiting-banner"
      title={`${plural(waiting.length, 'idea')} ${waiting.length === 1 ? 'has' : 'have'} been waiting more than ${WAITING_DAYS} days`}
      actions={
        <>
          <button type="button" className="is-btn is-btn-md is-btn-primary" onClick={() => onTriage(oldest)}>
            Triage now
          </button>
          <button type="button" className="is-btn is-btn-md" onClick={() => onParkAll(waiting)} disabled={busy}>
            Park all for a month
          </button>
        </>
      }
    >
      An idea that waits too long stops being fresh. Sort {waiting.length === 1 ? 'it' : 'them'} now, or park{' '}
      {waiting.length === 1 ? 'it' : 'them in one step'}.
    </StateCard>
  );
}
