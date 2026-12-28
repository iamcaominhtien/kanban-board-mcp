// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));

import { TicketModal } from '../../TicketModal';
import { ToastProvider } from '../../Toast';
import { option, question } from './fixtures';
import { ReasonDialog } from './ReasonDialog';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** A ticket, with the reason window over it or without; the focus rests on nothing, as after a click on plain text. */
function openTicket(withReason: boolean) {
  const closeTicket = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })}>
      <ToastProvider>
        <TicketModal mode="create" onSave={vi.fn()} onClose={closeTicket} />
        {withReason && (
          <ReasonDialog
            question={question()}
            option={option('accept', 'Accept anyway', { needsReason: true })}
            reason="Good enough"
            onReason={vi.fn()}
            onCancel={vi.fn()}
            onSend={vi.fn()}
          />
        )}
      </ToastProvider>
    </QueryClientProvider>,
  );
  (document.activeElement as HTMLElement | null)?.blur();
  return closeTicket;
}

describe('the window that asks for a reason', () => {
  it('keeps the ticket under it open when Escape is pressed with the focus on nothing', () => {
    const closeTicket = openTicket(true);
    expect(screen.getByRole('dialog', { name: 'Accept KAN-211 anyway?' })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    // a ticket that closes fades out first
    act(() => vi.advanceTimersByTime(1000));
    expect(closeTicket).not.toHaveBeenCalled();
  });

  it('is what holds that Escape back: without it the ticket closes', () => {
    const closeTicket = openTicket(false);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    // a ticket that closes fades out first
    act(() => vi.advanceTimersByTime(1000));
    expect(closeTicket).toHaveBeenCalledTimes(1);
  });
});
