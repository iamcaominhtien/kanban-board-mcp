// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '../../types';
import type { Idea, IdeaAssumption } from '../../types/idea';
import { ToastProvider } from '../Toast';
import { IdeaPage } from './IdeaPage';
import { mentionedTickets } from './ideaLinks';

const h = vi.hoisted(() => ({
  idea: null as unknown,
  editor: vi.fn(),
  resolve: vi.fn(),
  setProject: vi.fn(),
  edit: vi.fn(),
  refs: vi.fn(),
  editors: [] as string[],
}));

vi.mock('../../api/ideas', async (original) => ({
  ...(await original<typeof import('../../api/ideas')>()),
  useIdea: (id: string) =>
    id === 'IDEA-gone'
      ? { data: undefined, isLoading: true, failureReason: { response: { status: 404 } }, refetch: vi.fn() }
      : { data: h.idea, isLoading: false, isError: false, refetch: vi.fn() },
  useResolveAssumption: () => ({ mutate: h.resolve, isPending: false }),
  useSetIdeaProject: () => ({ mutateAsync: h.setProject, isPending: false }),
  useEditIdeaPage: () => ({ mutate: h.edit, mutateAsync: h.edit, isPending: false }),
  usePageEditors: (_id: string, _typing: () => boolean, enabled: boolean) => ({
    data: enabled ? h.editors : undefined,
  }),
}));
vi.mock('../../api/tickets', async (original) => ({
  ...(await original<typeof import('../../api/tickets')>()),
  useTicket: (id: string) =>
    id === 'KAN-500'
      ? { data: undefined, isError: true }
      : { data: { id, status: id === 'KAN-6' ? 'done' : id === 'KAN-8' ? 'wont_do' : 'in_progress' } },
}));
vi.mock('../../api/projects', () => ({ useProjects: () => ({ data: PROJECTS }) }));
vi.mock('../../api/docs', async (original) => ({
  ...(await original<typeof import('../../api/docs')>()),
  useDocsTree: () => ({ data: [] }),
  useResolveTickets: (groups: { projectId: string; keys: string[] }[]) => {
    h.refs(groups);
    // the board knows every key but KAN-404
    return groups.flatMap((g) =>
      g.keys.filter((key) => key !== 'KAN-404').map((key) => ({ kind: 'ticket', status: 'ok', key, title: key })),
    );
  },
}));
vi.mock('../../api/ideaAi', async (original) => ({
  ...(await original<typeof import('../../api/ideaAi')>()),
  useIdeaAiStatus: () => ({ data: undefined }),
}));
vi.mock('./IdeaChat', () => ({ AskAiButton: () => null, AskAiShortcut: () => null, IdeaChat: () => null }));
vi.mock('./IdeaAiPanel', () => ({
  AiRailCard: () => null,
  ShapeButton: ({ onClick }: { onClick: () => void }) => <button onClick={onClick}>Shape</button>,
  ShapePanel: () => <textarea aria-label="draft" />,
  useSuggestOnKeep: () => vi.fn(),
}));
vi.mock('../docs/editor/DocsEditor', () => ({
  DocsEditor: (props: { bare?: boolean }) => {
    h.editor(props);
    return null;
  },
}));

const PROJECTS = [
  { id: 'p1', name: 'Kanban Board', prefix: 'KAN' },
  { id: 'p2', name: 'Mobile App', prefix: 'MOB' },
] as unknown as Project[];

const assumption = (a: Partial<IdeaAssumption>): IdeaAssumption => ({
  id: 'a1',
  text: 'They pay',
  status: 'untested',
  state: 'untested',
  impact: 'high',
  ai: false,
  evidence: [],
  at: '2026-12-01T00:00:00',
  ...a,
});

