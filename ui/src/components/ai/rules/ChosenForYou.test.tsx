// @vitest-environment jsdom
/** The states of design/detail/states.json for `rules.mark.*`. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import type { Choice } from '../../../types/aiChosen';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));
vi.mock('../../../hooks/sseEvents', () => ({ subscribeSSE: () => () => undefined }));

import { ChosenForYou } from './ChosenForYou';

const choice = (over: Partial<Choice> = {}): Choice => ({
  questionId: 'q1',
  question: 'Short words in the address, or codes?',
  choice: 'Short words',
  chosenKey: 'w',
  options: [
    { key: 'w', label: 'Short words' },
    { key: 'c', label: 'Codes' },
  ],
  on: 'KAN-205',
  builders: ['KAN-206', 'KAN-207', 'KAN-208'],
  joined: false,
  final: false,
  canChange: true,
  version: '5.12',
  prNumber: null,
  changeTicket: null,
  ...over,
});
const onOpen = vi.fn();
const words = () => document.body.textContent ?? '';
const button = (name: string | RegExp) => screen.getByRole('button', { name });

async function open(value = choice()) {
  http.get.mockResolvedValue({ data: { choices: [value] } });
  http.post.mockResolvedValue({ data: { changeTicket: 'KAN-220' } });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ChosenForYou ticketId="KAN-206" onOpen={onOpen} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Chosen for you' }));
}
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('none: a ticket with no choice carries no mark', async () => {
  http.get.mockResolvedValue({ data: { choices: [] } });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChosenForYou ticketId="KAN-1" onOpen={onOpen} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(http.get).toHaveBeenCalledWith('/tickets/KAN-1/chosen'));
  expect(words()).toBe('');
});

it('none on the release page: it speaks of questions, as the plan may list choices of its own', async () => {
  http.get.mockResolvedValue({ data: { choices: [] } });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ChosenForYou ticketId="KAN-200" onOpen={onOpen} variant="page" />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(words()).toContain('No question was answered for you.'));
  expect(words()).toContain('Any choices the plan made itself are in the comments of this release.');
  expect(words()).not.toContain('Nothing was chosen');
});

it('open, reopened, changed: another answer for a ticket that has not joined answers the question', async () => {
  await open();
  expect(words()).toContain('KAN-205, and KAN-206, 207 and 208 build on it');
  fireEvent.click(button('Change'));
  expect(button(/Short words/).getAttribute('aria-pressed')).toBe('true');
  // the answered question is no longer a default: the list comes back empty
  http.get.mockResolvedValue({ data: { choices: [] } });
  fireEvent.click(button('Codes'));
  await waitFor(() => expect(words()).toContain('Changed: Codes.'));
  await waitFor(() => expect(http.get).toHaveBeenCalledTimes(2));
  expect(words()).toContain('Changed: Codes.');
  expect(http.post).toHaveBeenCalledWith('/questions/q1/answer', { key: 'c' });
});

it('new_ticket: a joined ticket does not go back, a new one is linked', async () => {
  await open(choice({ joined: true }));
  fireEvent.click(button('Change'));
  fireEvent.click(button('Codes'));
  await waitFor(() => expect(words()).toContain('KAN-205 has joined already, so it does not go back.'));
  expect(http.post).toHaveBeenCalledWith('/questions/q1/change-joined', { key: 'c' });
  fireEvent.click(button(/New in 5\.12: Change: Short words/));
  expect(onOpen).toHaveBeenCalledWith('KAN-220');
});

it('new_ticket_handed: a handed over release asks first', async () => {
  await open(choice({ joined: true, prNumber: 812 }));
  fireEvent.click(button('Change'));
  fireEvent.click(button('Codes'));
  expect(words()).toContain('Do not merge pull request #812 before the new ticket is in.');
  fireEvent.click(button('Keep it'));
  expect(http.post).not.toHaveBeenCalled();
  fireEvent.click(button('Codes'));
  fireEvent.click(button('Change the choice'));
  await waitFor(() => expect(http.post).toHaveBeenCalledTimes(1));
});

it('final: a released choice does not change', async () => {
  await open(choice({ final: true, canChange: false, joined: true }));
  expect(words()).toContain('5.12 is released, so this choice does not change.');
  expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
});

it('the choice being changed leaves the list: the others show again', async () => {
  await open();
  fireEvent.click(button('Change'));
  // somebody else changed it first: the refusal, then a list without it
  http.get.mockResolvedValue({ data: { choices: [choice({ questionId: 'q2', choice: 'One page' })] } });
  http.post.mockRejectedValue(new Error('down'));
  fireEvent.click(button('Codes'));
  await waitFor(() => expect(words()).toContain('One page'));
  expect(screen.getByRole('button', { name: 'Change' })).toBeTruthy();
});

it('after a change to joined work: names the ticket for the change, not the joined one', async () => {
  await open(choice({ joined: true, builders: [], changeTicket: 'KAN-220' }));
  expect(words()).toContain('KAN-220 is the ticket for this change');
  expect(words()).not.toContain('KAN-205 is built on it');
});
