// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));
vi.mock('./IdeaPage', () => ({ IdeaPage: () => null }));

import type { IdeaRow, IdeaStage } from '../../types/idea';
import type { Project } from '../../types';
import { ToastProvider } from '../Toast';
import { IdeaSpace, carryScope, loadScope } from './IdeaSpace';

const projects: Project[] = [
  { id: 'p1', name: 'Kanban Board', prefix: 'KAN', color: '#AACC2E', ticketCounter: 0 },
  { id: 'p2', name: 'Mobile App', prefix: 'MOB', color: '#5BB8F5', ticketCounter: 0 },
];

const row = (n: number, stage: IdeaStage, over: Partial<IdeaRow> = {}): IdeaRow =>
  ({
    id: `IDEA-${n}`,
    projectId: 'p1',
    title: `Idea ${n}`,
    stage,
    source: 'manual',
    sourceRef: {},
    tags: [],
    activityTrail: [],
    createdAt: new Date().toISOString(),
    voters: [],
    warnings: [],
    assumptions: [],
    readiness: { state: 'not_started', total: 0, validated: 0, testing: 0, disproved: 0 },
    ticket: null,
    canEdit: true,
    updatedAt: new Date().toISOString(),
    ...over,
  }) as unknown as IdeaRow;

const assumption = (id: string, text: string, state: string, over = {}) =>
  ({ id, text, state, impact: 'high', evidence: [], ...over }) as unknown as IdeaRow['assumptions'][number];

const stages = { inbox: 1, exploring: 2, ready: 0, building: 0, parked: 1, shipped: 0, archived: 3 };
const bucket = { stages, active: 3, total: 7 };

let rows: IdeaRow[] = [];
/** The projects the server has counts for: those with an idea. */
let counted: string[] = [];
const ok = (data: unknown) => Promise.resolve({ data });
/** What the last call of the list route asked for, beside the Inbox (read only to say what has waited too long). */
const asked = () =>
  http.get.mock.calls
    .filter(([u, o]) => String(u).endsWith('/space') && String(o.params.stage) !== 'inbox')
    .slice(-1)[0][1].params as Record<string, unknown>;

function open(currentProjectId = 'p1', onOpenTicket = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = (id: string) => (
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <IdeaSpace projects={projects} currentProjectId={id} onOpenTicket={onOpenTicket} />
      </ToastProvider>
    </QueryClientProvider>
  );
  const r = render(view(currentProjectId));
  return { ...r, onOpenTicket, goTo: (id: string) => r.rerender(view(id)) };
}
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const pickScope = (name: RegExp) => {
  fireEvent.click(screen.getByTestId('idea-switcher'));
  fireEvent.click(screen.getByRole('menuitemradio', { name }));
};

beforeEach(() => {
  localStorage.clear();
  counted = projects.map((p) => p.id);
  for (const f of Object.values(http)) f.mockReset();
  rows = [row(1, 'exploring', { tags: ['ai'] }), row(2, 'parked'), row(3, 'archived'), row(4, 'inbox')];
  http.get.mockImplementation((url: string) => {
    if (url.endsWith('/counts')) {
      const each = projects.filter((p) => counted.includes(p.id)).map((p) => ({ ...bucket, projectId: p.id }));
      return ok({ all: bucket, none: bucket, projects: each, totalInbox: 1 });
    }
    if (url.endsWith('/space')) return ok(rows);
    if (url === '/projects') return ok(projects);
    if (url === '/tickets/KAN-5')
      return ok({ id: 'KAN-5', projectId: 'p1', title: 'Ask 3 members', status: 'in-progress', assignee: 'm1' });
    if (url === '/projects/p1/members') return ok([{ id: 'm1', name: 'Tuan Vo' }]);
    return Promise.reject(new Error(`no answer for ${url}`));
  });
});
afterEach(cleanup);

