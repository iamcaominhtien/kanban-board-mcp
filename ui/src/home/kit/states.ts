/**
 * The sample data of the kit page: every state of the shelf's widgets, by the name the design gives it
 * (`design/detail/states.json`), and what has to be done on the page to reach it.
 */
import type { Question } from '../../types/questions';
import type { WidgetSize } from '../layout';
import type { HomeSnapshot, HomeUsage } from '../types';
import type { WidgetProps } from '../widgets/types';

/** The moment the samples are drawn at: a Wednesday afternoon, in this computer's zone. */
export const NOW = new Date(2026, 9, 14, 14, 32).getTime();

/** A time of October 2026 on this computer. */
export const at = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString();

export interface KitState {
  /** `widgets.<part>.<state>`. */
  id: string;
  widget: string;
  size: WidgetSize;
  state: WidgetProps['state'];
  snapshot: HomeSnapshot;
  /** For "Apps": how many there are, and whether a click opens them. */
  apps?: number;
  /** The name of Home's project, for the states where the app shows another one. */
  otherProject?: string;
  /** What is clicked, hovered or focused to reach the state. */
  play?: (tile: HTMLElement) => void | Promise<void>;
}

/** A title as long as they come. */
export const LONG = 'Giữ trạng thái bộ lọc khi người dùng tải lại trang hoặc đổi dự án';

/** The answer of the board, with only what a sample needs. */
export const snapshot = (over: Partial<HomeSnapshot> = {}): HomeSnapshot => ({
  at: new Date(NOW).toISOString(),
  project: { id: 'p1', name: 'Kanban Redesign', prefix: 'KAN' },
  projects: [],
  days: 7,
  columns: [],
  reviews: [],
  ...over,
});

const option = (key: string, label: string, suggested = false) => ({
  key,
  label,
  cost: '',
  suggested,
  needsReason: false,
});

/** A question of the kit; its id tells the sample server what comes of an answer. */
export const question = (id: string, over: Partial<Question> = {}): Question => ({
  id,
  projectId: 'p1',
  ticketId: `KAN-${id}`,
  runId: null,
  asker: { kind: 'team', team: 'Frontend team' },
  action: null,
  level: 'stops',
  reversible: true,
  text: 'Keep the filter state in the URL, or only in memory?',
  options: [option('url', 'In the URL', true), option('memory', 'In memory')],
  blocks: 0,
  state: 'open',
  changed: false,
  answer: null,
  askedAt: at(14, 14, 0),
  defaultAt: at(14, 14, 40),
  remindAt: null,
  answeredAt: null,
  answeredBy: null,
  undoUntil: null,
  undoLeftMs: null,
  waitsForOther: false,
  waitsForCheck: false,
  ...over,
});

/** What the sample server does with an answer to a question, by the question's id. */
export const ANSWERS: Record<string, { left?: number; refused?: string; after?: Question['state'] }> = {
  sent: { left: 3_600_000 },
  sending: { left: 0 },
  answered: { left: 0, after: 'answered' },
  answer_failed: { refused: 'the run ended first.' },
};

/** The ticket the sample server refuses to close: a criterion was added to it. */
export const UNFINISHED = 'KAN-157';

const button = (tile: HTMLElement, words: string) =>
  [...tile.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === words);

/** A turn of the page: what a click started is drawn by then. */
export const turn = () => new Promise((done) => setTimeout(done, 50));

/** Presses the buttons of these names, one after the other. */
export const press =
  (...words: string[]) =>
  async (tile: HTMLElement) => {
    for (const word of words) {
      button(tile, word)?.click();
      await turn();
    }
  };

/** Draws a button as hovered or pressed. */
export const mark = (words: string, name: string) => (tile: HTMLElement) => button(tile, words)?.classList.add(name);
/** Puts the focus on a button. */
export const focus = (words: string) => (tile: HTMLElement) => button(tile, words)?.focus();

type Rest = Partial<Pick<KitState, 'apps' | 'otherProject' | 'play'>>;

/** The states of one part: loading and failed come with every widget. */
export function part(
  widget: string,
  size: WidgetSize,
  filled: Record<string, [HomeSnapshot, Rest?]>,
  full: HomeSnapshot,
): KitState[] {
  const of = (name: string, state: WidgetProps['state'], data: HomeSnapshot, rest: Rest = {}): KitState => ({
    id: `widgets.${widget}_${size}.${name}`,
    widget,
    size,
    state,
    snapshot: data,
    ...rest,
  });
  return [
    of('loading', 'loading', full),
    of('failed', 'failed', full),
    ...Object.entries(filled).map(([name, [data, rest]]) => of(name, 'ready', data, rest)),
  ];
}

/** The board with these questions open. */
export const asks = (...questions: Question[]) => snapshot({ questions, doneToday: 2 });
/** The board with one open question. */
export const one = (id: string, over: Partial<Question> = {}) => asks(question(id, over));

function yourTurn(): KitState[] {
  const full = one('normal');
  return part(
    'your_turn',
    '2x2',
    {
      normal: [full],
      long: [
        one('long', {
          asker: { kind: 'team', team: 'Nhóm Giao diện người dùng' },
          text: `${LONG}, hay chỉ trong bộ nhớ của trang?`,
        }),
      ],
      empty: [snapshot({ questions: [], doneToday: 2 })],
      hover: [one('hover'), { play: mark('In the URL', 'is-hover') }],
      pressed: [one('pressed'), { play: mark('In the URL', 'is-pressed') }],
      focus: [one('focus'), { play: focus('In the URL') }],
      sent: [one('sent'), { play: press('In the URL') }],
      sending: [one('sending'), { play: press('In the URL') }],
      answered: [one('answered'), { play: press('In the URL') }],
      answer_failed: [one('answer_failed'), { play: press('In memory') }],
      text_field: [
        one('text_field', {
          ticketId: 'KAN-141',
          asker: { kind: 'team', team: 'Backend team' },
          text: 'What should the file be called?',
          options: [],
        }),
      ],
      several: [asks(...[0, 1, 2, 3].map((n) => question(`several${n}`, { askedAt: at(14, 14, n) })))],
    },
    full,
  );
}

