// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const q = vi.hoisted(() => ({
  tickets: {} as Record<string, unknown>,
  ai: {} as Record<string, unknown>,
  refetchTickets: vi.fn(),
  refetchAi: vi.fn(),
}));
vi.mock('../../api/tickets', () => ({ useTickets: () => ({ refetch: q.refetchTickets, ...q.tickets }) }));
vi.mock('../../api/ai', () => ({ useAiBoard: () => ({ refetch: q.refetchAi, ...q.ai }) }));
vi.mock('../../api/members', () => ({ useMembers: () => ({ data: [] }) }));

import { HomeView, greetingAt } from './HomeView';

const ticket = (id: string, extra: object = {}) => ({
  id,
  title: `Title ${id}`,
  status: 'review',
  priority: 'medium',
  dueDate: null,
  blockedBy: [],
  ...extra,
});

describe('HomeView', () => {
  const onOpenTicket = vi.fn();
  const onShowBoard = vi.fn();
  const mount = () =>
    render(<HomeView projectId="p1" projectName="Alpha" onOpenTicket={onOpenTicket} onShowBoard={onShowBoard} />);

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    q.tickets = { data: [], isError: false };
    q.ai = { data: { tickets: {} }, isError: false };
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('says nothing is waiting on an empty board', () => {
    mount();
    expect(screen.getByText('Nothing is waiting on you.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'In progress' })).toBeNull();
  });

  it('says where tickets come from on a board without any, and leads to the board', () => {
    mount();
    expect(screen.getByText('Tickets you add to the board show up here.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open the board' }));
    expect(onShowBoard).toHaveBeenCalled();
  });

  it('shows a loading line, and no numbers, before the first tickets', () => {
    q.tickets = { data: undefined, isError: false };
    mount();
    expect(screen.getByText('Loading your board…')).toBeTruthy();
    expect(screen.queryByText(/Lanterns/)).toBeNull();
    expect(screen.queryByText('Nothing is waiting on you.')).toBeNull();
  });

  it('offers Retry when the tickets cannot be loaded', () => {
    q.tickets = { data: undefined, isError: true };
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(q.refetchTickets).toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe("Couldn't load your tickets");
  });

  it('keeps old rows when a reload fails', () => {
    q.tickets = { data: [ticket('A-1')], isError: true };
    mount();
    expect(screen.getByText('Could not refresh')).toBeTruthy();
    expect(screen.getByText('Title A-1')).toBeTruthy();
  });

  it('does not claim all is quiet while the AI state is unknown', () => {
    q.ai = { data: undefined, isError: true };
    mount();
    expect(screen.getByText('AI status unavailable')).toBeTruthy();
    expect(screen.queryByText('Nothing is waiting on you.')).toBeNull();
  });

  it('opens a ticket from its row, and cuts a long group with "+N more"', () => {
    q.tickets = { data: Array.from({ length: 11 }, (_, i) => ticket(`A-${i + 1}`)), isError: false };
    mount();
    const waiting = screen.getByRole('region', { name: 'Waiting on you' });
    expect(within(waiting).getAllByRole('listitem')).toHaveLength(8);
    fireEvent.click(within(waiting).getByText('Title A-2'));
    expect(onOpenTicket).toHaveBeenCalledWith('A-2');
    fireEvent.click(within(waiting).getByRole('button', { name: '+3 more' }));
    expect(onShowBoard).toHaveBeenCalled();
    expect(screen.getByText(/in review \(11\)/)).toBeTruthy();
    expect(screen.getByTestId('night-lake').dataset.windows).toBe('8');
  });

  it('greets by the hour', () => {
    expect([2, 5, 11, 12, 17, 18, 23].map(greetingAt)).toEqual([
      'Good evening',
      'Good morning',
      'Good morning',
      'Good afternoon',
      'Good afternoon',
      'Good evening',
      'Good evening',
    ]);
  });
});