describe('where Idea Space opens', () => {
  it('opens on the current project, whatever project was looked at before', async () => {
    open('p1');
    pickScope(/^Mobile App/);
    expect(screen.getByTestId('idea-switcher').textContent).toContain('Mobile App');
    cleanup();
    open('p1');
    expect(screen.getByTestId('idea-switcher').textContent).toContain('Kanban Board');
  });

  it('opens on the ideas with no project when there is no project at all', () => {
    expect(loadScope('')).toEqual({ scope: 'none' });
  });

  it('remembers All projects until the current project changes', () => {
    open('p1');
    pickScope(/^All projects/);
    cleanup();
    expect(loadScope('p1')).toEqual({ scope: 'all' });
    expect(loadScope('p2')).toEqual({ scope: 'project', projectId: 'p2' });
  });

  it('keeps All projects when a test ticket of another project is opened from here', () => {
    open('p1');
    pickScope(/^All projects/);
    cleanup();
    carryScope('p1', 'p2');
    expect(loadScope('p2')).toEqual({ scope: 'all' });
  });

  it('ignores the scope an older version saved', () => {
    localStorage.setItem('ideaSpaceScope', JSON.stringify({ scope: 'project', projectId: 'p2' }));
    expect(loadScope('p1')).toEqual({ scope: 'project', projectId: 'p1' });
    localStorage.setItem('ideaSpaceScope', 'not json');
    expect(loadScope('p1')).toEqual({ scope: 'project', projectId: 'p1' });
  });

  it('follows the app to another project while it is open', () => {
    const v = open('p1');
    v.goTo('p2');
    expect(screen.getByTestId('idea-switcher').textContent).toContain('Mobile App');
  });
});

describe('the list', () => {
  it('shows a 0 on a stage without ideas and names its dropdowns beside them', async () => {
    open();
    expect(await screen.findByRole('button', { name: 'Ready 0' })).toBeTruthy();
    const source = screen.getByRole('combobox', { name: 'Source' }) as HTMLSelectElement;
    expect(source.selectedOptions[0].text).toBe('All');
    const sort = screen.getByRole('combobox', { name: 'Sort' }) as HTMLSelectElement;
    expect(sort.selectedOptions[0].text).toBe('Readiness');
  });

  it('shows 0 on every stage of a project the server has no counts for, because it has no ideas', async () => {
    counted = ['p2'];
    rows = [];
    open('p1');
    for (const name of ['Active 0', 'Exploring 0', 'Ready 0', 'Archived 0'])
      expect(await screen.findByRole('button', { name })).toBeTruthy();
  });

  it('keeps the tag picked in the menu when no idea has it any more, and offers the way back', async () => {
    open();
    await screen.findByRole('option', { name: 'ai' });
    rows = [];
    fireEvent.change(screen.getByRole('combobox', { name: 'Tag' }), { target: { value: 'ai' } });
    await screen.findByRole('heading', { name: 'No idea matches' });
    expect((screen.getByRole('combobox', { name: 'Tag' }) as HTMLSelectElement).value).toBe('ai');
    fireEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }));
    expect((screen.getByRole('combobox', { name: 'Tag' }) as HTMLSelectElement).value).toBe('');
  });

  it('says why an archived idea was put away, and counts the tags it does not show (gh-408)', async () => {
    rows = [
      row(1, 'archived', {
        archiveReason: 'not_now',
        archiveNote: 'wait for v5',
        tags: ['a', 'b', 'c', 'd', 'e', 'f'],
      }),
    ];
    open();
    const first = await screen.findByTestId('idea-row-IDEA-1');
    expect(first.textContent).toContain('Not now · wait for v5');
    expect(within(first).getByText('+2').getAttribute('title')).toBe('e, f');
  });

  it('offers Assign in the No project list, and says where the idea went', async () => {
    rows = [row(1, 'exploring', { projectId: null }), row(2, 'exploring', { projectId: null, canEdit: false })];
    http.put.mockImplementation(() => ok({}));
    open();
    pickScope(/^No project/);
    const first = await screen.findByTestId('idea-row-IDEA-1');
    // someone who may not edit the idea is not offered what the server would refuse
    expect(within(screen.getByTestId('idea-row-IDEA-2')).queryByRole('button', { name: 'Assign' })).toBeNull();
    fireEvent.click(within(first).getByRole('button', { name: 'Assign' }));
    await within(first).findByRole('option', { name: 'Mobile App (MOB)' });
    fireEvent.change(within(first).getByRole('combobox', { name: 'Project' }), { target: { value: 'p2' } });
    await waitFor(() => expect(http.put).toHaveBeenCalledWith(expect.any(String), { projectId: 'p2' }));
    await screen.findByText(/^Moved to Mobile App/);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(http.put).toHaveBeenLastCalledWith(expect.any(String), { projectId: null }));
  });

  it('scrolls to the row the keys reach, not to a row that is clicked', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    rows = [row(1, 'exploring'), row(2, 'exploring')];
    open();
    fireEvent.focus(await screen.findByTestId('idea-row-IDEA-2'));
    expect(scroll).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('idea-row-IDEA-1').getAttribute('aria-selected')).toBe('true');
  });

  it('puts the keyboard back on Assign after Esc', async () => {
    rows = [row(1, 'exploring', { projectId: null })];
    open();
    pickScope(/^No project/);
    fireEvent.click(await screen.findByRole('button', { name: 'Assign' }));
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Project' }), { key: 'Escape' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Assign' }));
    // the row leaves the list and comes back while you type a search: the keyboard stays in the search
    const search = screen.getByRole('textbox', { name: 'Search ideas' });
    const all = rows;
    search.focus();
    rows = [];
    fireEvent.change(search, { target: { value: 'sharex' } });
    await screen.findByText('No idea matches');
    rows = all;
    fireEvent.change(search, { target: { value: 'share' } });
    await screen.findByRole('button', { name: 'Assign' });
    expect(document.activeElement).toBe(search);
  });

  it('does not move an idea while the arrow keys look for a project', async () => {
    rows = [row(1, 'exploring', { projectId: null })];
    http.put.mockImplementation(() => ok({}));
    open();
    pickScope(/^No project/);
    const first = await screen.findByTestId('idea-row-IDEA-1');
    fireEvent.click(within(first).getByRole('button', { name: 'Assign' }));
    await within(first).findByRole('option', { name: 'Mobile App (MOB)' });
    const menu = within(first).getByRole('combobox', { name: 'Project' });
    for (const id of ['p1', 'p2']) {
      fireEvent.keyDown(menu, { key: 'ArrowDown' });
      fireEvent.change(menu, { target: { value: id } });
    }
    expect(http.put).not.toHaveBeenCalled();
    expect(within(first).getByRole('button', { name: 'Move' })).toBeTruthy();
    fireEvent.keyDown(menu, { key: 'Enter' });
    await waitFor(() => expect(http.put).toHaveBeenCalledWith(expect.any(String), { projectId: 'p2' }));
  });
});

