// @vitest-environment jsdom
/** `drive.start.*` of design/detail/states.json: the buttons that start a run ask when the ticket waits for another. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Ticket } from '../../../types';
import type { AiTeam, BoardRun } from '../../../types/ai';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));

const schedules = vi.hoisted(() => ({ openEditor: vi.fn(), viewForTicket: vi.fn() }));
vi.mock('../../schedules/SchedulesContext', () => ({ useSchedules: () => schedules }));

import { ToastProvider } from '../../Toast';
import { AiBoardContext } from '../aiUi';
import { AssignStartPopover } from '../AssigneePicker';
import { CardAiFooter, RunHeaderButton } from '../RunPanel';
import { RunButtons } from '../RunView';

const team = { id: 't1', name: 'Frontend team', kind: 'ai', color: 'green', roles: [] } as unknown as AiTeam;
const ticket = (over: Partial<Ticket> = {}) =>
  ({
    id: 'KAN-207',
    title: 'A link opens the same filters',
    projectId: 'kan',
    status: 'todo',
    assignee: 't1',
    blockedBy: ['KAN-205'],
    ...over,
  }) as unknown as Ticket;

/** What the board answers: the release of the ticket, and the status of each blocker. */
const board: { release: unknown; statuses: Record<string, string>; members: unknown[] } = {
  release: null,
  statuses: {},
  members: [],
};
const opened = vi.fn();
const assigned = vi.fn();
const cancelled = vi.fn();

function show(what: React.ReactNode, runsByTicket: Map<string, BoardRun> = new Map()) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AiBoardContext.Provider
        value={{ projectId: 'kan', members: new Map([['t1', team]]), runsByTicket, settings: null }}
      >
        <ToastProvider>{what}</ToastProvider>
      </AiBoardContext.Provider>
    </QueryClientProvider>,
  );
}
const showHead = (t = ticket()) => show(<RunHeaderButton ticket={t} active={false} onClick={opened} />);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const RUN = 'Run Frontend team';
const QUESTION = 'KAN-207 waits for KAN-205. Start anyway?';
const starts = () => http.post.mock.calls.filter(([url]) => url === '/tickets/KAN-207/ai/run').length;

beforeEach(() => {
  board.release = {
    key: 'KAN-200',
    version: '5.12',
    state: 'running',
    ticketState: 'waiting',
    waitsFor: [{ key: 'KAN-205', here: true }],
  };
  board.statuses = { 'KAN-205': 'in-progress', 'KAN-206': 'todo' };
  board.members = [];
  http.get.mockImplementation(async (url: string) => {
    if (url === '/tickets/KAN-207/release') return { data: board.release };
    if (url.endsWith('/members')) return { data: board.members };
    const status = board.statuses[url.replace('/tickets/', '')];
    if (status) return { data: { status } };
    if (url.startsWith('/tickets/')) throw Object.assign(new Error('gone'), { response: { status: 404 } });
    return { data: { items: [] } };
  });
  http.post.mockResolvedValue({ data: {} });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
});

it('asks, names the blocker, and Cancel has the focus and starts nothing', async () => {
  showHead();
  fireEvent.click(button(RUN));
  const window = await screen.findByRole('dialog', { name: QUESTION });
  expect(window.textContent).toContain('KAN-205 has not joined the release and is not Done yet.');
  expect(document.activeElement).toBe(button('Cancel'));
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(starts()).toBe(0);
});

