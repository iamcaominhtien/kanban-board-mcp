// @vitest-environment jsdom
/** The states of design/detail/log.md that the check of the log and the days of its texts have, one by one. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

import { logKeys, type Broken, type Keep, type LogCare, type LogEntry, type Preview } from '../../api/aiLog';
import { keysFor } from '../../hooks/invalidationTopics';
import { LogTab } from './LogTab';

/** An instant of the person's clock in October 2026, so that the words do not depend on the time zone. */
const at = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString();

const keep = (patch: Partial<Keep> = {}): Keep => ({
  days: null,
  suggested: 90,
  confirmedBy: null,
  confirmedAt: null,
  wouldEmpty: 0,
  firstAt: new Date(2026, 11, 30).toISOString(),
  ...patch,
});

const care = (patch: Partial<LogCare> = {}): LogCare => ({
  state: 'ok',
  checkedAt: at(14, 8),
  entries: 4812,
  nextAt: at(15, 8),
  failedAt: null,
  broken: null,
  keep: keep(),
  canChange: true,
  you: 'user',
  ...patch,
});

const broken = (patch: Partial<Broken> = {}): Broken => ({
  seq: 4310,
  projectId: 'p1',
  at: at(2, 2, 11),
  until: null,
  endedWith: null,
  since: null,
  fault: 'changed',
  open: true,
  entryId: 'aud_4310',
  ...patch,
});

const entry = (seq: number, createdAt: string): LogEntry => ({
  id: `aud_${seq}`,
  seq,
  memberId: 't1',
  memberName: 'Backend team',
  onBehalfOf: null,
  runId: null,
  runNumber: null,
  action: 'run_finished',
  target: 'KAN-131',
  result: 'info',
  detail: {},
  createdAt,
  redactions: 0,
  ending: 'done',
});

interface Server {
  care: LogCare;
  entries?: LogEntry[];
  /** What a number of days would empty. */
  preview?: Preview;
}

let server: Server;

function serve() {
  http.get.mockImplementation((url: string) => {
    const entries = server.entries ?? [entry(4812, at(14, 8, 14))];
    if (url === '/projects/p1/ai/teams') return Promise.resolve({ data: [] });
    if (url === '/projects/p1/ai/log/check') return Promise.resolve({ data: server.care });
    if (url === '/projects/p1/ai/log/retention') {
      return Promise.resolve({ data: server.preview ?? { wouldEmpty: 0, firstAt: server.care.keep.firstAt } });
    }
    if (url === '/projects/p1/ai/log') {
      const counts = { total: entries.length, done: entries.length, refused: 0, failed: 0, undone: 0, atWork: 0 };
      return Promise.resolve({ data: { entries, counts, nextBefore: null, you: 'user' } });
    }
    const found = entries.find((e) => url === `/ai/log/${e.id}`);
    return Promise.resolve({ data: { entry: found, around: [], you: 'user' } });
  });
}

/** The server saves what is agreed to. */
function saves() {
  http.patch.mockImplementation((_url: string, body: { days: number }) => {
    const said = keep({ ...server.care.keep, days: body.days, confirmedBy: 'user', confirmedAt: at(14, 9) });
    server.care = { ...server.care, keep: said };
    return Promise.resolve({ data: server.care });
  });
}

let queries: QueryClient;

function mount(state: Server) {
  server = state;
  serve();
  queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queries}>
      <LogTab projectId="p1" onOpenTicket={vi.fn()} />
    </QueryClientProvider>,
  );
}

