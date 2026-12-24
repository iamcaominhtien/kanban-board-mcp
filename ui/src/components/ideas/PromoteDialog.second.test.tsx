// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '../Toast';
import { PromoteDialog } from './PromoteDialog';

const promote = vi.fn();
const question = 'KAN-8 can still be restored. Create a second ticket anyway?';
const preview = {
  alreadyPromotedTicket: null,
  blockers: [],
  notReady: null,
  projectId: 'p1',
  readiness: { state: 'ready' },
  carried: { openAssumptions: 0, validatedAssumptions: 0, disprovedAssumptions: 0, evidence: 0, logEntries: 0 },
  draft: { description: 'Text', demand: null, checklist: [] },
};

vi.mock('../../api/ideas', () => ({
  usePromoteIdea: () => ({ mutateAsync: promote, isPending: false }),
  usePromotePreview: () => ({ data: preview, isLoading: false, isError: false, refetch: vi.fn() }),
  useIdea: () => ({ data: undefined }),
  ideaRuleError: (e: { code: string; message: string }) => ({ ...e, extra: {}, status: 409 }),
}));
vi.mock('../../api/ideaAi', () => ({
  useIdeaAiStatus: () => ({ data: undefined }),
  usePrepareTicket: () => ({ isPending: false }),
}));
vi.mock('../../api/tickets', () => ({ useTicketWorkspace: () => ({ data: undefined }) }));
vi.mock('../MarkdownRenderer', () => ({ MarkdownRenderer: () => null }));

afterEach(() => {
  cleanup();
  promote.mockReset();
});

function open(onPromoted = vi.fn(), onClose = vi.fn()) {
  render(
    <ToastProvider>
      <PromoteDialog
        idea={{ id: 'IDEA-1', title: 'Cost', projectId: 'p1', stage: 'exploring' }}
        projects={[]}
        onClose={onClose}
        onOpenTicket={vi.fn()}
        onPromoted={onPromoted}
        onTestFirst={vi.fn()}
      />
    </ToastProvider>,
  );
  return { onPromoted, onClose };
}

const button = (name: string) => screen.getByRole('button', { name });

describe('Promote when an earlier ticket of the idea still exists', () => {
  it('asks before a second ticket and sends the yes', async () => {
    promote.mockRejectedValueOnce({ code: 'second_ticket', message: question });
    promote.mockResolvedValueOnce({ ticket: { id: 'KAN-9' } });
    const { onPromoted } = open();

    fireEvent.click(button('Create ticket'));
    expect((await screen.findByTestId('second-ticket')).textContent).toBe(
      `${question} To take the old one back instead, restore it from the Recycle Bin.`,
    );
    expect(promote.mock.calls[0][0]).not.toHaveProperty('secondTicket');
    expect(onPromoted).not.toHaveBeenCalled();

    // the second click of a double click lands here: nothing is sent until the question had time to be read
    expect(button('Create second ticket')).toHaveProperty('disabled', true);
    fireEvent.click(button('Create second ticket'));
    expect(promote).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(button('Create second ticket')).toHaveProperty('disabled', false), { timeout: 2000 });

    fireEvent.click(button('Create second ticket'));
    await vi.waitFor(() => expect(onPromoted).toHaveBeenCalledWith('KAN-9'));
    expect(promote.mock.calls[1][0]).toHaveProperty('secondTicket', true);
  });

  it('Cancel takes the question back and keeps the dialog', async () => {
    promote.mockRejectedValueOnce({ code: 'second_ticket', message: question });
    const { onClose } = open();

    fireEvent.click(button('Create ticket'));
    await screen.findByTestId('second-ticket');
    fireEvent.click(button('Cancel'));

    expect(screen.queryByTestId('second-ticket')).toBeNull();
    expect(button('Create ticket')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(promote).toHaveBeenCalledTimes(1);
  });
});
