/** Who calls and what they say, read from the answer of the board (`design/detail/call.md`). */
import { askerName } from '../../components/ai/questions/words';
import type { Question } from '../../types/questions';
import { roleOf } from '../characters/cast';
import type { HomeSnapshot, HomeTicket } from '../types';
import { isNews } from './model';

export interface Person {
  role: string;
  team: { name: string; color: string | null };
  who: string;
}

export interface Choice {
  key: string;
  label: string;
  cost: string;
  suggested: boolean;
  needsReason: boolean;
}

/** One who calls: a question, or a ticket that is ready to read. */
export interface Entry {
  id: string;
  projectId: string;
  ticket: string | null;
  person: Person;
  /** The words under one who waits. */
  tag: string;
  /** The line under who asks. */
  sub: string;
  text: string;
  /** The suggested one first; empty for a question to be answered in own words. */
  options: Choice[];
}

type Review = HomeSnapshot['reviews'][number];

export const OPEN_PAGE = 'open';
export const NOT_NOW = 'later';

const NEWS_OPTIONS: Choice[] = [
  { key: OPEN_PAGE, label: 'Open the page', cost: '', suggested: false, needsReason: false },
  { key: NOT_NOW, label: 'Not now', cost: '', suggested: false, needsReason: false },
];

/** The id of a news call: a ticket ready to read, once for each time it got ready. */
export const newsId = (review: Review): string => `news:${review.key}:${review.since ?? ''}`;

const ticketsOf = (snapshot: HomeSnapshot): HomeTicket[] => snapshot.columns.flatMap((column) => column.tickets);

/** A team's colour, as far as the answer names it. */
function colorOf(snapshot: HomeSnapshot, team: string | undefined): string | null {
  if (!team) return null;
  const worker = ticketsOf(snapshot).find((t) => t.worker?.name === team)?.worker;
  const resting = snapshot.restingTeams?.find((t) => t.name === team);
  const release = snapshot.release?.team === team ? snapshot.release.teamColor : null;
  return worker?.color ?? resting?.color ?? release;
}

function personOf(question: Question, snapshot: HomeSnapshot): Person {
  const { asker } = question;
  const outside = asker.kind === 'outside';
  const team = outside ? asker.label : asker.team;
  return {
    role: outside ? 'guest' : (asker.role ?? 'lead'),
    team: { name: team ?? '', color: colorOf(snapshot, asker.team) },
    who: whoAsks(question),
  };
}

/** Role keys that do not read as words. */
const SPELLED = new Set(['ba', 'qa', 'tech_writer']);

/** "Technical writer, Backend team": as `askerName`, with such a key in the words its character says. */
function whoAsks(question: Question): string {
  const { kind, role, team } = question.asker;
  if (kind !== 'team' || !role || !(SPELLED.has(role) || role.includes('_'))) {
    return askerName(question);
  }
  return `${roleOf(role).name}, ${team || 'The team'}`;
}

function subOf(snapshot: HomeSnapshot, key: string | null, title: string | undefined): string {
  if (!key) return '';
  const known = title ?? ticketsOf(snapshot).find((t) => t.key === key)?.title;
  return known ? `${key}, ${known}` : key;
}

function tagOf(snapshot: HomeSnapshot, key: string | null): string {
  if (!key) return 'waits';
  const { release } = snapshot;
  return release?.key === key ? `${release.version} waits` : `${key} waits`;
}

/** The suggested answer first, the others as the server has them. */
const suggestedFirst = (options: Choice[]): Choice[] =>
  [...options].sort((a, b) => Number(b.suggested) - Number(a.suggested));

/** A question as a call: who asks, what, and the answers with the suggested one first. */
export function questionEntry(question: Question, snapshot: HomeSnapshot): Entry {
  return {
    id: question.id,
    projectId: question.projectId,
    ticket: question.ticketId,
    person: personOf(question, snapshot),
    tag: tagOf(snapshot, question.ticketId),
    sub: subOf(snapshot, question.ticketId, undefined),
    text: question.text,
    options: suggestedFirst(question.options),
  };
}

/** The project of a ticket: the news may be of another board than the one shown. */
function projectOf(snapshot: HomeSnapshot, key: string): string {
  const prefix = key.slice(0, key.lastIndexOf('-'));
  return (snapshot.projects ?? []).find((p) => p.prefix === prefix)?.id ?? snapshot.project?.id ?? '';
}

/** A page that is ready to read, as a call with "Open the page" and "Not now". */
export function newsEntry(review: Review, snapshot: HomeSnapshot): Entry {
  const worker = ticketsOf(snapshot).find((t) => t.key === review.key)?.worker;
  const who = worker ? `${worker.name}` : review.by;
  return {
    id: newsId(review),
    projectId: projectOf(snapshot, review.key),
    ticket: review.key,
    person: { role: worker?.role ?? 'guest', team: { name: who, color: worker?.color ?? null }, who: review.by },
    tag: 'ready to read',
    sub: subOf(snapshot, review.key, review.title),
    text: `${review.title || review.key} is ready to read.`,
    options: NEWS_OPTIONS,
  };
}

/** A question an AI asks, that stops the work: it calls. A question of the board itself stays in "Your turn". */
export const calls = (question: Question): boolean =>
  question.state === 'open' && question.level === 'stops' && question.asker.kind !== 'board';

/** Whether "Take all" can answer it: it has a suggestion that needs no reason. */
export const suggestionOf = (entry: Entry): Choice | undefined =>
  isNews(entry.id) ? undefined : entry.options.find((o) => o.suggested && !o.needsReason);

/** "PM, Frontend": who said it, on the line of an answer. */
export const shortWho = (who: string): string => who.replace(/ team$/i, '');
