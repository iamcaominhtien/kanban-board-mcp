// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { within, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '../Toast';
import { PromoteDialog } from './PromoteDialog';

const promote = vi.fn();
let creating = false;
const prepare = vi.fn();
const refetch = vi.fn();
const assumption = (id: string, impact: string, state: string) => ({ id, impact, state, text: id, evidence: [] });
let preview: Record<string, unknown>;
let idea: Record<string, unknown>;

vi.mock('../../api/ideas', () => ({
  usePromoteIdea: () => ({ mutateAsync: promote, isPending: creating }),
  usePromotePreview: () => ({ data: preview, isLoading: false, isError: false, refetch }),
  useIdea: () => ({ data: idea }),
  ideaRuleError: (e: { code?: string; message?: string; status?: number; extra?: object }) => ({
    code: 'error',
    message: '',
    status: 0,
    extra: {},
    ...e,
  }),
}));
vi.mock('../../api/ideaAi', () => ({
  useIdeaAiStatus: () => ({ data: { state: 'on' } }),
  usePrepareTicket: () => ({ mutateAsync: prepare, isPending: false }),
}));
vi.mock('../../api/tickets', () => ({ useTicketWorkspace: () => ({ data: { exists: true, fileCount: 2 } }) }));
vi.mock('../MarkdownRenderer', () => ({ MarkdownRenderer: ({ children }: { children: string }) => <p>{children}</p> }));

beforeEach(() => {
  preview = {
    alreadyPromotedTicket: null,
    blockers: [],
    notReady: { state: 'growing', highOpen: 2 },
    projectId: 'p1',
    readiness: { state: 'growing' },
    carried: { openAssumptions: 2, validatedAssumptions: 1, disprovedAssumptions: 0, evidence: 1, logEntries: 0 },
    draft: {
      description: 'Prose.\n\n### Already confirmed\n\n- ✓ Fits\n\n_From idea `IDEA-1`_',
      demand: null,
      checklist: [{ assumptionId: 'a', text: 'People pay', testTicketId: 'KAN-3', status: 'testing' }],
    },
  };
  idea = {
    body: 'Prose.',
    assumptions: [assumption('a', 'high', 'testing'), assumption('b', 'high', 'untested')],
  };
});

afterEach(() => {
  cleanup();
  promote.mockReset();
  creating = false;
  prepare.mockReset();
  refetch.mockReset();
});

