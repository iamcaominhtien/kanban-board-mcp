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

it('says nothing of a ticket that joins none, or that was moved out', async () => {
  show(null);
  await waitFor(() => expect(http.get).toHaveBeenCalled());
  expect(screen.queryByTestId('ticket-release')).toBeNull();
  cleanup();
  show({ ...release, ticketState: 'moved_out' });
  await waitFor(() => expect(http.get).toHaveBeenCalledTimes(2));
  expect(screen.queryByTestId('ticket-release')).toBeNull();
});
