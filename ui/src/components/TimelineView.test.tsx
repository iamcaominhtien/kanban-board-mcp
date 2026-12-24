// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Ticket } from '../types';
import styles from './TimelineView.module.css';
import { TimelineView } from './TimelineView';

const mutate = vi.fn();
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
vi.mock('../api/tickets', () => ({
  useUpdateTicket: () => ({ mutate }),
  useProjectActivities: () => ({ data: [], isLoading: false, isError: false }),
}));

const ticket = {
  id: 'ALP-1',
  title: 'Paint the sign',
  status: 'todo',
  priority: 'medium',
  type: 'task',
  // inside the chart's window, which is counted from today
  startDate: day(2),
  dueDate: day(9),
  tags: [],
  comments: [],
  acceptanceCriteria: [],
  subTasks: [],
} as unknown as Ticket;

describe('TimelineView date drag', () => {
  afterEach(() => {
    cleanup();
    mutate.mockClear();
  });

  const hold = () => {
    const view = render(<TimelineView tickets={[ticket]} projectId="p" onCardClick={() => {}} />);
    fireEvent.pointerDown(view.container.querySelector(`.${styles.resizeHandleRight}`)!);
  };

  it('saves the date on release', () => {
    hold();
    fireEvent.pointerUp(window);
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it('saves nothing when the pointer is taken away, as when the screen locks', () => {
    hold();
    fireEvent(document, new Event('pointercancel', { bubbles: true }));
    fireEvent.pointerUp(window);
    expect(mutate).not.toHaveBeenCalled();
  });
});
