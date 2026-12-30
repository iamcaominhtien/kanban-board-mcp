/**
 * Every `call.*` state of `design/detail/states.json`, as `design/detail/call.html` shows it: the same people, made
 * into what Home draws by the code Home uses.
 */
import type { CallPanel, CallStageProps } from '../call/CallStage';
import { newsEntry, questionEntry, suggestionOf, type Entry } from '../call/entries';
import { EMPTY, type Line, type Model } from '../call/model';
import type { CardCall } from '../call/useCall';
import { NOTES, takeable, viewOf, type Around, type CallView } from '../call/view';
import type { HomeColumn, HomeSnapshot, HomeTicket } from '../types';
import type { Question } from '../../types/questions';

export interface StagedCall {
  view: CallView;
  panel: CallPanel;
  look?: NonNullable<CallStageProps['look']>;
  cards: Map<string, CardCall>;
  /** The call waits and "Your turn" counts it. */
  holding?: boolean;
  /** Questions the board lists, for what "Your turn" says beside the call. */
  asks?: Question[];
}

const NOW = Date.parse('2026-10-14T14:32:00Z');
const FRONTEND = '#2FA866';
const BACKEND = '#4A48B8';
const colorOfTeam = (team: string) => (team === 'Frontend team' ? FRONTEND : BACKEND);

// ---- the board of `design/detail/cast.js`, `boardOf`, with the characters on their cards
type Worker = [role: string, team: string, state: 'ask' | 'work' | 'done'];

interface Sample {
  key: string;
  title: string;
  status: string;
  worker?: Worker;
  why?: HomeTicket['why'];
  note?: string;
  initials?: string;
  /** What the card says once its question is answered and the work goes on. */
  atWork?: string;
}

const PM: Worker = ['pm', 'Frontend team', 'ask'];
const SECURITY: Worker = ['security', 'Backend team', 'ask'];
const REVIEWER: Worker = ['reviewer', 'Frontend team', 'ask'];

// those with `atWork` wait while their question does
const BOARD: Sample[] = [
  { key: 'KAN-152', title: 'Fix ghost card after a cancelled drag', status: 'todo', initials: 'HM' },
  { key: 'KAN-160', title: 'Shortcut to jump between columns', status: 'todo', initials: 'AN' },
  { key: 'KAN-208', title: 'Old links still open', status: 'in-progress', worker: SECURITY, atWork: 'Step 4 of 6' },
  {
    key: 'KAN-145',
    title: 'Import retries after a dropped connection',
    status: 'in-progress',
    worker: ['developer', 'Backend team', 'work'],
    why: 'running',
    note: 'Step 2 of 6',
  },
  {
    key: 'KAN-161',
    title: 'Say when a filter hides a new ticket',
    status: 'in-progress',
    worker: ['developer', 'Backend team', 'work'],
  },
  { key: 'KAN-211', title: 'Note about hidden tickets', status: 'review', worker: PM, atWork: 'Sent back twice' },
  {
    key: 'KAN-207',
    title: 'A link opens the same filters',
    status: 'review',
    worker: REVIEWER,
    atWork: 'Review round 1',
  },
  {
    key: 'KAN-158',
    title: 'Guide page for filters',
    status: 'review',
    worker: ['guest', 'Your Claude Code', 'done'],
    why: 'review',
  },
  {
    key: 'KAN-157',
    title: 'Same speed with 400 tickets',
    status: 'testing',
    worker: ['qa', 'Backend team', 'work'],
    why: 'running',
    note: 'Step 4 of 6',
  },
  { key: 'KAN-159', title: 'Filter by a deleted tag says so', status: 'done' },
  { key: 'KAN-153', title: 'Copy the link from the bar', status: 'done' },
  { key: 'KAN-154', title: 'Short words in the address', status: 'done' },
];

/** Whose face stands on the card, as the board lists it. */
function workerOf([role, name, state]: Worker): HomeTicket['worker'] {
  const outside = role === 'guest';
  return { kind: outside ? 'outside' : 'team', role, name, color: outside ? null : colorOfTeam(name), state };
}