describe('filters stay with the view that shows them', () => {
  it('Stages has only the Archived control, and is not narrowed by the filters of the list', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: /^Parked/ }));
    await waitFor(() => expect(asked().stage).toEqual(['parked']));
    fireEvent.change(screen.getByRole('combobox', { name: 'Source' }), { target: { value: 'doc' } });
    tab('Stages');
    await waitFor(() => expect(asked()).toMatchObject({ stage: undefined, source: undefined, tag: undefined }));
    expect(screen.queryByRole('combobox', { name: 'Source' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Parked/ })).toBeNull();
    await screen.findByTestId('idea-card-IDEA-1');
    expect(screen.queryByTestId('stage-col-archived')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Archived 3' }));
    expect(within(screen.getByTestId('stage-col-archived')).getByTestId('idea-card-IDEA-3')).toBeTruthy();
    tab('List');
    expect((screen.getByRole('combobox', { name: 'Source' }) as HTMLSelectElement).value).toBe('doc');
  });

  it('Stages explains only Ready and Building, and a card counts who wants it', async () => {
    rows = [row(1, 'exploring', { voters: ['A', 'B', 'C', 'D'] })];
    open();
    tab('Stages');
    const card = await screen.findByTestId('idea-card-IDEA-1');
    expect(within(card).getByTitle('Wanted by A, B, C, D').textContent).toBe('4');
    expect([...document.querySelectorAll('.is-col-hint')].map((e) => e.textContent)).toEqual([
      'Everything that matters has been tested.',
      'Promoted. Follows the ticket.',
    ]);
  });
});

