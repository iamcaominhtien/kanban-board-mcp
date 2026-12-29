/** The samples of the other widgets and sizes (B7b), by the names `design/detail/states.json` gives them. */
import type { HomeColumn, HomeRelease, HomeSnapshot, HomeTicket, Status, Stone } from '../types';
import {
  account,
  asks,
  at,
  focus,
  LONG,
  mark,
  NOW,
  one,
  part,
  press,
  question,
  reviews,
  snapshot,
  turn,
  uses,
  type KitState,
} from './states';

const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const list = <T>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i));

const team = (name: string, state: 'work' | 'ask' | 'stuck' | 'done' = 'work') => ({
  kind: 'team' as const,
  name,
  color: '',
  role: '',
  state,
});
const outside = { kind: 'outside' as const, name: 'Claude Code', color: '', role: '', state: 'work' as const };

const card = (key: string, title: string, status: Status, over: Partial<HomeTicket> = {}): HomeTicket => ({
  key,
  title,
  status,
  priority: 'medium',
  parent: null,
  why: 'changed',
  updatedAt: ago(5),
  tasksDone: 0,
  tasksTotal: 0,
  person: null,
  worker: null,
  note: null,
  runId: null,
  startedAt: null,
  lastStepAt: null,
  ...over,
});

const NAMES: Record<Status, string> = {
  backlog: 'Backlog',
  todo: 'To do',
  'in-progress': 'In progress',
  review: 'Review',
  testing: 'Testing',
  done: 'Done',
};

const column = (status: Status, tickets: HomeTicket[], total = tickets.length): HomeColumn => ({
  status,
  name: NAMES[status],
  total,
  tickets,
});

const worked = (key: string, title: string, done: number, total: number, over: Partial<HomeTicket>) =>
  card(key, title, 'in-progress', { tasksDone: done, tasksTotal: total, startedAt: ago(31), ...over });

const FILTER = worked('KAN-140', 'Filter bar keeps its state', 3, 5, {
  why: 'waits',
  worker: team('Frontend team', 'ask'),
});
const IMPORT = worked('KAN-145', 'Import retries after a dropped connection', 2, 6, {
  why: 'running',
  worker: team('Backend team'),
  note: 'Running cargo test',
});
const GUIDE = worked('KAN-158', 'Guide page for shared filters', 4, 5, {
  why: 'running',
  worker: outside,
  note: 'Editing store.ts',
});

const BOARD = [
  column('backlog', [
    card('KAN-151', 'Virtual list for columns of 200+ cards', 'backlog'),
    card('KAN-149', 'Bulk assign tickets from the list view', 'backlog'),
  ]),
  column('todo', [
    card('KAN-152', 'Fix ghost card after a cancelled drag', 'todo'),
    card('KAN-160', 'Shortcut to jump between columns', 'todo'),
  ]),
  column('in-progress', [FILTER, IMPORT, GUIDE]),
  column('review', [
    card('KAN-155', 'Attach files to a test case', 'review'),
    card('KAN-156', 'Keyboard reorder for columns', 'review'),
  ]),
  column('testing', []),
  column('done', [
    card('KAN-138', 'Drag ghost offset on Retina', 'done'),
    card('KAN-131', 'Clear unused column styles', 'done'),
  ]),
];

const titles = (status: Status, count: number) => list(count, (i) => card(`KAN-${status}-${i}`, LONG, status));
const BOARD_LONG = [
  column('backlog', titles('backlog', 1), 1234),
  column('todo', titles('todo', 2), 1234),
  column('in-progress', titles('in-progress', 3), 140),
  column('review', titles('review', 1), 96),
  column('testing', titles('testing', 1), 12),
  column('done', titles('done', 1), 1234),
];

const inProgress = (...tickets: HomeTicket[]) => snapshot({ columns: [column('in-progress', tickets)] });
const busy = (count: number, over: Partial<HomeTicket>) =>
  inProgress(
    ...list(count, (i) =>
      worked(`KAN-${1000 + i}`, LONG, 9, 40, {
        why: i < 96 ? 'waits' : 'running',
        worker: team('Nhóm Giao diện người dùng'),
        ...over,
      }),
    ),
  );

