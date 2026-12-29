/**
 * The readings of the page of character states: for each `cast.*` state of `design/detail/states.json`, the answers of
 * the board that lead to it, in the words and tickets of the design page (`cast.html`).
 */
import camelcaseKeys from 'camelcase-keys';
import type { Question } from '../../types/questions';
import type { Movement } from '../settings';
import type { HomeColumn, HomeRelease, HomeSnapshot, HomeTicket, HomeWorker, Status, Stone } from '../types';
import design from './board.json';

export interface CastSample {
  /** The answers of the board, one after the other; the last one stays. */
  readings: HomeSnapshot[];
  movement?: Movement;
  /** The sheets never arrive, or cannot be loaded. */
  sheets?: 'hang' | 'fail';
  /** After the first answer the board cannot be reached. */
  offline?: boolean;
  /** The widgets at the foot, as `?widgets=` names them; the usual ones when not given. */
  widgets?: string;
}

const BACKEND = '#4A48B8';
const FRONTEND = '#2E6F40';
const DOCS = '#B8327A';
const TEAMS: Record<string, string | null> = {
  'Backend team': BACKEND,
  'Frontend team': FRONTEND,
  'Operations team': null,
  'Design team': '#FFF59D',
};

const worker = (name: string, role: string, state: HomeWorker['state']): HomeWorker => ({
  kind: 'team',
  name,
  color: name in TEAMS ? TEAMS[name] : BACKEND,
  role,
  state,
});

/** A ticket of a sample, with `over` put in. */
export const ticket = (key: string, title: string, over: Partial<HomeTicket> = {}): HomeTicket => ({
  key,
  title,
  status: 'in-progress',
  priority: 'medium',
  parent: null,
  why: 'running',
  updatedAt: null,
  tasksDone: 0,
  tasksTotal: 0,
  person: null,
  worker: null,
  note: null,
  runId: `r-${key}`,
  startedAt: null,
  lastStepAt: null,
  ...over,
});

const COLUMNS: readonly (readonly [Status, string])[] = [
  ['backlog', 'Backlog'],
  ['todo', 'To do'],
  ['in-progress', 'In progress'],
  ['review', 'Review'],
  ['testing', 'Testing'],
  ['done', 'Done'],
];

const columnsOf = (tickets: HomeTicket[]): HomeColumn[] =>
  COLUMNS.map(([status, name]) => {
    const own = tickets.filter((t) => t.status === status);
    return { status, name, total: own.length, tickets: own };
  });

/** One answer of the board with these tickets, `over` put in. */
export const reading = (tickets: HomeTicket[], over: Partial<HomeSnapshot> = {}): HomeSnapshot => ({
  at: '2026-10-14T14:32:00Z',
  project: { id: 'p1', name: 'Kanban Redesign', prefix: 'KAN' },
  projects: [{ id: 'p1', name: 'Kanban Redesign', prefix: 'KAN', open: 9, waits: 0 }],
  days: 7,
  columns: columnsOf(tickets),
  reviews: [],
  ...over,
});

interface Card {
  team?: string;
  role?: string;
  state?: HomeWorker['state'];
  title?: string;
  line?: string;
  status?: Status;
}

const HELD = 'Import retries after a dropped connection';

/** `n` minutes ago by the clock the page is read with, so a time since reads as on the design page. */
const ago = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

/** The card of KAN-145 with its character. */
function card(o: Card = {}): HomeTicket {
  const state = o.state ?? 'work';
  return ticket('KAN-145', o.title ?? HELD, {
    status: o.status ?? 'in-progress',
    why: state === 'ask' || state === 'stuck' ? 'waits' : 'running',
    note: o.line ?? 'Step 2 of 6',
    // as a real run has them
    tasksDone: 2,
    tasksTotal: 6,
    startedAt: ago(31),
    worker: worker(o.team ?? 'Backend team', o.role ?? 'dev', state),
  });
}

/** A card nobody's AI is on, with the initials of its person. */
const plain = (key: string, title: string, status: Status, initials: string): HomeTicket =>
  ticket(key, title, {
    status,
    why: status === 'review' ? 'review' : 'changed',
    runId: null,
    person: { name: initials, initials },
  });

const FILTER_BAR = ticket('KAN-140', 'Filter bar keeps its state', {
  why: 'waits',
  note: 'Waits for your answer',
  startedAt: ago(2),
  worker: worker('Frontend team', 'pm', 'ask'),
});

const GUIDE = ticket('KAN-158', 'Guide page for shared filters', {
  runId: null,
  note: 'Editing docs/filters.md',
  tasksDone: 4,
  tasksTotal: 5,
  // the oldest run of the column: it is the one that gives up its whole card
  startedAt: ago(50),
  worker: { kind: 'outside', name: 'Your Claude Code', color: null, role: 'guest', state: 'work' },
});

