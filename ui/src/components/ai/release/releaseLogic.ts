/**
 * What the screen of a release says (design/detail/release.md): from the answer of the server to the words, chips and
 * buttons. No React here.
 */
import type { Release, ReleaseState, ReleaseTicket, UsageRest } from '../../../types/aiReleases';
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
export const PAUSING = 'The release is being paused';
export const STOPPING = 'The run is being stopped';
export const ALL_IN = 'Every ticket is in.';
export const NO_READING = 'No reading of your Claude usage. The team goes on.';
const ITS_TURN = 'Waits for its turn.';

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
  /** What "Leave it for later" does, under the buttons. */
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

/** The chip of a release: one whose tickets are all in is not ready while the last pass goes on. */
export const releaseChip = ({ state, looking }: Pick<Release, 'state' | 'looking'>): Chip =>
  state === 'ready' && looking ? { text: 'Last look', tone: 'work' } : RELEASE_CHIP[state];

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
      return `Paused by ${who(by, me)}. The tickets at work end their run; nothing joins and nothing new starts until you go on.`;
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
  const until = t.limitUntil ?? t.resumeAt;
  if (!until) return `${reached} It goes on by itself when the limit has ended.`;
  return `${reached} It goes on by itself shortly after ${untilWords(until, now)}.`;
}

/** Why nobody is at a ticket of a release that is on its way. */
function idleWords(t: ReleaseTicket, paused: boolean): string {
  if (paused) return 'Waits until the release goes on.';
  return t.waitsFor?.length ? `Waits for ${andWords(t.waitsFor)}.` : ITS_TURN;
}

/** Its next run waits, in the queue or for the AI service: nobody is at it yet. */
const isQueued = (t: ReleaseTicket) => !!t.queuedWhy;

/** What a row at work says: why it came back, and whether somebody is at it. */
function atWorkSaid(t: ReleaseTicket, paused: boolean, now: number): Said {
  if (t.waits === 'answer') return { say: [], list: [] };
  if (t.waits === 'limit') return { say: [limitWords(t, now)], list: [] };
  const idle = isQueued(t) ? sentence(t.queuedWhy ?? '') : idleWords(t, paused);
  const works = t.working && !isQueued(t);
  const last = works ? [] : [idle];
  switch (t.reason?.code) {
    case 'missing':
      return { say: ['Sent back with this list:', ...last], list: t.missing };
    case 'run_failed':
      return { say: [works ? 'The run failed. A new one is at it.' : `The run failed. ${idle}`], list: [] };
    case 'conflict':
      return {
        say: [`Its team has to bring the two together first. ${filesWords(t.files)}`, ...last],
        list: [],
      };
    default:
      return { say: last, list: [] };
  }
}

/** A ticket whose team came back without a word on what it does differently. */
function noNoteSaid(t: ReleaseTicket): Said {
  const aside = 'It did not say what it does differently, so it is set aside.';
  if (t.missing.length) return { say: [`${aside} This is still missing:`], list: t.missing };
  if (t.files.length) return { say: [`${aside} ${filesWords(t.files)}`], list: [] };
  return { say: [t.reason?.text ? `${aside} ${sentence(t.reason.text)}` : aside], list: [] };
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
    case 'no_note':
      return noNoteSaid(t);
    case 'stopped':
      return { say: [t.reason.by ? `Stopped by ${who(t.reason.by, me)}` : 'Stopped'], list: [] };
    default:
      return { say: [t.reason?.text || tries], list: [] };
  }
}

function atWorkChip(t: ReleaseTicket): Chip {
  const text = t.attempts > 3 ? 'At work, one more try' : `At work, try ${Math.max(t.attempts, 1)} of 3`;
  const turns = t.working && !t.waits && !isQueued(t);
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
    hint: `Leave it for later moves it out of ${release.version}. Its branch stays.${rest}`,
  };
}

function inView(t: ReleaseTicket, me: string): Partial<RowView> {
  const taken = t.reason?.code === 'accepted' ? t.reason : null;
  return {
    chip: { text: taken ? `In, ${who(taken.by, me)} accepted it` : 'In', tone: 'ok', icon: 'check' },
    quote: taken?.text || null,
  };
}

