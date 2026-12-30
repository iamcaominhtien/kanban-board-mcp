/** What a card says and looks like, worked out from one ticket (`design/detail/desk.js`, `home.md`). */
import { STEP } from './layout';
import { hasRun } from './characters/stage';
import { trailingNumber, type CastState } from './characters/cast';
import type { HomeTicket, Status } from './types';

/** The card's colour, which says why it is there; `''` is the plain cream card. */
export type Tone = 'waits' | 'running' | 'own' | 'failed' | 'idle' | 'review' | 'done' | '';

export interface CardView {
  key: string;
  title: string;
  /** Set where a half card says something else than a whole one: the lock screen with titles hidden. */
  halfTitle?: string;
  tone: Tone;
  /** `FE`, `BE`, `CC` or a person's initials. */
  who: string;
  /** The name behind `who`. */
  whoName: string;
  /** The line under the title of a half card. */
  sub: string;
  /** Whether the card may grow to a whole one. */
  grows: boolean;
  team: string;
  line: string;
  done: number;
  total: number;
  startedAt: string | null;
  /** The character on the card; `null` without a run. */
  cast: { role: string; color: string | null; state: CastState } | null;
  /** The lock screen under a question: a half card that waits has no line saying so. */
  unsaid?: boolean;
  /** The lock screen under a question: a finished card has a tick where its person stands. */
  tick?: boolean;
  /** The lock screen with titles hidden: a half card keeps its second line beside a character too. */
  told?: boolean;
}

const TEAM_BADGES: Record<string, string> = { 'Frontend team': 'FE', 'Backend team': 'BE' };
const WAITS = 'Waits for your answer';
/** A title up to this long leaves room for the key under it. */
const SHORT_TITLE = 27;

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0].toUpperCase())
    .join('');

function toneOf(t: HomeTicket): Tone {
  switch (t.why) {
    case 'waits':
      return 'waits';
    case 'running':
      return t.worker?.kind === 'outside' ? 'own' : 'running';
    case 'quiet':
      return 'idle';
    case 'failed':
      return 'failed';
    case 'review':
      return 'review';
    default:
      if (t.status === 'done') return 'done';
      return t.status === 'in-progress' ? 'idle' : '';
  }
}

function badge(t: HomeTicket): { who: string; whoName: string } {
  const w = t.worker;
  if (w?.kind === 'outside') return { who: 'CC', whoName: 'Your Claude Code' };
  if (w) return { who: TEAM_BADGES[w.name] ?? initials(w.name), whoName: w.name };
  return { who: t.person?.initials ?? '', whoName: t.person?.name ?? '' };
}

/**
 * One ticket as a card.
 * @param t - The ticket.
 * @param reviewAsked - The keys of the tickets whose review is asked of the person.
 */
export function cardOf(t: HomeTicket, reviewAsked: ReadonlySet<string>): CardView {
  const tone = toneOf(t);
  const short = [...t.title].length <= SHORT_TITLE;
  let sub = short ? t.key : '';
  if (short && tone === 'review' && reviewAsked.has(t.key)) sub = `${t.key}, asks for your review`;
  const team = t.worker?.name ?? '';
  return {
    key: t.key,
    title: t.title,
    tone,
    ...badge(t),
    sub,
    grows: tone === 'waits' || tone === 'running' || tone === 'own' || t.why === 'quiet',
    team,
    line: t.note ?? '',
    done: t.tasksDone,
    total: t.tasksTotal,
    startedAt: t.startedAt,
    cast: hasRun(t) ? { role: t.worker!.role, color: t.worker!.color, state: t.worker!.state } : null,
  };
}

/** How long since `time`, the way Home says it: "2 min", "5 h", "3 d". */
export function since(time: string, now: number): string {
  const min = Math.max(0, Math.floor((now - Date.parse(time)) / 60000));
  if (min < 60) return `${min} min`;
  return min < 1440 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`;
}

/** "2 of 5, 2 min": the steps done and the time at work, as far as the ticket has them. */
export function stepLine(card: CardView, now: number): string {
  const parts: string[] = [];
  if (card.total) parts.push(`${card.done} of ${card.total}`);
  if (card.startedAt) parts.push(since(card.startedAt, now));
  return parts.join(', ');
}

/** The second line of a half card: one that waits has no line under its title, so it says it where the key stands. */
export function secondLine(card: CardView, whole: boolean): string {
  return card.tone === 'waits' && !whole && !card.unsaid ? WAITS : card.sub;
}

/** What a screen reader hears for a card. */
export function cardLabel(card: CardView, whole: boolean): string {
  const rest = whole ? [card.team, card.line] : [card.whoName, secondLine(card, false).replace(card.key, '')];
  const said = rest.map((s) => s.replace(/^, /, '')).filter(Boolean);
  return [`${card.key}, ${card.title}.`, said.join(', ')].filter(Boolean).join(' ');
}

/** Done shows at most this many cards. */
const DONE_SHOWN = 3;

/** One column as `staying` reads it. */
export interface Room {
  cards: readonly CardView[];
  /** The height between the first card and the floor. */
  room: number;
  status: Status;
}

/** Whether the chosen places of one column can all be whole cards: each takes one step more than a half one. */
const allFit = (places: readonly number[], room: number): boolean =>
  [...places].sort((a, b) => a - b).every((place, before) => (place + before + 2) * STEP <= room);

/**
 * The cards with a run that keep a whole card also where a column is too full for it, so that their character can move:
 * those that changed last, at most `most` over the whole board (`design/detail/cast.md`).
 * @param changedAt - When the run of a ticket last changed.
 */
export function staying(columns: readonly Room[], changedAt: (key: string) => number, most: number): Set<string> {
  const running = columns.flatMap((column, at) =>
    column.cards
      .slice(0, column.status === 'done' ? DONE_SHOWN : undefined)
      .map((card, place) => ({ card, at, place }))
      .filter(({ card }) => card.cast && card.grows),
  );
  running.sort(
    (a, b) => changedAt(b.card.key) - changedAt(a.card.key) || trailingNumber(a.card.key) - trailingNumber(b.card.key),
  );
  const taken = columns.map((): number[] => []);
  const kept = new Set<string>();
  for (const { card, at, place } of running) {
    if (kept.size === most) break;
    if (!allFit([...taken[at], place], columns[at].room)) continue;
    taken[at].push(place);
    kept.add(card.key);
  }
  return kept;
}

/**
 * Which of a column's cards are drawn: as many half cards as fit, then the ones that may grow do so from the top while
 * all of them still fit. Those that stay whole are counted first, so fewer half cards follow them.
 * @param cards - The column's cards in their order.
 * @param room - The height between the first card and the floor.
 * @param status - The column.
 * @param stay - The keys `staying` chose.
 */
export function fill(
  cards: readonly CardView[],
  room: number,
  status: Status,
  stay: ReadonlySet<string> = new Set(),
): [CardView, boolean][] {
  const max = status === 'done' ? DONE_SHOWN : Infinity;
  const shown: CardView[] = [];
  let used = 0;
  for (const card of cards.slice(0, max)) {
    const height = stay.has(card.key) ? 2 * STEP : STEP;
    if (used + height > room) break;
    shown.push(card);
    used += height;
  }
  return shown.map((card) => {
    if (stay.has(card.key)) return [card, true];
    // a whole card is one step taller than a half one
    const whole = card.grows && used + STEP <= room;
    if (whole) used += STEP;
    return [card, whole];
  });
}