const simple = (widget: string, size: KitState['size'], full: HomeSnapshot, long: HomeSnapshot, empty: HomeSnapshot) =>
  part(widget, size, { normal: [full], long: [long], empty: [empty] }, full);

const next = (title: string, key = 'KAN-160', over: Partial<NonNullable<HomeSnapshot['nextUp']>> = {}) =>
  snapshot({
    nextUp: {
      key,
      title,
      priority: 'high',
      due: null,
      team: { id: 'team1', name: 'Frontend team' },
      teams: 1,
      ...over,
    },
  });

/** The ticket the sample server refuses to start. */
export const UNSTARTED = 'KAN-161';

function nextUp(): KitState[] {
  const full = next('Shortcut to jump between columns');
  const start = 'Start the next ticket';
  return part(
    'next_up',
    '2x1',
    {
      normal: [full],
      long: [next(LONG, 'KAN-160', { priority: 'medium' })],
      empty: [snapshot({ nextUp: null })],
      hover: [full, { play: mark(start, 'is-hover') }],
      pressed: [full, { play: mark(start, 'is-pressed') }],
      focus: [full, { play: focus(start) }],
      confirm: [full, { play: press(start) }],
      started: [
        {
          ...full,
          columns: [column('in-progress', [card('KAN-160', 'Shortcut to jump between columns', 'in-progress')])],
        },
        { play: press(start, 'Start') },
      ],
      start_failed: [next('Shortcut to jump between columns', UNSTARTED), { play: press(start, 'Start') }],
      no_team: [next('Shortcut to jump between columns', 'KAN-160', { team: null, teams: 0 })],
    },
    full,
  );
}

const away = (minutes: number, moved: number, questions: number, failedRuns: number) =>
  snapshot({ away: { since: ago(minutes), moved, questions, failedRuns } });

function ticket(): KitState[] {
  const full = inProgress(IMPORT);
  const is = (over: Partial<HomeTicket>) => inProgress({ ...IMPORT, ...over });
  return part(
    'ticket',
    '2x1',
    {
      normal: [full],
      long: [
        is({
          title: LONG,
          worker: team('Nhóm Máy chủ và Dữ liệu'),
          tasksDone: 2,
          tasksTotal: 40,
          startedAt: ago(9 * 60),
        }),
      ],
      empty: [inProgress()],
      // one ticket in every state, as on the design
      waits: [is({ why: 'waits', worker: team('Backend team', 'ask') })],
      own: [is({ worker: outside, note: 'Editing docs/filters.md' })],
      quiet: [is({ why: 'quiet', note: 'No step for 25 min' })],
      failed_run: [is({ why: 'failed', note: 'Tests did not start', worker: team('Backend team', 'stuck') })],
      finished: [
        snapshot({
          columns: [
            column('review', [
              {
                ...IMPORT,
                status: 'review',
                worker: team('Backend team', 'done'),
                tasksDone: 5,
                tasksTotal: 5,
                startedAt: null,
              },
            ]),
          ],
        }),
      ],
    },
    full,
  );
}

const queued = (count: number, title?: string) =>
  snapshot({
    queue: list(count, (i) =>
      i % 2 === 0
        ? {
            key: `KAN-${162 + i}`,
            title: title ?? 'Export with files',
            reason: 'limit',
            after: null,
            at: at(14, 16, 40),
          }
        : {
            key: `KAN-${162 + i}`,
            title: title ?? 'Release notes',
            reason: 'after',
            after: title ? 'KAN-1400' : 'KAN-158',
            at: null,
          },
    ),
  });

const happened = (texts: string[], minutes = [31, 29, 20]) =>
  snapshot({
    recent: texts.map((text, i) => ({ at: at(14, 14, minutes[i]), kind: 'step', text, key: `KAN-${145 + i}` })),
  });

