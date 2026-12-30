// @vitest-environment jsdom
/** One test for each state and move of design/detail/states.json for `release.*` and `drive.release.*`, on the page a release has. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenRelease, PauseReason, Release, ReleaseTicket, TicketReason } from '../../../types/aiReleases';
import type { Ticket } from '../../../types';
import type { Question } from '../../../types/questions';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));

import { applyAiEvent } from '../../../api/aiRunCache';
import { OPEN_DIALOG, ROLE_DIALOG } from '../../../utils/openDialogs';
import { OPEN_NEEDS_YOU_EVENT } from '../../aiteam/runLink';
import { OPEN_SETTINGS_EVENT } from '../../aiteam/settingsLink';
import { ToastProvider } from '../../Toast';
import { AiBoardContext } from '../aiUi';
import { answering, option, question } from '../questions/fixtures';
import { beforeGo } from './beforeGoFixtures';
import { ReleasePage } from './ReleasePage';

const TITLES = [
  'Remember the last filter',
  'Remember it for each project',
  'Filter by two people',
  'Clear one filter with one click',
  'Short words in the address',
  'Copy the link from the bar',
  'A link opens the same filters',
  'Old links still open',
  'Filter by a deleted tag says so',
  'Same speed with 400 tickets',
  'Say when a filter hides a new ticket',
];
const MISSING = ['Criterion 2 has no fresh result', 'Tests failed on 1a2b3c4', '1 open must-fix finding'];
const FILES = ['ui/src/filters/bar.tsx', 'ui/src/filters/fromAddress.ts'];

const why = (code: TicketReason['code'], text = '', by = ''): TicketReason => ({ code, by, text });

function row(n: number, over: Partial<ReleaseTicket> = {}): ReleaseTicket {
  return {
    key: `KAN-${n}`,
    title: TITLES[n - 201] ?? `Step ${n - 211} of moving the old filters`,
    status: 'in-progress',
    deleted: false,
    position: n - 200,
    state: 'in',
    attempts: 1,
    reason: null,
    missing: [],
    files: [],
    accepted: null,
    waits: null,
    limitUntil: null,
    working: over.state === 'at_work',
    runId: null,
    joining: false,
    joinedCommit: null,
    joinedAt: null,
    ...over,
  };
}

const ASIDE: Partial<ReleaseTicket> = {
  state: 'set_aside',
  attempts: 3,
  reason: why('run_failed', 'The note does not say which filter hides the ticket.'),
};
const eleven = (map: Record<number, Partial<ReleaseTicket>>, rest: Partial<ReleaseTicket>) =>
  TITLES.map((_, i) => row(201 + i, map[201 + i] ?? rest));
const RUN = () =>
  eleven(
    {
      204: { reason: why('accepted', 'The bar is new in 5.13 anyway.', 'user') },
      207: { state: 'at_work' },
      208: { state: 'at_work' },
      210: { state: 'at_work', attempts: 2, reason: why('missing'), missing: ['Tests failed on 5d6e7f8'] },
      211: ASIDE,
    },
    {},
  );
const DONE = () => eleven({ 211: { state: 'moved_out' } }, {});

function release(over: Partial<Release> = {}): Release {
  const approved = over.state !== 'draft';
  return {
    goal: { goal: '', forWhom: '', example: '', doneWhen: [], notThisTime: [], rejectIf: [], mustNotBreak: [] },
    lines: [],
    said: '',
    points: [],
    asking: 'idle',
    askingWhy: null,
    askedTeam: null,
    pmTeams: [],
    key: 'KAN-200',
    title: 'Filters that stay',
    projectId: 'kan',
    version: '5.12',
    branch: 'release/5.12',
    baseBranch: 'main',
    state: 'running',
    pauseReason: null,
    approvedBy: approved ? 'user' : null,
    approvedAt: approved ? '2026-12-24T09:12:00Z' : null,
    prNumber: null,
    prUrl: null,
    tickets: RUN(),
    blocked: null,
    noChecks: false,
    canChange: true,
    planning: {
      state: 'idle',
      planned: false,
      again: false,
      runId: null,
      team: null,
      why: null,
      asksRunId: null,
      readFailed: false,
    },
    changed: null,
    ...over,
  };
}
const draft = (over: Partial<Release> = {}) =>
  release({ state: 'draft', tickets: eleven({}, { state: 'waiting', attempts: 0 }), ...over });
const paused = (reason: Partial<PauseReason>, over: Partial<Release> = {}) =>
  release({ state: 'paused', pauseReason: { code: 'paused', by: 'user', text: '', ...reason }, ...over });
/** One ticket between its neighbours. */
const one = (over: Partial<ReleaseTicket>, more: Partial<Release> = {}) =>
  release({ tickets: [row(206), row(207, over), row(209)], ...more });

const ticket = (id: string, title: string, over: Partial<Ticket> = {}) =>
  ({
    id,
    title,
    projectId: 'kan',
    type: 'task',
    status: 'in-progress',
    priority: 'medium',
    description: '',
    acceptanceCriteria: [],
    assignee: null,
    createdAt: new Date(2026, 11, 24, 9, 12).toISOString(),
    ...over,
  }) as unknown as Ticket;

const ALL = [
  ticket('KAN-200', 'Filters that stay', { type: 'release' }),
  ticket('KAN-212', 'Two filters with the same name', { createdAt: '2026-12-20T00:00:00Z' }),
  ticket('KAN-214', 'A filter for tickets without a person', { createdAt: '2026-12-21T00:00:00Z' }),
  ticket('KAN-215', 'Send a filter as a picture', { createdAt: '2026-12-22T00:00:00Z' }),
  ticket('KAN-216', 'The big filters', { type: 'story' }),
  ticket('KAN-217', 'An old one', { status: 'done' }),
];

const board: { release: Release; others: OpenRelease[]; questions: Question[]; down: boolean } = {
  release: release(),
  questions: [],
  others: [],
  down: false,
};
let client: QueryClient;
const opened = vi.fn();
const openTeams = vi.fn();
const openAiTab = vi.fn();
const onClose = vi.fn();
const onOpenAsTicket = vi.fn();

const refuse = (status: number, detail: string) => ({ isAxiosError: true, response: { status, data: { detail } } });
/** The server takes the next request and answers with this release. */
const answers = (next: Release) => async () => {
  board.release = next;
  return { data: next };
};

const HEAD = ALL[0];
function show(now: Release, head: Ticket = HEAD) {
  board.release = now;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AiBoardContext.Provider
        value={{
          projectId: 'kan',
          members: new Map(),
          runsByTicket: new Map(),
          settings: null,
          openAiPage: openTeams,
          openAiTab,
        }}
      >
        <ToastProvider>
          <ReleasePage
            ticket={head}
            allTickets={ALL}
            onClose={onClose}
            onOpenTicket={opened}
            onOpenAsTicket={onOpenAsTicket}
          />
        </ToastProvider>
      </AiBoardContext.Provider>
    </QueryClientProvider>,
  );
}

const words = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');
const shows = (...texts: (string | RegExp)[]) =>
  waitFor(() => {
    for (const text of texts) expect(words()).toMatch(typeof text === 'string' ? literal(text) : text);
  });
const literal = (text: string) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const button = (name: string | RegExp, root: HTMLElement = document.body) =>
  within(root).getByRole('button', { name }) as HTMLButtonElement;
const isOff = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true';
const rowOf = (key: string) => document.querySelector<HTMLElement>(`[data-row="${key}"]`)!;
const buttonsOf = (key: string) =>
  within(rowOf(key))
    .queryAllByRole('button')
    .map((b) => b.textContent || b.getAttribute('aria-label'));
