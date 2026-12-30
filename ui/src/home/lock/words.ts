/** What a locked screen says: its clock, and what happens on a card (`LkNames`, `LkBoard`, `CallLock`). */
import { stepLine, type CardView } from '../cards';
import type { HomeTicket } from '../types';

/** The app speaks English: an English system keeps its own order, another one gets British English. */
const english = (): string => (navigator.language?.startsWith('en') ? navigator.language : 'en-GB');

/** The time with the system's 12 or 24 hours. */
export const timeOf = (at: number): string => {
  const { hour12 } = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions();
  const hours = hour12 ? { hour12, hour: 'numeric' as const } : { hourCycle: 'h23' as const };
  return new Date(at).toLocaleTimeString(english(), { hour: '2-digit', minute: '2-digit', ...hours });
};

/** "Tuesday 14 October". */
export const dateOf = (at: number): string =>
  new Date(at)
    .toLocaleDateString(english(), { weekday: 'long', day: 'numeric', month: 'long' })
    .replace(/^(\w+),/, '$1');

const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0);

/** The days between the day of `then` and the day of `now`, by the calendar of this computer. */
const daysBetween = (then: number, now: number): number => Math.round((midnight(now) - midnight(then)) / 86_400_000);

function ago(days: number): string {
  if (days <= 0) return 'today';
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** "finished today", "changed 5 days ago"; `''` without a time. */
function when(t: HomeTicket, now: number): string {
  if (!t.updatedAt) return '';
  const verb = t.status === 'done' ? 'finished' : 'changed';
  return `${verb} ${ago(daysBetween(Date.parse(t.updatedAt), now))}`;
}

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** The statuses whose half card says when the ticket last changed. */
const DATED: ReadonlySet<string> = new Set(['todo', 'backlog', 'done']);

export interface Words {
  now: number;
  /** Somebody waits: the cards then keep the words of `CallLock`. */
  asks: boolean;
  hidden: boolean;
}

/** What a half card says without its title: what it waits for, else when it changed, else how far it is. */
function howOf(t: HomeTicket, card: CardView, now: number): string {
  if (t.why === 'waits') return 'Waits for your answer';
  if (t.why === 'review') return 'Asks for your review';
  if (card.total) return stepLine(card, now);
  if (t.why === 'running') return 'Working';
  return capital(when(t, now));
}

/** The second line of a half card. */
function subOf(card: CardView, t: HomeTicket, { now, asks, hidden }: Words): string {
  if (hidden) return howOf(t, card, now);
  // as the question screen says it, whose cards these are while somebody waits
  if (asks && t.why === 'review') return 'Asks for your review';
  if (asks && t.status === 'done' && t.note) return t.note;
  if (asks || card.sub !== t.key || !DATED.has(t.status)) return card.sub;
  const said = when(t, now);
  return said ? `${t.key}, ${said}` : card.sub;
}

/** The line of a whole card. */
function lineOf(card: CardView, t: HomeTicket, { asks, hidden }: Words): string {
  const running = t.why === 'running';
  if (!hidden) return running && !asks ? 'Working' : card.line;
  // the note of the board may name the ticket's content
  if (t.why === 'waits') return asks ? 'Waits for you' : 'Waits for your answer';
  if (!running) return '';
  return asks && card.total ? `Step ${card.done} of ${card.total}` : 'Working';
}

/**
 * A card with the words of the lock screen. With `hidden`, `t` comes from `withoutTitles`: its title is its key.
 * A half card then names the person too, since it has no line for them.
 */
export function lockCard(card: CardView, t: HomeTicket, words: Words): CardView {
  const who = words.hidden && card.whoName ? `${card.key}, ${card.whoName}` : card.title;
  return {
    ...card,
    halfTitle: who,
    sub: subOf(card, t, words),
    line: lineOf(card, t, words),
    // under a question a half card says nothing of waiting, and a finished one is ticked
    unsaid: words.asks && !words.hidden,
    // the tick stands where a character would
    tick: words.asks && t.status === 'done' && !card.cast,
    told: words.hidden,
    // beside a character only somebody waits; without one the card says its steps
    cast: words.asks ? card.cast : null,
  };
}
