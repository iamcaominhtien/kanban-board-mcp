/**
 * What the screen of a release says (design/detail/release.md): from the answer of the server to the words, chips and
 * buttons. No React here.
 */
import type { Release, ReleaseState, ReleaseTicket } from '../../../types/aiReleases';
import type { Ticket } from '../../../types';
import type { LineIconName } from '../../ui/LineIcon';
import { hourWords, namesWords, personWords } from '../code/checksLogic';

export const NO_RIGHT = 'You can read this project, not change it.';
export const LOST = 'Not connected. Try again when the board answers.';
export const APPROVING = 'The release is being approved';
export const PAUSED_WHY = 'The release is paused';
export const ADD_FIRST = 'Add a ticket first';
export const STOP_FIRST = 'Stop the run first';
export const STAYS = 'It stays on the board, its branch stays.';
export const REASON_FIRST = 'Write a reason first';
export const NO_TICKETS = 'No tickets yet. Add the ones that belong together.';
/** A run is started by a person: nothing else would say why a release stands still. */
export const NOBODY_WORKS =
  'No team is at work. Open a ticket and start a run on it: when the run has ended well, the ticket joins by itself.';
const PRESS_RUN = 'No run is at work on it. Open it and press Run.';

export type Tone = 'grey' | 'plain' | 'ok' | 'warn' | 'bad' | 'work';

export interface Chip {
  text: string;
  tone: Tone;
  icon?: LineIconName;
  busy?: boolean;
}

export type RowAction = 'again' | 'leave' | 'accept';

export interface RowView {
  chip: Chip;
  /** What the chip says in the large: it moves when this changes. */
  mark: string;
  /** Sentences, above the list. */
  say: string[];
  list: string[];
  /** The words of a person who accepted it. */
  quote: string | null;
  /** The buttons in the row, with why one of them is off. */
  acts: { action: RowAction; why: string | null }[];
  /** What "Leave it" does, under the buttons. */
  hint: string | null;
  asks: boolean;
  /** What More offers, empty when there is no More. */
  menu: { action: 'accept' | 'out'; why: string | null }[];
}

export interface Viewer {
  /** The person acting now, as the server names them. */
  me: string;
  now: number;
  /** Nothing can be pressed: no right, or no connection. */
  quiet: boolean;
}

