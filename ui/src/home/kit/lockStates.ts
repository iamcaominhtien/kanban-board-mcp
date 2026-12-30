/** The data of each state of `design/detail/lock.html`, on the design's sample board. */
import type { Question } from '../../types/questions';
import type { LockLine } from '../lock/LockSettings';
import type { LockPick, LockPrefs } from '../lock/prefs';
import type { HomeSnapshot, HomeTicket } from '../types';
import { at } from './states';

const LONG_TITLE =
  'Keep the filter state when the user reloads the page or opens a shared link from a colleague who uses another language';

const VI: Record<string, string> = {
  'KAN-140': 'Thanh lọc giữ nguyên trạng thái',
  'KAN-145': 'Nhập lại sau khi mất kết nối',
  'KAN-152': 'Sửa thẻ ma sau khi huỷ kéo thả',
  'KAN-208': 'Liên kết cũ vẫn mở được',
};

type Change = Partial<HomeTicket> & { key: string; title: string };

const card = (over: Change): HomeTicket => ({
  status: 'todo',
  priority: 'medium',
  parent: null,
  why: 'changed',
  updatedAt: at(14, 9),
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

const by = (name: string, role: string, state: 'ask' | 'work', key: string): Partial<HomeTicket> => ({
  // the colours of the teams in the design (`design/detail/tokens.css`), so that the characters wear them
  worker: { kind: 'team', name, color: name === 'Frontend team' ? '#2e6f40' : '#4a48b8', role, state },
  runId: `run-${key}`,
  startedAt: at(14, 14, 30),
});

const whole = (key: string, title: string, role: string, team: string, done: number, total: number): HomeTicket =>
  card({
    key,
    title,
    status: 'in-progress',
    why: total ? 'running' : 'waits',
    note: total ? `Step ${done} of ${total}` : 'Waits for you',
    tasksDone: done,
    tasksTotal: total,
    ...by(team, role, total ? 'work' : 'ask', key),
  });

/** The board of `CallLock`. */
export function callBoard(base: HomeSnapshot): HomeSnapshot {
  const person = (name: string, initials: string) => ({ person: { name, initials } });
  const done = (key: string, title: string) =>
    card({ key, title, status: 'done', note: 'In the release', updatedAt: at(14, 9) });
  const columns: [HomeSnapshot['columns'][number]['status'], string, number, HomeTicket[]][] = [
    [
      'todo',
      'To do',
      2,
      [
        card({
          key: 'KAN-152',
          title: 'Fix ghost card after a cancelled drag',
          updatedAt: at(13, 9),
          ...person('Ha My', 'HM'),
        }),
        card({
          key: 'KAN-160',
          title: 'Shortcut to jump between columns',
          updatedAt: at(9, 9),
          ...person('An Nguyen', 'AN'),
        }),
      ],
    ],
    [
      'in-progress',
      'In progress',
      3,
      [
        whole('KAN-208', 'Old links still open', 'sec', 'Backend team', 0, 0),
        whole('KAN-145', 'Import retries after a dropped connection', 'dev', 'Backend team', 2, 6),
        card({
          key: 'KAN-161',
          title: 'Say when a filter hides a new ticket',
          status: 'in-progress',
          why: 'waits',
          ...by('Backend team', 'dev', 'ask', 'KAN-161'),
        }),
      ],
    ],
    [
      'review',
      'Review',
      2,
      [
        { ...whole('KAN-207', 'A link opens the same filters', 'rev', 'Frontend team', 0, 0), status: 'review' },
        card({
          key: 'KAN-158',
          title: 'Guide page for filters',
          status: 'review',
          why: 'review',
          worker: { kind: 'outside', name: 'Your Claude Code', color: null, role: 'mcp', state: 'done' },
          runId: 'run-KAN-158',
        }),
      ],
    ],
    [
      'testing',
      'Testing',
      1,
      [{ ...whole('KAN-157', 'Same speed with 400 tickets', 'qa', 'Backend team', 4, 6), status: 'testing' }],
    ],
    [
      'done',
      'Done',
      7,
      [
        done('KAN-159', 'Filter by a deleted tag says so'),
        done('KAN-153', 'Copy the link from the bar'),
        done('KAN-150', 'Short words in the address'),
      ],
    ],
  ];
  return { ...base, columns: columns.map(([status, name, total, tickets]) => ({ status, name, total, tickets })) };
}

const question = (id: string, team: string, role: string, ticketId: string, text: string): Question => ({
  id,
  projectId: 'p1',
  ticketId,
  runId: null,
  asker: { kind: 'team', team, role },
  action: null,
  level: 'stops',
  reversible: true,
  text,
  options: [],
  blocks: 0,
  state: 'open',
  changed: false,
  answer: null,
  askedAt: at(14, 14, 30),
  defaultAt: null,
  remindAt: null,
  answeredAt: null,
  answeredBy: null,
  undoUntil: null,
  undoLeftMs: null,
  waitsForOther: false,
  waitsForCheck: false,
});

const PM = question(
  'pm',
  'Frontend team',
  'pm',
  'KAN-211',
  'Leave the note about hidden tickets for 5.13, or try once more?',
);
const SEC = question('sec', 'Backend team', 'sec', 'KAN-208', 'An old link can carry any text. Keep only the filters?');
const REV = question('rev', 'Frontend team', 'rev', 'KAN-207', 'The link shows a name. Use a code in its place?');
const RELEASE = { key: 'KAN-211', version: '5.12', name: '' } as HomeSnapshot['release'];

const CC_NEWS = { key: 'KAN-158', title: 'Guide page for filters', by: 'Your Claude Code', since: at(14, 14, 31) };

const asking = (base: HomeSnapshot, questions: Question[] = [PM, SEC, REV]): HomeSnapshot => ({
  ...base,
  questions,
  release: RELEASE,
  reviews: [CC_NEWS],
});

const eight = [PM, SEC, REV, ...['a', 'b', 'c', 'd', 'e'].map((id) => ({ ...REV, id, ticketId: `KAN-${id}` }))];

const retitled = (base: HomeSnapshot, title: (t: HomeTicket) => string): HomeSnapshot => ({
  ...base,
  columns: base.columns.map((c) => ({ ...c, tickets: c.tickets.map((t) => ({ ...t, title: title(t) })) })),
});

/** One state of the lock page. */
export interface LockPageState {
  data: (sample: HomeSnapshot) => HomeSnapshot | null;
  prefs?: LockPrefs;
  state?: 'loading' | 'ready' | 'failed' | 'offline';
  saved?: boolean;
  /** `[hour, minute]` of 14 October, when it is not 14:32. */
  time?: [number, number];
}

const quiet = (base: HomeSnapshot): HomeSnapshot => ({
  ...base,
  questions: [],
  reviews: [],
  overdue: [],
  doneToday: 5,
  queue: [{ key: 'KAN-160', title: '', reason: 'limit', after: null, at: at(15, 8) }],
  columns: base.columns.map((c) => ({
    ...c,
    tickets: c.tickets.map((t) => ({ ...t, why: 'changed' as const, worker: null })),
  })),
});

const asks = (base: HomeSnapshot) => asking(callBoard(base));

/** The sample with its question as one nobody waits on: the counts have it, the screen calls nobody. */
const counted = (base: HomeSnapshot): HomeSnapshot => ({
  ...base,
  questions: (base.questions ?? []).slice(0, 1).map((q) => ({ ...q, asker: { kind: 'board' } })),
});

/** One more running ticket waits, so that "2 wait for you" as the design counts it. */
function secondWaits(base: HomeSnapshot): HomeSnapshot {
  let done = false;
  const waits = (t: HomeTicket): HomeTicket => {
    if (done || t.why !== 'running') return t;
    done = true;
    return { ...t, why: 'waits' };
  };
  return { ...base, columns: base.columns.map((c) => ({ ...c, tickets: c.tickets.map(waits) })) };
}

export const LOCK_PAGES: Readonly<Record<string, LockPageState>> = {
  board: { data: (s) => counted(s) },
  minute: { data: (s) => counted(s), time: [14, 33] },
  board_hidden: { data: (s) => counted(s), prefs: { titles: 'hidden' } },
  asks: { data: asks },
  asks_hidden: { data: asks, prefs: { titles: 'hidden' } },
  asks_many: { data: (s) => ({ ...asking(callBoard(s), eight), reviews: [] }) },
  asks_numbers: { data: asks, prefs: { show: 'numbers' } },
  asks_picture: { data: asks, prefs: { show: 'picture' } },
  numbers: { data: counted, prefs: { show: 'numbers' } },
  numbers_changed: {
    data: (s) => ({
      ...secondWaits(s),
      questions: [PM, SEC].map((q) => ({ ...q, asker: { kind: 'board' as const } })),
    }),
    prefs: { show: 'numbers' },
  },
  picture: { data: (s) => counted(s), prefs: { show: 'picture' } },
  rest: { data: quiet, time: [22, 40] },
  offline: { data: (s) => counted(s), state: 'offline' },
  loading: { data: () => null, state: 'loading' },
  failed: { data: () => null, state: 'failed' },
  empty: {
    data: (s) => ({
      ...counted(s),
      days: 'all',
      questions: [],
      reviews: [],
      overdue: [],
      columns: s.columns.map((c) => ({ ...c, total: 0, tickets: [] })),
    }),
  },
  long: {
    data: (s) => retitled(counted(s), (t) => (t.key === 'KAN-145' ? LONG_TITLE : t.title)),
  },
  vi: { data: (s) => retitled(counted(s), (t) => VI[t.key] ?? t.title) },
  saved: { data: asks, saved: true },
};

/** One state of the lock screen's settings. */
export interface LockPanelState {
  prefs?: LockPrefs;
  off?: boolean;
  line?: LockLine;
  /** The first choice of the look is drawn as the pointer or the keyboard would draw it. */
  look?: 'is-hover' | 'is-pressed' | 'focus';
}

const SIX: LockPick[] = [
  { id: 'at_work', size: '2x1' },
  { id: 'your_turn', size: '1x1' },
  { id: 'review', size: '1x1' },
  { id: 'overdue', size: '1x1' },
  { id: 'done_today', size: '1x1' },
  { id: 'claude_usage', size: '2x1' },
];

export const LOCK_PANELS: Readonly<Record<string, LockPanelState>> = {
  board: {},
  numbers: { prefs: { show: 'numbers' } },
  picture: { prefs: { show: 'picture' } },
  hidden: { prefs: { titles: 'hidden' } },
  full: { prefs: { widgets: SIX } },
  hover: { look: 'is-hover' },
  pressed: { look: 'is-pressed' },
  focus: { look: 'focus' },
  saving: { line: 'saving' },
  failed: { line: 'failed' },
  offline: { off: true },
  changed: { prefs: { titles: 'hidden' }, line: 'changed' },
};