/** A click as a browser does it: the button gets the focus first. */
function press(el: HTMLElement) {
  el.focus();
  fireEvent.click(el);
}
const dialog = (name: string | RegExp) => screen.getByRole('dialog', { name });
const focused = () => document.activeElement as HTMLElement;
/** The board says that the release has changed. */
function news(next: Release) {
  board.release = next;
  act(() => {
    applyAiEvent(client, JSON.stringify({ type: 'release', key: 'KAN-200' }));
  });
}

beforeEach(() => {
  board.others = [
    { key: 'KAN-200', version: '5.12', state: 'running', tickets: ['KAN-207'], planned: false },
    { key: 'KAN-300', version: '5.13', state: 'running', tickets: ['KAN-215'], planned: false },
  ];
  board.questions = [];
  board.down = false;
  http.get.mockImplementation(async (url: string) => {
    if (board.down) throw new Error('down');
    if (url === '/releases/KAN-200') return { data: board.release };
    if (url === '/releases/KAN-200/before-go') return { data: beforeGo() };
    if (url === '/projects/kan/questions') return { data: board.questions };
    if (url === '/releases') return { data: board.others };
    return { data: url.includes('members') ? [] : { id: 'kan', name: 'Kanban' } };
  });
  http.post.mockResolvedValue({ data: board.release });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
  onlineManager.setOnline(true);
});

describe('release.head', () => {
  it('draft: what it holds, and Approve', async () => {
    show(draft());
    await shows('Filters that stay', 'KAN-200 · Release 5.12, branch release/5.12', 'Draft', '11 tickets', 'Waiting');
    expect(button('Approve').className).toContain('rl-btn-primary');
    expect(button('Add ticket')).toBeTruthy();
    expect(button('Close')).toBeTruthy();
  });

  it('running', async () => {
    show(release());
    await shows('Running', '7 of 11 in, 3 at work, 1 set aside', 'At work, try 1 of 3', 'At work, try 2 of 3');
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Go on' })).toBeNull();
  });

  it('paused: Go on takes the place of Approve and the chip goes back to running', async () => {
    show(paused({}));
    await shows(
      'Paused by you. The tickets at work end their run; nothing joins and nothing new starts until you go on.',
      'The other two can be used when the release goes on.',
    );
    expect(isOff(await screen.findByRole('button', { name: 'Try once more' }))).toBe(true);
    expect(button('Accept anyway').title).toBe('The release is paused');
    expect(isOff(button('Leave it for later'))).toBe(false);
    http.post.mockImplementation(answers(release()));
    const go = button('Go on');
    go.focus();
    fireEvent.click(go);
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/go-on'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Go on' })).toBeNull());
    expect(focused()).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('paused by somebody else names the person', async () => {
    show(paused({ by: 'Ha Nguyen' }));
    await shows('Paused by Ha Nguyen.', 'nothing new starts until you go on.');
  });

  it('go on fails: says so and tries again', async () => {
    http.post.mockRejectedValue(new Error('down'));
    show(paused({}));
    await shows('Paused');
    fireEvent.click(button('Go on'));
    await shows("Couldn't go on. Nothing was changed.");
    expect(focused()).toBe(button('Try again'));
    http.post.mockImplementation(answers(release()));
    fireEvent.click(button('Try again'));
    await shows('Running');
  });

  it('ready', async () => {
    show(release({ state: 'ready', tickets: DONE() }));
    await shows('Ready', '10 of 11 in, 1 moved out');
    expect(button('Add ticket')).toBeTruthy();
  });

  it('ready while the last pass goes on: the chip does not say Ready', async () => {
    show(release({ state: 'ready', tickets: DONE(), looking: true }));
    await shows('Last look', '10 of 11 in, 1 moved out');
    expect(words()).not.toContain('Ready');
  });

  it('handed_over: the pull request is a link', async () => {
    show(release({ state: 'handed_over', tickets: DONE(), prNumber: 812, prUrl: 'https://example.org/pull/812' }));
    await shows('Handed over');
    const link = screen.getByRole('link', { name: 'Pull request #812' });
    expect(link.getAttribute('href')).toBe('https://example.org/pull/812');
  });

  it('released: nothing can be pressed any more', async () => {
    show(release({ state: 'released', tickets: DONE() }));
    await shows('Released', 'Moved out');
    expect(screen.queryByRole('button', { name: 'Add ticket' })).toBeNull();
    expect(buttonsOf('KAN-211')).toEqual(['Say when a filter hides a new ticket']);
  });

  it('closed: the branch is still there, and what is not in it says so', async () => {
    show(release({ state: 'closed', pauseReason: { code: 'closed', by: 'user', text: '' } }));
    await shows('Closed by you. The branch release/5.12 is still there.', '7 of 11 in, 4 not in it', 'Not in it');
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    cleanup();
    show(draft({ state: 'closed', approvedAt: null, pauseReason: { code: 'closed', by: 'user', text: '' } }));
    await shows('Closed by you.');
    expect(words()).not.toContain('is still there');
  });
});

it('waiting: says what holds its run in the queue', async () => {
  show(one({ state: 'waiting', attempts: 0, queuedWhy: 'Waiting for a free slot on the account (2 of 2 in use)' }));
  await shows('Waiting for a free slot on the account (2 of 2 in use).');
});

/** KAN-209 at work, two that wait for the one that is set aside, as the board of A8 draws it. */
const DRIVE = (over: Partial<ReleaseTicket> = {}) =>
  eleven(
    {
      207: { state: 'waiting', attempts: 0, waitsFor: ['KAN-211'] },
      208: { state: 'waiting', attempts: 0, waitsFor: ['KAN-211'] },
      209: { state: 'at_work', ...over },
      211: ASIDE,
    },
    {},
  );
const drive = (over: Partial<Release> = {}, at: Partial<ReleaseTicket> = {}) =>
  release({ tickets: DRIVE(at), ...over });
const GOES_ON = 'KAN-209 is at work. KAN-207 and KAN-208 wait for KAN-211.';
/** A time of this computer: `days` from today. */
const clockAt = (days: number, hour: number, minute = 0) => {
  const at = new Date();
  at.setDate(at.getDate() + days);
  at.setHours(hour, minute, 0, 0);
  return at;
};
const five = { window: 'five_hour' as const, used: 78, keep: 25, until: clockAt(0, 23, 59).toISOString() };
/** The buttons at the top, with why each is off. */
const headButtons = () =>
  [...document.querySelectorAll<HTMLButtonElement>('.rl-head-acts button')].map(
    (b) => `${b.textContent}${isOff(b) ? `: ${b.title}` : ''}`,
  );
/** An answer that comes when the test says so. */
function later<T>() {
  let done: (value: T) => void = () => undefined;
  let fail: (error: unknown) => void = () => undefined;
  const wait = new Promise<T>((resolve, reject) => {
    done = resolve;
    fail = reject;
  });
  return { wait, done, fail };
}