/** The other cards of the design page, around the one the state is about. */
const AROUND: readonly HomeTicket[] = [
  plain('KAN-152', 'Fix ghost card after a cancelled drag', 'todo', 'HM'),
  plain('KAN-160', 'Shortcut to jump between columns', 'todo', 'AN'),
  plain('KAN-155', 'Attach files to a test case', 'review', 'AN'),
  plain('KAN-159', 'Keyboard reorder for columns', 'review', 'TV'),
  plain('KAN-138', 'Drag ghost offset on Retina', 'done', 'TV'),
  plain('KAN-131', 'Clear unused column styles', 'done', 'AN'),
];

const ONE = (o: Card = {}, over: Partial<HomeSnapshot> = {}) =>
  reading([FILTER_BAR, card(o), GUIDE, ...AROUND], { reviews: REVIEWS, ...over });

const REVIEWS: HomeSnapshot['reviews'] = [
  { key: 'KAN-155', title: 'Attach files to a test case', by: 'An', since: null },
];

const single = (o: Card = {}): CastSample => ({ readings: [ONE(o)] });

const ROLES = [
  'dev',
  'qa',
  'reviewer',
  'security',
  'tech_writer',
  'devops',
  'ba',
  'designer',
  'data_analyst',
  'triage',
];
const CROWD_TEAMS = ['Backend team', 'Frontend team', 'Docs team'];
const CROWD_COLUMNS: readonly Status[] = ['in-progress', 'review', 'testing', 'todo'];

/** `n` tickets at work, spread over the columns. */
function crowd(n: number): HomeSnapshot {
  const per = Math.max(3, Math.ceil(n / CROWD_COLUMNS.length));
  return reading(
    Array.from({ length: n }, (_, i) =>
      ticket(`KAN-${300 + i}`, `Ticket ${300 + i} at work`, {
        status: CROWD_COLUMNS[Math.floor(i / per) % CROWD_COLUMNS.length],
        note: `Step ${1 + (i % 5)} of 6`,
        worker: {
          ...worker(CROWD_TEAMS[i % 3], ROLES[i % ROLES.length], 'work'),
          color: [BACKEND, FRONTEND, DOCS][i % 3],
        },
      }),
    ),
  );
}

const resting = (...names: [string, string | null][]) =>
  names.map(([name, color], i) => ({ id: `t${i}`, name, color }));

/** A time of the design's board, as long ago by the page's clock as it is there. */
const since = (at: string) => ago((Date.parse(design.at) - Date.parse(at)) / 60_000);

/** The board of the design pages (`design/home/home-snapshot.json`), with what its widgets show. */
const BOARD = JSON.parse(JSON.stringify(camelcaseKeys(design, { deep: true })), (_, value: unknown) =>
  typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value) ? since(value) : value,
) as HomeSnapshot;

/** A card of the board behind: without its run, and the AI from outside with the mark the design page gives it. */
const behind = (t: HomeTicket): HomeTicket =>
  t.worker?.kind === 'outside'
    ? { ...t, runId: null, worker: null, person: { name: t.worker.name, initials: '>_' } }
    : { ...t, runId: null };

/** The board behind the shelf and the road: nobody on it has a run, so its cards show their steps. */
const BEHIND: HomeSnapshot = {
  ...BOARD,
  restingTeams: [],
  release: null,
  columns: BOARD.columns.map((column) => ({
    ...column,
    tickets: column.tickets.map(behind),
  })),
};

const shelf = (teams: ReturnType<typeof resting>): CastSample => ({
  readings: [{ ...BEHIND, restingTeams: teams }],
});

const DOCS_TEAM: [string, string | null] = ['Docs team', DOCS];

/** The road of the design page: those in, those at work, those that wait and one set aside at the end. */
const stones = (inside: number, atWork: number, total: number, setAside: number): Stone[] =>
  Array.from({ length: total }, (_, i): Stone => {
    if (i < inside) return 'in';
    if (i < inside + atWork) return 'at_work';
    return i < total - setAside ? 'waiting' : 'set_aside';
  });

function release(inside: number, over: Partial<HomeRelease> = {}): HomeRelease {
  const total = over.total ?? 11;
  const atWork = over.atWork ?? Math.min(3, total - inside);
  const setAside = over.setAside ?? Math.min(1, total - inside - atWork);
  return {
    key: 'KAN-200',
    version: '5.12',
    name: 'Filters that stay',
    state: 'running',
    in: inside,
    atWork,
    setAside,
    waiting: total - inside - atWork - setAside,
    total,
    stones: stones(inside, atWork, total, setAside),
    team: 'Frontend team',
    teamColor: FRONTEND,
    ...over,
  };
}

const road = (...releases: HomeRelease[]): CastSample => ({
  readings: releases.map((r) => ({ ...BEHIND, release: r })),
  widgets: 'release:6x1',
});

