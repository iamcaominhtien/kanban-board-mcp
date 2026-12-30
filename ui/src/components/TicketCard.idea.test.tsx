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

describe('the type word beside the idea bulb', () => {
  it('is let wrap out of sight only on a card that shows the bulb and no Reopened badge', () => {
    const word = () => screen.getByText('Feature').parentElement!.parentElement!.className;
    card(ticket({ fromIdeaId: 'IDEA-1' }));
    expect(word()).toContain('headerWithIdea');
    cleanup();
    card(ticket({ fromIdeaId: 'IDEA-1', reopenCount: 1 }));
    expect(word()).not.toContain('headerWithIdea');
    cleanup();
    card(ticket({}));
    expect(word()).not.toContain('headerWithIdea');
  });
});

it('a finished ticket no longer looks blocked', () => {
  card(ticket({ blockedBy: ['KAN-1'] }));
  expect(screen.getByLabelText('Blocked')).toBeTruthy();
  cleanup();
  card(ticket({ blockedBy: ['KAN-1'], status: 'done' }));
  expect(screen.queryByLabelText('Blocked')).toBeNull();
  cleanup();
  card(ticket({ blockedBy: ['KAN-1'], status: 'wont_do' }));
  expect(screen.queryByLabelText('Blocked')).toBeNull();
});
