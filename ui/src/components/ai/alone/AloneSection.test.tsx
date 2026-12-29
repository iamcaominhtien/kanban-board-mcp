// @vitest-environment jsdom
/** One test for each state of design/detail/states.json for `drive.settings.*`. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AloneAccount, AloneSettings } from '../../../types/aiAlone';

const http = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));
const events = vi.hoisted(() => ({ tell: (_data: string) => undefined as void }));
vi.mock('../../../hooks/sseEvents', () => ({
  subscribeSSE: (listener: (data: string) => void) => {
    events.tell = listener;
    return () => undefined;
  },
}));

import { AloneSection } from './AloneSection';

const account = (over: Partial<AloneAccount> = {}): AloneAccount => ({
  key: 'acc_1',
  name: 'main',
  signedIn: true,
  keepFiveHour: 25,
  keepWeek: 10,
  usage: { fiveHour: { used: 62, resetsAt: null }, sevenDay: { used: 41, resetsAt: null }, readAt: null },
  fresh: true,
  rests: null,
  ...over,
});
const settings = (over: Partial<AloneSettings> = {}): AloneSettings => ({
  accounts: [account()],
  questionWaitMinutes: 10,
  maxTickets: 1,
  canChange: true,
  mayDecide: { decides: ['Names'], defaults: ['Goes on'] },
  mayDecideDefaults: { decides: ['Names'], defaults: ['Goes on'] },
  morningNote: '08:00',
  baseBranch: 'main',
  ...over,
});

const board: { now: AloneSettings; down: boolean } = { now: settings(), down: false };
let client: QueryClient;
async function show(now: AloneSettings) {
  board.now = now;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AloneSection projectId="kan" />
    </QueryClientProvider>,
  );
  await screen.findByLabelText(/Wait for my answer/);
}
const words = () => document.body.textContent ?? '';
const field = (name: RegExp) => screen.getByLabelText(name) as HTMLInputElement;
const FIVE = /of the 5 hours/;
const WEEK = /of the week/;
const WAIT = /Wait for my answer/;
const TICKETS = /Tickets at a time/;
const type = (name: RegExp, value: string) => fireEvent.change(field(name), { target: { value } });
const button = (name: string) => screen.getByRole('button', { name });
const bars = () => screen.getAllByRole('img').map((bar) => bar.getAttribute('aria-label'));

beforeEach(() => {
  board.down = false;
  http.get.mockImplementation(async () => {
    if (board.down) throw new Error('down');
    return { data: board.now };
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  onlineManager.setOnline(true);
});

it('normal: the four values, and the used and the kept part of each limit', async () => {
  await show(settings());
  expect([FIVE, WEEK, WAIT, TICKETS].map((f) => field(f).value)).toEqual(['25', '10', '10', '1']);
  expect(bars()).toEqual(['62% used, the team stops above 75%', '41% used, the team stops above 90%']);
  expect(words()).toContain('62% used now · 25% kept for you · the team stops above 75%');
  expect(words()).toContain(
    'The two limits count for the Claude account “main”; the other two for this project. A change counts from the next start.',
  );
  expect(words()).toContain('0 means always wait.');
});

it('edited, saving, saved: only what was typed is sent, and the bar follows it', async () => {
  await show(settings());
  type(FIVE, '10');
  expect(bars()[0]).toBe('62% used, the team stops above 90%');
  let done: (v: unknown) => void = () => undefined;
  http.patch.mockReturnValue(new Promise((resolve) => (done = resolve)));
  fireEvent.click(button('Save'));
  await waitFor(() => expect(button('Save').getAttribute('aria-busy')).toBe('true'));
  expect(http.patch).toHaveBeenCalledTimes(1);
  expect(http.patch.mock.calls[0][0]).toBe('/projects/kan/ai/alone');
  expect(JSON.parse(JSON.stringify(http.patch.mock.calls[0][1]))).toEqual({
    accounts: [{ key: 'acc_1', keepFiveHour: 10 }],
  });
  board.now = settings({ accounts: [account({ keepFiveHour: 10 })] });
  await act(async () => done({ data: board.now }));
  expect(words()).toContain('Saved. It counts from the next start.');
  type(TICKETS, '2');
  expect(words()).not.toContain('Saved.');
});

it('Enter saves, Esc gives the stored values back', async () => {
  await show(settings());
  type(WAIT, '30');
  fireEvent.keyDown(field(WAIT), { key: 'Escape' });
  await waitFor(() => expect(field(WAIT).value).toBe('10'));
  type(WAIT, '20');
  http.patch.mockResolvedValue({ data: settings({ questionWaitMinutes: 20 }) });
  fireEvent.submit(field(WAIT).form!);
  await waitFor(() => expect(words()).toContain('Saved.'));
  expect(JSON.parse(JSON.stringify(http.patch.mock.calls[0][1]))).toEqual({ questionWaitMinutes: 20 });
});

it.each([
  [FIVE, '95', 'Type a number from 0 to 90.'],
  [WEEK, '', 'Type a number from 0 to 90.'],
  [WAIT, '600', 'Type a number from 0 to 240.'],
  [WAIT, '1.5', 'Type a number from 0 to 240.'],
  [TICKETS, '3', 'Type 1 or 2.'],
])('wrong, wrong_wait: %s with “%s”', async (name, value, said) => {
  await show(settings());
  type(name, value);
  expect(screen.getByRole('alert').textContent).toBe(said);
  expect(field(name).getAttribute('aria-invalid')).toBe('true');
  expect(button('Save').title).toBe('Correct the number first');
  // the bar keeps the last saved value
  expect(bars()[0]).toBe('62% used, the team stops above 75%');
  fireEvent.click(button('Save'));
  fireEvent.submit(field(name).form!);
  expect(http.patch).not.toHaveBeenCalled();
});

it('failed: what was typed stays, and Try again has the focus and saves it', async () => {
  await show(settings());
  type(FIVE, '10');
  http.patch.mockRejectedValue(new Error('down'));
  fireEvent.click(button('Save'));
  await waitFor(() => expect(words()).toContain("Couldn't save. Nothing was changed."));
  expect(document.activeElement).toBe(button('Try again'));
  expect(field(FIVE).value).toBe('10');
  http.patch.mockResolvedValue({ data: settings({ accounts: [account({ keepFiveHour: 10 })] }) });
  fireEvent.click(button('Try again'));
  await waitFor(() => expect(words()).toContain('Saved.'));
});

it('a value the board refuses: its words, which name the field and the account', async () => {
  await show(settings());
  type(FIVE, '10');
  const detail = 'keep_five_hour of main: type a number from 0 to 90.';
  http.patch.mockRejectedValue({ isAxiosError: true, response: { status: 422, data: { detail } } });
  fireEvent.click(button('Save'));
  await waitFor(() => expect(words()).toContain(detail));
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});

it('wait_always', async () => {
  await show(settings({ questionWaitMinutes: 0 }));
  expect(words()).toContain('The team always waits for your answer.');
});

it('an old reading: the week holds until its reset, the 5 hours are not known', async () => {
  const usage = { fiveHour: { used: 62, resetsAt: null }, sevenDay: { used: 93, resetsAt: null }, readAt: null };
  const rests = { window: 'seven_day' as const, used: 93, keep: 10, until: null };
  await show(settings({ accounts: [account({ fresh: false, usage, rests })] }));
  expect(bars()).toEqual(['No reading', '93% used, the team stops above 90%']);
});

it('no_reading: an old reading is none', async () => {
  await show(settings({ accounts: [account({ fresh: false })] }));
  expect(words()).toContain('Until there is a reading, the team goes on.');
  expect(words()).toContain('No reading · 25% kept for you · the team stops above 75%');
  expect(bars()).toEqual(['No reading', 'No reading']);
});

it('over: until when nothing new starts', async () => {
  const until = new Date();
  until.setHours(23, 59, 0, 0);
  const rests = { window: 'five_hour' as const, used: 80, keep: 25, until: until.toISOString() };
  await show(settings({ accounts: [account({ rests })] }));
  expect(words()).toContain('No new ticket starts until 23:59.');
});

it('accounts: each with its own two limits, the other two once', async () => {
  const work = account({ key: 'acc_2', name: 'work', keepFiveHour: 40, keepWeek: 20 });
  await show(settings({ accounts: [account(), work, account({ key: 'acc_3', name: 'old', signedIn: false })] }));
  const heads = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
  expect(heads).toEqual(['Claude account “main”', 'Claude account “work”', 'This project']);
  const [, second] = screen.getAllByLabelText(FIVE);
  fireEvent.change(second, { target: { value: '50' } });
  http.patch.mockResolvedValue({ data: board.now });
  fireEvent.click(button('Save'));
  expect(JSON.parse(JSON.stringify(http.patch.mock.calls[0][1]))).toEqual({
    accounts: [{ key: 'acc_2', keepFiveHour: 50 }],
  });
  await waitFor(() => expect(words()).toContain('Saved.'));
});

it("no_account, and the computer's own login has no made-up name", async () => {
  await show(settings({ accounts: [account({ signedIn: false })] }));
  expect(words()).toContain('No Claude account is signed in. The two limits show once one is.');
  expect(screen.queryByLabelText(FIVE)).toBeNull();
  expect(field(TICKETS).value).toBe('1');
  cleanup();
  await show(settings({ accounts: [account({ key: 'local', name: 'local' })] }));
  expect(words()).toContain("The two limits count for this computer's own Claude login; the other two for");
});

it('loading, load_failed: Try again asks once more', async () => {
  board.down = true;
  board.now = settings();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } })}>
      <AloneSection projectId="kan" />
    </QueryClientProvider>,
  );
  expect(words()).toContain('Loading');
  await waitFor(() => expect(words()).toContain("Couldn't load the settings."));
  board.down = false;
  fireEvent.click(button('Try again'));
  await screen.findByLabelText(WAIT);
});

it('offline: nothing can be typed or saved, what was last said stays', async () => {
  await show(settings());
  board.down = true;
  await act(() => client.invalidateQueries());
  await waitFor(() => expect(words()).toMatch(/Not connected\. This is what the board last said, at \d\d:\d\d\./));
  expect(field(FIVE).readOnly).toBe(true);
  expect(button('Save').title).toBe('Not connected');
});

it('changed: names who, for ten seconds, and what was typed stays', async () => {
  await show(settings());
  type(WAIT, '30');
  board.now = settings({ accounts: [account({ keepFiveHour: 40 })] });
  vi.useFakeTimers({ shouldAdvanceTime: true });
  act(() => events.tell(JSON.stringify({ type: 'ai.alone', project_id: 'kan', by: 'Ha Nguyen' })));
  await waitFor(() => expect(words()).toContain('Changed by Ha Nguyen just now.'));
  expect(field(FIVE).value).toBe('40');
  expect(field(WAIT).value).toBe('30');
  // the ten seconds are counted from an effect: let it run first
  await act(async () => undefined);
  act(() => void vi.advanceTimersByTime(10_000));
  expect(words()).not.toContain('Changed by');
  // one's own save is no news
  board.now = settings();
  act(() => events.tell(JSON.stringify({ type: 'ai.alone', project_id: 'kan', by: 'user' })));
  await waitFor(() => expect(field(FIVE).value).toBe('25'));
  expect(words()).not.toContain('Changed by');
});

it('no_right: the fields cannot be typed in', async () => {
  await show(settings({ canChange: false }));
  expect(words()).toContain('You can read this project, not change it.');
  expect(field(FIVE).readOnly).toBe(true);
  expect(button('Save').title).toBe('You can read this project, not change it.');
});

it('the rules page opens over the settings and “Change the time” comes back to the waiting field', async () => {
  await show(settings());
  fireEvent.click(button('What AI may do without you'));
  expect(screen.getByRole('dialog', { name: 'What AI may do without you' })).toBeTruthy();
  fireEvent.click(button('Change the time'));
  await waitFor(() => expect(document.activeElement).toBe(field(WAIT)));
  expect(screen.queryByRole('dialog')).toBeNull();
});
