import { useReleaseOfTicket } from '../../../api/aiReleases';
import type { Ticket } from '../../../types';
import { andWords, type Chip } from './releaseLogic';
import { Note, StateChip, TextLink } from './releaseParts';

const STATUS_CHIP: Record<string, Chip> = {
  backlog: { text: 'Backlog', tone: 'grey' },
  todo: { text: 'To do', tone: 'grey' },
  'in-progress': { text: 'In progress', tone: 'work' },
  review: { text: 'Review', tone: 'work' },
  testing: { text: 'Testing', tone: 'work' },
  done: { text: 'Done', tone: 'ok' },
  wont_do: { text: "Won't do", tone: 'grey' },
};

/** Whether the ticket joins an open release: its code goes nowhere by itself then. */
export function useJoinsRelease(ticketId: string): boolean {
  const { data } = useReleaseOfTicket(ticketId);
  return !!data && data.ticketState !== 'moved_out';
}

/** On a ticket of an open release: which one, and why there is no button Merge. */
export function TicketRelease({ ticket, onOpen }: Readonly<{ ticket: Ticket; onOpen: (key: string) => void }>) {
  const { data } = useReleaseOfTicket(ticket.id);
  if (!data || data.ticketState === 'moved_out') return null;
  const words =
    data.ticketState === 'in'
      ? `This ticket is in release ${data.version}. It is not merged by itself, so there is no button Merge here.`
      : `This ticket joins release ${data.version}. It is not merged by itself, so there is no button Merge here.`;
  return (
    <div className="rl rl-stack" data-testid="ticket-release">
      <div className="rl-line">
        <StateChip chip={STATUS_CHIP[ticket.status] ?? STATUS_CHIP.backlog} mark={ticket.status} />
        <TextLink onClick={() => onOpen(data.key)}>Release {data.version}</TextLink>
        {!!data.waitsFor?.length && (
          <span className="rl-muted">Waits for {andWords(data.waitsFor.map((b) => b.key))}</span>
        )}
      </div>
      <Note icon="branch">{words}</Note>
    </div>
  );
}