const day = (...names: string[]) =>
  snapshot({
    day: {
      from: at(14, 8),
      rows: names.map((name, i) => ({
        name,
        spans: [
          { from: at(14, 8, 5 + 20 * i), to: at(14, 8, 40 + 20 * i), kind: 'work' as const },
          { from: at(14, 11), to: at(14, 11, 40), kind: 'waited' as const },
        ],
      })),
    },
  });

const rings = (...percents: number[]) => {
  // the keys of the design's samples; the runs beyond the three rings only count
  const keys = percents.length > 1 ? [1400, 145, 158] : [145];
  return snapshot({ context: percents.map((percent, n) => ({ key: `KAN-${keys[n] ?? 200 + n}`, percent })) });
};

const person = (name: string, initials: string, key: string) => ({ name, initials, key, since: ago(300) });

const asked = (id: string | null, ready = true) =>
  snapshot({
    project: { id: id ?? 'p-none', name: 'Kanban Redesign', prefix: 'KAN' },
    boardAi: { ready, account: ready ? 'main' : null },
  });

/** Opens the field and types a question into it. */
const typed = (text: string) => async (tile: HTMLElement) => {
  await press('Ask about this board')(tile);
  const input = tile.querySelector('input');
  if (!input) return;
  // React follows its own value of the input: the native setter is what tells it
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, text);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await turn();
};

function boardAi(): KitState[] {
  const full = asked('p1');
  return part(
    'board_ai',
    '2x1',
    {
      normal: [full],
      long: [asked('p-long')],
      empty: [asked('p1', false)],
      field: [full, { play: typed('What is stuck?') }],
      needs_yes: [asked('p-yes')],
      no_day: [asked(null)],
    },
    full,
  );
}

const release = (stones: Stone[], over: Partial<HomeRelease> = {}) => {
  const count = (stone: Stone) => stones.filter((s) => s === stone).length;
  return snapshot({
    release: {
      key: 'KAN-200',
      version: '5.12',
      name: 'Filters that stay',
      state: 'running',
      in: count('in'),
      atWork: count('at_work'),
      setAside: count('set_aside'),
      waiting: count('waiting'),
      total: stones.length,
      stones,
      team: 'Frontend team',
      teamColor: null,
      ...over,
    },
  });
};

const road = (done: number, atWork: number, waiting: number, aside: number): Stone[] => [
  ...list(done, () => 'in' as const),
  ...list(atWork, () => 'at_work' as const),
  ...list(waiting, () => 'waiting' as const),
  ...list(aside, () => 'set_aside' as const),
];

function releases(): KitState[] {
  const full = release(road(7, 1, 2, 1));
  return part(
    'release',
    '6x1',
    {
      normal: [full],
      long: [release(road(7, 1, 2, 1), { version: '5.13', name: 'Bản phát hành mùa đông của cửa hàng' })],
      empty: [snapshot({ release: null })],
      many: [release(road(14, 3, 5, 0))],
      too_many: [release(road(24, 6, 11, 0))],
      ready: [release(road(11, 0, 0, 0))],
      two_releases: [release(road(7, 1, 2, 1), { also: ['Release 6.0, A new look'] })],
    },
    full,
  );
}

const apps = (): KitState[] =>
  part(
    'apps',
    '2x1',
    {
      normal: [snapshot(), { apps: 8 }],
      long: [snapshot(), { apps: 200 }],
      empty: [snapshot(), { apps: 0 }],
      three: [snapshot(), { apps: 3 }],
      nine: [snapshot(), { apps: 9 }],
    },
    snapshot(),
  );

const OTHER = 'Cửa hàng trực tuyến của gia đình';

