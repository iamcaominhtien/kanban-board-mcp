// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

import type { LogEntry, OneEntry } from '../../api/aiLog';
import { LogTab } from './LogTab';

const entry = (seq: number, patch: Partial<OneEntry> = {}): OneEntry => ({
  id: `aud_${seq}`,
  seq,
  memberId: 't1',
  memberName: 'Backend team',
  onBehalfOf: null,
  runId: null,
  runNumber: null,
  action: 'run_finished',
  target: `KAN-${seq}`,
  result: 'info',
  detail: {},
  createdAt: '2026-10-13T08:14:00Z',
  redactions: 0,
  ending: 'done',
  ...patch,
});

const priority = entry(5, {
  action: 'board_ai_priority',
  memberName: 'Board AI',
  memberId: null,
  result: 'done',
  detail: { reason: 'Nobody waits for it.', by: 'ai', change: { field: 'priority', old: 'critical', new: 'low' } },
  actionId: 'a1',
  canUndo: true,
  undoWhy: null,
});

const counts = (total: number) => ({ total, done: total, refused: 0, failed: 0, undone: 0, atWork: 0 });

interface Server {
  entries: LogEntry[];
  nextBefore?: number | null;
  full?: OneEntry;
  around?: LogEntry[];
}

function serve(state: Server) {
  http.get.mockImplementation((url: string, opts?: { params?: { before?: number } }) => {
    if (url === '/projects/p1/ai/teams') return Promise.resolve({ data: [{ id: 't1', name: 'Backend team' }] });
    if (url === '/projects/p1/ai/log') {
      const older = opts?.params?.before;
      return Promise.resolve({
        data: {
          entries: older ? [entry(1)] : state.entries,
          counts: counts(state.entries.length),
          nextBefore: older ? null : (state.nextBefore ?? null),
          you: 'user',
        },
      });
    }
    return Promise.resolve({
      data: { entry: state.full ?? state.entries[0], around: state.around ?? [], you: 'user' },
    });
  });
}

const openTicket = vi.fn();

function mount(state: Server) {
  serve(state);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <LogTab projectId="p1" onOpenTicket={openTicket} />
    </QueryClientProvider>,
  );
}

const asked = () => http.get.mock.calls.filter(([url]) => url === '/projects/p1/ai/log').map(([, o]) => o.params);
const lines = () => screen.queryAllByTestId('log-line').map((l) => l.textContent);
const card = () => screen.getByTestId('log-entry');