function open(projectId: string | null = 'p1') {
  const spies = { onPromoted: vi.fn(), onOpenTicket: vi.fn(), onTestFirst: vi.fn(), onClose: vi.fn() };
  const dialog = () => (
    <ToastProvider>
      <PromoteDialog
        idea={{ id: 'IDEA-1', title: 'Cost', projectId, stage: 'exploring' }}
        projects={[
          { id: 'p1', name: 'Kanban Board', prefix: 'KAN' } as never,
          { id: 'p2', name: 'Mobile App', prefix: 'MOB' } as never,
        ]}
        {...spies}
      />
    </ToastProvider>
  );
  const view = render(dialog());
  const again = () => view.rerender(dialog());
  return { ...spies, again };
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const tick = () => fireEvent.click(screen.getByRole('checkbox', { name: 'I understand, promote anyway' }));

describe('Promote dialog', () => {
  it('has nothing to cancel once Create is on its way', () => {
    creating = true;
    open();
    expect((button('Cancel') as HTMLButtonElement).disabled).toBe(true);
    // neither has Esc: the ticket is being created, so nothing may say that it will not be (gh-408)
    fireEvent.change(screen.getByLabelText('Ticket title'), { target: { value: 'My own title' } });
    fireEvent.keyDown(screen.getByLabelText('Ticket title'), { key: 'Escape' });
    expect(screen.queryByText(/Close without creating a ticket/)).toBeNull();
  });

  it('names the open assumptions and offers to test them first', () => {
    const { onTestFirst } = open();
    expect(screen.getByTestId('not-ready').textContent).toContain(
      '2 high-impact assumptions are not validated yet (1 testing, 1 untested). You can promote anyway; they are carried over as checklist items.',
    );
    fireEvent.click(button('Test them first'));
    expect(onTestFirst).toHaveBeenCalled();
    expect(promote).not.toHaveBeenCalled();
  });

  it('shows what is still to check inside the preview, and says where each thing goes', () => {
    open();
    const box = screen.getByTestId('description-preview').textContent ?? '';
    expect(box.indexOf('Already confirmed')).toBeLessThan(box.indexOf('Still to check'));
    expect(box.indexOf('Still to check')).toBeLessThan(box.indexOf('From idea IDEA-1'));
    expect(screen.getByText('Kanban Board (the idea’s project)')).toBeTruthy();
    // no evidence and no drawing on this idea
    expect(screen.getAllByText('None yet', { exact: false })).toHaveLength(2);
  });

  it('keeps the edits after a failure and tries again', async () => {
    promote.mockRejectedValueOnce({ status: 500, message: 'boom' });
    promote.mockResolvedValueOnce({ ticket: { id: 'KAN-9' } });
    const { onPromoted } = open();
    fireEvent.change(screen.getByRole('textbox', { name: 'Ticket title' }), { target: { value: 'Edited' } });
    tick();
    fireEvent.click(button('Create ticket'));

    const failed = await screen.findByTestId('promote-failed');
    expect(failed.textContent).toContain('Could not create the ticket');
    expect(failed.textContent).toContain('Nothing was changed. Your edits in the dialog are kept.');
    expect(failed.textContent).not.toContain('boom');
    // the keyboard stays in the dialog, on the way to try again
    await vi.waitFor(() => expect(document.activeElement).toBe(button('Try again')));
    fireEvent.click(button('Try again'));
    await vi.waitFor(() => expect(onPromoted).toHaveBeenCalledWith('KAN-9'));
    expect(promote.mock.calls[1][0]).toMatchObject({ title: 'Edited', acknowledgeNotReady: true });
  });

  it('does not claim that nothing changed when no answer came', async () => {
    promote.mockRejectedValueOnce({});
    open();
    tick();
    fireEvent.click(button('Create ticket'));
    const failed = await screen.findByTestId('promote-failed');
    expect(failed.textContent).toContain('No answer from the server');
    expect(failed.textContent).not.toContain('Nothing was changed');
    expect(failed.textContent).toContain('It may or may not have been done: look before trying again.');
  });

  it('says the idea already became a ticket, and opens it', async () => {
    promote.mockRejectedValueOnce({ status: 409, code: 'already_promoted', extra: { ticket_id: 'KAN-4' } });
    const { onOpenTicket } = open();
    tick();
    fireEvent.click(button('Create ticket'));
    expect((await screen.findByTestId('already-promoted')).textContent).toContain('This idea became KAN-4.');
    expect(refetch).toHaveBeenCalled();
    fireEvent.click(button('Open KAN-4'));
    expect(onOpenTicket).toHaveBeenCalledWith('KAN-4');
    expect(screen.queryByTestId('create-ticket')).toBeNull();
    expect(screen.queryByText('Nothing is created until you press Create.', { exact: false })).toBeNull();
  });

  it('keeps the focus on a row when the one under it is removed', async () => {
    open();
    fireEvent.click(button('Ticket with sub-tickets'));
    fireEvent.click(button('+ Add a sub-ticket'));
    const remove = button('Remove sub-ticket 2');
    remove.focus();
    fireEvent.click(remove);
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Sub-ticket 1' })));
  });

  it('moves to the next row once it has its new number, so that is the one read out', async () => {
    open();
    fireEvent.click(button('Ticket with sub-tickets'));
    fireEvent.click(button('+ Add a sub-ticket'));
    fireEvent.click(button('+ Add a sub-ticket'));
    const read: (string | null)[] = [];
    screen.getByTestId('split').addEventListener('focusin', (e) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT') read.push(target.getAttribute('aria-label'));
    });
    fireEvent.click(button('Remove sub-ticket 2'));
    await vi.waitFor(() => expect(read).toEqual(['Sub-ticket 2']));
  });

  it('does not leave the focus on a button when Create turns off', async () => {
    open();
    tick();
    button('Create ticket').focus();
    fireEvent.click(screen.getByRole('button', { name: 'Ticket with sub-tickets' }));
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
  });

  it('takes the notes of the project the ticket goes to, keeping the edits', () => {
    const draft = preview.draft as { description: string };
    const made = (note: string) =>
      `Prose.\n\n### Notes and comments from the idea\n\n- ${note}\n\n_From idea \`IDEA-1\`_`;
    draft.description = made('whole words of KAN');
    const { again } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Ticket description: click to edit' }));
    const box = () => screen.getByRole('textbox', { name: 'Ticket description' }) as HTMLTextAreaElement;
    const typed = (text: string) =>
      text.replace('Prose.', 'My own words.').replace('\n\n_From', '\n\nTyped after.\n\n_From');
    fireEvent.change(box(), { target: { value: typed(box().value) } });
    preview = { ...preview, projectId: 'p2', draft: { ...draft, description: made('cut title') } };
    again();
    expect(box().value).toBe(typed(made('cut title')));
  });

  it('tells someone who may no longer promote', async () => {
    promote.mockRejectedValueOnce({ status: 403, code: 'read_only' });
    open();
    tick();
    fireEvent.click(button('Create ticket'));
    expect(await screen.findByText('Only members can promote')).toBeTruthy();
    expect(screen.queryByTestId('create-ticket')).toBeNull();
  });

  it('starts a split with one empty row, under the parent', () => {
    open();
    fireEvent.click(button('Ticket with sub-tickets'));
    expect(screen.getByTestId('split').textContent).toContain('Suggested split (you can rename or remove each):');
    expect(screen.getByTestId('split').textContent).toContain('Parent: Cost');
    expect(screen.getByRole('textbox', { name: 'Sub-ticket 1' })).toHaveProperty('value', '');
    expect(screen.queryByRole('textbox', { name: 'Sub-ticket 2' })).toBeNull();
    expect(screen.getByText('Name at least one sub-ticket')).toBeTruthy();
    tick();
    expect(button('Create ticket')).toHaveProperty('disabled', true);
  });

  it('lets an AI draft replace the prose only', async () => {
    prepare.mockResolvedValue({
      title: '',
      description: 'Drafted.',
      acceptanceCriteria: ['Cost shows'],
      subTickets: [],
      member: 'Claude',
    });
    open();
    fireEvent.click(screen.getByTestId('draft-with-ai'));
    await screen.findByText(/Drafted by Claude/);
    fireEvent.click(screen.getByRole('button', { name: 'Ticket description: click to edit' }));
    const text = (screen.getByRole('textbox', { name: 'Ticket description' }) as HTMLTextAreaElement).value;
    expect(text).toBe(
      'Drafted.\n\n### Acceptance criteria\n\n- [ ] Cost shows\n\n### Already confirmed\n\n- ✓ Fits\n\n_From idea `IDEA-1`_',
    );
  });

  it('keeps the workspace choice behind the row', () => {
    open();
    expect(screen.queryByTestId('workspace-choice')).toBeNull();
    fireEvent.click(button('you can copy or leave it'));
    expect(screen.getByTestId('workspace-choice').textContent).toContain('workspace with 2 files');
    fireEvent.click(screen.getByRole('radio', { name: /Leave it with the idea/ }));
    expect(screen.getByText('Left with the idea', { exact: false })).toBeTruthy();
  });
});