/** The board with so many reviews. */
export const reviews = (count: number) =>
  snapshot({
    reviews: Array.from({ length: count }, (_, i) => ({
      key: `KAN-${i + 1}`,
      // the two that are listed, the last first, as the design's long sample has them
      title: i === count - 1 ? LONG : 'Keyboard reorder for columns',
      by: i === count - 1 ? 'Nguyễn Thị Phương Thảo' : 'Tran Vu',
      since: at(i === count - 1 ? -82 : 13, 14, 32),
    })),
  });

const overdue = (count: number) =>
  snapshot({ overdue: Array.from({ length: count }, (_, i) => ({ key: `KAN-${i + 1}`, title: '', due: at(12, 9) })) });

const ready = (title: string, key = 'KAN-156') =>
  snapshot({ readyToClose: [{ key, title, criteriaDone: 4, criteriaTotal: 4, testsPass: true }] });

function readyToClose(): KitState[] {
  const full = ready('Keyboard reorder for columns');
  return part(
    'ready_to_close',
    '2x1',
    {
      normal: [full],
      long: [ready(LONG)],
      empty: [snapshot({ readyToClose: [] })],
      hover: [full, { play: mark('Close the ticket', 'is-hover') }],
      pressed: [full, { play: mark('Close the ticket', 'is-pressed') }],
      focus: [full, { play: focus('Close the ticket') }],
      confirm: [full, { play: press('Close the ticket') }],
      closed: [full, { play: press('Close the ticket', 'Close') }],
      close_failed: [ready('Keyboard reorder for columns', UNFINISHED), { play: press('Close the ticket', 'Close') }],
    },
    full,
  );
}

const waits = (first: string, person = 'Chi Ngo') =>
  snapshot({
    waitingOn: [
      { key: 'KAN-9', title: first, person, since: at(11, 14) },
      { key: 'KAN-12', title: 'Icons for the store', person: 'Alex Kim', since: at(13, 9) },
    ],
  });

const pulls = (first: number) =>
  snapshot({
    pulls: [
      { number: first, key: 'KAN-1', state: 'failed' as const },
      { number: first + 2, key: 'KAN-2', state: 'running' as const },
      { number: first - 3, key: 'KAN-3', state: 'passed' as const },
    ],
  });

/** One account's reading. */
export const account = (name: string, used: number, over: Partial<HomeUsage> = {}): HomeUsage => ({
  account: name,
  fiveHour: { used, resetsAt: at(14, 16, 40) },
  sevenDay: { used: 41, resetsAt: at(19, 9) },
  readAt: at(14, 14, 20),
  ...over,
});
/** The board with these readings. */
export const uses = (...usage: HomeUsage[]) => snapshot({ usage });

function claudeUsage(): KitState[] {
  const full = uses(account('main', 62));
  return part(
    'claude_usage',
    '2x1',
    {
      normal: [full],
      long: [uses(account('main', 100))],
      empty: [uses(account('main', 0, { fiveHour: null }))],
      no_reading: [uses()],
      opens: [uses(account('main', 0, { openedAt: at(14, 13, 10) }))],
      old_reading: [uses(account('main', 62, { readAt: at(14, 11, 20) }))],
      two_accounts: [uses(account('main', 62), account('spare', 8, { readAt: at(14, 9) }))],
    },
    full,
  );
}

const week = (each: number) =>
  snapshot({
    tokensByDay: [4, 9, 6, 12, 7, 2, 5].map((n, i) => ({
      day: `2026-10-${String(8 + i).padStart(2, '0')}`,
      tokens: n * each,
    })),
  });

/** Every state of the nine widgets. */
export const STATES: readonly KitState[] = [
  ...yourTurn(),
  ...part('review', '1x1', { normal: [reviews(3)], long: [reviews(1234)], empty: [reviews(0)] }, reviews(3)),
  ...part('overdue', '1x1', { normal: [overdue(2)], long: [overdue(1234)], empty: [overdue(0)] }, overdue(2)),
  ...readyToClose(),
  ...part(
    'waiting_on',
    '2x1',
    {
      normal: [waits('Store listing text')],
      long: [waits(LONG, 'Nguyễn Thị Ngọc Ánh Phương Thảo Vy Anh')],
      empty: [snapshot({ waitingOn: [] })],
    },
    waits('Store listing text'),
  ),
  ...part(
    'checks',
    '2x1',
    { normal: [pulls(212)], long: [pulls(1_000_212)], empty: [snapshot({ pulls: [] })] },
    pulls(212),
  ),
  ...claudeUsage(),
  ...part('tokens', '2x1', { normal: [week(11_890)], long: [week(15_400_000)], empty: [week(0)] }, week(11_890)),
  ...part(
    'apps',
    '1x1',
    {
      normal: [snapshot(), { apps: 9 }],
      long: [snapshot(), { apps: 200 }],
      empty: [snapshot(), { apps: 0 }],
      eight: [snapshot(), { apps: 8 }],
    },
    snapshot(),
  ),
];