const now = new Date().toISOString();
function show(over: Partial<Idea>, readiness: Partial<Idea['readiness']> = {}) {
  const assumptions = over.assumptions ?? [];
  h.idea = {
    id: 'IDEA-1',
    projectId: 'p1',
    title: 'Cost on the card',
    stage: 'exploring',
    source: 'manual',
    sourceRef: {},
    body: '',
    tags: [],
    voters: [],
    createdBy: 'An',
    owner: null,
    commentCount: 0,
    logCount: 0,
    evidenceCount: 0,
    activityTrail: [],
    ticket: null,
    canEdit: true,
    createdAt: now,
    updatedAt: now,
    ...over,
    assumptions,
    readiness: {
      state: assumptions.length ? 'growing' : 'not_started',
      total: assumptions.length,
      validated: 0,
      testing: 0,
      untested: 0,
      disproved: 0,
      highOpen: 0,
      highDisproved: 0,
      nextId: null,
      ...readiness,
    },
  };
  const calls = { onPromote: vi.fn(), onOpenTicket: vi.fn() };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = () => (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <IdeaPage ideaId="IDEA-1" projects={PROJECTS} onBack={vi.fn()} onOpenIdea={vi.fn()} {...calls} />
      </ToastProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(page());
  /** The server's answer to a change: the same idea with other values. */
  const change = (to: Partial<Idea>) => {
    h.idea = { ...(h.idea as Idea), ...to };
    rerender(page());
  };
  return { ...calls, change };
}
it('says a deleted idea is gone, without waiting for more tries (gh-428)', () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <IdeaPage
          ideaId="IDEA-gone"
          projects={PROJECTS}
          onBack={vi.fn()}
          onOpenIdea={vi.fn()}
          onPromote={vi.fn()}
          onOpenTicket={vi.fn()}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
  expect(screen.getByText('This idea is not here any more')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const noButton = (name: string | RegExp) => expect(screen.queryByRole('button', { name })).toBeNull();

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  vi.stubGlobal('fetch', () => Promise.reject(new Error('no server in this test')));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('the idea page: the page itself', () => {
  afterEach(() => {
    h.editors = [];
  });

  it('says who else is editing the page, also to a viewer, and never on a closed idea (gh-408)', () => {
    h.editors = ['Linh Pham', 'user'];
    show({ canEdit: false });
    expect(screen.getByTestId('page-editors').textContent).toContain(
      'Linh Pham and Someone else are editing this page',
    );
    expect(screen.getByTestId('page-editors').textContent).toContain('You can keep reading.');
    cleanup();
    h.editors = ['Linh Pham'];
    show({});
    expect(screen.getByTestId('page-editors').textContent).toContain('Linh Pham is editing this page');
    cleanup();
    show({ stage: 'archived' });
    expect(screen.queryByTestId('page-editors')).toBeNull();
  });

  it('writes on a clean page, without the box and the toolbar of the Docs editor', () => {
    show({});
    expect(h.editor.mock.calls[0][0]).toMatchObject({ bare: true, readOnly: false });
  });

  it('leaves only Shape with AI and Promote beside the icons of an open tool, as drawn (gh-408)', () => {
    show({});
    button('More actions');
    fireEvent.click(screen.getByRole('button', { name: /^Research log/ }));
    noButton('Park');
    noButton('More actions');
    button('Promote');
    fireEvent.click(screen.getByRole('button', { name: /^Research log/ }));
    button('Park');
    // a menu that was open when the tool was opened does not come back with the page
    fireEvent.click(button('More actions'));
    screen.getByRole('menu');
    fireEvent.click(screen.getByRole('button', { name: /^Research log/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Research log/ }));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('offers Park unless the idea is parked already', () => {
    show({});
    button('Park');
    cleanup();
    show({ stage: 'parked' });
    noButton('Park');
  });
});

describe('the idea page: the state cards', () => {
  it('asks what a closed test showed, and sends the answer', () => {
    show({
      assumptions: [assumption({ testTicketId: 'KAN-5', state: 'testing' })],
      closedTests: [{ assumptionId: 'a1', ticketId: 'KAN-5' }],
    });
    const card = within(screen.getByTestId('test-result'));
    expect(screen.getByTestId('test-result').textContent).toContain('KAN-5 was closed');
    expect(screen.getByTestId('test-result').textContent).toContain('They pay');
    fireEvent.click(card.getByRole('button', { name: 'No, disproved' }));
    expect(h.resolve.mock.calls[0][0]).toEqual({ id: 'IDEA-1', assumptionId: 'a1', outcome: 'disproved' });
    card.getByRole('button', { name: 'Yes, validated' });
    card.getByRole('button', { name: 'Not sure yet' });
  });

  it('hands the keyboard on when an answered card goes away', async () => {
    const both = [assumption({ testTicketId: 'KAN-5' }), assumption({ id: 'a2', testTicketId: 'KAN-6' })];
    const [one, two] = ['a1', 'a2'].map((assumptionId, i) => ({ assumptionId, ticketId: `KAN-${5 + i}` }));
    const { change } = show({ assumptions: both, closedTests: [one, two] });
    const yes = () => screen.getAllByRole('button', { name: 'Yes, validated' })[0];
    yes().focus();
    fireEvent.click(yes());
    change({ closedTests: [two] });
    await waitFor(() => expect(document.activeElement).toBe(yes()));
    fireEvent.click(yes());
    change({ closedTests: [] });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('tab-page')));
  });

  it('does not ask a viewer, who cannot answer', () => {
    show({
      canEdit: false,
      assumptions: [assumption({})],
      closedTests: [{ assumptionId: 'a1', ticketId: 'KAN-5' }],
    });
    expect(screen.queryByTestId('test-result')).toBeNull();
    expect(screen.getByTestId('view-only').textContent).toContain('Only members can promote');
  });

  it('offers the three ways on when the ticket was dropped', () => {
    const { onPromote } = show({ formerTicketId: 'KAN-7', formerTicket: 'dropped' });
    const card = within(screen.getByTestId('ticket-lost'));
    card.getByText('KAN-7 was dropped');
    card.getByRole('button', { name: 'Park' });
    card.getByRole('button', { name: 'Archive' });
    fireEvent.click(card.getByRole('button', { name: 'Try again' }));
    expect(onPromote).toHaveBeenCalledTimes(1);
  });

  it('offers to promote again when the ticket was deleted', () => {
    const { onPromote } = show({ stage: 'ready', formerTicketId: 'KAN-7', formerTicket: 'deleted' });
    const card = within(screen.getByTestId('ticket-lost'));
    card.getByText('KAN-7 was deleted');
    card.getByText(/back to Ready/);
    fireEvent.click(card.getByRole('button', { name: 'Promote again' }));
    expect(onPromote).toHaveBeenCalledTimes(1);
  });

  it('says nothing about an old ticket that can still be the one', () => {
    show({ formerTicketId: 'KAN-7' });
    expect(screen.queryByTestId('ticket-lost')).toBeNull();
  });

  it('names the project of the ticket when it is not the project of the idea', () => {
    const ticket = { id: 'MOB-3', status: 'todo', projectId: 'p2' };
    show({ stage: 'building', ticket });
    expect(screen.getByTestId('promoted-card').textContent).toContain('in Mobile App');
    cleanup();
    show({ stage: 'building', ticket: { ...ticket, projectId: 'p1' } });
    expect(screen.getByTestId('promoted-card').textContent).not.toContain('in Kanban Board');
  });

  it('shows a shipped idea with its ticket and asks whether it worked', () => {
    const { onOpenTicket } = show({
      stage: 'shipped',
      shippedAt: now,
      ticket: { id: 'KAN-3', status: 'done', projectId: 'p1' },
    });
    const card = within(screen.getByTestId('shipped-card'));
    card.getByText('Did it work as expected?');
    fireEvent.click(card.getByRole('button', { name: 'Open the ticket' }));
    expect(onOpenTicket).toHaveBeenCalledWith('KAN-3');
  });

  it('after shipping, asks about each assumption that is still open', () => {
    show({
      stage: 'shipped',
      shippedAt: now,
      assumptions: [
        assumption({ id: 'a1', text: 'They pay', state: 'testing' }),
        assumption({ id: 'a2', text: 'They read it' }),
        assumption({ id: 'a3', text: 'Known', state: 'validated' }),
        assumption({ id: 'a4', text: 'Answered not sure' }),
      ],
      activityTrail: [
        { id: 't1', label: 'Not sure yet about “Answered not sure”', at: now, meta: { assumption: 'a4' } },
      ],
    });
    const open = within(screen.getByTestId('shipped-assumptions'));
    expect(open.getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(['They pay', 'They read it']);
    fireEvent.click(
      within(open.getByRole('group', { name: 'They read it' })).getByRole('button', { name: 'Disproved' }),
    );
    expect(h.resolve.mock.calls[0][0]).toEqual({ id: 'IDEA-1', assumptionId: 'a2', outcome: 'disproved' });
    act(() => h.resolve.mock.calls[0][1].onSuccess());
    expect(screen.getByText(/Disproved: They read it/)).toBeTruthy();
  });

  it('gives the keyboard to the next row once an answered one has gone', () => {
    const two = [assumption({ id: 'a1', text: 'They pay' }), assumption({ id: 'a2', text: 'They read it' })];
    const { change } = show({ stage: 'shipped', assumptions: two });
    const answer = () =>
      within(screen.getByRole('group', { name: 'They pay' })).getByRole('button', { name: 'Disproved' });
    answer().focus();
    fireEvent.click(answer());
    change({ assumptions: [{ ...two[0], state: 'disproved' }, two[1]] });
    expect(document.activeElement).toBe(
      within(screen.getByRole('group', { name: 'They read it' })).getByRole('button', { name: 'Disproved' }),
    );
  });
});

describe('the idea page: the side rail', () => {
  it('"Go to it" opens the assumption to test first', () => {
    show(
      { assumptions: [assumption({ id: 'a1', text: 'They pay' }), assumption({ id: 'a2', text: 'They read it' })] },
      { untested: 2, highOpen: 2, nextId: 'a2' },
    );
    fireEvent.click(button('Go to it'));
    const row = screen.getByTestId('assumption-a2');
    expect(row.className).toContain('is-row-target');
    expect(row.contains(document.activeElement)).toBe(true);
    expect(screen.getByTestId('assumption-a1').className).not.toContain('is-row-target');
  });

  it('while a key one is disproved, points at that one in the text and with the button', () => {
    show(
      {
        assumptions: [
          assumption({ id: 'a1', text: 'They read it' }),
          assumption({ id: 'a2', text: 'They pay', state: 'disproved' }),
        ],
      },
      { state: 'at_risk', untested: 1, disproved: 1, highOpen: 1, highDisproved: 1, nextId: 'a1' },
    );
    expect(screen.getByTestId('readiness-card').textContent).not.toContain('Start with');
    fireEvent.click(button('Go to it'));
    expect(screen.getByTestId('assumption-a2').className).toContain('is-row-target');
  });

  it('"Add an assumption" goes to the field that adds one', () => {
    show({});
    expect(screen.getByTestId('no-assumptions').textContent).toContain('Readiness stays Not started until you do.');
    fireEvent.click(button('Add an assumption'));
    expect(document.activeElement?.getAttribute('placeholder')).toBe('We believe …');
    // the field is open: only the side rail still offers to go to it
    expect(
      within(screen.getByTestId('assumptions-tab')).queryByRole('button', { name: 'Add an assumption' }),
    ).toBeNull();
  });

  it('keeps what is typed for the second assumption when the first one arrives', () => {
    const { change } = show({});
    fireEvent.click(button('Add an assumption'));
    fireEvent.change(screen.getByRole('textbox', { name: 'New assumption' }), { target: { value: 'They st' } });
    change({ assumptions: [assumption({})] });
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'New assumption' });
    expect(field.value).toBe('They st');
    expect(document.activeElement).toBe(field);
  });

  it('lists the tickets the page mentions, without the ones that have a row already or do not exist', () => {
    show({
      body: 'See KAN-12, KAN-404 and KAN-5, then KAN-12 again.',
      assumptions: [assumption({ testTicketId: 'KAN-5' })],
    });
    expect(h.refs).toHaveBeenLastCalledWith([{ projectId: 'p1', keys: ['KAN-12', 'KAN-404'] }]);
    expect(screen.getAllByText('related')).toHaveLength(1);
    button('KAN-12');
  });

  it('looks tickets up in the project of their key, so an idea that moved keeps its links', () => {
    show({ projectId: 'p2', body: 'KAN-12, MOB-3 and UTF-8, then KAN-2' });
    expect(h.refs).toHaveBeenLastCalledWith([
      { projectId: 'p1', keys: ['KAN-12', 'KAN-2'] },
      { projectId: 'p2', keys: ['MOB-3'] },
    ]);
    expect(screen.getAllByText('related').map((e) => e.previousSibling?.textContent)).toEqual([
      'KAN-12',
      'MOB-3',
      'KAN-2',
    ]);
    const { ticketProject } = h.editor.mock.lastCall![0];
    expect([ticketProject('KAN-1'), ticketProject('UTF-8')]).toEqual(['p1', undefined]);
  });

  it('marks a test ticket under Linked as closed by its status, also after the answer', () => {
    show({ assumptions: ['KAN-5', 'KAN-6'].map((testTicketId, i) => assumption({ id: `a${i}`, testTicketId })) });
    const dot = (name: string) => button(name).querySelector<HTMLElement>('.is-dot')!.style.background;
    expect([dot('KAN-5'), dot('KAN-6')]).toEqual(['rgb(232, 185, 58)', 'rgb(46, 111, 64)']);
  });

  it('cuts a long list of related tickets, and shows the rest when asked', () => {
    show({ body: Array.from({ length: 9 }, (_, i) => `KAN-${i + 20}`).join(' ') });
    expect(screen.getAllByText('related')).toHaveLength(6);
    fireEvent.click(button('Show all 9 related tickets'));
    expect(screen.getAllByText('related')).toHaveLength(9);
  });

  it('says that the effort is a guess of the AI only while it is', () => {
    const guess = (ai: boolean) => ({ id: String(ai), label: 'Effort guess: 2 days', at: now, ai });
    show({ effortGuess: '2 days', activityTrail: [guess(false), guess(true)] });
    screen.getByText('(AI estimate)');
    cleanup();
    show({ effortGuess: '2 days', activityTrail: [guess(true), guess(false)] });
    expect(screen.queryByText('(AI estimate)')).toBeNull();
  });

  it('does not say it twice for a guess saved with the mark in its words', () => {
    const guess = { id: 'g', label: 'Effort guess: L (AI estimate)', at: now, ai: true };
    show({ effortGuess: 'L (AI estimate)', activityTrail: [guess] });
    screen.getByText('L (AI estimate)');
    expect(screen.queryByText('(AI estimate)')).toBeNull();
  });
});

describe('changing the project', () => {
  it('"Choose a project" assigns only on Choose', async () => {
    h.setProject.mockResolvedValue({});
    show({ projectId: null });
    fireEvent.click(button('Choose a project'));
    const dialog = within(screen.getByRole('dialog', { name: 'Choose a project' }));
    expect(dialog.getByRole('button', { name: 'Choose' })).toHaveProperty('disabled', true);
    fireEvent.change(dialog.getByRole('combobox', { name: 'Project' }), { target: { value: 'p2' } });
    expect(h.setProject).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole('button', { name: 'Choose' }));
    expect(h.setProject).toHaveBeenCalledWith({ id: 'IDEA-1', projectId: 'p2' });
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('a move asks first, says what is cleared, and Cancel leaves the idea where it is', () => {
    show({});
    fireEvent.click(screen.getByTestId('project-pill'));
    fireEvent.click(screen.getByRole('option', { name: /Mobile App/ }));
    const dialog = within(screen.getByRole('dialog', { name: 'Move this idea' }));
    dialog.getByText(/AI suggestions and drafts made for the old project are cleared/);
    expect(dialog.getByRole('combobox', { name: 'To' })).toHaveProperty('value', 'p2');
    fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.setProject).not.toHaveBeenCalled();
  });

  it('keeps the dialog open with the reason when the server refuses', async () => {
    h.setProject.mockRejectedValue(new Error('boom'));
    show({ projectId: null });
    fireEvent.click(button('Choose a project'));
    fireEvent.change(screen.getByRole('combobox', { name: 'Project' }), { target: { value: 'p1' } });
    fireEvent.click(button('Choose'));
    await screen.findByText('boom');
    expect(screen.getByRole('dialog', { name: 'Choose a project' })).toBeTruthy();
  });
});

describe('where an idea came from', () => {
  const fromDoc = {
    source: 'doc' as const,
    sourceRef: { id: 'd1', label: 'AI limits', quote: 'Every run stops', url: '/?docs=d1' },
  };

  it('leads back to the place, and says nothing to press for an idea that was typed', () => {
    const asked = vi.fn();
    window.addEventListener('kanban:open-idea-source', asked);
    show(fromDoc);
    fireEvent.click(screen.getByTestId('open-source'));
    window.removeEventListener('kanban:open-idea-source', asked);
    expect((asked.mock.calls[0][0] as CustomEvent).detail).toMatchObject({ kind: 'doc', id: 'd1', label: 'AI limits' });
    cleanup();
    show({});
    expect(screen.queryByTestId('open-source')).toBeNull();
  });

  it('counts and lists the picture of the page as evidence', () => {
    show({ body: '![shot.png](/uploads/a.png)' });
    fireEvent.click(screen.getByRole('tab', { name: /^Evidence\s*1$/ }));
    expect(screen.getByRole('link', { name: 'shot.png' }).getAttribute('href')).toContain('/uploads/a.png');
    expect(screen.getByText(/not used by an assumption yet/)).toBeTruthy();
  });
});

describe('mentionedTickets', () => {
  it('reads each key once, in order', () => {
    expect(mentionedTickets('KAN-2 then KAN-1, KAN-2.\n- MOB-10')).toEqual(['KAN-2', 'KAN-1', 'MOB-10']);
  });

  it('leaves out code, addresses and longer names', () => {
    expect(mentionedTickets('`KAN-1` https://x.test/KAN-2 v-KAN-3 KAN-4-old\n```\nKAN-5\n```\nchữ KAN-6')).toEqual([
      'KAN-6',
    ]);
  });
});

describe('AI on the idea page (gh-407)', () => {
  const entry = (label: string, ai?: boolean) => ({ id: label, label, at: now, author: 'An', ai });

  it('page text the AI wrote has the AI chip until a person edits the text', () => {
    const { change } = show({ activityTrail: [entry('Page text edited with AI', true), entry('Stage: Exploring')] });
    screen.getByTestId('page-ai-chip');
    change({ activityTrail: [entry('Page text edited with AI', true), entry('Page text edited')] });
    expect(screen.queryByTestId('page-ai-chip')).toBeNull();
  });

  it('a shipped idea offers no Shape with AI: nothing could be added to it', () => {
    show({ stage: 'shipped' });
    expect(screen.queryByRole('button', { name: 'Shape' })).toBeNull();
  });
});

describe('small things of the idea page (gh-428)', () => {
  it('moves between the tabs with the arrow keys, and takes the keyboard along', () => {
    show({});
    const tab = (name: string) => screen.getByTestId(`tab-${name}`);
    tab('page').focus();
    fireEvent.keyDown(tab('page'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(tab('comments'));
    expect(tab('comments').getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(tab('comments'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tab('page'));
  });

  it('shows a test that will not be done in grey, and says when one cannot be loaded', () => {
    show({ assumptions: ['KAN-8', 'KAN-500'].map((testTicketId, i) => assumption({ id: `a${i}`, testTicketId })) });
    const dot = button('KAN-8').querySelector<HTMLElement>('.is-dot')!;
    expect(dot.style.background).toBe('rgb(154, 165, 160)');
    expect(screen.getByText('test · could not be loaded')).toBeTruthy();
  });

  it('starts the keyboard on Back when the control that opened the page is gone', () => {
    show({});
    expect(document.activeElement).toBe(button('Back to Idea Space'));
  });
});

describe('the idea page: who may change the Owner', () => {
  const why = 'Only a project admin or the Owner can change this.';
  const owner = (name = 'Nobody yet') => button(`Owner: ${name}. Change`) as HTMLButtonElement;
  const type = (value: string) => {
    fireEvent.click(owner());
    const field = screen.getByRole('textbox', { name: 'Owner' });
    fireEvent.change(field, { target: { value } });
    fireEvent.blur(field);
  };

  it('is off with a reason for someone who may not, and the other details stay on', () => {
    show({ owner: 'An', ownerLocked: true });
    expect(owner('An').disabled).toBe(true);
    expect(owner('An').getAttribute('aria-describedby')).toBe(screen.getByText(why).id);
    fireEvent.click(owner('An'));
    expect(screen.queryByRole('textbox', { name: 'Owner' })).toBeNull();
    expect((button(/^Effort guess:/) as HTMLButtonElement).disabled).toBe(false);
  });

  it('saves the new Owner of someone who may, with nothing said under it', () => {
    show({});
    expect(screen.queryByText(why)).toBeNull();
    type('Mia');
    expect(h.edit).toHaveBeenCalledWith({ id: 'IDEA-1', owner: 'Mia' }, expect.anything());
  });

  it('gives a viewer and a closed idea their own notice only', () => {
    show({ canEdit: false, ownerLocked: true });
    expect(owner().disabled).toBe(true);
    expect(screen.queryByText(why)).toBeNull();
    cleanup();
    show({ stage: 'archived', ownerLocked: true });
    expect(screen.queryByText(why)).toBeNull();
  });

  it('says why the server refused a change of Owner', async () => {
    const message = "Only a project admin or the idea's Owner can change the Owner.";
    h.edit.mockImplementationOnce((_change, options: { onError: (e: unknown) => void }) =>
      options.onError({ response: { status: 403, data: { detail: { code: 'owner_only', message } } } }),
    );
    show({});
    type('Mia');
    expect(await screen.findByText('Could not change the owner')).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
  });
});