/** The ticket as the board lists it: waiting for its answer, or with the work going on. */
function ticket(sample: Sample, asking: ReadonlySet<string>): HomeTicket {
  const { key, title, status, worker, atWork, initials, why = 'changed', note = null } = sample;
  const waits = asking.has(key);
  const resumed = atWork !== undefined && !waits;
  let said = { why, note };
  if (waits) said = { why: 'waits', note: 'Waits for you' };
  if (resumed) said = { why: 'running', note: atWork };
  let shown = worker;
  if (worker && (waits || resumed)) shown = [worker[0], worker[1], waits ? 'ask' : 'work'];
  return {
    key,
    title,
    status,
    priority: 'medium',
    parent: null,
    ...said,
    updatedAt: null,
    tasksDone: 0,
    tasksTotal: 0,
    person: initials ? { name: initials, initials } : null,
    worker: shown ? workerOf(shown) : null,
    runId: worker ? `run-${key}` : null,
    startedAt: null,
    lastStepAt: null,
  };
}

/** How many tickets each column of the sample has, shown or not. */
const NAMES = {
  todo: ['To do', 2],
  'in-progress': ['In progress', 3],
  review: ['Review', 3],
  testing: ['Testing', 1],
  done: ['Done', 7],
} as const;

function columnsOf(tickets: HomeTicket[]): HomeColumn[] {
  return (Object.keys(NAMES) as (keyof typeof NAMES)[]).map((status) => {
    const [name, total] = NAMES[status];
    return { status, name, total, tickets: tickets.filter((t) => t.status === status) };
  });
}

/** Home behind a call. A ticket waits only while one of `questions` asks about it. */
export function behind(questions: Question[] = []): HomeSnapshot {
  const asking = new Set(questions.flatMap((q) => q.ticketId ?? []));
  return {
    at: new Date(NOW).toISOString(),
    project: { id: 'p1', name: 'KAN', prefix: 'KAN' },
    projects: [{ id: 'p1', name: 'KAN', prefix: 'KAN', open: 12, waits: 3 }],
    days: 7,
    columns: columnsOf(BOARD.map((sample) => ticket(sample, asking))),
    reviews: [{ key: 'KAN-158', title: 'Guide page for filters', by: 'Your Claude Code', since: null }],
    questions,
    release: null,
  };
}

// ---- who calls
type Said = [label: string, cost: string];

const question = (
  id: string,
  key: string | null,
  role: string,
  team: string,
  text: string,
  options: Said[],
  suggested: boolean = true,
): Question => ({
  id,
  projectId: 'p1',
  ticketId: key,
  runId: null,
  asker: { kind: 'team', team, role },
  action: null,
  level: 'stops',
  reversible: true,
  text,
  options: options.map(([label, cost], i) => ({
    key: `o${i}`,
    label,
    cost,
    suggested: suggested && i === 0,
    needsReason: false,
  })),
  blocks: 0,
  state: 'open',
  changed: false,
  answer: null,
  askedAt: new Date(NOW).toISOString(),
  defaultAt: null,
  remindAt: null,
  answeredAt: null,
  answeredBy: null,
  undoUntil: null,
  undoLeftMs: null,
  waitsForOther: false,
  waitsForCheck: false,
});

