// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Ticket } from '../types';
import { StoryPage } from './StoryPage';
import { ToastProvider } from './Toast';

vi.mock('../api/client', () => ({
  client: {
    get: () => Promise.resolve({ data: [] }),
    post: () => Promise.resolve({ data: {} }),
    patch: () => Promise.resolve({ data: {} }),
    put: () => Promise.resolve({ data: {} }),
    delete: () => Promise.resolve({ data: {} }),
  },
}));
vi.mock('./ideas/IdeaRail', () => ({ IdeaRail: ({ ticket }: { ticket: Ticket }) => <p>idea cards of {ticket.id}</p> }));

afterEach(cleanup);

describe('the page of a story', () => {
  it('shows where a story promoted from an idea came from', () => {
    const ticket = {
      id: 'KAN-9',
      projectId: 'p1',
      type: 'story',
      title: 'Show the cost',
      description: '',
      status: 'todo',
      priority: 'medium',
      tags: [],
      comments: [],
      subTasks: [],
      acceptanceCriteria: [],
      activityLog: [],
      workLog: [],
      testCases: [],
      blocks: [],
      blockedBy: [],
      children: [],
      createdAt: '2026-12-01T00:00:00',
      updatedAt: '2026-12-01T00:00:00',
    } as unknown as Ticket;
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>
          <StoryPage ticket={ticket} onClose={() => {}} onOpenTicket={() => {}} onOpenAsTicket={() => {}} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByText('idea cards of KAN-9')).toBeTruthy();
  });
});
