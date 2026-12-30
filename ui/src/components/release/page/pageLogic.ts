/**
 * What the release page says (design/detail/releasepage.md): the stones of the road, the groups by story and the state
 * of each ticket in words. No React here.
 */
import type { Ticket } from '../../../types';
import type { Release, ReleaseTicket } from '../../../types/aiReleases';
import { andWords, who } from '../../ai/release/releaseLogic';

export type Stone = 'in' | 'work' | 'aside' | 'todo' | 'out';

export const STONE_WORDS: Record<Stone, string> = {
  in: 'In',
  work: 'At work',
  aside: 'Set aside',
  todo: 'Waiting',
  out: 'Moved out',
};

const ORDER: Stone[] = ['in', 'work', 'aside', 'todo', 'out'];
/** More tickets than this and a finished group is one line that opens. */
const FOLD_ABOVE = 30;
const DAY_MS = 86_400_000;

/** Whether a person took the ticket as it is and it has not joined yet. */
const accepted = (t: ReleaseTicket) => !!t.accepted && t.state !== 'in';

/** The stone of one ticket. */
export function stoneOf(t: ReleaseTicket, release: Release): Stone {
  if (t.state === 'in') return 'in';
  if (t.state === 'moved_out' || release.state === 'closed') return 'out';
  if (accepted(t) || t.state === 'at_work' || t.state === 'checking') return 'work';
  return t.state === 'set_aside' ? 'aside' : 'todo';
}

/** One stone for each ticket, sorted by state. */
export const road = (release: Release): Stone[] =>
  release.tickets.map((t) => stoneOf(t, release)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));

/** A ticket that waits for a person: it gets the card at the side. */
export const isAside = (t: ReleaseTicket) => t.state === 'set_aside' && !t.accepted && !t.deleted;

/**
 * A ticket whose join the board refused, finished or accepted: it waits until what stands in the way is gone. Not while
 * the board is at it again.
 */
export const isHeld = (t: ReleaseTicket, release: Release) =>
  release.state === 'running' && (accepted(t) || t.state === 'checking') && !t.working && t.reason?.code === 'refused';

/** "today", "Monday" within the last six days, else "24 Dec". */
function shownDay(iso: string, now: number): string {
  const at = new Date(iso);
  const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(at.getTime())) / DAY_MS);
  if (days <= 0) return 'today';
  if (days < 7) return at.toLocaleDateString('en-US', { weekday: 'long' });
  return `${at.getDate()} ${at.toLocaleDateString('en-US', { month: 'short' })}`;
}

function inWords(t: ReleaseTicket, me: string, now: number): string {
  if (t.reason?.code === 'accepted') return `In, ${who(t.reason.by, me)} accepted it`;
  return t.shownAt ? `In, shown to you ${shownDay(t.shownAt, now)}` : 'In';
}

/** The role at work with its ticked sub-tasks, else which try this is. */
function workWords(t: ReleaseTicket): string {
  if (t.waits === 'answer') return 'Waits for your answer';
  if (t.waits === 'limit') return 'The usage limit is reached';
  const work = t.working && !t.queuedWhy ? t.work : undefined;
  if (work?.role) {
    // only the reviewer of the code is counted in rounds; "Security reviewer" is said as "Security"
    if (work.reviewRound > 0) return `Review, round ${work.reviewRound}`;
    const role = work.role.replace(/ reviewer$/i, '');
    return work.subtasks ? `${role}, ${work.subtasksDone} of ${work.subtasks}` : role;
  }
  return t.attempts > 3 ? 'At work, one more try' : `At work, try ${Math.max(t.attempts, 1)} of 3`;
}

function acceptedWords(by: string, paused: boolean): string {
  if (!paused) return `Joining, ${by} accepted it`;
  return `${by.charAt(0).toUpperCase()}${by.slice(1)} accepted it`;
}

/** The sentences of a set-aside ticket as the page says them, where they differ from those of the plain list. */
export function pageSaid(line: string): string {
  return line
    .replace('One more try did not do it.', 'Four tries did not do it.')
    .replace(
      'It did not say what it does differently, so it is set aside.',
      'The team did not say what it does differently.',
    )
    .replace(/ The release was not changed\.$/, '');
}

/** The state of a ticket as the list says it. */
export function stateWords(t: ReleaseTicket, release: Release, me: string, now: number): string {
  if (t.state === 'in') return inWords(t, me, now);
  if (t.state === 'moved_out') return 'Moved out';
  if (release.state === 'closed') return 'Not in it';
  if (isHeld(t, release)) return `${accepted(t) ? 'Accepted' : 'Checked'}, cannot join yet`;
  if (accepted(t)) return acceptedWords(who(t.accepted?.by ?? me, me), release.state === 'paused');
  switch (t.state) {
    case 'set_aside':
      return 'Set aside, needs you';
    case 'checking':
      return 'Checking';
    case 'at_work':
      return workWords(t);
    default:
      return t.waitsFor?.length ? `Waiting for ${andWords(t.waitsFor)}` : 'Waiting';
  }
}

export interface Group {
  /** The key of the story, `other` for the tickets without one. */
  key: string;
  name: string;
  tickets: ReleaseTicket[];
  /** "3 of 4, 1 moved out". */
  count: string;
  /** It stands as one line until it is opened. */
  folds: boolean;
}

function groupOf(key: string, name: string, tickets: ReleaseTicket[], many: boolean): Group {
  const count = (state: string) => tickets.filter((t) => t.state === state).length;
  const out = count('moved_out');
  const words = `${count('in')} of ${tickets.length}`;
  return {
    key,
    name,
    tickets,
    count: out ? `${words}, ${out} moved out` : words,
    folds: many && tickets.every((t) => t.state === 'in' || t.state === 'moved_out'),
  };
}

/** The tickets by their story, in the order the release has them; those without a story come last. */
export function groups(release: Release, all: Ticket[]): Group[] {
  const byId = new Map(all.map((t) => [t.id, t]));
  const found = new Map<string, { name: string; tickets: ReleaseTicket[] }>();
  const other: ReleaseTicket[] = [];
  for (const t of release.tickets) {
    const parent = byId.get(byId.get(t.key)?.parentId ?? '');
    if (parent?.type !== 'story') {
      other.push(t);
      continue;
    }
    const story = found.get(parent.id) ?? { name: parent.title, tickets: [] };
    story.tickets.push(t);
    found.set(parent.id, story);
  }
  const many = release.tickets.length > FOLD_ABOVE;
  const stories = [...found].map(([key, story]) => groupOf(key, story.name, story.tickets, many));
  return other.length ? [...stories, groupOf('other', 'Other', other, many)] : stories;
}

/** "Asked you 3 times, chose 2 times for you". */
export function askedWords(asked: number, chose: number): string {
  const times = (n: number) => `${n} ${n === 1 ? 'time' : 'times'}`;
  return `Asked you ${times(asked)}, chose ${times(chose)} for you`;
}
