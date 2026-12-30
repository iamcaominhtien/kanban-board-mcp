// @vitest-environment jsdom
/**
 * Every state of the plan screen that design/detail/states.json names, with the chips, words and buttons that
 * design/detail/plan.html draws for it. A state without a row here fails the first test.
 *
 * Agreed differences from the drawing:
 * - "Add a ticket" follows what can be done: it is offered on any open draft with nothing unread or running (also
 *   where `accepted`, `one`, `eleven` and `too_many` draw none), and not where the drawing has it but nothing may be
 *   added (`no_right`, `approved_by_other`).
 * - A ticket the reader was never put on says "The reader has not read these tickets.", not "did not finish".
 * - A ticket read once more by hand says "reading 1 ticket", not "reading the new ticket".
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanStanding, Readiness, Release, ReleaseTicket } from '../../types/aiReleases';
import type { Ticket } from '../../types';
import { PlanPage } from './PlanPage';
import { ReleaseScreens } from './ReleaseScreens';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

const OK: Readiness = {
  ready: true,
  missing: [],
  reader: [],
  read: true,
  reading: false,
  fixing: false,
  asks: false,
  answerRunId: null,
  answered: false,
  accepted: false,
};
const ready = (over: Partial<Readiness> = {}): Readiness => ({ ...OK, ...over });
const MISSING = ['“Example” is empty', 'Criterion 3 has no check'];
const QUESTION = 'What should I see when the link names a deleted tag?';
const NOT = ready({ ready: false, missing: MISSING, reader: [QUESTION] });
const UNREAD = ready({ ready: false, read: false });
const READING = ready({ ready: false, read: false, reading: true });

const TITLES = [
  'Short words in the address',
  'Copy the link from the bar',
  'A link opens the same filters',
  'Old links still open',
];
const ticket = (n: number, of: Readiness = OK, over: Partial<ReleaseTicket> = {}): ReleaseTicket => ({
  key: `KAN-${204 + n}`,
  title: TITLES[n - 1] ?? `Step ${n - 4} of moving the old filters`,
  status: 'todo',
  deleted: false,
  position: n,
  state: 'waiting',
  attempts: 0,
  reason: null,
  missing: [],
  files: [],
  accepted: null,
  waits: null,
  limitUntil: null,
  working: false,
  runId: null,
  joining: false,
  joinedCommit: null,
  joinedAt: null,
  ready: of,
  ...over,
});
const many = (n: number, of: Readiness = OK) => Array.from({ length: n }, (_, i) => ticket(i + 1, of));
const four = (last: Readiness = OK, rest: Readiness = OK) => [...many(3, rest), ticket(4, last)];

const standing = (over: Partial<PlanStanding> = {}): PlanStanding => ({
  state: 'idle',
  planned: true,
  again: false,
  runId: null,
  team: null,
  why: null,
  asksRunId: null,
  readFailed: false,
  ...over,
});

function release(over: Partial<Release> = {}): Release {
  return {
    key: 'KAN-200',
    title: 'Filters that stay',
    projectId: 'kan',
    version: '5.12',
    branch: 'release/5.12',
    baseBranch: 'main',
    state: 'draft',
    pauseReason: null,
    approvedBy: null,
    approvedAt: null,
    prNumber: null,
    prUrl: null,
    tickets: four(),
    blocked: null,
    noChecks: false,
    canChange: true,
    planning: standing(),
    changed: null,
    goal: {
      goal: 'People keep their filters.',
      forWhom: '',
      example: '',
      doneWhen: [],
      notThisTime: [],
      rejectIf: [],
      mustNotBreak: [],
    },
    lines: [],
    said: '',
    points: [],
    asking: 'idle',
    askingWhy: null,
    askedTeam: null,
    pmTeams: [{ id: 'team-1', name: 'Frontend team' }],
    ...over,
  };
}
const CHANGED_GOAL: Partial<Release> = { state: 'paused', pauseReason: { code: 'goal', by: 'user', text: '' } };

let client: QueryClient;
const wrapped = (children: React.ReactNode) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

function show(now: Release, lost = false) {
  const page = (value: Release) =>
    wrapped(
      <PlanPage
        release={value}
        since={Date.parse('2026-12-28T10:00:00Z')}
        lost={lost}
        nav={null}
        onOpenTicket={vi.fn()}
        onApproved={vi.fn()}
        onStopped={vi.fn()}
      />,
    );
  const view = render(page(now));
  return { change: (next: Release) => view.rerender(page(next)) };
}

/** The page of a release that has not arrived, or does not: the list of the project already knows it. */
function showWhole(answer: () => Promise<unknown>) {
  const listed = [{ key: 'KAN-200', version: '5.12', state: 'draft', tickets: ['KAN-205'], planned: true }];
  http.get.mockImplementation((url: string) => (url === '/releases' ? Promise.resolve({ data: listed }) : answer()));
  const head = { id: 'KAN-200', title: 'Filters that stay', projectId: 'kan', type: 'release' } as unknown as Ticket;
  render(wrapped(<ReleaseScreens ticket={head} onClose={vi.fn()} onOpenTicket={vi.fn()} onOpenAsTicket={vi.fn()} />));
}