describe('drive.release', () => {
  it('running: four buttons, and what goes on', async () => {
    show(drive());
    await shows('7 of 11 in, 1 at work, 2 waiting, 1 set aside', GOES_ON);
    expect(headButtons()).toEqual(['Pause', 'Stop', 'Add ticket', 'Close']);
    expect(rowOf('KAN-207').textContent).toContain('Waits for KAN-211.');
  });

  it('pausing, paused, going_on: Pause turns, Stop says why it is off, and Go on takes their place', async () => {
    const answer = later<{ data: Release }>();
    show(drive());
    await shows(GOES_ON);
    http.post.mockReturnValue(answer.wait);
    press(button('Pause'));
    await waitFor(() => expect(button('Pause').getAttribute('aria-busy')).toBe('true'));
    expect(headButtons()[1]).toBe('Stop: The release is being paused');
    expect(focused()).toBe(button('Pause'));
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/pause');
    board.release = paused({}, { tickets: DRIVE() });
    await act(async () => answer.done({ data: board.release }));
    await shows('Paused by you. The tickets at work end their run; nothing joins and nothing new starts');
    expect(headButtons()).toEqual(['Go on', 'Add ticket', 'Close']);
    expect(words()).not.toContain('is at work.');
  });

  it('failed: Pause did not reach the board, and Try again has the focus', async () => {
    http.post.mockRejectedValue(new Error('down'));
    show(drive());
    await shows(GOES_ON);
    press(button('Pause'));
    await shows("Couldn't pause. Nothing was changed.", GOES_ON);
    expect(focused()).toBe(button('Try again'));
    http.post.mockImplementation(answers(paused({}, { tickets: DRIVE() })));
    fireEvent.click(button('Try again'));
    await shows('Paused by you.');
  });

  it('stop_ask, stopping, stopped: it asks first and says how many runs are cancelled', async () => {
    const answer = later<{ data: Release }>();
    show(drive());
    await shows(GOES_ON);
    press(button('Stop'));
    const window = dialog('Stop release 5.12?');
    expect(window.textContent).toContain(
      '1 run is at work: it is cancelled. Nothing is set aside, and the release is paused.',
    );
    expect(focused()).toBe(button('Keep going'));
    fireEvent.keyDown(focused(), { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Stop release 5.12?' })).toBeNull();
    expect(http.post).not.toHaveBeenCalled();
    press(button('Stop'));
    http.post.mockReturnValue(answer.wait);
    press(button('Stop the run'));
    await waitFor(() => expect(button('Stop').getAttribute('aria-busy')).toBe('true'));
    expect(headButtons()[0]).toBe('Pause: The run is being stopped');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/pause', { stop: true });
    const rest = DRIVE({ state: 'waiting', working: false });
    board.release = paused({ code: 'stopped' }, { tickets: rest });
    await act(async () => answer.done({ data: board.release }));
    await shows('Stopped by you. Its tickets wait and go on in the same conversation.', '3 waiting, 1 set aside');
  });

  it('stop_ask with two runs, and with none', async () => {
    const two = DRIVE();
    two[6] = { ...two[6], state: 'at_work', working: true, waitsFor: [] };
    show(drive({ tickets: two }));
    await shows('KAN-207 and KAN-209 are at work.');
    press(button('Stop'));
    await shows('2 runs are at work: they are cancelled.');
    cleanup();
    show(drive({}, { state: 'checking', working: false }));
    await shows('Checking');
    press(button('Stop'));
    await shows('No run is at work. Nothing is set aside, and the release is paused.');
  });

  it('stop_failed: the run is still at work', async () => {
    http.post.mockRejectedValue(new Error('down'));
    show(drive());
    await shows(GOES_ON);
    press(button('Stop'));
    press(button('Stop the run'));
    await shows("Couldn't stop. The run is still at work.");
    await waitFor(() => expect(focused()).toBe(button('Try again')));
  });

  it('waiting: says how many answers it needs and leads to them', async () => {
    const asks = DRIVE({ waits: 'answer' });
    show(drive({ tickets: asks, questions: 2 }));
    await shows('Nothing else can start until you answer 2 questions.', 'Waits for your answer');
    const line = document.querySelector<HTMLElement>('.rl-body > .rl-line')!;
    const needsYou = vi.fn();
    window.addEventListener(OPEN_NEEDS_YOU_EVENT, needsYou, { once: true });
    fireEvent.click(button('Answer', line));
    expect(needsYou).toHaveBeenCalled();
    news(drive({ tickets: asks, questions: 1 }));
    await shows('until you answer 1 question.');
    // something still goes on: the question is no reason to stand still
    news(drive({ questions: 1 }));
    await shows(GOES_ON);
    expect(words()).not.toContain('Nothing else can start');
  });

  it('usage: rests until the hour, with what is kept, and leads to the setting', async () => {
    const settings = vi.fn();
    window.addEventListener(OPEN_SETTINGS_EVENT, (e) => settings((e as CustomEvent).detail), { once: true });
    show(drive({ rest: five }, { state: 'waiting', working: false }));
    await shows('78% of the 5 hours is used. You keep 25%, so no new ticket starts above 75%.', 'Rests until 23:59');
    fireEvent.click(button('Change what you keep'));
    expect(settings).toHaveBeenCalledWith({ page: 'ai', setting: 'ai-alone' });
  });

  it('week: names the day', async () => {
    const until = clockAt(3, 9);
    const day = until.toLocaleDateString('en-US', { weekday: 'long' });
    const week = { window: 'seven_day' as const, used: 93, keep: 10, until: until.toISOString() };
    show(drive({ rest: week }, { state: 'waiting', working: false }));
    await shows(
      '93% of the week is used. You keep 10%, so no new ticket starts above 90%.',
      `Rests until ${day}, 9:00`,
    );
  });

  it('usage_finishing: the ticket at work goes to its end', async () => {
    show(drive({ rest: five }));
    await shows('78% of the 5 hours is used. KAN-209 finishes; no new ticket starts until 23:59.', GOES_ON);
    expect(words()).not.toContain('Rests until');
  });

  it('limit_hit: when it goes on, and that it is no try', async () => {
    show(drive({}, { waits: 'limit', working: false, resumeAt: clockAt(0, 23, 58).toISOString() }));
    await shows(
      'The usage limit is reached. It goes on by itself shortly after 23:58.',
      'KAN-209 keeps its place. This does not count as a try.',
    );
  });

  it('limit_hit in the morning: the hour as the other line about the usage says it', async () => {
    show(drive({}, { waits: 'limit', working: false, resumeAt: clockAt(0, 5, 7).toISOString() }));
    await shows('shortly after 5:07.');
  });

  it('a ticket that cannot join is the reason why nothing goes on', async () => {
    const reason = { code: 'refused' as const, by: '', text: 'The branch ai/kan-209 is gone. Bring it back.' };
    show(drive({}, { state: 'checking', working: false, reason }));
    await shows('KAN-209 cannot join yet: The branch ai/kan-209 is gone. Bring it back.');
  });

  it('the AI service is away: the row says that it goes on by itself', async () => {
    show(drive({}, { working: false, queuedWhy: 'The AI service did not answer. It is tried again.' }));
    await shows('The AI service did not answer. It is tried again.');
    expect(words()).not.toContain('KAN-209 is at work.');
  });

  it('no_reading: the team goes on', async () => {
    show(drive({ noReading: true }));
    await shows('No reading of your Claude usage. The team goes on.', GOES_ON);
  });

  it('all_in', async () => {
    show(release({ state: 'ready', tickets: DONE() }));
    await shows('10 of 11 in, 1 moved out', 'Every ticket is in.');
    expect(headButtons()).toEqual(['Add ticket', 'Close']);
  });

  it('team_gone_failed: it says so and still leads to the teams', async () => {
    const text = 'The Frontend team is not there any more. Give its tickets to another team, then go on.';
    const still = "Couldn't go on: the Frontend team is still not there. Nothing was changed.";
    http.post.mockRejectedValue(refuse(409, still));
    show(paused({ code: 'team', by: '', text }));
    await shows(text);
    fireEvent.click(button('Go on'));
    await shows(still);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(button('Open the teams'));
    expect(openTeams).toHaveBeenCalled();
  });

  it('team_unwell: signed out leads to the accounts, any other trouble to the teams', async () => {
    const text = 'The Frontend team is signed out. Sign in, then go on.';
    show(paused({ code: 'team_unwell', by: '', text }));
    await shows(text);
    fireEvent.click(button('Sign in'));
    expect(openAiTab).toHaveBeenCalledWith('accounts');
    cleanup();
    show(paused({ code: 'no_team', by: '', text: 'KAN-207 has no AI team. Give it to one, then go on.' }));
    await shows('KAN-207 has no AI team.');
    expect(button('Open the teams')).toBeTruthy();
  });

  it('offline: the buttons say why they are off, and what the board last said stays', async () => {
    show(drive());
    await shows(GOES_ON);
    act(() => onlineManager.setOnline(false));
    act(() => void window.dispatchEvent(new Event('offline')));
    board.down = true;
    await act(() => client.invalidateQueries());
    await shows(/Not connected\. This is what the board last said, at \d\d:\d\d\./, GOES_ON);
    expect(headButtons().every((b) => b.includes(': Not connected.'))).toBe(true);
  });

  it('no_right: no buttons, the state stays', async () => {
    show(drive({ canChange: false }));
    await shows('You can read this project, not change it.', GOES_ON);
    expect(headButtons()).toEqual([]);
  });

  it('a run in the queue says why it does not start, and its clock stands', async () => {
    show(drive({}, { queuedWhy: 'Waits for a free place: 2 of 2 runs are at work' }));
    await shows('Waits for a free place: 2 of 2 runs are at work.');
    expect(rowOf('KAN-209').querySelector('.ck-spin')).toBeNull();
    expect(words()).not.toContain('KAN-209 is at work.');
  });

  it('set aside because it said nothing new', async () => {
    const quiet = { ...ASIDE, reason: why('no_note'), missing: ['Criterion 2 has no fresh result'] };
    show(one(quiet));
    await shows(
      'It did not say what it does differently, so it is set aside. This is still missing:',
      'Criterion 2 has no fresh result',
    );
  });
});

describe('release.paused', () => {
  it('goal: approve it again, not Go on', async () => {
    show(paused({ code: 'goal', by: '' }));
    await shows('The goal changed. Read it and approve it again to go on.');
    expect(screen.queryByRole('button', { name: 'Go on' })).toBeNull();
    http.post.mockImplementation(answers(release()));
    fireEvent.click(button('Approve'));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/approve', {}));
  });

  it('team: leads to the teams', async () => {
    const text = 'The Frontend team is not there any more. Give its tickets to another team, then go on.';
    show(paused({ code: 'team', by: '', text }));
    await shows(text);
    fireEvent.click(button('Open the teams'));
    expect(openTeams).toHaveBeenCalled();
  });

  it('could_not_run: leads to the commands', async () => {
    const text = 'Lint could not run: the command “npm run lint” does not exist. This does not count as a try.';
    const settings = vi.fn();
    window.addEventListener(OPEN_SETTINGS_EVENT, (e) => settings((e as CustomEvent).detail), { once: true });
    show(paused({ code: 'could_not_run', by: '', text }));
    await shows(text);
    fireEvent.click(button('Open the commands'));
    expect(settings).toHaveBeenCalledWith({ page: 'ai', setting: 'ai-repos' });
  });

  it('branch: says what the branch lost and how to bring it back', async () => {
    const text = 'The branch release/5.12 is gone. Bring it back with git branch release/5.12 1a2b3c4, then go on.';
    show(paused({ code: 'branch', by: '', text }));
    await shows(text);
    expect(button('Go on')).toBeTruthy();
  });

  it('stopped', async () => {
    const rows = RUN().map((t) => (t.state === 'at_work' ? { ...t, state: 'waiting' as const, working: false } : t));
    show(paused({ code: 'stopped' }, { tickets: rows }));
    await shows('Stopped by you. Its tickets wait and go on in the same conversation.', '3 waiting, 1 set aside');
  });

  it('nothing_left: Go on is off until there is a ticket', async () => {
    show(paused({ code: 'nothing_left', by: '' }, { tickets: eleven({}, { state: 'moved_out' }) }));
    await shows('Nothing is left in this release. Add a ticket, or close it.', '11 moved out');
    expect(isOff(button('Go on'))).toBe(true);
    expect(button('Go on').title).toBe('Add a ticket first');
  });
});

describe('release.blocked', () => {
  it('no_folder: Approve is off and the note switches a folder per ticket on', async () => {
    http.patch.mockResolvedValue({ data: {} });
    show(draft({ blocked: { code: 'no_folder', text: 'Turn on a folder per ticket first' } }));
    await shows('Turn on a folder per ticket first');
    expect(isOff(button('Approve'))).toBe(true);
    board.release = draft();
    fireEvent.click(button('Turn it on'));
    await waitFor(() => expect(isOff(button('Approve'))).toBe(false));
    expect(http.patch).toHaveBeenCalledWith('/projects/kan/ai/settings', { ops: { worktrees: { on: true } } });
  });

  it('no_folder: a switch that is refused says why', async () => {
    http.patch.mockRejectedValue(refuse(403, 'Only an admin changes that.'));
    show(draft({ blocked: { code: 'no_folder', text: 'Turn on a folder per ticket first' } }));
    await shows('Turn on a folder per ticket first');
    fireEvent.click(button('Turn it on'));
    await shows('Only an admin changes that.');
  });

  it('no_repository: it can be planned, not approved', async () => {
    const text = 'The folder of this project is no git repository. You can plan the release, not approve it.';
    show(draft({ blocked: { code: 'no_repository', text } }));
    await shows(text);
    expect(isOff(button('Approve'))).toBe(true);
    expect(isOff(button('Add ticket'))).toBe(false);
  });

  it('branch_exists: the words of the server, and no Try again', async () => {
    const text = 'The branch release/5.12 exists and is not of this release. Nothing was changed.';
    http.post.mockRejectedValue(refuse(409, text));
    show(draft());
    await shows('Draft');
    fireEvent.click(button('Approve'));
    await shows(text);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('failed: Try again has the focus and approves once more', async () => {
    http.post.mockRejectedValue(new Error('down'));
    show(draft());
    await shows('Draft');
    fireEvent.click(button('Approve'));
    await shows("Couldn't approve. Nothing was changed.");
    expect(focused()).toBe(button('Try again'));
    http.post.mockImplementation(answers(release()));
    fireEvent.click(button('Try again'));
    await shows('Running');
    expect(words()).not.toContain("Couldn't approve");
  });
});

describe('release.ticket and release.row', () => {
  it('waiting, hover, pressed, focus: the title is a button that opens the ticket', async () => {
    show(one({ state: 'waiting', attempts: 0 }));
    await shows('Waiting');
    const title = button('A link opens the same filters');
    title.focus();
    expect(focused()).toBe(title);
    fireEvent.click(title);
    expect(opened).toHaveBeenCalledWith('KAN-207');
  });

  it('at_work: the clock of the chip turns only while a run is at it', async () => {
    show(one({ state: 'at_work' }));
    await shows('At work, try 1 of 3');
    expect(rowOf('KAN-207').querySelector('.ck-spin')).toBeTruthy();
    news(one({ state: 'at_work', working: false }));
    await shows('Waits for its turn.');
    expect(rowOf('KAN-207').querySelector('.ck-spin')).toBeNull();
  });

  it('checking', async () => {
    show(one({ state: 'checking' }));
    await shows('Checking');
    expect(rowOf('KAN-207').querySelector('.ck-spin')).toBeTruthy();
  });

  it('in: nothing to do with it', async () => {
    show(one({}));
    await shows('In');
    expect(buttonsOf('KAN-207')).toEqual(['A link opens the same filters']);
  });

  it('set_aside: what is still missing and the three ways out', async () => {
    show(one({ state: 'set_aside', attempts: 3, reason: why('missing'), missing: MISSING }));
    await shows(
      'Set aside, needs you',
      'Three tries did not do it. This is still missing:',
      ...MISSING,
      'Leave it for later moves it out of 5.12. Its branch stays.',
    );
    await waitFor(() =>
      expect(buttonsOf('KAN-207').slice(1)).toEqual(['Try once more', 'Leave it for later', 'Accept anyway']),
    );
  });

  const asks = (over: Partial<Question> = {}) =>
    question({
      ticketId: 'KAN-207',
      runId: null,
      asker: { kind: 'board' },
      action: { kind: 'release_ticket', release: 'KAN-200' },
      text: 'Three tries did not do it.',
      options: [
        option('leave', 'Leave it for later', { suggested: true }),
        option('again', 'Try once more'),
        option('accept', 'Accept anyway', { needsReason: true }),
      ],
      ...over,
    });

  it("set_aside: the board's question is answered in the row, and can be taken back", async () => {
    board.questions = [asks({ id: 'old', state: 'answered', askedAt: '2026-11-04T10:00:00Z' }), asks()];
    show(one({ state: 'set_aside', attempts: 3, reason: why('missing'), missing: MISSING }));
    await shows('Three tries did not do it. This is still missing:', 'Leave it for later');
    http.post.mockImplementation(async () => {
      const row = answering({ ...asks(), answer: { key: 'leave', label: 'Leave it for later' } });
      board.questions = [row];
      return { data: row };
    });
    press(within(rowOf('KAN-207')).getByText('Leave it for later'));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/questions/q1/answer', { key: 'leave' }));
    await waitFor(() => expect(within(rowOf('KAN-207')).getByRole('button', { name: /Undo/ })).toBeTruthy());
    http.post.mockImplementation(async () => ({ data: asks() }));
    press(within(rowOf('KAN-207')).getByRole('button', { name: /Undo/ }));
    await waitFor(() => expect(http.post).toHaveBeenLastCalledWith('/questions/q1/undo'));
  });

  it('set_aside: an answer the board has carried out leaves the direct buttons', async () => {
    const action = { kind: 'release_ticket', release: 'KAN-200', result: 'It got one more try.' } as const;
    board.questions = [asks({ state: 'answered', action })];
    show(one({ state: 'set_aside', attempts: 4, reason: why('missing'), missing: MISSING }));
    await waitFor(() => expect(buttonsOf('KAN-207')).toContain('Try once more'));
  });

  it('moved_out: an answer that went on by itself is changed in the row, and that can be taken back too', async () => {
    const action = { kind: 'release_ticket', release: 'KAN-200', result: 'It moved out of 5.12.' } as const;
    const left = { state: 'defaulted', action, answer: { key: 'leave', label: 'Leave it for later' } } as const;
    board.questions = [asks(left)];
    show(one({ state: 'moved_out' }));
    await shows('Moved out');
    const row = () => within(rowOf('KAN-207'));
    fireEvent.click(await row().findByRole('button', { name: 'Change' }));
    http.post.mockImplementation(async () => {
      const sent = answering({ ...asks(left), state: 'answering', answer: { key: 'again', label: 'Try once more' } });
      board.questions = [sent];
      return { data: sent };
    });
    press(row().getByText('Try once more'));
    expect(await row().findByRole('button', { name: /Undo/ })).toBeTruthy();
    // nothing beside it starts the ticket a second time
    expect(row().queryByRole('button', { name: 'Try once more' })).toBeNull();
  });

  it('moved_out: can be tried once more', async () => {
    show(one({ state: 'moved_out' }));
    await shows('Moved out');
    http.post.mockImplementation(answers(one({ state: 'waiting' })));
    press(await screen.findByRole('button', { name: 'Try once more' }));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/tickets', { key: 'KAN-207' }));
    await shows('Waiting');
    // the button is gone: the focus stays with the ticket
    expect(focused().textContent).toBe('A link opens the same filters');
  });

  it('menu: Move out says what it does; Esc closes it and the focus goes back', async () => {
    show(one({ state: 'waiting' }));
    await shows('Waiting');
    const more = button('More for KAN-207');
    fireEvent.click(more);
    const item = screen.getByRole('menuitem', { name: /Move out/ });
    expect(item.textContent).toContain('It stays on the board, its branch stays.');
    expect(focused()).toBe(item);
    fireEvent.keyDown(item, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(focused()).toBe(more);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(more);
    http.post.mockImplementation(answers(one({ state: 'moved_out' })));
    fireEvent.click(screen.getByRole('menuitem', { name: /Move out/ }));
    await shows('Moved out');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/tickets/KAN-207/move-out');
  });

  it('menu_checking: Accept anyway comes first, and the arrow keys walk through', async () => {
    show(one({ state: 'checking' }));
    await shows('Checking');
    fireEvent.click(button('More for KAN-207'));
    const [accept, out] = screen.getAllByRole('menuitem');
    expect(accept.textContent).toBe('Accept anyway');
    fireEvent.keyDown(accept, { key: 'ArrowDown' });
    expect(focused()).toBe(out);
    fireEvent.click(accept);
    expect(dialog('Accept KAN-207 anyway?')).toBeTruthy();
  });

  it('refused: Move out is off while a run is on it', async () => {
    show(one({ state: 'at_work' }));
    await shows('At work');
    fireEvent.click(button('More for KAN-207'));
    const item = screen.getByRole('menuitem', { name: /Move out/ });
    expect(item.textContent).toContain('Stop the run first');
    expect(isOff(item)).toBe(true);
    fireEvent.click(item);
    expect(http.post).not.toHaveBeenCalled();
  });

  it('action_failed: the row stays as it was, with Try again focused', async () => {
    http.post.mockRejectedValue(new Error('down'));
    show(one({ state: 'waiting' }));
    await shows('Waiting');
    fireEvent.click(button('More for KAN-207'));
    fireEvent.click(screen.getByRole('menuitem', { name: /Move out/ }));
    await shows("Couldn't move it out. Nothing was changed.");
    expect(focused()).toBe(button('Try again'));
    fireEvent.click(button('Try again'));
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(2));
  });

  it('action_failed: a refusal says it in the words of the server', async () => {
    http.post.mockRejectedValue(refuse(409, 'Stop the run first'));
    show(one({ state: 'waiting' }));
    await shows('Waiting');
    fireEvent.click(button('More for KAN-207'));
    fireEvent.click(screen.getByRole('menuitem', { name: /Move out/ }));
    await shows('Stop the run first');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('asks: Answer opens the ticket', async () => {
    show(one({ state: 'at_work', waits: 'answer' }));
    await shows('Waits for your answer');
    fireEvent.click(button('Answer'));
    expect(opened).toHaveBeenCalledWith('KAN-207');
  });

  it('limit: says when it goes on', async () => {
    const now = new Date();
    const until = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 16, 0).toISOString();
    show(one({ state: 'at_work', waits: 'limit', limitUntil: until }));
    await shows('The usage limit is reached. It goes on by itself shortly after 16:00.');
  });

  it('again: a new run is at it after one that failed', async () => {
    show(one({ state: 'at_work', attempts: 2, reason: why('run_failed') }));
    await shows('At work, try 2 of 3', 'The run failed. A new one is at it.');
  });

  it('missing: the list it was sent back with', async () => {
    show(one({ state: 'at_work', attempts: 2, reason: why('missing'), missing: MISSING }));
    await shows('Sent back with this list:', ...MISSING);
  });

  it('conflict: the files both branches change', async () => {
    show(one({ state: 'at_work', attempts: 2, reason: why('conflict'), files: FILES }));
    await shows(
      `Its team has to bring the two together first. Both branches change these files: ${FILES[0]}, ${FILES[1]}`,
    );
  });

  it('waits: a check of a paused release', async () => {
    show(one({ state: 'checking' }, { state: 'paused', pauseReason: { code: 'paused', by: 'user', text: '' } }));
    await shows('Waits until the release goes on.');
    expect(rowOf('KAN-207').querySelector('.ck-spin')).toBeNull();
  });

  it('stopped', async () => {
    show(one({ state: 'set_aside', reason: why('stopped', '', 'user') }));
    await shows('Stopped by you');
    await waitFor(() => expect(buttonsOf('KAN-207')).toContain('Try once more'));
  });

  it('once_more: the row says that this is one more try', async () => {
    show(one({ state: 'set_aside', attempts: 3, reason: why('missing'), missing: MISSING }));
    await shows('Set aside, needs you');
    http.post.mockImplementation(answers(one({ state: 'at_work', attempts: 4 })));
    press(await screen.findByRole('button', { name: 'Try once more' }));
    await shows('At work, one more try');
    expect(focused().textContent).toBe('A link opens the same filters');
  });

  it('joining: takes minutes, and the page can be closed', async () => {
    show(one({ state: 'checking', accepted: { by: 'user', text: 'Good.' }, joining: true }));
    await shows('Joining, you accepted it', 'This can take some minutes. You can close the page.');
  });

  it('joining_paused', async () => {
    const pausedRelease = { state: 'paused' as const, pauseReason: { code: 'paused' as const, by: 'user', text: '' } };
    show(one({ state: 'checking', accepted: { by: 'user', text: 'Good.' } }, pausedRelease));
    await shows('You accepted it', 'It joins when the release goes on.');
  });

  it('accept_conflict: it was accepted and cannot join', async () => {
    show(one({ state: 'set_aside', reason: why('accept_conflict', '', 'user'), files: [FILES[0]] }));
    await shows(`You accepted it, but it cannot join: both branches change ${FILES[0]}. The release was not changed.`);
    await waitFor(() => expect(buttonsOf('KAN-207').slice(1)).toEqual(['Try once more', 'Leave it for later']));
  });

  it('accepted: who took it, and why', async () => {
    show(one({ reason: why('accepted', 'The third old link is from 2023, nobody uses it.', 'user') }));
    await shows('In, you accepted it', '“The third old link is from 2023, nobody uses it.”');
  });

  it('deleted: its code stays', async () => {
    show(one({ deleted: true, title: '' }));
    await shows('Deleted. Its code is in the release.');
  });
});

describe('release.list', () => {
  it('empty: Approve waits for a ticket', async () => {
    show(draft({ tickets: [], blocked: { code: 'no_tickets', text: 'Add a ticket first' } }));
    await shows('No tickets yet. Add the ones that belong together.', 'No tickets');
    expect(button('Approve').title).toBe('Add a ticket first');
  });

  it('approving: Approve keeps the focus and the others are off meanwhile', async () => {
    let answer: (v: unknown) => void = () => undefined;
    http.post.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    show(draft());
    await shows('Draft');
    const approve = button('Approve');
    approve.focus();
    fireEvent.click(approve);
    await waitFor(() => expect(approve.getAttribute('aria-busy')).toBe('true'));
    fireEvent.click(approve);
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(focused()).toBe(approve);
    expect(button('Add ticket').title).toBe('The release is being approved');
    board.release = release();
    await act(async () => answer({ data: board.release }));
    await shows('Running');
  });

  it('loading: the title is there, the rest is grey', () => {
    http.get.mockImplementation(() => new Promise(() => undefined));
    show(release());
    expect(words()).toContain('Filters that stay');
    expect(document.querySelector('[aria-busy="true"]')?.textContent).toContain('Loading');
  });

  it('load_failed: Try again has the focus and loads', async () => {
    board.down = true;
    show(release());
    await shows("Couldn't load the release.");
    expect(focused()).toBe(button('Try again'));
    board.down = false;
    fireEvent.click(button('Try again'));
    await shows('7 of 11 in');
  });

  it('long and vietnamese: every word is there', async () => {
    const title = 'saveTheFilterOfThePersonForEachProjectAndForEachBoardWithoutAskingAgain';
    const rows = [row(207, { title: 'Liên kết mở đúng những bộ lọc đã chọn' }), row(208, { ...ASIDE, title })];
    show(release({ title: 'Bộ lọc được giữ lại', tickets: rows }));
    await shows('Bộ lọc được giữ lại', '1 of 2 in, 1 set aside', 'Liên kết mở đúng những bộ lọc đã chọn', title);
  });

  it('many', async () => {
    const rows = [...RUN(), ...Array.from({ length: 29 }, (_, i) => row(212 + i, { state: 'waiting' }))];
    show(release({ tickets: rows }));
    await shows('7 of 40 in, 3 at work, 29 waiting, 1 set aside');
    expect(document.querySelectorAll('[data-row]')).toHaveLength(40);
  });

  it('offline: what was known stays, and nothing can be pressed', async () => {
    show(release());
    await shows('Running');
    act(() => void window.dispatchEvent(new Event('offline')));
    await shows(/Not connected\. This is what the board last said, at \d\d:\d\d\./);
    expect(isOff(button('Add ticket'))).toBe(true);
    expect(button('Close').title).toBe('Not connected. Try again when the board answers.');
    expect(buttonsOf('KAN-211')).toEqual(['Say when a filter hides a new ticket']);
  });

  it('offline: a server that does not answer any more counts as well', async () => {
    show(release());
    await shows('Running');
    board.down = true;
    act(() => void client.invalidateQueries());
    await shows('Not connected. This is what the board last said');
  });

  it('changed: what somebody else moved says so for a moment', async () => {
    show(release());
    await shows('Set aside, needs you');
    news(release({ tickets: RUN().map((t) => (t.key === 'KAN-211' ? { ...t, state: 'moved_out' } : t)) }));
    await shows('Changed just now', '7 of 11 in, 3 at work, 1 moved out');
  });

  it('added: the new row has the focus, and what was not there is marked', async () => {
    show(release());
    await shows('Running');
    http.post.mockImplementation(answers(release({ tickets: [...RUN(), row(212, { state: 'waiting' })] })));
    fireEvent.click(button('Add ticket'));
    fireEvent.click(await screen.findByRole('option', { name: /KAN-212/ }));
    await shows('Added just now', '7 of 12 in, 3 at work, 1 waiting, 1 set aside');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/tickets', { key: 'KAN-212' });
    expect(screen.queryByRole('dialog', { name: /Add a ticket/ })).toBeNull();
    expect(focused().dataset.rowTitle).toBe('KAN-212');
  });

  it('page: the goal, the criteria and the details around the list', async () => {
    show(
      release(),
      ticket('KAN-200', 'Filters that stay', {
        type: 'release',
        description: 'Whoever sets a filter finds it again.',
        acceptanceCriteria: [{ id: 'a', text: 'A link opens the same filters.', done: false }] as never,
      }),
    );
    await shows('Goal', 'Whoever sets a filter finds it again.', 'A link opens the same filters.', 'Tickets');
    await shows('Status', 'In progress', 'Priority', 'Medium', 'Assignee', 'Unassigned', 'Created', '24 Dec, 09:12');
    fireEvent.click(button('More'));
    fireEvent.click(screen.getByRole('menuitem', { name: /Open as ticket/ }));
    expect(onOpenAsTicket).toHaveBeenCalled();
  });

  it('page: a goal that is not written yet says so', async () => {
    show(release());
    await shows('No goal written yet.', 'None yet.');
  });

  it('no_right: one line says why there are no buttons', async () => {
    show(release({ canChange: false }));
    await shows('You can read this project, not change it.', 'Three tries did not do it.');
    expect(screen.queryByRole('button', { name: 'Add ticket' })).toBeNull();
    expect(buttonsOf('KAN-211')).toEqual(['Say when a filter hides a new ticket']);
  });
});

describe('release.ask', () => {
  it('no_checks: asks first, with the focus on Cancel; Approve anyway confirms', async () => {
    show(draft({ noChecks: true }));
    await shows('Draft');
    const approve = button('Approve');
    approve.focus();
    fireEvent.click(approve);
    const window = dialog('Approve without checks?');
    expect(window.textContent).toContain("The board checks nothing here. Only the team's own word counts.");
    expect(focused()).toBe(button('Cancel', window));
    fireEvent.click(button('Cancel', window));
    expect(screen.queryByRole('dialog', { name: /without checks/ })).toBeNull();
    expect(focused()).toBe(approve);
    expect(http.post).not.toHaveBeenCalled();
    fireEvent.click(approve);
    http.post.mockImplementation(answers(release()));
    fireEvent.click(button('Approve anyway'));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/approve', { confirm: true }));
    await shows('Running');
  });

  it('no_checks: a server that knows better than the page opens the window', async () => {
    http.post.mockRejectedValue(refuse(409, 'The board checks nothing here. Confirm that this is meant.'));
    show(draft());
    await shows('Draft');
    fireEvent.click(button('Approve'));
    await waitFor(() => expect(dialog('Approve without checks?')).toBeTruthy());
  });

  it('a ticket that is not ready: the window of the plan, and “Approve anyway” sends it', async () => {
    const unread = { ready: false, missing: [], reader: [], read: false, reading: false, fixing: false };
    const readiness = { ...unread, asks: false, answerRunId: null, answered: false, accepted: false };
    const tickets = [row(206, { state: 'waiting', attempts: 0, ready: readiness })];
    http.post.mockRejectedValueOnce(refuse(409, 'Not every ticket is ready or read: KAN-206. Look at the plan.'));
    show(draft({ tickets, noChecks: true }));
    await shows('Draft');
    fireEvent.click(button('Approve'));
    fireEvent.click(button('Approve anyway'));
    await waitFor(() => expect(dialog('Approve before the reader has read?')).toBeTruthy());
    http.post.mockImplementation(answers(release()));
    fireEvent.click(button('Approve anyway'));
    await waitFor(() =>
      expect(http.post).toHaveBeenLastCalledWith('/releases/KAN-200/approve', { confirm: true, anyway: true }),
    );
    await shows('Running');
  });

  it('a later “Approve” asks again: what an earlier window was told does not carry over', async () => {
    const readiness = { ready: false, missing: [], reader: [], read: false, reading: false, fixing: false };
    const unread = { ...readiness, asks: false, answerRunId: null, answered: false, accepted: false };
    const tickets = [row(206, { state: 'waiting', attempts: 0, ready: unread })];
    http.post.mockRejectedValueOnce(refuse(409, 'Not every ticket is ready or read: KAN-206. Look at the plan.'));
    show(draft({ tickets }));
    await shows('Draft');
    fireEvent.click(button('Approve'));
    await waitFor(() => expect(dialog('Approve before the reader has read?')).toBeTruthy());
    http.post.mockImplementation(answers(release()));
    fireEvent.click(button('Approve anyway'));
    await shows('Running');
    news(draft({ tickets }));
    await shows('Draft');
    fireEvent.click(button('Approve'));
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(3));
    expect(http.post).toHaveBeenLastCalledWith('/releases/KAN-200/approve', {});
  });

  it('close: says what stays, and Esc closes only the window', async () => {
    show(release());
    await shows('Running');
    const close = button('Close');
    close.focus();
    fireEvent.click(close);
    const window = dialog('Close release 5.12?');
    expect(window.textContent).toContain('Nothing more joins it, and it cannot be opened again.');
    expect(window.textContent).toContain('3 tickets are at work: their runs go on to their end.');
    expect(window.textContent).toContain('The branch release/5.12 and all tickets stay.');
    expect(focused()).toBe(button('Keep it'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Close release 5.12?' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(focused()).toBe(close);
  });

  it('the page counts as open over the board, and with a window over it there are two', async () => {
    show(release());
    await shows('Running');
    const releasePage = screen.getByRole('region', { name: 'Release KAN-200' });
    expect(releasePage).toBe(screen.getByTestId('release-page'));
    expect([...document.querySelectorAll(OPEN_DIALOG)]).toEqual([releasePage]);
    expect(releasePage.matches(ROLE_DIALOG)).toBe(true);
    fireEvent.click(button('Close'));
    expect(document.querySelectorAll(OPEN_DIALOG)).toHaveLength(2);
  });

  it('the copy of a window that fades away is no open window any more', async () => {
    // a browser that can move things: only there is a copy left
    Object.defineProperty(document, 'getAnimations', { configurable: true, value: () => [] });
    try {
      show(release());
      await shows('Running');
      fireEvent.click(button('Close'));
      expect(dialog('Close release 5.12?').matches(OPEN_DIALOG)).toBe(true);
      fireEvent.click(button('Keep it'));
      const copy = document.querySelector('.rl-gone');
      expect(copy?.querySelector('dialog')).toBeTruthy();
      expect(copy?.querySelector(OPEN_DIALOG)).toBeNull();
    } finally {
      Reflect.deleteProperty(document, 'getAnimations');
    }
  });

  it('close: fails and stays open with the reason, then closes', async () => {
    http.post.mockRejectedValueOnce(new Error('down'));
    show(release());
    await shows('Running');
    press(button('Close'));
    press(button('Close the release'));
    await shows("Couldn't close it. Nothing was changed.");
    http.post.mockImplementation(answers(release({ state: 'closed', pauseReason: null })));
    press(button('Close the release'));
    await shows('Closed.');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Close release/ })).toBeNull());
    expect(focused()).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('add and add_marked: only what can be added, the arrow keys mark, Enter adds', async () => {
    show(release());
    await shows('Running');
    fireEvent.click(button('Add ticket'));
    const window = dialog('Add a ticket to 5.12');
    await shows('In release 5.13 already');
    const options = within(window).getAllByRole('option');
    expect(options.map((o) => o.id.split('-').slice(-2).join('-'))).toEqual(['KAN-215', 'KAN-214', 'KAN-212']);
    expect(isOff(options[0])).toBe(true);
    fireEvent.click(options[0]);
    expect(http.post).not.toHaveBeenCalled();
    const find = within(window).getByRole('combobox', { name: 'Find a ticket' });
    expect(focused()).toBe(find);
    fireEvent.keyDown(find, { key: 'ArrowDown' });
    expect(options[1].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(find, { key: 'ArrowDown' });
    expect(find.getAttribute('aria-activedescendant')).toBe(options[2].id);
    fireEvent.keyDown(find, { key: 'Enter' });
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/tickets', { key: 'KAN-212' }));
  });

  it('add_handed: says that the release goes back to Running', async () => {
    show(release({ state: 'handed_over', tickets: DONE(), prNumber: 812, prUrl: 'https://example.org/pull/812' }));
    await shows('Handed over');
    fireEvent.click(button('Add ticket'));
    await shows('The release goes back to Running. Do not merge pull request #812 before the new ticket is in.');
  });

  it('add_none: nothing has these words', async () => {
    show(release());
    await shows('Running');
    fireEvent.click(button('Add ticket'));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'map' } });
    await shows('No ticket without a release has “map” in its name.');
  });

  it('add: a refusal stays in the window', async () => {
    http.post.mockRejectedValue(refuse(409, 'KAN-212 is in release 5.13 already'));
    show(release());
    await shows('Running');
    fireEvent.click(button('Add ticket'));
    fireEvent.click(await screen.findByRole('option', { name: /KAN-212/ }));
    await shows('KAN-212 is in release 5.13 already');
    expect(dialog('Add a ticket to 5.12')).toBeTruthy();
  });

  it('accept over held files: names them and says that accepting calls them fine', async () => {
    const held = 'Commits of this branch hold files that must not be pushed: `.env` (a secret or a login). Deleting';
    const fine = 'Accepting also says you looked at these files and they are fine to push.';
    for (const line of [
      { reason: why('missing'), missing: [held] },
      // an accept that came before the row had named them was refused with the sentence
      { reason: why('refused', held), missing: [] },
    ]) {
      show(one({ state: 'set_aside', attempts: 3, ...line }));
      await shows('Set aside');
      fireEvent.click(await screen.findByRole('button', { name: 'Accept anyway' }));
      const window = dialog('Accept KAN-207 anyway?');
      expect(window.textContent).toContain('`.env` (a secret or a login)');
      expect(window.textContent).toContain(fine);
      cleanup();
    }
    // more files than the sentence names: nobody calls those fine
    const many = `${held.slice(0, -10)} and 3 more. Deleting`;
    show(one({ state: 'set_aside', attempts: 3, reason: why('missing'), missing: [many] }));
    await shows('Set aside');
    fireEvent.click(await screen.findByRole('button', { name: 'Accept anyway' }));
    expect(dialog('Accept KAN-207 anyway?').textContent).not.toContain(fine);
    cleanup();
    // unless the row brings them all
    const heldFiles = Array.from({ length: 11 }, (_, n) => `s${n}/.env`);
    show(one({ state: 'set_aside', attempts: 3, reason: why('missing'), missing: [many], heldFiles }));
    await shows('Set aside');
    fireEvent.click(await screen.findByRole('button', { name: 'Accept anyway' }));
    const window = dialog('Accept KAN-207 anyway?').textContent;
    expect(window).toContain('See all 11 files');
    expect(window).toContain('s10/.env');
    expect(window).toContain('you looked at all 11 files and they are fine to push.');
  });

  it('accept of a ticket still checked after a refusal over held files: the window names them', async () => {
    const held = 'Commits of this branch hold files that must not be pushed: `.env` (a secret or a login). Deleting';
    show(one({ state: 'checking', reason: why('refused', held), missing: [] }));
    await shows('Checking');
    fireEvent.click(button('More for KAN-207'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Accept anyway' }));
    const window = dialog('Accept KAN-207 anyway?');
    expect(window.textContent).toContain('`.env` (a secret or a login)');
    expect(window.textContent).toContain('Accepting also says you looked at these files and they are fine to push.');
  });

  it('a held file that changed while the window was open: nothing is taken, the new list shows and says why', async () => {
    const said = (files: string) => `Commits of this branch hold files that must not be pushed: ${files} (a secret).`;
    const words = 'The held files changed since they were listed. Look at the list again, then accept.';
    const held = (files: string[], heldMark: string) =>
      one({
        state: 'set_aside',
        attempts: 3,
        reason: why('missing'),
        missing: [said(files.map((file) => `\`${file}\``).join(', '))],
        heldFiles: files,
        heldMark,
      });
    show(held(['.env'], 'm1'));
    await shows('Set aside');
    fireEvent.click(await screen.findByRole('button', { name: 'Accept anyway' }));
    const window = dialog('Accept KAN-207 anyway?');
    fireEvent.change(within(window).getByRole('textbox'), { target: { value: 'made up' } });
    http.post.mockImplementationOnce(async () => {
      board.release = held(['.env', 'key.pem'], 'm2');
      throw { response: { status: 409, data: { detail: words } } };
    });
    fireEvent.click(button('Accept anyway', window));
    await shows(words);
    await waitFor(() => expect(window.textContent).toContain('`key.pem`'));
    expect(http.post).toHaveBeenLastCalledWith(
      '/releases/KAN-200/tickets/KAN-207/join',
      { accept: true, reason: 'made up', heldMark: 'm1' },
      expect.anything(),
    );
    http.post.mockImplementation(() => new Promise(() => undefined));
    fireEvent.click(button('Accept anyway', window));
    expect(http.post).toHaveBeenLastCalledWith(
      '/releases/KAN-200/tickets/KAN-207/join',
      { accept: true, reason: 'made up', heldMark: 'm2' },
      expect.anything(),
    );
  });

  it('accept and accept_ready: needs a reason, keeps the words when it fails, and closes when it is taken', async () => {
    show(one({ state: 'set_aside', attempts: 3, reason: why('missing'), missing: MISSING }));
    await shows('Set aside');
    fireEvent.click(await screen.findByRole('button', { name: 'Accept anyway' }));
    const window = dialog('Accept KAN-207 anyway?');
    for (const line of MISSING) expect(window.textContent).toContain(line);
    expect(window.textContent).toContain('Write a reason first. It is kept with the ticket.');
    const go = () => button('Accept anyway', window);
    expect(isOff(go())).toBe(true);
    const reason = within(window).getByRole('textbox');
    expect(focused()).toBe(reason);
    fireEvent.change(reason, { target: { value: 'Nobody uses it.' } });
    expect(isOff(go())).toBe(false);
    http.post.mockRejectedValueOnce(new Error('down'));
    fireEvent.click(go());
    await shows("Couldn't accept it. Nothing was changed.");
    expect((reason as HTMLTextAreaElement).value).toBe('Nobody uses it.');
    // the join takes longer than the board needs to say that it has the word
    http.post.mockImplementation(() => new Promise(() => undefined));
    fireEvent.click(go());
    news(one({ state: 'checking', accepted: { by: 'user', text: 'Nobody uses it.' }, joining: true }));
    await shows('Joining, you accepted it');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Accept KAN-207/ })).toBeNull());
    expect(focused().dataset.rowTitle).toBe('KAN-207');
    expect(http.post).toHaveBeenLastCalledWith(
      '/releases/KAN-200/tickets/KAN-207/join',
      { accept: true, reason: 'Nobody uses it.' },
      expect.anything(),
    );
  });

  it('accept_checking: it does not wait for its checks', async () => {
    show(one({ state: 'checking' }));
    await shows('Checking');
    fireEvent.click(button('More for KAN-207'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Accept anyway' }));
    expect(dialog('Accept KAN-207 anyway?').textContent).toContain(
      'It joins release 5.12 without waiting for its checks.',
    );
  });
});
