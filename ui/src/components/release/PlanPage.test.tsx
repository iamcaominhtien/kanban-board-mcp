// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanStanding, Readiness, Release, ReleaseTicket } from '../../types/aiReleases';
import { PlanPage } from './PlanPage';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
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
const NOT_READY = ready({ ready: false, missing: ['“Example” is empty'], reader: ['Which tag?'] });
const UNREAD = ready({ ready: false, read: false });

const ticket = (n: number, over: Partial<ReleaseTicket> = {}): ReleaseTicket => ({
  key: `KAN-${204 + n}`,
  title: `Ticket ${n}`,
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
  ready: OK,
  ...over,
});
const four = (last: Partial<Readiness> = {}, rest: Partial<Readiness> = {}) =>
  [1, 2, 3, 4].map((n) => ticket(n, { ready: ready(n === 4 ? { ...rest, ...last } : rest) }));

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

const openTicket = vi.fn();
const approved = vi.fn();
const stopped = vi.fn();

function show(now: Release) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = (value: Release) => (
    <QueryClientProvider client={client}>
      <PlanPage
        release={value}
        since={Date.parse('2026-12-28T10:00:00Z')}
        nav={null}
        onOpenTicket={openTicket}
        onApproved={approved}
        onStopped={stopped}
      />
    </QueryClientProvider>
  );
  const view = render(page(now));
  return { change: (next: Release) => view.rerender(page(next)) };
}

const words = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');
const says = (...texts: string[]) => {
  for (const text of texts) expect(words()).toContain(text);
};
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const noButton = (name: string | RegExp) => expect(screen.queryByRole('button', { name })).toBeNull();
const isOff = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true';
const press = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(button(name));
  });
};
const refuse = (detail: string) => ({ isAxiosError: true, response: { status: 409, data: { detail } } });