describe('the matrix', () => {
  beforeEach(() => {
    rows = [
      row(1, 'exploring', {
        assumptions: [
          assumption('a', 'They pay', 'testing', {
            testTicketId: 'KAN-5',
            evidence: [
              { kind: 'comment', ref: 'c1', title: '' },
              { kind: 'comment', ref: 'c2', title: '' },
              { kind: 'file', ref: 'shot.png', title: '' },
            ],
          }),
          assumption('b', 'They stay', 'disproved'),
        ],
      }),
      row(2, 'shipped', { assumptions: [assumption('c', 'It ships', 'validated')] }),
    ];
  });

  it('asks for every stage but Archived, and narrows to one', async () => {
    open();
    tab('Matrix');
    await waitFor(() =>
      expect(asked().stage).toEqual(['inbox', 'exploring', 'ready', 'building', 'parked', 'shipped']),
    );
    expect(await screen.findAllByTestId('matrix-dot')).toHaveLength(3);
    const pick = screen.getByRole('combobox', { name: 'Ideas in the matrix' }) as HTMLSelectElement;
    expect(pick.selectedOptions[0].text).toBe('All open ideas');
    fireEvent.change(pick, { target: { value: 'shipped' } });
    expect(screen.getAllByTestId('matrix-dot')).toHaveLength(1);
    fireEvent.change(pick, { target: { value: 'parked' } });
    fireEvent.click(screen.getByRole('button', { name: 'Clear search and filters' }));
    expect(screen.getAllByTestId('matrix-dot')).toHaveLength(3);
  });

  it('draws what is open left of the middle and what is settled right of it, disproved in red', async () => {
    open();
    tab('Matrix');
    const dot = async (name: RegExp) => screen.findByRole('button', { name });
    expect(parseFloat((await dot(/^They pay/)).style.left)).toBeLessThan(50);
    const disproved = await dot(/^They stay/);
    expect(parseFloat(disproved.style.left)).toBeGreaterThan(50);
    expect(disproved.style.backgroundColor).toBe('rgb(196, 67, 42)');
    expect(parseFloat((await dot(/^It ships/)).style.left)).toBeGreaterThan(50);
  });

  it('says what evidence there is and shows the test ticket, which opens', async () => {
    const { onOpenTicket } = open();
    tab('Matrix');
    fireEvent.click(await screen.findByRole('button', { name: /^They pay/ }));
    const side = screen.getByRole('complementary', { name: 'Selected assumption' });
    expect(within(side).getByText('2 comments, 1 picture')).toBeTruthy();
    expect(within(side).getByText('Testing')).toBeTruthy();
    await within(side).findByText('In progress · Tuan Vo');
    fireEvent.click(within(side).getByRole('button', { name: /KAN-5 Ask 3 members/ }));
    expect(onOpenTicket).toHaveBeenCalledWith('KAN-5');
    // the ticket opened on its board; Idea Space opens again where it was left, once, and only on that project
    cleanup();
    open('p2');
    expect(screen.getByRole('tab', { name: 'List' }).getAttribute('aria-selected')).toBe('true');
    tab('Matrix');
    fireEvent.click(await screen.findByRole('button', { name: /^They pay/ }));
    fireEvent.click(await screen.findByRole('button', { name: /KAN-5 Ask 3 members/ }));
    cleanup();
    open();
    expect((await screen.findByRole('button', { name: /^They pay/ })).getAttribute('aria-pressed')).toBe('true');
    cleanup();
    open();
    expect(screen.getByRole('tab', { name: 'List' }).getAttribute('aria-selected')).toBe('true');
  });

  it('keeps the colour and the place of an idea when a search leaves out the ideas before it', async () => {
    open();
    tab('Matrix');
    const look = async () => {
      const { left, backgroundColor } = (await screen.findByRole('button', { name: /^It ships/ })).style;
      return { left, backgroundColor };
    };
    const before = await look();
    rows = rows.slice(1);
    fireEvent.change(screen.getByRole('textbox', { name: 'Search ideas' }), { target: { value: 'ships' } });
    await waitFor(() => expect(screen.getAllByTestId('matrix-dot')).toHaveLength(1));
    expect(await look()).toEqual(before);
  });

  it('says so when the ideas that match have no assumptions', async () => {
    open();
    tab('Matrix');
    await screen.findAllByTestId('matrix-dot');
    rows = [row(5, 'exploring')];
    fireEvent.change(screen.getByRole('textbox', { name: 'Search ideas' }), { target: { value: 'reorder' } });
    expect(await screen.findByText('The ideas that match have no assumptions yet.')).toBeTruthy();
  });

  it('shows only the key of a ticket that cannot be read', async () => {
    const answer = http.get.getMockImplementation()!;
    http.get.mockImplementation((url: string) =>
      url === '/tickets/KAN-5'
        ? Promise.reject(Object.assign(new Error('404'), { response: { status: 404 } }))
        : answer(url),
    );
    open();
    tab('Matrix');
    fireEvent.click(await screen.findByRole('button', { name: /^They pay/ }));
    await screen.findByText('This ticket is gone, or you cannot see it.');
    expect((screen.getByTestId('ticket-card') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('an empty view that knows where the ideas are (gh-390, K10 and K11)', () => {
  it('says ideas are waiting in Triage and opens it', async () => {
    rows = [];
    open();
    pickScope(/^No project/);
    expect(await screen.findByText(/1 idea is waiting in Triage/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Triage' }));
    await waitFor(() => expect(screen.queryByText(/waiting in Triage\./)).toBeNull());
  });

  it('says a list whose ideas are all archived has them, and shows them', async () => {
    // the Active list comes back empty; what the Archived filter asks for is the archived one
    rows = [];
    stages.inbox = 0;
    open();
    expect(await screen.findByText(/3 ideas are archived/)).toBeTruthy();
    rows = [row(3, 'archived')];
    fireEvent.click(screen.getByRole('button', { name: 'Show archived' }));
    expect(await screen.findByText('IDEA-3')).toBeTruthy();
    stages.inbox = 1;
  });

  it('points a Stages search that finds only an Inbox idea to Triage', async () => {
    rows = [row(3, 'inbox')];
    open();
    tab('Stages');
    fireEvent.change(screen.getByPlaceholderText(/Search/), { target: { value: 'cache' } });
    expect(await screen.findByText(/1 idea in Triage matches/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Triage' }));
    await waitFor(() => expect(screen.queryByText(/idea in Triage matches/)).toBeNull());
  });

  it('points a Stages search that finds only archived ideas to them', async () => {
    rows = [row(3, 'archived')];
    open();
    tab('Stages');
    fireEvent.change(screen.getByPlaceholderText(/Search/), { target: { value: 'cache' } });
    expect(await screen.findByText(/1 archived idea matches/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show archived' }));
    expect(screen.getByTestId('stage-col-archived').textContent).toContain('IDEA-3');
  });
});

describe('small faults of the views (gh-390)', () => {
  const search = () =>
    fireEvent.change(screen.getByPlaceholderText(/Search/), {
      target: { value: 'cache' },
    });

  it('does not count an archived search result among the active ideas', async () => {
    rows = [row(3, 'archived')];
    open();
    expect(await screen.findByText(/3 active ideas.*· 1 archived in these results/)).toBeTruthy();
    cleanup();
    rows = [row(1, 'exploring')];
    open();
    await screen.findByText('IDEA-1');
    expect(screen.queryByText(/archived in these results/)).toBeNull();
  });

  it('says in Matrix that a search finds archived ideas, and shows them in the list', async () => {
    const usual = http.get.getMockImplementation()!;
    // the matrix asks for the stages it draws; only the question about the others finds the archived idea
    http.get.mockImplementation((url: string, o?: { params: { stage?: unknown } }) => {
      if (url.endsWith('/space') && !String(o!.params.stage).includes('archived')) return ok([]);
      return usual(url, o);
    });
    rows = [row(3, 'archived')];
    open();
    tab('Matrix');
    search();
    expect(await screen.findByText(/1 archived idea matches/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show archived' }));
    expect(await screen.findByText('IDEA-3')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'List' }).getAttribute('aria-selected')).toBe('true');
    expect(String(asked().stage)).toBe('archived');
  });

  it('points an empty Stages to the ideas waiting in Triage', async () => {
    rows = [];
    open();
    pickScope(/^No project/);
    tab('Stages');
    expect(await screen.findByText(/1 idea is waiting in Triage/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Triage' }));
    await waitFor(() => expect(screen.queryByText(/waiting in Triage\./)).toBeNull());
  });
});