const PM_OPTIONS: Said[] = [
  ['Leave it for 5.13', 'The other 10 can go out in 5.12.'],
  ['Try once more', 'About 2 more hours of work. The release waits.'],
];
const FOUR: Said[] = [
  ...PM_OPTIONS,
  ['Take the note out', 'A filter then hides tickets without a word.'],
  ['Ask the owner', 'The release waits a day.'],
];
const LONG_TEXT =
  'Người dùng đã đổi tên dự án trong lúc liên kết cũ vẫn còn trong hộp thư, trong ghi chú của nhóm khác và trong các trang hướng dẫn đã in ra từ tháng trước. Nếu giữ liên kết cũ chạy thêm một phiên bản, mọi người mở đúng dự án như trước, nhưng bảng phải nhớ cả hai tên, phần lọc phải đọc được cả hai dạng địa chỉ và bài kiểm thử cần thêm sáu trường hợp mới. Nếu đổi hướng ngay sang tên mới, mã gọn hơn và không còn hai đường song song, nhưng ai bấm vào liên kết cũ sẽ thấy một trang trống cho đến khi có người gửi lại địa chỉ mới. Còn một cách nữa: mở liên kết cũ, hiện một dòng nhắc ở đầu trang nói rằng địa chỉ đã đổi, kèm nút chép địa chỉ mới, rồi bỏ hẳn liên kết cũ ở phiên bản sau. Cách này mất thêm khoảng nửa ngày và một lượt xem lại giao diện. Trong ba cách đó, bạn muốn nhóm làm theo cách nào, và có cần báo trước cho những người đang dùng liên kết cũ hay không? Nếu bạn chưa chắc, nhóm sẽ giữ cả hai địa chỉ thêm một phiên bản và hỏi lại bạn trước khi bản sau đó được phát hành. Cảm ơn bạn rất nhiều.';

const pm = (id: string, text: string, options: Said[], suggested = true) =>
  question(id, 'KAN-211', 'pm', 'Frontend team', text, options, suggested);

const ASK = 'Leave the note about hidden tickets for 5.13, or try once more?';
const MORE = ['reviewer', 'qa', 'developer', 'tech_writer', 'ba'].map((role, i) =>
  question(
    `q${i}`,
    `KAN-${212 + i}`,
    role,
    i % 2 ? 'Backend team' : 'Frontend team',
    'Keep the old name of the setting for one more version?',
    [
      ['Keep it', 'Nothing breaks.'],
      ['Rename now', 'Old settings are read once more.'],
    ],
  ),
);

const PEOPLE: Record<string, Question> = {
  pm: pm('pm', ASK, PM_OPTIONS),
  pm_long: pm('pm_long', LONG_TEXT, PM_OPTIONS),
  pm_vi: pm('pm_vi', 'Giữ liên kết cũ thêm một phiên bản?', [
    ['Giữ thêm một bản', 'Người dùng cũ không bị đứt liên kết.'],
    ['Đổi ngay', 'Ai có liên kết cũ sẽ thấy trang trống.'],
  ]),
  pm_four: pm('pm_four', ASK, FOUR),
  pm_none: pm('pm_none', ASK, FOUR, false),
  pm_type: pm('pm_type', 'What should the guide call the filter bar?', []),
  sec: question(
    'sec',
    'KAN-208',
    'security',
    'Backend team',
    'An old link can carry any text. Keep only the filters the board knows?',
    [
      ['Only known ones', 'Parts it does not know are skipped.'],
      ['Keep everything', 'A made-up link could confuse the board.'],
    ],
  ),
  rev: question(
    'rev',
    'KAN-207',
    'reviewer',
    'Frontend team',
    'The link shows the name of the person you filter by. Use a code in its place?',
    [
      ['Use a code', 'About 20 minutes more.'],
      ['Keep the name', 'Anyone who gets the link can read it.'],
    ],
  ),
  ...Object.fromEntries(MORE.map((q) => [q.id, q])),
};

const NEWS = { key: 'KAN-158', title: 'Guide page for filters', by: 'Your Claude Code', since: 'now' };
const CC = 'news:KAN-158:now';

// words of the design's sample that the board has no field for: the story line under the PM's name, the version the
// PM's question holds up, and the news as a sentence about the page
const PM_STORY = { sub: 'KAN-211 was sent back twice. It holds up the release.', tag: '5.12 waits' };
const NEWS_WORDS = { text: 'The guide page for filters is ready to read.' };

function entries(): Map<string, Entry> {
  const snapshot = behind();
  const all = Object.values(PEOPLE).map((q) => {
    const entry = questionEntry(q, snapshot);
    return q.ticketId === 'KAN-211' ? { ...entry, ...PM_STORY } : entry;
  });
  return new Map([...all, { ...newsEntry(NEWS, snapshot), ...NEWS_WORDS }].map((e) => [e.id, e]));
}
const ENTRIES = entries();

