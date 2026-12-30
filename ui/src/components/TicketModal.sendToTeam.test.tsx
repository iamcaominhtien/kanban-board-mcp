// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Ticket } from '../types';
import { TicketModal } from './TicketModal';
import { ToastProvider } from './Toast';

const sent = vi.hoisted(() => ({ comment: vi.fn(async () => ({})), run: vi.fn(async () => ({})) }));
vi.mock('../api/tickets', async (original) => ({
  ...(await original<typeof import('../api/tickets')>()),
  useAddComment: () => ({ mutateAsync: sent.comment }),
}));
vi.mock('../api/ai', async (original) => {
  const real = await original<typeof import('../api/ai')>();
  return { ...real, aiApi: { ...real.aiApi, run: sent.run } };
});
vi.mock('./CommentsSection', () => ({
  CommentsSection: ({ onAdd }: { onAdd: (text: string, opts?: { askMemberId?: string }) => void }) => (
    <>
      <button type="button" onClick={() => onAdd('Use the second format', { askMemberId: 'm-team' })}>
        to the team
      </button>
      <button type="button" onClick={() => onAdd('Just a note')}>
        comment
      </button>
    </>
  ),
}));

afterEach(cleanup);

const ticket = {
  id: 'KAN-1',
  projectId: 'p1',
  title: 'Dates',
  description: '',
  type: 'task',
  status: 'in-progress',
  priority: 'medium',
  tags: [],
  comments: [],
  acceptanceCriteria: [],
  activityLog: [],
  workLog: [],
  testCases: [],
  attachments: [],
  links: [],
  createdAt: '2026-10-14T08:00:00Z',
  updatedAt: '2026-10-14T08:00:00Z',
} as unknown as Ticket;

describe('a comment from the ticket', () => {
  it('that goes to a team itself is not passed on by the board as well', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <TicketModal mode="edit" ticket={ticket} onClose={vi.fn()} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'to the team' }));
    await waitFor(() => expect(sent.run).toHaveBeenCalled());
    expect(sent.comment).toHaveBeenLastCalledWith(expect.objectContaining({ aiIntent: 'work' }));

    fireEvent.click(screen.getByRole('button', { name: 'comment' }));
    await waitFor(() => expect(sent.comment).toHaveBeenCalledTimes(2));
    expect(sent.comment).toHaveBeenLastCalledWith(expect.not.objectContaining({ aiIntent: expect.anything() }));
  });
});
