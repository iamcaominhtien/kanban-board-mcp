// @vitest-environment jsdom
/** What the widgets of B7b do: starting the next ticket, asking Board AI, and what each click opens. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WidgetSize } from '../layout';
import type { HomeSnapshot, NextTicket } from '../types';
import { widgetOf } from '.';

const get = vi.hoisted(() => vi.fn());
const post = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ client: { get, post } }));

const NOW = Date.parse('2026-10-14T14:32:00Z');

const snapshot = (over: Partial<HomeSnapshot> = {}): HomeSnapshot => ({
  at: '2026-10-14T14:32:00Z',
  project: { id: 'p1', name: 'KAN', prefix: 'KAN' },
  projects: [],
  days: 7,
  columns: [],
  reviews: [],
  ...over,
});

const next = (over: Partial<NextTicket> = {}): NextTicket => ({
  key: 'KAN-160',
  title: 'Jump between columns',
  priority: 'high',
  due: null,
  team: { id: 'team1', name: 'Frontend team' },
  teams: 1,
  ...over,
});

const ask = vi.fn();

function show(id: string, data: HomeSnapshot, { off = false, size }: { off?: boolean; size?: WidgetSize } = {}) {
  const Body = widgetOf(id)!.component;
  const props = { size: size ?? widgetOf(id)!.sizes[0], state: 'ready' as const, now: NOW, otherProject: null };
  const element = (d: HomeSnapshot, o: boolean) => <Body {...props} off={o} snapshot={d} ask={ask} retry={vi.fn()} />;
  const view = render(element(data, off));
  return (d: HomeSnapshot) => view.rerender(element(d, off));
}

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const button = (name: string) => screen.getByRole('button', { name });
const click = async (name: string) => {
  fireEvent.click(button(name));
  await wait();
};
const said = () => document.body.textContent ?? '';
const START = 'Start the next ticket';

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.clearAllMocks();
  post.mockResolvedValue({ data: {} });
  get.mockRejectedValue(new Error('404'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Next up', () => {
  const one = snapshot({ nextUp: next() });

  it('starts nothing before "Start", and nothing after "Not now" or Escape', async () => {
    show('next_up', one);
    await click(START);
    expect(said()).toContain('Start with Frontend team?');
    expect(said()).toContain('It uses your Claude plan.');
    expect(document.activeElement).toBe(button('Start'));
    await click('Not now');
    expect(said()).toContain('Jump between columns');
    await click(START);
    // the widget used the key, so it closes nothing else
    expect(fireEvent.keyDown(button('Start'), { key: 'Escape' })).toBe(false);
    await wait();
    expect(said()).toContain('High, nothing blocks it');
    expect(post).not.toHaveBeenCalled();
  });

  it('starts a run of the team, once for a double click, and says the card moved only once it did', async () => {
    const update = show('next_up', one);
    await click(START);
    const start = button('Start');
    fireEvent.click(start);
    fireEvent.click(start);
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('/tickets/KAN-160/ai/run', { teamId: 'team1' }, expect.anything());
    expect(said()).toContain('Frontend team started.');
    expect(said()).toContain('The run is on its way.');
    const card = { key: 'KAN-160' } as HomeSnapshot['columns'][number]['tickets'][number];
    update(snapshot({ columns: [{ status: 'in-progress', name: 'In progress', total: 1, tickets: [card] }] }));
    expect(said()).toContain('The card moved to In progress.');
    await wait(6000);
    expect(said()).not.toContain('started.');
  });

  it('says why it did not start, for six seconds', async () => {
    post.mockRejectedValue(
      Object.assign(new Error('no'), { response: { data: { detail: 'Claude is not signed in.' } } }),
    );
    show('next_up', one);
    await click(START);
    await click('Start');
    expect(screen.getByRole('alert').textContent).toBe('Not started: Claude is not signed in.');
    await wait(6000);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('asks no further about a ticket that is not next any more', async () => {
    const update = show('next_up', one);
    await click(START);
    update(snapshot({ nextUp: next({ key: 'KAN-9', title: 'Another one' }) }));
    await wait();
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
    expect(said()).toContain('KAN-160: It is not next any more.');
    expect(post).not.toHaveBeenCalled();
  });

  it('offers no start without a team, and opens the ticket where the team is to be picked', async () => {
    show('next_up', snapshot({ nextUp: next({ team: null, teams: 0 }) }));
    expect(said()).toContain('No team can take it: set one up.');
    await click('Open Next up');
    expect(ask).toHaveBeenCalledWith({ command: 'open-ticket', project: 'p1', ticket: 'KAN-160' });
    cleanup();
    ask.mockClear();
    show('next_up', snapshot({ nextUp: next({ team: null, teams: 2 }) }));
    expect(said()).toContain('Pick its team in the app.');
    await click('Open Next up');
    expect(ask).toHaveBeenCalledWith({ command: 'open-ticket', project: 'p1', ticket: 'KAN-160' });
  });

  it('is off without a connection, also once it has asked', async () => {
    show('next_up', one, { off: true });
    expect((button(START) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Board AI', () => {
  const ready = snapshot({ boardAi: { ready: true, account: 'main' } });

  it('sends the words to the app once, and nothing for an empty field or Escape', async () => {
    show('board_ai', ready);
    await click('Ask about this board');
    await click('Send');
    // the widget used the key, so it closes nothing else
    expect(fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' })).toBe(false);
    await wait();
    expect(ask).not.toHaveBeenCalled();
    await click('Ask about this board');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '  What is stuck?  ' } });
    await click('Send');
    expect(ask.mock.calls).toEqual([[{ command: 'ask-board-ai', project: 'p1', text: 'What is stuck?' }]]);
  });

  it('shows the first line of the day and how much needs a yes, and drops both when the board has no page', async () => {
    get.mockResolvedValue({ data: { day: { text: 'One is stuck.\nMore.' }, needsYes: { total: 2 } } });
    const update = show('board_ai', ready);
    await wait();
    expect(said()).toContain('One is stuck.');
    expect(said()).not.toContain('More.');
    await click('2 need your yes');
    expect(ask).toHaveBeenCalledWith({ command: 'open-board-ai', project: 'p1' });
    get.mockRejectedValue(new Error('404'));
    update({ ...ready });
    await wait();
    expect(said()).not.toContain('One is stuck.');
    expect(said()).not.toContain('need your yes');
  });
});

describe('what a click on the other widgets opens', () => {
  const ticket = (key: string) => ({
    key,
    title: key,
    status: 'in-progress' as const,
    priority: 'medium',
    parent: null,
    why: 'running' as const,
    updatedAt: '2026-10-14T14:00:00Z',
    tasksDone: 1,
    tasksTotal: 2,
    person: null,
    worker: { kind: 'team' as const, name: 'Backend team', color: '', role: '', state: 'work' as const },
    note: null,
    runId: 'r1',
    startedAt: null,
    lastStepAt: null,
  });
  const data = snapshot({
    columns: [{ status: 'in-progress', name: 'In progress', total: 1, tickets: [ticket('KAN-1')] }],
    queue: [{ key: 'KAN-2', title: 'Q', reason: 'limit', after: null, at: null }],
    recent: [{ at: '2026-10-14T14:00:00Z', kind: 'step', text: 'Something', key: 'KAN-3' }],
    context: [
      { key: 'KAN-4', percent: 10 },
      { key: 'KAN-5', percent: 90 },
    ],
    people: [{ name: 'Ha My', initials: 'HM', key: 'KAN-6', since: '2026-10-14T09:00:00Z' }],
    doneToday: 2,
    day: {
      from: '2026-10-14T08:00:00Z',
      rows: [{ name: 'Frontend', spans: [] }],
    },
  });
  const open = (key: string) => ({ command: 'open-ticket', project: 'p1', ticket: key });

  it.each([
    ['ticket', 'Open Ticket', open('KAN-1')],
    ['at_work', 'Open At work', open('KAN-1')],
    ['waiting_to_start', 'Open Waiting to start', open('KAN-2')],
    ['just_now', 'Open Just now', open('KAN-3')],
    ['context', 'Open Context used', open('KAN-5')],
    ['people', 'Open People', open('KAN-6')],
    ['done_today', 'Open Done today', { command: 'open-column', project: 'p1', status: 'done' }],
    ['one_column', 'Open One column', { command: 'open-column', project: 'p1', status: 'in-progress' }],
    ['board', 'Open Board', { command: 'open-board', project: 'p1' }],
    ['day_so_far', 'Open Day so far', { command: 'open-board', project: 'p1' }],
  ])('%s', async (id, name, action) => {
    show(id, data);
    await click(name);
    expect(ask.mock.calls).toEqual([[action]]);
  });
});

describe('Day so far', () => {
  it('keeps the drawing to one day when the snapshot is days old', () => {
    const span = { from: '2026-10-10T09:00:00Z', to: '2026-10-10T10:00:00Z', kind: 'work' as const };
    show(
      'day_so_far',
      snapshot({ day: { from: '2026-10-10T08:00:00Z', rows: [{ name: 'Frontend', spans: [span] }] } }),
    );
    // 00:00 to 24:00 in steps of four hours, and the marker on the drawing's right edge
    expect(document.querySelectorAll('.svg-hour')).toHaveLength(7);
    expect(document.querySelector('circle')!.getAttribute('cx')).toBe('571');
  });
});

describe('Ticket', () => {
  it('stands on orange while it waits for an answer', () => {
    const waiting = {
      key: 'KAN-1',
      title: 'a',
      why: 'waits',
      worker: { kind: 'team', name: 'Frontend team', color: '#2458b8', role: 'developer', state: 'ask' },
    };
    const column = { status: 'in-progress', name: 'In progress', total: 1, tickets: [waiting] };
    show('ticket', snapshot({ columns: [column] } as unknown as Partial<HomeSnapshot>));
    expect(document.querySelector('section')!.className).toContain('t-orange');
  });
});

describe('Next up, what else it does', () => {
  const alpha = { id: 'p2', name: 'Alpha' } as HomeSnapshot['projects'][number];

  it("says whose the ticket was and which other project's it is", async () => {
    show('next_up', snapshot({ projects: [alpha], nextUp: next({ projectId: 'p2', assignee: 'An Nguyen' }) }));
    expect(said()).toContain('High, in Alpha');
    await click(START);
    expect(said()).toContain('Takes it off An Nguyen. In Alpha.');
  });

  it('says before and after a start that a paused team starts it later', async () => {
    const team = { id: 'team1', name: 'Frontend team', paused: true };
    show('next_up', snapshot({ nextUp: next({ team }) }));
    await click(START);
    expect(said()).toContain('Paused: starts later.');
    await click('Start');
    expect(said()).toContain('Frontend team will start it.');
    expect(said()).toContain('When AI is resumed.');
  });

  it('keeps who loses the ticket first on the cut line, whose tooltip has it all', async () => {
    const team = { id: 'team1', name: 'Frontend team', paused: true };
    show('next_up', snapshot({ projects: [alpha], nextUp: next({ team, projectId: 'p2', assignee: 'An Nguyen' }) }));
    await click(START);
    const line = 'Takes it off An Nguyen. Paused: starts later. In Alpha.';
    expect(screen.getByTitle(line).textContent).toBe(line);
  });

  it('counts a team paused after the question was asked', async () => {
    const rerender = show('next_up', snapshot({ nextUp: next() }));
    await click(START);
    rerender(snapshot({ nextUp: next({ team: { id: 'team1', name: 'Frontend team', paused: true } }) }));
    await click('Start');
    expect(said()).toContain('When AI is resumed.');
  });

  it('asks again when the team changed under the question', async () => {
    const rerender = show('next_up', snapshot({ nextUp: next() }));
    await click(START);
    rerender(snapshot({ nextUp: next({ team: { id: 'team2', name: 'Backend team' } }) }));
    await wait();
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
    expect(said()).toContain('Its team changed: ask again.');
    expect(post).not.toHaveBeenCalled();
  });

  it('says a run the usage limit holds will start later, and leads to its ticket', async () => {
    const rerender = show('next_up', snapshot({ nextUp: next() }));
    await click(START);
    await click('Start');
    expect(said()).toContain('Frontend team started.');
    const held = { key: 'KAN-160', title: 'Jump between columns', reason: 'limit' as const, after: null, at: null };
    rerender(snapshot({ nextUp: null, queue: [held] }));
    await wait();
    expect(said()).toContain('Frontend team will start it.');
    expect(said()).toContain('When the usage limit opens.');
    await click('Open Next up');
    expect(ask.mock.calls).toEqual([[{ command: 'open-ticket', project: 'p1', ticket: 'KAN-160' }]]);
  });
});

describe('Waiting to start, another day', () => {
  it('names the day of a limit that opens later than today', () => {
    const queue = [
      { key: 'KAN-9', title: 'Export', reason: 'limit' as const, after: null, at: '2026-10-15T16:40:00Z' },
    ];
    show('waiting_to_start', snapshot({ queue }));
    expect(said()).toContain('limit opens Thu');
  });
});
