// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from './Toast';
import { FilterBar } from './FilterBar';
import { TicketCard } from './TicketCard';
import type { Ticket } from '../types';
import {
  DAY_MS,
  DEFAULT_ACTIVITY_FILTER,
  getTicketActivityRecency,
  type ActivityFilterState,
} from '../utils/activityFilter';

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>
  );
}

const NOW = Date.parse('2026-12-05T12:00:00.000Z');

function sampleTicket(updatedAgoMs: number): Ticket {
  return {
    id: 'KB-42',
    projectId: 'p1',
    title: 'Recency test ticket',
    description: '',
    type: 'feature',
    status: 'in-progress',
    priority: 'high',
    estimate: 3,
    dueDate: null,
    startDate: null,
    tags: [],
    parentId: null,
    comments: [],
    acceptanceCriteria: [],
    subTasks: [],
    activityLog: [],
    workLog: [],
    testCases: [],
    wontDoReason: null,
    createdBy: null,
    assignee: null,
    blocks: [],
    blockedBy: [],
    blockDoneIfAcsIncomplete: false,
    blockDoneIfTcsIncomplete: false,
    links: [],
    createdAt: new Date(NOW - 20 * DAY_MS).toISOString(),
    updatedAt: new Date(NOW - updatedAgoMs).toISOString(),
  };
}

describe('FilterBar activity window filter', () => {
  it('shows default 2-week range, allows toggling off, and supports only Weeks and Days', () => {
    const onChange = vi.fn();
    render(
      <FilterBar
        searchQuery=""
        onSearchChange={() => {}}
        activePriority="all"
        onPriorityChange={() => {}}
        activityFilter={DEFAULT_ACTIVITY_FILTER}
        onActivityFilterChange={onChange}
        hiddenByActivityCount={3}
      />,
    );

    const btn = screen.getByTestId('activity-filter-btn');
    expect(btn.textContent).toContain('Last 2w');
    expect(btn.textContent).toContain('-3');

    // Open popover
    fireEvent.click(btn);
    expect(screen.getByTestId('activity-filter-menu')).toBeTruthy();
    expect(screen.getByTestId('activity-unit-week')).toBeTruthy();
    expect(screen.getByTestId('activity-unit-day')).toBeTruthy();

    // Switch to Days -> converts 2 weeks to 14 days
    fireEvent.click(screen.getByTestId('activity-unit-day'));
    expect(onChange).toHaveBeenLastCalledWith({ enabled: true, unit: 'day', amount: 14 });

    // Pick a week preset
    fireEvent.click(screen.getByTestId('activity-preset-4w'));
    expect(onChange).toHaveBeenLastCalledWith({ enabled: true, unit: 'week', amount: 4 });

    // Toggle off via switch
    fireEvent.click(screen.getByTestId('activity-filter-switch'));
    expect(onChange).toHaveBeenLastCalledWith({ enabled: false, unit: 'week', amount: 2 });

    // Toggle off via quick clear button on chip
    fireEvent.click(screen.getByTestId('activity-filter-clear'));
    expect(onChange).toHaveBeenLastCalledWith({ enabled: false, unit: 'week', amount: 2 });
  });

  it('renders recency indicator on TicketCard when enabled and hides it when off', () => {
    const freshTicket = sampleTicket(2 * 60 * 60 * 1000);
    const fadingTicket = sampleTicket(13 * DAY_MS);

    const freshRecency = getTicketActivityRecency(freshTicket, DEFAULT_ACTIVITY_FILTER, NOW);
    const fadingRecency = getTicketActivityRecency(fadingTicket, DEFAULT_ACTIVITY_FILTER, NOW);

    const { rerender, container } = render(wrap(<TicketCard ticket={freshTicket} activityRecency={freshRecency} />));
    expect(container.querySelector('[data-activity-tier="fresh"]')).toBeTruthy();
    expect(screen.getByTestId('card-activity-badge').textContent).toBe('2h');

    rerender(wrap(<TicketCard ticket={fadingTicket} activityRecency={fadingRecency} />));
    expect(container.querySelector('[data-activity-tier="fading"]')).toBeTruthy();
    expect(screen.getByTestId('card-activity-badge').textContent).toBe('13d');

    const offFilter: ActivityFilterState = { ...DEFAULT_ACTIVITY_FILTER, enabled: false };
    rerender(
      wrap(
        <TicketCard ticket={fadingTicket} activityRecency={getTicketActivityRecency(fadingTicket, offFilter, NOW)} />,
      ),
    );
    expect(container.querySelector('[data-activity-tier]')).toBeNull();
    expect(screen.queryByTestId('card-activity-badge')).toBeNull();
  });
});