const check = () => screen.findByTestId('log-check');
const keepPart = () => screen.findByTestId('log-keep');
const red = () => screen.findByTestId('log-broken');
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const listButton = () => button(/^How long texts are kept/);
const pick = (days: string) => {
  fireEvent.click(listButton());
  fireEvent.click(screen.getByRole('menuitemradio', { name: days }));
};
const dialog = () => screen.findByRole('dialog');
const off = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 14, 9, 0));
  window.history.replaceState(null, '', '/');
  saves();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('the check of the log', () => {
  it('says when it was checked and when it is checked next', async () => {
    mount({ care: care() });
    const part = await check();
    expect(within(part).getByText('Can you trust this log?')).toBeTruthy();
    expect(within(part).getByText('Checked today at 08:00')).toBeTruthy();
    expect(part.textContent).toContain(
      '4,812 entries in all projects, all in order. The next check is tomorrow at 08:00.',
    );
  });

  it('says it was checked just now', async () => {
    mount({ care: care({ checkedAt: at(14, 8, 59) }) });
    expect(within(await check()).getByText('Checked just now, 08:59')).toBeTruthy();
  });

  it('was never checked', async () => {
    mount({ care: care({ state: 'never', checkedAt: null, entries: null }) });
    const part = await check();
    expect(within(part).getByText('Never checked')).toBeTruthy();
    expect(within(part).getByText('The first check runs tomorrow at 08:00.')).toBeTruthy();
    expect(off(button('Check the log now'))).toBe(false);
  });

  it('has nothing to check in a log with no entry, and asks nothing about days', async () => {
    mount({ care: care({ state: 'never', checkedAt: null, entries: null }), entries: [] });
    const part = await check();
    await waitFor(() => expect(within(part).getByText('Nothing to check yet')).toBeTruthy());
    expect(part.textContent).toContain('The first check runs at 08:00, when there is something to check.');
    const now = button('Check the log now');
    expect(off(now)).toBe(true);
    expect(now.title).toBe('There are no entries yet');
    expect(screen.queryByTestId('log-keep')).toBeNull();
  });

  it('starts a check and shows that it runs, with the button busy and in focus', async () => {
    http.post.mockImplementation(() => Promise.resolve({ data: care({ state: 'running' }) }));
    mount({ care: care() });
    await check();
    const now = button('Check the log now');
    now.focus();
    fireEvent.click(now);
    await waitFor(() => expect(screen.getByText('Checking 4,812 entries')).toBeTruthy());
    expect(screen.getByText('You can go on. Nothing is changed by a check.')).toBeTruthy();
    const busy = button('Checking the log');
    expect(off(busy)).toBe(true);
    expect(document.activeElement).toBe(busy);
    expect(http.post).toHaveBeenCalledWith('/projects/p1/ai/log/check');
  });

  it('keeps the result of before when a check cannot be finished', async () => {
    mount({ care: care({ failedAt: at(14, 8, 59) }) });
    const part = await check();
    expect(within(part).getByRole('alert').textContent).toBe(
      "Couldn't finish the check. What you see is the one before.",
    );
    expect(within(part).getByText('Checked today at 08:00')).toBeTruthy();
  });

  it('goes on naming the wrong entry when a later check cannot be finished', async () => {
    mount({ care: care({ state: 'broken', broken: broken(), failedAt: at(14, 8, 59) }) });
    const part = await red();
    expect(within(part).getByRole('heading').textContent).toBe('One entry was changed');
    expect(part.textContent).toContain("Couldn't finish the check. What you see is the one before.");
  });

  it('opens the log of the project that holds the wrong entry', async () => {
    const assign = vi.fn();
    const real = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: real.href, search: real.search, assign },
    });
    try {
      mount({ care: care({ state: 'broken', broken: broken({ projectId: 'p2' }) }) });
      await red();
      fireEvent.click(button('Show it'));
      const to = new URL(assign.mock.calls[0][0] as string);
      expect(Object.fromEntries(to.searchParams)).toMatchObject({
        proj: 'p2',
        aiteam: 'log',
        entry: 'aud_4310',
        wrong: '4310',
        since: at(2, 0),
      });
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: real });
    }
  });

  it('keeps the wrong entry open on the address another project sent the person to', async () => {
    window.history.replaceState(null, '', '/?entry=aud_4310&wrong=4310');
    mount({ care: care({ state: 'broken', broken: broken() }), entries: [entry(4310, at(2, 2, 11))] });
    expect((await screen.findByTestId('log-entry')).textContent).toContain('What is wrong');
    expect(screen.queryByRole('button', { name: 'Show it' })).toBeNull();
  });

  it('scrolls to the place of a missing entry that is far down the list', async () => {
    const missing = broken({ fault: 'missing', at: at(2, 2, 4), until: at(2, 2, 14), entryId: null });
    mount({
      care: care({ state: 'broken', broken: missing }),
      entries: [entry(4311, at(2, 2, 14)), entry(4309, at(2, 2, 4))],
    });
    await red();
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const top = this.dataset.testid === 'log-gap' ? 2000 : 0;
      return new DOMRect(0, top, 100, 100);
    });
    document.body.style.overflowY = 'auto';
    Object.defineProperty(document.body, 'scrollTop', { configurable: true, writable: true, value: 0 });
    try {
      fireEvent.click(button('Show it'));
      await screen.findByTestId('log-gap');
      await waitFor(() => expect(document.body.scrollTop).toBe(1992));
    } finally {
      rect.mockRestore();
      document.body.style.overflowY = '';
      Reflect.deleteProperty(document.body, 'scrollTop');
    }
  });

  it('shows the gap also when no entry before it is on the list', async () => {
    const missing = broken({ fault: 'missing', at: at(2, 2, 4), until: at(2, 2, 14), entryId: null });
    mount({ care: care({ state: 'broken', broken: missing }), entries: [entry(4311, at(2, 2, 14))] });
    await red();
    fireEvent.click(button('Show it'));
    expect(await screen.findByTestId('log-gap')).toBeTruthy();
  });

  it('says how many entries from before the update it did not read', async () => {
    mount({ care: care({ unchecked: 9 }) });
    expect((await check()).textContent).toContain('all in order. 9 entries from before the update are not checked.');
  });

  it('says why the buttons are off also when the log is broken and every text is kept', async () => {
    const kept = keep({ days: 0, confirmedBy: 'user', confirmedAt: at(14, 8) });
    mount({ care: care({ state: 'broken', broken: broken(), canChange: false, keep: kept }) });
    expect((await red()).textContent).toContain('Only an admin of this project can start a check.');
    expect((await keepPart()).textContent).toContain('Only an admin of this project can decide this.');
  });

  it('is for an admin to start', async () => {
    mount({ care: care({ canChange: false }) });
    const part = await check();
    expect(off(button('Check the log now'))).toBe(true);
    expect(within(part).getByText('Only an admin of this project can start a check.')).toBeTruthy();
  });

  it.each([
    [broken(), 'One entry was changed', 'Entry 4,310 of 2 October, 02:11 was changed after it was written.'],
    [
      broken({ fault: 'missing', at: at(2, 2, 4), until: at(2, 2, 14), entryId: null }),
      'One entry is missing',
      'Entry 4,310 is not there any more. It was written between 02:04 and 02:14 on 2 October.',
    ],
    [
      broken({ fault: 'swapped' }),
      'Two entries changed places',
      'Entry 4,310 and entry 4,311 of 2 October, 02:11 do not stand where they were written.',
    ],
    [
      broken({ fault: 'end', seq: 4810, endedWith: 4812, since: at(13, 8), entryId: null }),
      'The last entries are missing',
      'Yesterday the log ended with entry 4,812. Now it ends with entry 4,809.',
    ],
    [
      broken({ open: false, entryId: null }),
      'One entry was changed',
      'Entry 4,310 of 2 October, 02:11 was changed after it was written. It is in a project that you cannot open.',
    ],
  ])('names the wrong place: %#', async (found, title, words) => {
    mount({ care: care({ state: 'broken', broken: found }) });
    const part = await red();
    expect(within(part).getByRole('heading').textContent).toBe(title);
    expect(part.textContent).toContain(`${words} Board AI does not repair it.`);
    const shows = found.fault !== 'end' && found.open;
    expect(!!within(part).queryByRole('button', { name: 'Show it' })).toBe(shows);
    expect(within(part).getByRole('button', { name: 'Check the log now' })).toBeTruthy();
  });

  it('puts the focus on "Show it" when a check the person started finds a wrong entry', async () => {
    http.post.mockImplementation(() =>
      Promise.resolve({ data: care({ state: 'broken', broken: broken(), checkedAt: at(14, 9) }) }),
    );
    mount({ care: care() });
    await check();
    fireEvent.click(button('Check the log now'));
    await red();
    await waitFor(() => expect(document.activeElement).toBe(button('Show it')));
  });

  it('shows the changed entry on its day, and gives the focus back to "Show it"', async () => {
    mount({
      care: care({ state: 'broken', broken: broken() }),
      entries: [entry(4311, at(2, 2, 14)), entry(4310, at(2, 2, 11)), entry(4309, at(2, 2, 4))],
    });
    await red();
    fireEvent.click(button('Show it'));
    const open = await screen.findByTestId('log-entry');
    expect(open.textContent).toContain(
      'What is wrongIt is not the one that was written. Somebody changed the database.',
    );
    expect(open.textContent).toContain('What to doCompare it with a backup. The entries before it are in order.');
    expect(open.textContent).toContain('Entry4,310');
    expect(within(open).queryByText('Around it')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show it' })).toBeNull();
    // the list starts just above the wrong entry, so that a long day still shows it
    const asked = http.get.mock.calls.filter(([url]) => url === '/projects/p1/ai/log').map(([, sent]) => sent.params);
    expect(asked).toContainEqual(expect.objectContaining({ since: at(2, 0), until: at(3, 0), before: 4314 }));
    fireEvent.click(within(open).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.activeElement).toBe(button('Show it')));
    expect(screen.queryByTestId('log-entry')).toBeNull();
  });

  it('shows the place of the missing entry between the two beside it', async () => {
    const missing = broken({ fault: 'missing', at: at(2, 2, 4), until: at(2, 2, 14), entryId: null });
    mount({
      care: care({ state: 'broken', broken: missing }),
      entries: [entry(4311, at(2, 2, 14)), entry(4309, at(2, 2, 4))],
    });
    await red();
    fireEvent.click(button('Show it'));
    const gap = await screen.findByTestId('log-gap');
    expect(within(gap).getByRole('heading').textContent).toBe('Entry 4,310 is missing here');
    expect(gap.textContent).toContain('02:04 to 02:14');
    expect(gap.textContent).toContain('It was written, and it is not there any more.');
    await waitFor(() => expect(screen.getAllByTestId('log-line')).toHaveLength(2));
    const rows = [...document.querySelectorAll('.lg-lines > li')];
    expect(rows.indexOf(gap.closest('li') as Element)).toBe(1);
    fireEvent.click(within(gap).getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('log-gap')).toBeNull();
  });
});