export const RELEASE_CHIP: Record<ReleaseState, Chip> = {
  draft: { text: 'Draft', tone: 'plain' },
  running: { text: 'Running', tone: 'work' },
  paused: { text: 'Paused', tone: 'warn' },
  ready: { text: 'Ready', tone: 'ok' },
  handed_over: { text: 'Handed over', tone: 'work' },
  released: { text: 'Released', tone: 'ok' },
  closed: { text: 'Closed', tone: 'grey' },
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Whether the release never changes any more. */
export const isEnded = (release: Release) => release.state === 'released' || release.state === 'closed';

/** "you", or the name of the person. */
export const who = (by: string, me: string) => (by === me ? 'you' : personWords(by));

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A ticket that a person took as it is and that has not joined yet. */
const isAccepted = (t: ReleaseTicket) => !!t.accepted && t.state !== 'in';

/** "7 of 11 in, 3 at work, 1 set aside". */
export function countWords(release: Release): string {
  const { tickets, state } = release;
  const total = tickets.length;
  const count = (test: (t: ReleaseTicket) => boolean) => tickets.filter(test).length;
  const out = count((t) => t.state === 'moved_out');
  const joined = count((t) => t.state === 'in');
  if (state === 'draft') {
    const words = total === out ? 'No tickets' : plural(total - out, 'ticket');
    return out ? `${words}, ${out} moved out` : words;
  }
  if (!total) return 'No tickets';
  if (state === 'closed') return total === joined ? `${total} of ${total} in` : closedWords(joined, total);
  if (out === total) return `${out} moved out`;
  const parts: [number, string][] = [
    [count((t) => t.state === 'at_work'), 'at work'],
    [count((t) => t.state === 'waiting'), 'waiting'],
    [count((t) => t.state === 'checking' || (t.state === 'set_aside' && isAccepted(t))), 'checking'],
    [count((t) => t.state === 'set_aside' && !isAccepted(t)), 'set aside'],
    [out, 'moved out'],
  ];
  const rest = parts.filter(([n]) => n > 0).map(([n, words]) => `${n} ${words}`);
  return [`${joined} of ${total} in`, ...rest].join(', ');
}

const closedWords = (joined: number, total: number) => `${joined} of ${total} in, ${total - joined} not in it`;

/** Why a release is paused, in one sentence. */
export function pauseWords(release: Release, me: string): string {
  const { code, by, text } = release.pauseReason ?? { code: 'paused', by: '', text: '' };
  switch (code) {
    case 'paused':
      return `Paused by ${who(by, me)}. The tickets at work end their run; nothing joins and nothing new starts until ${by === me ? 'you go on' : 'it goes on'}.`;
    case 'stopped':
      return `Stopped by ${who(by, me)}. Its tickets wait and go on in the same conversation.`;
    case 'goal':
      return 'The goal changed. Read it and approve it again to go on.';
    case 'nothing_left':
      return 'Nothing is left in this release. Add a ticket, or close it.';
    default:
      return text;
  }
}

/** "Closed by you. The branch release/5.12 is still there." */
export function closedNote(release: Release, me: string): string {
  const by = release.pauseReason?.by ?? '';
  const closed = by ? `Closed by ${who(by, me)}.` : 'Closed.';
  return release.approvedAt ? `${closed} The branch ${release.branch} is still there.` : closed;
}

/** "16:00" today, "28 Dec, 09:00" on another day. */
export function whenWords(iso: string, now: number): string {
  const at = new Date(iso);
  const hour = hourWords(at.getTime());
  if (!hour || at.toDateString() === new Date(now).toDateString()) return hour;
  return dayWords(iso);
}

/** "24 Dec, 09:12". */
export function dayWords(iso: string): string {
  const at = new Date(iso);
  const hour = hourWords(at.getTime());
  return hour && `${at.getDate()} ${at.toLocaleDateString('en-US', { month: 'short' })}, ${hour}`;
}

/** "Both branches change these files: a, b". */
function filesWords(files: string[]): string {
  const these = files.length === 1 ? 'this file' : 'these files';
  return `Both branches change ${these}: ${namesWords(files)}`;
}

const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

type Said = Pick<RowView, 'say' | 'list'>;

function limitWords(t: ReleaseTicket, now: number): string {
  const reached = 'The usage limit is reached.';
  if (!t.working) return `${reached} ${PRESS_RUN}`;
  if (!t.limitUntil) return `${reached} It goes on by itself when the limit has ended.`;
  return `${reached} It goes on by itself shortly after ${whenWords(t.limitUntil, now)}.`;
}

/** What a row at work says: why it came back, and whether somebody is at it. */
function atWorkSaid(t: ReleaseTicket, paused: boolean, now: number): Said {
  if (t.waits === 'answer') return { say: [], list: [] };
  if (t.waits === 'limit') return { say: [limitWords(t, now)], list: [] };
  const idle = paused ? 'Waits until the release goes on.' : PRESS_RUN;
  const last = t.working ? [] : [idle];
  switch (t.reason?.code) {
    case 'missing':
      return { say: ['Sent back with this list:', ...last], list: t.missing };
    case 'run_failed':
      return { say: [t.working ? 'The run failed. A new one is at it.' : `The run failed. ${idle}`], list: [] };
    case 'conflict':
      return {
        say: [`Its team has to bring the two together first. ${filesWords(t.files)}`, ...last],
        list: [],
      };
    default:
      return { say: last, list: [] };
  }
}

/** Why a ticket is set aside. */
function asideSaid(t: ReleaseTicket, me: string): Said {
  const tries = t.attempts > 3 ? 'One more try did not do it.' : 'Three tries did not do it.';
  switch (t.reason?.code) {
    case 'missing':
      return { say: [`${tries} This is still missing:`], list: t.missing };
    case 'run_failed':
      return { say: [t.reason.text ? `${tries} ${sentence(t.reason.text)}` : tries], list: [] };
    case 'conflict':
      return { say: [`${tries} ${filesWords(t.files)}`], list: [] };
    case 'accept_conflict':
      return {
        say: [
          `${capital(who(t.reason.by, me))} accepted it, but it cannot join: both branches change ${namesWords(t.files)}. The release was not changed.`,
        ],
        list: [],
      };
    case 'stopped':
      return { say: [t.reason.by ? `Stopped by ${who(t.reason.by, me)}` : 'Stopped'], list: [] };
    default:
      return { say: [t.reason?.text || tries], list: [] };
  }
}

function atWorkChip(t: ReleaseTicket): Chip {
  const text = t.attempts > 3 ? 'At work, one more try' : `At work, try ${Math.max(t.attempts, 1)} of 3`;
  const turns = t.working && !t.waits;
  return turns ? { text, tone: 'work', busy: true } : { text, tone: 'work', icon: 'pause' };
}

/** A ticket somebody accepted: it is on its way, or waits for the release. */
function acceptedView(t: ReleaseTicket, paused: boolean, me: string): Partial<RowView> {
  const by = `${who(t.accepted?.by ?? '', me)} accepted it`;
  if (paused)
    return {
      mark: 'join_rests',
      chip: { text: capital(by), tone: 'work', icon: 'pause' },
      say: ['It joins when the release goes on.'],
    };
  if (t.reason?.code === 'refused')
    return { mark: 'join_rests', chip: { text: capital(by), tone: 'work', icon: 'pause' }, say: [t.reason.text] };
  return {
    mark: 'joining',
    chip: { text: `Joining, ${by}`, tone: 'work', busy: true },
    say: ['This can take some minutes. You can close the page.'],
  };
}

function checkingView(t: ReleaseTicket, paused: boolean): Partial<RowView> {
  const menu: RowView['menu'] = [
    { action: 'accept', why: null },
    { action: 'out', why: null },
  ];
  const rests: Chip = { text: 'Checking', tone: 'work', icon: 'pause' };
  if (paused) return { mark: 'check_rests', chip: rests, say: ['Waits until the release goes on.'], menu };
  if (t.reason?.code === 'refused') return { mark: 'check_rests', chip: rests, say: [t.reason.text], menu };
  return { chip: { text: 'Checking', tone: 'work', busy: true }, menu };
}

function asideView(t: ReleaseTicket, release: Release, me: string): Partial<RowView> {
  const paused = release.state === 'paused';
  const off = paused ? PAUSED_WHY : null;
  const said = asideSaid(t, me);
  const chip: Chip = { text: 'Set aside, needs you', tone: 'warn', icon: 'warning' };
  if (t.reason?.code === 'accept_conflict')
    return {
      ...said,
      chip,
      acts: [
        { action: 'again', why: off },
        { action: 'leave', why: null },
      ],
    };
  const rest = paused ? ' The other two can be used when the release goes on.' : '';
  return {
    ...said,
    chip,
    acts: [
      { action: 'again', why: off },
      { action: 'leave', why: null },
      { action: 'accept', why: off },
    ],
    hint: `Leave it moves it out of ${release.version}. Its branch stays.${rest}`,
  };
}

function inView(t: ReleaseTicket, me: string): Partial<RowView> {
  const taken = t.reason?.code === 'accepted' ? t.reason : null;
  return {
    chip: { text: taken ? `In, ${who(taken.by, me)} accepted it` : 'In', tone: 'ok', icon: 'check' },
    quote: taken?.text || null,
  };
}

function viewOf(t: ReleaseTicket, release: Release, viewer: Viewer): Partial<RowView> {
  const paused = release.state === 'paused';
  if (t.state === 'in') return inView(t, viewer.me);
  if (release.state === 'closed') return { mark: 'not_in', chip: { text: 'Not in it', tone: 'grey', icon: 'minus' } };
  if (isAccepted(t)) return acceptedView(t, paused, viewer.me);
  switch (t.state) {
    case 'at_work':
      return {
        ...atWorkSaid(t, paused, viewer.now),
        chip: atWorkChip(t),
        asks: t.waits === 'answer',
        menu: [{ action: 'out', why: t.working ? STOP_FIRST : null }],
      };
    case 'checking':
      return checkingView(t, paused);
    case 'set_aside':
      return asideView(t, release, viewer.me);
    case 'moved_out':
      return {
        chip: { text: 'Moved out', tone: 'grey', icon: 'minus' },
        acts: [{ action: 'again', why: null }],
      };
    default:
      return { menu: [{ action: 'out', why: null }] };
  }
}

/** One row of the list. */
export function rowView(t: ReleaseTicket, release: Release, viewer: Viewer): RowView {
  const view: RowView = {
    chip: { text: 'Waiting', tone: 'grey', icon: 'clock' },
    mark: t.state,
    say: [],
    list: [],
    quote: null,
    acts: [],
    hint: null,
    asks: false,
    menu: [],
    ...viewOf(t, release, viewer),
  };
  // nothing can be pressed: the reason stays, what is about the buttons goes
  if (viewer.quiet || isEnded(release)) return { ...view, acts: [], hint: null, menu: [] };
  return view;
}

/** Whether a running release stands still because nobody started a run. */
export function standsStill(release: Release): boolean {
  if (release.state !== 'running') return false;
  const open = release.tickets.filter((t) => t.state !== 'in' && t.state !== 'moved_out');
  return open.length > 0 && open.every((t) => t.state === 'waiting');
}

/** What the window lists that a person accepts a ticket without. */
export function acceptWithout(t: ReleaseTicket, me: string): string[] {
  switch (t.reason?.code) {
    case 'missing':
      return t.missing;
    case 'run_failed':
      return [t.reason.text ? `A run that ended well. The last one: ${t.reason.text}` : 'A run that ended well'];
    case 'conflict':
      return [filesWords(t.files)];
    case 'stopped':
      return [`A run that ended well: it was stopped by ${who(t.reason.by, me)}`];
    default:
      return t.missing;
  }
}

/** The lines of the window that closes a release. */
export function closeWords(release: Release): string[] {
  const lines = ['Nothing more joins it, and it cannot be opened again.'];
  const n = release.tickets.filter((t) => t.working).length;
  if (n === 1) lines.push('1 ticket is at work: its run goes on to its end.');
  if (n > 1) lines.push(`${n} tickets are at work: their runs go on to their end.`);
  lines.push(release.approvedAt ? `The branch ${release.branch} and all tickets stay.` : 'All tickets stay.');
  if (release.state === 'handed_over' && release.prNumber)
    lines.push(`Pull request #${release.prNumber} stays open. Close it on GitHub if you do not want it.`);
  return lines;
}

export interface Found {
  ticket: Ticket;
  /** The version of the release that has it already. */
  taken: string | null;
}

/**
 * The tickets that can be added, the newest first: open ones of the project that are no story and no release and that
 * this release has not. `taken` maps a ticket to the version of the other open release it is in.
 */
export function findTickets(
  all: Ticket[],
  release: Release,
  taken: ReadonlyMap<string, string>,
  words: string,
): { found: Found[]; open: number } {
  const here = new Set(release.tickets.filter((t) => t.state !== 'moved_out').map((t) => t.key));
  const open = all.filter(
    (t) =>
      t.projectId === release.projectId &&
      !['story', 'release'].includes(t.type) &&
      !['done', 'wont_do'].includes(t.status) &&
      !here.has(t.id),
  );
  const asked = words.trim().toLowerCase();
  const found = open
    .filter((t) => t.id.toLowerCase().includes(asked) || t.title.toLowerCase().includes(asked))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((ticket) => ({ ticket, taken: taken.get(ticket.id) ?? null }));
  return { found, open: open.filter((t) => !taken.has(t.id)).length };
}

/** What a release says that somebody sets to Done by hand: title, words and how long they stay. */
export const USE_GO = [
  'Use Go',
  'A release is done when it is released, not by hand. It was not moved.',
  6000,
] as const;

/** What a branch can be named after, as the server checks it. */
export const VERSION_OK = /^[A-Za-z0-9._-]+$/;