const question: Question = {
  id: 'q1',
  projectId: 'p1',
  ticketId: 'KAN-140',
  runId: 'r-KAN-140',
  asker: { kind: 'team', team: 'Frontend team', role: 'pm' },
  action: null,
  level: 'stops',
  reversible: true,
  text: 'Keep the filter state in the URL, or only in memory?',
  options: [
    { key: 'url', label: 'In the URL', cost: 'Longer links.', suggested: true },
    { key: 'memory', label: 'In memory', cost: 'Lost on reload.', suggested: false },
  ],
  blocks: 1,
  state: 'open',
  answer: null,
  askedAt: '2026-10-14T14:30:00Z',
  defaultAt: new Date(new Date().setHours(14, 40, 0, 0)).toISOString(),
  remindAt: null,
  undoUntil: null,
} as Question;

const asked = reading([FILTER_BAR, card(), GUIDE, ...AROUND], { questions: [question], reviews: REVIEWS });

/** A column too full for whole cards: a card gives up its character and keeps the face. The newer runs keep their
 * whole cards, so a newer run under KAN-145 leaves it the half one, as on the design page. */
const faces = reading([FILTER_BAR, card(), { ...GUIDE, startedAt: ago(1) }, ...AROUND], { reviews: REVIEWS });

const SAMPLES: Record<string, CastSample> = {
  'cast.card.work': single(),
  'cast.card.ask': single({ state: 'ask', line: 'Waits for you' }),
  'cast.card.stuck': single({ state: 'stuck', line: 'Set aside, needs a decision' }),
  'cast.card.done': { readings: [ONE(), ONE({ state: 'done', line: 'Just finished', status: 'in-progress' })] },
  'cast.card.rest': single({ state: 'rest', line: 'No run' }),
  'cast.card.handover': { readings: [ONE(), ONE({ role: 'reviewer' })] },
  'cast.card.hover': single(),
  'cast.card.pressed': single(),
  'cast.card.focus': single(),
  'cast.card.face': { readings: [faces] },
  'cast.card.long': single({
    team: 'Customer support and billing questions team',
    title: 'Keep the filter state when the user reloads the page or opens another project',
  }),
  'cast.card.vi': single({ team: 'Nhóm Giao diện người dùng', title: 'Giữ trạng thái bộ lọc khi tải lại trang' }),
  'cast.card.many': { readings: [crowd(8)], widgets: 'none' },
  'cast.card.too_many': { readings: [crowd(20)], widgets: 'none' },
  'cast.card.no_colour': single({ team: 'Operations team' }),
  'cast.card.light_colour': single({ team: 'Design team' }),
  'cast.card.own_role': single({ role: 'release_notes_writer' }),
  'cast.card.loading': { ...single(), sheets: 'hang' },
  'cast.card.no_sheet': { ...single({ line: 'Step 3 of 6' }), sheets: 'fail' },
  'cast.card.offline': { ...single(), offline: true },
  'cast.card.moved': { readings: [ONE(), ONE({ status: 'testing' })] },
  // the outside AI's run is the newest one here, so its card is a whole one
  'cast.card.outside': {
    readings: [
      reading([FILTER_BAR, card(), { ...GUIDE, note: 'Its own work', startedAt: ago(1) }, ...AROUND], {
        reviews: REVIEWS,
      }),
    ],
  },
  'cast.card.held': { ...single(), movement: 'still' },
  'cast.card.turn_widget': { readings: [asked], widgets: 'your_turn:2x2' },
  // the widget shows the first ticket of the column that has a worker
  'cast.card.ticket_widget': {
    readings: [reading([card({ line: 'Running cargo test' }), FILTER_BAR, GUIDE, ...AROUND], { reviews: REVIEWS })],
    widgets: 'ticket:2x1',
  },
  'cast.shelf.resting': shelf(resting(DOCS_TEAM)),
  'cast.shelf.hover': shelf(resting(DOCS_TEAM)),
  'cast.shelf.pressed': shelf(resting(DOCS_TEAM)),
  'cast.shelf.focus': shelf(resting(DOCS_TEAM)),
  'cast.shelf.long': shelf(resting(['Nhóm Tài liệu và Hướng dẫn sử dụng', DOCS])),
  'cast.shelf.many': shelf(
    resting(['Data team', null], ['Design team', '#FFF59D'], DOCS_TEAM, ['Ops team', BACKEND], ['QA team', FRONTEND]),
  ),
  'cast.shelf.empty': shelf([]),
  'cast.road.walking': road(release(7)),
  'cast.road.stepped': road(release(7), release(8, { atWork: 2 })),
  'cast.road.ready': road(release(10), release(11)),
  'cast.road.paused': road(release(7, { state: 'paused' })),
  'cast.road.asks': {
    readings: [{ ...BEHIND, release: release(7), questions: [{ ...question, ticketId: 'KAN-200' }] }],
    widgets: 'release:6x1',
  },
  'cast.road.many': road(release(61, { total: 140 })),
};

/** The design page draws the card states with no widgets at the foot, so the columns have its room. The two states
 * about a widget keep theirs. */
export const CAST_SAMPLES: Record<string, CastSample> = Object.fromEntries(
  Object.entries(SAMPLES).map(([id, sample]) => [
    id,
    id.startsWith('cast.card.') && !id.endsWith('_widget') ? { widgets: 'none', ...sample } : sample,
  ]),
);