// ---- the moments
interface Moment {
  front?: string | null;
  row?: string[];
  /** Answers on their way, the newest first: who and the seconds left. */
  lines?: [id: string, seconds: number][];
  later?: string[];
  model?: Partial<Model>;
  around?: Partial<Around>;
  /** The newest answer's caller still cheers. */
  cheer?: boolean;
}

const lineOf = ([id, seconds]: [string, number], fromAll: boolean): Line => {
  const entry = ENTRIES.get(id)!;
  const choice = suggestionOf(entry) ?? entry.options[0];
  return {
    id,
    who: entry.person.who.replace(/ team$/, ''),
    full: entry.person.who,
    words: choice.label,
    endsAt: NOW + seconds * 1000,
    fromAll,
  };
};

const around = (over: Partial<Around> = {}): Around => ({
  entries: ENTRIES,
  now: NOW,
  quiet: false,
  offline: false,
  sending: new Set(),
  notes: new Map(),
  partly: null,
  ...over,
});

const ticketOf = (id: string) => ENTRIES.get(id)?.ticket ?? '';

function modelOf({ front = null, row = [], lines = [], later = [], cheer, model }: Moment): Model {
  return {
    ...EMPTY,
    front,
    how: 'stand',
    row,
    later: Object.fromEntries(later.map((id) => [id, { due: NOW + 600_000, waved: false }])),
    lines: lines.map((l) => lineOf(l, false)),
    cheer: cheer && lines[0] ? { id: lines[0][0], until: NOW + 1200 } : null,
    ...model,
  };
}

function staged(moment: Moment = {}): StagedCall {
  const model = modelOf(moment);
  const view = viewOf(model, around(moment.around));
  // what the board still lists as open, for the count "Your turn" shows
  const asks = [model.front, ...model.row, ...Object.keys(model.later)].flatMap((id) => PEOPLE[id ?? ''] ?? []);
  const cards = new Map<string, CardCall>(
    (moment.later ?? []).map((id) => [ticketOf(id), { state: 'rest', tag: 'Waits for later' }]),
  );
  return { view, panel: null, cards, asks };
}

const ASKED: Moment = { front: 'pm', row: ['sec', 'rev', CC] };
const EIGHT: Moment = { front: 'pm', row: ['sec', 'rev', 'q0', 'q1', 'q2', 'q3', 'q4'] };
const NEXT: Moment = { front: 'sec', row: ['rev', CC], lines: [['pm', 8]] };
const PUT_OFF: Moment = { front: 'sec', row: ['rev', CC], later: ['pm'] };
const EVERY = (...ids: string[]): [string, number][] => ids.map((id) => [id, 10]);

/** The state with its view changed by hand: how it looks under the pointer or the keyboard. */
function changed(state: StagedCall, view: Partial<CallView>, look?: StagedCall['look']): StagedCall {
  return { ...state, view: { ...state.view, ...view }, look };
}

function lookOfOption(state: StagedCall, look: 'hover' | 'pressed' | 'focus'): StagedCall {
  const card = state.view.card!;
  const options = card.options.map((o, i) => (i === 0 ? { ...o, look } : o));
  return changed(state, { card: { ...card, options } });
}

const coming = (): StagedCall => changed(staged(ASKED), { card: null, row: [], takeAll: null, dim: true });
const dimmed = (moment: Moment) => changed(staged(moment), { dim: true });
const nobody: Partial<CallView> = { row: [], takeAll: null };
const calm = (moment: Moment, text?: string): StagedCall => {
  const state = staged(moment);
  return text ? changed(state, { calm: { text, again: false } }) : state;
};
function endedWith(words: string, moment: Moment = ASKED): StagedCall {
  const model = { ended: { id: 'pm', words, until: NOW + 3000, failed: false } };
  const state = staged({ ...moment, model });
  // once it is over for good, the board no longer lists it; one the person may not answer stays there
  return words && words !== NOTES.noRight ? { ...state, asks: state.asks?.filter((q) => q.id !== 'pm') } : state;
}