describe('Promote dialog: what was typed', () => {
  it('asks before Esc throws an edited title away, and closes at once when nothing was typed (gh-408)', () => {
    const onClose = vi.fn();
    render(
      <ToastProvider>
        <PromoteDialog
          idea={{ id: 'IDEA-1', title: 'Cost', projectId: 'p1', stage: 'exploring' }}
          projects={[{ id: 'p1', name: 'Kanban Board', prefix: 'KAN' } as never]}
          onClose={onClose}
          onPromoted={vi.fn()}
          onOpenTicket={vi.fn()}
          onTestFirst={vi.fn()}
        />
      </ToastProvider>,
    );
    const escape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    escape();
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Ticket title'), { target: { value: 'My own title' } });
    screen.getByLabelText('Ticket title').focus();
    escape();
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect((screen.getByLabelText('Ticket title') as HTMLInputElement).value).toBe('My own title');
    screen.getByLabelText('Ticket title').focus();
    escape();
    fireEvent.click(screen.getByText('Close', { selector: '.is-qa-leave button' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('the project of the ticket (board promote F)', () => {
  const picker = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Project' });
  const pick = (value: string) => {
    const boxes = screen.getAllByRole('combobox', { name: 'Project' });
    fireEvent.change(boxes[boxes.length - 1], { target: { value } });
  };

  it('asks in its own dialog before another project is taken, and Cancel or Escape keeps the old one', () => {
    open();
    for (const leave of [
      () => fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' }).slice(-1)[0]),
      () => fireEvent.keyDown(window, { key: 'Escape' }),
    ]) {
      pick('p2');
      const ask = screen.getByRole('dialog', { name: 'Promote into another project' });
      expect(ask.textContent).toContain('The idea stays in Kanban Board.');
      expect(ask.textContent).toContain('People who are not in Mobile App see only the key.');
      // "another project" does not offer the idea's own
      const offered = within(ask).getAllByRole('option');
      expect(offered.map((o) => o.textContent)).not.toContain('Kanban Board');
      leave();
      expect(screen.queryByRole('dialog', { name: 'Promote into another project' })).toBeNull();
      expect(picker().value).toBe('p1');
    }
    pick('p2');
    fireEvent.click(button('Continue'));
    expect(picker().value).toBe('p2');
  });

  it('asks an idea with no project for one first', () => {
    const { onClose } = open(null);
    expect(screen.getByRole('dialog', { name: 'Choose a project to promote' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Promote to ticket' })).toBeNull();
    expect((button('Continue') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    pick('p2');
    fireEvent.click(button('Continue'));
    expect(screen.getByRole('dialog', { name: 'Promote to ticket' })).toBeTruthy();
    // no way back to "no project": it would swap the preview, with what was typed in it, for the small dialog
    const project = screen.getByRole('combobox', { name: 'Project' }) as HTMLSelectElement;
    expect([...project.options].map((o) => o.value)).not.toContain('');
  });
});