describe('how long the texts are kept', () => {
  it('asks, and empties nothing before the yes', async () => {
    mount({ care: care() });
    const part = await keepPart();
    expect(within(part).getByRole('heading').textContent).toBe('Nothing is deleted. Keep for 90 days?');
    expect(part.textContent).toContain('Until you answer, everything stays.');
    fireEvent.click(button('Empty after 90 days'));
    const question = await dialog();
    expect(within(question).getByRole('heading').textContent).toBe('Empty old texts after 90 days?');
    expect(question.textContent).toContain(
      'No text is older than 90 days now, so nothing is emptied today. The first is emptied on 30 December. This cannot be undone.',
    );
    expect(question.textContent).toContain('Refusals keep their text for 365 days.');
    expect(document.activeElement).toBe(within(question).getByRole('button', { name: 'Not now' }));
    fireEvent.click(within(question).getByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(http.patch).not.toHaveBeenCalled();
  });

  it('closes the question on Escape', async () => {
    mount({ care: care() });
    await keepPart();
    fireEvent.click(button('Empty after 90 days'));
    fireEvent.keyDown(await dialog(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(http.patch).not.toHaveBeenCalled();
  });

  it('offers four numbers, and 30 changes the card without saving', async () => {
    mount({ care: care() });
    await keepPart();
    fireEvent.click(listButton());
    const items = screen.getAllByRole('menuitemradio').map((i) => i.textContent);
    expect(items).toEqual(['30 days', '90 days✓', '180 days', '365 days']);
    expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: '30 days' }));
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('90 days✓');
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(listButton());
    pick('30 days');
    expect(screen.getByText('Nothing is deleted. Keep for 30 days?')).toBeTruthy();
    expect(document.activeElement).toBe(button('Empty after 30 days'));
    expect(http.patch).not.toHaveBeenCalled();
  });

  it('says how many go tonight, and saves what was agreed to', async () => {
    mount({ care: care(), preview: { wouldEmpty: 430, firstAt: null } });
    await keepPart();
    server.care = care({ keep: keep({ wouldEmpty: 430, firstAt: null }) });
    fireEvent.click(button('Empty after 90 days'));
    const question = await dialog();
    expect(question.textContent).toContain('430 entries are older than 90 days.');
    expect(question.textContent).toContain('Their text is emptied tonight and cannot come back.');
    fireEvent.click(within(question).getByRole('button', { name: 'Empty after 90 days' }));
    await screen.findByText('Texts are kept for 90 days');
    expect(http.patch).toHaveBeenCalledWith('/projects/p1/ai/log/retention', { days: 90, wouldEmpty: 430 });
    const part = await keepPart();
    expect(part.textContent).toContain(
      'You said yes on 14 October. 430 entries are older. Their text is emptied tonight at 03:00. Until then “Keep everything” keeps it. Refusals keep theirs for 365 days.',
    );
    expect(within(part).getByRole('status').textContent).toBe('Saved.');
    expect(document.activeElement).toBe(listButton());
  });

  it('asks again when the number is not the number any more', async () => {
    mount({ care: care() });
    await keepPart();
    fireEvent.click(button('Empty after 90 days'));
    const first = await dialog();
    server.preview = { wouldEmpty: 3, firstAt: null };
    http.patch.mockImplementationOnce(() =>
      Promise.reject(Object.assign(new Error('409'), { isAxiosError: true, response: { status: 409 } })),
    );
    fireEvent.click(within(first).getByRole('button', { name: 'Empty after 90 days' }));
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('3 entries are older than 90 days.'));
  });

  it('is busy while it saves', async () => {
    http.patch.mockImplementation(() => new Promise(() => {}));
    mount({ care: care() });
    await keepPart();
    fireEvent.click(button('Empty after 90 days'));
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Empty after 90 days' }));
    expect(off(button('Empty after 90 days'))).toBe(true);
  });

  it('says that nothing was saved, and offers to try again', async () => {
    http.patch.mockImplementation(() => Promise.reject(new Error('down')));
    mount({ care: care() });
    await keepPart();
    fireEvent.click(button('Empty after 90 days'));
    fireEvent.click(within(await dialog()).getByRole('button', { name: 'Empty after 90 days' }));
    await screen.findByText("Couldn't save this. Everything stays as it is.");
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(document.activeElement).toBe(button('Try again'));
  });

  it('is for an admin to decide', async () => {
    mount({ care: care({ canChange: false }) });
    const part = await keepPart();
    expect(off(button('Empty after 90 days'))).toBe(true);
    expect(off(listButton())).toBe(true);
    expect(part.textContent).toContain('Only an admin of this project can decide this. Until then everything stays.');
  });

  const yes = (patch: Partial<Keep> = {}) =>
    care({ keep: keep({ days: 90, confirmedBy: 'user', confirmedAt: at(14, 8), ...patch }) });

  it('says who said yes and when the first texts go', async () => {
    mount({ care: yes() });
    const part = await keepPart();
    expect(within(part).getByRole('heading').textContent).toBe('Texts are kept for 90 days');
    expect(part.textContent).toContain(
      'You said yes on 14 October. The first texts are emptied on 30 December. Refusals keep theirs for 365 days.',
    );
  });

  it('names the other admin who said yes, and the time of today', async () => {
    mount({ care: yes({ confirmedBy: 'An Nguyen', confirmedAt: at(14, 8, 19) }) });
    expect((await keepPart()).textContent).toContain('An Nguyen said yes at 08:19.');
  });

  it('takes a failed save back when the same person chooses in another window', async () => {
    http.patch.mockImplementation(() => Promise.reject(new Error('down')));
    mount({ care: yes() });
    await keepPart();
    pick('180 days');
    await screen.findByText("Couldn't save this. Everything stays as it is.");
    server.care = yes({ days: 30, confirmedAt: at(14, 9, 1) });
    await act(() => queries.invalidateQueries({ queryKey: logKeys.care('p1') }));
    await screen.findByText('Texts are kept for 30 days');
    expect(screen.queryByText("Couldn't save this. Everything stays as it is.")).toBeNull();
  });

  it('says when somebody else changes the choice while it is shown', async () => {
    mount({ care: yes() });
    await keepPart();
    server.care = yes({ confirmedBy: 'An Nguyen', confirmedAt: at(14, 9, 1) });
    await act(() => queries.invalidateQueries({ queryKey: logKeys.care('p1') }));
    await screen.findByText('Changed just now by An Nguyen.');
  });

  it('asks before the days get fewer', async () => {
    mount({ care: yes(), preview: { wouldEmpty: 910, firstAt: null } });
    await keepPart();
    pick('30 days');
    const question = await dialog();
    expect(within(question).getByRole('heading').textContent).toBe('Keep texts for 30 days instead of 90?');
    expect(question.textContent).toContain('910 entries are older than 30 days.');
    fireEvent.click(within(question).getByRole('button', { name: 'Empty after 30 days' }));
    await screen.findByText('Texts are kept for 30 days');
    expect(http.patch).toHaveBeenCalledWith('/projects/p1/ai/log/retention', { days: 30, wouldEmpty: 910 });
  });

  it('saves more days without a question', async () => {
    mount({ care: yes() });
    await keepPart();
    pick('180 days');
    await screen.findByText('Saved. What is emptied already does not come back.');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(http.patch).toHaveBeenCalledWith('/projects/p1/ai/log/retention', { days: 180, wouldEmpty: 0 });
  });

  it('keeps everything without a question, and asks before it empties again', async () => {
    mount({ care: yes() });
    await keepPart();
    pick('Keep everything');
    await screen.findByText('Every text is kept');
    expect(screen.getByText('Saved.')).toBeTruthy();
    expect((await keepPart()).textContent).toContain(
      'You chose this on 14 October. Nothing is emptied any more. What is emptied already does not come back.',
    );
    pick('90 days');
    expect(within(await dialog()).getByRole('heading').textContent).toBe('Empty old texts after 90 days?');
  });
});

it('the board announcing a change of the log refetches the check, not the pages being read', () => {
  const keys = keysFor(new Set(['log']));
  expect(keys).toContainEqual(['ailog', 'care']);
  expect(keys).not.toContainEqual(['ailog']);
  expect(keys).not.toContainEqual(['ailog', 'pages']);
});
