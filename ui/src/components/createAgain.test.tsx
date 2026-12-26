// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../api/client', () => ({ client: http }));

import { SubTicketsSection } from './SubTicketsSection';
import { TicketModal } from './TicketModal';
import { ToastProvider } from './Toast';

afterEach(cleanup);

/** No answer at all: the ticket may have been made. */
const lost = () => Object.assign(new Error('Network Error'), { request: {} });
/** The server's refusal of a key that made a ticket from other words. */
const used = () =>
  Object.assign(new Error('409'), {
    response: { status: 409, data: { detail: { code: 'request_key_used', message: 'used', ticket_id: 'KAN-9' } } },
  });

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });

describe('New Ticket, Create pressed again', () => {
  function open(onSave: (data: { requestKey?: string }) => Promise<void>) {
    const onClose = vi.fn();
    render(
      <QueryClientProvider client={client()}>
        <ToastProvider>
          <TicketModal mode="create" onSave={onSave} onClose={onClose} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByPlaceholderText('Ticket title…'), { target: { value: 'Fix login' } });
    const create = () => fireEvent.click(screen.getByRole('button', { name: 'Create Ticket' }));
    return { create, onClose };
  }

  it('sends the same request key after a lost answer, and says that no second one is made', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(lost()).mockResolvedValue(undefined);
    const form = open(onSave);
    form.create();
    await screen.findByText(/It will not be made twice/);
    form.create();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[0][0].requestKey).toBeTruthy();
    expect(onSave.mock.calls[1][0].requestKey).toBe(onSave.mock.calls[0][0].requestKey);
  });

  it('names the ticket that was made from other words, and the next press is a new one', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(used()).mockResolvedValue(undefined);
    const form = open(onSave);
    form.create();
    await screen.findByText(/KAN-9 was already created from this form/);
    form.create();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1][0].requestKey).not.toBe(onSave.mock.calls[0][0].requestKey);
  });
});

describe('a sub-ticket, Enter pressed again', () => {
  function open() {
    render(
      <QueryClientProvider client={client()}>
        <SubTicketsSection
          childTickets={[]}
          allTickets={[]}
          currentTicketId="KAN-1"
          projectId="p"
          onOpenTicket={() => {}}
          onLinkChild={() => {}}
          onUnlinkChild={() => {}}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add sub-ticket' }));
    fireEvent.change(screen.getByPlaceholderText('Sub-ticket title…'), { target: { value: 'Write the test' } });
    return () => fireEvent.click(screen.getByRole('button', { name: 'Create sub-ticket' }));
  }

  it('sends the same request key after a lost answer', async () => {
    http.post.mockReset();
    http.post.mockRejectedValueOnce(lost()).mockResolvedValue({ data: { id: 'KAN-2' } });
    const create = open();
    create();
    await screen.findByText(/The server did not answer/);
    create();
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(2));
    const keys = http.post.mock.calls.map((call) => (call[1] as { requestKey?: string }).requestKey);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it('names the sub-ticket that was added from other words', async () => {
    http.post.mockReset();
    http.post.mockRejectedValue(used());
    open()();
    expect(await screen.findByText(/KAN-9 was already added/)).toBeDefined();
  });
});
