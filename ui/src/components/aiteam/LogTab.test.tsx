// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

import { NOT_THE_PAGES_BEING_READ, logKeys, type LogEntry, type OneEntry } from '../../api/aiLog';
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
    if (url === '/projects/p1/ai/log/check') return Promise.resolve({ data: CARE });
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

/** A log that was checked, with nobody's yes yet. */
const CARE = {
  state: 'ok',
  checkedAt: '2026-10-13T08:00:00Z',
  entries: 5,
  nextAt: '2026-10-14T08:00:00Z',
  failedAt: null,
  broken: null,
  keep: {
    days: null,
    suggested: 90,
    confirmedBy: null,
    confirmedAt: null,
    wouldEmpty: 0,
    firstAt: null,
    emptiedAt: null,
  },
  canChange: true,
  you: 'user',
};

const openTicket = vi.fn();
/** `CONFIRM_STOP` of the server (kb-assist, api/board_ai.rs). */
const CONFIRM_STOP = 'A team is at work. It stops only after you were asked once more. Send "confirmed".';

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
    expect(card().querySelector('.lg-change')?.textContent).toBe('Priority: Critical → Low');
    expect(open.getByText('By itself. You allow changes of priority in the settings of Board AI.')).toBeTruthy();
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

  it('shows old and new of the short fields an outside AI changed, and names the others', async () => {
    const changes = [
      { field: 'priority', old: 'medium', new: 'low' },
      { field: 'assignee', old: null, new: 'Mai' },
    ];
    const write = entry(2, {
      action: 'ticket_changed',
      detail: { fields: ['assignee', 'priority', 'title'], changes },
    });
    mount({ entries: [write], full: write });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    const shown = Array.from(card().querySelectorAll('.lg-changes > *'), (row) => row.textContent);
    expect(shown).toEqual(['Priority: Medium → Low', 'Given to: None → Mai', 'Title']);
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
      .mockRejectedValueOnce({ response: { status: 409, data: { detail: CONFIRM_STOP } } })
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

  it('keeps what an Undo answered when the list gets the new entry of the Undo', async () => {
    const state = { entries: [priority], full: priority };
    http.post.mockImplementation(() => {
      state.entries = [entry(6, { action: 'board_ai_priority', result: 'undone' }), priority];
      return Promise.resolve({ data: {} });
    });
    mount(state);
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.getAllByTestId('log-line')).toHaveLength(1));
    expect(within(card()).getByText('Put back.', { exact: false })).toBeTruthy();
  });

  it('says why an Undo was refused, and does not offer it again', async () => {
    http.post.mockRejectedValue({ response: { status: 409, data: { detail: { reason: 'answered' } } } });
    mount({ entries: [priority], full: priority });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Somebody answered this comment, so it stays.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('passes on the words of a refusal it has no sentence for', async () => {
    const detail = 'KAN-5 is in a release that is approved.';
    http.post.mockRejectedValue({ isAxiosError: true, response: { status: 409, data: { detail } } });
    mount({ entries: [priority], full: priority });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(
      await screen.findByText('The board says no: KAN-5 is in a release that is approved.', { exact: false }),
    ).toBeTruthy();
  });

  it('shows no "How" on a run that somebody stopped', async () => {
    const stopped = entry(2, { action: 'run_cancelled', detail: { by: 'user', reason: 'Stopped.' } });
    mount({ entries: [stopped] });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    expect(within(card()).queryByText('How')).toBeNull();
  });

  it('shows a link that was made as what changed', async () => {
    const link = { ...priority, action: 'board_ai_link', detail: { change: { link: { ticketId: 'KAN-8' } } } };
    mount({ entries: [link], full: link });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    expect(card().querySelector('.lg-change')?.textContent).toBe('Links: None → KAN-8');
    expect(within(card()).getByRole('button', { name: 'KAN-8' })).toBeTruthy();
  });

  it('keeps the key of a ticket that is gone, without a link to it', async () => {
    const gone = { ...priority, ticketGone: true, memberGone: true };
    mount({ entries: [gone], full: gone });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    expect(await screen.findByText('KAN-5 is not there any more. Its key stays here.')).toBeTruthy();
    expect(screen.getByText('This member is not in the project any more. The name stays here.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'KAN-5' })).toBeNull();
  });

  it('does not show the entry of another project that its address names', async () => {
    window.history.replaceState(null, '', '/?proj=p1&aiteam=log&entry=aud_9');
    mount({ entries: [entry(1)], full: entry(9, { projectId: 'p2' }) });
    await screen.findAllByTestId('log-line');
    await waitFor(() => expect(http.get).toHaveBeenCalledWith('/ai/log/aud_9'));
    expect(screen.queryByTestId('log-entry')).toBeNull();
  });

  it('says that an entry was put back when it is opened again, and offers no Undo', async () => {
    const undone = { ...priority, ending: 'undone' as const, canUndo: false, undoWhy: 'already_undone' as const };
    mount({ entries: [undone], full: undone });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    expect(await screen.findByText(/^Put back\./)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('offers no Undo on a ticket that is gone', async () => {
    const gone = { ...priority, ticketGone: true, canUndo: false };
    mount({ entries: [gone], full: gone });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    await screen.findByText('KAN-5 is not there any more. Its key stays here.');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('finds its filters and open entry again after a run was opened from it', async () => {
    const run = entry(2, { runId: 'run_1' });
    const first = mount({ entries: [run] });
    fireEvent.change(await screen.findByLabelText('What'), { target: { value: 'runs' } });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Open the run' }));
    first.unmount();
    mount({ entries: [run] });
    expect(await screen.findByTestId('log-entry')).toBeTruthy();
    expect((screen.getByLabelText('What') as HTMLSelectElement).value).toBe('runs');
  });

  it('is left alone when everything is asked for again', async () => {
    const client = new QueryClient();
    client.setQueryData(logKeys.pages('p1', {}), 1);
    client.setQueryData(logKeys.head('p1', {}), 1);
    await client.invalidateQueries(NOT_THE_PAGES_BEING_READ);
    expect(client.getQueryState(logKeys.pages('p1', {}))?.isInvalidated).toBe(false);
    expect(client.getQueryState(logKeys.head('p1', {}))?.isInvalidated).toBe(true);
  });

  it('lets "Put back" win over an Undo that seemed to fail', async () => {
    const state: Server = { entries: [priority], full: priority };
    mount(state);
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    http.post.mockImplementation(() => {
      state.full = { ...priority, canUndo: false, undoWhy: 'already_undone' };
      serve(state);
      return Promise.reject(new Error('the answer was lost'));
    });
    const undo = await screen.findByRole('button', { name: 'Undo' });
    await waitFor(() => expect(undo.getAttribute('aria-disabled')).toBe('false'));
    fireEvent.click(undo);
    expect(await screen.findByText('Put back.')).toBeTruthy();
    expect(screen.queryByText(/Couldn’t undo this/)).toBeNull();
  });

  it('shows how a line ended by the newest answer', async () => {
    const running = entry(2, { ending: 'at_work' });
    const state: Server = { entries: [running] };
    serve(state);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <LogTab projectId="p1" onOpenTicket={openTicket} />
      </QueryClientProvider>,
    );
    await screen.findAllByTestId('log-line');
    state.entries = [{ ...running, ending: 'done' }];
    await client.invalidateQueries({ queryKey: ['ailog', 'head'] });
    await waitFor(() => expect(lines()[0]).toContain('Done'));
  });

  it('shows the words of the team that a check-in kept', async () => {
    const said = {
      ...priority,
      action: 'board_ai_answer',
      result: 'refused',
      detail: { reason: 'I asked at 08:00. It answered at 08:02:', change: { answer: 'The tests still fail.' } },
      canUndo: false,
    };
    mount({ entries: [said], full: said });
    fireEvent.click((await screen.findAllByTestId('log-line'))[0]);
    expect(within(card()).getByText('The tests still fail.')).toBeTruthy();
  });
});