const words = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');
const chips = () => Array.from(document.querySelectorAll('.gl-title .gl-row > *'), (chip) => chip.textContent);
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const press = (name: string) => fireEvent.click(button(name));

/** What the page shows: its title chips, words that are there and words that are not, buttons likewise. */
interface Shows {
  chips?: string[];
  says?: string[];
  not?: string[];
  buttons?: string[];
  none?: string[];
}

function check({ chips: wanted, says = [], not = [], buttons = [], none = [] }: Shows) {
  if (wanted) expect(chips()).toEqual(wanted);
  for (const text of says) expect(words()).toContain(text);
  for (const text of not) expect(words()).not.toContain(text);
  for (const name of buttons) expect(screen.queryAllByRole('button', { name })).not.toHaveLength(0);
  for (const name of none) expect(screen.queryAllByRole('button', { name })).toHaveLength(0);
}

const NOTE_NOT_READ = 'The reader did not finish. The board’s own check is done.';
const NOTE_GOAL = 'The goal changed. Only the waiting tickets are checked again.';
const READY_LINE = 'Board check: nothing missing. Reader: I could build this without asking.';
const UNREAD_LINE = 'Board check: nothing missing. Reader: not read yet.';
const READS_ONLY = 'This run only reads: it changes no ticket and no file.';
const CHECKS_THEN = 'The board checks it, then the reader reads it.';
const BY_HAND = 'Change the ticket yourself, then it is checked again.';
const ONCE = 'You approve once. Then the team starts.';

const notRead = () => release({ tickets: four(UNREAD, UNREAD), planning: standing({ readFailed: true }) });
const notReadNotReady = () => release({ tickets: four(NOT, UNREAD), planning: standing({ readFailed: true }) });
const someNot = () => release({ tickets: four(NOT) });
const oneTicket = (of: Readiness, over: Partial<Release> = {}) => release({ tickets: [ticket(4, of)], ...over });
const notReady: Shows = {
  says: ['Not ready', ...MISSING, 'The reader asks:', QUESTION],
  buttons: ['Accept anyway', TITLES[3]],
};

