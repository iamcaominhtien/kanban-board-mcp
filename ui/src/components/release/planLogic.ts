/** What the plan page of a release says (design/detail/plan.html), worked out from the release as the server gives it. */
import type { Release, ReleaseTicket } from '../../types/aiReleases';
import type { Chip } from '../ai/release/releaseLogic';

export const ADDS_TEAM = 'Add an AI team with a PM first.';
export const NOT_READ_NOTE = 'The reader did not finish. The board’s own check is done.';
export const NOT_STARTED_NOTE = 'The reader has not read these tickets. The board’s own check is done.';
export const FAILED_NOTE = 'The planning run failed. The tickets it made are kept, and nothing is made twice.';
export const NO_TICKET_NOTE = 'The plan has no ticket.';
export const GOAL_CHANGED_NOTE = 'The goal changed. Only the waiting tickets are checked again.';
export const TOO_MANY_NOTE = 'More than 12: this may be two releases';
export const APPROVE_FAILED = "Couldn't approve. Nothing was changed.";
export const WAIT_FOR_CHECK = 'Wait for the check';
export const WAIT_FOR_BA = 'Wait for the team';
export const TEAM_ASKS = 'The team asks you something.';
export const NOT_ASKED = 'Nobody has asked whether these tickets can be built without a question.';
export const READY_WORDS = 'Board check: nothing missing. Reader: I could build this without asking.';
export const UNREAD_WORDS = 'Board check: nothing missing. Reader: not read yet.';
export const ANSWERED_WORDS = 'The team answered the question. The reader does not read a second time.';

/** The server's sentence when a ticket is neither ready nor accepted; the page asks then. */
export const NOT_EVERY_TICKET = 'Not every ticket is ready or read';

/** More tickets than this and the page says that it may be two releases. */
const MANY = 12;

/** The tickets of the plan, in their order: every one that was not moved out. */
export const planned = (release: Release) => release.tickets.filter((t) => t.state !== 'moved_out');

const waiting = (release: Release) => release.tickets.filter((t) => t.state === 'waiting');

/** Whether there is a plan to show: the team planned once, is at it, or the reader has been on a ticket. */
export function hasPlan(release: Release): boolean {
  const { planning, tickets } = release;
  const state = planning?.state ?? 'idle';
  if (planning?.planned || state !== 'idle') return true;
  return tickets.some((t) => t.ready?.read || t.ready?.reading);
}

/** Whether the goal of a running release changed, so it has to be approved again. */
export const goalChanged = (release: Release) => release.state === 'paused' && release.pauseReason?.code === 'goal';

/** Whether the plan can still be changed and approved. */
export const openForPlan = (release: Release) => release.state === 'draft' || goalChanged(release);

/** Whether a ticket waits, is not accepted and lacks something or has a question. */
const isNotReady = (t: ReleaseTicket) =>
  !!t.ready && !t.ready.accepted && (t.ready.missing.length > 0 || t.ready.reader.length > 0);

/** Whether a ticket waits, is not accepted and the reader has not read what is there now. */
const isUnread = (t: ReleaseTicket) => !!t.ready && !t.ready.accepted && !t.ready.read;

const counts = (release: Release) => {
  const tickets = waiting(release);
  return {
    total: planned(release).length,
    waiting: tickets.length,
    notReady: tickets.filter(isNotReady),
    unread: tickets.filter(isUnread),
    accepted: tickets.filter((t) => t.ready?.accepted).length,
  };
};

/** Whether the plan is so long that it may be two releases. */
export const tooMany = (release: Release) => planned(release).length > MANY;

const work = (text: string): Chip => ({ text, tone: 'work', busy: true });

function doneChips(release: Release): Chip[] {
  const { total, notReady, unread, accepted } = counts(release);
  if (!total) return [{ text: 'No tickets', tone: 'grey' }];
  const lacking: Chip = { text: `${notReady.length} not ready`, tone: 'warn' };
  if (unread.length) return [{ text: 'Not read yet', tone: 'grey' }, ...(notReady.length ? [lacking] : [])];
  // after a changed goal the tickets that joined are not counted again: only what is not ready is said
  if (notReady.length && goalChanged(release)) return [lacking];
  const ready = total - notReady.length - accepted;
  const taken = accepted ? `, ${accepted} accepted anyway` : '';
  if (notReady.length) return [{ text: `${ready} ready, ${lacking.text}${taken}`, tone: 'warn' }];
  if (accepted) return [{ text: `${ready} ready${taken}`, tone: 'ok' }];
  return [{ text: total === 1 ? '1 ticket, ready' : `${total} tickets, all ready`, tone: 'ok' }];
}