/** Why a ticket that has not begun does not: what holds its run in the queue, or the ticket it waits for. */
function waitingSaid(t: ReleaseTicket): string[] {
  if (t.queuedWhy) return [sentence(t.queuedWhy)];
  return t.waitsFor?.length ? [`Waits for ${andWords(t.waitsFor)}.`] : [];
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
      return {
        say: waitingSaid(t),
        menu: [{ action: 'out', why: null }],
      };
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

/** "KAN-207", "KAN-207 and KAN-208", "a, b, c, d, e and 3 more". */
export function andWords(keys: string[]): string {
  if (keys.length < 2) return keys.join('');
  if (keys.length > 6) return namesWords(keys);
  return `${keys.slice(0, -1).join(', ')} and ${keys[keys.length - 1]}`;
}

/** The tickets with a run that is at work now, not one that waits in the queue or for somebody. */
const atWork = (release: Release) =>
  release.tickets.filter((t) => ['waiting', 'at_work'].includes(t.state) && t.working && !t.waits && !isQueued(t));

/** "KAN-209 is at work. KAN-207 and KAN-208 wait for KAN-211.": empty when neither is so. */
export function progressWords(release: Release): string {
  const busy = atWork(release).map((t) => t.key);
  const said = busy.length ? [`${andWords(busy)} ${busy.length === 1 ? 'is' : 'are'} at work.`] : [];
  const groups = new Map<string, string[]>();
  for (const t of release.tickets) {
    if (t.working || t.state === 'in' || t.state === 'moved_out' || t.state === 'set_aside') continue;
    if (!t.waitsFor?.length) continue;
    const blockers = andWords(t.waitsFor);
    groups.set(blockers, [...(groups.get(blockers) ?? []), t.key]);
  }
  for (const [blockers, keys] of groups)
    said.push(`${andWords(keys)} ${keys.length === 1 ? 'waits' : 'wait'} for ${blockers}.`);
  return said.join(' ');
}

/** Why a ticket whose work is done does not join, when nobody works on it and nothing else goes on. */
function heldUpWords(release: Release): string {
  const held = release.tickets.find((t) => t.state === 'checking' && t.reason?.code === 'refused' && !t.working);
  if (!held?.reason?.text || atWork(release).length) return '';
  return `${held.key} cannot join yet: ${held.reason.text}`;
}

/** How many questions a person has to answer before anything can start again; 0 when something still can. */
export function questionsInTheWay(release: Release): number {
  if (release.state !== 'running' || !release.questions) return 0;
  const stands = (t: ReleaseTicket) => {
    if (t.state === 'in' || t.state === 'moved_out' || (t.state === 'set_aside' && !isAccepted(t))) return true;
    if (t.state === 'checking' || isAccepted(t) || t.waits === 'limit') return false;
    return t.waits === 'answer' || (!t.working && !!t.waitsFor?.length);
  };
  return release.tickets.every(stands) ? release.questions : 0;
}

/** "16:00" today, "Monday, 9:00" in the next days, "14 Jan, 09:00" after that. */
export function untilWords(iso: string, now: number): string {
  const at = new Date(iso);
  const hour = hourWords(at.getTime()).replace(/^0/, '');
  if (at.toDateString() === new Date(now).toDateString()) return hour;
  const days = (at.getTime() - now) / 86_400_000;
  return days < 7 ? `${at.toLocaleDateString('en-US', { weekday: 'long' })}, ${hour}` : dayWords(iso);
}

/** What stands above the list of a release that is on its way, and why nothing new starts. */
export interface Standing {
  note: { text: string; tone: 'plain' | 'warn'; icon?: LineIconName; link?: 'keep' } | null;
  /** The one line that counts, in bold. */
  strong?: string;
  /** What goes on. */
  line?: string;
  /** It goes on when a person has answered. */
  asks?: boolean;
}

function restStanding(rest: UsageRest, release: Release, now: number): Standing {
  const used = `${rest.used}% of the ${rest.window === 'seven_day' ? 'week' : '5 hours'} is used.`;
  const until = rest.until ? untilWords(rest.until, now) : 'there is room again';
  const busy = atWork(release).map((t) => t.key);
  const note = (text: string) => ({ text, tone: 'warn', icon: 'pause', link: 'keep' }) as const;
  if (busy.length) {
    const ends = `${andWords(busy)} ${busy.length === 1 ? 'finishes' : 'finish'}`;
    return { note: note(`${used} ${ends}; no new ticket starts until ${until}.`), line: progressWords(release) };
  }
  return {
    note: note(`${used} You keep ${rest.keep}%, so no new ticket starts above ${100 - rest.keep}%.`),
    strong: `Rests until ${until}`,
  };
}

/** Where a running or ready release stands: the first of these that is so (design/detail/drive.md). */
export function standingOf(release: Release, now: number): Standing {
  if (release.state === 'ready') return { note: null, line: ALL_IN };
  if (release.state !== 'running') return { note: null };
  const questions = questionsInTheWay(release);
  if (questions)
    return {
      note: { text: `Nothing else can start until you answer ${plural(questions, 'question')}.`, tone: 'warn' },
      asks: true,
    };
  const limited = release.tickets.filter((t) => t.state !== 'in' && t.state !== 'moved_out' && t.waits === 'limit');
  if (limited.length) {
    const [one] = limited;
    const keeps = limited.length === 1 ? 'keeps its place' : 'keep their places';
    return {
      note: { text: limitWords(one, now), tone: 'warn', icon: 'pause' },
      line: `${andWords(limited.map((t) => t.key))} ${keeps}. This does not count as a try.`,
    };
  }
  if (release.rest) return restStanding(release.rest, release, now);
  const line = [heldUpWords(release), progressWords(release)].filter(Boolean).join(' ');
  return { note: release.noReading ? { text: NO_READING, tone: 'plain' } : null, line };
}

/** What the window says that stops a release. */
export function stopWords(release: Release): string {
  const n = release.tickets.filter((t) => t.working).length;
  if (!n) return 'No run is at work. Nothing is set aside, and the release is paused.';
  const runs = n === 1 ? '1 run is at work: it is cancelled.' : `${n} runs are at work: they are cancelled.`;
  return `${runs} Nothing is set aside, and the release is paused.`;
}

/** How the board's sentence about files a branch's commits hold begins. */
const HELD_FILES = 'Commits of this branch hold files that must not be pushed';

/** How many held files the board's sentence names before it only counts the rest. */
export const NAMED_FILES = 8;

const heldLines = (lines: string[]) => lines.filter((line) => line.startsWith(HELD_FILES));

/** Whether the board's sentence only counts some of the held files. */
export const countsMoreFiles = (lines: string[]) => heldLines(lines).some((line) => / and \d+ more\./.test(line));

/**
 * Whether an accept over these lines is also the person's word that the held files are fine: only when all can be seen,
 * in the sentence or in `files`.
 */
export const acceptsHeldFiles = (lines: string[], files: string[] = []) =>
  heldLines(lines).length > 0 && (files.length > 0 || !countsMoreFiles(lines));

/** What a window that accepts says when [`acceptsHeldFiles`]. */
export const acceptingSaysFine = (files: string[] = []) => {
  const which = files.length > NAMED_FILES ? `all ${files.length} files` : 'these files';
  return `Accepting also says you looked at ${which} and they are fine to push.`;
};

/**
 * What the window lists that a person accepts a ticket without: why it was set aside, and the board's sentence about
 * held files wherever the row has it, so no held file is accepted unseen.
 */
export function acceptWithout(t: ReleaseTicket, me: string): string[] {
  const lines = setAsideFor(t, me);
  const held = [...t.missing, t.reason?.text ?? ''].filter((line) => line.startsWith(HELD_FILES));
  return [...lines, ...new Set(held.filter((line) => !lines.includes(line)))];
}

function setAsideFor(t: ReleaseTicket, me: string): string[] {
  switch (t.reason?.code) {
    case 'refused':
      return t.reason.text?.startsWith(HELD_FILES) ? [t.reason.text] : t.missing;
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
