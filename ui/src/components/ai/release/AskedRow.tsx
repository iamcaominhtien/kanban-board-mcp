/** A ticket of a release with the question the board asks about it, the same one as in Needs you. */
import { useTicketQuestions } from '../../../api/questions';
import type { Release, ReleaseTicket } from '../../../types/aiReleases';
import type { Question } from '../../../types/questions';
import { QuestionCard } from '../questions/QuestionCard';
import { canChange } from '../questions/words';
import { ReleaseRow, type RowProps } from './ReleaseRow';

/** Whether the card still says or asks something about the ticket as it stands now. */
function isCurrent(q: Question, t: ReleaseTicket): boolean {
  if (q.state === 'answering') return true;
  if (q.state === 'open') return t.state === 'set_aside';
  // it went on by itself: the answer can be changed until the question is closed
  if (q.state === 'defaulted' && t.state === 'moved_out') return canChange(q);
  // once the board has carried an answer out, a ticket that is set aside again gets a new question
  return q.state !== 'withdrawn' && !q.action?.result;
}

/** The newest question of the board about this ticket in this release, when it still counts. */
export function questionOf(rows: Question[] | undefined, release: Release, t: ReleaseTicket): Question | undefined {
  const about = (q: Question) => q.action?.kind === 'release_ticket' && q.action.release === release.key;
  const newest = rows
    ?.filter(about)
    .reduce<Question | undefined>((a, b) => (a && a.askedAt > b.askedAt ? a : b), undefined);
  return newest && isCurrent(newest, t) ? newest : undefined;
}

/** One ticket in the list of a release; a set-aside one is answered here as in Needs you, with ten seconds to undo. */
export function AskedRow({ projectId, release, ...row }: Readonly<RowProps & { projectId: string; release: Release }>) {
  const { ticket } = row;
  const asks = ['set_aside', 'moved_out'].includes(ticket.state) && !ticket.accepted && !ticket.deleted;
  const { data, isLoading } = useTicketQuestions(projectId, asks ? ticket.key : null);
  const question = asks ? questionOf(data, release, ticket) : undefined;
  let shown = question && <QuestionCard key={question.id} question={question} bare />;
  // no button that acts at once while it is not known whether the board asks
  if (isLoading) shown = <></>;
  return <ReleaseRow {...row} question={shown} />;
}