it('no_right: a person who may only read sees why Run is off', async () => {
  localStorage.setItem('kanbanActor', 'Vi');
  board.members = [{ id: 'm1', name: 'Vi', kind: 'person', role: 'viewer' }];
  showHead();
  expect(await screen.findByText('You can read this project, not change it.')).toBeTruthy();
  expect(button(RUN).getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(button(RUN));
  expect(starts()).toBe(0);
});

it('starting, started: Run turns until the board has it, then the run opens', async () => {
  let done: (v: unknown) => void = () => undefined;
  http.post.mockReturnValue(new Promise((resolve) => (done = resolve)));
  showHead();
  fireEvent.click(button(RUN));
  await screen.findByRole('dialog', { name: QUESTION });
  fireEvent.click(button('Start anyway'));
  expect(screen.queryByRole('dialog')).toBeNull();
  await waitFor(() => expect(button(RUN).getAttribute('aria-busy')).toBe('true'));
  fireEvent.click(button(RUN));
  expect(starts()).toBe(1);
  await act(async () => done({ data: {} }));
  expect(opened).toHaveBeenCalled();
});

it('failed: says so beside the button, and Try again starts without asking again', async () => {
  http.post.mockRejectedValue(new Error('down'));
  showHead();
  fireEvent.click(button(RUN));
  await screen.findByRole('dialog', { name: QUESTION });
  fireEvent.click(button('Start anyway'));
  expect((await screen.findByRole('alert')).textContent).toContain("Couldn't start it. Nothing was changed.");
  expect(document.activeElement).toBe(button('Try again'));
  http.post.mockResolvedValue({ data: {} });
  fireEvent.click(button('Try again'));
  await waitFor(() => expect(opened).toHaveBeenCalled());
  expect(screen.queryByRole('alert')).toBeNull();
});

it('starts at once when nothing holds it up, and asks the board nothing without a blocker', async () => {
  board.release = { ...(board.release as object), waitsFor: [] };
  showHead();
  fireEvent.click(button(RUN));
  await waitFor(() => expect(starts()).toBe(1));
  cleanup();
  vi.clearAllMocks();
  showHead(ticket({ blockedBy: [] }));
  fireEvent.click(button(RUN));
  await waitFor(() => expect(starts()).toBe(1));
  expect(http.get.mock.calls.some(([url]) => url === '/tickets/KAN-207/release')).toBe(false);
});

it('a ticket in no release: the first blocker that is not done, and a deleted one holds up nothing', async () => {
  board.release = null;
  board.statuses = { 'KAN-205': 'done', 'KAN-206': 'todo' };
  showHead(ticket({ blockedBy: ['KAN-1', 'KAN-205', 'KAN-206'] }));
  fireEvent.click(button(RUN));
  const window = await screen.findByRole('dialog', { name: 'KAN-207 waits for KAN-206. Start anyway?' });
  expect(window.textContent).toContain('KAN-206 is not Done yet.');
  expect(window.textContent).not.toContain('release');
});

it('no_right: Run says why it is off', async () => {
  localStorage.setItem('kanbanActor', 'Vy Tran');
  board.members = [{ id: 'm1', name: 'Vy Tran', role: 'viewer', kind: 'human' }];
  showHead();
  await waitFor(() => expect(button(RUN).getAttribute('aria-disabled')).toBe('true'));
  expect(button(RUN).title).toBe('You can read this project, not change it.');
  fireEvent.click(button(RUN));
  expect(starts()).toBe(0);
});

it('the menu beside Run asks too, closes, and offers no start to a person who may only read', async () => {
  showHead();
  fireEvent.click(button('Run options'));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Run now' }));
  expect(screen.queryByRole('menu')).toBeNull();
  await screen.findByRole('dialog', { name: QUESTION });
  expect(starts()).toBe(0);
  cleanup();
  localStorage.setItem('kanbanActor', 'Vy Tran');
  board.members = [{ id: 'm1', name: 'Vy Tran', role: 'viewer', kind: 'human' }];
  showHead();
  await screen.findByText(/You can read this project/);
  fireEvent.click(button('Run options'));
  const items = screen.getAllByRole('menuitem').map((item) => item.textContent);
  expect(items).toEqual([' Schedule a run…', ' View schedules for this ticket']);
});

it('the menu beside Run schedules a run of this ticket with its team, and shows its schedules', () => {
  const pick = (name: RegExp) => {
    fireEvent.click(button('Run options'));
    fireEvent.click(screen.getByRole('menuitem', { name }));
    expect(screen.queryByRole('menu')).toBeNull();
  };
  showHead();
  pick(/Schedule a run/);
  expect(schedules.openEditor).toHaveBeenCalledWith({ ticketId: 'KAN-207', memberId: 't1' });
  expect(schedules.viewForTicket).not.toHaveBeenCalled();
  pick(/View schedules/);
  expect(schedules.viewForTicket).toHaveBeenCalledWith('KAN-207');
  expect(schedules.openEditor).toHaveBeenCalledTimes(1);
});

it('the dot on Run pulses while the AI works, rests while it waits for you, and is not there in the queue', () => {
  const dot = (state: string) => {
    cleanup();
    show(
      <RunHeaderButton ticket={ticket()} active={false} onClick={opened} />,
      new Map([['KAN-207', { id: 'r1', ticketId: 'KAN-207', state } as unknown as BoardRun]]),
    );
    const last = button('Run options').nextElementSibling;
    return last && { pulses: last.classList.contains('ai-pulse') };
  };
  expect(dot('running')).toEqual({ pulses: true });
  expect(dot('starting')).toEqual({ pulses: true });
  expect(dot('needs_input')).toEqual({ pulses: false });
  expect(dot('queued')).toBeNull();
  expect(dot('done')).toBeNull();
});

it('the button on the card asks too', async () => {
  show(<CardAiFooter ticket={ticket()} />);
  fireEvent.click(button(/^Run/));
  await screen.findByRole('dialog', { name: QUESTION });
  fireEvent.click(button('Start anyway'));
  await waitFor(() => expect(starts()).toBe(1));
});

const failedRun = () =>
  new Map([['KAN-207', { runId: 'r1', state: 'failed', ticketId: 'KAN-207' } as unknown as BoardRun]]);

it('Retry on the card asks too', async () => {
  show(<CardAiFooter ticket={ticket()} />, failedRun());
  fireEvent.click(button('Retry'));
  await screen.findByRole('dialog', { name: QUESTION });
  expect(http.post).not.toHaveBeenCalled();
  fireEvent.click(button('Start anyway'));
  await waitFor(() => expect(http.post.mock.calls[0]?.[0]).toBe('/ai/runs/r1/retry'));
});

it('no_right: the buttons on the card are off, say why, and start nothing', async () => {
  localStorage.setItem('kanbanActor', 'Vy Tran');
  board.members = [{ id: 'm1', name: 'Vy Tran', role: 'viewer', kind: 'human' }];
  for (const [name, runs] of [
    ['Retry', failedRun()],
    [/^Run/, new Map()],
  ] as const) {
    show(<CardAiFooter ticket={ticket()} />, runs);
    await waitFor(() => expect(button(name).getAttribute('aria-disabled')).toBe('true'));
    expect(button(name).title).toBe('You can read this project, not change it.');
    fireEvent.click(button(name));
    expect(await screen.findByText('You can read this project, not change it.')).toBeTruthy();
    expect(http.post).not.toHaveBeenCalled();
    cleanup();
  }
});

it('Assign & start asks too, and Esc closes only the question; Assign only does not ask', async () => {
  show(<AssignStartPopover ticket={ticket()} member={team} onDone={assigned} onCancel={cancelled} />);
  fireEvent.click(button('Assign & start'));
  await screen.findByRole('dialog', { name: QUESTION });
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(cancelled).not.toHaveBeenCalled();
  fireEvent.click(button('Assign & start'));
  await screen.findByRole('dialog', { name: QUESTION });
  fireEvent.click(button('Start anyway'));
  await waitFor(() => expect(assigned).toHaveBeenCalledWith(true));
  fireEvent.click(screen.getByTestId('assign-choice-only'));
  fireEvent.click(button('Assign'));
  expect(assigned).toHaveBeenLastCalledWith(false);
});

it('the button of a run that failed asks too: what its ticket waits for is read first', async () => {
  const get = http.get.getMockImplementation()!;
  http.get.mockImplementation(async (url: string) => (url === '/tickets/KAN-207' ? { data: ticket() } : get(url)));
  show(<RunButtons run={{ id: 'run-1', state: 'failed', ticketId: 'KAN-207' }} />);
  fireEvent.click(button('Retry'));
  await screen.findByText(QUESTION);
  expect(http.post).not.toHaveBeenCalled();
  fireEvent.click(button('Start anyway'));
  await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
});