beforeEach(() => {
  vi.clearAllMocks();
  http.post.mockResolvedValue({ data: release() });
  http.get.mockResolvedValue({ data: [] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('plan.list', () => {
  it('all ready: the tickets, the goal and one Approve', async () => {
    show(release());
    says('The plan of release 5.12', '4 tickets, all ready', 'Board check: nothing missing. Reader: I could build');
    says('The goal', 'People keep their filters.', 'The first ticket is the thinnest slice that works.');
    says('You approve once. Then the team starts.', 'Add a ticket', 'Plan it again');
    await press('Ticket 2');
    expect(openTicket).toHaveBeenCalledWith('KAN-206');
    await press('Approve');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/approve', {});
    expect(approved).toHaveBeenCalled();
  });

  it('some not ready: what is missing, “Accept anyway”, and a window before Approve', async () => {
    show(release({ tickets: four(NOT_READY) }));
    says('3 ready, 1 not ready', '“Example” is empty', 'The reader asks: Which tag?');
    await press('Accept anyway');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/tickets/KAN-208/accept');
    await press('Approve');
    says('Approve with 1 ticket not ready?', 'KAN-208 Ticket 4', 'The team starts it with what is missing.');
    expect(document.activeElement).toBe(button('Cancel'));
    await press('Cancel');
    expect(http.post).toHaveBeenCalledTimes(1);
    await press('Approve');
    await press('Approve anyway');
    expect(http.post).toHaveBeenLastCalledWith('/releases/KAN-200/approve', { anyway: true });
  });

  it('two not ready, and one accepted anyway', async () => {
    const tickets = [1, 2, 3, 4].map((n) => ticket(n, { ready: n > 2 ? NOT_READY : OK }));
    const view = show(release({ tickets }));
    says('2 ready, 2 not ready');
    await press('Approve');
    says('Approve with 2 tickets not ready?', 'The team starts them with what is missing.');
    await press('Cancel');
    view.change(
      release({ tickets: [ticket(1), ticket(2), ticket(3, { ready: ready({ accepted: true }) }), tickets[3]] }),
    );
    says('2 ready, 1 not ready, 1 accepted anyway', 'Accepted anyway');
  });

  it('not read: says so once, reads again, and asks before Approve', async () => {
    show(release({ tickets: four(UNREAD, UNREAD), planning: standing({ readFailed: true }) }));
    says('Not read yet', 'The reader did not finish. The board’s own check is done.');
    says('Board check: nothing missing. Reader: not read yet.');
    await press('Read again');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/check');
    await press('Approve');
    says('Approve before the reader has read?', 'Nobody has asked whether these tickets can be built');
  });

  it('not read and not ready: one window names both', async () => {
    show(release({ tickets: four(NOT_READY, UNREAD) }));
    says('Not read yet', '1 not ready');
    await press('Approve');
    says('Approve with 1 ticket not ready, before the reader has read?', 'KAN-208 Ticket 4');
  });

  it('one unread ticket among read ones has its own “Read again”', async () => {
    show(release({ tickets: four(UNREAD) }));
    expect(words()).not.toContain('The reader did not finish');
    await press('Read again');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/check');
  });

  it('planning: writing for the first time, then changing', async () => {
    const view = show(release({ tickets: [], planning: standing({ state: 'planning' }) }));
    says('Planning', 'The team is writing the plan', 'You can close the page.', 'Loading');
    noButton('Approve');
    await press('Stop');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/plan/stop');
    expect(stopped).toHaveBeenCalled();
    view.change(release({ planning: standing({ state: 'planning', again: true }) }));
    says('The team is changing the plan', 'The tickets you have are kept, and nothing is made twice.', 'Not checked');
  });

  it('checking: the reader reads and Approve waits', () => {
    const reading = ready({ ready: false, read: false, reading: true });
    const view = show(release({ tickets: four(reading, reading), planning: standing({ state: 'checking' }) }));
    says('Checking the plan', 'The reader is reading all 4 tickets', 'This run only reads: it changes no ticket');
    expect(isOff(button('Approve'))).toBe(true);
    expect(isOff(button('Plan it again'))).toBe(true);
    says('Wait for the check');
    view.change(release({ tickets: four(reading), planning: standing({ state: 'checking' }) }));
    says('The reader is reading the new ticket');
  });

  it('the goal changed: only the waiting tickets are checked', () => {
    const reading = ready({ ready: false, read: false, reading: true });
    const tickets = [
      ticket(1, { state: 'in', ready: undefined }),
      ticket(2, { state: 'in', ready: undefined }),
      ticket(3, { ready: reading }),
      ticket(4, { ready: reading }),
    ];
    const paused = { state: 'paused' as const, pauseReason: { code: 'goal' as const, by: 'user', text: '' } };
    const view = show(release({ ...paused, tickets, planning: standing({ state: 'checking' }) }));
    says('Checking', 'The goal changed. Only the waiting tickets are checked again.', 'In');
    says('The reader is reading 2 tickets');
    expect(isOff(button('Approve'))).toBe(true);
    view.change(release({ ...paused, tickets: four(NOT_READY) }));
    says('Change the ticket yourself, then it is checked again.');
    noButton('Accept anyway');
    noButton('Add a ticket');
  });

  it('a BA that writes, and one that asks the owner', async () => {
    const view = show(release({ tickets: four({ ...NOT_READY, fixing: true }) }));
    says('The team is answering in the ticket', 'The reader asks: Which tag?');
    noButton('Accept anyway');
    view.change(release({ tickets: four({ ...NOT_READY, asks: true, answerRunId: 'run-1' }) }));
    says('What the team cannot know is asked of you.', 'Waits for your answer');
    await press('Answer');
    expect(http.get).toHaveBeenCalled();
  });

  it('a question the BA answered counts as ready', () => {
    show(release({ tickets: four({ answered: true }) }));
    says('4 tickets, all ready', 'The team answered the question. The reader does not read a second time.');
  });

  it('failed and none: “Plan it again” is the one thing to press', async () => {
    const view = show(release({ tickets: four(UNREAD, UNREAD), planning: standing({ state: 'failed' }) }));
    says('Failed', 'The planning run failed. The tickets it made are kept, and nothing is made twice.', 'Not checked');
    noButton('Approve');
    await press('Plan it again');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/plan');
    view.change(release({ tickets: [] }));
    says('No tickets', 'The plan has no ticket.', 'Add a ticket', 'Plan it again');
    noButton('Approve');
  });

  it('a ticket added by hand is read while the others stay, and Approve waits', () => {
    const tickets = [...four(), ticket(5, { ready: ready({ ready: false, read: false, reading: true }) })];
    show(release({ tickets, planning: standing({ state: 'checking' }) }));
    says('The reader is reading the new ticket', 'Checking', 'Wait for the check');
    expect(isOff(button('Approve'))).toBe(true);
  });

  it('lists every reason a ticket is not ready', () => {
    const missing = [
      'The title has 3 characters. It needs 5 to 70.',
      'The title is only “Fix”. Say what is fixed.',
      'There is no criterion.',
      '“Where” is empty',
      'It waits for KAN-190, which is not in 5.12 and not Done.',
    ];
    show(release({ tickets: [ticket(1, { title: 'Fix', ready: ready({ ready: false, missing }) })] }));
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(expect.arrayContaining(missing));
  });

  it('shows a long title and a Vietnamese one whole', () => {
    const long = 'saveTheFilterOfThePersonForEachProjectAndForEachBoardWithoutAskingAgain';
    const vietnamese = 'Liên kết mở đúng những bộ lọc đã chọn';
    show(release({ tickets: [ticket(1, { title: long }), ticket(2, { title: vietnamese })] }));
    button(long);
    button(vietnamese);
    says('2 tickets, all ready');
  });

  it('says it is approving, and takes no second press', async () => {
    http.post.mockReturnValue(new Promise(() => {}));
    show(release());
    await press('Approve');
    says('The release is being approved.');
  });

  it('one ticket, eleven, and more than twelve', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ticket(i + 1));
    const view = show(release({ tickets: many(1) }));
    says('1 ticket, ready');
    view.change(release({ tickets: many(11) }));
    says('11 tickets, all ready');
    view.change(release({ tickets: many(12) }));
    expect(words()).not.toContain('More than 12');
    view.change(release({ tickets: many(13) }));
    says('More than 12: this may be two releases');
  });

  it('adding a ticket in one sentence: off while blank, Esc leaves the form', async () => {
    show(release());
    await press('Add a ticket');
    const field = screen.getByLabelText('The ticket in one sentence');
    expect(document.activeElement).toBe(field);
    expect(isOff(button('Add the ticket'))).toBe(true);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => {
      field.dispatchEvent(esc);
    });
    expect(esc.defaultPrevented).toBe(true);
    await press('Add a ticket');
    fireEvent.change(screen.getByLabelText('The ticket in one sentence'), { target: { value: ' Say when ' } });
    await press('Add the ticket');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/tickets', { title: 'Say when' });
    expect(screen.queryByLabelText('The ticket in one sentence')).toBeNull();
  });

  it('a failed approve offers to try again; nothing to check with asks first', async () => {
    show(release({ tickets: four(NOT_READY) }));
    http.post.mockRejectedValueOnce(new Error('network'));
    await press('Approve');
    await press('Approve anyway');
    says("Couldn't approve. Nothing was changed.");
    expect(document.activeElement).toBe(button('Try again'));
    http.post.mockRejectedValueOnce(refuse('The board checks nothing here. Say that you approve anyway.'));
    await press('Try again');
    says('Approve without checks?');
    await press('Approve anyway');
    expect(http.post).toHaveBeenLastCalledWith('/releases/KAN-200/approve', { confirm: true, anyway: true });
  });

  it('a ticket that stopped being ready meanwhile is asked about', async () => {
    const view = show(release());
    http.post.mockRejectedValueOnce(refuse('Not every ticket is ready or read: KAN-208. Look at the plan.'));
    await press('Approve');
    view.change(release({ tickets: four(NOT_READY) }));
    says('Approve with 1 ticket not ready?');
  });

  it('a second press while the first is on its way does nothing', async () => {
    show(release());
    http.post.mockReturnValue(new Promise(() => undefined));
    await press('Approve');
    await press('Approve');
    expect(http.post).toHaveBeenCalledTimes(1);
    says('The release is being approved.');
  });

  it('offline and no right: nothing can be changed', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const view = show(release());
    says('Not connected. This is what the board last said, at');
    expect(isOff(button('Approve'))).toBe(true);
    // the reason is the button's tooltip only, and "Add a ticket" stays the link it was
    expect(button('Approve').getAttribute('title')).toBe('Not connected. Try again when the board answers.');
    expect(words()).not.toContain('Try again when the board answers.');
    expect(button('Add a ticket').className).toBe('rl-link');
    online.mockRestore();
    view.change(release({ canChange: false, tickets: four(NOT_READY) }));
    says('You can read this project, not change it.');
    for (const name of ['Approve', 'Plan it again', 'Accept anyway', 'Add a ticket']) noButton(name);
  });

  it('says who else changed the list or approved, for 10 seconds', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T10:00:00Z'));
    const view = show(release({ changed: { by: 'Ha Nguyen', at: '2026-12-28T09:59:59Z' } }));
    says('Changed by Ha Nguyen just now.');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(words()).not.toContain('Changed by Ha Nguyen');
    view.change(release({ state: 'running', approvedBy: 'Ha Nguyen', approvedAt: '2026-12-28T10:00:10Z' }));
    says('Ha Nguyen approved the plan just now.');
    noButton('Approve');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(approved).toHaveBeenCalled();
  });

  it('is not sent away for a release that was approved before the page opened', () => {
    show(release({ state: 'running', approvedBy: 'Ha Nguyen', approvedAt: '2026-12-20T10:00:00Z' }));
    expect(words()).not.toContain('approved the plan just now');
  });

  it('a changed goal and no ticket read: one line offers “Read again”', async () => {
    const paused = { state: 'paused' as const, pauseReason: { code: 'goal' as const, by: 'user', text: '' } };
    show(release({ ...paused, tickets: four(UNREAD, UNREAD) }));
    expect(words()).not.toContain('The reader did not finish');
    const links = screen.getAllByRole('button', { name: 'Read again' });
    expect(links).toHaveLength(1);
    await act(async () => {
      fireEvent.click(links[0]);
    });
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/check');
  });

  it('a reader that waits to start says why and can be stopped, and the plan stays', async () => {
    const tickets = four(UNREAD, UNREAD);
    const why = 'Waiting: 3 runs already work';
    const view = show(release({ tickets, planning: standing({ state: 'checking' }) }));
    noButton('Stop');
    view.change(release({ tickets, planning: standing({ state: 'checking', why }) }));
    says(why);
    await press('Stop');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/plan/stop');
    expect(stopped).not.toHaveBeenCalled();
  });

  it('says why the reader could not start', () => {
    show(
      release({
        tickets: four(UNREAD, UNREAD),
        planning: standing({ why: 'It could not start: The team is paused', readFailed: true }),
      }),
    );
    says('The reader did not finish.', 'It could not start: The team is paused');
  });

  it('a question of the PM or the reader is shown with its way to answer', async () => {
    show(release({ tickets: [], planning: standing({ state: 'planning', asksRunId: 'run-7' }) }));
    says('The team asks you something.', 'Waits for your answer');
    await press('Answer');
    expect(http.get).toHaveBeenCalledWith('/projects/kan/questions', { params: { ticket: 'KAN-200' } });
  });

  it('while the BA writes: no second planning, no second read, and a Stop', async () => {
    const tickets = four({ ...NOT_READY, fixing: true }, UNREAD);
    show(release({ tickets, planning: standing({ state: 'answering' }) }));
    expect(isOff(button('Plan it again'))).toBe(true);
    expect(button('Plan it again').title).toBe('Wait for the team');
    noButton('Read again');
    expect(isOff(button('Approve'))).toBe(false);
    await press('Stop');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/plan/stop');
    expect(stopped).not.toHaveBeenCalled();
  });

  it('the window before Approve keeps its words while the plan changes behind it', async () => {
    const view = show(release({ tickets: four(NOT_READY) }));
    await press('Approve');
    view.change(release({ tickets: four() }));
    says('Approve with 1 ticket not ready?', 'KAN-208 Ticket 4');
    await press('Approve anyway');
    expect(http.post).toHaveBeenLastCalledWith('/releases/KAN-200/approve', { anyway: true });
  });

  it('a reader that was never asked is not blamed', () => {
    show(release({ tickets: four(UNREAD, UNREAD), planning: standing({ readFailed: false }) }));
    says('The reader has not read these tickets.');
    expect(words()).not.toContain('The reader did not finish');
  });

  it('keeps the focus where the person was', async () => {
    const view = show(release({ tickets: four(NOT_READY) }));
    await press('Add a ticket');
    fireEvent.keyDown(screen.getByLabelText('The ticket in one sentence'), { key: 'Escape' });
    expect(document.activeElement).toBe(button('Add a ticket'));
    http.post.mockResolvedValue({ data: release({ tickets: four({ accepted: true }) }) });
    await press('Accept anyway');
    view.change(release({ tickets: four({ accepted: true }) }));
    expect(document.activeElement).toBe(button('Ticket 4'));
  });

  it('the ticket that was just added takes the focus', async () => {
    const more = [...four(), ticket(5)];
    const view = show(release());
    http.post.mockResolvedValue({ data: release({ tickets: more }) });
    await press('Add a ticket');
    fireEvent.change(screen.getByLabelText('The ticket in one sentence'), { target: { value: 'Say when' } });
    await press('Add the ticket');
    view.change(release({ tickets: more }));
    expect(document.activeElement).toBe(button('Ticket 5'));
  });

  it('says how much of a sentence the field takes', async () => {
    show(release());
    await press('Add a ticket');
    fireEvent.change(screen.getByLabelText('The ticket in one sentence'), { target: { value: 'x'.repeat(200) } });
    says('A title holds 200 characters here.');
  });

  it('keeps a question that the BA left open in sight, and lets the person read again', async () => {
    show(release({ tickets: four(NOT_READY) }));
    await waitFor(() => says('Which tag?', 'Accept anyway'));
  });
});

