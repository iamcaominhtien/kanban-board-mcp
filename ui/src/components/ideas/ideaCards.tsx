import { useMembers } from '../../api/members';
import { useTicket } from '../../api/tickets';
import type { AssumptionState, IdeaEvidence } from '../../types/idea';
import { dueLabel, evidenceSummary, STATE_NAMES, isGone } from './evidence';
import { statusLabel } from './ideaShared';

/** The evidence of one assumption in words, "None yet" without any. */
export function EvidenceSummary({ evidence }: { evidence: Pick<IdeaEvidence, 'kind' | 'ref' | 'title'>[] }) {
  return <>{evidenceSummary(evidence) || 'None yet'}</>;
}

/** The dot colour of each assumption status. */
const STATE_DOTS: Record<AssumptionState, string> = {
  untested: '#9AA8A0',
  testing: '#E8B93A',
  validated: '#2E6F40',
  disproved: '#C4432A',
};

/** An assumption's status: its dot and its name. */
export function AssumptionStatus({ state }: { state: AssumptionState }) {
  return (
    <span className="is-astatus">
      <span className="is-dot" style={{ background: STATE_DOTS[state] }} aria-hidden="true" />
      {STATE_NAMES[state]}
    </span>
  );
}

const TICKET_DOTS: Record<string, string> = {
  done: '#2E6F40',
  'in-progress': '#E8B93A',
  review: '#2F6FB0',
  testing: '#2F6FB0',
};

/** The dot colour of a ticket's status. */
export const ticketDot = (status = ''): string => TICKET_DOTS[status.replace('_', '-')] ?? '#9AA8A0';

/**
 * A ticket as a small card: key, title, status and assignee; a click opens the ticket.
 * @param props.ticketId - The ticket's key; the rest is loaded.
 * @param props.lead - Words before the key, for example "Test:".
 * @param props.due - Also say when it is due.
 */
export function TicketMiniCard({
  ticketId,
  lead,
  due = false,
  onOpen,
}: {
  ticketId: string;
  lead?: string;
  due?: boolean;
  onOpen: (ticketId: string) => void;
}) {
  const { data: ticket, error } = useTicket(ticketId);
  const gone = isGone(error);
  const members = useMembers(ticket?.assignee ? ticket.projectId : '').data;
  const assignee = members?.find((m) => m.id === ticket?.assignee)?.name;
  return (
    <button
      type="button"
      className="is-tcard"
      onClick={() => onOpen(ticketId)}
      disabled={gone}
      data-testid="ticket-card"
    >
      <span>
        {lead && <>{lead} </>}
        <span className="is-ticket-chip">
          <span className="is-dot" style={{ background: ticketDot(ticket?.status) }} aria-hidden="true" />
          {ticketId}
        </span>{' '}
        {ticket && <b>{ticket.title}</b>}
      </span>
      {(ticket || gone) && (
        <span className="is-tcard-sub">
          {ticket
            ? [
                statusLabel(ticket.status),
                assignee ?? (ticket.assignee ? '' : 'Unassigned'),
                due && ticket.dueDate ? dueLabel(ticket.dueDate) : '',
              ]
                .filter(Boolean)
                .join(' · ')
            : 'This ticket is gone, or you cannot see it.'}
        </span>
      )}
    </button>
  );
}

/**
 * A ticket's key as a chip with the dot of its status; a click opens the ticket. A ticket that is gone, or that the
 * reader may not see, is drawn struck through and does not open.
 */
export function TicketChip({ ticketId, onOpen }: { ticketId: string; onOpen: (ticketId: string) => void }) {
  const { data: ticket, error } = useTicket(ticketId);
  const gone = isGone(error);
  return (
    <button
      type="button"
      className={`is-ticket-chip is-chip-btn${gone ? ' is-chip-gone' : ''}`}
      title={gone ? 'This ticket is gone, or you cannot see it.' : ticket?.title}
      disabled={gone}
      onClick={() => onOpen(ticketId)}
    >
      <span className="is-dot" style={{ background: ticketDot(ticket?.status) }} aria-hidden="true" />
      {ticketId}
    </button>
  );
}
