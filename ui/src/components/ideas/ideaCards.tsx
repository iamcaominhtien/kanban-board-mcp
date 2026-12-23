import { useMembers } from '../../api/members';
import { useTicket } from '../../api/tickets';
import type { AssumptionState, IdeaEvidence } from '../../types/idea';
import { plural } from '../docs/docsShared';
import { statusLabel } from './ideaShared';

const PICTURE = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i;

/** What each kind of evidence is called when it is counted, in the order the summary lists them. */
const EVIDENCE_NAMES = {
  comment: 'comment',
  picture: 'picture',
  file: 'file',
  link: 'link',
  ticket: 'ticket',
  sketch: 'sketch',
  diagram: 'diagram',
  note: 'note',
} as const;

/** Counts evidence by kind, as one line: "2 comments, 1 picture". A file that is an image counts as a picture. */
export function evidenceSummary(evidence: Pick<IdeaEvidence, 'kind' | 'ref' | 'title'>[]): string {
  const counts = new Map<keyof typeof EVIDENCE_NAMES, number>();
  for (const e of evidence) {
    const isPicture = e.kind === 'file' && (PICTURE.test(e.ref.split(/[?#]/)[0]) || PICTURE.test(e.title));
    const kind = isPicture ? 'picture' : e.kind;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return (Object.keys(EVIDENCE_NAMES) as (keyof typeof EVIDENCE_NAMES)[])
    .filter((k) => counts.has(k))
    .map((k) => plural(counts.get(k)!, EVIDENCE_NAMES[k], k === 'sketch' ? 'sketches' : undefined))
    .join(', ');
}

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
      {state[0].toUpperCase() + state.slice(1)}
    </span>
  );
}

const TICKET_DOTS: Record<string, string> = {
  done: '#2E6F40',
  'in-progress': '#E8B93A',
  review: '#2F6FB0',
  testing: '#2F6FB0',
};

/**
 * A ticket as a small card: key, title, status and assignee; a click opens the ticket.
 * @param props.ticketId - The ticket's key; the rest is loaded.
 * @param props.lead - Words before the key, for example "Test:".
 */
export function TicketMiniCard({
  ticketId,
  lead,
  onOpen,
}: {
  ticketId: string;
  lead?: string;
  onOpen: (ticketId: string) => void;
}) {
  const { data: ticket, isError } = useTicket(ticketId);
  const members = useMembers(ticket?.assignee ? ticket.projectId : '').data;
  const assignee = members?.find((m) => m.id === ticket?.assignee)?.name;
  return (
    <button
      type="button"
      className="is-tcard"
      onClick={() => onOpen(ticketId)}
      disabled={isError}
      data-testid="ticket-card"
    >
      <span>
        {lead && <>{lead} </>}
        <span className="is-ticket-chip">
          <span
            className="is-dot"
            style={{ background: TICKET_DOTS[ticket?.status ?? ''] ?? '#9AA8A0' }}
            aria-hidden="true"
          />
          {ticketId}
        </span>{' '}
        {ticket && <b>{ticket.title}</b>}
      </span>
      {(ticket || isError) && (
        <span className="is-tcard-sub">
          {ticket
            ? [statusLabel(ticket.status), assignee ?? (ticket.assignee ? '' : 'Unassigned')]
                .filter(Boolean)
                .join(' · ')
            : 'This ticket is gone, or you cannot see it.'}
        </span>
      )}
    </button>
  );
}