const STATES: Record<string, () => void | Promise<void>> = {
  'plan.list.planning': () => {
    show(release({ tickets: [], planning: standing({ state: 'planning', planned: false }) }));
    check({
      chips: ['Planning'],
      says: ['The team is writing the plan', 'You can close the page.', 'The goal'],
      buttons: ['Stop'],
      none: ['Approve', 'Add a ticket'],
    });
  },
  'plan.list.failed': () => {
    show(release({ tickets: four(UNREAD, UNREAD).slice(0, 2), planning: standing({ state: 'failed' }) }));
    check({
      chips: ['Failed'],
      says: ['The planning run failed. The tickets it made are kept, and nothing is made twice.', 'Not checked'],
      not: [UNREAD_LINE],
      buttons: ['Plan it again'],
      none: ['Approve', 'Add a ticket', 'Read again'],
    });
  },
  'plan.list.none': () => {
    show(release({ tickets: [] }));
    check({
      chips: ['No tickets'],
      says: ['The plan has no ticket.'],
      buttons: ['Add a ticket', 'Plan it again'],
      none: ['Approve'],
    });
  },
  'plan.list.add_first': () => {
    show(release({ tickets: [] }));
    press('Add a ticket');
    check({
      chips: ['No tickets'],
      says: ['The ticket in one sentence'],
      buttons: ['Add the ticket', 'Cancel'],
      none: ['Plan it again'],
    });
  },
  'plan.list.added_first': () => {
    show(release({ tickets: [ticket(1, READING)], planning: standing({ state: 'checking' }) }));
    check({
      chips: ['Checking the plan'],
      says: ['The reader is reading the new ticket', 'Checking', 'Wait for the check'],
      not: [READS_ONLY],
      buttons: ['Approve', 'Plan it again'],
    });
  },
  'plan.list.checking': () => {
    show(release({ tickets: four(READING, READING), planning: standing({ state: 'checking' }) }));
    check({
      chips: ['Checking the plan'],
      says: ['The reader is reading all 4 tickets', READS_ONLY, 'Wait for the check'],
      not: [CHECKS_THEN],
      none: ['Accept anyway', 'Read again'],
    });
  },
  'plan.list.all_ready': () => {
    show(release());
    check({
      chips: ['4 tickets, all ready'],
      says: ['Ready', READY_LINE, ONCE],
      buttons: ['Approve', 'Plan it again', 'Add a ticket'],
    });
  },
  'plan.list.some_not_ready': () => {
    show(someNot());
    check({ ...notReady, chips: ['3 ready, 1 not ready'], not: [NOTE_NOT_READ] });
  },
  'plan.list.not_read': () => {
    show(notRead());
    check({
      chips: ['Not read yet'],
      says: [NOTE_NOT_READ, UNREAD_LINE],
      buttons: ['Approve', 'Read again'],
      none: ['Accept anyway', 'Add a ticket'],
    });
    expect(screen.getAllByRole('button', { name: 'Read again' })).toHaveLength(1);
  },
  'plan.list.confirm_not_ready': () => {
    show(someNot());
    press('Approve');
    check({
      says: ['Approve with 1 ticket not ready?', `KAN-208 ${TITLES[3]}`, 'The team starts it with what is missing.'],
      buttons: ['Cancel', 'Approve anyway'],
    });
  },
  'plan.list.confirm_not_read': () => {
    show(notRead());
    press('Approve');
    check({
      says: [
        'Approve before the reader has read?',
        'Nobody has asked whether these tickets can be built without a question.',
      ],
      buttons: ['Cancel', 'Approve anyway'],
    });
  },
  'plan.list.approving': () => {
    http.post.mockReturnValue(new Promise(() => undefined));
    show(release());
    press('Approve');
    check({ says: ['The release is being approved.'], not: [ONCE] });
  },
  'plan.list.approve_failed': async () => {
    http.post.mockRejectedValue(new Error('down'));
    show(release());
    press('Approve');
    await waitFor(() =>
      check({
        chips: ['4 tickets, all ready'],
        says: ["Couldn't approve. Nothing was changed."],
        buttons: ['Try again'],
      }),
    );
  },
  'plan.list.approved_by_other': () => {
    const page = show(release());
    page.change(release({ state: 'running', approvedBy: 'Ha Nguyen', approvedAt: new Date().toISOString() }));
    check({ says: ['Ha Nguyen approved the plan just now.'], none: ['Approve', 'Add a ticket'] });
  },
  'plan.list.accepted': () => {
    show(release({ tickets: four(ready({ ready: false, missing: MISSING, accepted: true })) }));
    check({
      chips: ['3 ready, 1 accepted anyway'],
      says: ['Accepted anyway', ...MISSING],
      none: ['Accept anyway'],
    });
  },
  'plan.list.not_read_not_ready': () => {
    show(notReadNotReady());
    check({
      chips: ['Not read yet', '1 not ready'],
      says: [NOTE_NOT_READ, ...MISSING, QUESTION, UNREAD_LINE],
      buttons: ['Approve', 'Read again'],
      none: ['Accept anyway'],
    });
  },
  'plan.list.confirm_both': () => {
    show(notReadNotReady());
    press('Approve');
    check({
      says: ['Approve with 1 ticket not ready, before the reader has read?', `KAN-208 ${TITLES[3]}`],
      buttons: ['Cancel', 'Approve anyway'],
    });
  },
  'plan.list.planning_again': () => {
    show(release({ planning: standing({ state: 'planning', again: true }) }));
    check({
      chips: ['Planning'],
      says: [
        'The team is changing the plan',
        'The tickets you have are kept, and nothing is made twice.',
        'Not checked',
      ],
      not: [READY_LINE],
      buttons: ['Stop'],
      none: ['Approve', 'Accept anyway', 'Add a ticket'],
    });
  },
  'plan.list.add': () => {
    show(release());
    press('Add a ticket');
    check({ says: ['The ticket in one sentence'], buttons: ['Add the ticket', 'Cancel', 'Approve'] });
  },
  'plan.list.added': () => {
    show(release({ tickets: [...four(), ticket(5, READING)], planning: standing({ state: 'checking' }) }));
    check({
      chips: ['Checking the plan'],
      says: ['The reader is reading the new ticket', 'Wait for the check', READY_LINE],
      not: [READS_ONLY],
    });
  },
  'plan.list.recheck_not_ready': () => {
    show(release({ ...CHANGED_GOAL, tickets: four(NOT) }));
    check({
      chips: ['1 not ready'],
      says: [BY_HAND, ...MISSING],
      not: [NOTE_GOAL],
      buttons: ['Approve', 'Open the ticket'],
      none: ['Accept anyway', 'Add a ticket'],
    });
  },
  'plan.list.one': () => {
    show(release({ tickets: many(1) }));
    check({ chips: ['1 ticket, ready'], buttons: ['Approve'] });
  },
  'plan.list.eleven': () => {
    show(release({ tickets: many(11) }));
    check({ chips: ['11 tickets, all ready'], not: ['More than 12'] });
  },
  'plan.list.too_many': () => {
    show(release({ tickets: many(20) }));
    check({ chips: ['20 tickets, all ready'], says: ['More than 12: this may be two releases'] });
  },
  'plan.list.rechecking': () => {
    const gone = (n: number) => ticket(n, OK, { state: 'in', ready: undefined });
    show(
      release({
        ...CHANGED_GOAL,
        tickets: [gone(1), gone(2), ticket(3, READING), ticket(4, READING)],
        planning: standing({ state: 'checking' }),
      }),
    );
    check({
      chips: ['Checking'],
      says: [NOTE_GOAL, 'In', 'The reader is reading 2 tickets', 'Wait for the check'],
      not: [READS_ONLY, CHECKS_THEN],
    });
  },
  'plan.list.long': () => {
    const long =
      'Keep the filter of each person for each project, also after signing out, after the board is started again';
    const word = 'saveTheFilterOfThePersonForEachProjectAndForEachBoardWithoutAskingAgain';
    show(release({ tickets: [ticket(1, OK, { title: long }), ticket(2, OK, { title: word })] }));
    check({ chips: ['2 tickets, all ready'], buttons: [long, word] });
  },
  'plan.list.vietnamese': () => {
    const titles = ['Liên kết mở đúng những bộ lọc đã chọn', 'Liên kết cũ vẫn mở đúng bộ lọc'];
    show(release({ tickets: titles.map((title, i) => ticket(i + 1, OK, { title })) }));
    check({ chips: ['2 tickets, all ready'], buttons: titles });
  },
  'plan.list.loading': async () => {
    showWhole(() => new Promise(() => undefined));
    await waitFor(() =>
      check({ says: ['The plan of release 5.12', 'Loading'], buttons: ['Goal', 'Release'], none: ['Plan'] }),
    );
  },
  'plan.list.load_failed': async () => {
    showWhole(() => Promise.reject(new Error('down')));
    await waitFor(() =>
      check({
        says: ['The plan of release 5.12', 'Couldn’t load the plan.'],
        buttons: ['Goal', 'Release', 'Try again'],
      }),
    );
  },
  'plan.list.offline': async () => {
    // as in the app: a client with its own retries, and the event stream asking again
    client = new QueryClient();
    let up = true;
    showWhole(() => (up ? Promise.resolve({ data: release() }) : Promise.reject(new Error('down'))));
    await waitFor(() => check({ chips: ['4 tickets, all ready'] }));
    up = false;
    act(() => {
      void client.invalidateQueries();
    });
    await waitFor(() => check({ says: ['Not connected'] }), { timeout: 2500 });
    check({
      says: ['Not connected. This is what the board last said'],
      not: ['Try again when the board answers.'],
      buttons: ['Approve', 'Add a ticket'],
    });
    expect(button('Approve').getAttribute('aria-disabled')).toBe('true');
    expect(button('Approve').getAttribute('title')).toBe('Not connected. Try again when the board answers.');
  },
  'plan.list.changed': () => {
    show(release({ changed: { by: 'Ha Nguyen', at: new Date().toISOString() } }));
    check({ says: ['Changed by Ha Nguyen just now.'] });
  },
  'plan.list.no_right': () => {
    show(release({ canChange: false }));
    check({
      says: ['You can read this project, not change it.', 'The goal'],
      none: ['Approve', 'Plan it again', 'Add a ticket', 'Accept anyway'],
    });
  },

  'plan.ticket.not_ready': () => {
    show(oneTicket(NOT));
    check(notReady);
  },
  // hover, pressed and focus are drawn by the style sheet: the row is the same and its title can be reached
  'plan.ticket.hover': () => {
    show(oneTicket(NOT));
    check(notReady);
  },
  'plan.ticket.pressed': () => {
    show(oneTicket(NOT));
    check(notReady);
  },
  'plan.ticket.focus': () => {
    show(oneTicket(NOT));
    button(TITLES[3]).focus();
    expect(document.activeElement).toBe(button(TITLES[3]));
  },
  'plan.ticket.answered': () => {
    show(oneTicket(ready({ answered: true })));
    check({ says: ['Ready', 'The team answered the question. The reader does not read a second time.'] });
  },
  'plan.ticket.reasons': () => {
    const reasons = ['The title has 3 characters. It needs 5 to 70.', 'KAN-205 and KAN-207 wait for each other.'];
    show(oneTicket(ready({ ready: false, missing: reasons })));
    check({ says: ['Not ready', ...reasons] });
  },
  'plan.ticket.not_ready_yours': () => {
    show(oneTicket(NOT, CHANGED_GOAL));
    check({ says: [BY_HAND, ...MISSING], buttons: ['Open the ticket'], none: ['Accept anyway'] });
  },
  'plan.ticket.fixing': () => {
    show(oneTicket(ready({ ...NOT, fixing: true }), { planning: standing({ state: 'answering' }) }));
    check({ says: ['The team is answering in the ticket', ...MISSING, QUESTION], none: ['Accept anyway'] });
  },
  'plan.ticket.checking': async () => {
    // one unread ticket among read ones, read again from under it
    const before = release({ tickets: four(UNREAD) });
    http.post.mockResolvedValue({ data: before });
    const page = show(before);
    http.post.mockResolvedValue({
      data: release({ tickets: four(READING), planning: standing({ state: 'checking' }) }),
    });
    await act(async () => press('Read again'));
    page.change(release({ tickets: four(READING), planning: standing({ state: 'checking' }) }));
    check({ says: ['Checking', CHECKS_THEN, 'The reader is reading 1 ticket'] });
    page.change(release());
    check({ not: [CHECKS_THEN] });
  },
  'plan.ticket.ready': () => {
    show(oneTicket(OK));
    check({ says: ['Ready', READY_LINE] });
  },
  'plan.ticket.asks_you': () => {
    const asks = ready({ ...NOT, fixing: false, asks: true, answerRunId: 'run-1' });
    show(oneTicket(asks, { planning: standing({ state: 'answering' }) }));
    check({
      says: ['What the team cannot know is asked of you.', 'Waits for your answer'],
      buttons: ['Answer'],
    });
  },
  'plan.ticket.accepted': () => {
    show(oneTicket(ready({ ready: false, missing: MISSING, accepted: true })));
    check({ says: ['Accepted anyway', ...MISSING], none: ['Accept anyway'] });
  },
  'plan.ticket.not_read': () => {
    show(release({ tickets: four(UNREAD) }));
    check({ says: ['Not read yet', UNREAD_LINE], not: [NOTE_NOT_READ], buttons: ['Read again'] });
  },
};

// the UI's own CI job checks out ui/ alone: there the design folder is absent and this check cannot run
const found = import.meta.glob<{ id: string; screen?: string }[]>('../../../../design/detail/states.json', {
  eager: true,
  import: 'default',
});
const design = Object.values(found)[0];

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('the states of the plan screen', () => {
  it.skipIf(!design)('has a row for every one that is drawn', () => {
    const drawn = (design ?? []).filter((s) => s.screen === 'plan').map((s) => s.id);
    expect(drawn.length).toBeGreaterThan(40);
    expect(Object.keys(STATES).sort()).toEqual([...drawn].sort());
  });

  it.each(Object.keys(STATES))('%s', async (id) => {
    await STATES[id]();
  });
});