function yourTurnSizes(): KitState[] {
  const full = one('normal');
  const long = one('long', {
    asker: { kind: 'team', team: 'Nhóm Giao diện người dùng' },
    text: `${LONG}, hay chỉ trong bộ nhớ của trang?`,
  });
  const nothing = asks();
  const wide = part(
    'your_turn',
    '3x1',
    {
      normal: [full],
      long: [long],
      empty: [nothing],
      sent: [one('sent'), { play: press('In the URL') }],
      sending: [one('sending'), { play: press('In the URL') }],
      answered: [asks(question('answered'), question('next')), { play: press('In the URL') }],
      answer_failed: [one('answer_failed'), { play: press('In memory') }],
      text_field: [
        one('text_field', {
          ticketId: 'KAN-145',
          asker: { kind: 'team', team: 'Backend team' },
          text: 'What should the file be called?',
          options: [],
        }),
      ],
    },
    full,
  );
  const many = asks(...list(1234, (i) => question(`many${i}`)));
  return [...wide, ...simple('your_turn', '1x1', full, many, nothing)];
}

/** Every state of B7b. */
export const MORE_STATES: readonly KitState[] = [
  ...yourTurnSizes(),
  ...simple(
    'review',
    '2x1',
    snapshot({
      reviews: [
        { key: 'KAN-155', title: 'Attach files to a test case', by: 'An Nguyen', since: ago(5 * 60) },
        { key: 'KAN-156', title: 'Keyboard reorder for columns', by: 'Tran Vu', since: ago(25 * 60) },
      ],
    }),
    reviews(1234),
    reviews(0),
  ),
  ...nextUp(),
  ...simple('away', '2x1', away(130, 3, 1, 1), away(12 * 24 * 60 + 4 * 60, 1234, 140, 96), snapshot({ away: null })),
  ...ticket(),
  ...simple('at_work', '2x1', inProgress(FILTER, IMPORT, GUIDE), busy(1234, {}), inProgress()),
  ...simple('at_work', '2x2', inProgress(FILTER, IMPORT, GUIDE), busy(1234, {}), inProgress()),
  ...simple('waiting_to_start', '2x1', queued(2), queued(1234, LONG), queued(0)),
  ...simple(
    'just_now',
    '2x1',
    happened(['Backend started its tests', 'An asks for your review', 'Your Claude Code took KAN-158']),
    happened([LONG, 'Nhóm Giao diện người dùng started its tests', 'An asks for your review'], [31, 31, 31]),
    happened([]),
  ),
  ...simple('day_so_far', '4x1', day('Frontend'), day('Nhóm Giao diện', 'Backend', 'You'), day()),
  ...simple('claude_usage', '1x1', uses(account('main', 62)), uses(account('main', 100)), uses()),
  ...simple('context', '2x1', rings(84), rings(100, 84, 31, ...list(11, () => 10)), rings()),
  ...simple(
    'board',
    '6x2',
    snapshot({ columns: BOARD }),
    snapshot({ project: { id: 'p1', name: OTHER, prefix: 'CH' }, columns: BOARD_LONG }),
    snapshot({ columns: [column('todo', [])] }),
  ),
  ...simple(
    'one_column',
    '2x2',
    inProgress(FILTER, IMPORT, GUIDE),
    snapshot({
      columns: [
        column(
          'in-progress',
          [team('Nhóm Giao diện người dùng'), team('Backend team'), outside].map((worker, i) =>
            card(`KAN-${1400 + i}`, LONG, 'in-progress', { worker }),
          ),
          1234,
        ),
      ],
    }),
    inProgress(),
  ),
  ...simple('done_today', '1x1', snapshot({ doneToday: 2 }), snapshot({ doneToday: 1234 }), snapshot({ doneToday: 0 })),
  ...simple(
    'people',
    '2x1',
    snapshot({ people: [person('Ha My', 'HM', 'KAN-152'), person('An Nguyen', 'AN', 'KAN-160')] }),
    snapshot({
      people: [
        person('Nguyễn Thị Phương Thảo', 'HM', 'KAN-1400'),
        person('An Nguyen', 'AN', 'KAN-160'),
        person('Tran Vu', 'TV', 'KAN-138'),
      ],
    }),
    snapshot({ people: [] }),
  ),
  ...boardAi(),
  ...apps(),
  ...part(
    'open_board',
    '1x1',
    {
      normal: [snapshot()],
      long: [snapshot(), { otherProject: OTHER }],
      empty: [snapshot({ project: null })],
    },
    snapshot(),
  ),
  ...releases(),
];
