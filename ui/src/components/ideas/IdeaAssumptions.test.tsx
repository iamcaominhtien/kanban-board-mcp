// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Idea, IdeaAssumption, IdeaEvidence } from '../../types/idea';
import { ToastProvider } from '../Toast';
import { AssumptionInput } from './AssumptionInput';
import { IdeaAssumptions } from './IdeaAssumptions';
import { IdeaEvidenceTab } from './IdeaEvidenceTab';
import { forgetDrafts } from './useDraft';
import { IdeaComments } from './IdeaDiscussion';

const h = vi.hoisted(() => {
  const calls = {
    add: vi.fn(),
    edit: vi.fn(),
    del: vi.fn(),
    test: vi.fn(),
    addEvidence: vi.fn(),
    delEvidence: vi.fn(),
  };
  /** A mutation whose `mutate` and `mutateAsync` go to the same spy. */
  const mutation = (name: keyof typeof calls) => () => ({
    isPending: false,
    mutateAsync: async (v: unknown) => calls[name](v),
    mutate: (v: unknown, on?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => {
      Promise.resolve()
        .then(() => calls[name](v))
        .then(on?.onSuccess, on?.onError);
    },
  });
  return { ...calls, calls, mutation, evidence: [] as unknown[], comments: [] as unknown[] };
});

vi.mock('../../api/ideas', async (original) => ({
  ...(await original<typeof import('../../api/ideas')>()),
  useAddAssumption: h.mutation('add'),
  useEditAssumption: h.mutation('edit'),
  useDeleteAssumption: h.mutation('del'),
  useCreateTestTicket: h.mutation('test'),
  useAddEvidence: h.mutation('addEvidence'),
  useDeleteEvidence: h.mutation('delEvidence'),
  useIdeaEvidence: () => ({ data: h.evidence, isSuccess: true }),
  useIdeaComments: () => ({
    data: h.comments.length
      ? h.comments
      : [{ id: 'c9', author: 'Hoang Minh', body: 'Price first', createdAt: '2026-12-01' }],
  }),
  useEditComment: h.mutation('edit'),
}));
vi.mock('../../api/tickets', async (original) => ({
  ...(await original<typeof import('../../api/tickets')>()),
  useTicket: (id: string) =>
    id === 'KAN-404' || id === 'KAN-500'
      ? { data: undefined, isError: true, error: { response: { status: Number(id.slice(4)) } } }
      : {
          isError: false,
          data: id && {
            id,
            projectId: 'p1',
            title: 'Ask 3 members',
            status: 'in-progress',
            assignee: 'm1',
            dueDate: '2030-01-04',
            comments: [{ id: 'k1', text: 'I always check', author: 'm1', at: '2026-12-01' }],
          },
        },
  useTickets: () => ({
    data: [
      { id: 'KAN-7', title: 'Ask the team', status: 'todo' },
      { id: 'KAN-8', title: 'Something else', status: 'done' },
    ],
  }),
}));
vi.mock('../../api/members', () => ({
  useMembers: () => ({ data: [{ id: 'm1', name: 'Tuan Vo', color: '#2E6F40' }] }),
}));
vi.mock('../../api/docs', async (original) => ({
  ...(await original<typeof import('../../api/docs')>()),
  useResolveTickets: () => [],
}));
vi.mock('../../api/ideaAi', () => ({ useIdeaAiStatus: () => ({ data: undefined }) }));

const piece = (id: string, kind: IdeaEvidence['kind'], ref: string, title = ''): IdeaEvidence => ({
  id,
  kind,
  ref,
  title,
  createdAt: '2026-12-01T00:00:00',
});
const assumption = (a: Partial<IdeaAssumption>): IdeaAssumption => ({
  id: 'a1',
  text: 'People choose by price',
  status: 'untested',
  state: 'untested',
  impact: 'high',
  ai: false,
  evidence: [],
  at: '',
  ...a,
});
const PROOF = [
  piece('e1', 'comment', 'comment:KAN-198:c1', '“I always check the bill after” · Hoa Mai in KAN-198'),
  piece('e2', 'comment', 'comment:c2', '“Price first” · Hoang Minh'),
  piece('e3', 'file', '/uploads/run-cost-sheet.png', 'run-cost-sheet.png'),
];

function show(
  what: 'assumptions' | 'evidence' | 'comments',
  assumptions: IdeaAssumption[],
  readOnly = false,
  body = '',
) {
  const idea = {
    id: 'IDEA-1',
    projectId: 'p1',
    title: 'Cost',
    body,
    stage: 'exploring',
    owner: null,
    sourceRef: {},
    ticket: null,
    activityTrail: [],
    assumptions,
  } as unknown as Idea;
  const calls = { onOpenTicket: vi.fn(), onOpenTab: vi.fn() };
  const props = { idea, readOnly, ticketProject: () => 'p1', ...calls };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        {what === 'assumptions' ? (
          <IdeaAssumptions {...props} />
        ) : what === 'evidence' ? (
          <IdeaEvidenceTab {...props} />
        ) : (
          <IdeaComments idea={idea} readOnly={false} canAttach={!readOnly} />
        )}
      </ToastProvider>
    </QueryClientProvider>,
  );
  return calls;
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const row = () => screen.getByTestId('assumption-a1');
const open = () => click('Open the assumption');

beforeEach(() => {
  Object.values(h.calls).forEach((f) => f.mockReset());
  h.evidence = [];
  h.comments = [];
});
afterEach(() => {
  cleanup();
  forgetDrafts();
  vi.restoreAllMocks();
});

describe('the assumptions table', () => {
  it('reads as the design: We believe, the pills, the evidence by kind and the test chip', () => {
    show('assumptions', [assumption({ evidence: PROOF, testTicketId: 'KAN-241', state: 'testing' })]);
    expect(row().textContent).toContain('We believe people choose by price');
    expect(within(row()).getByText('We believe').tagName).toBe('B');
    expect(button('Status').textContent).toContain('Testing');
    expect(button('Impact if wrong').textContent).toContain('High');
    expect(row().textContent).toContain('2 comments, 1 picture');
    expect(button('KAN-241')).toBeTruthy();
    expect(within(row()).queryByRole('button', { name: 'Create test' })).toBeNull();
  });

  it('says what the AI chip means, only under a table that has one and to somebody who can edit (gh-408)', () => {
    const note = 'An assumption added from the chat keeps a purple AI chip until you edit it. Then it is yours.';
    const has = () => screen.getByTestId('assumptions-tab').textContent?.includes(note);
    show('assumptions', [assumption({ ai: true })]);
    expect(has()).toBe(true);
    expect(row().classList.contains('is-row-ai')).toBe(true);
    cleanup();
    show('assumptions', [assumption({})]);
    expect(has()).toBe(false);
    cleanup();
    show('assumptions', [assumption({ ai: true })], true);
    expect(has()).toBe(false);
  });

  it('changes a status with the keyboard alone, without opening the row', async () => {
    show('assumptions', [assumption({})]);
    fireEvent.keyDown(button('Status'), { key: 'Enter' });
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Untested',
      'Testing',
      'Validated',
      'Disproved',
    ]);
    fireEvent.keyDown(button('Status'), { key: 'ArrowDown' });
    fireEvent.keyDown(button('Status'), { key: 'Enter' });
    await waitFor(() => expect(h.edit).toHaveBeenCalledWith({ id: 'IDEA-1', assumptionId: 'a1', status: 'testing' }));
    expect(button('Open the assumption')).toBeTruthy();
  });

  it('leaves the row shut for a click on what acts on its own, and in the box being typed in', async () => {
    const calls = show('assumptions', [assumption({ testTicketId: 'KAN-241', state: 'testing' })]);
    click('KAN-241');
    expect(calls.onOpenTicket).toHaveBeenCalledWith('KAN-241');
    expect(button('Open the assumption')).toBeTruthy();
    cleanup();
    show('assumptions', [assumption({})]);
    click('Create test');
    expect(button('Open the assumption')).toBeTruthy();
    click('Assumption actions');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('textbox', { name: 'Assumption text' }));
    click('Cancel');
    expect(button('Open the assumption')).toBeTruthy();
    fireEvent.click(screen.getByText('people choose by price', { exact: false }));
    expect(button('Close the assumption')).toBeTruthy();
  });

  it('is only text for a reader: no menus, no way to add', () => {
    show('assumptions', [assumption({ evidence: PROOF })], true);
    open();
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual([
      'Close the assumption',
      '“I always check the bill after” · Hoa Mai in KAN-198',
      '“Price first” · Hoang Minh',
    ]);
  });

  it('asks before it deletes, saying what goes and what stays', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    show('assumptions', [assumption({ evidence: PROOF, testTicketId: 'KAN-241' })]);
    click('Assumption actions');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete…' }));
    const asked = confirm.mock.calls[0][0]!;
    for (const part of ['We believe people choose by price', '2 comments, 1 picture', 'the ticket KAN-241'])
      expect(asked).toContain(part);
    await Promise.resolve();
    expect(h.del).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    click('Assumption actions');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete…' }));
    await waitFor(() => expect(h.del).toHaveBeenCalledWith({ id: 'IDEA-1', assumptionId: 'a1' }));
  });

  it('the row menu moves with the arrows and gives the focus back on Escape', () => {
    show('assumptions', [assumption({})]);
    click('Assumption actions');
    expect(document.activeElement?.textContent).toBe('Edit');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement?.textContent).toBe('Delete…');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button('Assumption actions'));
  });

  it('adds one after another, and keeps a text that is too long in the field', async () => {
    show('assumptions', [assumption({})]);
    click('Add an assumption');
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'New assumption' });
    fireEvent.change(field, { target: { value: 'x'.repeat(600) } });
    expect(screen.getByRole('alert').textContent).toBe('600 of 500 characters. Shorten it to save.');
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(h.add).not.toHaveBeenCalled();
    expect(field.value).toHaveLength(600);
    fireEvent.change(field, { target: { value: ' They stay ' } });
    fireEvent.keyDown(field, { key: 'Enter', isComposing: true });
    expect(h.add).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(field.value).toBe(''));
    expect(h.add).toHaveBeenCalledWith({ id: 'IDEA-1', text: 'They stay' });
  });
});

