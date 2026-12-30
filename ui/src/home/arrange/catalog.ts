/**
 * What the gallery lists: the categories, one line about each widget, and why one is offered "For you now"
 * (`design/detail/gallery.md`). The Board widget is not listed: it is for a layout without a board.
 */
import type { PaintingId } from '../paint/paintings';
import { gone } from '../widgets/away';
import type { HomeSnapshot, Status } from '../types';

export type CategoryId = 'now' | 'you' | 'work' | 'cost' | 'board' | 'pc';

export const CATEGORIES: readonly (readonly [CategoryId, string])[] = [
  ['now', 'For you now'],
  ['you', 'Needs you'],
  ['work', 'Work going on'],
  ['cost', 'What it costs'],
  ['board', 'The board'],
  ['pc', 'Computer'],
];

export interface Item {
  id: string;
  category: Exclude<CategoryId, 'now'>;
  about: string;
}

const item = (category: Item['category'], id: string, about: string): Item => ({ id, category, about });

export const ITEMS: readonly Item[] = [
  item('you', 'your_turn', 'The question itself. Answer it here.'),
  item('you', 'review', 'Reviews asked of you.'),
  item('you', 'overdue', 'Tickets past their date.'),
  item('you', 'next_up', 'The next ticket nothing blocks.'),
  item('you', 'ready_to_close', 'All ticked, and not Done yet.'),
  item('you', 'away', 'What changed since you left.'),
  item('you', 'waiting_on', 'On whom, and for how long.'),
  item('work', 'ticket', 'One ticket and its progress.'),
  item('work', 'at_work', 'Everybody who works now.'),
  item('work', 'checks', 'Pull requests and their checks.'),
  item('work', 'waiting_to_start', 'Runs in line, and what they wait for.'),
  item('work', 'just_now', 'The last changes.'),
  item('work', 'day_so_far', 'Work and waiting, hour by hour.'),
  item('work', 'release', 'One release and what Go still needs.'),
  item('cost', 'claude_usage', 'What is left of the 5 hours.'),
  item('cost', 'tokens', 'One cypress for each day.'),
  item('cost', 'context', 'How full each run is.'),
  item('board', 'one_column', 'Any column of the board.'),
  item('board', 'done_today', 'One star for each ticket.'),
  item('board', 'people', 'What each person has open.'),
  item('board', 'board_ai', 'Ask about this board.'),
  item('board', 'open_board', 'Opens the app.'),
  item('board', 'new_ticket', 'Opens an empty ticket.'),
  item('pc', 'apps', 'Your desktop icons in one place.'),
];

/** The columns One column can be asked for. */
export const COLUMN_CHOICES: readonly (readonly [Status, string])[] = [
  ['todo', 'To do'],
  ['in-progress', 'In progress'],
  ['review', 'Review'],
  ['testing', 'Testing'],
  ['done', 'Done'],
];

/** When the person came back, and the time now. */
export interface Times {
  now: number;
  backAt?: number;
}

type Why = (snapshot: HomeSnapshot, times: Times) => string | null;

const over = (percent: number, limit: number, words: string): string | null => (percent > limit ? words : null);

const inProgress = (snapshot: HomeSnapshot) => snapshot.columns.find((c) => c.status === 'in-progress');

/** A widget is offered only while its sentence is true. */
const WHY: Record<string, Why> = {
  review: ({ reviews }) => {
    const n = reviews.length;
    if (!n) return null;
    return n === 1 ? '1 review is asked of you.' : `${n} reviews are asked of you.`;
  },
  overdue: ({ overdue }) => {
    const n = overdue?.length ?? 0;
    if (!n) return null;
    return n === 1 ? '1 ticket is past its date.' : `${n} tickets are past their date.`;
  },
  // a ticket in progress that no AI is at is the person's own
  next_up: (snapshot) => {
    const mine = inProgress(snapshot)?.tickets.some((t) => !t.worker);
    return snapshot.nextUp && !mine ? 'You have no ticket in progress.' : null;
  },
  away: ({ away }, { now, backAt }) => {
    if (!away || away.moved + away.questions + away.failedRuns === 0) return null;
    return `You were away for ${gone(away.since, backAt ?? now)}.`;
  },
  ticket: (snapshot) => {
    const n = inProgress(snapshot)?.total ?? 0;
    if (!n) return null;
    return n === 1 ? '1 ticket is being worked on.' : `${n} tickets are being worked on.`;
  },
  checks: ({ pulls }) => {
    const failed = pulls?.find((p) => p.state === 'failed');
    return failed ? `The checks of ${failed.number} failed.` : null;
  },
  claude_usage: ({ usage }) => {
    const used = Math.round(Math.max(0, ...(usage ?? []).map((u) => u.fiveHour?.used ?? 0)));
    return over(used, 50, `${used}% of the 5 hours is used.`);
  },
  context: ({ context }) => {
    const percent = Math.round(Math.max(0, ...(context ?? []).map((c) => c.percent)));
    return over(percent, 80, `One run has filled ${percent}%.`);
  },
};

/** Why a widget is offered now, `null` when it is not. */
export const reasonFor = (id: string, snapshot: HomeSnapshot | null, times: Times): string | null =>
  (snapshot && WHY[id]?.(snapshot, times)) ?? null;

/** The widgets of a category. */
export const inCategory = (category: CategoryId, snapshot: HomeSnapshot | null, times: Times): Item[] =>
  ITEMS.filter((i) => (category === 'now' ? reasonFor(i.id, snapshot, times) !== null : i.category === category));

/** The widgets whose name or line holds `query`; One column also has the names of its columns. */
export function matching(query: string, nameOf: (id: string) => string, painting: PaintingId = 'starry'): Item[] {
  const wanted = query.trim().toLocaleLowerCase();
  return ITEMS.filter((i) => {
    const columns = i.id === 'one_column' ? COLUMN_CHOICES.map(([, name]) => name) : [];
    return [nameOf(i.id), aboutIn(i, painting), ...columns].some((words) => words.toLocaleLowerCase().includes(wanted));
  });
}

/** The lines that name a drawing only The Starry Night has, as the other paintings say them. */
const PAINTED_ABOUT: Readonly<Record<string, string>> = {
  tokens: 'One mark for each day.',
  done_today: 'One mark for each ticket.',
};

/** What a widget is, in the words that fit the painting on screen. */
export const aboutIn = (item: Item, painting: PaintingId): string =>
  (painting === 'starry' ? undefined : PAINTED_ABOUT[item.id]) ?? item.about;