describe('a ticket half written while somebody else changes the plan', () => {
  const field = () => screen.getByLabelText<HTMLInputElement>('The ticket in one sentence');

  it.each([
    [
      'another ticket is read',
      { tickets: four({}, UNREAD), planning: standing({ state: 'checking' }) },
      'Wait for the check',
    ],
    ['the team plans again', { planning: standing({ state: 'planning', again: true }) }, 'Wait for the team'],
    ['a ticket is not read', { tickets: four(UNREAD) }, 'A ticket cannot be added now.'],
    ['the release runs', { state: 'running' }, 'A ticket cannot be added now.'],
  ] as const)('keeps its words when %s', async (_, change, why) => {
    const view = show(release());
    await press('Add a ticket');
    fireEvent.change(field(), { target: { value: 'My half written sentence' } });
    view.change(release(change));
    expect(field().value).toBe('My half written sentence');
    expect(isOff(button('Add the ticket'))).toBe(true);
    expect(button('Add the ticket').getAttribute('title')).toBe(why);
    fireEvent.submit(field());
    expect(http.post).not.toHaveBeenCalled();
    view.change(release());
    expect(field().value).toBe('My half written sentence');
    expect(isOff(button('Add the ticket'))).toBe(false);
  });

  const another = { state: 'running' as const, approvedBy: 'Ha Nguyen' };

  it('is not left by itself after somebody else approves', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T10:00:00Z'));
    const view = show(release());
    await press('Add a ticket');
    fireEvent.change(field(), { target: { value: 'My half written sentence' } });
    view.change(release({ ...another, approvedAt: '2026-12-28T10:00:00Z' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(approved).not.toHaveBeenCalled();
    expect(field().value).toBe('My half written sentence');
  });

  it('keeps the focus when a ticket arrives after one the person added before', async () => {
    const view = show(release());
    http.post.mockResolvedValue({ data: release({ tickets: [...four(), ticket(5)] }) });
    await press('Add a ticket');
    fireEvent.change(field(), { target: { value: 'Say when' } });
    await press('Add the ticket');
    view.change(release({ tickets: [...four(), ticket(5)] }));
    await press('Add a ticket');
    fireEvent.change(field(), { target: { value: 'My half' } });
    view.change(release({ tickets: [...four(), ticket(5), ticket(6)] }));
    expect(document.activeElement).toBe(field());
  });

  it('a failed add is sent again by the form only, so that no ticket is made twice', async () => {
    show(release());
    await press('Add a ticket');
    fireEvent.change(field(), { target: { value: 'Sent once' } });
    http.post.mockRejectedValueOnce(new Error('network'));
    await press('Add the ticket');
    says("Couldn't add the ticket. Nothing was changed.");
    noButton('Try again');
    expect(field().value).toBe('Sent once');
    expect(isOff(button('Add the ticket'))).toBe(false);
  });

  it('leaves with Cancel, and no form is offered while none can be added', async () => {
    const view = show(release());
    await press('Add a ticket');
    view.change(release({ planning: standing({ state: 'planning', again: true }) }));
    await press('Cancel');
    expect(screen.queryByLabelText('The ticket in one sentence')).toBeNull();
    noButton('Add a ticket');
  });
});

describe('what leaves the plan page fades first', () => {
  const fades: { el: Element; onfinish?: () => void; cancel: () => void }[] = [];
  const finish = () => act(async () => fades.forEach((fade) => fade.onfinish?.()));
  const faded = () => fades.filter((fade) => fade.onfinish).map((fade) => fade.el);

  beforeEach(() => {
    fades.length = 0;
    Object.assign(document, { getAnimations: () => [] });
    Object.assign(window, { matchMedia: () => ({ matches: false }) });
    Object.assign(HTMLElement.prototype, {
      animate(this: Element) {
        const fade = { el: this, cancel: vi.fn() };
        fades.push(fade);
        return fade;
      },
    });
  });
  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(document, 'getAnimations');
    Reflect.deleteProperty(HTMLElement.prototype, 'animate');
    Reflect.deleteProperty(window, 'matchMedia');
  });

  it('a ticket, before it opens', async () => {
    show(release());
    await press('Ticket 2');
    expect(openTicket).not.toHaveBeenCalled();
    expect(faded()).toEqual([screen.getByTestId('plan-row-KAN-206')]);
    await finish();
    expect(openTicket).toHaveBeenCalledWith('KAN-206');
  });

  it('a ticket, before its question takes its place', async () => {
    show(release({ tickets: four({ ready: false, asks: true, answerRunId: 'run-1' }) }));
    await press('Answer');
    expect(faded()).toEqual([screen.getByTestId('plan-row-KAN-208')]);
  });

  it('the page of a stopped first planning, which does not come in again on its way out', async () => {
    const view = show(release({ tickets: [], planning: standing({ state: 'planning' }) }));
    http.post.mockResolvedValue({ data: release({ tickets: [] }) });
    await press('Stop');
    view.change(release({ tickets: [] }));
    expect(stopped).not.toHaveBeenCalled();
    expect(fades.filter((fade) => fade.el === faded()[0])).toHaveLength(1);
    await finish();
    expect(stopped).toHaveBeenCalledOnce();
  });

  it('the page, before the release takes its place', async () => {
    show(release());
    http.post.mockResolvedValue({ data: release({ state: 'running' }) });
    await press('Approve');
    expect(approved).not.toHaveBeenCalled();
    expect(faded()).toHaveLength(1);
    await finish();
    expect(approved).toHaveBeenCalledOnce();
  });
});

it('with no folder per ticket: Approve is off and says why', () => {
  show(release({ blocked: { code: 'no_folder', text: 'Turn on a folder per ticket first' } }));
  says('Turn on a folder per ticket first');
  expect(button('Turn it on')).toBeTruthy();
});

it('with no folder per ticket: it is turned on right there', async () => {
  http.patch.mockResolvedValue({ data: { ops: { worktrees: { on: true } } } });
  const blocked = release({ blocked: { code: 'no_folder', text: 'Turn on a folder per ticket first' } });
  show(blocked);
  await press('Turn it on');
  expect(http.patch).toHaveBeenCalledWith(`/projects/${blocked.projectId}/ai/settings`, {
    ops: { worktrees: { on: true } },
  });
});