describe('writing assumptions quickly', () => {
  it('keeps what is typed while the last one is being saved, and saves them in order', async () => {
    let done = () => undefined as void;
    h.add.mockImplementationOnce(() => new Promise<void>((r) => (done = r)));
    show('assumptions', [assumption({})]);
    click('Add an assumption');
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'New assumption' });
    const write = (value: string) => fireEvent.change(field, { target: { value } });
    write('One');
    fireEvent.keyDown(field, { key: 'Enter' });
    write('Two');
    fireEvent.keyDown(field, { key: 'Enter' });
    write('Thr');
    await waitFor(() => expect(h.add).toHaveBeenCalledTimes(1));
    done();
    await waitFor(() => expect(h.add.mock.calls.map(([v]) => v.text)).toEqual(['One', 'Two']));
    expect(field.value).toBe('Thr');
  });

  it('keeps a refused one, apart from what is written next', async () => {
    h.add.mockRejectedValueOnce({ response: { data: { detail: 'Read only' } } });
    show('assumptions', [assumption({})]);
    click('Add an assumption');
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'New assumption' });
    fireEvent.change(field, { target: { value: 'One' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await screen.findByText('“One” was not added: Read only');
    expect(field.value).toBe('');
  });

  const adding = () => {
    show('assumptions', [assumption({})]);
    click('Add an assumption');
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'New assumption' });
    const write = (value: string) => fireEvent.change(field, { target: { value } });
    return { field, write, enter: () => fireEvent.keyDown(field, { key: 'Enter' }) };
  };
  const refusal = { response: { data: { detail: 'No' } } };

  it('Done saves what is written, then closes', async () => {
    const { write } = adding();
    write('Three');
    click('Done');
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'New assumption' })).toBeNull());
    expect(h.add).toHaveBeenCalledWith({ id: 'IDEA-1', text: 'Three' });
  });

  it('Done stays when the last one is refused, with its text', async () => {
    let refuse = (_: unknown) => undefined as void;
    h.add.mockImplementationOnce(() => new Promise<void>((_, no) => (refuse = no)));
    const { field, write, enter } = adding();
    write('One');
    enter();
    click('Done');
    await waitFor(() => expect(h.add).toHaveBeenCalled());
    refuse(refusal);
    await screen.findByText('“One” was not added: No');
    expect(field.isConnected).toBe(true);
  });

  it('two refused ones stay two', async () => {
    h.add.mockRejectedValueOnce(refusal).mockRejectedValueOnce(refusal);
    const { write, enter } = adding();
    write('One');
    enter();
    write('Two');
    enter();
    await screen.findByText('“Two” was not added: No');
    fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0]);
    await waitFor(() => expect(h.add).toHaveBeenLastCalledWith({ id: 'IDEA-1', text: 'One' }));
    expect(screen.queryByText(/“One” was not added/)).toBeNull();
    screen.getByText('“Two” was not added: No');
  });

  it('Escape asks before it throws a new one away', () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { field, write } = adding();
    write('One');
    fireEvent.keyDown(field, { key: 'Escape' });
    expect([ask.mock.calls[0][0], field.value]).toEqual(['Discard “One”? It is not saved.', 'One']);
    ask.mockReturnValue(true);
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(field.isConnected).toBe(false);
  });

  it('what is being written is still there after another tab was shown', () => {
    const { write } = adding();
    write('Half a thought');
    cleanup();
    show('assumptions', [assumption({})]);
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'New assumption' }).value).toBe('Half a thought');
  });

  it('a refused one is still listed after another tab was shown', async () => {
    h.add.mockRejectedValueOnce(refusal);
    const { write, enter } = adding();
    write('One');
    enter();
    await screen.findByText('“One” was not added: No');
    cleanup();
    show('assumptions', [assumption({})]);
    screen.getByText('“One” was not added: No');
    click('Discard');
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'New assumption' }));
    click('Done');
    expect(screen.queryByRole('textbox', { name: 'New assumption' })).toBeNull();
  });

  it('an edit is still there after another tab, until it is saved or cancelled', async () => {
    const edit = () => screen.queryByRole<HTMLTextAreaElement>('textbox', { name: 'Assumption text' });
    const again = () => (cleanup(), show('assumptions', [assumption({})]));
    again();
    click('Assumption actions');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    fireEvent.change(edit()!, { target: { value: 'People choose by habit' } });
    again();
    expect(edit()!.value).toBe('People choose by habit');
    click('Cancel');
    again();
    expect(edit()).toBeNull();
  });

  it('a refused edit still says why after another tab', async () => {
    const again = () => (cleanup(), show('assumptions', [assumption({})]));
    h.edit.mockImplementationOnce(() => Promise.reject(refusal));
    again();
    click('Assumption actions');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const field = screen.getByRole('textbox', { name: 'Assumption text' });
    fireEvent.change(field, { target: { value: 'People choose by habit' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(await screen.findByText('No')).toBeTruthy();
    again();
    expect(screen.getByText('No')).toBeTruthy();
    click('Cancel');
  });

  it('creates one test however fast the button is clicked', async () => {
    h.test.mockResolvedValue({ ticket: { id: 'KAN-9' } });
    show('assumptions', [assumption({})]);
    const create = button('Create test');
    fireEvent.click(create);
    fireEvent.click(create);
    await screen.findByText('Created KAN-9');
    expect(h.test).toHaveBeenCalledTimes(1);
  });

  it('one refused after the tab was left is told in a toast', async () => {
    let refuse = (_: unknown) => undefined as void;
    const onSave = vi.fn(() => new Promise<void>((_, no) => (refuse = no)));
    const onLost = vi.fn();
    const props = { label: 'New assumption', draftKey: 'k', saveLabel: 'Add', onSave, onLost, onClose: vi.fn() };
    const { unmount } = render(<AssumptionInput {...props} />);
    const field = screen.getByRole('textbox');
    fireEvent.change(field, { target: { value: 'One' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    unmount();
    refuse(refusal);
    await waitFor(() => expect(onLost).toHaveBeenCalledWith('One', 'No'));
  });
});

describe('the test of an assumption', () => {
  it('shows the ticket with its status, assignee and due date', () => {
    const { onOpenTicket } = show('assumptions', [assumption({ testTicketId: 'KAN-241', state: 'testing' })]);
    open();
    const card = screen.getByTestId('ticket-card');
    expect(card.textContent).toContain('Ask 3 members');
    expect(card.textContent).toContain('In progress · Tuan Vo · due 4 Jan 2030');
    expect(screen.getByText('When KAN-241 is Done, you are asked: validated or disproved?')).toBeTruthy();
    fireEvent.click(card);
    expect(onOpenTicket).toHaveBeenCalledWith('KAN-241');
  });

  it('links an existing ticket found by its title', async () => {
    show('assumptions', [assumption({})]);
    open();
    click('Link existing ticket');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a ticket' }), { target: { value: 'nope' } });
    expect(screen.getByText('No ticket matches “nope”.')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a ticket' }), { target: { value: 'ask' } });
    click(/KAN-7/);
    await waitFor(() =>
      expect(h.edit).toHaveBeenCalledWith({ id: 'IDEA-1', assumptionId: 'a1', testTicketId: 'KAN-7' }),
    );
  });

  it('says so when the ticket cannot be seen, and lets another one take its place', () => {
    show('assumptions', [assumption({ testTicketId: 'KAN-404', state: 'testing' })]);
    open();
    expect(screen.getByTestId('ticket-card').textContent).toContain('This ticket is gone, or you cannot see it.');
    expect(button('Link another ticket')).toBeTruthy();
  });

  it('can be unlinked from the row menu', async () => {
    show('assumptions', [assumption({ testTicketId: 'KAN-241' })]);
    click('Assumption actions');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Unlink test KAN-241' }));
    await waitFor(() => expect(h.edit).toHaveBeenCalledWith({ id: 'IDEA-1', assumptionId: 'a1', testTicketId: null }));
  });
});

describe('adding evidence', () => {
  const start = (kind: string, closed = true) => {
    if (closed) open();
    click('Add comment, file, link or sketch');
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Kind of evidence' })).getByRole('button', { name: kind }),
    );
  };

  it('is one dashed row until it is asked for', () => {
    show('assumptions', [assumption({})]);
    open();
    const detail = document.querySelector<HTMLElement>('.is-detail')!;
    expect(within(detail).queryByRole('textbox')).toBeNull();
    click('Add comment, file, link or sketch');
    fireEvent.keyDown(screen.getByTestId('evidence-form'), { key: 'Escape' });
    expect(document.activeElement).toBe(button('Add comment, file, link or sketch'));
  });

  it('takes a comment of the idea or of a linked ticket', async () => {
    show('assumptions', [assumption({ testTicketId: 'KAN-241' })]);
    start('Comment');
    expect(screen.getByRole('group', { name: 'On this idea' }).textContent).toContain('Price first');
    fireEvent.click(within(screen.getByRole('group', { name: 'In KAN-241' })).getByRole('button'));
    await waitFor(() =>
      expect(h.addEvidence).toHaveBeenCalledWith({
        id: 'IDEA-1',
        assumptionIds: ['a1'],
        kind: 'comment',
        ref: 'comment:KAN-241:k1',
        title: '“I always check” · Tuan Vo in KAN-241',
      }),
    );
  });

  it('offers the diagram of the page by its name, once', async () => {
    const body = '[Cost flow](diagram:dg_0123abcd)';
    show('assumptions', [assumption({})], false, body);
    start('Diagram');
    fireEvent.click(
      within(screen.getByRole('group', { name: 'On the page' })).getByRole('button', { name: 'Cost flow' }),
    );
    await waitFor(() =>
      expect(h.addEvidence).toHaveBeenCalledWith(expect.objectContaining({ kind: 'diagram', ref: body })),
    );
  });

  it('keeps what was typed when the server refuses, and refuses what is no address', async () => {
    show('assumptions', [assumption({})]);
    start('Link');
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Web address' });
    fireEvent.change(field, { target: { value: 'not an address' } });
    fireEvent.submit(field.form!);
    expect(screen.getByRole('alert').textContent).toContain('Write a web address');
    h.addEvidence.mockRejectedValueOnce({ response: { data: { detail: 'No' } } });
    fireEvent.change(field, { target: { value: 'example.com' } });
    fireEvent.submit(field.form!);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('No'));
    expect(field.value).toBe('example.com');
    fireEvent.submit(field.form!);
    await waitFor(() => expect(screen.queryByTestId('evidence-form')).toBeNull());
    expect(h.addEvidence).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'link', ref: 'https://example.com' }),
    );
  });

  it('keeps a note that is too long, and asks before it throws one away', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    show('assumptions', [assumption({})]);
    start('Note');
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Note' });
    fireEvent.change(field, { target: { value: 'x'.repeat(4001) } });
    expect(screen.getByRole('alert').textContent).toContain('4001 of 4000 characters');
    expect(
      within(screen.getByTestId('evidence-form')).getByRole<HTMLButtonElement>('button', { name: 'Add' }).disabled,
    ).toBe(true);
    fireEvent.keyDown(field, { key: 'Escape', isComposing: true });
    expect(ask).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(field.isConnected).toBe(true);
    // the server's list of refused fields is shown as words
    h.addEvidence.mockRejectedValueOnce({ response: { data: { detail: [{ loc: ['ref'], msg: 'Too long' }] } } });
    fireEvent.change(field, { target: { value: 'short' } });
    fireEvent.click(within(screen.getByTestId('evidence-form')).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Too long'));
    expect(field.value).toBe('short');
  });

  it('keeps a note while another tab is shown, and forgets it once it is added', async () => {
    show('assumptions', [assumption({})]);
    start('Note');
    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'They said no' } });
    cleanup();
    show('assumptions', [assumption({})]);
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Note' }).value).toBe('They said no');
    fireEvent.click(within(screen.getByTestId('evidence-form')).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(screen.queryByTestId('evidence-form')).toBeNull());
    start('Note', false);
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Note' }).value).toBe('');
  });

  it('keeps a half-written note in view when a comment is added meanwhile', async () => {
    show('assumptions', [assumption({})]);
    start('Note');
    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'Half a note' } });
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Kind of evidence' })).getByRole('button', { name: 'Comment' }),
    );
    fireEvent.click(within(screen.getByRole('group', { name: 'On this idea' })).getByRole('button'));
    const note = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Note' });
    expect(note.value).toBe('Half a note');
    expect(h.addEvidence).toHaveBeenCalledWith(expect.objectContaining({ ref: 'comment:c9' }));
  });

  it('opens every row that has a half-written note again', () => {
    const two = () => [assumption({}), assumption({ id: 'a2', text: 'They pay monthly' })];
    show('assumptions', two());
    for (const [id, words] of [
      ['a1', 'first half'],
      ['a2', 'second half'],
    ]) {
      const line = screen.getByTestId(`assumption-${id}`);
      fireEvent.click(within(line).getByRole('button', { name: 'Open the assumption' }));
      const forms = () => screen.queryAllByTestId('evidence-form');
      const adds = screen.getAllByRole('button', { name: 'Add comment, file, link or sketch' });
      fireEvent.click(adds[adds.length - 1]);
      const form = forms()[forms().length - 1];
      fireEvent.click(within(form).getByRole('button', { name: 'Note' }));
      fireEvent.change(within(form).getByRole('textbox', { name: 'Note' }), { target: { value: words } });
    }
    cleanup();
    show('assumptions', two());
    expect(screen.getAllByRole<HTMLTextAreaElement>('textbox', { name: 'Note' }).map((f) => f.value)).toEqual([
      'first half',
      'second half',
    ]);
  });

  it('keeps a title written for a link with no address yet, and takes the keyboard to it', async () => {
    show('assumptions', [assumption({})]);
    start('Link');
    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Price page' } });
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Kind of evidence' })).getByRole('button', { name: 'Comment' }),
    );
    fireEvent.click(within(screen.getByRole('group', { name: 'On this idea' })).getByRole('button'));
    const title = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Title' });
    expect(title.value).toBe('Price page');
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('Web address'));
  });

  it('does not call a ticket gone when the server failed', () => {
    show('assumptions', [
      assumption({ testTicketId: 'KAN-500', evidence: [piece('e1', 'ticket', 'KAN-500', 'KAN-500 Old test')] }),
    ]);
    open();
    expect(screen.queryByText(/gone, or you cannot see it/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Link another ticket' })).toBeNull();
    button('KAN-500 Old test');
  });

  it('says so when the same link is there already', () => {
    show('assumptions', [assumption({ evidence: [piece('e1', 'link', 'https://x.test/a', 'A')] })]);
    start('Link');
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Web address' });
    fireEvent.change(field, { target: { value: 'x.test/a' } });
    fireEvent.submit(field.form!);
    expect(screen.getByRole('alert').textContent).toBe('It is evidence for this already.');
    expect(h.addEvidence).not.toHaveBeenCalled();
  });

  it('a ticket that is gone is said to be gone, and does not open', () => {
    show('assumptions', [assumption({ evidence: [piece('e1', 'ticket', 'KAN-404', 'KAN-404 Old test')] })]);
    open();
    expect(screen.queryByRole('button', { name: 'KAN-404 Old test' })).toBeNull();
    expect(screen.getByTestId('evidence-row').textContent).toContain('Gone, or you cannot see it');
  });

  it('cuts a long note until all of it is asked for', () => {
    show('assumptions', [assumption({ evidence: [piece('e1', 'note', 'word '.repeat(200).trim())] })]);
    open();
    const words = () => screen.getByTestId('evidence-row').textContent!.length;
    expect(words()).toBeLessThan(320);
    click('Show all');
    expect(words()).toBeGreaterThan(990);
  });

  it('a removed piece can be put back', async () => {
    show('assumptions', [assumption({ evidence: PROOF })]);
    open();
    const remove = button('Remove run-cost-sheet.png');
    fireEvent.click(remove);
    fireEvent.click(remove);
    await waitFor(() => expect(h.delEvidence).toHaveBeenCalledWith({ id: 'IDEA-1', evidenceId: 'e3' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(h.delEvidence).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(h.addEvidence).toHaveBeenCalledWith(
        expect.objectContaining({ assumptionIds: ['a1'], title: 'run-cost-sheet.png' }),
      ),
    );
  });

  it('does not follow an address that would run a script', () => {
    show('assumptions', [assumption({ evidence: [piece('e1', 'link', 'javascript:alert(1)', 'Study')] })]);
    open();
    expect(screen.queryByRole('link', { name: 'Study' })).toBeNull();
  });
});

describe('use as evidence', () => {
  it('a comment of the idea goes to the chosen assumption', async () => {
    show('comments', [
      assumption({}),
      assumption({ id: 'a2', text: 'They stay', evidence: [piece('e', 'comment', 'comment:c9')] }),
    ]);
    click('Use as evidence');
    expect(screen.getByRole('option', { name: /they stay/ }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByRole('option', { name: 'people choose by price' }));
    await waitFor(() =>
      expect(h.addEvidence).toHaveBeenCalledWith({
        id: 'IDEA-1',
        assumptionIds: ['a1'],
        kind: 'comment',
        ref: 'comment:c9',
        title: '“Price first” · Hoang Minh',
      }),
    );
  });

  it('a comment being written is still there after another tab was shown', () => {
    const field = () => screen.getByPlaceholderText<HTMLTextAreaElement>(/^Write a comment/);
    show('comments', []);
    fireEvent.change(field(), { target: { value: 'Half' } });
    cleanup();
    show('comments', []);
    expect(field().value).toBe('Half');
  });

  it('is not offered to a reader, or without assumptions', () => {
    show('comments', [assumption({})], true);
    expect(screen.queryByRole('button', { name: 'Use as evidence' })).toBeNull();
    cleanup();
    show('comments', []);
    expect(screen.queryByRole('button', { name: 'Use as evidence' })).toBeNull();
  });

  it('the Evidence tab names each kind, says where a comment is and which assumptions it supports', () => {
    h.evidence = [
      { ...PROOF[0], ids: ['e1'], assumptions: [{ id: 'a1', text: 'We believe people pay' }] },
      {
        ...PROOF[2],
        ids: ['e3', 'e4'],
        assumptions: [
          { id: 'a1', text: 'x' },
          { id: 'a2', text: 'y' },
        ],
      },
    ];
    show('evidence', [assumption({})], false, '[Flow](diagram:dg_0123abcd)');
    const [quote, picture, flow] = screen.getAllByRole('listitem');
    expect(quote.textContent).toContain('“I always check the bill after”Comment in KAN-198 · used by 1 assumption');
    expect(picture.textContent).toContain('Picture · used by 2 assumptions');
    expect(flow.textContent).toContain('Diagram · on the page');
    fireEvent.click(within(quote).getByRole('button', { name: 'used by 1 assumption' }));
    expect(quote.textContent).toContain('Supports: people pay');
  });

  it('takes one piece for a double click on its ×, not the next one that moves under the pointer', async () => {
    h.evidence = [
      { ...PROOF[0], ids: ['e1'], assumptions: [] },
      { ...PROOF[1], ids: ['e2'], assumptions: [] },
    ];
    h.delEvidence.mockResolvedValue({});
    show('evidence', [assumption({})]);
    const [first, second] = screen.getAllByRole('listitem');
    fireEvent.click(within(first).getByRole('button', { name: /^Remove / }));
    await waitFor(() => expect(h.delEvidence).toHaveBeenCalledTimes(1));
    fireEvent.click(within(second).getByRole('button', { name: /^Remove / }));
    await Promise.resolve();
    expect(h.delEvidence).toHaveBeenCalledTimes(1);
  });
});

describe('a person edits a comment the AI wrote (gh-428)', () => {
  it('turns its outside pictures into links, so none loads once the AI mark is gone', async () => {
    h.comments = [{ id: 'c1', author: 'Hoang Minh', body: 'old ![p](http://probe.invalid/a.png)', ai: true }];
    show('comments', []);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Edit comment' }), {
      target: { value: 'new ![p](http://probe.invalid/a.png)' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(h.edit).toHaveBeenCalled());
    expect(h.edit.mock.calls[0][0].body).toBe('new ! [p](http://probe.invalid/a.png)');
  });
});