/** Nothing of the call shows while the person types or drags: it waits, and "Your turn" counts it. */
const held = (): StagedCall => ({
  ...staged(),
  holding: true,
  asks: ['sec', 'rev', 'pm'].map((id) => PEOPLE[id]),
});

function takeList(moment: Moment, isChanged = false): StagedCall {
  const model = modelOf(moment);
  const state = staged(moment);
  const panel: CallPanel = { kind: 'take', rows: takeable(model, around(moment.around)), changed: isChanged };
  return { ...changed(state, { card: state.view.card, row: [], takeAll: null }), panel };
}

function allList(): StagedCall {
  const ids = [EIGHT.front!, ...EIGHT.row!];
  const panel: CallPanel = { kind: 'all', rows: ids.map((id) => ENTRIES.get(id)!) };
  return { ...changed(staged(EIGHT), { card: null, ...nobody }), panel };
}

const CAN_WAIT: Question[] = ['w1', 'w2'].map((id) => ({
  ...question(
    id,
    'KAN-145',
    'developer',
    'Backend team',
    'Short words in the address. All right?',
    [
      ['All right', 'Nothing else changes.'],
      ['Keep them long', 'Old links stay as they are.'],
    ],
    false,
  ),
  level: 'can_wait',
}));

/** A question that can wait: its character waves from its card. */
const onBoard = (cards: [string, CardCall][] = []): StagedCall => ({ ...staged(), cards: new Map(cards) });

