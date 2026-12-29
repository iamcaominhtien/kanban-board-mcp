// @vitest-environment jsdom
/** One test for each state and move of design/detail/states.json for `releasepage.*`, on the screens of a release. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ticket } from '../../../types';
import type { Release, ReleaseTicket } from '../../../types/aiReleases';
import type { Question } from '../../../types/questions';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));

import { applyAiEvent } from '../../../api/aiRunCache';
import { answering, option, question } from '../../ai/questions/fixtures';
import { beforeGo, lines } from '../../ai/release/beforeGoFixtures';
import { ToastProvider } from '../../Toast';
import { ReleaseScreens } from '../ReleaseScreens';
import { requestPictureFocus } from './focusPicture';

const GOAL = { goal: 'People keep their filters.', forWhom: '', example: '', doneWhen: [], notThisTime: [] };

function row(n: number, over: Partial<ReleaseTicket> = {}): ReleaseTicket {
  return {
    key: `KAN-${n}`,
    title: `Step ${n}`,
    status: 'in-progress',
    deleted: false,
    position: n,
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
  reason: { code: 'run_failed', by: '', text: 'The note does not say which filter hides the ticket.' },
};
const RUN = () => [
  row(201, { shownAt: new Date().toISOString() }),
  row(202, { reason: { code: 'accepted', by: 'user', text: '' } }),
  row(203, { state: 'at_work', work: { role: 'Security reviewer', reviewRound: 0, subtasksDone: 4, subtasks: 6 } }),
  row(204, { state: 'at_work', work: { role: 'Reviewer', reviewRound: 2, subtasksDone: 0, subtasks: 0 } }),
  row(205, { state: 'waiting', waitsFor: ['KAN-211'] }),
  row(211, ASIDE),
  row(212, { state: 'moved_out' }),
];

function release(over: Partial<Release> = {}): Release {
  return {
    goal: { ...GOAL, rejectIf: [], mustNotBreak: [] },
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
    approvedBy: 'user',
    approvedAt: '2026-12-24T09:12:00Z',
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
    asked: [{ id: 'a1', question: 'Per project or one for all?', answer: 'for each project', ticket: 'KAN-200' }],
    chose: [
      { id: 'c1', question: 'KAN-211 is set aside. What now?', answer: 'Leave it for later', ticket: 'KAN-211' },
      { id: 'c2', question: 'How long is it kept?', answer: 'Leave it for later', ticket: 'KAN-205' },
    ],
    ...over,
  };
}

const ticket = (id: string, over: Partial<Ticket> = {}) =>
  ({
    id,
    title: id,
    projectId: 'kan',
    type: 'task',
    status: 'in-progress',
    priority: 'medium',
    description: '',
    acceptanceCriteria: [],
    assignee: null,
    createdAt: '2026-12-24T09:12:00Z',
    ...over,
  }) as unknown as Ticket;

const HEAD = ticket('KAN-200', { type: 'release', title: 'Filters that stay' });
const ALL = [
  HEAD,
  ticket('KAN-100', { type: 'story', title: 'Stay after a reload' }),
  ...['KAN-201', 'KAN-202'].map((id) => ticket(id, { parentId: 'KAN-100' })),
];

const board = {
  release: release(),
  questions: [] as Question[],
  go: beforeGo(),
  down: false,
  listed: 'running',
};
const opened = vi.fn();
let client: QueryClient;

function show(now: Release = board.release) {
  board.release = now;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ReleaseScreens
          ticket={HEAD}
          allTickets={ALL}
          onClose={vi.fn()}
          onOpenTicket={opened}
          onOpenAsTicket={vi.fn()}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}
const words = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');
const shows = (...texts: string[]) =>
  waitFor(() => {
    for (const text of texts) expect(words()).toContain(text);
  });
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const press = (name: string | RegExp) => {
  const el = button(name);
  el.focus();
  fireEvent.click(el);
};
const stateOf = (key: string) => document.querySelector(`[data-row="${key}"] .rp-page-state`)?.textContent;
const card = () => document.querySelector<HTMLElement>('.rp-aside')!;
const posted = (path: string) => http.post.mock.calls.filter(([url]) => url === path);
function news(next: Release) {
  board.release = next;
  act(() => {
    applyAiEvent(client, JSON.stringify({ type: 'release', key: 'KAN-200' }));
  });
}
const without = (key: string, over: Partial<ReleaseTicket>) =>
  release({ tickets: RUN().map((t) => (t.key === key ? { ...t, ...over } : t)) });

beforeEach(() => {
  board.release = release();
  board.questions = [];
  board.go = beforeGo();
  board.down = false;
  board.listed = 'running';
  http.get.mockImplementation(async (url: string) => {
    if (url === '/releases')
      return { data: [{ key: 'KAN-200', version: '5.12', state: board.listed, tickets: [], planned: false }] };
    if (board.down) throw new Error('down');
    if (url === '/releases/KAN-200') return { data: board.release };
    if (url === '/releases/KAN-200/before-go') return { data: board.go };
    if (url === '/projects/kan/questions') return { data: board.questions };
    if (url.endsWith('/chosen'))
      return {
        data: {
          choices: [
            {
              questionId: 'c1',
              question: 'Which words?',
              choice: 'Short words',
              chosenKey: 'a',
              options: [],
              on: 'KAN-205',
              builders: [],
              joined: false,
              joinedOn: null,
              version: null,
              prNumber: null,
              final: false,
              canChange: true,
            },
          ],
        },
      };
    return { data: url.includes('members') ? [] : { id: 'kan', name: 'Kanban' } };
  });
  http.post.mockImplementation(async () => ({ data: board.release }));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
});

describe('releasepage.page', () => {
  it('running: the goal and the road in the head, the tickets by story, what needs you at the side', async () => {
    show();
    await shows('Release 5.12, branch release/5.12', 'People keep their filters.', 'The road to 5.12');
    await shows('2 of 7 in, 2 at work, 1 waiting, 1 set aside, 1 moved out', 'Chosen for you, easy to change');
    await shows('Before it goes out, 0 of 6', 'Asked you 1 time, chose 2 times for you', 'Short words');
    for (const name of ['Pause', 'Stop', 'Add ticket', 'Close', /^Go, release 5.12/, 'Not yet'])
      expect(button(name)).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Stay after a reload 2 of 2/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Other 0 of 5, 1 moved out/ })).toBeTruthy();
    expect(stateOf('KAN-201')).toMatch(/^In, shown to you \w+day$/);
    expect(stateOf('KAN-202')).toBe('In, you accepted it');
    expect(stateOf('KAN-203')).toBe('Security, 4 of 6');
    expect(stateOf('KAN-204')).toBe('Review, round 2');
    expect(stateOf('KAN-205')).toBe('Waiting for KAN-211');
    expect(stateOf('KAN-211')).toBe('Set aside, needs you');
    expect(stateOf('KAN-212')).toBe('Moved out');
    expect(document.querySelectorAll('.rp-road .rp-stone')).toHaveLength(7);
    expect(document.querySelector('.rp-rows .ck-spin')).toBeNull();
    press('Step 203');
    expect(opened).toHaveBeenCalledWith('KAN-203');
  });

  it('conditions: the words for a ticket that waits, is checked or is joining', async () => {
    show(
      release({
        tickets: [
          row(201, { state: 'at_work', waits: 'answer' }),
          row(202, { state: 'at_work', waits: 'limit' }),
          row(203, { state: 'checking' }),
          row(204, { state: 'set_aside', accepted: { by: 'user', text: '' } }),
          row(205, { state: 'at_work', attempts: 4 }),
        ],
      }),
    );
    await shows('Waits for your answer');
    expect(['KAN-201', 'KAN-202', 'KAN-203', 'KAN-204', 'KAN-205'].map(stateOf)).toEqual([
      'Waits for your answer',
      'The usage limit is reached',
      'Checking',
      'Joining, you accepted it',
      'At work, one more try',
    ]);
  });

  it('ready, handed over and released: Go, then where the release went', async () => {
    board.go = beforeGo({ ok: true, state: 'ready', lines: lines({}, true), afterPass: true });
    show(release({ state: 'ready', tickets: [row(201)] }));
    await shows('Before it goes out, 6 of 6');
    expect(button('Go, release 5.12').getAttribute('aria-disabled')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
    cleanup();
    board.go = beforeGo({ state: 'released', lines: lines({}, true) });
    show(release({ state: 'released', tickets: [row(201)] }));
    await shows('Release 5.12 is in main. Nothing was published.');
    expect(screen.queryByRole('button', { name: 'Add ticket' })).toBeNull();
  });

  it('paused: Go on, and only leaving the ticket is possible', async () => {
    show(release({ state: 'paused', pauseReason: { code: 'paused', by: 'user', text: '' } }));
    await shows('Paused by you.', 'The release is paused');
    expect(button('Go on')).toBeTruthy();
    await waitFor(() => expect(button('Try once more').getAttribute('aria-disabled')).toBe('true'));
    expect(button('Accept anyway').getAttribute('aria-disabled')).toBe('true');
    expect(button('Leave it for later').getAttribute('aria-disabled')).toBeNull();
  });

  it('closed: not in it, no card and no Go', async () => {
    board.go = beforeGo({ state: 'closed', pictures: [{ ticket: 'KAN-201', title: 'a', url: null, seen: false }] });
    show(release({ state: 'closed' }));
    await shows('Not in it', '2 of 7 in, 5 not in it');
    expect(card()).toBeNull();
    expect(screen.queryByRole('button', { name: /^Go, release/ })).toBeNull();
    expect(words()).not.toContain('The last pass takes them again.');
  });

  it('many: a finished group of more than 30 tickets opens on demand', async () => {
    const done = Array.from({ length: 31 }, (_, i) => row(300 + i));
    show(release({ tickets: done }));
    await shows('31 of 31, shown when opened');
    expect(document.querySelectorAll('.rp-page-row')).toHaveLength(0);
    press(/^Other/);
    expect(document.querySelectorAll('.rp-page-row')).toHaveLength(31);
    press(/^Other/);
    expect(document.querySelectorAll('.rp-page-row')).toHaveLength(0);
  });

  it('long: a goal of more than three lines opens with "Show all"', async () => {
    const tall = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(90);
    show();
    await shows('Show all');
    press('Show all');
    expect(document.querySelector('.rp-goal')?.className).toBe('rp-goal');
    press('Show less');
    expect(document.querySelector('.rp-goal')?.className).toContain('is-clamped');
    tall.mockRestore();
  });

  it('changed: says for a moment who joined', async () => {
    show();
    await shows('The road to 5.12');
    news(without('KAN-204', { state: 'in' }));
    await shows('KAN-204 joined just now.');
  });

  it('no_right: the reason and no button', async () => {
    show(release({ canChange: false }));
    await shows('You can read this project, not change it.', 'The note does not say which filter');
    expect(within(card()).queryAllByRole('button')).toHaveLength(0);
    await shows('Short words');
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add ticket' })).toBeNull();
  });

  it('loading and load_failed: the version, then "Try again" with the focus', async () => {
    board.down = true;
    show();
    await shows('Release 5.12', "Couldn't load the release.");
    expect(document.activeElement).toBe(button('Try again'));
    board.down = false;
    press('Try again');
    await shows('The road to 5.12');
  });

  it('a draft and a release without a goal or a ticket keep the plain list', async () => {
    show(release({ goal: { ...release().goal, goal: '' } }));
    await shows('Acceptance criteria');
    expect(document.querySelector('.rp-home')).toBeNull();
    cleanup();
    show(release({ tickets: [] }));
    await shows('No tickets yet.');
    expect(document.querySelector('.rp-home')).toBeNull();
  });
});

describe('releasepage.aside', () => {
  const asked = (over: Partial<Question> = {}) =>
    question({
      id: 'q1',
      projectId: 'kan',
      ticketId: 'KAN-211',
      asker: { kind: 'board' },
      action: { kind: 'release_ticket', release: 'KAN-200', ticket: 'KAN-211' },
      options: [option('leave', 'Leave it for later', { suggested: true }), option('once', 'Try once more')],
      defaultAt: new Date(2026, 11, 29, 14, 28).toISOString(),
      ...over,
    });

  it('card: says when the board goes on, and an answer waits ten seconds with "Undo"', async () => {
    board.questions = [asked()];
    show();
    await shows('At 14:28 it goes on with the suggestion: leave it for later.');
    http.post.mockImplementation(async () => {
      board.questions = [answering(asked({ answer: { key: 'leave', label: 'Leave it for later' } }))];
      return { data: board.questions[0] };
    });
    press('Leave it for later');
    await shows('Sent in 10 s');
    expect(posted('/questions/q1/answer')[0][1]).toEqual({ key: 'leave' });
    expect(document.activeElement).toBe(button('Undo'));
  });

  it('no "Undo" for a viewer, nor on another person’s answer: it would fail without a word', async () => {
    const sent = { answer: { key: 'leave', label: 'Leave it for later' } };
    board.questions = [answering(asked({ ...sent, answeredBy: 'Ha' }))];
    show();
    await shows('Leave it for later. It is being done.');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    cleanup();
    board.questions = [answering(asked(sent))];
    show(release({ canChange: false }));
    await shows('Leave it for later. It is being done.');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('a send that fails is said, with "Try again"', async () => {
    board.questions = [asked()];
    show();
    await shows('At 14:28');
    http.post.mockRejectedValue(new Error('down'));
    press('Try once more');
    await shows("Couldn't start another try. Nothing was changed.");
    expect(document.activeElement).toBe(button('Try again'));
  });

  it('left, back: the card stays and says what happened', async () => {
    show();
    await shows('Set aside: KAN-211');
    await waitFor(() => expect(button('Leave it for later')).toBeTruthy());
    news(without('KAN-211', { state: 'moved_out' }));
    await shows('KAN-211 moved out of 5.12. Its branch stays.');
    news(without('KAN-211', { state: 'waiting' }));
    await shows('KAN-211 is in 5.12 again. It waits for its turn.');
  });

  it('back, then its run starts: the card says it is at work', async () => {
    show();
    await shows('Set aside: KAN-211');
    news(without('KAN-211', { state: 'moved_out' }));
    await shows('KAN-211 moved out of 5.12.');
    news(without('KAN-211', { state: 'waiting' }));
    await shows('KAN-211 is in 5.12 again.');
    news(without('KAN-211', { state: 'at_work' }));
    await shows('KAN-211 is at work, one more try.');
  });

  it('again, then it joins: the card goes', async () => {
    show();
    await shows('Set aside: KAN-211');
    news(without('KAN-211', { state: 'at_work' }));
    await shows('KAN-211 is at work, one more try.');
    news(without('KAN-211', { state: 'in' }));
    await waitFor(() => expect(card()).toBeNull());
  });
});

describe('releasepage.aside, what can go another way', () => {
  const asked = (over: Partial<Question> = {}) =>
    question({
      id: 'q1',
      projectId: 'kan',
      ticketId: 'KAN-211',
      asker: { kind: 'board' },
      action: { kind: 'release_ticket', release: 'KAN-200', ticket: 'KAN-211' },
      options: [option('leave', 'Leave it for later', { suggested: true }), option('once', 'Try once more')],
      defaultAt: null,
      ...over,
    });
  const off = (name: string) => button(name).getAttribute('aria-disabled');
  const answer = { key: 'once', label: 'Try once more' };

  it('sending: after the ten seconds the choice stays said and nothing else can be pressed', async () => {
    board.questions = [asked({ state: 'answered', answer })];
    show(release({ state: 'paused' }));
    await shows('Try once more. It starts when the release goes on.');
    expect(off('Leave it for later')).toBe('true');
    expect(off('Try once more')).toBe('true');
    expect(off('Accept anyway')).toBe('true');
  });

  it('failed: an answer the board could not carry out is said, with "Try again"', async () => {
    const action = { ...asked().action, result: 'Nothing was changed: no', failed: true };
    board.questions = [asked({ state: 'answered', answer, action })];
    show();
    await shows("Couldn't start another try. Nothing was changed.");
    press('Try again');
    await waitFor(() => expect(posted('/releases/KAN-200/tickets')).toHaveLength(1));
  });

  it('a failed "Accept anyway" opens its window again and moves nothing out', async () => {
    const action = { ...asked().action, result: 'Nothing was changed: no', failed: true };
    board.questions = [asked({ state: 'answered', answer: { key: 'accept', label: 'Accept anyway' }, action })];
    show();
    await shows("Couldn't accept it. Nothing was changed.");
    press('Try again');
    await screen.findByRole('dialog');
    expect(posted('/releases/KAN-200/tickets/KAN-211/move-out')).toHaveLength(0);
  });

  it('what failed for an earlier question is not said once the board asks a new one', async () => {
    const action = { ...asked().action, result: 'Nothing was changed: no', failed: true };
    board.questions = [
      asked({ state: 'answered', answer, action, askedAt: '2026-12-29T10:00:00Z' }),
      asked({ id: 'q2', askedAt: '2026-12-29T12:00:00Z' }),
    ];
    show();
    await shows('Set aside: KAN-211');
    await waitFor(() => expect(button('Try once more')).toBeTruthy());
    expect(words()).not.toContain("Couldn't start another try.");
  });

  it('an accepted ticket that waits in a pause is not said to be left', async () => {
    board.questions = [asked({ state: 'answered', answer: { key: 'accept', label: 'Accept anyway' } })];
    show(release({ state: 'paused' }));
    await shows('Accept anyway. It starts when the release goes on.');
  });

  it('a ticket that leaves by itself moves no focus', async () => {
    show();
    await shows('Set aside: KAN-211');
    news(without('KAN-211', { state: 'moved_out' }));
    await shows('KAN-211 moved out of 5.12.');
    expect(document.activeElement).toBe(document.body);
  });

  it('a failed answer is still said when the board has asked again at once', async () => {
    const action = { ...asked().action, unmet: 'leave' };
    board.questions = [asked({ id: 'q2', action })];
    show();
    await shows("Couldn't move it out. Nothing was changed.");
  });

  it('an accepted ticket the board cannot join says why', async () => {
    show(
      without('KAN-211', {
        accepted: { by: 'user', text: 'good enough' },
        reason: { code: 'refused', by: '', text: 'The folder of release 5.12 has changes.' },
      }),
    );
    await shows('Cannot join yet: KAN-211', 'The folder of release 5.12 has changes.', 'Accepted, cannot join yet');
  });

  it('a finished ticket the board cannot join says why, without "Accepted"', async () => {
    show(without('KAN-211', { state: 'checking', reason: { code: 'refused', by: '', text: 'The branch is gone.' } }));
    await shows('Cannot join yet: KAN-211', 'The branch is gone.', 'Checked, cannot join yet');
    expect(words()).not.toContain('Accepted by');
  });

  it('failed_accept: said on the card, and "Try again" opens the window', async () => {
    show();
    await waitFor(() => expect(button('Accept anyway')).toBeTruthy());
    http.post.mockRejectedValue(new Error('down'));
    press('Accept anyway');
    const window_ = await screen.findByRole('dialog');
    fireEvent.change(within(window_).getByRole('textbox'), { target: { value: 'good enough' } });
    fireEvent.click(within(window_).getByRole('button', { name: /Accept/ }));
    await waitFor(() => expect(window_.textContent).toContain("Couldn't accept it."));
    // the window says it while it is open: the card only after it
    expect(card().textContent).not.toContain("Couldn't accept it.");
    fireEvent.click(within(window_).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(card().textContent).toContain("Couldn't accept it. Nothing was changed."));
    expect(document.activeElement).toBe(within(card()).getByRole('button', { name: 'Try again' }));
  });

  it('card_again, no_note, conflict and stopped: the words of the design', async () => {
    const cases: [Partial<ReleaseTicket>, string][] = [
      [{ attempts: 4 }, 'Four tries did not do it.'],
      [{ reason: { code: 'no_note', by: '', text: '' } }, 'The team did not say what it does differently.'],
      [{ reason: { code: 'stopped', by: 'user', text: '' } }, 'Stopped by you'],
      [{ reason: { code: 'accept_conflict', by: 'user', text: '' }, files: ['a.ts'] }, 'both branches change a.ts.'],
    ];
    for (const [over, said] of cases) {
      show(without('KAN-211', over));
      await shows(said);
      expect(words()).not.toContain('The release was not changed');
      cleanup();
    }
  });

  it('two: one card for each ticket set aside', async () => {
    show(without('KAN-205', ASIDE));
    await shows('Set aside: KAN-205', 'Set aside: KAN-211');
    expect(document.querySelectorAll('.rp-aside')).toHaveLength(2);
  });

  it('a retry from a left card that fails is said', async () => {
    show();
    await shows('Set aside: KAN-211');
    news(without('KAN-211', { state: 'moved_out' }));
    await shows('KAN-211 moved out of 5.12.');
    http.post.mockRejectedValue(new Error('down'));
    press('Try once more');
    await shows("Couldn't start another try. Nothing was changed.");
    expect(button('Try again')).toBeTruthy();
  });
});

describe('releasepage.page, the other states', () => {
  it('vietnamese: titles with their marks are shown whole', async () => {
    const title = 'Giữ bộ lọc khi người dùng quay lại trang, kể cả sau khi đóng trình duyệt';
    show(without('KAN-201', { title }));
    await shows(title);
  });

  it('waiting, one and no_story: what the road and the rows say', async () => {
    show(release({ tickets: [row(205, { state: 'waiting', waitsFor: ['KAN-211'] })], asked: [], chose: [] }));
    await shows('0 of 1 in, 1 waiting', 'Waiting for KAN-211', 'Asked you 0 times, chose 0 times for you');
    expect(screen.getByRole('heading', { name: /Other 0 of 1/ })).toBeTruthy();
  });

  it('rests and handed_over: why nothing starts, and where the release went', async () => {
    const rest = { window: 'five_hour' as const, used: 78, keep: 25, until: '2026-12-29T18:00:00Z' };
    show(release({ rest, tickets: [row(205, { state: 'waiting' })] }));
    await shows('Rests until', '78%');
    cleanup();
    board.go = beforeGo({
      state: 'handed_over',
      lines: lines({}, true),
      pr: { number: 7, url: 'https://example.test/7' },
    });
    show(release({ state: 'handed_over', tickets: [row(201)] }));
    await shows('Pull request #7 to main is open.');
    expect(screen.queryByRole('button', { name: /^Go, release/ })).toBeNull();
  });

  it('offline: the list stays and nothing can be pressed, "Change" included', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    show();
    await shows('Not connected.', 'Short words');
    expect(button('Pause').getAttribute('aria-disabled')).toBe('true');
    expect(button('Change').getAttribute('aria-disabled')).toBe('true');
    online.mockRestore();
  });

  it('paused: "Not yet" is off', async () => {
    show(release({ state: 'paused' }));
    await shows('Before it goes out, 0 of 6');
    expect(button('Not yet').getAttribute('aria-disabled')).toBe('true');
  });

  it('the focus stays on the page when the pressed button leaves it', async () => {
    show();
    await shows('The road to 5.12');
    button('Pause').focus();
    news(release({ state: 'paused' }));
    await waitFor(() => expect(document.activeElement?.hasAttribute('data-release-title')).toBe(true));
  });

  it('accepted by somebody else, and a deleted ticket, are said so', async () => {
    show(
      release({
        tickets: [
          row(201, { state: 'set_aside', accepted: { by: 'Ana', text: '' } }),
          row(202, { deleted: true, title: '' }),
          row(203, { title: 'Nhớ bộ lọc gần nhất' }),
        ],
      }),
    );
    await shows('Joining, Ana accepted it', 'Deleted. Its code is in the release.', 'Nhớ bộ lọc gần nhất');
  });

  it('phone: the card of a set-aside ticket comes before the tickets, also for the keyboard', async () => {
    const media = { matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    vi.stubGlobal('matchMedia', () => media);
    show();
    await shows('Set aside: KAN-211', 'Step 201');
    const first = document.querySelector('.rp-main')!.firstElementChild;
    expect(first?.className).toBe('rp-aside');
    vi.unstubAllGlobals();
  });
});

describe('releasepage.page, waiting and resting', () => {
  const chip = (text: string) => [...document.querySelectorAll('.rl-chip')].find((el) => el.textContent === text);
  const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it('waiting: the chip first, then the line with "Answer" in it', async () => {
    const ask = question({ id: 'w1', projectId: 'kan', ticketId: 'KAN-201', state: 'open', level: 'stops' });
    board.questions = [ask];
    show(release({ questions: 1, tickets: [row(201, { state: 'at_work', waits: 'answer' })] }));
    await shows('Nothing else can start until you answer');
    const line = [...document.querySelectorAll('.rl-note')].find((el) => el.textContent?.includes('Nothing else'))!;
    expect(before(chip('Waits for your answer')!, line)).toBe(true);
    expect(within(line as HTMLElement).getByRole('button', { name: 'Answer' })).toBeTruthy();
  });

  it('rests: "Rests until" is a chip above the line', async () => {
    const rest = { window: 'five_hour' as const, used: 78, keep: 25, until: '2026-12-29T18:00:00Z' };
    show(release({ rest, tickets: [row(205, { state: 'waiting' })] }));
    await shows('You keep 25%');
    expect([...document.querySelectorAll('.rl-chip')].some((el) => el.textContent?.startsWith('Rests until'))).toBe(
      true,
    );
  });
});

describe('releasepage.choices', () => {
  it('open: the two lists; Esc closes them and not the page', async () => {
    show();
    await shows('Asked you 1 time, chose 2 times for you');
    press(/^Asked you/);
    await shows('KAN-200: Per project or one for all? You said: for each project.');
    await shows('KAN-211 is set aside. What now? Chosen: Leave it for later.');
    expect(screen.getAllByText(/Chosen: Leave it for later/)).toHaveLength(2);
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => void button(/^Asked you/).dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    expect(words()).not.toContain('How long is it kept?');
  });
});

describe('releasepage.first', () => {
  it('picture: the note brings the picture into focus', async () => {
    // it would move the frame of the app, not only the page
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    board.go = beforeGo({ pictures: [{ ticket: 'KAN-201', title: 'Step 201', url: '/uploads/a.png', seen: false }] });
    requestPictureFocus('KAN-200', 'KAN-201');
    show(without('KAN-201', { picture: '/uploads/a.png' }));
    await waitFor(() => expect(document.activeElement?.getAttribute('data-shot')).toBe('KAN-201'));
    expect(into).not.toHaveBeenCalled();
  });

  it('picture: also when the pictures come after the rest of the page', async () => {
    board.go = beforeGo({ pictures: [{ ticket: 'KAN-201', title: 'Step 201', url: '/uploads/a.png', seen: false }] });
    const answered = http.get.getMockImplementation()!;
    let send = () => {};
    const held = new Promise<void>((resolve) => (send = resolve));
    http.get.mockImplementation(async (url: string) => {
      if (url === '/releases/KAN-200/before-go') await held;
      return answered(url);
    });
    requestPictureFocus('KAN-200', 'KAN-201');
    show(without('KAN-201', { picture: '/uploads/a.png' }));
    await shows('The road to 5.12');
    // nothing draws the page again before the pictures are there
    await new Promise((resolve) => window.setTimeout(resolve, 50));
    send();
    await waitFor(() => expect(document.activeElement?.getAttribute('data-shot')).toBe('KAN-201'));
  });

  it('no_picture: says so and opens the ticket', async () => {
    requestPictureFocus('KAN-200', 'KAN-201');
    show();
    await shows('No picture yet: Step 201');
    press('Open the ticket');
    expect(opened).toHaveBeenCalledWith('KAN-201');
    expect(words()).not.toContain('No picture yet: Step 201');
  });
});
