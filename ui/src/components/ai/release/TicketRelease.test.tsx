// @vitest-environment jsdom
/** `release.list.elsewhere` of design/detail/states.json: a ticket says which release it joins. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Ticket } from '../../../types';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));

import { TicketRelease } from './TicketRelease';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const onOpen = vi.fn();
function show(answer: unknown) {
  http.get.mockResolvedValue({ data: answer });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TicketRelease ticket={{ id: 'KAN-207', status: 'in-progress' } as Ticket} onOpen={onOpen} />
    </QueryClientProvider>,
  );
}
const release = { key: 'KAN-200', version: '5.12', state: 'running', ticketState: 'at_work' };

it('names the release, opens it, and says why there is no button Merge', async () => {
  show(release);
  const link = await screen.findByRole('button', { name: 'Release 5.12' });
  expect(screen.getByTestId('ticket-release').textContent).toBe(
    'In progressRelease 5.12This ticket joins release 5.12. It is not merged by itself, so there is no button Merge here.',
  );
  fireEvent.click(link);
  expect(onOpen).toHaveBeenCalledWith('KAN-200');
});

it('says what it waits for', async () => {
  show({ ...release, ticketState: 'waiting', waitsFor: [{ key: 'KAN-205', here: true }] });
  expect(await screen.findByText('Waits for KAN-205')).toBeTruthy();
});

it('says so when the ticket is in already', async () => {
  show({ ...release, ticketState: 'in' });
  expect(await screen.findByText(/This ticket is in release 5\.12\./)).toBeTruthy();
});

it('says nothing of a ticket that joins none', async () => {
  show(null);
  await waitFor(() => expect(http.get).toHaveBeenCalled());
  expect(screen.queryByTestId('ticket-release')).toBeNull();
});

it('tries a ticket that was moved out once more', async () => {
  http.post.mockResolvedValue({ data: {} });
  http.get.mockImplementation(async (url: string) => ({
    data: url.startsWith('/releases/') ? { canChange: true } : { ...release, ticketState: 'moved_out' },
  }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TicketRelease ticket={{ id: 'KAN-207', status: 'review' } as Ticket} onOpen={onOpen} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Try once more' }));
  await waitFor(() => expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/tickets', { key: 'KAN-207' }));
  expect(screen.getByTestId('ticket-release').textContent).toContain('moved out of release 5.12');
});

it('offers a reader of the project no other try', async () => {
  http.get.mockImplementation(async (url: string) => ({
    data: url.startsWith('/releases/') ? { canChange: false } : { ...release, ticketState: 'moved_out' },
  }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TicketRelease ticket={{ id: 'KAN-207', status: 'review' } as Ticket} onOpen={onOpen} />
    </QueryClientProvider>,
  );
  await screen.findByText(/moved out of release 5\.12/);
  await waitFor(() => expect(http.get).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole('button', { name: 'Try once more' })).toBeNull();
});

it('moves a waiting ticket out, and says why when the board refuses', async () => {
  http.post.mockRejectedValue({ isAxiosError: true, response: { data: { detail: 'Stop the run first' } } });
  http.get.mockImplementation(async (url: string) => ({
    data: url.startsWith('/releases/') ? { canChange: true } : { ...release, ticketState: 'waiting' },
  }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TicketRelease ticket={{ id: 'KAN-207', status: 'todo' } as Ticket} onOpen={onOpen} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Move out' }));
  await waitFor(() => expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/tickets/KAN-207/move-out'));
  expect(await screen.findByText('Stop the run first')).toBeTruthy();
});

it('offers no move out for a ticket that is at work', async () => {
  show(release);
  await screen.findByRole('button', { name: 'Release 5.12' });
  expect(screen.queryByRole('button', { name: 'Move out' })).toBeNull();
});

it('offers no other try for a ticket that is finished', async () => {
  http.get.mockResolvedValue({ data: { ...release, ticketState: 'moved_out' } });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TicketRelease ticket={{ id: 'KAN-207', status: 'done' } as Ticket} onOpen={onOpen} />
    </QueryClientProvider>,
  );
  await screen.findByText(/moved out of release 5\.12/);
  expect(screen.queryByRole('button', { name: 'Try once more' })).toBeNull();
  expect(http.get).toHaveBeenCalledTimes(1);
});