export const CALL_STATES: Record<string, () => StagedCall> = {
  'caller.quiet': () => staged(),
  'caller.coming': coming,
  'caller.asking': () => dimmed(ASKED),
  'caller.standing': () => staged(ASKED),
  'caller.hover': () => lookOfOption(staged(ASKED), 'hover'),
  'caller.pressed': () => lookOfOption(staged(ASKED), 'pressed'),
  'caller.focus': () => lookOfOption(staged(ASKED), 'focus'),
  'caller.sending': () => changed(staged({ ...ASKED, around: { sending: new Set(['pm']) } }), { takeAll: null }),
  'caller.failed': () => staged({ ...ASKED, around: { notes: new Map([['pm', NOTES.failed]]) } }),
  'caller.offline': () => staged({ ...ASKED, around: { offline: true } }),
  'caller.no_right': () => changed(endedWith(NOTES.noRight), { takeAll: null }),
  'caller.locked': () => staged({ ...NEXT, lines: [['pm', 9]], model: { lockUntil: NOW + 400 } }),
  'caller.loading': () => endedWith(''),
  'caller.read_failed': () =>
    staged({ ...ASKED, model: { ended: { id: 'pm', words: '', until: NOW + 3000, failed: true } } }),
  'caller.answered': () => changed(staged({ row: ASKED.row, lines: EVERY('pm'), cheer: true }), { takeAll: null }),
  'caller.turn': () => staged({ front: 'sec', row: ['rev', CC] }),
  'caller.put_off': () => staged(PUT_OFF),
  'caller.later_two': () => staged({ front: 'rev', row: [CC], later: ['pm', 'sec'] }),
  'caller.third_later': () => staged({ front: 'rev', row: [CC], lines: [['sec', 9]], later: ['pm'] }),
  'caller.reminded': () => {
    const state = calm({ later: ['pm', 'sec', 'rev'] });
    state.cards.set('KAN-211', { state: 'ask', once: true, tag: 'Waits for later' });
    return state;
  },
  'caller.calm': () => calm({ later: ['pm', 'sec', 'rev'] }),
  'caller.calm_two': () => calm({ later: ['pm', 'rev'] }),
  'caller.calm_one': () => calm({ later: ['pm'] }),
  'caller.next': () => staged(NEXT),
  'caller.third': () =>
    staged({
      front: 'rev',
      row: [CC],
      lines: [
        ['sec', 8],
        ['pm', 5],
      ],
    }),
  'caller.news': () =>
    staged({
      front: CC,
      lines: [
        ['rev', 9],
        ['sec', 6],
      ],
    }),
  'caller.news_alone': () => staged({ front: CC }),
  'caller.all_done': () => calm({}, 'Nothing waits for you'),
  'caller.elsewhere': () => endedWith('Answered by Ha My.'),
  'caller.by_clock': () => endedWith('Answered by the clock.'),
  'caller.withdrawn': () => endedWith('The question was withdrawn.'),
  'caller.withdrawn_last': () => endedWith('The question was withdrawn.', { front: 'pm' }),
  'caller.long': () => staged({ ...ASKED, front: 'pm_long' }),
  'caller.vi': () => staged({ ...ASKED, front: 'pm_vi' }),
  'caller.options': () => staged({ ...ASKED, front: 'pm_four' }),
  'caller.no_options': () => staged({ ...ASKED, front: 'pm_type' }),
  'caller.typing': () => ({
    ...staged({ ...ASKED, front: 'pm_type' }),
    look: { typed: 'Filter bar', focusField: true },
  }),
  // nothing of the call shows: it waits
  'caller.held_typing': held,
  'caller.held_drag': held,
  'caller.silent': () => ({ ...staged({ ...ASKED, around: { quiet: true } }), holding: true }),

  'row.waiting': () => staged(ASKED),
  'row.hover': () => ({ ...staged(ASKED), look: { waiter: 'hover' } }),
  'row.pressed': () => ({ ...staged(ASKED), look: { waiter: 'pressed' } }),
  'row.focus': () => ({ ...staged(ASKED), look: { waiter: 'focus' } }),
  'row.switched': () => staged({ front: 'rev', row: ['pm', 'sec', CC] }),
  'row.joined': () => staged({ front: 'sec', row: ['pm', 'rev', CC] }),
  'row.eight': () => staged(EIGHT),
  'row.all': allList,
  'row.pair': () => dimmed({ front: 'pm', row: ['sec'] }),
  'row.empty': () => staged({ front: 'pm' }),

  'take_all.offered': () => staged(ASKED),
  'take_all.two': () => staged({ ...ASKED, front: 'pm_none' }),
  'take_all.hover': () => ({ ...staged(ASKED), look: { takeAll: 'hover' } }),
  'take_all.pressed': () => ({ ...staged(ASKED), look: { takeAll: 'pressed' } }),
  'take_all.focus': () => ({ ...staged(ASKED), look: { takeAll: 'focus' } }),
  'take_all.list': () => takeList(ASKED),
  'take_all.list_many': () => takeList(EIGHT),
  'take_all.sent_many': () => staged({ lines: EVERY('pm', 'sec', 'rev', 'q0', 'q1', 'q2', 'q3', 'q4') }),
  'take_all.changed': () => takeList({ front: 'pm', row: ['sec', CC] }, true),
  'take_all.sent': () => staged({ row: [CC], lines: EVERY('pm', 'sec', 'rev') }),
  'take_all.undo_one': () =>
    staged({
      front: 'sec',
      row: [CC],
      lines: [
        ['pm', 7],
        ['rev', 7],
      ],
    }),
  'take_all.partly': () =>
    changed(
      staged({
        front: 'rev',
        row: [CC],
        around: {
          notes: new Map([['rev', "Couldn't send your answer. Choose again."]]),
          partly: { sent: 2, lost: ['rev'] },
        },
      }),
      { takeAll: null },
    ),
  'take_all.list_two': () => takeList(PUT_OFF),
  'take_all.sent_two': () => staged({ row: [CC], lines: EVERY('sec', 'rev'), later: ['pm'] }),
  'take_all.one_later': () => staged({ front: CC, later: ['pm'] }),
  'take_all.gone': () => calm({}, 'Nothing waits for you'),

  'levels.can_wait': () => ({ ...onBoard([['KAN-145', { state: 'ask' }]]), asks: CAN_WAIT }),
  'levels.news': () => onBoard([['KAN-158', { tag: 'Ready to read' }]]),
  'levels.after': () => onBoard(),
};
