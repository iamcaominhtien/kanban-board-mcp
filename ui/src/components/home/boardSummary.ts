/**
 * What Home and the lock screen say about a board: which tickets wait on the person, which are moving or stuck, and
 * the numbers the picture behind them is drawn from.
 */
import type { BoardRun } from '../../types/ai';
import type { Member, Priority, Ticket } from '../../types';

export type WaitReason = 'AI is asking' | 'AI run failed' | 'Waiting for review' | 'Overdue' | 'Due today';

export interface SummaryRow {
  ticket: Ticket;
  /** Why it waits on the person; only the rows of `waiting` have one. */
  reason?: WaitReason;
}

export interface BoardSummary {
  waiting: SummaryRow[];
  inProgress: SummaryRow[];
  blocked: SummaryRow[];
  /** Every ticket of the project, closed ones too. */
  total: number;
  /** Tickets finished today. */
  doneToday: number;
  /** AI runs queued, starting or running. */
  aiWorking: number;
  /** Tickets in Review. */
  inReview: number;
}

const PRIORITY_RANK: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const WORKING_RUNS = new Set(['queued', 'starting', 'running']);

/** A date as `YYYY-MM-DD` in the person's own time zone. */
export function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

const isClosed = (t: Ticket) => t.status === 'done' || t.status === 'wont_do';

/** The number at the end of a ticket key (`IAM-12` → 12). */
const keyNumber = (id: string) => Number(id.slice(id.lastIndexOf('-') + 1)) || 0;

/** Most urgent first: priority, then the earliest due date (none last), then the ticket number. */
function byUrgency(a: SummaryRow, b: SummaryRow): number {
  const byPriority = PRIORITY_RANK[a.ticket.priority] - PRIORITY_RANK[b.ticket.priority];
  if (byPriority) return byPriority;
  const dueA = a.ticket.dueDate?.slice(0, 10) || '9999-99-99';
  const dueB = b.ticket.dueDate?.slice(0, 10) || '9999-99-99';
  if (dueA !== dueB) return dueA < dueB ? -1 : 1;
  return keyNumber(a.ticket.id) - keyNumber(b.ticket.id);
}

/**
 * Sorts the open tickets of a project into the three groups of Home; a ticket is in one group at most.
 * @param tickets - Every ticket of the project, unfiltered.
 * @param runs - The newest AI run of each ticket, by ticket id; `undefined` while unknown.
 * @param members - The project's members, to tell an AI reviewer from a person.
 * @param now - The moment "today" is taken from.
 */
export function boardSummary(
  tickets: Ticket[],
  runs: Record<string, BoardRun> | undefined,
  members: Member[],
  now: Date,
): BoardSummary {
  const today = localDay(now);
  const open = new Map(tickets.filter((t) => !isClosed(t)).map((t) => [t.id, t]));
  const aiMembers = new Set(members.filter((m) => m.kind === 'ai').map((m) => m.id));
  const summary: BoardSummary = {
    waiting: [],
    inProgress: [],
    blocked: [],
    total: tickets.length,
    doneToday: tickets.filter(
      (t) => t.status === 'done' && t.completedAt && localDay(new Date(t.completedAt)) === today,
    ).length,
    aiWorking: Object.values(runs ?? {}).filter((r) => WORKING_RUNS.has(r.state)).length,
    inReview: tickets.filter((t) => t.status === 'review').length,
  };

  for (const ticket of open.values()) {
    const state = runs?.[ticket.id]?.state;
    const aiReviews = ticket.status === 'review' && aiMembers.has(ticket.reviewRequestedFrom ?? '');
    const due = ticket.dueDate?.slice(0, 10);
    let reason: WaitReason | undefined;
    if (state === 'needs_input') reason = 'AI is asking';
    else if (state === 'failed' || state === 'timed_out') reason = 'AI run failed';
    else if (ticket.status === 'review' && !aiReviews) reason = 'Waiting for review';
    else if (due && due < today) reason = 'Overdue';
    else if (due === today) reason = 'Due today';

    if (reason) summary.waiting.push({ ticket, reason });
    else if (ticket.pending || (ticket.blockedBy ?? []).some((id) => open.has(id))) summary.blocked.push({ ticket });
    else if (ticket.status === 'in-progress' || ticket.status === 'testing' || aiReviews)
      summary.inProgress.push({ ticket });
  }

  summary.waiting.sort(byUrgency);
  summary.inProgress.sort(byUrgency);
  summary.blocked.sort(byUrgency);
  return summary;
}
