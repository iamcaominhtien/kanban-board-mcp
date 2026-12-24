// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DndContext } from '@dnd-kit/core';
import { afterEach, describe, expect, it } from 'vitest';
import type { Ticket } from '../types';
import { TicketCard } from './TicketCard';
import { ToastProvider } from './Toast';

afterEach(cleanup);

const ticket = (extra: Partial<Ticket>): Ticket =>
  ({
    id: 'KAN-251',
    projectId: 'p1',
    title: 'Show cost',
    type: 'feature',
    status: 'in-progress',
    priority: 'medium',
    tags: [],
    createdAt: '2026-12-24T00:00:00Z',
    updatedAt: '2026-12-24T00:00:00Z',
    subTasks: [
      { id: 's1', text: 'a', done: true },
      { id: 's2', text: 'b', done: false },
    ],
    ...extra,
  }) as Ticket;

function card(t: Ticket) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <DndContext>
          <TicketCard ticket={t} onClick={() => undefined} />
        </DndContext>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('the card of a ticket from an idea', () => {
  it('counts its checklist, and an ordinary card does not', () => {
    card(ticket({ fromIdeaId: 'IDEA-1' }));
    expect(screen.getByTitle('1 of 2 to check done').textContent).toBe('1/2');
    cleanup();
    card(ticket({}));
    expect(screen.queryByText('1/2')).toBeNull();
  });
});
