import { useTicketQuestions } from '../../../api/questions';
import { hhmm } from '../aiUi';
import { useOnline } from '../../../hooks/useOnline';
import type { Question } from '../../../types/questions';
import { QuestionCard } from './QuestionCard';
import css from './questionCard.module.css';

/** A question that could wait and was never touched: it says nothing in a run that goes on. */
const stops = (q: Question) => q.level === 'stops';

/**
 * The questions of one ticket, one below the other in the order they were asked: in its comments, its chat and its
 * runs. With `runId`, those of one run.
 */
export function useTicketCards(
  projectId: string | null | undefined,
  ticketId: string | null | undefined,
  runId?: string | null,
) {
  const query = useTicketQuestions(projectId, ticketId);
  const all = query.data ?? [];
  const rows = runId ? all.filter((q) => q.runId === runId) : all;
  const ordered = [...rows].sort((a, b) => a.askedAt.localeCompare(b.askedAt));
  return { query, rows: ordered, waiting: ordered.filter((q) => stops(q) && q.state === 'open').length };
}

/** The cards themselves, with the line that says how old they are while the board does not answer. */
export function TicketCards({ rows, readAt, noRight }: { rows: Question[]; readAt: number; noRight?: boolean }) {
  const online = useOnline();
  if (!rows.length) return null;
  const offlineSince = online || !readAt ? undefined : hhmm(new Date(readAt).toISOString());
  return (
    <div className={`${css.scope} ${css.stack}`} data-testid="ticket-questions">
      {rows.map((q) => (
        <QuestionCard key={q.id} question={q} offlineSince={offlineSince} noRight={noRight} />
      ))}
    </div>
  );
}

/** The questions of a ticket or of one of its runs, read and drawn. */
export function TicketQuestions({
  projectId,
  ticketId,
  runId,
}: {
  projectId: string | null | undefined;
  ticketId: string | null | undefined;
  runId?: string | null;
}) {
  const { query, rows } = useTicketCards(projectId, ticketId, runId);
  return <TicketCards rows={rows} readAt={query.dataUpdatedAt} />;
}
