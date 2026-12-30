/** Who waits for the person, as the lock screen shows them (`CallLock`, `design/detail/lock.md`). */
import { askerName } from '../../components/ai/questions/words';
import type { Question } from '../../types/questions';
import { since } from '../cards';
import type { HomeSnapshot, HomeTicket } from '../types';

export interface Waiter {
  id: string;
  role: string;
  team: { name: string; color: string | null };
  /** "PM, Frontend team". */
  who: string;
  /** The ticket in the cast's log, so that a calm character hops when something happens to it. */
  subject?: string;
  /** "KAN-208 waits", under a face. */
  tag: string;
  /** The question; `''` for news, and with titles hidden. */
  text: string;
  /** "2 min"; `''` for news. */
  age: string;
  /** Yellow: something to read, or a question that can wait. */
  calm: boolean;
  /** Something to read, not a question. */
  news: boolean;
}

type Review = HomeSnapshot['reviews'][number];

/** Names one review as it stands: a later one of the same ticket is news again. */
export const newsKey = (review: Review): string => `${review.key}:${review.since ?? ''}`;

const ticketsOf = (snapshot: HomeSnapshot): HomeTicket[] => snapshot.columns.flatMap((c) => c.tickets);

/** A team's colour, as far as the answer names it. */
function colorOf(snapshot: HomeSnapshot, team: string | undefined): string | null {
  const worker = ticketsOf(snapshot).find((t) => t.worker?.name === team)?.worker;
  const resting = snapshot.restingTeams?.find((t) => t.name === team);
  const release = snapshot.release?.team === team ? snapshot.release?.teamColor : null;
  return worker?.color ?? resting?.color ?? release ?? null;
}

function tagOf(snapshot: HomeSnapshot, key: string | null): string {
  if (!key) return 'waits';
  return snapshot.release?.key === key ? `${snapshot.release.version} waits` : `${key} waits`;
}

function asked(question: Question, snapshot: HomeSnapshot, now: number): Waiter {
  const { asker } = question;
  const outside = asker.kind === 'outside';
  const name = (outside ? asker.label : asker.team) ?? '';
  return {
    id: question.id,
    role: outside ? 'guest' : (asker.role ?? 'lead'),
    team: { name, color: colorOf(snapshot, asker.team) },
    who: askerName(question),
    subject: question.ticketId ? `ticket:${question.ticketId}` : undefined,
    tag: tagOf(snapshot, question.ticketId),
    text: question.text,
    age: since(question.askedAt, now),
    calm: question.level === 'can_wait',
    news: false,
  };
}

function toRead(review: Review, snapshot: HomeSnapshot): Waiter {
  const worker = ticketsOf(snapshot).find((t) => t.key === review.key)?.worker;
  return {
    id: `news:${newsKey(review)}`,
    role: worker?.role ?? 'guest',
    team: { name: worker?.name ?? review.by, color: worker?.color ?? null },
    who: review.by,
    tag: 'ready to read',
    text: '',
    age: '',
    calm: true,
    news: true,
  };
}

/**
 * The open questions of the AIs in the server's order, those that stop the work first, then what got ready to read
 * while the screen was locked. Empty when nothing is asked: news alone waits for nobody.
 * @param seen - The reviews there were when the screen was locked.
 */
export function waitersOf(snapshot: HomeSnapshot, seen: ReadonlySet<string>, now: number): Waiter[] {
  const open = (snapshot.questions ?? []).filter((q) => q.state === 'open' && q.asker.kind !== 'board');
  if (!open.length) return [];
  const ordered = [...open].sort((a, b) => Number(a.level === 'can_wait') - Number(b.level === 'can_wait'));
  const news = snapshot.reviews.filter((r) => !seen.has(newsKey(r)));
  return [...ordered.map((q) => asked(q, snapshot, now)), ...news.map((r) => toRead(r, snapshot))];
}

/** Whether no run is at work: with nothing asked either, "Nobody is working". */
export const nobodyWorks = (snapshot: HomeSnapshot): boolean =>
  !ticketsOf(snapshot).some((t) => t.why === 'running' || t.worker?.state === 'work');