/** The chips beside the title: how the plan stands. */
export function titleChips(release: Release): Chip[] {
  switch (release.planning.state) {
    case 'planning':
      return [work('Planning')];
    case 'checking':
      return [work(goalChanged(release) ? 'Checking' : 'Checking the plan')];
    case 'failed':
      return [{ text: 'Failed', tone: 'bad' }];
    default:
      return doneChips(release);
  }
}

/**
 * Whether one line above the list says that tickets were not read, with "Read again". One lone unread ticket among
 * read ones, with nothing missing, has its own link instead.
 */
export function saysNotRead(release: Release): boolean {
  if (release.planning.state !== 'idle') return false;
  const open = waiting(release).filter((t) => t.ready && !t.ready.accepted);
  const unread = open.filter(isUnread);
  if (!unread.length) return false;
  return unread.length > 1 || open.length === 1 || !!unread[0].ready?.missing.length;
}

/** Whether the line about the changed goal still has something to say: tickets are, or wait to be, checked again. */
export const saysGoalChanged = (release: Release) =>
  goalChanged(release) && (release.planning.state === 'checking' || counts(release).unread.length > 0);

/** What the reader is reading now, in one line. `again`: the person asked for it to be read once more. */
export function readingWords(release: Release, again = false): string {
  const tickets = waiting(release);
  const n = tickets.filter((t) => t.ready?.reading).length || tickets.filter(isUnread).length;
  if (n === 1) return `The reader is reading ${again || goalChanged(release) ? '1' : 'the new'} ticket`;
  return n === planned(release).length
    ? `The reader is reading all ${n} tickets`
    : `The reader is reading ${n} tickets`;
}

/** The state of a ticket that left the waiting line. */
const GONE_ON: Partial<Record<ReleaseTicket['state'], Chip>> = {
  in: { text: 'In', tone: 'ok', icon: 'check' },
  at_work: { text: 'At work', tone: 'work' },
  checking: { text: 'Checking', tone: 'work' },
  set_aside: { text: 'Set aside', tone: 'warn' },
};

/** The chip of one ticket of the plan. */
export function ticketChip(ticket: ReleaseTicket, release: Release): Chip {
  const { ready } = ticket;
  if (!ready) return GONE_ON[ticket.state] ?? { text: 'Waiting', tone: 'grey', icon: 'clock' };
  const { state } = release.planning;
  if (ready.accepted) return { text: 'Accepted anyway', tone: 'warn', icon: 'check' };
  if (state === 'planning') return { text: 'Not checked', tone: 'grey' };
  if (ready.reading) return work('Checking');
  if (isNotReady(ticket)) return { text: 'Not ready', tone: 'warn', icon: 'warning' };
  if (ready.read) return { text: 'Ready', tone: 'ok', icon: 'check' };
  if (state === 'failed') return { text: 'Not checked', tone: 'grey' };
  return { text: 'Not read yet', tone: 'grey', icon: 'clock' };
}

export interface Confirm {
  title: string;
  /** "KAN-208 Old links still open", one for each ticket that is not ready. */
  tickets: string[];
  line: string;
}

/** What Approve asks first; null when every ticket is ready or accepted. */
export function confirmWords(release: Release): Confirm | null {
  const { notReady, unread } = counts(release);
  const n = notReady.length;
  if (!n && !unread.length) return null;
  const tickets = notReady.map((t) => `${t.key} ${t.title}`);
  const what = n === 1 ? '1 ticket' : `${n} tickets`;
  if (n && unread.length)
    return { title: `Approve with ${what} not ready, before the reader has read?`, tickets, line: NOT_ASKED };
  if (unread.length) return { title: 'Approve before the reader has read?', tickets, line: NOT_ASKED };
  const them = n === 1 ? 'it' : 'them';
  return { title: `Approve with ${what} not ready?`, tickets, line: `The team starts ${them} with what is missing.` };
}
