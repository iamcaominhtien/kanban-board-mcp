/** The tickets of the answer's columns, for the widgets that draw them. */
import { cardOf, type CardView } from '../cards';
import type { HomeSnapshot, HomeTicket, Status } from '../types';

export interface Listed {
  ticket: HomeTicket;
  card: CardView;
}

/**
 * The tickets the columns of these statuses list, in the order the board draws them.
 * @param statuses - The columns, in the order their tickets come out.
 */
export function listed(snapshot: HomeSnapshot | null, ...statuses: Status[]): Listed[] {
  const reviews = new Set(snapshot?.reviews?.map((r) => r.key));
  return statuses.flatMap((status) =>
    (snapshot?.columns.find((c) => c.status === status)?.tickets ?? []).map((ticket) => ({
      ticket,
      card: cardOf(ticket, reviews),
    })),
  );
}

/** The tickets an AI is at: working, asking or silent for a while. */
export function atWork(snapshot: HomeSnapshot | null): Listed[] {
  const busy = new Set(['running', 'waits', 'quiet']);
  return listed(snapshot, 'in-progress', 'review', 'testing', 'todo').filter(
    ({ ticket }) => ticket.worker && busy.has(ticket.why),
  );
}
