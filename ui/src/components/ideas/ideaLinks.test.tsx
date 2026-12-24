// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IdeaBulb } from './ideaLinks';

vi.mock('../../api/ideas', () => ({ useIdeaForTicket: () => ({ data: undefined }) }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('IdeaBulb', () => {
  it('keeps the card open while the pointer crosses the gap to it', () => {
    vi.useFakeTimers();
    render(<IdeaBulb ticketId="KAN-1" ideaId="IDEA-4" />);
    const bulb = screen.getByTestId('idea-bulb');
    fireEvent.mouseEnter(bulb);
    act(() => vi.advanceTimersByTime(250));
    fireEvent.mouseLeave(bulb);
    fireEvent.mouseEnter(bulb);
    fireEvent.mouseEnter(screen.getByRole('tooltip'));
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByRole('tooltip')).not.toBeNull();
  });
});