beforeEach(() => window.history.replaceState(null, '', '/'));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('the Log tab', () => {
  it('says each entry in one line with how it ended, and counts them', async () => {
    mount({ entries: [priority, entry(4, { ending: 'failed', action: 'run_failed' })] });
    await screen.findAllByTestId('log-line');
    expect(lines()[0]).toContain('Board AI lowered the priority of KAN-5');
    expect(lines()[0]).toContain('Done');
    expect(lines()[1]).toContain('Backend team failed a run on KAN-4');
    expect(lines()[1]).toContain('Failed');
    expect(screen.getByTestId('log-count').textContent).toContain('2 done');
    expect(screen.getByText('This is the first entry of this project.')).toBeTruthy();
  });

  it('asks the server for what the filters keep, puts it on the address, and clears it', async () => {
    mount({ entries: [entry(2)] });
    await screen.findAllByTestId('log-line');
    await screen.findByRole('option', { name: 'Backend team' });
    fireEvent.change(screen.getByLabelText('Who'), { target: { value: 't1' } });
    fireEvent.change(screen.getByLabelText('What'), { target: { value: 'runs' } });
    fireEvent.change(screen.getByLabelText('How it ended'), { target: { value: 'failed' } });
    fireEvent.change(screen.getByPlaceholderText('Type a key'), { target: { value: 'kan-2' } });
    await waitFor(() =>
      expect(asked().slice(-1)[0]).toMatchObject({ member: 't1', action: 'runs', result: 'failed', ticket: 'KAN-2' }),
    );
    expect(window.location.search).toContain('aiteam=log');
    expect(window.location.search).toContain('log_ticket=KAN-2');
    fireEvent.click(screen.getByRole('button', { name: 'Clear the filters' }));
    await waitFor(() => expect(window.location.search).not.toContain('member='));
  });

  it('opens on the filters of its address', async () => {
    window.history.replaceState(null, '', '/?proj=p1&aiteam=log&result=refused&log_ticket=KAN-9');
    mount({ entries: [] });
    expect(await screen.findByText('Nothing fits these filters')).toBeTruthy();
    expect(asked()[0]).toMatchObject({ result: 'refused', ticket: 'KAN-9' });
  });

  it('says what will come first when there is nothing yet', async () => {
    mount({ entries: [] });
    expect(await screen.findByText('No AI has done anything yet')).toBeTruthy();
  });

  it('offers to try again when the log cannot be loaded', async () => {
    mount({ entries: [entry(1)] });
    http.get.mockRejectedValue(new Error('down'));
    cleanup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <LogTab projectId="p1" onOpenTicket={openTicket} />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Couldn’t load the log.', { exact: false })).toBeTruthy();
    serve({ entries: [entry(1)] });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByTestId('log-line')).toHaveLength(1);
  });

  it('loads older entries on request', async () => {
    mount({ entries: [entry(3), entry(2)], nextBefore: 2 });
    fireEvent.click(await screen.findByRole('button', { name: 'Show older' }));
    await waitFor(() => expect(lines()).toHaveLength(3));
    expect(asked().slice(-1)[0]).toMatchObject({ before: 2 });
  });

  it('opens an entry with why, what changed and what was around it; Esc closes it', async () => {
    const run = entry(4, { action: 'run_queued', runId: 'r1', runNumber: 2, target: 'KAN-5' });
    mount({ entries: [priority], full: priority, around: [run] });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    const open = within(card());
    expect(open.getByText('Nobody waits for it.')).toBeTruthy();
    expect(open.getByText('Priority: Critical → Low')).toBeTruthy();
    expect(open.getByText('By itself. You allow this kind of change in Settings.')).toBeTruthy();
    expect(open.getByText('AI found it, and the board checked it.')).toBeTruthy();
    const names = Array.from(card().querySelectorAll('dt'), (dt) => dt.textContent);
    expect(names).toEqual(['Why', 'What changed', 'Who decided', 'How', 'Ticket']);
    expect(await open.findByText('Backend team started a run on KAN-5')).toBeTruthy();
    fireEvent.click(open.getByRole('button', { name: 'KAN-5' }));
    expect(openTicket).toHaveBeenCalledWith('KAN-5');
    expect(window.location.search).toContain('entry=aud_5');
    fireEvent.keyDown(card(), { key: 'Escape' });
    expect(screen.queryByTestId('log-entry')).toBeNull();
  });

  it('shows stored text as text, and says what was hidden', async () => {
    const hostile = entry(2, {
      action: 'ask_person',
      redactions: 1,
      detail: { question: '<img src=x onerror=alert(1)> or https://example.com?' },
    });
    mount({ entries: [hostile] });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    expect(within(card()).getByText('<img src=x onerror=alert(1)> or https://example.com?')).toBeTruthy();
    expect(card().querySelector('img, a')).toBeNull();
    expect(within(card()).getByText('1 secret hidden before this was written.')).toBeTruthy();
    expect(within(card()).getByText('Text only. Nothing in an entry can be clicked or run.')).toBeTruthy();
  });

  it('asks before an Undo stops a team, and only then stops it', async () => {
    http.post
      .mockRejectedValueOnce({ response: { status: 409, data: { detail: 'A team is at work. Confirm to stop.' } } })
      .mockResolvedValueOnce({ data: {} });
    mount({ entries: [priority], full: priority });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Stop the team' }));
    await waitFor(() => expect(http.post).toHaveBeenLastCalledWith('/board-ai/actions/a1/undo', { confirmed: true }));
    expect(await screen.findByText('Put back.', { exact: false })).toBeTruthy();
  });

  it('says that nothing was changed when somebody changed the field since', async () => {
    http.post.mockRejectedValue({ response: { status: 409, data: { detail: { reason: 'changed', by: 'Lan' } } } });
    mount({ entries: [priority], full: priority });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Changed by Lan since. Nothing was changed.')).toBeTruthy();
  });

  it('keeps Undo from somebody who only reads, with the reason in sight', async () => {
    const readOnly = { ...priority, canUndo: false, undoWhy: 'no_right' as const };
    mount({ entries: [readOnly], full: readOnly });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    const undo = await screen.findByRole('button', { name: 'Undo' });
    expect(undo.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(undo);
    expect(http.post).not.toHaveBeenCalled();
    expect(screen.getByText('You can read this project, not change it.')).toBeTruthy();
  });

  it('gives the focus to Undo when an entry opens, and back to its line when it closes', async () => {
    mount({ entries: [priority], full: priority });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    const undo = await screen.findByRole('button', { name: 'Undo' });
    await waitFor(() => expect(document.activeElement).toBe(undo));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('log-line')));
  });

  it('moves the focus to the first older entry that came in', async () => {
    mount({ entries: [entry(3), entry(2)], nextBefore: 2 });
    fireEvent.click(await screen.findByRole('button', { name: 'Show older' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getAllByTestId('log-line')[2]));
  });

  it('says that it is not connected, keeps the lines and turns off what cannot be done', async () => {
    mount({ entries: [entry(3)], nextBefore: 3 });
    await screen.findAllByTestId('log-line');
    fireEvent(window, new Event('offline'));
    expect(screen.getByText('This is what the board last said, at', { exact: false })).toBeTruthy();
    expect(lines()).toHaveLength(1);
    expect((screen.getByLabelText('Who') as HTMLSelectElement).disabled).toBe(true);
    const older = screen.getByRole('button', { name: 'Show older' });
    expect([older.getAttribute('aria-disabled'), older.title]).toEqual(['true', 'Not connected']);
    fireEvent(window, new Event('online'));
  });
});
